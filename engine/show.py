"""What civic.sh knows about one place, what is missing, and what would help most."""
from __future__ import annotations

import csv
import json
import re
import sqlite3
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from dataclasses import dataclass, field
from functools import lru_cache

from engine import council, councils, github, national, opening as words, records, registry, site, source, wanted
from engine.facts import CHANGES, MONTHS, lower, when

WIDTH = 118


@dataclass
class Square:
    record: str
    own: str = "none"                     # none, link or loaded
    sources: list = field(default_factory=list)
    years: tuple = ()                     # the first and last period, each with the year it starts
    link: str = ""
    elsewhere: str = ""
    see: str = ""
    inside: int = 0                       # places inside this one that this one's own sources fill
    example: str = ""
    partial: bool = False

    def missing(self):
        return (self.partial or self.own != "loaded") and not self.inside and not self.elsewhere

    def words(self, place) -> str:
        if self.inside:
            some = "1 place" if self.inside == 1 else f"{self.inside:,} places"
            own = self.own_words(place)
            return f"{some} in {place.name} {'has' if self.inside == 1 else 'have'} it, such as {registry.place(self.example).name} ({self.example})" + (f". {own}" if self.own == "loaded" else "")
        return self.own_words(place)

    def own_words(self, place) -> str:
        if self.own == "loaded":
            owners = {s.rpartition("/")[0] for s in self.sources}
            whose = f"From {place.name}'s own records" if place.id in owners else f"From {registry.place(sorted(owners)[0]).name}'s records"
            first, last = (p for _, p in self.years) if self.years else ("", "")
            return ("Partly here. " if self.partial else "") + whose + (f", {first} to {last}" if first != last else f", {first}" if first else "")
        if self.elsewhere:
            return self.elsewhere
        if self.own == "link":
            return "Here is the official page. Nobody has loaded it yet"
        return "Not here yet"


def squares(place) -> dict[str, Square]:
    """The squares this place can have, from its own folders and its county's and state's."""
    found = {r: Square(r) for r in records.applies(place)}
    if place.id in registry.RUN_BY:
        city = registry.place(registry.RUN_BY[place.id])
        for square in found.values():
            square.elsewhere, square.see = f"{city.name} runs this for {place.name}. It has no government of its own", city.id
    owners = [place.id] + [c for c in place.counties if c != place.id]
    if place.state != place.id:
        owners.append(place.state)
    for owner in owners:
        for folder in _direct(owner):
            try:
                s = source.read(folder, figures=False)
            except source.SourceError:
                continue
            _fill(found, s, place, owner == place.id)
    return found


@lru_cache(maxsize=None)
def reaches(folder, place_id) -> dict[str, tuple[str, ...]]:
    """For each record, the places inside this one that a source fills, the largest first."""
    s = source.read(folder, figures=False)
    mine = {name: m["record"] for name, m in s.measures.items() if m.get("record") and not m.get("whose")}
    pairs = {(row["place"], row["record"]) for row in s.entries}
    for path in source.figure_files(folder):
        with source._open(path, source.BIGGEST_FILE) as stream:
            said = stream.read()
        held = set(re.findall(r"(?m)^([^,\n]+),([^,\n]+),", said)) if said.startswith("place,measure,") else {(r["place"], r["measure"]) for r in source.rows(folder, s.meta)}
        pairs |= {(place, mine[name]) for place, name in held if name in mine}
    found = {}
    for place, record in pairs:
        p = registry.place(place)
        if p and place != place_id:
            found.setdefault(record, []).append(p)
    return {r: tuple(p.id for p in sorted(ps, key=lambda p: (p.kind == "county", -(p.population or 0), p.id))) for r, ps in found.items()}


def _direct(owner):
    here = source.PLACES / owner
    if not here.is_dir():
        return []
    return sorted(p for p in here.iterdir() if p.is_dir() and source.SOURCE_NAME.fullmatch(p.name) and (p / "source.json").is_file())


