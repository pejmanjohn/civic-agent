"""The sentence a place's page opens with. The site, the MCP and `./civic show` all use it.

A place opens with something unusual only when a number is in the top or bottom tenth of places
like it, or when it spends on something few of them spend on. The others open with a plain count
and its change, or with where they are. Whenever there are places like it to compare with,
`beside` says what the middle one did. The years and the number of residents come from facts.py, so
that two sentences on one page never give two numbers for one thing.

Never opens a page:
- A total the Census Bureau mostly filled in, or one that a note says is probably wrong, such as the
  debt of Wisconsin's cities. Those don't stand among the peers either.
- Crime, income, rent, turnout and federal money, which describe the residents or depend on who reports.
- A rank, or a word such as "worst".
- A number over four times its peers, or under a quarter. It is more likely a difference in counting.
- What one of our own answers takes back. A large debt, because others may repay it: Irvine's audit says
  the city isn't liable for any of its $1.0 billion (what-my-city-owes). A list of lead pipes that is late,
  which says nothing about the water (is-my-water-safe). A change in people or students that came at once
  (is-my-town-shrinking, fewer-students). An older year, when a newer one is here.
- A change too small to notice, and in a place under 1,000 people any change at all.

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

from engine.facts import BY, CHANGES, MERGED, PLURAL, RECOUNTED, Facts, count, first_count, lower, many, money, named, own_noun, upper, when
from engine.registry import RUN_BY

TOWNS = {"ct", "ma", "me", "nh", "ny", "ri", "vt", "wi"}
MONEY = "us/spending-governments/"
PEOPLE, STUDENTS, PER_STUDENT = "us/about-population/population", "us/services-schools/students", "us/spending-schools/current"
WATER = "us/results-drinking-water/"
UNUSUAL = {"water", "runs", "people", "police", "debt", "governments", "students", "per_student"}
# What the money went to, and not who runs it: a county in California runs a few schools, and one in Utah pays for buses it doesn't run.
RUNS = {"Schools": "schools", "Electricity and gas": "electricity or gas", "Transit": "transit", "Colleges": "a college"}
SMALLEST_CHANGE = {"people": 2, "students": 5}
LEAD_LIST = "a list of lead pipes"
COUNTS = ("FY2024", "FY2022")   # The last count that asked every place, and the survey after it.
KINDS = {
    "people": ("city", "town", "county"), "police": ("city", "town"), "debt": ("city", "town", "county"),
    "governments": ("county",), "students": ("school",), "per_student": ("school",),
}
RECORD = {"water": "results", "runs": "spending", "people": "about", "police": "spending", "debt": "taxes", "governments": "about",
          "students": "services", "per_student": "spending", "count": "about", "enrolled": "services", "where": "about"}
SOURCE = {"water": WATER, "runs": MONEY, "people": "us/about-population/", "count": "us/about-population/", "police": MONEY, "debt": MONEY,
          "students": "us/services-schools/", "enrolled": "us/services-schools/", "per_student": "us/spending-schools/"}
THROUGH = {"water": "2026-09-30", "people": "2025-07-01", "governments": "2026-06-30", "where": "2026-06-30",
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
    "Electricity and gas": ("What customers paid for it, and where the money went.", "budget"),
    "Schools": ("What the schools spent it on.", "budget"),
    "Transit": ("How many people ride, and what it costs to carry them.", "budget"),
    "Colleges": ("What the college spent it on.", "budget"),
}


def more(change):
    return "more" if change > 0 else "fewer"


def lived(name, now, then=None, year="2025", since="2020"):
    change = "" if not then else f", the same as in {since}" if now == then else f", {count(abs(now - then))} {more(now - then)} than in {since}"
    return f"{count(now)} people lived in {name} in {year}{change}."


def enrolled(name, now, then, first="2015-16"):
    change, start = 100 * (now / then - 1) if then else 0, "ten years before" if first == "2015-16" else "in fall " + first[:4]
    said = f"{upper(many(now, 'student was', 'students were'))} enrolled in {name} in fall 2025"
    if not then or abs(change) > CHANGES["students"]:
        return said + "."
    return f"{said}, {'about as many as' if abs(change) < 1 else f'{abs(change):.0f}% {more(change)} than'} {start}."


def moved(change, grew, shrank, digits=1):
    """What the middle one did, in words. "Lost 0%" isn't something anybody did."""
    size = f"{abs(change):.{digits}f}%"
    return "stayed about the same" if float(size[:-1]) == 0 else f"{grew if change > 0 else shrank} {size.replace('.0%', '%')}"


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
    def __init__(self, db: sqlite3.Connection, made: Facts | None = None):
        self.db, self.made = db, made or Facts(db)
        keys = ("pk", "id", "name", "kind", "state", "county", "population", "census_id", "function")
        self.places = {r[0]: dict(zip(keys, r)) for r in db.execute(f"SELECT {','.join(keys)} FROM places WHERE active=1")}
        for p in self.places.values():
            p["name"] = named(p["name"])
        self.by_id = {p["id"]: p for p in self.places.values()}
        self.measures = dict(db.execute("SELECT id,pk FROM measures WHERE id LIKE 'us/%'"))
        self.sources = {i: (publisher, url) for i, publisher, url in db.execute("SELECT id,publisher,url FROM sources WHERE id LIKE 'us/%'")}
        self.people = {year: self._column(PEOPLE, year) for year in ("2020", "2022", "2025")}
        self.spent, self.income, self.owed = ({y: self._column(MONEY + m, y) for y in COUNTS} for m in ("spending", "revenue", "debt"))
        self.interest = {y: self._column(MONEY + "spending", y, "Interest on debt") for y in COUNTS}
        self.closed = {(pk, y): through for m in ("debt", "revenue", "spending") for y in COUNTS for pk, through in db.execute(
            "SELECT place,through FROM figures WHERE measure=? AND category='' AND period=?", (self.measures.get(MONEY + m), y))}
        self.filled_in = {what: {y: self._column(MONEY + "estimated_share", y, what) for y in COUNTS} for what in ("Spending", "Money in", "Debt")}
        self.run = {y: {c: self._column(MONEY + "spending", y, c) for c in RUNS} for y in COUNTS}
        self.students = {year: self._column(STUDENTS, year) for year in ("2015-16", "2020-21", "2025-26")}
        self.each_student = self._column(PER_STUDENT, "2023-24", reported=True)
        self.open_violations = self._by_category(WATER + "still_open")
        self.water_serves = self._by_category(WATER + "people_served")
        self.wrong_with_water = defaultdict(list)
        for pk, title in db.execute("""SELECT e.place,e.title FROM entries e JOIN sources s ON s.pk=e.source
                WHERE s.id=? AND (e.text LIKE '%as open.%' OR e.text LIKE '% still open%') ORDER BY e.until='' DESC,e.date DESC,e.id""", (WATER.rstrip("/"),)):
            self.wrong_with_water[pk].append(lower(title))
        # What each county holds, by kind. Only what the Census Bureau lists, so the count means the same in every state.
        self.held, self.cities = defaultdict(Counter), defaultdict(set)
        for county, pk in db.execute("SELECT county,place FROM counties"):
            p = self.places.get(pk)
            if p and p["census_id"] and p["kind"] in ("city", "town", "school", "district"):
                self.held[county][p["kind"]] += 1
                if p["kind"] == "city":
                    self.cities[county].add(own_noun("city", p["function"], p["id"]))
        self.ranked = defaultdict(list)
        for p in self.places.values():
            if self.size(p):
                for state in (p["state"], ""):
                    self.ranked[p["kind"], state].append((self.size(p), p["pk"]))
        for held in self.ranked.values():
            held.sort()
        # Each number by the count it is from, so that nobody is held against another year.
        self.values = {(key, y): {pk: v for pk, p in self.places.items() if p["kind"] in kinds for v in [getattr(self, "_" + key)(pk, y)] if v is not None}
                       for key, kinds in KINDS.items() for y in (COUNTS if key in ("police", "debt") else ("",))}
        self.share = {y: {pk: r for pk, p in self.places.items() if p["kind"] in ("city", "town", "county") for r in [self._runs(pk, y)] if r} for y in COUNTS}

    def year(self, pk):
        """The newest count that holds together for this place. A page never opens with an older one."""
        return self.made.edition(self.made.places[pk])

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

    def sound(self, pk, what, year):
        """The government reported most of this total itself."""
        return self.filled_in[what][year].get(pk, 0) <= 50

    def size(self, p):
        return self.students["2025-26"].get(p["pk"]) if p["kind"] == "school" else p["population"]

    # What can open a page, each with its floor. None is below it.

    def _people(self, pk, _=""):
        now, then = self.made.lived(self.made.places[pk])
        if not now or not then or then[1] != "2020" or then[2] < 1000 or self.made.jumped(self.made.places[pk]):
            return None
        return 100 * (now[2] / then[2] - 1)

    def _police(self, pk, year):
        return self.made._per_resident(MONEY + "spending", "Police", year)(self.made.places[pk]) if self.people["2022"].get(pk, 0) >= 1000 else None

    def _debt(self, pk, year):
        """Months of income it would take to pay back what the place owes. Nothing when the interest it paid says the debt is another number."""
        income, owed, interest = self.income[year].get(pk, 0), self.owed[year].get(pk, 0), self.interest[year].get(pk, 0)
        if income < 1e6 or owed <= 0 or self.people["2022"].get(pk, 0) < 2500 or not (self.sound(pk, "Debt", year) and self.sound(pk, "Money in", year)):
            return None
        return None if interest > 0.2 * owed or owed > 3 * income and interest < 0.002 * owed else 12 * owed / income

    def _governments(self, pk, _=""):
        return self.bodies(pk) if pk in self.held and (self.places[pk]["population"] or 0) >= 1000 else None

    def bodies(self, pk):
        """The county itself and everything in it that taxes or serves people."""
        return 1 + sum(self.held[pk].values())

    def _students(self, pk, _=""):
        now, then = self.enrollment(pk)
        return 100 * (now / then - 1) if now is not None and then >= 300 else None

    def enrollment(self, pk):
        """Students now, and in the first year that was counted the same way."""
        return self.students["2025-26"].get(pk), self.students[first_count(self.places[pk]["state"])].get(pk, 0)

    def _per_student(self, pk, _=""):
        """A center for vocational classes counts few students of its own, because most are enrolled at home."""
        return self.each_student.get(pk) if self.students["2025-26"].get(pk, 0) >= 300 and self.places[pk]["function"] != "Special Or Vocational Education" else None

    def _runs(self, pk, year):
        """The largest thing this place spends on that many others don't, as a share of its spending. A share of nearly
        everything means the rest of its spending is missing."""
        total = self.spent[year].get(pk)
        if not total or not self.sound(pk, "Spending", year) or self.people["2022"].get(pk, 0) < 2500:
            return None
        share, what = max((self.run[year][c].get(pk, 0) / total, c) for c in RUNS)
        return (share, what) if 0.10 <= share <= 0.90 and share * total >= 1e6 else (0, None)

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
                return found, f"{self.by_id[p['state']]['name'] if state else 'U.S.'} {self.like(p, state)} of similar size"
        held = self.ranked[p["kind"], ""]
        if recounted and p["state"] in RECOUNTED or bisect_left(held, (self.size(p), 0)) < len(held) - 60:
            return None, None
        held = [(size, pk) for size, pk in held[-90:] if pk in have and pk != p["pk"]]
        start = max(0, min(bisect_left(held, (self.size(p), 0)) - 15, len(held) - 30))
        found = held[start:start + 30]
        if len(found) == 30 and found[0][0] >= self.size(p) / 4:
            return [have[pk] for _, pk in found], f"of the 30 U.S. {self.like(p)} closest in size"
        return None, None

    @staticmethod
    def like(p, state=""):
        """The Census Bureau's cities are also villages, boroughs and towns. A village is held against places, not cities."""
        return "places" if p["kind"] == "city" and own_noun("city", p["function"], p["id"]) != "city" else called(p["kind"], state)

    def standing(self, p, key):
        year = self.year(p["pk"]) if key in ("police", "debt") else ""
        have = self.values.get((key, year), {})
        mine = have.get(p["pk"])
        found, said = self.peers(p, have, key == "students") if mine is not None else (None, None)
        if not found:
            return None
        middle = sorted(found)[len(found) // 2]
        strange = abs(mine) > CHANGES[key] if key in CHANGES else key != "governments" and middle > 0 and not middle / 4 <= mine <= middle * 4
        return dict(key=key, year=year, mine=mine, middle=middle, below=sum(v < mine for v in found) / len(found), above=sum(v > mine for v in found) / len(found),
                    of=said, among=len(found), strange=strange)

    def news(self, s):
        """Is this number far enough from places like it to open a page, and one that nothing of ours takes back?"""
        if s["strange"] or not (s["below"] >= 0.9 or s["above"] >= 0.9):
            return False
        if s["key"] in CHANGES:
            return abs(s["mine"]) >= SMALLEST_CHANGE[s["key"]] and (s["mine"] > 0) == (s["below"] >= 0.9)
        return s["mine"] >= 25 if s["key"] == "police" else s["above"] >= 0.9 if s["key"] == "debt" else True

    # The rule

    def choose(self, p):
        """Which opening fits, and the numbers it needs."""
        pk, kind = p["pk"], p["kind"]
        systems = self.open_violations.get(pk, {})
        wrong = [w for w in self.wrong_with_water[pk] if not w.startswith(LEAD_LIST)]
        if kind in ("city", "town") and len(systems) == 1 and p["population"] and wrong:
            [(system, violations)] = systems.items()
            if violations >= 1 and 0.5 <= self.water_serves[pk].get(system, 0) / p["population"] <= 2:
                return "water", dict(mine=violations, wrong=wrong)
        year = self.year(pk) if kind in ("city", "town", "county") else None
        share, what = self.share.get(year, {}).get(pk, (0, None))
        if what:
            found, said = self.peers(p, {q: self.run[year][what].get(q, 0) / self.spent[year][q] for q in self.share[year]})
            if found and sum(v >= 0.10 for v in found) / len(found) < 0.2:
                return "runs", dict(mine=share, what=what, of=said, year=year)
        far = [s for key, kinds in KINDS.items() if kind in kinds for s in [self.standing(p, key)] if s and self.news(s)]
        if far:   # the furthest from the middle, and a change before a level
            best = max(far, key=lambda s: (max(s["below"], s["above"]), s["key"] in CHANGES))
            return best["key"], best
        now, then = self.enrollment(pk)
        if kind == "school" and now:
            return "enrolled", dict(now=now, then=then if then >= 100 else 0)
        if kind == "county" and pk in self.held:
            return "where", {}
        lived = self.lived(p)
        if kind in ("city", "town", "county") and lived:
            return "count", lived
        return ("where", {}) if kind != "tribe" else ("name", {})

    def lived(self, p):
        """How many people live here, when, and how many did before where a change means something."""
        now, then = self.made.lived(self.made.places[p["pk"]])
        if not now:
            q = self.made.places[p["pk"]]
            return dict(now=q["population"], year=str(q["population_year"]), then=None) if q["population"] and q["population_year"] else None
        far = not then or now[2] < 1000 or abs(now[2] / then[2] - 1) > CHANGES["people"] / 100
        return dict(now=now[2], year=now[1][:4], then=None if far else then[2], since=then and then[1][:4])

    def than(self, s):
        """ "That is more than in 9 of 10 Ohio cities of similar size." """
        high = s["below"] >= 0.9
        n = f"{round((s['below'] if high else s['above']) * s['among'])}" if s["of"].startswith("of the 30") else "9 of 10"
        return f"{'more' if high else 'less'} than in {n} {s['of']}"

    def say(self, p, key, s):
        """The sentence, the words in it that carry the news, and what to put under those words when they stand alone."""
        name, m = p["name"], s.get("mine")
        year, noun = lower(when(self.closed[p["pk"], s["year"]])) if s.get("year") in COUNTS else "", own_noun(p["kind"], p["function"], p["id"])
        if key == "water":
            short = f"{m:.0f} health violation{'s' * (m != 1)}"
            kinds = s["wrong"]
            what = f": {kinds[0]}" if len(kinds) == 1 and m == 1 else f". One is for {kinds[0]}"
            return f"The water system that serves {name} has {short} that the EPA still lists as open{what}.", short, "still open at the water system, September 2026"
        if key == "runs":
            short, what = f"{100 * m:.0f} cents", RUNS[s["what"]]
            few = f"Of {s['of'].removeprefix('of ')}, fewer than 1 in 5 spend" if s["of"].startswith("of ") else f"Fewer than 1 in 5 {s['of']} spend"
            return (f"{name} spent {short} of every dollar on {what} {year}. {few} even 10 cents on that.",
                    short, f"of every dollar the {noun} spent went to {what}, {year}")
        if key == "count":
            return self._count(p, s, noun)
        if key == "enrolled":
            return enrolled(name, s["now"], s["then"], first_count(p["state"])), count(s["now"]), "students, fall 2025"
        if key == "where":
            return self._where(p, noun)
        if key == "name":
            return f"{name} is a tribal nation. We hold no number about it yet.", "tribal nation", ""
        middle, than = s["middle"], self.than(s)
        if key == "people":
            short = f"{abs(m):.1f}% {more(m)}".replace(".0%", "%")
            return (f"{name} has {short} people than in 2020. That is a bigger {'gain' if m > 0 else 'loss'} than {than.split(' than ', 1)[1]}. "
                    f"The middle one {moved(middle, 'grew', 'shrank')}."), short, "people than in 2020"
        if key == "students":
            short, then = f"{abs(m):.0f}% {more(m)}", "in 2020" if p["state"] in RECOUNTED else "ten years ago"
            return (f"{name} has {short} students than {then}. That is a bigger {'gain' if m > 0 else 'loss'} than {than.split(' than ', 1)[1]}. "
                    f"The middle one {moved(middle, 'gained', 'lost', 0)}."), short, f"students than {then}"
        if key == "debt":
            short = "less than a month" if m < 1 else f"{m:.0f} month{'s' * (m >= 1.5)}"
            return f"{name} owed {short} of its income {year}. That is {than}. The middle one owed {middle:.0f} months.", short, f"of its income is what it owed, {year}"
        if key == "governments":
            return f"{count(m)} public bodies tax or serve people in {name}. That is {than.replace('less', 'fewer')}. The middle one has {count(middle)}.", count(m), "public bodies tax or serve people here"
        what, year = ("for each resident on police", year) if key == "police" else ("on each student", "in 2023-24")
        patrols = " Patrols by a sheriff or the state aren't in it." if key == "police" and s["above"] >= 0.9 and not MERGED.search(p["function"] or "") else ""
        return f"{name} spent ${count(m)} {what} {year}. That is {than}. The middle one spent ${count(middle)}.{patrols}", f"${count(m)}", f"{what}, {year}"

    def _count(self, p, s, noun):
        """How many people live here. Under 1,000, a few people more or fewer mean nothing, so it says where the place is."""
        now, then, short = s["now"], s["then"], many(s["now"], "person", "people")
        label = f"lived here in {s['year']}"
        if now >= 1000:
            return lived(p["name"], now, then, s["year"], s.get("since")), count(now), f"people, {s['year']}"
        what = self.around(p) if p["name"].lower().endswith(noun) else f"a {noun} in {self.around(p)}"
        if not now:
            return f"The Census Bureau estimates that nobody lived in {p['name']}, {what}, in {s['year']}.", "nobody", label
        return f"{upper(short)} lived in {p['name']}, {what}, in {s['year']}.", short, label

    def around(self, p):
        """The county a place is in, or its state where no county is listed."""
        county = self.by_id.get((p["county"] or "").split("|")[0])
        return (county or self.by_id[p["state"]])["name"]

    def _where(self, p, noun):
        if p["kind"] == "county":
            held, cities = self.held[p["pk"]], self.cities[p["pk"]]
            town = "city" if cities <= {"city"} else next(iter(cities)) if len(cities) == 1 else ""
            called_so = {"city": lambda n: (town if n == 1 else {"city": "cities"}.get(town, town + "s")) if town else "cities and " + max(cities - {"city"}, key=len) + "s"}
            parts = [f"{count(n)} {called_so[kind](n) if kind in called_so else called(kind, p['state'], n)}" for kind in ("city", "town", "school", "district") for n in [held[kind]] if n]
            all_of_them = count(self.bodies(p["pk"]))
            return (f"{all_of_them} public bodies tax or serve people in {p['name']}: {', '.join([f'the {noun} itself', *parts[:-1]])} and {parts[-1]}.",
                    all_of_them, "public bodies tax or serve people here")
        county = self.by_id.get((p["county"] or "").split("|")[0])
        same = self.held[county["pk"]][p["kind"]] if county and p["census_id"] else 0
        year = self.year(p["pk"])
        spent = self.spent[year].get(p["pk"], 0) if year in COUNTS and self.sound(p["pk"], "Spending", year) else 0
        tail = f" It spent {money(spent)} {lower(when(self.closed[p['pk'], year]))}." if spent > 0 else ""
        what = called(p["kind"], p["state"], 2) if same > 1 else noun
        short = f"one of {count(same)} {what}" if same > 1 else what
        return one_of(p["name"], p["kind"], p["state"], same, self.around(p)) + tail, short, f"in {self.around(p)}"

    def fact(self, p):
        """The opening in the shape of every other fact, with what it leaves open. None for a state, the country or a tribe."""
        if p["kind"] not in ("city", "town", "county", "school", "district"):
            return None
        key, s = self.choose(p)
        say, short, label = self.say(p, key, s)
        source = SOURCE.get(key, "").rstrip("/")
        publisher, url = self.sources.get(source, ("Census Bureau", "https://www.census.gov/data/tables/2026/econ/gus/2026-governments.html"))
        unknown, add = UNKNOWN[s["what"] if key == "runs" else key]
        if p["id"] in RUN_BY:       # The city that runs it is asked for its budget, not this county.
            unknown, add = f"How much of {self.by_id[RUN_BY[p['id']]]['name']}'s money is spent here.", ""
        beside = self.beside(p, key)
        return dict(
            id="opening", rule=key, record=RECORD[key], question=self._question(p, key), say=upper(say), short=short, label=label,
            source=source or "registry", by=BY.get(publisher, publisher), url=url,
            through=self.closed[p["pk"], s["year"]] if source == MONEY.rstrip("/") else f"{s['year']}-07-01" if key == "count" else THROUGH[key],
            unknown=unknown.format(kind="the district" if p["kind"] in ("school", "district") else "the " + own_noun(p["kind"], p["function"], p["id"])), **({"add": add} if add else {}), **({"beside": beside} if beside else {}))

    def beside(self, p, key):
        """How the middle of the places like it did, for an opening that doesn't say so itself."""
        s = self.standing(p, {"count": "people", "enrolled": "students"}.get(key, "")) if key in ("count", "enrolled") else None
        if not s or s["strange"]:
            return ""
        did = moved(s["middle"], "grew", "shrank") if key == "count" else moved(s["middle"], "gained", "lost", 0)
        return f"Among {s['of'][3:]}, the middle one {did}." if s["of"].startswith("of ") else f"Among {count(s['among'])} {s['of']}, the middle one {did}."

    def _question(self, p, key):
        if key in UNUSUAL:
            return f"What stands out about {p['name']}?"
        return {"count": f"How many people live in {p['name']}?", "enrolled": f"How many students are in {p['name']}?"}.get(key, f"What is {p['name']}?" if p["kind"] != "county" else f"Who taxes or serves people in {p['name']}?")


GROUPS = (("people", "Growing and shrinking", {"people"}), ("schools", "Schools", {"students", "per_student"}), ("debt", "What they owe", {"debt"}),
          ("police", "Police", {"police"}), ("runs", "What few others spend on", {"runs"}), ("water", "Drinking water", {"water"}),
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
        print(f"\n{name}  [{key}]\n  {upper(made.say(p, key, s)[0])}\n  Can't tell you: {fact.get('unknown', '')} ({fact.get('add', '')}; {fact.get('by', '')}, {fact.get('through', '')})")
        for key, kinds in KINDS.items():
            s = made.standing(p, key) if p["kind"] in kinds else None
            if s:
                print(f"    {key:12} {s['mine']:,.1f}, middle {s['middle']:,.1f}, over {100 * s['below']:.0f}% of {s['among']} {s['of']}{'' if made.news(s) else '. Not news'}")


if __name__ == "__main__":
    main(sys.argv[1:])
