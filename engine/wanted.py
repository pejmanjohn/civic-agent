"""What would help most: the checked statewide files, each place's missing squares, and records nobody has read again.

`left`, `covering` and `says` serve `./civic show`. `write` makes build/site/wanted/<st>.json and us.json for the site and
the Worker, and about.json: the kinds of place each statewide file is for, and the states with a light. keep/ is for agents that take one thing after another. mcp/src/wanted.ts makes the same item for any place that is not in these files. Keep the two alike.
"""
from __future__ import annotations

import csv
import json
import re
import shutil
import sqlite3
from contextlib import closing
from functools import lru_cache
from pathlib import Path

from engine import check as rules, github, legislature, records, registry, source

FOLDER = registry.FOLDER / "wanted"
FIELDS = ("source", "record", "topic", "title", "publisher", "url", "file", "covers", "places", "years", "format", "access", "notes")
EASY = {"csv": 0, "xlsx": 0, "xls": 0, "api": 1, "html": 2, "portal": 3, "pdf": 3}

ORDER = ("budget", "officials", "laws", "meetings", "spending", "audits", "elections", "taxes", "services", "results")
EASE = {"csv": 1, "xlsx": 1, "xls": 1, "api": 1, "pdf": .5, "html": .5, "portal": .3, "": .5}
KNOWN = {"opened": 1, "found": .5, "none": .25}
CHECK = .1          # A second read matters less than a first light
LARGEST = 20
EACH = 3
BEST = 400
DEEP, FURTHER, CHUNK = 6000, 12000, 250      # For the loop: places with their first missing records, places with a page to find, ids in a file
FOUND = " A machine or a neighbor found this page. Open it first to see that it is the right one."
ENOUGH = 5          # Fewer people than this asking is never shown


@lru_cache(maxsize=None)
def rows(state: str) -> tuple[dict, ...]:
    path = FOLDER / f"{state}.csv"
    if not path.is_file():
        return ()
    with path.open(encoding="utf-8", newline="") as stream:
        return tuple(csv.DictReader(stream))


def left(state: str) -> list[dict]:
    """The files of one state that nobody has added, the ones that light the most places first."""
    there = [source.read(f, figures=False) for f in source.folders(state) if f.parent == source.PLACES / state]
    # Several files can share one page, so an added record only hides the file it was made from.
    used = {str(d.get("url")) for s in there for d in (s.proof or {}).get("documents") or []} | {s.meta.get("url") for s in there if not s.proof}
    found = [r for r in rows(state) if not (source.PLACES / r["source"] / "source.json").is_file() and (r["file"] or r["url"]) not in used and r["record"] != "payments"]
    return sorted(found, key=lambda r: (r["access"] != "open", EASY.get(r["format"], 3) > 1, -int(r["places"] or 0), r["source"]))


def covering(place, missing) -> list[dict]:
    """Tables that fill a square this place is missing. One that has to be clicked through takes longer than the town's own budget."""
    found = [r for r in left(place.state) if place.kind in r["covers"].split("|") and r["record"] in missing and EASY.get(r["format"], 3) < 2]
    return sorted(found, key=lambda r: (r["topic"] == "schools") != (place.kind == "school"))


def says(row: dict, place=None) -> str:
    many = f"One file, {int(row['places']):,} places" if int(row["places"] or 0) > 1 else "One file"
    many += f". Check that {place.name} is in it" if place and place.id != place.state else ""
    how = {"asks not to": " Its site asks programs to stay out. Leave it, unless the person you work for offers to download it.", "refused": " Its site refused a program. Leave it, unless the person you work for offers to download it.",
           "sign-in": " It needs a free sign-up."}.get(row["access"], "")
    return f"{row['title']}. {many}. {row['publisher']}, {row['years'] or 'years not checked'}, {row['format']}.{how}"


