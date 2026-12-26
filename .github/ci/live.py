"""What is happening right now, for civic.sh/live.json. Every word in it comes from the registry and the published folders, never from a pull request.
The one thing taken from there is the GitHub name of who sent it, unless they left it off. For a page sent with the form, it is there only when they ticked the box."""
import csv
import io
import re
import json
import statistics
import sys
from collections import defaultdict
from datetime import timedelta
from pathlib import Path

sys.path[:0] = [str(Path(__file__).resolve().parent), str(Path.cwd())]
import ledger
import links
import sites
import standing
from engine import proof, records, registry, show, source
from ledger import stamp, when

STEPS = ("sent", "checked", "ready")
QUIET = timedelta(days=3)
SHOWN = timedelta(days=30)
MOST, FULL = 200, 900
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
    want = standing.labels(pull)
    if "ready" in want and not want & set(standing.READER):
        return "ready"
    return "checked" if want & {"ready", "look closely"} else "sent"


def being_added(pulls, at):
    """One line for each source that was sent, the furthest along. A draft or an unanswered question that goes quiet no longer counts."""
    found = {}
    for pull in pulls:
        quiet = when(pull.touched) < at - QUIET
        if not pull.source or quiet and (pull.draft or pull.result == "waiting on contributor"):
            continue
        said, point = where(pull.source)
        new = {**said, **({"wanted": pull.facts["wanted"]} if pull.facts.get("wanted") else {}), "step": step(pull), "since": pull.sent, "by": (pull.facts.get("by") or pull.author or None) if pull.named else None, **point, "pull": pull.number}
        held = found.get(pull.source)
        if held is None or STEPS.index(new["step"]) > STEPS.index(held["step"]):
            found[pull.source] = new
    return sorted(found.values(), key=lambda n: n["since"], reverse=True)


def lights(folder):
    """The places a source lights up. A folder that can't be read lights none, and doesn't stop the others."""
    try:
        return {p for places in show.reaches(folder, "").values() for p in places}
    except source.SourceError:
        return set()


def opened(folder):
    try:
        return source.read(folder, figures=False)
    except source.SourceError:
        return None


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


def came_on(pulls, before, on, at):
    """The newest records that came on. A change to a record that was there is not a new light. `on` says when the site was published with them."""
    found = {n["id"]: n for n in before if n["steps"]["merged"] >= stamp(at - SHOWN)}
    for pull in sorted(pulls, key=lambda p: p.merged):
        folder = source.PLACES / pull.source
        if not pull.new or not (folder / "source.json").is_file():
            continue
        s, lit = opened(folder), lights(folder)
        if s is None:
            continue
        said, point = where(pull.source)
        read = min((r["read"] for r in pull.reads), default=None)
        found[pull.source] = {**said, **({"wanted": s.meta["wanted"]} if re.fullmatch(standing.WANTED, str(s.meta.get("wanted", ""))) else {}), "lights": len(lit), "says": says(s, lit), "by": s.meta.get("added_by") or None, "test": TEST in pull.labels,
                              "steps": {"started": None, "sent": pull.sent, "checked": pull.checked or None, "read": read, "merged": pull.merged, "on": None}, **point}
    for name, time in on.items():
        if name in found:
            found[name] = {**found[name], "steps": {**found[name]["steps"], "on": time}}
    return sorted(found.values(), key=lambda n: n["steps"]["on"] or n["steps"]["merged"], reverse=True)[:MOST]


def fixed(folders, at):
    found = []
    for folder in folders:
        if not (folder / "corrections.csv").is_file():
            continue
        s = opened(folder)
        for row in s.corrections if s else ():
            place = registry.place(row["place"])
            if not place or not (at - SHOWN).date().isoformat() <= row["date"] <= at.date().isoformat():
                continue
            unit = s.measures.get(row["measure"], {}).get("unit", "")
            if row["count"] and not row["period"]:
                what = f"We took {int(row['count']):,} numbers out."
            elif row["was"] == source.HIDDEN:
                what = "We took a number out that may be the pay of one person."
            else:
                was, now = (proof.money(row[k], unit) if row[k] else "nothing" for k in ("was", "now"))
                what = (f"{int(row['count']):,} numbers like this one were wrong. " if row["count"] else "") + f"We had {was}. It is {now}."
            found.append({"id": s.id, "name": named(place), "what": what, "on": row["date"]})
    return sorted(found, key=lambda f: f["on"], reverse=True)[:50]


