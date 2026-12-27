"""What would help most: the checked statewide files, each place's missing squares, and records nobody has read again.

`left`, `covering` and `says` serve `./civic show`. `write` makes build/site/wanted/<st>.json and us.json for the site and
the Worker, and about.json: the kinds of place each statewide file is for, its format, and the states with a light. keep/index.json is for agents that take one
thing after another. registry/order.json says which of its lists comes first. sets.json says how far each question in registry/sets is.
mcp/src/wanted.ts makes the same item for any place that is not in these files. Keep the two alike.
"""
from __future__ import annotations

import csv
import hashlib
import json
import re
import shutil
import sqlite3
from contextlib import closing
from datetime import date, timedelta
from functools import lru_cache
from pathlib import Path

from engine import check as rules, councils, github, legislature, records, registry, sets, source

FOLDER = registry.FOLDER / "wanted"
FIELDS = ("source", "record", "topic", "title", "publisher", "url", "file", "covers", "places", "years", "format", "access", "notes",
          "key", "table", "number", "totals", "like", "sets", "also")
HOW = ("key", "table", "number", "totals", "like")          # What the next agent would otherwise have to find out. engine/rows.py checks them.
EASY = {"csv": 0, "xlsx": 0, "xls": 0, "api": 1, "html": 2, "portal": 3, "pdf": 3}

ORDER = ("budget", "officials", "laws", "meetings", "spending", "audits", "elections", "taxes", "services", "results")
EASE = {"csv": 1, "xlsx": 1, "xls": 1, "api": 1, "pdf": .5, "html": .5, "portal": .3, "": .5}
KNOWN = {"opened": 1, "found": .5, "none": .25}
CHECK = .1          # A second read matters less than a first light
LARGEST = 20
EACH = 3
BEST = 400
FOUND = " A machine or a neighbor found this page. Open it first to see that it is the right one."
ENOUGH = 5          # Fewer people than this asking is never shown


@lru_cache(maxsize=None)
def rows(state: str) -> tuple[dict, ...]:
    path = FOLDER / f"{state}.csv"
    if not path.is_file():
        return ()
    with path.open(encoding="utf-8", newline="") as stream:
        # A line, or a file, from before a column was added is shorter.
        return tuple({**dict.fromkeys(FIELDS, ""), **row} for row in csv.DictReader(stream, restval=""))


def named(words: str) -> dict | None:
    """The file that somebody named by its address, such as vt/taxes-who-gets-it, also when the state has its folder and a part or a year is missing."""
    address = re.sub(r"^places/|/$", "", words.strip().lower())
    state = address.split("/")[0]
    return next((r for r in rows(state) if r["source"] == address), None) if re.fullmatch(r"[a-z]{2,6}/[a-z0-9-]+", address) else None


def any_year(address: str) -> str:
    """The name of a file without its year, because last year's stands on the same page under nearly the same name."""
    return re.sub(r"(?:19|20)\d{2}(?:[-_]?\d{2})?(?!\d)", "", str(address).rpartition("/")[2])


def closed(state: str, seen=()) -> dict[str, str]:
    """The rows that are done, and the folder that did each: its own, one that says it came from the row, or one that nobody listed and that uses its file.
    `seen` has the fingerprint of the file behind a row, from the weekly job, because one file can have two addresses."""
    ids, says, uses = {r["source"] for r in rows(state)}, {}, {}
    for folder in source.folders(state):
        if folder.parent != source.PLACES / state:
            continue
        s = source.read(folder, figures=False)
        if s.meta.get("wanted"):
            says[s.meta["wanted"]] = s.id
        elif s.id not in ids:
            # One workbook can hold two jobs, so a folder with a row of its own closes only that one. Several files can share one page, so a page closes nothing once there is a file.
            page, documents = s.meta.get("url"), (s.proof or {}).get("documents") or []
            uses |= {k: s.id for d in documents for k in (d.get("url"), d.get("sha256"), (page, any_year(d.get("url"))))} if s.proof else {page: s.id}
    seen, found = dict(seen), {}
    for r in rows(state):
        own = r["source"] if (source.PLACES / r["source"] / "source.json").is_file() else ""
        folder = own or says.get(r["source"]) or uses.get(r["file"] or r["url"]) or uses.get(seen.get(r["source"], "-")) or r["file"] and uses.get((r["url"], any_year(r["file"])))
        if folder:
            found[r["source"]] = folder
    return found


