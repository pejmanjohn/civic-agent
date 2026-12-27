"""Which system each council uses, and the daily run that brings the ones we show up to date."""
from __future__ import annotations

import csv
import json
import re
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from functools import lru_cache
from urllib.parse import urlsplit

from engine import agendacenter, council, legistar, registry, source

SYSTEMS = registry.FOLDER / "systems.tsv"
ADAPTERS = {"legistar": council.RECORDS, "agendacenter": ("meetings",)}      # What each one can fill.
# Where these systems keep their customers' pages and files. Their robots.txt says no, or shuts out AI crawlers by name.
STAY_OUT = (".granicus.com", ".primegov.com", ".civicweb.net", ".diligentoneplatform.com", ".diligent.community", ".destinyhosted.com", ".boarddocs.com", ".civicclerk.com", ".legistar1.com")
AT_ONCE = 8         # Different systems wait for each other only when they share a service.


@lru_cache(maxsize=1)
def systems() -> dict[str, list[dict]]:
    """Some places have two, because they changed from one to another or keep one for old meetings."""
    found = defaultdict(list)
    with SYSTEMS.open(encoding="utf-8", newline="") as stream:
        for row in csv.DictReader(stream, delimiter="\t"):
            found[row["place"]].append(row)
    return found


def adapter(place_id: str) -> dict | None:
    """The system of this council, when a program may read it and we have one that can. The one that knows the votes comes first."""
    rows = {r["system"]: r for r in systems().get(place_id, ()) if r["may_read"] == "yes"}
    return next((rows[name] for name in ADAPTERS if name in rows), None)


def where(place_id: str, record: str) -> list[str]:
    """What to tell somebody who wants this council's record, before they look for it themselves."""
    if fills(place_id, record):
        return [f"A program fills this from the city's own meeting system: ./civic new {place_id}/{record}"]
    rows = systems().get(place_id, ())
    said = []
    for row in rows:
        if row["system"] == "agendacenter":
            said.append(f"The agendas and minutes are on its own site, {row['page']}. Votes are in the minutes. The newest ones are the place to start.")
        elif row["may_read"] == "ended":
            said.append(f"Its old calendar, {row['page']}, has ended. Look for the new one on the place's own site.")
        elif row["may_read"] == "no":
            said.append(f"Its meetings are on {row['page']}. That site tells programs to stay out, so don't open it with one. Look for the minutes on the place's own site" + (f", starting at {row['found_on']}." if row["found_on"] and not shut(row["found_on"]) else "."))
        elif row["may_read"] == "ask":
            said.append(f"Its meetings are on {row['page']}. That site shuts out AI crawlers by name, so don't read it with an agent. A person can open it, and the link is welcome.")
        elif row["may_read"] == "yes":
            said.append(f"Its meetings are on {row['page']}. Programs may read it, one page at a time and slowly.")
    return said


def fills(place_id: str, record: str) -> bool:
    """Can a program make this whole record?"""
    return record in ADAPTERS.get((adapter(place_id) or {}).get("system"), ())


ROLL = ("members.csv", "votes.csv")


def has_a_roll(source_id: str) -> bool:
    """May this record have a list of members and their votes? Only a council's own votes, where the city's system can be asked for the same names. Anywhere else such a list
    would only say that somebody holds an office, and the check for private names would believe it."""
    place_id, _, record = source_id.rpartition("/")
    return record == "laws" and fills(place_id, "laws")


EASIEST = ("meetings", "officials", "laws")      # A calendar asks nothing of its reader. Votes need somebody to read their titles.


def easy(place_id: str, squares: dict) -> list[str]:
    """The records of this place that aren't here, and that a program can bring in from its meeting system."""
    return [r for r in EASIEST if fills(place_id, r) and r in squares and squares[r].get("own") != "loaded"]


@lru_cache(maxsize=1)
def _shut() -> frozenset[str]:
    return frozenset(urlsplit(r["page"]).hostname or "" for rows in systems().values() for r in rows if r["may_read"] not in ("yes", "ended"))