def _fill(found, s, place, own):
    years = {}
    for row in national.rows_for(s.folder, place.id, s.meta):
        m = s.measures.get(row["measure"], {})
        if m.get("whose", place.id) != place.id:
            continue
        record = m.get("record") or s.record
        year = records.period_year(row["period_type"], row["period"])
        if year:
            whole = row["period"].replace("FY", "") if row["period_type"] not in ("month", "quarter") else str(year)
            years.setdefault(record, []).append((year, whole))
    for row in s.entries:
        if row["place"] == place.id and row["date"][:4].isdigit():
            years.setdefault(row["record"], []).append((int(row["date"][:4]), row["date"][:4]))
    for record, had in years.items():
        if record in found:
            square = found[record]
            square.partial = (square.own != "loaded" or square.partial) and s.partial(record)
            square.own = "loaded"
            square.sources.append(s.id)
            square.years = (min([*square.years[:1], *had]), max([*square.years[1:], *had]))
    inside = reaches(s.folder, place.id) if own and place.kind in ("state", "county") else {}
    for record, places in inside.items():
        if record in found and len(places) > found[record].inside:
            found[record].inside, found[record].example = len(places), places[0]
            found[record].sources += [s.id] * (s.id not in found[record].sources)
    if own and not years and not inside:
        for record in s.meta.get("records") or [s.record]:
            square = found.get(record)
            if square and square.own != "loaded":
                square.own, square.link = "link", s.meta.get("url", "")
                square.sources.append(s.id)
                square.elsewhere, square.see = s.meta.get("none") or "", s.meta.get("see") or ""


def big(value: float, unit: str = "") -> str:
    """$612.3 million, 238,429, 41.2%"""
    sign = "-" if value < 0 else ""
    value = abs(value)
    if unit == "percent":
        return f"{sign}{value:.1f}%"
    dollar = "$" if unit.startswith("usd") else ""
    for size, name in ((1e12, "trillion"), (1e9, "billion"), (1e6, "million")):
        if value >= size:
            return f"{sign}{dollar}{value / size:.{0 if value / size >= 100 else 1}f} {name}"
    return f"{sign}{dollar}{value:,.0f}" if value >= 100 or value == int(value) else f"{sign}{dollar}{value:,.2f}"


FIRST = ("spending/total", "spending/per_student", "services/students", "taxes/debt", "results/graduation", "about/population")


NEVER_FIRST = {"results/crime", "about/income", "about/rent"}   # They describe the residents, or depend on who reports.


def national_words(place, most: int = 3) -> list[str]:
    """Two or three true sentences from national records."""
    facts = [f for f in national.facts(place.id) if f.same_as not in NEVER_FIRST and (f.same_as != "about/population" or f.period != place.population_year)]
    facts = sorted(facts, key=lambda f: (FIRST.index(f.same_as) if f.same_as in FIRST else 99, f.source))
    said, used = [], set()
    for fact in facts:
        if fact.source in used or len(said) == most:
            continue
        used.add(fact.source)
        year = lower(when(fact.through)) if fact.period.startswith("FY") and fact.through else "in " + fact.period.replace("FY", "fiscal year ")
        value = big(fact.value, fact.unit)
        text = f"{fact.label}: {value} {year} ({fact.publisher})."
        if fact.same_as == "about/population":
            text = f"{fact.value:,.0f} people lived in {place.name} {year} ({fact.publisher})."
        people = fact.same_as == "spending/total" and national.residents(place, fact.through or f"{records.period_year(fact.period_type, fact.period)}-12-31")
        if people:
            text = f"{fact.label}: {value}, about {big(fact.value / people, 'usd')} for each person, {year} ({fact.publisher})."
        said.append(text)
    return said


DOES = {
    "highway": "Roads", "fire": "Fire", "librar": "Libraries", "transit": "Transit", "parks": "Parks", "park and": "Parks", "water supply": "Water",
    "water/sewer": "Water", "sewer": "Sewers", "hospital": "Hospitals", "health": "Health", "housing": "Housing",
    "port": "Ports", "airport": "Airports", "air transport": "Airports", "electric": "Power", "correction": "Jails", "police": "Police", "law enforcement": "Police",
    "elementary": "Schools", "school": "Schools", "secondary": "Schools", "post-secondary": "Colleges",
}


def college(place) -> bool:
    return "post-secondary" in place.function.lower()


