"""What is happening right now, for civic.sh/live.json. Every word in it comes from the registry and the published folders, never from a pull request."""
import csv
import io
import json
import os
import statistics
import sys
import tempfile
from collections import defaultdict
from datetime import timedelta
from pathlib import Path

sys.path[:0] = [str(Path(__file__).resolve().parent), str(Path.cwd())]
import branch
import graph
import ledger
import standing
from engine import proof, records, registry, show, source
from ledger import stamp, when

STEPS = ("sent", "checked", "ready")
QUIET = timedelta(days=3)
SHOWN = timedelta(days=30)
DAYS = ("date", "lit", "states", "sources", "people", "sent", "merged")
TEST = "launch test"
NOT_STATES = {"as", "dc", "gu", "mp", "pr", "vi", "tribes"}


def named(place):
    state = registry.place(place.state)
    return place.name if state is None or state.id == place.id else f"{place.name}, {state.name}"


def where(name):
    place = registry.place(name.rpartition("/")[0])
    return {"id": name, "place": place.id, "name": named(place), "record": source.SOURCE_NAME.fullmatch(name.rpartition("/")[2])[1]}, \
        {"lat": place.lat, "lon": place.lon}


def step(pull):
    if "ready" in pull.labels and not pull.labels & set(standing.READER):
        return "ready"
    return "checked" if pull.labels & {"ready", "look closely"} else "sent"


def being_added(pulls, at):
    """One line for each source somebody has sent, the furthest along. A draft or an unanswered question that goes quiet no longer counts."""
    found = {}
    for pull in pulls:
        quiet = when(pull.touched) < at - QUIET
        if not pull.source or quiet and (pull.draft or "waiting on contributor" in pull.labels):
            continue
        said, point = where(pull.source)
        new = {**said, "step": step(pull), "since": pull.sent, **point, "pull": pull.number}
        held = found.get(pull.source)
        if held is None or STEPS.index(new["step"]) > STEPS.index(held["step"]):
            found[pull.source] = new
    return sorted(found.values(), key=lambda n: n["since"], reverse=True)


def lights(folder):
    """The places a source lights up."""
    return {p for places in show.reaches(folder, "").values() for p in places}


def says(s, places):
    if s.meta.get("none"):
        return "Says who does this instead"
    figures = [(r["place"], r["period_type"], r["period"]) for r in source.rows(s.folder, s.meta)]
    if not figures:
        return f"{len(s.entries):,} dated item{'s' * (len(s.entries) != 1)}" if s.entries else "The official page. No numbers yet"
    spans = sorted({(records.period_year(k, p) or 0, p) for _, k, p in figures})
    first, last = spans[0][1], spans[-1][1]
    many = f" for {len(places):,} places" if len(places) > 1 else ""
    return f"{len(figures):,} figure{'s' * (len(figures) != 1)}{many}, {first}" + (f" to {last}" if last != first else "")


def came_on(pulls, reads, before, at):
    """What came on in the last 30 days. A change to a record that was there is not a new light. Lines that nothing happened to since are kept from the last file."""
    since = stamp(at - SHOWN)
    found = {n["id"]: n for n in before if n["steps"]["merged"] >= since}
    for pull in sorted(pulls, key=lambda p: p.merged):
        folder = source.PLACES / pull.source
        if not pull.source or not pull.new or pull.merged < since or not (folder / "source.json").is_file():
            continue
        s = source.read(folder, figures=False)
        lit = lights(folder)
        said, point = where(pull.source)
        read = min((r["read"] for r in reads if r["pull"] == pull.number), default=None)
        found[pull.source] = {**said, "lights": len(lit), "says": says(s, lit), "by": s.meta.get("added_by") or None, "test": TEST in pull.labels,
                              "steps": {"started": None, "sent": pull.sent, "checked": pull.checked or None, "read": read, "merged": pull.merged, "on": pull.on or None}, **point}
    return sorted(found.values(), key=lambda n: n["steps"]["on"] or n["steps"]["merged"], reverse=True)