def shut(address: str) -> bool:
    """Is this on a website that programs have to stay out of, or that nobody has settled yet? No agent is sent there."""
    host = (urlsplit(address).hostname or "").lower()
    return host in _shut() or host.endswith(STAY_OUT)


def leads(state: str = "") -> list[dict]:
    """Where a council's records are, in the shape of registry/leads. A site that tells programs to stay out is never one of them: then it is the place's own page that links there."""
    found = []
    for place_id, rows in systems().items():
        if state and place_id.partition("/")[0] != state:
            continue
        system = adapter(place_id)
        open_page = next((r["page"] for r in rows if r["may_read"] == "yes"), "")
        page = system["page"] if system else open_page or next((r["found_on"] for r in rows if r["found_on"] and not shut(r["found_on"])), "")
        for record in ADAPTERS[system["system"]] if system else ("meetings",) if page else ():
            title = {"officials": "Council members and their terms", "meetings": "Council meetings, agendas and minutes", "laws": "How the council voted"}[record]
            found.append({"place": place_id, "record": record, "topic": "general", "title": title, "url": page, "updated": rows[0]["checked"]})
    return found


def made(item) -> bool:
    """Is this folder only what a program makes for this council? Anything more in it, and it is checked like everybody else's."""
    system = adapter(item.place)
    return bool(item.meta.get("adapter") and system and item.meta["adapter"] == system["system"] and item.folder.name == item.record and fills(item.place, item.record)
                and not item.measures and not item.notes and not item.corrections and not list(item.folder.glob("figures*")))


def hosts(system: dict) -> list[str]:
    """The council's own meeting site, and the service its pages come from."""
    own = urlsplit(system["page"]).hostname or ""
    return [own, "webapi.legistar.com"] if system["system"] == "legistar" else [own]


@dataclass
class Day:
    place: str
    changed: list[str]
    stopped: str = ""
    asked: int = 0
    left_out: dict | None = None
    rows: dict | None = None
    ours: bool = False      # Our mistake, and not a city that didn't answer.


def lit(place_id: str) -> tuple[str, ...]:
    """Which of its three records a program already keeps for this council."""
    return tuple(r for r in council.RECORDS if (p := source.PLACES / place_id / r / "source.json").is_file() and json.loads(p.read_text(encoding="utf-8")).get("adapter") in ADAPTERS)


def update(place_id: str, today: date, records=(), whole: bool = False, pause: float = legistar.PAUSE) -> Day:
    """One council, from its system to its folders. When something is wrong the folders stay as they were. The daily run fills only the records that are there."""
    place, system = registry.place(place_id), adapter(place_id)
    if not place or not system:
        return Day(place_id, [], "we have no program for its meeting system")
    try:
        if system["system"] == "agendacenter":
            return _agendas(place, system, today)
        ids, body = [int(b.partition(":")[0]) for b in system["bodies"].split("|")], system["bodies"].split("|")[0].partition(":")[2]
        records = records or lit(place_id) or council.RECORDS
        first = whole or not set(records) <= set(lit(place_id))
        since = today - timedelta(council.BACK if first else council.AGAIN)
        read = legistar.read(system["client"], ids, today, since, (lambda *_: False) if first else council.fresh(place), council.AHEAD, pause, seats=set(records) == {"officials"})
        found = council.rows(place, read, body, system["page"], today, int(system["seats"] or 0), ours="laws" not in records or "laws" in lit(place_id))
        changed = council.write(place, system, body, read, found, today, records)
        return Day(place_id, changed, "", read.asked, dict(found.left_out), {r: len(getattr(found, r)) for r in (*council.RECORDS, "votes")})
    except council.Stopped as error:
        return Day(place_id, [], str(error))


def _council_of(read) -> str:
    """The newest name among the boards on the page that are the council."""
    return next((m.body for m in sorted(read.meetings, key=lambda m: m.date, reverse=True) if m.council), "")