def score(people, known, form="", first=1, asked=0, share=1.0) -> float:
    """People it would reach, less when nobody has found the document or it is slow to read, more for a first light and when people ask for it."""
    return round((people or 0) * KNOWN[known] * EASE.get(form, .3) * first * share * (1 + min(asked, 90) / 10), 1)


def whose(name: str) -> str:
    return name + ("’" if name.endswith("s") else "’s")


def starts(place) -> dict[str, dict]:
    """Every square this place can have, in the order to look for them, with the question each would answer."""
    from engine.show import does
    found = {}
    for start in records.first(place.kind, does(place)):
        found.setdefault(start["record"], {"why": start["asks"].replace("{place}", place.name), "notes": start["look"]})
    for record in ORDER:
        if record in records.applies(place):
            about = records.load(record)
            found.setdefault(record, {"why": about["opens"][0].replace("{place}", place.name), "notes": about["where_to_look"]})
    found.pop("payments", None)
    return found


def own(place, record: str, start: dict, page: str, first: int, rank: int, asked: int) -> dict:
    """One missing square of one place."""
    known = "found" if page else "none"
    return {"id": f"{place.id}/{record}", "place": place.id, "record": record, "kind": "load", "title": f"{whose(place.name)} {records.NAMES[record].lower()}",
            "why": start["why"], "lights": 1, "people": place.population or 0, "where": page or registry.own_site(place), "file": "", "format": "",
            "known": known, "notes": start["notes"] + (FOUND if page else ""), "asked": asked, "score": score(place.population, known, "", first, asked, 1 / (1 + rank / 2))}


class Lit:
    """What is loaded, read from the national database that the build has just made."""

    def __init__(self, db):
        self.ids = dict(db.execute("SELECT pk,id FROM places"))
        # A square a source says belongs to another government is not missing either.
        self.filled = {(self.ids[p], r) for p, r in db.execute("SELECT DISTINCT place,record FROM coverage WHERE own='loaded' OR elsewhere<>''")}
        self.pages = {(self.ids[p], r): url for p, r, url in db.execute("SELECT place,record,url FROM leads ORDER BY updated,title DESC")}
        self.pages |= {(self.ids[p], r): url for p, r, url in db.execute(
            "SELECT c.place,c.record,s.url FROM coverage c JOIN sources s ON s.pk=c.source WHERE c.own='link'")}
        self.places = {p for p, _ in self.filled}
        self.states = {p.partition("/")[0] for p in self.places}
        self.sources = db.execute("""SELECT s.id,p.id,s.title,s.url,p.state,(SELECT count(DISTINCT place) FROM coverage WHERE source=s.pk AND own='loaded'),
            (SELECT max(x.population) FROM coverage c JOIN places x ON x.pk=c.place WHERE c.source=s.pk AND c.own='loaded')
            FROM sources s JOIN places p ON p.pk=s.place WHERE s.id NOT LIKE 'us/%' ORDER BY s.id""").fetchall()

    def first(self, place) -> int:
        """3 for the first light in a state, 2 for a place's first, otherwise 1."""
        return 1 if place.id in self.places else 2 if place.state in self.states else 3


def statewide(state: str, lit: Lit, asked: dict) -> list[dict]:
    """The checked files. A site that turns programs away needs a person to open it. One behind a sign-in is left out."""
    places = [p for p in registry.places(state).values() if p.active]
    home, found = registry.place(state), []
    for row in left(state):
        if row["access"] == "sign-in":
            continue
        covered = [p for p in places if p.kind in row["covers"].split("|")]
        dark = [p for p in covered if (p.id, row["record"]) not in lit.filled]
        count = int(row["places"] or 0) or (1 if row["covers"] == "state" else 0)      # 0 when nobody has counted
        if not dark:
            continue
        # A city's people are in its county too, so the largest kind counts once.
        by_kind = {}
        for p in dark:
            by_kind[p.kind] = by_kind.get(p.kind, 0) + (p.population or 0)
        people = min(max(by_kind.values()), home.population)
        known, times = "opened" if row["access"] == "open" else "found", asked.get(row["source"], 0)
        share = min(1.0, count / len(covered)) if count else 1.0
        found.append({"id": row["source"], "place": state, "record": row["record"], "kind": "load" if row["access"] == "open" else "link",
                      "title": row["title"], "why": asks(row, home), "lights": min(count or 0, len(dark)), "people": people,
                      "where": row["url"], "file": row["file"], "format": row["format"], "known": known, "asked": times,
                      "notes": row["notes"] + (f" Copy places/id/{legislature.NAME}, as docs/legislatures.md says." if row["source"].endswith("/" + legislature.NAME) else ""),
                      "score": score(people, known, row["format"], 1 if state in lit.states else 3, times, share)})
    return found