def unfilled() -> list[str]:
    """The rows with a file that don't say how to read it. Each is something an agent can find out in minutes."""
    return [r["source"] for state in registry.states() for r in left(state) if r["access"] == "open" and r["file"] and not all(r[k] for k in ("key", "totals", "like"))]


def waits() -> dict[str, str]:
    """The files that nobody brings in or up to date yet, neither an agent nor our weekly program, and why: registry/waits.json."""
    return json.loads((registry.FOLDER / "waits.json").read_text(encoding="utf-8"))


PAUSE = re.compile(r"\bwait (\d{1,3}) (second|minute)s? (?:each time|between)")


def pause(row: dict) -> int:
    """The seconds that the site of a file wants between two visits, when our list says so."""
    said = PAUSE.search(row.get("notes") or "")
    return int(said[1]) * (60 if said[2] == "minute" else 1) if said else 0


def waiting(row: dict) -> int:
    """The minutes that go by with waiting before all of its files are there."""
    return -(-pause(row) * len(row.get("also", "").split()) // 60)


def left(state: str, seen=()) -> list[dict]:
    """The files of one state that nobody has added, the ones that light the most places first."""
    done = closed(state, seen)
    found = [r for r in rows(state) if r["source"] not in done and r["record"] != "payments" and r["access"] != "none" and r["source"] not in waits()]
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


def add(item: dict, **more) -> dict:
    """An item with what else is known about it. What is empty is left out."""
    return {**item, **{k: v for k, v in more.items() if v}}


def mark(row: dict) -> str:
    """Changes when somebody makes the row better, and then what went wrong before no longer counts against it."""
    return hashlib.sha256("\0".join(row[k] for k in ("url", "file", "access", "notes", *HOW, "also")).encode()).hexdigest()[:8]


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
    # Minutes of work, and right every day after that. So it comes before anything that takes an hour. mcp/src/wanted.ts makes the same.
    easy = councils.fills(place.id, record)
    known = "opened" if easy else "found" if page else "none"
    share = 1 / (1 + councils.EASIEST.index(record) / 10) if easy else 1 / (1 + rank / 2)
    notes = (f"A program fills this from the place’s own meeting system, now and every day after that. There is no document to look for: ./civic new {place.id}/{record}"
             if easy else start["notes"] + (FOUND if page else ""))
    return {"id": f"{place.id}/{record}", "place": place.id, "record": record, "kind": "load", "title": f"{whose(place.name)} {records.NAMES[record].lower()}",
            "why": start["why"], "lights": 1, "people": place.population or 0, "where": page or registry.own_site(place), "file": "", "format": "",
            "known": known, "notes": notes, "asked": asked, "score": score(place.population, known, "", first, asked, share), "minutes": (15 if record == "laws" else 5) if easy else sets.MINUTES["document"], **({"easy": True} if easy else {})}


def confirm(place) -> dict:
    """A council whose papers are on a system we already read. A county has commissioners, a township trustees and a school district a board."""
    council = place.kind in ("city", "tribe")
    return {"id": f"{place.id}/laws", "place": place.id, "record": "laws", "kind": "confirm",
            "title": f"{whose(place.name)} council: who sits on it, and how each one voted" if council else f"Who decides for {place.name}, and how each one voted",
            "why": f"What will {whose(place.name) + ' council' if council else place.name} decide next, and how did each member vote?", "lights": 1, "people": place.population or 0, "where": sets.confirmable()[place.id], "file": "",
            "format": "", "known": "opened", "notes": "Its papers are on a system we already read. Check that it is the right council, and the program does the rest.", "asked": 0,
            "score": score(place.population, "opened", "api"), "minutes": sets.MINUTES["confirm"]}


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
        self.filled |= {(p, r) for p in registry.RUN_BY for r in records.RECORDS}      # The city runs these. Nobody is asked for their budget.
        self.states = {p.partition("/")[0] for p in self.places}
        self.sources = db.execute("""SELECT s.id,p.id,s.title,s.url,p.state,(SELECT count(DISTINCT place) FROM coverage WHERE source=s.pk AND own='loaded'),
            (SELECT max(x.population) FROM coverage c JOIN places x ON x.pk=c.place WHERE c.source=s.pk AND c.own='loaded')
            FROM sources s JOIN places p ON p.pk=s.place WHERE s.id NOT LIKE 'us/%' ORDER BY s.id""").fetchall()

    def first(self, place) -> int:
        """3 for the first light in a state, 2 for a place's first, otherwise 1."""
        return 1 if place.id in self.places else 2 if place.state in self.states else 3


def statewide(state: str, lit: Lit, asked: dict, pieces=(), live=None) -> list[dict]:
    """The checked files. A site that turns programs away needs a person to open it. One behind a sign-in is left out. A row with no file that our checker can
    open is something to find."""
    live = live or {}
    places = [p for p in registry.places(state).values() if p.active]
    home, found, gone = registry.place(state), [], set(live.get("gone") or ())
    for row in left(state, live.get("seen") or {}):
        if row["access"] == "sign-in":
            continue
        covered = [p for p in places if p.kind in row["covers"].split("|")]
        dark = [p for p in covered if (p.id, row["record"]) not in lit.filled]
        count = int(row["places"] or 0) or (1 if row["covers"] == "state" else 0)      # 0 when nobody has counted
        if not dark and row["source"] not in pieces:
            continue
        # A city's people are in its county too, so the largest kind counts once.
        by_kind = {}
        for p in dark or covered:
            by_kind[p.kind] = by_kind.get(p.kind, 0) + (p.population or 0)
        people = min(max(by_kind.values(), default=0) or home.population, home.population)          # Nobody counts who lives in some school districts.
        known, times = "opened" if row["access"] == "open" else "found", asked.get(row["source"], 0)
        share = min(1.0, count / len(covered)) if count and covered else 1.0
        item = add({"id": row["source"], "place": state, "record": row["record"], "kind": "load" if row["access"] == "open" else "link",
                    "title": row["title"], "why": asks(row, home), "lights": min(count, len(dark or covered) or count), "people": people,
                    "where": row["url"], "file": row["file"], "format": row["format"], "known": known, "asked": times,
                    "notes": row["notes"] + (f" Copy places/id/{legislature.NAME}, as docs/legislatures.md says." if row["source"].endswith("/" + legislature.NAME) else ""),
                    "score": score(people, known, row["format"], 1 if state in lit.states else 3, times, share)},
                   topic=row["topic"], minutes=sets.MINUTES["load"] + waiting(row), rev=mark(row), **{k: row[k] for k in (*HOW, "also")})
        what = "gone" if row["source"] in gone else "file" if not row["file"] or row["format"] == "portal" else "old" if row["format"] == "xls" else ""
        found.append(look(item, what) if what and row["access"] == "open" else item)
    return found


# What somebody has to find out about a row, and what to tell them. `looks` in mcp/src/wanted.ts has the rest: what two agents ran into, and how to read a file.
LOOK = {"file": ("Find the file: {title}", "We know the page, and nobody has found a file on it that a program can read.", "Find the file, or the address that its table comes from. If there is none, that is an answer too."),
        "gone": ("Find the file again: {title}", "The state moved this file, and the old address no longer works.", "Look on the same page first, and then on the publisher’s site."),
        "old": ("Find a newer kind of file: {title}", "The state gives it as an old .xls file, and our checker can’t open those.", "Look for the same table as .xlsx or .csv, or another official page that has it.")}


def look(item: dict, what: str) -> dict:
    """The same row, as something to find out. The result is a better line in registry/wanted, and no folder."""
    title, why, notes = LOOK[what]
    return {**item, "kind": "link", "title": title.replace("{title}", item["title"]), "why": why, "notes": f"{notes} {item['notes']}".strip(), "minutes": sets.MINUTES["link"],
            "row": f"registry/wanted/{item['place']}.csv"}


# What every state publishes somewhere, with the end of its address, what it is about, and the set that waits for it.
SUBJECTS = (("budget", "", "state", "its state budget", "state-budgets"), ("taxes", "", "county", "every property tax rate", "tax-rates"), ("spending", "", "county", "what its cities and counties spent", "local-spending"),
            ("spending", "schools", "school", "what its school districts spent", "school-money"), ("results", "schools", "school", "how its school districts are doing", "graduation"),
            ("results", "safety", "county", "the crimes reported to each police agency", "crime"), ("laws", "", "state", "how each of its legislators voted", ""),
            ("elections", "", "county", "election results by county", "elections"), ("audits", "", "county", "audits of its cities, counties and school districts", ""))


def unlisted(state: str, waits: dict) -> list[dict]:
    """What has no row in this state yet. Whoever looks writes the first one. `waits` are the sets by name, because some of them wait for it."""
    home, kinds = registry.place(state), {p.kind for p in registry.places(state).values() if p.active}
    there = {(r["record"], r["topic"] if r["topic"] in ("schools", "safety") else "" if r["topic"] == "general" else r["topic"]) for r in rows(state)}
    for folder in source.folders(state):
        if folder.parent == source.PLACES / state:
            s = source.read(folder, figures=False)
            there |= {(s.record, "")} | {(s.record, m.get("topic")) for m in s.measures.values()}
    found = []
    for record, topic, kind, words, set_id in SUBJECTS:
        if (record, topic) not in there and kind in kinds:
            found.append(add({"id": f"{state}/{record}" + f"-{topic}" * bool(topic), "place": state, "record": record, "kind": "link", "title": f"Where {home.name} publishes {words}",
                              "why": "Our list has no line for it yet.", "lights": 0, "people": home.population or 0, "where": registry.own_site(home), "file": "", "format": "", "known": "none",
                              "notes": "Find the official page and its file, and write the first line about it. If the state keeps none, write that down, with the page that says so.",
                              "asked": 0, "score": score(home.population, "none")}, topic=topic or "general", minutes=sets.MINUTES["link"], row=f"registry/wanted/{state}.csv", set=set_id in waits and waits[set_id].says()))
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
    return f"It would add {records.NAMES[record][0].lower() + records.NAMES[record][1:]} for {listed}" + ("." if covers == ["state"] else f" in {state.name}.")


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
            "where": where, "file": "", "format": "", "known": "opened", "notes": "", "asked": 0, "score": score(people, "opened", "csv", share=weight), "minutes": sets.MINUTES["check"], "pull": pull}