def does(place) -> str:
    """What a special government does, in one word, from its Census function."""
    said = place.function.lower()
    if place.kind == "school":
        return "Colleges" if college(place) else "Schools"
    return next((word for key, word in DOES.items() if re.search(r"\b" + key, said)), "")


ORDER = ("County", "Schools", "Roads", "Fire", "Police", "Jails", "Water", "Sewers", "Transit", "Libraries", "Parks", "Health",
         "Hospitals", "Housing", "Airports", "Ports", "Power")


def nearby(place) -> list[str]:
    """Other governments in this county that may hold the record instead, by what they do."""
    groups = {}
    for other in registry.inside(place.id):
        what = "County" if other.kind == "county" else does(other)
        if what and not (what == "Schools" and place.kind == "school"):
            groups.setdefault(what, []).append(other)
    core = place.name.lower().split()[0]
    lines = []
    for what in ORDER:
        group = sorted(groups.get(what, ()), key=lambda p: (core not in p.name.lower(), -(p.population or 0), len(p.name)))
        if group:
            more = f" and {len(group) - 1} more" if len(group) > 1 else ""
            lines.append(f"{what}: {group[0].name} ({group[0].id}){more}")
    return lines


def _fill_lines(parts, most):
    """Whole items on each line, never cut in the middle."""
    lines = []
    for part in parts:
        if lines and len(lines[-1]) + len(part) + 4 <= WIDTH:
            lines[-1] += ". " + part
        elif len(lines) < most:
            lines.append("  " + part)
    return [line + "." for line in lines]


LOCAL = re.compile(r"\b(local|cit(?:y|ies)|count(?:y|ies)|municipal\w*|town\w*|district\w*|government)\b", re.I)
COLLEGE = re.compile(r"college|higher education|universit", re.I)
SCHOOL = re.compile(r"school|education|student|district expend|isd\b", re.I)


def leads(place, missing, most: int = 5) -> list[dict]:
    """Official pages a machine found and nobody has checked. The state's own collections come first."""
    path = registry.FOLDER / "leads" / f"{place.state}.csv"
    if not path.is_file():
        return []
    with path.open(encoding="utf-8", newline="") as stream:
        rows = [r for r in (*csv.DictReader(stream), *councils.leads(place.state)) if not councils.shut(r["url"]) and r["place"] in (place.id, place.state) and r["record"] in missing]

    about = COLLEGE if college(place) else SCHOOL if place.kind == "school" else LOCAL

    def fits(row):
        if college(place):
            return bool(COLLEGE.search(row["title"]))
        return bool(SCHOOL.search(row["title"] + row["url"])) == (place.kind == "school")

    # The ones with no date come from a list of state offices. The others come from a search of open data sites.
    rows.sort(key=lambda r: (r["place"] != place.state, not fits(r), bool(r["updated"]), not LOCAL.search(r["title"]), missing.index(r["record"]), r["title"]))
    chosen, seen, per_record = [], set(), {}
    for row in rows:
        if row["url"] in seen or per_record.get(row["record"], 0) >= 2:
            continue
        if place.id != place.state and row["place"] == place.state and not (fits(row) and about.search(row["title"])):
            continue
        seen.add(row["url"])
        per_record[row["record"]] = per_record.get(row["record"], 0) + 1
        chosen.append(row)
    return chosen[:most]


def _statewide(place, state, found, missing) -> dict | None:
    """One file from the state that may cover this place and many others. A question, until somebody opens it."""
    if college(place):
        return {"source": f"{state.id}/results-colleges", "record": "results", "url": "",
                "why": f"Does {state.name} publish one file about the students of every public college? It could fill the square for all of them at once. "
                       "If you can't find it in a few minutes, go on."} if "results" in missing else None
    school = place.kind == "school"
    lead = next((l for l in leads(place, missing, 50) if l["place"] == state.id and not l["updated"] and LOCAL.search(l["title"])), None)
    many = {"school": "school district", "district": "special district"}.get(place.kind, "city, town and county")
    if lead:
        return {"source": f"{state.id}/{lead['record']}", "record": lead["record"], "url": lead["url"],
                "why": f"Does this cover every {many}? {lead['title'][:80]}: {lead['url']} One file could fill the square for many places at once."}
    record = "results" if school else "spending"
    if record in missing:
        what = "how students in every district are doing" if school else f"what every {many} spends"
        return {"source": f"{state.id}/{record}", "record": record, "url": "",
                "why": f"Does {state.name} publish one file with {what}? It could fill the square for many places at once. If you can't find it in a few minutes, go on."}
    return None