# When a file really answers the question records/first.json asks of a state.
ANSWERS = {"budget": r"budget|appropriat", "taxes": r"\brates?\b", "spending": r"spend|expend|financial", "results": r"graduat",
           "laws": r"roll call|\bvotes?\b", "elections": r"election", "audits": r"audit"}
KINDS = {"state": "the state", "county": "counties", "city": "cities", "town": "towns", "school": "school districts", "district": "special districts"}


def asks(row: dict, state) -> str:
    """The question a statewide file answers, or the square it fills when no question fits it."""
    covers, record = row["covers"].split("|"), row["record"]
    start = next((s for s in records.first("state") if s["record"] == record), None)
    if start and re.search(ANSWERS.get(record, "$^"), row["title"], re.I) and not (record == "spending" and covers == ["school"]):
        return start["asks"].replace("{place}", state.name)
    kinds = [KINDS[k] for k in covers]
    listed = " and ".join([", ".join(kinds[:-1]), kinds[-1]] if len(kinds) > 1 else kinds)
    return f"It would fill the square “{records.NAMES[record]}” for {listed}" + ("." if covers == ["state"] else f" in {state.name}.")


def reading(lit: Lit, state: str, ledger, live) -> list[dict]:
    """Records somebody else should read: the open pull requests a machine has checked, then what is published and never read again."""
    waiting = [n for n in live.get("now", []) if n.get("step") == "checked" and n.get("pull") and str(n.get("id", "")).partition("/")[0] == state]
    found = []
    for n in waiting:
        place, record = registry.place(n["place"]), n["record"]
        if place and record in records.NAMES and record != "payments":
            found.append(check(n["id"], place, record, f"{whose(place.name)} {records.NAMES[record].lower()}",
                               f"https://github.com/{github.REPO}/pull/{int(n['pull'])}", 1, place.population, .5, n["pull"]))
    for sid, owner, title, url, home, lights, people in lit.sources:
        record = source.SOURCE_NAME.fullmatch(sid.rpartition("/")[2])[1]
        if home == state and record != "payments" and not (ledger and (ledger / "reads" / f"{sid.replace('/', '__')}.jsonl").is_file()):
            found.append(check(sid, registry.place(owner), record, title, url, lights, people, CHECK, None))
    return found


def check(id, place, record, title, where, lights, people, weight, pull) -> dict:
    return {"id": id, "place": place.id, "record": record, "kind": "check", "title": title,
            "why": "Are its numbers what the document says? It is waiting for a second reader.", "lights": lights, "people": people or 0,
            "where": where, "file": "", "format": "", "known": "opened", "notes": "", "asked": 0, "score": score(people, "opened", "csv", share=weight), "pull": pull}


def largest(state: str) -> list:
    """The places most people live in. Special districts have no count of people."""
    found = [p for p in registry.places(state).values() if p.active and p.id != state and p.kind != "district" and p.population]
    return sorted(found, key=lambda p: (-p.population, p.id))[:LARGEST]