def largest(state: str) -> list:
    """The places most people live in. Special districts have no count of people."""
    found = [p for p in registry.places(state).values() if p.active and p.id != state and p.kind != "district" and p.population]
    return sorted(found, key=lambda p: (-p.population, p.id))[:LARGEST]


def items(state: str, lit: Lit, ledger=None, live=None, pieces=()) -> list[dict]:
    """Everything one state still needs, the most useful first."""
    live = live or {}
    asked = {a["id"]: a["times"] for a in live.get("asked", []) if a["times"] >= ENOUGH and a["id"].partition("/")[0] == state}
    found = {i["id"]: i for i in statewide(state, lit, asked, pieces, live)}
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


LAWS = ("Run ./civic check --online {} first. It opens every page and says which of the quoted words are gone. Open those sections, change the entries and quote the new words. "
        "Then look for amounts that are new this year, and for laws passed since.")


LATE = timedelta(days=60)


def due(lit: Lit, newer=None) -> list[dict]:
    """Published records that have to be brought up to date, the one for the most places first. `newer` are those the weekly job couldn't finish: [{"id", "file"}].
    The others have the day their next one is due in "next", and the Worker hands one out once that day has come. One with a kept script gets LATE more, because the
    weekly job looks for its file first."""
    stuck, found = {n["id"]: n.get("file") or "" for n in newer or ()}, []
    for sid, owner, title, url, home, lights, people in lit.sources:
        folder, place, record = source.PLACES / sid, registry.place(owner), source.SOURCE_NAME.fullmatch(sid.rpartition("/")[2])[1]
        held = source.read(folder, figures=False) if (folder / "source.json").is_file() else None
        when = held.meta.get("next") if held else ""
        if record == "payments" or not (when or sid in stuck):
            continue
        ours = newer is not None and when and (folder / "extract.py").is_file()
        after = "" if sid in stuck else (date.fromisoformat(when) + LATE).isoformat() if ours else when
        seats = sid.endswith("/" + legislature.NAME)
        found.append({"id": sid, "place": owner, "record": record, "kind": "update", "title": title,
                      "why": f"New members of {whose(place.name)} legislature start on {when}." if seats and when else
                      f"A newer one may be out. {place.name}’s next was due on {when}" + (", and our program didn’t find it." if ours else ".") if after else "A newer one is out, and our program couldn’t bring it in alone.",
                      "lights": lights, "people": people or 0, "where": url, "file": stuck.get(sid, ""), "format": "", "known": "opened",
                      "notes": "Open the state’s own list, as docs/legislatures.md says. If it still has the old members, say so and let it go. Don’t run the script that lies there: GitHub does that, in a closed container." if seats else LAWS.format(sid) if held and held.proof.get("words") else
                      "Add the new period to the folder that is there. If there is no newer one yet, say so and let it go.", "asked": 0, "score": 0, "minutes": sets.MINUTES["update"], "next": after})
    return sorted(found, key=lambda i: (-i["lights"], i["next"], i["id"]))


