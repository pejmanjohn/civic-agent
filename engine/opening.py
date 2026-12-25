"""The sentence a place's page opens with. The site, the MCP and `./civic show` all use it.

A place opens with something unusual only when a number is in the top or bottom tenth of places
like it, or when it runs something few of them run. One place in ten has that. The others open
with a plain count and its change, or with where they sit in their county. Whenever there are
places like it to compare with, `beside` says what the middle one did.

Never opens a page: a total the Census Bureau mostly filled in. Crime, income, rent, turnout and
federal money, which describe the residents or depend on who reports. A rank, or a word such as
"worst". A number over four times its peers, or under a quarter, is held back: it is more likely
a difference in counting than news. A number that a note says is probably wrong, such as the debt
of Wisconsin's cities, doesn't stand among the peers either.

    python3 -m engine.opening or/eugene     print the opening and what stands behind it
    python3 -m engine.opening --all         count which opening every place gets
"""
from __future__ import annotations

import json
import sqlite3
import sys
from bisect import bisect_left
from collections import Counter, defaultdict
from pathlib import Path

from engine.facts import BY, MONTHS, NOUN, PLURAL, RECOUNTED, count, first_count, lower, money, when

TOWNS = {"ct", "ma", "me", "nh", "ny", "ri", "vt", "wi"}
MONEY = "us/spending-governments/"
PEOPLE, STUDENTS, PER_STUDENT = "us/about-population/population", "us/services-schools/students", "us/spending-schools/current"
WATER = "us/results-drinking-water/"
UNUSUAL = {"water", "runs", "people", "police", "debt", "governments", "students", "per_student"}
RUNS = {"Schools": "its own schools", "Electricity and gas": "its own power company", "Transit": "its own transit system", "Colleges": "a college"}
CHANGES = {"people": 25, "students": 50}   # A bigger change than this, in percent, is more likely a new way of counting.
KINDS = {
    "people": ("city", "town", "county"), "police": ("city", "town"), "debt": ("city", "town", "county"),
    "governments": ("county",), "students": ("school",), "per_student": ("school",),
}
RECORD = {"water": "results", "runs": "spending", "people": "about", "police": "spending", "debt": "taxes", "governments": "about",
          "students": "services", "per_student": "spending", "count": "about", "enrolled": "services", "where": "about"}
SOURCE = {"water": WATER, "runs": MONEY, "people": "us/about-population/", "count": "us/about-population/", "police": MONEY, "debt": MONEY,
          "students": "us/services-schools/", "enrolled": "us/services-schools/", "per_student": "us/spending-schools/"}
THROUGH = {"water": "2026-09-30", "people": "2025-07-01", "count": "2025-07-01", "governments": "2026-06-30", "where": "2026-06-30",
           "students": "2025-26", "enrolled": "2025-26", "per_student": "2023-24"}
# What the national number leaves open, and the record of the place's own that would say.
UNKNOWN = {
    "water": ("What has been done about it.", "results"),
    "people": ("What the change means for its budget.", "budget"),
    "police": ("What the money paid for, such as officers, cars and overtime.", "budget"),
    "debt": ("What the money was borrowed for, and when it will be paid back.", "audits"),
    "governments": ("What each of them does with its money.", "budget"),
    "students": ("What the change means for its budget.", "budget"),
    "per_student": ("What the money paid for.", "budget"),
    "count": ("What {kind} spends its money on this year.", "budget"),
    "enrolled": ("How well its students are doing.", "results"),
    "where": ("What it plans to spend this year, and on what.", "budget"),
    "Electricity and gas": ("What the power company took in, and where it went.", "budget"),
    "Schools": ("What the schools spent it on.", "budget"),
    "Transit": ("How many people ride, and what it costs to carry them.", "budget"),
    "Colleges": ("What the college spent it on.", "budget"),
}


def more(change):
    return "more" if change > 0 else "fewer"


def lived(name, now, then):
    return f"{count(now)} people lived in {name} in 2025, {count(abs(now - then))} {more(now - then)} than in 2020."


def enrolled(name, now, then, first="2015-16"):
    change = 100 * (now / then - 1)
    return f"{count(now)} students were enrolled in {name} in fall 2025, {abs(change):.0f}% {more(change)} than {'ten years before' if first == '2015-16' else 'in fall ' + first[:4]}."