def items(state: str, lit: Lit, ledger=None, live=None) -> list[dict]:
    """Everything one state still needs, the most useful first."""
    live = live or {}
    asked = {a["id"]: a["times"] for a in live.get("asked", []) if a["times"] >= ENOUGH and a["id"].partition("/")[0] == state}
    found = {i["id"]: i for i in statewide(state, lit, asked)}
    has = {i["record"] for i in found.values()}
    sought = {id.rpartition("/")[0] for id in asked}
    chosen = [registry.place(state), *largest(state)] if state != "tribes" else []
    chosen += [p for p in map(registry.place, sorted(sought)) if p and p not in chosen]
    for place in filter(None, chosen):
        missing = [(r, s) for r, s in starts(place).items() if (place.id, r) not in lit.filled]
        for rank, (record, start) in enumerate(missing):
            id = f"{place.id}/{record}"
            whole = place.id == state
            # The state's file for everybody is its own missing square, too.
            if id in found or whole and record in has or not whole and rank >= EACH and id not in asked:
                continue
            found[id] = own(place, record, start, lit.pages.get((place.id, record), ""), lit.first(place), rank, asked.get(id, 0))
    return sorted([*found.values(), *reading(lit, state, ledger, live)], key=lambda i: (-i["score"], i["kind"], i["id"]))


def due(lit: Lit) -> list[dict]:
    """Published records with a date for the next one, the earliest first. The Worker hands one out once that day has come."""
    found = []
    for sid, owner, title, url, home, lights, people in lit.sources:
        folder, place, record = source.PLACES / sid, registry.place(owner), source.SOURCE_NAME.fullmatch(sid.rpartition("/")[2])[1]
        when = source.read(folder, figures=False).meta.get("next") if (folder / "source.json").is_file() else ""
        if when and record != "payments":
            seats = sid.endswith("/" + legislature.NAME)
            found.append({"id": sid, "place": owner, "record": record, "kind": "update", "title": title, "why": f"New members of {whose(place.name)} legislature start on {when}." if seats else f"A newer one may be out. {place.name}’s next was due on {when}.",
                          "lights": lights, "people": people or 0, "where": url, "file": "", "format": "", "known": "opened",
                          "notes": f"Run {source.shown(folder)}/extract.py again, as docs/legislatures.md says. If the state’s list still has the old members, say so and let it go." if seats else
                          "Add the new period to the folder that is there. If there is no newer one yet, say so and let it go.", "asked": 0, "score": 0, "next": when})
    return sorted(found, key=lambda i: (i["next"], i["id"]))


def loop(lit: Lit, files: list[dict]) -> tuple[dict, list[list[str]]]:
    """What an agent that keeps going is handed, after the records that wait for a reader: the files that light the most places,
    the records that are due, the first missing records of the places most people live in, and pages nobody has found."""
    index = {"files": sorted((i for i in files if i["kind"] == "load" and "/" not in i["place"] and i["known"] == "opened"),
                             key=lambda i: (-(i["lights"] or 1), -i["score"], i["id"])), "due": due(lit),
             "reads": sorted((i for i in files if i["kind"] == "check" and not i["pull"]), key=lambda i: (-i["people"], i["id"]))[:BEST]}
    places = sorted((p for state in registry.states() if state not in ("us", "tribes") for p in registry.places(state).values()
                     if p.active and p.population and p.kind != "district"), key=lambda p: (-p.population, p.id))
    first, find = [], []
    for n, place in enumerate(places[:DEEP + FURTHER]):
        missing = [r for r in starts(place) if (place.id, r) not in lit.filled][:EACH if n < DEEP else 1]
        if n < DEEP:
            first += [(-place.population / (1 + rank), f"{place.id}/{record}") for rank, record in enumerate(missing)]
        else:
            find += [f"{place.id}/{record}" for record in missing]
    ids = [id for _, id in sorted(first)]
    chunks = [ids[i:i + CHUNK] for i in range(0, len(ids), CHUNK)]
    index["links_from"] = len(chunks)
    chunks += [find[i:i + CHUNK] for i in range(0, len(find), CHUNK)]
    return {**index, "chunks": len(chunks), "size": CHUNK}, chunks