def in_set(item: dict, progress) -> dict:
    """The same item with the question it belongs to. A state's file is asked that question about its own state, and says first how many years it takes."""
    if progress is None or item["kind"] == "check":
        return item
    asks = {} if item["kind"] == "link" or "/" in item["place"] else {"why": progress.set.asks.replace("{place}", registry.place(item["place"]).name)}
    needs = progress.needs(item["id"]) if item["kind"] != "link" else ""
    told = item["notes"].startswith(needs)          # An item can come through here twice.
    notes = item["notes"] if told else f"{needs} {item['notes']}".strip()
    # Several years in one go are several files.
    longer = {"minutes": item["minutes"] - sets.MINUTES["load"] + sets.MINUTES["years"]} if not told and item["kind"] == "load" else {}
    return {**item, **asks, **longer, "notes": notes, "set": progress.says()}


def longer(id: str, progress, lit: Lit) -> dict:
    """A record that is there and holds too few years for a question. Its files are those of the years to add."""
    line, folder, years = progress.lines.get(id) or dict.fromkeys(FIELDS, ""), progress.inside[id], progress.short[id]
    s = source.read(source.PLACES / folder, figures=False)
    home, every = registry.place(s.place), [a for a in (line["file"], *line["also"].split()) if a]
    files = [a for a in every if any(str(y) in a for y in years)] or every or [""]
    lights = next((n for sid, *_, n, _ in lit.sources if sid == folder), 0) or int(line["places"] or 0)
    return add({"id": folder, "place": s.place, "record": s.record, "kind": "update", "title": f"Add {' and '.join(map(str, years))}: {s.meta['title']}", "why": "", "lights": lights,
                "people": home.population or 0, "where": s.meta["url"], "file": files[0], "format": line["format"], "known": "opened", "notes": line["notes"], "asked": 0,
                "score": score(home.population, "opened", line["format"])},
               topic=line["topic"] or "general", minutes=sets.MINUTES["update"] + waiting(line), rev=mark(line), years=years, also=" ".join(files[1:]), **{k: line[k] for k in HOW})