def _agendas(place, system, today):
    read = agendacenter.read(system["page"], today, today - timedelta(council.BACK), council.AHEAD, here=place.name)
    rows = agendacenter.rows(place, read, today)
    body = _council_of(read)
    if not rows:
        raise council.Stopped("no agenda on its page is from the last months or for the next ones")
    if not lit(place.id) and not any(council.is_council(r["title"], place.name) and r["status"] != "cancelled" for r in rows):
        raise council.Stopped("no agenda on its page is surely one of the council's own")
    changed = council.write(place, system, body, read, council.Rows([], rows, [], [], council.Counter()), today, ("meetings",))
    return Day(place.id, changed, "", read.asked, {}, {"meetings": len(rows)})


@dataclass
class Again:
    compared: int
    wrong: list[str]
    unread: int = 0         # New or changed rows that nobody asked the city about.
    retitled: list[str] = ()


FINALS = 40              # Final votes whose day is looked up in one check.
MEETINGS = 4            # Past meetings whose votes are all counted again in one check.
MOST_MEETINGS = 16      # The same, with the older ones that something we say rests on.
SAME = ("date", "until", "text", "status", "url", "doc", "where", "record", "place")


def about_votes(item) -> bool:
    """Does anything here say that this holds a council's votes? Its name, its source.json or one of its lines. Whoever sends a folder can change any one of them."""
    place = registry.place(item.place) if item.place else None
    return bool(place and place.kind not in ("state", "country") and "laws" in {item.folder.name.partition("-")[0], *(item.meta.get("records") or ()), *(row["record"] for row in item.entries)})


def named(item, cleared=()) -> dict[str, str]:
    """The entries of a council's votes whose title may name a private person, with a plain title to use instead. Also in a folder that somebody made by hand. Whoever calls this must not print the title."""
    if not about_votes(item):
        return {}
    people = [r["name"] for r in council.load(item.folder, "members.csv", ("name",))] + [r["text"] for r in council.load(item.folder.parent / "officials", "entries.csv", ("text",))]
    public, found = council.public_names(people), {}
    whole = [w for w in cleared if len(re.findall(r"[^\W\d_]{2,}", w)) > 1]          # A company's name, and never a single word, which could switch this off.
    for row in item.entries:
        title = row["title"]
        for words in whole:             # "not_private" in source.json: a company or a public office, with how somebody knows.
            title = re.sub(rf"(?<!\w){re.escape(words)}(?!\w)", "the city", title)
        plain = council.screened(title, public, here=registry.place(item.place).name)
        if plain != title and row["title"] != council.NOT_SHOWN:
            found[row["id"]] = plain
    return found


def _item(entry: str) -> int:
    """The item of a vote in the city's system. "item-12-1" is another vote on item 12, from the clerk's notes. 0 when there is none."""
    found = re.fullmatch(r"item-(\d+)", council.of_item(entry))
    return int(found[1]) if found else 0