def called(kind, state="", number=2):
    """What people there call it. New York, Wisconsin and New England have towns. Elsewhere they are townships."""
    if kind == "town" and state not in TOWNS:
        one, many = "township", "townships" if state else "towns and townships"
    elif kind == "district":
        one, many = "special district", "special districts"
    else:
        one, many = "school district" if kind == "school" else kind, PLURAL[kind]
    return one if number == 1 else many


def one_of(name, kind, state, same, county):
    """`same` counts this place too. 0 means the Census Bureau doesn't list it, so there is no number to be one of."""
    if same < 2:
        return f"{name} is {'the only' if same else 'a'} {called(kind, state, 1)} in {county}."
    return f"{name} is one of {count(same)} {called(kind, state)} in {county}."


class Openings:
    def __init__(self, db: sqlite3.Connection):
        self.db = db
        keys = ("pk", "id", "name", "kind", "state", "county", "population", "census_id")
        self.places = {r[0]: dict(zip(keys, r)) for r in db.execute(f"SELECT {','.join(keys)} FROM places WHERE active=1")}
        self.by_id = {p["id"]: p for p in self.places.values()}
        self.measures = dict(db.execute("SELECT id,pk FROM measures WHERE id LIKE 'us/%'"))
        self.sources = {i: (publisher, url) for i, publisher, url in db.execute("SELECT id,publisher,url FROM sources WHERE id LIKE 'us/%'")}
        self.people = {year: self._column(PEOPLE, year) for year in ("2020", "2021", "2022", "2025")}
        self.spent, self.income, self.owed = (self._column(MONEY + m, "FY2022") for m in ("spending", "revenue", "debt"))
        self.police = self._column(MONEY + "spending", "FY2022", "Police")
        self.closed = {pk: through for m in ("debt", "revenue", "spending") for pk, through in db.execute(
            "SELECT place,through FROM figures WHERE measure=? AND category='' AND period='FY2022'", (self.measures.get(MONEY + m),))}
        self.filled_in = {what: self._column(MONEY + "estimated_share", "FY2022", what) for what in ("Spending", "Money in", "Debt")}
        self.run = {c: self._column(MONEY + "spending", "FY2022", c) for c in RUNS}
        self.students = {year: self._column(STUDENTS, year) for year in ("2015-16", "2020-21", "2025-26")}
        self.each_student = self._column(PER_STUDENT, "2023-24", reported=True)
        self.open_violations = self._by_category(WATER + "still_open")
        self.water_serves = self._by_category(WATER + "people_served")
        self.wrong_with_water = defaultdict(list)
        for pk, title in db.execute("""SELECT e.place,e.title FROM entries e JOIN sources s ON s.pk=e.source
                WHERE s.id=? AND (e.text LIKE '%as open.%' OR e.text LIKE '% still open%') ORDER BY e.until='' DESC,e.date DESC,e.id""", (WATER.rstrip("/"),)):
            self.wrong_with_water[pk].append(lower(title))
        # What each county holds, by kind. Only what the Census Bureau lists, so the count means the same in every state.
        self.held = defaultdict(Counter)
        for county, pk in db.execute("SELECT county,place FROM counties"):
            p = self.places.get(pk)
            if p and p["census_id"] and p["kind"] in ("city", "town", "school", "district"):
                self.held[county][p["kind"]] += 1
        self.ranked = defaultdict(list)
        for p in self.places.values():
            if self.size(p):
                for state in (p["state"], ""):
                    self.ranked[p["kind"], state].append((self.size(p), p["pk"]))
        for held in self.ranked.values():
            held.sort()
        self.values = {key: {pk: v for pk, p in self.places.items() if p["kind"] in kinds for v in [getattr(self, "_" + key)(pk)] if v is not None}
                       for key, kinds in KINDS.items()}
        self.share = {pk: r for pk, p in self.places.items() if p["kind"] in ("city", "town", "county") for r in [self._runs(pk)] if r}

    def _column(self, measure, period, category="", reported=False):
        key = (self.measures.get(measure), category, period)
        wrong = {pk for pk, in self.db.execute("SELECT place FROM notes WHERE measure=? AND category=? AND period=? AND kind='likely_error'", key)}
        rows = self.db.execute("SELECT place,value,status FROM figures WHERE measure=? AND category=? AND period=?", key)
        return {pk: value for pk, value, status in rows if pk not in wrong and not (reported and status == "estimated")}

    def _by_category(self, measure):
        found = defaultdict(dict)
        for pk, category, value in self.db.execute("SELECT place,category,value FROM figures WHERE measure=?", (self.measures.get(measure),)):
            found[pk][category] = value
        return found

    def sound(self, pk, what):
        """The government reported most of this total itself."""
        return self.filled_in[what].get(pk, 0) <= 50

    def size(self, p):
        return self.students["2025-26"].get(p["pk"]) if p["kind"] == "school" else p["population"]

    # What can open a page, each with its floor. None is below it.

    def _people(self, pk):
        now, then = self.people["2025"].get(pk), self.people["2020"].get(pk, 0)
        return 100 * (now / then - 1) if now is not None and then >= 1000 else None

    def residents(self, pk):
        """Who lived there on the July 1 closest to the middle of the year that the money of FY2022 covers. The rule of `people` in facts.py."""
        first = "2021" if (self.closed.get(pk) or "2022-06") < "2022-06" else "2022"
        return self.people[first].get(pk) or self.people["2022"].get(pk, 0)

    def _police(self, pk):
        people = self.residents(pk)
        each = self.police.get(pk, 0) / people if people >= 2500 else 0
        return each if each >= 25 and self.sound(pk, "Spending") else None

    def _debt(self, pk):
        """Months of income it would take to pay back what the place owes."""
        income, owed = self.income.get(pk, 0), self.owed.get(pk, 0)
        if income < 1e6 or owed <= 0 or self.residents(pk) < 2500 or not (self.sound(pk, "Debt") and self.sound(pk, "Money in")):
            return None
        return 12 * owed / income

    def _governments(self, pk):
        return self.bodies(pk) if pk in self.held and (self.places[pk]["population"] or 0) >= 1000 else None

    def bodies(self, pk):
        """The county itself and everything in it that taxes or serves people."""
        return 1 + sum(self.held[pk].values())

    def _students(self, pk):
        now, then = self.enrollment(pk)
        return 100 * (now / then - 1) if now is not None and then >= 300 else None

    def enrollment(self, pk):
        """Students now, and in the first year that was counted the same way."""
        return self.students["2025-26"].get(pk), self.students[first_count(self.places[pk]["state"])].get(pk, 0)

    def _per_student(self, pk):
        return self.each_student.get(pk) if self.students["2025-26"].get(pk, 0) >= 300 else None

    def _runs(self, pk):
        """The largest thing this place runs that many others don't, as a share of its spending."""
        total = self.spent.get(pk)
        if not total or not self.sound(pk, "Spending") or self.residents(pk) < 2500:
            return None
        share, what = max((self.run[c].get(pk, 0) / total, c) for c in RUNS)
        return (share, what) if share >= 0.10 and share * total >= 1e6 else (0, None)

    # The places to compare with

    def peers(self, p, have, recounted=False):
        """The values of places like this one, and what to call them. Same kind and half to twice the size, at most 200
        on each side: the state's when 30 of them have the number, otherwise the country's. For one of the 60 largest,
        the 30 closest in size, if none is under a quarter of it. Otherwise nothing: New York City has no peers.
        A change that starts in another year in some states (`recounted`) is compared only where it starts in the same one."""
        if not self.size(p):
            return None, None
        if recounted:
            have = {pk: v for pk, v in have.items() if first_count(self.places[pk]["state"]) == first_count(p["state"])}
        for state in (p["state"],) if recounted and p["state"] in RECOUNTED else (p["state"], ""):
            held = self.ranked[p["kind"], state]
            low, high, middle = (bisect_left(held, (self.size(p) * x, 0)) for x in (0.5, 2, 1))
            found = [have[pk] for _, pk in held[max(low, middle - 200):min(high, middle + 200)] if pk != p["pk"] and pk in have]
            if len(found) >= 30:
                return found, f"{self.by_id[p['state']]['name'] if state else 'U.S.'} {called(p['kind'], state)} of similar size"
        held = self.ranked[p["kind"], ""]
        if recounted and p["state"] in RECOUNTED or bisect_left(held, (self.size(p), 0)) < len(held) - 60:
            return None, None
        held = [(size, pk) for size, pk in held[-90:] if pk in have and pk != p["pk"]]
        start = max(0, min(bisect_left(held, (self.size(p), 0)) - 15, len(held) - 30))
        found = held[start:start + 30]
        if len(found) == 30 and found[0][0] >= self.size(p) / 4:
            return [have[pk] for _, pk in found], f"of the 30 U.S. {called(p['kind'])} closest in size"
        return None, None

    def standing(self, p, key):
        mine = self.values[key].get(p["pk"])
        found, said = self.peers(p, self.values[key], key == "students") if mine is not None else (None, None)
        if not found:
            return None
        middle = sorted(found)[len(found) // 2]
        strange = abs(mine) > CHANGES[key] if key in CHANGES else key != "governments" and middle > 0 and not middle / 4 <= mine <= middle * 4
        return dict(key=key, mine=mine, middle=middle, below=sum(v < mine for v in found) / len(found), of=said, among=len(found), strange=strange)

    # The rule

    def choose(self, p):
        """Which opening fits, and the numbers it needs."""
        pk, kind = p["pk"], p["kind"]
        systems = self.open_violations.get(pk, {})
        if kind in ("city", "town") and len(systems) == 1 and p["population"]:
            [(system, violations)] = systems.items()
            if violations >= 1 and 0.5 <= self.water_serves[pk].get(system, 0) / p["population"] <= 2:
                return "water", dict(mine=violations)
        share, what = self.share.get(pk, (0, None))
        if what:
            found, said = self.peers(p, {q: self.run[what].get(q, 0) / self.spent[q] for q in self.share})
            if found and sum(v >= 0.10 for v in found) / len(found) < 0.2:
                return "runs", dict(mine=share, what=what, of=said)
        stands = [s for key, kinds in KINDS.items() if kind in kinds for s in [self.standing(p, key)] if s]
        far = [s for s in stands if (s["below"] >= 0.9 or s["below"] <= 0.1) and not s["strange"]]
        if far:   # the furthest from the middle, and a change before a level
            best = max(far, key=lambda s: (abs(s["below"] - 0.5), s["key"] in CHANGES))
            return best["key"], best
        now, then = self.people["2025"].get(pk), self.people["2020"].get(pk)
        if kind in ("city", "town") and now is not None and then and (then >= 1000 or abs(now - then) >= 50):
            return "count", dict(now=now, then=then)
        now, then = self.enrollment(pk)
        if kind == "school" and now is not None and then >= 100:
            return "enrolled", dict(now=now, then=then)
        county = p if kind == "county" else self.by_id.get((p["county"] or "").split("|")[0])
        if county and county["pk"] in self.held:
            return "where", dict(county=county)
        return "name", {}

    def say(self, p, key, s):
        """The sentence, the words in it that carry the news, and what to put under those words when they stand alone."""
        name, m, of = p["name"], s.get("mine"), s.get("of")
        year = lower(when(self.closed[p["pk"]])) if SOURCE.get(key) == MONEY else ""
        if key == "water":
            short = f"{m:.0f} health violation{'s' * (m != 1)}"
            kinds = self.wrong_with_water[p["pk"]]
            what = f": {kinds[0]}" if len(kinds) == 1 else f". The newest is for {kinds[0]}" if kinds else ""
            return f"The water system that serves {name} has {short} that the EPA still lists as open{what}.", short, "still open at the water system, September 2026"
        if key == "runs":
            short = f"{100 * m:.0f} cents"
            return (f"{name} runs {RUNS[s['what']]}, and it took {short} of every dollar the {p['kind']} spent {year}. Fewer than 1 in 5 {of} do.",
                    short, f"of every dollar the {p['kind']} spent went to {RUNS[s['what']]}, {year}")
        if key == "count":
            return lived(name, s["now"], s["then"]), count(s["now"]), "people, 2025"
        if key == "enrolled":
            return enrolled(name, s["now"], s["then"], first_count(p["state"])), count(s["now"]), "students, fall 2025"
        if key == "where":
            return self._where(p, s["county"])
        if key == "name":
            what = "tribal nation" if p["kind"] == "tribe" else called(p["kind"], p["state"], 1)
            return f"{name} is a {what}. We hold no number about it yet.", what, ""
        middle, tenth = s["middle"], "more than 9 in 10" if s["below"] >= 0.9 else "less than 9 in 10"
        if key == "people":
            bigger = "bigger gain" if m > 0 and s["below"] >= 0.9 else "bigger loss" if m < 0 and s["below"] <= 0.1 else "bigger change"
            short = f"{abs(m):.1f}% {more(m)}"
            return (f"{name} has {short} people than in 2020. That is a {bigger} than in 9 of 10 {of}. "
                    f"The middle one {'grew' if middle >= 0 else 'shrank'} {abs(middle):.1f}%."), short, "people than in 2020"
        if key == "debt":
            short = f"{max(m, 1):.0f} month{'s' * (m >= 1.5)}"
            return f"{name} owed {short} of its income {year}, {tenth} {of}. The middle one owed {middle:.0f} months.", short, f"of its income is what it owed, {year}"
        if key == "students":
            short, then = f"{abs(m):.0f}% {more(m)}", "in 2020" if p["state"] in RECOUNTED else "ten years ago"
            return (f"{name} has {short} students than {then}, a bigger {'gain' if m > 0 else 'loss'} than in 9 of 10 {of}. "
                    f"The middle one {'gained' if middle >= 0 else 'lost'} {abs(middle):.0f}%."), short, f"students than {then}"
        if key == "governments":
            return f"{count(m)} public bodies tax or serve people in {name}, {tenth} {of}. The middle one has {count(middle)}.", count(m), "public bodies tax or serve people here"
        what, year = ("for each resident on police", year) if key == "police" else ("on each student", "in 2023-24")
        return f"{name} spent ${count(m)} {what} {year}, {tenth} {of}. The middle one spent ${count(middle)}.", f"${count(m)}", f"{what}, {year}"

    def _where(self, p, county):
        if p["kind"] == "county":
            parts = [f"{count(n)} {called(kind, p['state'], n)}" for kind in ("city", "town", "school", "district") for n in [self.held[p["pk"]][kind]] if n]
            all_of_them = count(self.bodies(p["pk"]))
            return (f"{all_of_them} public bodies tax or serve people in {p['name']}: {', '.join(['the county itself', *parts[:-1]])} and {parts[-1]}.",
                    all_of_them, "public bodies tax or serve people here")
        spent, same = self.spent.get(p["pk"], 0), self.held[county["pk"]][p["kind"]] if p["census_id"] else 0
        tail = f" It spent {money(spent)} {lower(when(self.closed[p['pk']]))}." if spent > 0 and self.sound(p["pk"], "Spending") else ""
        what = called(p["kind"], p["state"], 2 if same > 1 else 1)
        short = f"one of {count(same)} {what}" if same > 1 else what
        return one_of(p["name"], p["kind"], p["state"], same, county["name"]) + tail, short, f"in {county['name']}"

    def fact(self, p):
        """The opening in the shape of every other fact, with what it leaves open. None for a state or the country."""
        if p["kind"] not in ("city", "town", "county", "school", "district", "tribe"):
            return None
        key, s = self.choose(p)
        if key == "name":
            return None
        say, short, label = self.say(p, key, s)
        source = SOURCE.get(key, "").rstrip("/")
        publisher, url = self.sources.get(source, ("Census Bureau", "https://www.census.gov/data/tables/2026/econ/gus/2026-governments.html"))
        unknown, add = UNKNOWN[s["what"] if key == "runs" else key]
        beside = self.beside(p, key)
        return dict(
            id="opening", rule=key, record=RECORD[key], question=self._question(p, key), say=say, short=short, label=label,
            source=source or "registry", by=BY.get(publisher, publisher), url=url,
            through=self.closed[p["pk"]] if source == MONEY.rstrip("/") else THROUGH[key],
            unknown=unknown.format(kind=NOUN[p["kind"]]), add=add, **({"beside": beside} if beside else {}))

    def beside(self, p, key):
        """How the middle of the places like it did, for an opening that doesn't say so itself."""
        s = self.standing(p, {"count": "people", "enrolled": "students"}.get(key, "")) if key in ("count", "enrolled") else None
        if not s:
            return ""
        change = f"{abs(s['middle']):.1f}%" if key == "count" else f"{abs(s['middle']):.0f}%"
        did = ("grew" if s["middle"] >= 0 else "shrank") if key == "count" else "gained" if s["middle"] >= 0 else "lost"
        return f"Among {s['of'][3:]}, the middle one {did} {change}." if s["of"].startswith("of ") else f"Among {count(s['among'])} {s['of']}, the middle one {did} {change}."

    def _question(self, p, key):
        if key in UNUSUAL:
            return f"What stands out about {p['name']}?"
        return {"count": f"How many people live in {p['name']}?", "enrolled": f"How many students are in {p['name']}?"}.get(key, f"What is {p['name']}?" if p["kind"] != "county" else f"Who taxes or serves people in {p['name']}?")


GROUPS = (("people", "Growing and shrinking", {"people"}), ("schools", "Schools", {"students", "per_student"}), ("debt", "What they owe", {"debt"}),
          ("police", "Police", {"police"}), ("runs", "What they run themselves", {"runs"}), ("water", "Drinking water", {"water"}),
          ("bodies", "Counties with many districts, or few", {"governments"}))


def standouts(db: sqlite3.Connection) -> dict[str, dict]:
    """The places of each state that open with something unusual, in groups, the largest first. Reads the finished facts,
    so a state's page and the place's own page say the same words."""
    found = defaultdict(lambda: defaultdict(list))
    students = f"(SELECT max(value) FROM figures f JOIN measures m ON m.pk=f.measure WHERE m.id='{STUDENTS}' AND f.place=p.pk AND f.category='' AND f.period='2025-26')"
    for id, name, kind, state, size, held in db.execute(
            f"""SELECT p.id, p.name, p.kind, p.state, coalesce(CASE p.kind WHEN 'school' THEN {students} ELSE p.population END, 0),
                       json_extract(f.json, '$[0]') FROM facts f JOIN places p ON p.pk=f.place
                WHERE json_extract(f.json, '$[0].id')='opening' AND json_extract(f.json, '$[0].rule') IN ({','.join('?' * len(UNUSUAL))})""", sorted(UNUSUAL)):
        fact = json.loads(held)
        found[state][fact["rule"]].append((-size, id, dict(id=id, name=name, kind=kind, **{k: fact[k] for k in ("say", "short", "label", "through")})))
    return {state: dict(state=state, count=sum(map(len, rules.values())), groups=[
        dict(id=key, title=title, places=[place for *_, place in sorted((row for rule in wanted for row in rules[rule]), key=lambda row: row[:2])])
        for key, title, wanted in GROUPS if any(rules[rule] for rule in wanted)]) for state, rules in sorted(found.items())}


def main(argv):
    db = sqlite3.connect(f"file:{Path(__file__).resolve().parents[1] / 'build' / 'us.db'}?mode=ro", uri=True)
    made = Openings(db)
    if argv == ["--all"]:
        fired = Counter((p["kind"], made.choose(p)[0]) for p in made.places.values() if p["kind"] not in ("state", "country"))
        for (kind, rule), n in sorted(fired.items()):
            print(f"{kind:9}{rule:15}{n:7,}")
        print(f"{'':9}{'unusual':15}{sum(n for (_, rule), n in fired.items() if rule in UNUSUAL):7,}")
    for name in argv if argv != ["--all"] else ():
        p = made.by_id[name]
        key, s = made.choose(p)
        fact = made.fact(p) or {}
        print(f"\n{name}  [{key}]\n  {made.say(p, key, s)[0]}\n  Can't tell you: {fact.get('unknown', '')} ({fact.get('add', '')}; {fact.get('by', '')}, {fact.get('through', '')})")
        for key, kinds in KINDS.items():
            s = made.standing(p, key) if p["kind"] in kinds else None
            if s:
                print(f"    {key:12} {s['mine']:,.1f}, middle {s['middle']:,.1f}, over {100 * s['below']:.0f}% of {s['among']} {s['of']}{'. Held back' if s['strange'] else ''}")


if __name__ == "__main__":
    main(sys.argv[1:])