def piece(id: str, lit: Lit) -> dict | None:
    """One place's own record, for a set that needs it."""
    place, record = registry.place(id.rpartition("/")[0]), id.rpartition("/")[2]
    if place is None or place.id == place.state or place.state == "us" or (place.id, record) in lit.filled:
        return None
    if record == "laws" and place.id in sets.confirmable():
        return confirm(place)
    start = starts(place).get(record)
    return own(place, record, start, lit.pages.get((place.id, record), ""), lit.first(place), 0, 0) if start else None


def loop(lit: Lit, files: list[dict], progress: list[sets.Progress], missing=(), newer=None) -> dict:
    """What an agent that takes one thing after another is handed. registry/order.json says which list comes first."""
    ready = {i["id"]: i for i in files if i["kind"] == "load" and i["known"] == "opened" and "/" not in i["place"]}
    wide = lambda i: (-(i["lights"] or 1), -i["score"], i["id"])
    extended, top = {i["id"]: i for i in files if i["kind"] == "update"}, sets.first()
    near, taken = sorted(progress, key=lambda p: (p.set.id != top, len(p.set.pieces) - len(p.done), p.set.id)), set()
    ordered, before_all = [], []
    for p in near:
        found = [in_set(i, p) for id in p.left if id not in taken for i in [extended.get(p.inside.get(id)) or ready.get(id) or piece(id, lit)] if i]
        taken |= {i["id"] for i in found}
        # Of one question the piece for the most people comes first.
        found.sort(key=lambda i: (-(registry.place(i["place"]).population or 0), i["id"]))
        if p.set.id == top:
            before_all = found + [in_set(i, p) for i in files if i.get("row") and i["id"] in p.left]
        else:
            ordered += found
    finds = sorted([*(i for i in files if i.get("row")), *missing], key=lambda i: ("set" not in i, -i["people"], i["id"]))          # What a set waits for is found first.
    unread = {folder: p.says() for p in reversed(near) for folder in p.unread}
    updates = [i for i in due(lit, newer) if i["id"] not in waits()]
    return {"first": before_all, "sets": ordered, "files": sorted((i for i in ready.values() if i["id"] not in taken), key=wide), "finds": finds,
            # A date alone isn't a reason to come before a question that is almost answered.
            "due": [i for i in updates if not i["next"]], "dated": [i for i in updates if i["next"]],
            "confirms": [p.id for p in sorted((p for p in map(registry.place, sets.confirmable()) if p and p.active), key=lambda p: (-(p.population or 0), p.id)) if (p.id, "laws") not in lit.filled],
            # A set grows with every record in it that somebody reads.
            "reads": sorted((add(i, set=unread.get(i["id"])) for i in files if i["kind"] == "check" and not i["pull"]),
                            key=lambda i: (i.get("set", {}).get("id") != top, i["set"]["of"] - i["set"]["have"] if "set" in i else 1000, -i["people"], i["id"]))[:BEST]}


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