def reread(folder, today: date, was: dict[str, dict], was_votes: set[tuple], most: int = 400, pause: float = legistar.PAUSE) -> Again:
    """Ask the city's system again about every row that main doesn't have just so, `most` votes at a time. With nothing new, the last split meeting is a sample."""
    place_id, record = folder.parent.relative_to(source.PLACES).as_posix(), folder.name
    place, system = registry.place(place_id), adapter(place_id)
    ours = {r["id"]: r for r in council.load(folder, "entries.csv", source.ENTRY_FIELDS)}
    votes = {tuple(v[k] for k in council.VOTE) for v in council.votes(folder)}
    touched = {v[0] for v in votes ^ was_votes}
    new = {id: r for id, r in ours.items() if id in touched or any(r[k] != was.get(id, {}).get(k) for k in SAME)}
    since, unread = today - timedelta(council.BACK), 0
    if system["system"] == "agendacenter":
        read = agendacenter.read(system["page"], today, since, council.AHEAD, here=place.name)
        theirs = {r["id"]: r for r in agendacenter.rows(place, read, today)}
        meta = json.loads((folder / "source.json").read_text(encoding="utf-8"))
        newest = max((int(id.removeprefix("meeting-")) for id in ours if id[8:].isdigit()), default=0)
        ask = {id: r for id, r in (new or ours).items() if r["date"] >= since.isoformat()}
        calls, says = _council_of(read), meta.get("body", "")
        named = [f"source.json: the site calls its council \"{calls[:80]}\""] if says != council.tidy(calls) else []
        week = (today + timedelta(council.AHEAD - 7)).isoformat()
        named += [f"{id}: it is on the page and not here" for id in sorted(theirs.keys() - ours.keys()) if int(id[8:]) < newest and theirs[id]["date"] <= week]          # A higher number, or a later day, may have come since.
        if (meta.get("headline") or {}).get("answers", "").endswith(council.NOT_OUT) and not (council.by_agendas("", "", place.name, list(theirs.values()), today.isoformat(), read.unsure) or {}).get("answers", "").endswith(council.NOT_OUT):
            named.append("source.json: the headline says that no agenda is out, and one is there, or something that may be one")
        return Again(len(ask), named + _differ(ask, theirs, today, True), len(new) - len(new.keys() & ask.keys()))
    ids, body = [int(b.partition(":")[0]) for b in system["bodies"].split("|")], system["bodies"].split("|")[0].partition(":")[2]
    meeting = lambda r: r["where"].partition(",")[0].removeprefix("meeting ")
    ask, only, chosen = new or ours, {0}, set()
    if record == "laws":
        if not new:
            split = {v[0] for v in votes}
            one = next((r for r in ours.values() if r["id"] in split), next(iter(ours.values())))
            new_enough = [r for r in ours.values() if meeting(r) == meeting(one)][:12]
        else:
            new_enough = list(new.values())[:most]
        ask = {r["id"]: r for r in new_enough}
        only, chosen = {_item(id) for id in ask}, {meeting(r) for r in ask.values()}
    if record == "meetings":        # How many votes a past meeting had is only known by asking for each of them.
        past = sorted((r for r in new.values() if r["date"] <= today.isoformat() and r["status"] != "cancelled"), key=lambda r: r["date"], reverse=True)
        # Older ones too, when something rests on them: a line that says something else than the one on the site, and all since the last split vote, because the headline says that there was none after it.
        last_split = _last_split(folder.parent / "laws")
        again = past[:MEETINGS] + [r for r in past[MEETINGS:] if r["id"] in was or r["date"] >= last_split][:MOST_MEETINGS - MEETINGS]
        chosen, only, unread = {meeting(r) for r in again}, None, len(past) - len(again)
    if record != "officials" and ask:
        since = min(date.fromisoformat(r["date"]) for r in ask.values())
        since = min(since, today)
    # Who votes there, by our own record. A split vote is always asked for by itself, and so is anything that differs.
    people = {int(m) for f in (folder.parent / "laws", folder) for v in council.load(f, "members.csv", ("member",)) if (m := v["member"]).isdigit()}
    read = legistar.read(system["client"], ids, today, since, lambda m, _: str(m) not in chosen, council.AHEAD, pause, only, seats=record == "officials", people=people, sure={_item(v[0]) for v in votes})
    look = lambda: council.rows(place, read, body, system["page"], today, int(system["seats"] or 0), ours=bool(was))
    differ = lambda: _differ(ask, {r["id"]: r for r in getattr(found, record)}, today, record != "laws", {f"meeting-{m.id}" for m in read.meetings if m.held})
    found = look()
    if read.by_member and (doubt := {n for w in differ() if (n := _item(id := w.partition(":")[0]) or id)} | {_item(v["entry"]) for v in found.votes} & read.by_member):
        legistar.ask_each(legistar.Service(system["client"], pause), [i for i in read.items if i.id in read.by_member and doubt & {i.id, f"meeting-{i.meeting}"}])
        found = look()
    theirs, wrong = {r["id"]: r for r in getattr(found, record)}, differ()
    claims, last = [], council.finals(read)
    for row in (r for r in ask.values() if record == "laws" and council.LAST.search(r["text"])):
        day = datetime.strptime(council.LAST.search(row["text"])[0], "The final vote was on %B %d, %Y.").date().isoformat()
        # The city has just shown us that vote, and every meeting after it.
        if not (day > row["date"] and last.get(row["url"]) == day and all(m.read and not m.held for m in read.meetings if m.council and day < m.date <= today.isoformat())):
            claims.append((row, day))
    known = {i.id: i for i in read.items}
    for row, day in claims[:FINALS]:
        item = known.get(_item(row["id"]))
        if day <= row["date"] or day != legistar.final_day(system["client"], row["url"].rpartition("=")[2], ids, today, pause, *((" ".join(item.title.split()), item.file) if item else ())):
            wrong.append(f"{row['id']}: the final vote wasn't on {day}")
    unread += len(claims[FINALS:])
    mine, city = ([dict(zip(council.VOTE, v)) for v in sorted(rows) if v[0] in ask] for rows in (votes, {tuple(v[k] for k in council.VOTE) for v in found.votes}))
    cast = lambda rows: {(v["entry"], v["member"], v["vote"]): v["name"] for v in rows}
    wrong += [f"{e}: \"{vote}\" for member {m}, {({**cast(city), **cast(mine)})[e, m, vote][:40]}, is only {'here' if (e, m, vote) in cast(mine) else 'there'}" for e, m, vote in sorted(cast(mine).keys() ^ cast(city).keys())]
    wrong += _who(mine, city, [(str(m.id), council.seat(m, body)) for m in read.members])
    retitled = [id for id, r in ask.items() if record == "laws" and id in theirs and r["title"] != theirs[id]["title"]]
    return Again(len(ask) + len(mine), wrong, unread + len(new) - len(new.keys() & ask.keys()), retitled)