def fixed(folders, at):
    found = []
    for folder in folders:
        if not (folder / "corrections.csv").is_file():
            continue
        s = source.read(folder, figures=False)
        for row in s.corrections:
            place = registry.place(row["place"])
            if not place or not (at - SHOWN).date().isoformat() <= row["date"] <= at.date().isoformat():
                continue
            unit = s.measures.get(row["measure"], {}).get("unit", "")
            was, now = (proof.money(row[k], unit) if row[k] else "nothing" for k in ("was", "now"))
            found.append({"id": s.id, "name": named(place), "what": f"We had {was}. It is {now}.", "on": row["date"]})
    return sorted(found, key=lambda f: f["on"], reverse=True)[:50]


def tally(folders):
    """The governments that are lit, by state. National files don't count, because they light everybody."""
    lit = defaultdict(set)
    for folder in folders:
        if not source.source_id(folder).startswith("us/"):
            for place in lights(folder):
                lit[place.split("/")[0]].add(place)
    return {state: len(places) for state, places in lit.items()}


def people(pulls):
    """How many people have a record in."""
    return len({p.author_id for p in pulls if p.source and p.new and p.author_id and TEST not in p.labels})


def days(text):
    return {row["date"]: row for row in csv.DictReader(io.StringIO(text))} if text else {}


def build(at, before, history, opened, merged, book, everybody):
    """The new file, and the line for each day. `everybody` counts people, and is asked for once a day because it goes through every merged pull request."""
    down = set(ledger.held(book))
    folders = [f for f in source.folders() if source.source_id(f) not in down]
    lit = tally(folders)
    new = came_on([p for p in merged if p.source not in down], book["reads"], [n for n in before.get("new", []) if n["id"] not in down], at)
    today = at.date().isoformat()
    history = days(history)
    known = int(history[max(history)]["people"]) if history else 0
    count = known if today in history else everybody()
    week = stamp(at - timedelta(days=7))
    hours = [(when(n["steps"]["merged"]) - when(n["steps"]["sent"])).total_seconds() / 3600 for n in new]
    sent = [p.sent for p in opened if p.source] + [n["steps"]["sent"] for n in new]
    live = {
        "at": stamp(at),
        "counts": {"lit": sum(lit.values()), "states": len(lit.keys() - NOT_STATES), "sources": len(folders), "people": count, "started_7d": 0,
                   "sent_7d": sum(s >= week for s in sent), "merged_7d": sum(n["steps"]["merged"] >= week for n in new),
                   "hours_to_merge": round(statistics.median(hours), 1) if hours else None},
        "now": being_added(opened, at), "new": new, "fixed": fixed(folders, at),
        "readers_wanted": sum(bool(p.labels & {"waiting for a reader", "disputed"}) for p in opened if p.source and not p.draft),
    }
    history[today] = {"date": today, "lit": sum(lit.values()), "states": len(lit.keys() - NOT_STATES), "sources": len(folders), "people": count,
                      "sent": sum(s[:10] == today for s in sent), "merged": sum(n["steps"]["merged"][:10] == today for n in new)}
    out = io.StringIO()
    writer = csv.DictWriter(out, DAYS, lineterminator="\n")
    writer.writeheader()
    writer.writerows(history[d] for d in sorted(history))
    return live, out.getvalue()


def main():
    at = ledger.now()
    with tempfile.TemporaryDirectory() as folder:
        branch.fetch("live", folder)
        file, table = Path(folder) / "live.json", Path(folder) / "history.csv"
        before = json.loads(file.read_text(encoding="utf-8")) if file.is_file() else {}
        opened = graph.opened(talk=False)
        # The rest of the hour belongs to the ten-minute runs.
        if graph.left["points"] < (100 if os.environ["GITHUB_EVENT_NAME"] == "schedule" else 400):
            return print("GitHub's limit for this hour is close. The next run writes the file.")
        # An hour earlier than the last file, so nothing falls between two runs.
        since = stamp(when(before["at"]) - timedelta(hours=1)) if before else stamp(at - SHOWN)
        live, history = build(at, before, table.read_text(encoding="utf-8") if table.is_file() else "", opened, graph.merged(since),
                              ledger.newest(), lambda: people(graph.merged(talk=False)))
        file.write_text(json.dumps(live, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        table.write_text(history, encoding="utf-8")
        branch.save("live", folder, "What is happening now", alone=True)


if __name__ == "__main__":
    main()