def help_most(place, found, taken=()) -> list[dict]:
    """The two or three sources to add first. A state's file for everybody comes before a local one."""
    ideas = []
    state = registry.place(place.state)
    missing = [r for r in found if found[r].missing()]
    checked = [] if college(place) else [r for r in (wanted.left(place.id) if place.id == place.state else wanted.covering(place, missing)) if r["source"] not in taken]
    for row in checked[:4 if place.id == place.state else 1]:
        ideas.append({"source": row["source"], "record": row["record"], "url": row["url"], "why": wanted.says(row, place), "file": row["file"], "notes": row["notes"]})
    if state and not checked and place.state not in ("tribes", "us"):
        idea = _statewide(place, state, found, missing)
        if idea and idea["source"] not in taken:
            ideas.append(idea)
    for start in records.first(place.kind, does(place)):
        name = f"{place.id}/{start['record']}"
        if len(ideas) >= (5 if place.id == place.state else 3):
            break
        if start["record"] in missing and name not in taken and start["record"] not in {i["record"] for i in ideas}:
            ideas.append({"source": name, "record": start["record"], "url": "", "why": f"{start['asks'].format(place=place.name)} {start['look']}"})
    return ideas


def about(place) -> str:
    kind = {"school": "School district", "district": "Special district", "town": "Town or township", "tribe": "Tribal nation"}.get(place.kind, place.kind.capitalize())
    if college(place):
        kind = "College district"
    if place.function in ("Village", "Borough", "Township", "Town", "Charter Township", "Parish"):
        kind = place.function
    counties = [registry.place(c) for c in place.counties]
    here = " and ".join(c.name for c in counties if c)
    said = f"{kind}{f' in {here}' if here else ''}."
    if place.population:
        said += f" {place.population:,} people{f' in {place.population_year}' if place.population_year else ''}."
    if place.website:
        said += (" " if registry.own_site(place) and place.id not in registry.unsure() else " Listed at ") + re.sub(r"^https?://(www\.)?|/$", "", place.website.lower()) + "."
    return said


BUILT = source.PLACES.parent / "build" / "us.db"


def built(place_id) -> list[dict]:
    """The same facts from a build on this computer, for when civic.sh can't be asked."""
    if not BUILT.is_file():
        return []
    try:
        with closing(sqlite3.connect(f"file:{BUILT}?mode=ro", uri=True, timeout=0.2)) as db:
            row = db.execute("SELECT f.json FROM facts f JOIN places p ON p.pk=f.place WHERE p.id=?", (place_id,)).fetchone()
    except sqlite3.Error:
        return []
    return site.ordered(json.loads(row[0])) if row else []


def year_of(through) -> str:
    """The time a national number is about: "year ending June 2022", "2021", "July 2025", "2023-24"."""
    if not re.fullmatch(r"\d{4}-\d\d-\d\d", through):
        return through
    year, month, day = map(int, through.split("-"))
    if day >= 28 and month == 12:
        return str(year)
    return ("year ending " if day >= 28 else "") + f"{MONTHS[month - 1]} {year}"