def _last_split(laws) -> str:
    """The day of the vote that the headline of a council's record is about. "" when it has no split vote, so that every meeting counts."""
    days = [r["date"] for r in council.load(laws, "entries.csv", source.ENTRY_FIELDS) if r["status"] == "done" and (c := re.match(r".+?, (\d+) to (\d+)\.", r["text"])) and int(c[1]) and int(c[2])]
    return max(days, default="")


def _who(mine, city, listed) -> list[str]:
    """Is each member called what the city calls them? We keep one name and one seat for each person, and the city's own list can hold several over time. So ours has to be one of theirs."""
    theirs, wrong = defaultdict(lambda: defaultdict(dict)), []
    for v in city:
        for k in ("name", "place", "seat"):
            theirs[v["member"]][k][council.shown(v[k])] = v[k]
    for m, seat in listed:
        if m in theirs:
            theirs[m]["seat"][council.shown(seat)] = seat
    for m, v in {v["member"]: v for v in mine if v["member"] in theirs}.items():
        for k in ("name", "place", "seat"):
            if council.shown(v[k]) not in theirs[m][k]:
                wrong.append(f"member {m}: the {k} is {council.apart(council.shown(v[k]), next(iter(theirs[m][k])))}")
    return wrong


COUNTED = re.compile(r"(?:The council decided \d+ things?\. The city's record doesn't say how each member voted\.|The council voted \d+ times?\.(?: (?:(?:No vote|One vote|None that we can read) was split|\d+ votes were split|How isn't here, because the city's own record of it doesn't add up)\.)?"
                     r"(?: A list of \d+ items passed together, \d+ to \d+\.)?(?: (?:One vote is|\d+ votes are) left out here, because the city's own record of (?:it|them) doesn't add up\.)?(?: \d+ more things? (?:was|were) decided without a count of (?:its|their) own\.)?"
                     r"(?: (?:That vote is|One of these votes is|(?:\d+|All) of these votes are) from the clerk's notes\.)?"
                     r"|The city's online list is final, and it shows no votes\.)$")          # Every way that council._meeting() counts. Its test makes them all.