def tally(folders):
    """The governments that are lit, by state. National files don't count, because they light everybody. A place that has closed
    has no light on the map, so it isn't counted here either."""
    lit = defaultdict(set)
    for folder in folders:
        if not source.source_id(folder).startswith("us/"):
            for place in lights(folder):
                if getattr(registry.place(place), "active", False):
                    lit[place.split("/")[0]].add(place)
    return {state: len(places) for state, places in lit.items()}


def days(text):
    return {row["date"]: row for row in csv.DictReader(io.StringIO(text))} if text else {}


def build(at, before, history, state, merged, book, on):
    """The new file, and the line for each day."""
    down = set(ledger.held(book))
    folders = [f for f in source.folders() if source.source_id(f) not in down]
    pulls = [p for p in state["pulls"].values() if p.source and p.source not in down]
    lit = tally(folders)
    new = came_on([p for p in merged if p.source not in down], [n for n in before.get("new", []) if n["id"] not in down], on, at)
    today, week = at.date().isoformat(), (at - timedelta(days=6)).date().isoformat()
    lately = [n for day, n in state["days"].items() if day >= week]
    hours = [(when(n["steps"]["merged"]) - when(n["steps"]["sent"])).total_seconds() / 3600 for n in new]
    total = {"lit": sum(lit.values()), "states": len(lit.keys() - NOT_STATES), "sources": len(folders), "people": len(state["people"])}
    live = {
        "at": stamp(at),
        "counts": {**total, "started_7d": 0, "sent_7d": sum(n["sent"] for n in lately), "merged_7d": sum(n["merged"] for n in lately),
                   "hours_to_merge": round(statistics.median(hours), 1) if hours else None},
        "now": being_added(pulls, at), "new": new, "fixed": fixed(folders, at),
        # What became of the official websites that people sent. The page shows a proven one from this minute on.
        **sites.shown(state, book), "websites_lost": sites.lost(state), "names_lost": state.get("month", {}).get("names", []),
        # The pages that people sent with the form on GitHub, and which of those on another website civic.sh/send may take.
        **links.shown(state, down),
        "readers_wanted": sum(bool(standing.labels(p) & {"waiting for a reader", "disputed"}) for p in pulls if not p.draft),
        # Past this many, GitHub gets slow for everybody. Then agents are better given something to read.
        "full": len(state["pulls"]) >= FULL, "room": state["room"].get("number"),
        # Single lines that the site and the MCP leave out from this minute on. The next publish has them out for good.
        "hidden": ledger.hidden(book),
        # For the list that hands out work: the lines that got better, and what the weekly job saw. Without that job the last three are absent.
        "rows": state["rows"], **{k: state["weekly"][k] for k in ("gone", "seen", "newer") if k in state["weekly"]},
    }
    history = days(history)
    history |= {day: {**history.get(day, total | {"date": day}), **n} for day, n in state["days"].items() if day in history or day == today}
    history[today] = {"date": today, **total, **state["days"].get(today, {"sent": 0, "merged": 0})}
    out = io.StringIO()
    writer = csv.DictWriter(out, DAYS, lineterminator="\n")
    writer.writeheader()
    writer.writerows(history[d] for d in sorted(history))
    return live, out.getvalue()


def write(folder, at, state, merged, book, on):
    """Put both files beside each other in the folder of the branch `live`."""
    file, table = Path(folder) / "live.json", Path(folder) / "history.csv"
    before = json.loads(file.read_text(encoding="utf-8")) if file.is_file() else {}
    made, history = build(at, before, table.read_text(encoding="utf-8") if table.is_file() else "", state, merged, book, on)
    file.write_text(json.dumps(made, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    table.write_text(history, encoding="utf-8")