def council_systems() -> tuple[dict[str, str], set[str]]:
    """From registry/systems.tsv: whose each website is that no address says by itself, and the services where every council has a name of its own."""
    whose, services = {}, set()
    for id, found in councils.systems().items():
        place = registry.place(id)
        for row in found:
            host = rules._host(row["page"])
            if place and place.active and host and not rules._is_official(host, {}) and not rules._is_shared(host):
                whose[host] = place.id
                if row["system"] != "agendacenter" and host.count(".") > 1:
                    services.add(".".join(host.split(".")[-2:]))
    return whose, services


def write(build: Path, ledger=None, live=None) -> None:
    """`ledger` is a folder with the reads people did. `live` is a saved copy of civic.sh/live.json, for what is waiting and what people asked for."""
    said, best = _live(live), []
    folder = build / "site" / "wanted"
    folder.mkdir(parents=True, exist_ok=True)
    with closing(sqlite3.connect(f"file:{build / 'us.db'}?mode=ro", uri=True)) as db:
        lit = Lit(db)
    encode = lambda found: json.dumps(found, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    listed, ledger = [r for state in registry.states() for r in rows(state)], Path(ledger) if ledger else None
    made = {id: done for state in registry.states() for id, done in closed(state, said.get("seen") or {}).items()}
    lines = {r["source"]: r for r in listed}
    progress = [sets.Progress(s, made, ledger, lines) for s in sets.load(listed)]
    pieces = {}
    for p in sorted(progress, key=lambda p: (p.set.id == sets.first(), len(p.done) - len(p.set.pieces))):          # In two sets, the one nearest to done is said, or the one on top.
        pieces |= {id: p for id in p.set.pieces}
    count, files, missing = 0, [], []
    for state in registry.states():
        if state != "us":
            short = [longer(id, p, lit) for id, p in pieces.items() if id in p.short and p.inside[id].partition("/")[0] == state and p.inside[id] not in waits()]
            found = [in_set(i, pieces.get(i["id"])) for i in [*short, *items(state, lit, ledger, said, pieces)]]
            missing += unlisted(state, {p.set.id: p for p in progress}) if state != "tribes" else []
            (folder / f"{state}.json").write_text(encode(found), encoding="utf-8")
            count += len(found)
            best += found[:BEST]
            files += [i for i in found if i["id"] in lines or i["kind"] in ("check", "update")]
    # What POST /send needs to tell a place's own website from anybody's. engine/check.py keeps the same rule.
    whose, services = council_systems()
    (folder / "hosts.json").write_text(encode({"shared": sorted(rules.shared_hosts()), "documents": sorted({*document_hosts(), *services})}), encoding="utf-8")
    (folder / "systems.json").write_text(encode(dict(sorted(whose.items()))), encoding="utf-8")
    (folder / "about.json").write_text(encode({"covers": {r["source"]: r["covers"].split("|") for r in listed}, "formats": {r["source"]: r["format"] for r in listed}, "lit": sorted(lit.states),
                                               "confirm": dict(sorted(sets.confirmable().items()))}), encoding="utf-8")
    best.sort(key=lambda i: (-i["score"], i["kind"], i["id"]))
    (folder / "us.json").write_text(encode(best[:BEST]), encoding="utf-8")
    index = loop(lit, files, progress, missing, said.get("newer"))
    shutil.rmtree(folder / "keep", ignore_errors=True)
    (folder / "keep").mkdir()
    (folder / "keep" / "index.json").write_text(encode(index), encoding="utf-8")
    offered = {i["id"] for i in index["first"] + index["sets"]}
    (build / "site" / "sets.json").write_text(encode([p.site(offered) for p in progress if p.set.pieces]), encoding="utf-8")
    print(f"Wrote {count:,} wanted records. For agents that keep going: " + ", ".join(f"{len(found):,} {name}" for name, found in index.items()), flush=True)