def _differ(ask, theirs, today, titles=False, uncounted=frozenset()) -> list[str]:
    """What the city says otherwise. `uncounted` are meetings with final minutes whose votes weren't asked for. Theirs has to end in a sentence of ours that counts them."""
    wrong = []
    for id, row in ask.items():
        new = theirs.get(id)
        if not new:
            wrong.append(f"{id}: it isn't there now")
            continue
        for field in (*SAME, *(("title",) if titles else ())):
            here, there = row[field], new[field]
            if field == "text" and (last := council.LAST.search(here)):     # The final vote may be in a meeting that isn't read again here. reread() asks for its day.
                there = council.SOON.sub(last[0], there, count=1)
            if field == "text" and id in uncounted:
                there = there.removesuffix("The minutes aren't final yet.")
                here = COUNTED.sub("", here) if COUNTED.search(here) else here + " "
            if here != there:
                wrong.append(f"{id}: {field} is \"{new[field][:80]}\" there")
    return wrong


def ours() -> list[str]:
    """The councils on the site that a program keeps up to date."""
    found = []
    for folder in sorted({p.parent.parent for r in council.RECORDS for p in source.PLACES.glob(f"??/*/{r}/source.json")}):
        if lit(folder.relative_to(source.PLACES).as_posix()):
            found.append(folder.relative_to(source.PLACES).as_posix())
    return found


def run(places: list[str], today: date | None = None, whole: bool = False, pause: float = legistar.PAUSE) -> list[Day]:
    """Every council on the list. One that is down or odd is told about, and never stops the others."""
    def safe(place_id):
        try:
            return update(place_id, today, whole=whole, pause=pause)
        except Exception as error:      # One city's surprise must not cost the other cities their day.
            return Day(place_id, [], f"our program failed ({type(error).__name__}: {str(error)[:80]})", ours=True)
    today = today or date.today()
    with ThreadPoolExecutor(AT_ONCE) as pool:
        return list(pool.map(safe, places))


def says(days: list[Day]) -> list[str]:
    changed, stopped = [d for d in days if d.changed], [d for d in days if d.stopped]
    lines = [f"{len(days)} councils read. {len(changed)} have something new. {len(stopped)} stay as they were."]
    lines += [f"  {d.place}: {', '.join(c.rsplit('/', 1)[1] for c in d.changed)}" for d in changed]
    return lines + [f"  {d.place}: nothing changed, because {d.stopped}." for d in stopped]


KEPT = ("title", "publisher", "added_by", "beside")


def over(copy) -> list[str]:
    """Lay the daily run's folders over ours, for the councils that are on the site. Words that somebody made better in main stay better, as long as they name nobody."""
    laid = []
    for path in sorted(copy.glob("places/??/*/*/source.json")):
        name = path.parent.relative_to(copy / "places").as_posix()
        ours = source.PLACES / name
        if not adapter(name.rpartition("/")[0]) or not (ours / "source.json").is_file():
            continue
        theirs, mine = (json.loads((f / "source.json").read_text(encoding="utf-8")) for f in (path.parent, ours))
        if mine.get("adapter") != theirs.get("adapter") or mine["retrieved"] > theirs["retrieved"]:
            continue
        titles = {r["id"]: r["title"] for r in council.load(ours, "entries.csv", source.ENTRY_FIELDS)} if ours.name == "laws" else {}
        public = council.public_names([r["name"] for r in council.load(ours, "members.csv", ("name",))] + [r["text"] for r in council.load(ours.parent / "officials", "entries.csv", ("text",))])
        here = registry.place(name.rpartition("/")[0]).name
        rows = council.at_home(council.load(path.parent, "entries.csv", source.ENTRY_FIELDS), adapter(name.rpartition("/")[0]))
        files = {"entries.csv": council.table([{**r, "title": council.better(titles.get(r["id"], ""), council.screened(r["title"], public, here=here), public, here)} for r in rows], source.ENTRY_FIELDS),
                 "source.json": json.dumps({**theirs, **{k: mine[k] for k in KEPT if k in mine}}, indent=2, ensure_ascii=False) + "\n"}
        for other in ("votes.csv", "members.csv", "proof.json"):
            if (path.parent / other).is_file():
                files[other] = (path.parent / other).read_text(encoding="utf-8")
        for file, text in files.items():
            (ours / file).write_text(text, encoding="utf-8")
        laid.append(name)
    return laid