def _live(path) -> dict:
    said = json.loads(Path(path).read_text(encoding="utf-8")) if path else {}
    return said if isinstance(said, dict) else {}


def _bare(name: str) -> str:
    """seattle for Seattle, City of Seattle and seattle, so that a name and a part of an address can be the same."""
    plain = re.sub(r"[^a-z]", "", re.sub(r"\b(county|parish|borough|township|city|town|village)\b( of\b)?", " ", name.lower()))
    return re.sub(r"^(cityof|townof|villageof|countyof)", "", plain)


def document_hosts() -> list[str]:
    """Websites that keep documents for many places, each under its own name, such as legistar.com for seattle.legistar.com.
    They come from the addresses in our own records, so the list grows with them. A website where anybody can put a file
    isn't in it, because no place in our records has its own name there."""
    used = {(row["source"].split("/")[0], row[k]) for state in registry.states() for row in rows(state) for k in ("url", "file")}
    for path in [*source.PLACES.rglob("*.json"), *source.PLACES.rglob("*.md")]:
        state = path.relative_to(source.PLACES).parts[0]
        used |= {(state, url) for url in re.findall(r"https://[\w.-]+", path.read_text(encoding="utf-8", errors="ignore"))}
    hosts = {(state, host) for state, url in used if url for host in [rules._host(url)] if host.count(".") > 1}
    names = {state: {_bare(p.name) for p in registry.places(state).values() if p.kind in ("city", "town", "county", "state")} for state in {s for s, _ in hosts} & set(registry.states())}
    found = set()
    for state, host in hosts:
        label, parent = _bare(host.rsplit(".", 2)[0]), ".".join(host.split(".")[-2:])
        if len(label) > 3 and label in names.get(state, ()) and not rules._is_official(host, {}) and not rules._owners(host):
            found.add(parent)
    return sorted(found)


def write(build: Path, ledger=None, live=None) -> None:
    """`ledger` is a folder with the reads people did. `live` is a saved copy of civic.sh/live.json, for what is waiting and what people asked for."""
    said, best = _live(live), []
    folder = build / "site" / "wanted"
    folder.mkdir(parents=True, exist_ok=True)
    with closing(sqlite3.connect(f"file:{build / 'us.db'}?mode=ro", uri=True)) as db:
        lit = Lit(db)
    encode = lambda found: json.dumps(found, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    covers = {r["source"]: r["covers"].split("|") for state in registry.states() for r in rows(state)}
    count, files = 0, []
    for state in registry.states():
        if state != "us":
            found = items(state, lit, Path(ledger) if ledger else None, said)
            (folder / f"{state}.json").write_text(encode(found), encoding="utf-8")
            count += len(found)
            best += found[:BEST]
            files += [i for i in found if i["id"] in covers or i["kind"] == "check"]
    # What POST /send needs to tell a place's own website from anybody's. engine/check.py keeps the same rule.
    (folder / "hosts.json").write_text(encode({"shared": sorted(rules.shared_hosts()), "documents": document_hosts()}), encoding="utf-8")
    (folder / "about.json").write_text(encode({"covers": covers, "lit": sorted(lit.states)}), encoding="utf-8")
    best.sort(key=lambda i: (-i["score"], i["kind"], i["id"]))
    (folder / "us.json").write_text(encode(best[:BEST]), encoding="utf-8")
    index, chunks = loop(lit, files)
    keep = folder / "keep"
    shutil.rmtree(keep, ignore_errors=True)
    keep.mkdir()
    (keep / "index.json").write_text(encode(index), encoding="utf-8")
    for n, ids in enumerate(chunks):
        (keep / f"{n}.json").write_text(encode(ids), encoding="utf-8")
    print(f"Wrote {count:,} wanted records, and {sum(map(len, chunks)):,} for agents that keep going", flush=True)