def plain(place) -> list[str]:
    """The opening without comparing: how many people or students and the change, or where the place sits in its county."""
    def column(folder, measure):
        s = source.PLACES / "us" / folder
        return {r["period"]: float(r["value"]) for r in national.rows_for(s, place.id) if r["measure"] == measure and not r["category"]}

    if place.kind in ("city", "town"):
        held = column("about-population", "population")
        now, then, next_year = held.get("2025"), held.get("2020"), held.get("2021")
        if now is not None and now >= 1000:
            # As in facts.py: some towns look half empty in July 2020, and a very big change is seldom only people who moved.
            sure = then and not (next_year and abs(next_year / then - 1) > 0.05) and abs(now / then - 1) <= CHANGES["people"] / 100
            return [words.lived(place.name, now, then if sure else None), "(Census Bureau, July 2025)"]
    if place.kind == "school":
        held = column("services-schools", "students")
        first = words.first_count(place.state)
        now, then = held.get("2025-26"), held.get(first, 0)
        if now:
            return [words.enrolled(place.name, now, then if then >= 100 else 0, first), "(National Center for Education Statistics, 2025-26)"]
    county = registry.place(place.counties[0]) if place.counties else None
    if county and place.kind in ("city", "town", "school", "district"):
        same = sum(p.kind == place.kind and p.active and bool(p.census_id) and county.id in p.counties for p in registry.places(place.state).values())
        return [words.one_of(place.name, place.kind, place.state, same if place.census_id else 0, county.name, place.function)]
    return []


def opening(place, most: int = 2) -> tuple[list[str], bool]:
    """The first thing a resident hears. From civic.sh, from a build on this computer, or worked out here without comparing."""
    online = site.facts(place.id)
    facts = online or built(place.id)
    if not facts:
        return plain(place) or national_words(place, most), False
    first = facts[0]
    if first["id"] != "opening":
        facts = facts[:most]
        by = " and ".join(dict.fromkeys(f["by"] for f in facts if f["by"]))
        return [*(f["say"] for f in facts), *([f"({by})"] if by else [])], bool(online)
    said = [first["say"], *([first["beside"]] if first["beside"] else []), f"({first['by']}, {year_of(first['through'])})"]
    if first["unknown"]:
        said.append(f"What we can't tell you: {first['unknown'][0].lower()}{first['unknown'][1:]}")
    return said, bool(online)


def _working():
    from engine import session
    pulls = github.pulls()
    if not any(p.get("step") == "held" for p in pulls or ()):
        return pulls
    run = session.load(local=True)
    mine = set(run.queue) - {e["id"] for e in run.done + run.failed} if run.loop else set()
    return [dict(p, by="you") if p.get("step") == "held" and p["source"] in mine else p for p in pulls]


def data(place) -> dict:
    with ThreadPoolExecutor(2) as pool:
        asked, says = pool.submit(_working), pool.submit(opening, place)
        found = squares(place)
        pulls, (first, online) = asked.result(), says.result()
    here = None if pulls is None else [p for p in pulls if p["source"].startswith(place.id + "/") or p["source"].startswith(place.state + "/") and p["source"].count("/") == 1]
    taken = {p["source"] for p in here or () if not p["stale"]}
    missing = [r for r in found if found[r].missing()]
    return {
        "place": place.id, "name": place.name, "about": about(place), "opening": first, "page": f"{site.HOME}/{place.id}" if online else "",
        "squares": [{"record": r, "name": records.NAMES[r], "own": s.own, "partial": s.partial, "words": s.words(place), "link": s.link,
                     "years": [p for _, p in s.years], "sources": s.sources, "elsewhere": s.elsewhere, "see": s.see,
                     "inside": s.inside, "example": s.example} for r, s in found.items()],
        "nearby": nearby(place), "working": here,
        "help_most": help_most(place, found, taken), "leads": leads(place, missing),
    }


def about_record(place, record) -> str:
    """One square, for a person who said what they want to know."""
    found, state = squares(place), registry.place(place.state)
    kind, square = records.load(record), found.get(record)
    title = place.name if place.id == place.state or not state else f"{place.name}, {state.name}"
    lines = [f"{title}  ({place.id})", ""]
    if square is None:
        lines.append(f"{records.NAMES[record]}: a place like this one doesn't usually have this record. Look at: ./civic show {place.id}")
        return "\n".join(lines)
    lines.append(f"{records.NAMES[record]}: {square.words(place)}" + (f": {square.link}" if square.own == "link" and square.link else "."))
    pulls = [p for p in _working() or () if p["source"].startswith(f"{place.id}/{record}") and not p["stale"]]
    lines += [f"Being worked on: {p['source']}, by {p['by']}. {p['url']}" for p in pulls[:3]]
    lines += ["", "What it can answer"] + [f"  {q}" for q in records.questions(record, place.name)]
    lines += ["", f"Where to look: {kind.get('where_to_look', '')}", f"What misleads: {kind.get('misleads', '')}"]
    lines += [f"  In a place like this one: {s['asks'].format(place=place.name)} {s['look']}" for s in records.first(place.kind, does(place)) if s["record"] == record]
    lines += [f"  {l['name']}: {l['where_to_look']}" for l in kind.get("look_for", [])]
    system = councils.where(place.id, record) if record in council.RECORDS and square.own != "loaded" else []
    lines += ["", *system] if system else []
    nearby_leads = leads(place, [record], 4)
    if nearby_leads:
        lines += ["", "Found by machine, not checked yet"] + [f"  {l['title'][:70]}  {l['url']}" for l in nearby_leads]
    lines += ["", f"Next: ./civic preview {place.id}" if square.own == "loaded" else f"Next: find the official page. Then: ./civic new {place.id}/{record}"]
    return "\n".join(lines)


def text(place) -> str:
    d = data(place)
    state = registry.place(place.state)
    title = place.name if place.id == place.state or not state else f"{place.name}, {state.name}"
    lines = [f"{title}  ({place.id})", d["about"]]
    if not place.active:
        lines.append("The Census Bureau says this place no longer runs itself.")
    lines += ["", *d["opening"], ""] if d["opening"] else [""]
    by_record = {s["record"]: s for s in d["squares"]}
    here = [s for s in d["squares"] if s["words"] != "Not here yet"]
    if not here:
        lines.append(f"None of its {len(by_record)} squares is filled yet. Yours can be the first.")
    for square in here:
        link = f": {square['link']}" if square["own"] == "link" and square["link"] else ""
        lines.append(f"{square['name']}: {square['words']}{link}")
    lines.append("")
    for question, group in records.QUESTIONS:
        empty = [by_record[r]["name"] for r in group if r in by_record and by_record[r]["words"] == "Not here yet"]
        if empty:
            lines.append(f"{question:<18} Not here yet: {', '.join(empty)}")
    partial = [s["name"] for s in here if s["partial"]]
    if partial:
        lines.append("Still missing part of: " + ", ".join(partial))
    if d["nearby"]:
        lines += ["", "Also here, and may hold the record instead"] + _fill_lines(d["nearby"], 5)
    lines.append("")
    if d["working"] is None:
        lines.append(f"Who is working on it isn't known right now. {github.silent()}")
    elif not d["working"]:
        lines.append(f"Nobody has open work on {place.name}, says GitHub's public list.")
    else:
        for pull in d["working"][:3]:
            lines.append(f"Being worked on: {pull['source']}, by {pull['by']}, {'draft, ' if pull['draft'] else ''}last touched {pull['days']} days ago"
                         + (". It has been quiet for a week, so it no longer counts" if pull["stale"] else "") + f". {pull['url']}")
    easy = [r for r in council.RECORDS if councils.fills(place.id, r) and by_record.get(r, {}).get("words") == "Not here yet"]
    if easy:
        lines += ["", "A program can fill these from the city's own meeting system. Each takes a few minutes and almost no tokens"] + [f"  ./civic new {place.id}/{r}" for r in easy]
    if d["help_most"]:
        lines += ["", "What would help most"]
        for n, idea in enumerate(d["help_most"], 1):
            lines.append(f"  {n}. {idea['source']}  {idea['why']}")
            lines += [f"     {idea[k]}" for k in ("url", "file", "notes") if idea.get("notes") is not None and idea.get(k)]
    more = [lead for lead in d["leads"] if lead["url"] not in {i["url"] for i in d["help_most"]}][:4]
    if more:
        lines += ["", "Found by machine, not checked yet"]
        for lead in more:
            lines.append(f"  {lead['place']} {lead['record']}: {lead['title'][:70]}  {lead['url']}")
    if d["help_most"]:
        lines += ["", "Next: open the official page for each, and ask the person which one to add. Then start its folder, such as:", f"  ./civic new {d['help_most'][0]['source']}"]
    return "\n".join(lines)
