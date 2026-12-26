"""What national records say about a place, as sentences a resident would read.

Each fact is worked out once, when the national database is built. The site, the MCP and
`./civic show` all print the same words. The first is the one the page opens with, from opening.py. A number the publisher mostly filled in is left out,
because it describes places like this one, not this one.

    python3 -m engine.facts or/portland     print one place's facts from build/us.db
"""
from __future__ import annotations

import json
import math
import re
import sqlite3
import sys
from bisect import bisect_left
from collections import Counter, defaultdict
from pathlib import Path

from engine import contradict, own, receipts, source, sure
from engine.national import closest_count
from engine.registry import RUN_BY

MONTHS = "January February March April May June July August September October November December".split()
BY = {
    "U.S. Census Bureau": "Census Bureau", "Federal Bureau of Investigation": "FBI",
    "U.S. Environmental Protection Agency": "EPA", "U.S. Bureau of Labor Statistics": "Bureau of Labor Statistics",
    "U.S. Election Assistance Commission": "Election Assistance Commission",
    "U.S. Census Bureau and National Center for Education Statistics": "Census Bureau",
    "National Center for Education Statistics": "National Center for Education Statistics",
}
MONEY, JOBS = "us/spending-governments/", "us/services-government-jobs/"
PEOPLE, HOMES = "us/about-population/population", "us/about-people-and-homes/"
SCHOOL, STUDENTS, SCORES = "us/spending-schools/", "us/services-schools/", "us/results-schools/"
VOTES = "us/elections-run/"
CRIME, WORK, WATER = "us/results-crime/", "us/about-jobs/", "us/results-drinking-water/"
HOUSE, CONGRESS = "us/officials-house-districts/land", "us/officials-congress"
WANTED = {
    PEOPLE: [""], HOMES + "median_income": [""], HOMES + "median_rent": [""], HOMES + "rent_burden": [""],
    HOMES + "property_tax": [""], HOMES + "property_tax_limit": None,
    MONEY + "spending": None, MONEY + "revenue": ["", "Property tax", "From the state"], MONEY + "debt": [""],
    MONEY + "capital": [""], MONEY + "not_whole": None, MONEY + "estimated_share": None, JOBS + "full_time": [""], JOBS + "estimated_share": None,
    SCHOOL + "current": [""], STUDENTS + "students": [""], STUDENTS + "schools": [""], STUDENTS + "students_per_teacher": [""],
    SCORES + "reading4": [""], SCORES + "math8": [""], SCORES + "graduation": [""],
    CRIME + "police_violent": ["", "Murder"], CRIME + "police_property": ["", "Vehicle theft"], CRIME + "estimated_violent": [""],
    CRIME + "estimated_property": [""], CRIME + "crime_population": [""],
    CRIME + "county_police_violent": ["", "Murder"], CRIME + "county_police_property": ["", "Vehicle theft"],
    WORK + "unemployment_rate": [""], WORK + "weekly_pay": [""],
    VOTES + "voted": [""], VOTES + "turnout": [""],
    WATER + "people_served": None, WATER + "health_violations": None, WATER + "still_open": None, WATER + "missed_tests": None, WATER + "other_violations": None,
    WATER + "may_serve": None, WATER + "may_serve_violations": None, WATER + "may_serve_open": None, WATER + "may_serve_missed": None,
    WATER + "systems": [""], WATER + "systems_violating": [""], WATER + "systems_open": [""], WATER + "systems_unsure": [""],
}
STEADY = [(MONEY + "spending", ""), (MONEY + "spending", "Police"), (MONEY + "revenue", "Property tax")]
# Services that one city runs and the next one leaves to somebody else. With them, totals can't be compared.
EXTRA = {"Schools": "schools", "Electricity and gas": "electricity or gas", "Health and hospitals": "hospitals and health care",
         "Transit": "transit", "Colleges": "a college"}
# A bigger change than this, in percent, is more often a border that moved, a merger, an online school or a new way of counting
# than people who came or left. The two numbers are given and no change is worked out, as in the stories about both.
CHANGES = {"people": 25, "students": 50}
# In 2015 California counted about 555,000 charter school students with their districts, and by 2020 most of them apart.
# So a district's change there starts in 2020. Los Angeles would seem to have lost 39% of its students. It lost 15% since 2020.
RECOUNTED = {"ca": "2020-21"}


def first_count(state):
    """The school year a district's change in students can start from."""
    return RECOUNTED.get(state, "2015-16")


KINDS = [("county", "county", "counties"), ("city", "city", "cities"), ("town", "town or township", "towns and townships"),
         ("school", "school district", "school districts"), ("district", "special district", "special districts, for things like fire and water")]
LOCAL = {k for k, _, _ in KINDS}
NOT_A_PURPOSE = {"", "Interest on debt", "Payments to other governments", "Other services"}
BIG = {"Police": "police", "Fire": "fire protection", "Roads": "roads", "Parks and recreation": "parks and recreation", "Libraries": "libraries",
       "Water and sewer": "water and sewers", "Jails and courts": "jails and courts", "Health and hospitals": "health and hospitals",
       "Schools": "schools", "Housing": "housing", "Public assistance": "help for people with low incomes",
       "Electricity and gas": "electricity and gas", "Transit": "transit", "Colleges": "colleges",
       "Running the government": "running the government"}
NOUN = {"city": "the city", "county": "the county", "town": "the town", "school": "the district", "district": "the district",
        "state": "the state", "tribe": "the government", "country": "the federal government"}
PLURAL = {"city": "cities", "county": "counties", "town": "towns", "school": "school districts", "district": "districts", "state": "states"}


TOWNS = {"ct", "ma", "me", "nh", "ny", "ri", "vt", "wi"}
# So little a resident is a contract, a grant or a mistake, and not what policing costs.
LEAST_FOR_POLICE = 25
VOCATIONAL = "Special Or Vocational Education"
COLLEGE, CHARTER, TRIBAL = "Post-Secondary", "Charter school", "Tribal compact school"
# With fewer residents, one loan or one truck changes the number. Such a place isn't set beside one that has more.
FEW = 2500


def called(kind, state="", number=2):
    """What people there call it. New York, Wisconsin and New England have towns. Elsewhere they are townships."""
    if kind == "town" and state not in TOWNS:
        one, many = "township", "townships" if state else "towns and townships"
    elif kind == "district":
        one, many = "special district", "special districts"
    else:
        one, many = "school district" if kind == "school" else kind, PLURAL[kind]
    return one if number == 1 else many


def money(v, exact=False):
    v = abs(v)
    for size, word in ((1e12, "trillion"), (1e9, "billion"), (1e6, "million")):
        if v >= size * 0.9995:
            n = v / size
            return f"${n:.0f} {word}" if n >= 99.5 else f"${n:.1f} {word}".replace(".0 ", " ")
    return f"${v:,.0f}" if exact or v < 10000 else f"${round(v, -3):,.0f}"


def each(v):
    return f"${v:,.0f}" if v >= 10 else f"${v:,.2f}"


def count(v):
    return f"{v:,.0f}"


def many(v, one, more):
    return f"{'no' if not v else count(v)} {one if v == 1 else more}"


def percent(v):
    return f"{v:.1f}%" if v < 10 and round(v, 1) % 1 else f"{v:.0f}%"


def when(through):
    """The year the books closed, as a reader would say it. The Census Bureau's 2022 covers years that closed from July 2021
    on, and Columbus closed in December 2021, so its number is about 2021."""
    y, m = int(through[:4]), int(through[5:7])
    return f"In {y}" if m == 12 else f"In the year ending {MONTHS[m - 1]} {y}"


def said_day(iso):
    return f"{MONTHS[int(iso[5:7]) - 1]} {int(iso[8:])}, {iso[:4]}"


def nth(category):
    """"Congressional District 13" as "13th". Nothing when the whole state is one district."""
    n = re.search(r"\d+$", category)
    if not n:
        return ""
    n = int(n[0])
    return f"{n}{'th' if n % 100 in (11, 12, 13) else {1: 'st', 2: 'nd', 3: 'rd'}.get(n % 10, 'th')}"


def share(part, whole):
    """Never 100% or 0% of a place that is split."""
    p = 100 * part / whole
    return "under 0.1%" if p < 0.1 else "over 99.9%" if 99.9 < p < 100 else f"{p:.1f}".removesuffix(".0") + "%"


def listed(items):
    return " and ".join([", ".join(items[:-1]), items[-1]] if items[2:] else items)


def ruler(p):
    """Who holds the money: a state's government, not the state."""
    return f"{p['name']}'s state government" if p["kind"] == "state" and p["id"] != "dc" else p["name"]


def whole(state):
    return state["name"] + (" State" if state["id"] in ("ny", "wa") else "")


def lower(text):
    return text[0].lower() + text[1:]


def upper(text):
    return text[0].upper() + text[1:]


# One government for a city and its parish. Its money is the whole parish's, and the Census Bureau counts only the city's people.
# Divided by those, Baton Rouge would spend twice as much on each resident as it does. Terrebonne has its parish's number and residents.
WHOLE_PARISH = {"la/baton-rouge": "East Baton Rouge Parish", "la/lafayette": "Lafayette Parish"}
# Where the city and the county are one, the sheriff is in its own number.
MERGED = re.compile(r"Consolidated|Unified|Metro|Urban County|City and|City-Parish|^County$")


def unsaid(kind):
    """What is never named as the largest part: beside the states' own counts, the Census Bureau's number for it is off by two times
    or more in over 1 place in 50. Run engine/ruler.py after each new file."""
    return {"county": ("Fire", "Roads"), "city": ("Fire",), "town": ("Fire",)}.get(kind, ())


def first_sentence(text):
    """The full stop in St. Paul, U.S. or No. 5 ends no sentence. The same rule as `sentences` in the site's words.ts."""
    for m in re.finditer(r"[.!?](?=\s+[\"“(]?[A-Z0-9$])", text):
        if not re.search(r"\b(?:[A-Z]|St|Ste|Mt|Ft|Dr|Jr|Sr|No|Mr|Ms|Mrs|Ave|Assn|Cen|Co|Comp|Coord|Ctr|Dist|Fac|Haz|Improv|Ins|Metro|Mun|Mut|Oper|Own|Prop|Purp|Reg|San|Svc|Vly)\.$", text[:m.end()]):
            return text[:m.end()]
    return text.rstrip(".") + "."


def named(name):
    """What to call it in a sentence. The Town of Naples stands beside the village called Naples. The Census Bureau lists "Amherst
    Town", and people there say Amherst. In four names the word belongs. The same rule as `called` in the site's words.ts."""
    if name.endswith(" Town") and name not in ("Charles Town", "New Town", "Boys Town", "Old Town"):
        name = name.removesuffix(" Town")
    name = re.sub(r"^\((?:City|Town|Village) of\) ", "", name)
    return "the " + name if re.match(r"(?:Town|Village|City) of ", name) else name


def own_noun(kind, function="", place=""):
    """What people there call it: a village is a village, though the Census Bureau files it with cities."""
    if kind == "city" and place.startswith("pr/"):
        return "municipality"
    if kind == "city" and re.fullmatch(r"ma/.+-town", place):
        return "town"
    if kind in ("city", "town"):
        found = re.fullmatch(r"(?:Charter |Civil )?(Town|Village|Borough|Township|Plantation|Municipality)", function or "")
        return found[1].lower() if found else kind
    if kind == "county" and function in ("Parish", "Borough"):
        return function.lower()
    return {"school": "school district", "district": "special district", "tribe": "tribal nation"}.get(kind, kind)


class Facts:
    def __init__(self, db: sqlite3.Connection):
        self.db = db
        self.places = {r[0]: dict(zip(("pk", "id", "name", "kind", "state", "population", "lat", "lon", "active", "census_id", "population_year", "function"), r))
                       for r in db.execute("SELECT pk,id,name,kind,state,population,lat,lon,active,census_id,population_year,function FROM places")}
        for p in self.places.values():
            p["name"] = "the " + p["name"] if p["id"] in ("us", "dc") else named(p["name"])
        self.by_id = {p["id"]: p for p in self.places.values()}
        self.sources = {i: dict(id=i, by=BY.get(publisher, publisher), url=url)
                        for i, publisher, url in db.execute("SELECT id,publisher,url FROM sources")}
        # The kept national tables have no state's record in them, and some sentences say a number that a state's own office counts. See own.py.
        for name in own.of_states():
            if name not in self.sources and (source.PLACES / name / "source.json").is_file():
                meta = source.read(source.PLACES / name, figures=False).meta
                self.sources[name] = dict(id=name, by=BY.get(meta["publisher"], meta["publisher"]), url=meta["url"])
        self.rows = defaultdict(lambda: defaultdict(list))
        for measure, categories in WANTED.items():
            pk = db.execute("SELECT pk FROM measures WHERE id=?", (measure,)).fetchone()
            if not pk:
                continue
            for place, category, kind, period, value, status, through in db.execute(
                    "SELECT place,category,period_type,period,value,status,through FROM figures WHERE measure=?", pk):
                if categories is None or category in categories:
                    self.rows[measure, category][place].append((through or period, period, value, status))
        for held in self.rows.values():
            for rows in held.values():
                rows.sort()
        self.crime_notes = defaultdict(lambda: defaultdict(list))
        for pk, measure, period, kind, note in db.execute("""SELECT n.place,m.id,n.period,n.kind,n.note FROM notes n JOIN measures m ON m.pk=n.measure
                WHERE m.id LIKE 'us/results-crime/%' ORDER BY m.id"""):
            held = self.crime_notes[pk, measure.rsplit("/", 1)[1].rsplit("_", 1)[0], period][kind]
            if note not in held:
                held.append(note)
        # The years whose residents the Census Bureau counts inside borders that came later. See extract.py in places/us/about-population.
        self.redrawn_borders = defaultdict(set)
        for pk, period in db.execute("SELECT n.place,n.period FROM notes n JOIN measures m ON m.pk=n.measure WHERE m.id=? AND n.kind='restated'", (PEOPLE,)):
            self.redrawn_borders[pk].add(int(period[:4]))
        # Numbers that another count contradicts, and the pair that says so. See contradict.py and registry/pairs.json.
        self.apart = {(pair.place, m.measure, m.category, m.period): pair for pair in contradict.find(db, [r for r in contradict.table() if "page" in r]) for m in pair.marks()}
        self._seats()
        # What each health rule a water system broke was, and when. See entries.csv in places/us/results-drinking-water.
        self.two_ways = {pk for pk, in db.execute("SELECT n.place FROM notes n JOIN measures m ON m.pk=n.measure WHERE m.id=?", (WATER + "may_serve",))}
        self.broken = defaultdict(list)
        for pk, title, began, ended in db.execute("""SELECT e.place,e.title,e.date,e.until FROM entries e JOIN sources s ON s.pk=e.source
                WHERE s.id=? ORDER BY e.until='' DESC,e.until DESC,e.id""", (WATER.rstrip("/"),)):
            self.broken[pk].append((lower(title), began, ended))
        self.editions = {}
        self.purposes = sorted({c for m, c in self.rows if m == MONEY + "spending"} - NOT_A_PURPOSE)
        # The systems that may serve a place, each as "East Bay MUD (CA0110005)". See places/us/results-drinking-water.
        self.may_serve = defaultdict(list)
        for m, category in self.rows:
            if m == WATER + "may_serve":
                for pk in self.rows[m, category]:
                    self.may_serve[pk].append(category)
        self.notices = sorted(c for m, c in self.rows if m == WATER + "other_violations" and c and not c.startswith("Water system "))
        self._neighborhood()
        self.columns, self.schools = {}, {}
        self.unfit = dict(self.jumps())
        self.few_students = {pk for size, pk in self.ranked["school", ""] if size < 300}

    def _seats(self):
        """Who is in Congress now, by seat, and the House districts of each place, for this Congress and the next."""
        self.seats, self.districts, self.redrawn = {}, defaultdict(lambda: defaultdict(list)), set()
        for id, name in self.db.execute("SELECT e.id,e.text FROM entries e JOIN sources s ON s.pk=e.source WHERE s.id=?", (CONGRESS,)):
            self.seats[id] = name
        self.as_of = (self.db.execute("SELECT retrieved FROM sources WHERE id=?", (CONGRESS,)).fetchone() or [""])[0]
        for place, category, period, value, through in self.db.execute("""SELECT f.place,f.category,f.period,f.value,f.through FROM figures f
                JOIN measures m ON m.pk=f.measure WHERE m.id=? AND f.through>? ORDER BY f.period,f.value DESC""", (HOUSE, self.as_of)):
            self.districts[place][period, through].append((category, value))
        for place, held in self.districts.items():
            now, *later = held.values()
            if later and now != later[0]:
                self.redrawn.add(self.places[place]["state"])

    # finding numbers

    def newest(self, place, measure, category=""):
        rows = self.rows[measure, category].get(place["pk"])
        return rows[-1] if rows else None

    def at(self, place, measure, category, period):
        return next((r for r in self.rows[measure, category].get(place["pk"], ()) if r[1] == period), None)

    def people(self, place, through):
        """Residents on the July 1 closest to the middle of the year that ended then. See national.closest_count for when nobody divides."""
        rows = self.rows[PEOPLE, ""].get(place["pk"])
        if rows:
            held = {int(r[1][:4]): r[2] for r in rows}
            return held.get(closest_count(held, through, self.redrawn_borders[place["pk"]]))
        return place["population"] if place["kind"] in ("city", "town", "county", "state") else None

    def served(self, place, through):
        """The people its money is spent on, or None when nobody counts them."""
        return None if place["id"] in WHOLE_PARISH else self.people(place, through)

    def guessed(self, place, measure, period, what):
        """Did the publisher fill in more than half of this total?"""
        row = self.at(place, measure + "estimated_share", what, period)
        return bool(row and row[2] > 50)

    def edition(self, place):
        """The newest year of money figures that hangs together with the one before it.

        Some federal files miss whole lines: Cuyahoga County's property tax falls from $386 million to $14 million."""
        if place["pk"] not in self.editions:
            periods = sorted({r[1] for c in ("", *self.purposes) for r in self.rows[MONEY + "spending", c].get(place["pk"], ())}, reverse=True)
            kept = None
            for new, old in zip(periods, [*periods[1:], None]):
                if old is None or not any(self._jumps(place, m, c, new, old) for m, c in STEADY):
                    kept = new
                    # A total the Census Bureau mostly filled in says little when the place reported the year before.
                    if old and old >= "FY2022" and self.guessed(place, MONEY, new, "Spending") and not self.guessed(place, MONEY, old, "Spending"):
                        kept = old
                    break
            self.editions[place["pk"]] = kept
        return self.editions[place["pk"]]

    def jumps(self):
        """Every place and year whose file doesn't fit the one before it, with the year before. The server reads them as notes."""
        for pk, place in self.places.items():
            periods = sorted({r[1] for c in ("", *self.purposes) for r in self.rows[MONEY + "spending", c].get(pk, ())}, reverse=True)
            for new, old in zip(periods, periods[1:]):
                if not any(self._jumps(place, m, c, new, old) for m, c in STEADY):
                    break
                yield (pk, new), old

    def _jumps(self, place, measure, category, new, old):
        after, before = self.at(place, measure, category, new), self.at(place, measure, category, old)
        if not before or before[2] < 1e6:
            return bool(after and after[2] > 4e6 and before and before[2] > 0 and after[2] > 20 * before[2])
        return not after or not before[2] / 4 <= after[2] <= before[2] * 4

    def lived(self, p):
        """The newest count of residents, and the one its change starts from. No start when the change is too big, or came in one
        jump, to be only people who came or left."""
        rows = self.rows[PEOPLE, ""].get(p["pk"])
        if not rows:
            return None, None
        now, since = rows[-1], {r[1][:4]: r for r in rows}
        first, second = since.get("2020"), since.get("2021")
        # In 2020 students and others were away, so some towns look half empty that July.
        then = second if first and second and first[2] and abs(second[2] / first[2] - 1) > 0.05 else first
        return now, then if then and then is not now and then[2] else None

    def jumped(self, p):
        """Did most of the change since 2021 come in one year? That is a border, a corrected count, a dorm or a prison."""
        rows = [r for r in self.rows[PEOPLE, ""].get(p["pk"], ()) if "2021" <= r[1][:4] <= "2025"]
        steps = [abs(b[2] / a[2] - 1) for a, b in zip(rows, rows[1:]) if a[2]]
        whole = abs(rows[-1][2] / rows[0][2] - 1) if rows and rows[0][2] else 0
        return bool(steps) and (max(steps) > 0.10 or max(steps) > 0.05 and max(steps) > 0.7 * whole)

    # places to compare with

    def size(self, p):
        """Residents, or students for a school district."""
        if p["kind"] != "school":
            return p["population"]
        row = self.at(p, STUDENTS + "students", "", "2025-26")
        return row and row[2]

    def _neighborhood(self):
        self.ranked, self.grid = defaultdict(list), defaultdict(list)
        for p in self.places.values():
            size = self.size(p) if p["active"] else None
            if size:
                self.ranked[p["kind"], p["state"]].append((size, p["pk"]))
                self.ranked[p["kind"], ""].append((size, p["pk"]))
            if p["active"] and p["population"]:
                if p["lat"] is not None and p["lat"] != "":
                    self.grid[p["kind"], int(float(p["lat"])), int(float(p["lon"]))].append(p["pk"])
        for held in self.ranked.values():
            held.sort()

    def like(self, p, state=""):
        """The Census Bureau's cities are also villages, boroughs and towns. A village is held against places, not cities."""
        return "places" if p["kind"] == "city" and own_noun("city", p["function"], p["id"]) != "city" else called(p["kind"], state)

    def peers(self, p, have, few=(), hidden=(), only=None):
        """The values of places like this one, and what to call them. Same kind and half to twice the size, at most 200
        on each side: the state's when 30 of them have the number, otherwise the country's. For one of the 60 largest,
        the 30 closest in size, if none is under a quarter of it. Otherwise nothing: New York City has no peers.
        `few` are the places with few people, which stand beside each other only. Places whose number another count
        contradicts (`hidden`) aren't in the values, and that never moves a place from its state to the whole country. `only` leaves out
        states. The rule of mcp/src/compare.ts, and mcp/test/peers.mjs holds the two together."""
        size = self.size(p)
        if not size:
            return None, None
        few = few if size >= (300 if p["kind"] == "school" else FEW) else ()
        fits = lambda pk: pk in have and pk not in few and pk != p["pk"] and (not only or only(self.places[pk]["state"]))
        for state in (p["state"], ""):
            held = self.ranked[p["kind"], state]
            low, high, middle = (bisect_left(held, (size * x, 0)) for x in (0.5, 2, 1))
            around = [pk for _, pk in held[max(low, middle - 200):min(high, middle + 200)]]
            found = [have[pk] for pk in around if fits(pk)]
            if len(found) >= 30:
                return found, f"{self.by_id[p['state']]['name'] if state else 'U.S.'} {self.like(p, state)} of similar size"
            if state and len(found) + sum(pk in hidden for pk in around) >= 30:
                return None, None
        held = self.ranked[p["kind"], ""]
        if bisect_left(held, (size, 0)) < len(held) - 60:
            return None, None
        held = [(size, pk) for size, pk in held[-90:] if fits(pk)]
        start = max(0, min(bisect_left(held, (size, 0)) - 15, len(held) - 30))
        found = held[start:start + 30]
        if len(found) == 30 and found[0][0] >= size / 4:
            return [have[pk] for _, pk in found], f"the 30 U.S. {self.like(p)} closest in size"
        return None, None

    def similar(self, p, category, period):
        """What the middle one of the places like it spent for each resident."""
        have, few, hidden = self.column(category, period)
        found, said = self.peers(p, have, few, hidden)
        return found and (sorted(found)[len(found) // 2], said, len(found))

    def column(self, category, period):
        """What every place spent for each resident, where the number can stand beside others. Then the places with few people,
        and those whose number another count contradicts. All spending is without what one place runs and the next one doesn't."""
        if (category, period) not in self.columns:
            value = self._per_resident(category, period)
            have = {pk: v for pk in self.rows[MONEY + "spending", category] for v in [value(self.places[pk])] if v is not None}
            people = {pk: self.served(self.places[pk], self.at(self.places[pk], MONEY + "spending", category, period)[0]) for pk in have}
            self.columns[category, period] = have, {pk for pk, n in people.items() if n < FEW}, self.torn(category, period)
        return self.columns[category, period]

    def near(self, place, value, most=2):
        """The closest places of the same kind that are not far bigger or smaller."""
        if place["lat"] in (None, "") or not place["population"]:
            return []
        lat, lon = float(place["lat"]), float(place["lon"])
        found = []
        for reach in (1, 3):
            for y in range(int(lat) - reach, int(lat) + reach + 1):
                for x in range(int(lon) - reach, int(lon) + reach + 1):
                    for pk in self.grid.get((place["kind"], y, x), ()):
                        p = self.places[pk]
                        if pk != place["pk"] and place["population"] / 5 <= p["population"] <= place["population"] * 5:
                            far = math.hypot(float(p["lat"]) - lat, (float(p["lon"]) - lon) * math.cos(math.radians(lat)))
                            found.append((far, pk))
            kept = []
            for _, pk in sorted(set(found)):
                v = value(self.places[pk])
                if v is not None:
                    kept.append((self.places[pk], v))
                if len(kept) == most:
                    return kept
        return kept

    # sentences

    @staticmethod
    def beside(mine, typical):
        """The middle of the places like this one. Says so when this one is so far off that something else is going on:
        another government may do the work, or the number may count something else."""
        if not typical:
            return ""
        far = typical[0] > 0 and not typical[0] / 4 <= mine <= typical[0] * 4
        return f" The middle among {typical[1]} was {each(typical[0])}." + (" This is far from places like it. We don't know why yet." if far else "")

    def fact(self, key, record, question, say, measure, through, short="", label="", topic="", bars=None):
        source = self.sources[measure.rsplit("/", 1)[0]]
        say = say[0].upper() + say[1:]
        made = dict(id=key, record=record, question=question, say=say, short=short, label=label, source=source["id"], by=source["by"],
                    url=source["url"], through=through)
        if topic:
            made["topic"] = topic
        if bars:
            made["bars"] = bars
        return made

    def of(self, place):
        kind = place["kind"]
        if not place["active"]:
            return []
        if kind == "school":
            order = (self.enrolled, self.per_student, self.class_size, self.school_staff, self.debt, self.congress)
        elif kind == "district":
            order = (self.spent, self.taxed, self.debt, self.staffed)
        elif kind == "country":
            order = (self.residents, self.governments, self.income, self.tax_bill, self.crime, self.unemployment, self.scores)
        elif kind == "state":
            order = (self.governments, self.residents, self.spent, self.biggest, self.per_student, self.scores, self.graduated,
                     self.voted, self.crime, self.income, self.unemployment, self.tax_bill, self.taxed, self.debt, self.congress)
        else:
            order = (self.policed, self.spent, self.biggest, self.residents, self.tax_bill, self.taxed, self.debt, self.staffed,
                     self.voted, self.crime, self.income, self.rent, self.unemployment, self.water, self.congress)
        if place["id"] in RUN_BY:
            order = (self.run_by, *order)
        return [f for f in (make(place) for make in order) if f]

    def run_by(self, p):
        """A county with no government of its own: who runs things there, and what the city that does it spends money on."""
        city = self.by_id[RUN_BY[p["id"]]]
        spent = [r[-1] for r in [self.rows[MONEY + "spending", ""].get(city["pk"])] if r]
        if not spent:
            return None
        does = sorted(((r[2], c) for c in self.purposes for r in [self.at(city, MONEY + "spending", c, spent[0][1])] if r and r[2] > 0 and c != "Running the government"), reverse=True)
        named = [BIG.get(c, c.lower()) for _, c in does]
        say = (f"{city['name']} does, for all five of its counties. {p['name']} has no government or budget of its own. "
               f"{when(spent[0][0])}, the city paid for {', '.join(named[:-1])} and {named[-1]}. Look under {city['name']} for what they cost.")
        made = self.fact("run-by", "about", "Who runs things here?", say, MONEY + "spending", spent[0][0], city["name"], "runs the government here")
        return dict(made, url="https://www.census.gov/content/dam/Census/library/publications/2024/econ/2022ISD.pdf")

    def residents(self, p):
        now, then = self.lived(p)
        if not now:
            return None
        year = now[1][:4]
        say = f"{upper(many(now[2], 'person', 'people'))} lived in {p['name']} in July {year}."
        if then:
            change = now[2] - then[2]
            far = then[2] >= 100 and abs(change) / then[2] > CHANGES["people"] / 100
            say += (f" That is the same as in {then[1][:4]}." if not change else
                    f" The estimate for {then[1][:4]} was {count(then[2])}. A change this big can also come from a border that moved or a corrected count." if far else
                    f" That is {count(abs(change))} {'more' if change > 0 else 'fewer'} than in {then[1][:4]}.")
        return self.fact("people", "about", "How many people live here?", say, PEOPLE, now[0], count(now[2]), f"people, July {year}")

    def governments(self, p):
        """How many counties, cities, towns and districts there are, from the registry."""
        # The Census Bureau's own list, so the count is the one it prints. Units only a state knows are left out.
        mine = ["city" if q["id"] == "dc" else q["kind"] for q in self.places.values()
                if q["census_id"] and (p["kind"] == "country" or q["state"] == p["id"]) and (q["kind"] in LOCAL or q["id"] == "dc")]
        if len(mine) < 2 or p["id"] == "dc":
            return None
        parts = [f"{count(n)} {many if n != 1 else one}" for kind, one, many in KINDS for n in [mine.count(kind)] if n]
        say = f"{p['name']} has {', '.join(parts[:-1]) + ' and ' if parts[1:] else ''}{parts[-1]}. That is {count(len(mine))} in all."
        made = self.fact("governments", "about", "How many counties, cities and districts are there?", say, PEOPLE, "2026-06-30", count(len(mine)), "counties, cities, towns and districts")
        return dict(made, source="registry", by="Census Bureau", url="https://www.census.gov/data/tables/2026/econ/gus/2026-governments.html")

    def income(self, p):
        row, state = self.newest(p, HOMES + "median_income"), self.by_id.get(p["state"])
        if not row:
            return None
        say = f"The middle household in {p['name']} made {each(row[2])} a year, in a survey from 2020 to 2024."
        there = state and state is not p and self.newest(state, HOMES + "median_income")
        if there:
            say += f" For all of {whole(state)} it was {each(there[2])}."
        return self.fact("income", "about", "What do people earn?", say, HOMES + "median_income", row[0], each(row[2]),
                         "a year in the middle household, 2020 to 2024", "jobs")

    def rent(self, p):
        row, burden = self.newest(p, HOMES + "median_rent"), self.newest(p, HOMES + "rent_burden")
        if not row:
            return None
        say = f"Rent and utilities typically cost {each(row[2])} a month in {p['name']}, in a survey from 2020 to 2024."
        if burden:
            say += f" {percent(burden[2])} of renters spent at least 30% of their income on housing."
        return self.fact("rent", "about", "What does it cost to rent?", say, HOMES + "median_rent", row[0], each(row[2]),
                         "a month for rent and utilities, 2020 to 2024", "housing")

    def tax_bill(self, p):
        """What homeowners told the survey they pay. It prints no closer number at $10,000 or more, or below $200.
        The survey of five years earlier is there too. A place that has only that one has no bill of today."""
        row, state = self.at(p, HOMES + "property_tax", "", "2024"), self.by_id.get(p["state"])
        survey, whole_bill = "a year in property tax, owners told a survey from 2020 to 2024.", " That is the whole bill, for schools, city, county and others."
        if row:
            short = each(row[2])
            say = f"The middle homeowner in {p['name']} paid {short} {survey}{whole_bill}"
            there = state and state is not p and self.at(state, HOMES + "property_tax", "", "2024")
            if there:
                say += f" For all of {whole(state)} it was {each(there[2])}."
        else:
            row, short = next(((r, words) for side, words in (("At least", "$10,000 or more"), ("Less than", "less than $200"))
                               for r in [self.at(p, HOMES + "property_tax_limit", side, "2024")] if r), (None, ""))
            if not row:
                return None
            say = f"At least half of the homeowners in {p['name']} paid {short} {survey}{whole_bill} The survey gives no closer number."
        return self.fact("tax-bill", "about", "What is a typical property tax bill?", say, HOMES + "property_tax", row[0], short,
                         "a year in property tax for the middle homeowner, 2020 to 2024", "housing")

    def extras(self, p, period, total):
        """The unusual services that make up a tenth or more of spending."""
        return [EXTRA[c] for c, v in self.run(p, period).items() if v >= 0.1 * total]

    def _per_resident(self, category, period):
        """What a place spent for each resident, or None when it can't stand beside others. All spending is without what one
        place runs and the next one doesn't."""
        torn = self.torn(category, period)
        def value(p):
            row = self.at(p, MONEY + "spending", category, period)
            if not row or p["pk"] in torn or (p["pk"], period) in self.unfit or self.guessed(p, MONEY, period, "Spending"):
                return None
            people = self.served(p, row[0])
            each = (row[2] - (0 if category else sum(self.run(p, period).values()))) / people if people else 0
            return each if each > 0 and (category != "Police" or each >= LEAST_FOR_POLICE) else None
        return value

    def torn(self, category, period, measure=MONEY + "spending"):
        """Whose number another count contradicts. For all spending that is also one of the services taken out of it."""
        return {pk for pk, m, c, y in self.apart if m == measure and y == period and (c == category or not category and c in EXTRA)}

    def run(self, p, period):
        """What it spent on each service that many places leave to somebody else."""
        return {c: r[2] for c in EXTRA for r in [self.at(p, MONEY + "spending", c, period)] if r and r[2] > 0}

    def _money(self, p, measure, category, what):
        row = self.newest(p, measure) if measure == MONEY + "debt" else self.at(p, measure, category, self.edition(p))
        if not row or row[2] <= 0 or self.guessed(p, MONEY, row[1], what):
            return None
        people = self.served(p, row[0]) if p["kind"] in ("city", "town", "county", "state") else None
        return row, (row[2] / people if people and people >= 50 else None)

    def spent(self, p):
        if p["kind"] == "school":
            return None
        found = self._money(p, MONEY + "spending", "", "Spending")
        if not found:
            return None
        row, per = found
        who = ruler(p)
        apart = self.told_apart(p, "spending", MONEY + "spending", "", row, f"What did {NOUN[p['kind']]} spend?", who)
        if apart:
            return apart
        say = self.not_whole(p, row, who) + f"{when(row[0])}, {who} spent {money(row[2])}"
        say += f", or {each(per)} for each resident." if per else "."
        say += self._count_before(p, "", row, per)
        if p["id"] in WHOLE_PARISH:
            say += f" That is for all of {WHOLE_PARISH[p['id']]}, which it also governs."
        extras = self.extras(p, row[1], row[2]) if per and p["kind"] != "state" else []
        if extras:
            say += f" That includes {listed(extras)}, which many {PLURAL[p['kind']]} don't pay for."
        elif per and p["kind"] != "state" and (mine := self.column("", row[1])[0].get(p["pk"])):
            run = listed([EXTRA[c] for c in self.run(p, row[1])])
            say += (f" Without {run}, that is {each(mine)}." if each(mine) != each(per) else "") + self.beside(mine, self.similar(p, "", row[1]))
        return self.fact("spending", "spending", f"What did {NOUN[p['kind']]} spend?", say, MONEY + "spending", row[0],
                         each(per) if per else money(row[2]), f"for each resident, {lower(when(row[0]))}" if per else f"spent {lower(when(row[0]))}")

    def not_whole(self, p, row, who):
        """Why the page gives an older year: the newer one in the file doesn't look like all it spent. See extract.py in places/us/spending-governments."""
        for reason in ("Spent, probably only a part", "Spent, far from what came in"):
            newer = self.newest(p, MONEY + "not_whole", reason)
            if newer and newer[1] > row[1]:
                year = newer[1].removeprefix("FY")
                if reason == "Spent, probably only a part":
                    return f"The Census Bureau's file for {year} seems to have only part of what {who} spent. "
                spent, came = newer[2], self.at(p, MONEY + "not_whole", "Taken in", newer[1])[2]
                out, into = ("only " * (v < other) + money(v) if v > 0 else "nothing" for v, other in ((spent, came), (came, spent)))
                return f"The Census Bureau's file for {year} has {out} going out for {who} and {into} coming in, so this is an older year. "
        return ""

    def told_apart(self, p, key, measure, category, row, asked, who, service="", topic=""):
        """The fact for a number that another count contradicts, or None. It says so before anything else, and `apart` tells a page
        that shows only the number to leave it out. It has no amount for each resident, and it stands beside nobody."""
        pair = self.apart.get((p["pk"], measure, category, row[1]))
        if not pair:
            return None
        made = self.fact(key, "taxes" if key == "property-tax" else "spending", asked, pair.page(who, service), measure, row[0], money(row[2]), pair.rule["short"], topic)
        return dict(made, apart=True)

    def _count_before(self, p, category, row, per):
        """The number from the last count of every place, which comparisons use, when this one is newer. Then two pages that
        give two numbers also say which is which."""
        if row[1] <= "FY2022" or not per or p["kind"] not in ("city", "town", "county"):
            return ""
        before = None if (p["pk"], MONEY + "spending", category, "FY2022") in self.apart else self.at(p, MONEY + "spending", category, "FY2022")
        people = before and self.served(p, before[0])
        if not before or before[2] <= 0 or not people or self.guessed(p, MONEY, "FY2022", "Spending") or not per / 4 <= before[2] / people <= per * 4:
            return ""
        return f" {when(before[0])} it was {each(before[2] / people)} for each resident."

    def biggest(self, p):
        total = self._money(p, MONEY + "spending", "", "Spending")
        if not total:
            return None
        period = total[0][1]
        apart = {c for c in ("", *self.purposes, "Other services") if (p["pk"], MONEY + "spending", c, period) in self.apart}
        parts = sorted(((r[2], c) for c in self.purposes if c not in apart for r in [self.at(p, MONEY + "spending", c, period)] if r and r[2] > 0), reverse=True)
        # A part that its own pay contradicts isn't named, and nothing is when a year of that pay could be one of the two largest.
        # What is left over is never named, but its pay counts too. mcp/src/asks.ts doesn't decide this again. It looks if this fact is there.
        if "" in apart or len(parts) > 1 and any(12 * self.apart[p["pk"], MONEY + "spending", c, period].other.value > parts[1][0] for c in apart):
            return None
        if len(parts) < 3 or parts[0][0] / total[0][2] < 0.1 or any(v >= parts[0][0] and c in unsaid(p["kind"]) for v, c in parts):
            return None
        first, second = parts[0], parts[1]
        share = 100 * first[0] / total[0][2]
        say = f"The largest share of that spending, {percent(share)}, went to {BIG.get(first[1], first[1].lower())}: {money(first[0])}."
        if second[1] not in unsaid(p["kind"]):
            say += f" Next came {BIG.get(second[1], second[1].lower())}, with {money(second[0])}."
        return self.fact("biggest", "spending", "Where did the most money go?", say, MONEY + "spending", total[0][0], percent(share),
                         f"of spending went to {BIG.get(first[1], first[1].lower())}")

    def policed(self, p):
        category = "Police"
        found = self._money(p, MONEY + "spending", category, "Spending")
        if not found:
            return None
        row, per = found
        value = lambda q: self.column(category, row[1])[0].get(q["pk"])
        what = "its sheriff and police" if p["kind"] == "county" else "police"
        asked = f"What did {NOUN[p['kind']]} spend on {'the sheriff and police' if p['kind'] == 'county' else 'police'}?"
        if not per and p["id"] not in WHOLE_PARISH:
            return None  # money of 2017, and nobody knows for how many people
        apart = self.told_apart(p, "police", MONEY + "spending", category, row, asked, p["name"], what, "safety")
        if apart:
            return apart
        if not per:
            return self.fact("police", "spending", asked, f"{when(row[0])}, {p['name']} spent {money(row[2])} on {what}.", MONEY + "spending", row[0], money(row[2]),
                             f"spent on police, {lower(when(row[0]))}", "safety")
        say = f"{when(row[0])}, {p['name']} spent {money(row[2])} on {what}, or {each(per)} for each resident."
        say += self._count_before(p, category, row, per)
        say += self.beside(per, self.similar(p, category, row[1])) if value(p) else " We don't know why it is so low." if per < LEAST_FOR_POLICE else ""
        near = self.near(p, value)
        bars = [dict(id=q["id"], name=f"{q['name']}, {self.by_id[q['state']]['name']}", value=round(v), through=self.at(q, MONEY + "spending", category, row[1])[0])
                for q, v in [(p, per), *near]] if near else None
        return self.fact("police", "spending", asked, say, MONEY + "spending", row[0], each(per),
                         f"for each resident on police, {lower(when(row[0]))}", "safety", bars)

    def by_state(self, p, number):
        """The number that the state's own office has for this place, as (day, value, sentence, measure, office). engine/ruler.py says how often the Bureau's is wrong."""
        rule, through, value = own.newest(number).get(p["id"], (None, "", 0))
        if value < 1000 or rule["source"] not in self.sources:
            return None
        people = self.served(p, through) if p["kind"] in ("city", "town", "county") else None
        per = value / people if people and people >= 50 else None
        year, month = through[:4], f"{MONTHS[int(through[5:7]) - 1]} {through[:4]}"
        say = rule["says"].format(name=p["name"], money=money(value), year=year if through[5:] == "12-31" else f"the year ending {month}", month=month,
                                  each=f", or {each(per)} for each resident" if per else "")
        office = receipts.STATES[p["state"]][:2] if rule["source"] == "us/taxes-who-gets-it" else None  # one table of 20 states
        return through, value, say, f"{rule['source']}/{rule['add'][0][0]}", dict(by=office[0], url=office[1]) if office else {}

    def taxed(self, p):
        asked = "How much property tax did it collect?"
        if p["kind"] in ("city", "town", "county", "district"):
            found = self.by_state(p, "property-tax")
            if not found:
                return None
            through, value, say, measure, office = found
            return dict(self.fact("property-tax", "taxes", asked, say, measure, through, money(value), f"in property tax, {lower(when(through))}"), **office)
        found = self._money(p, MONEY + "revenue", "Property tax", "Money in")
        if not found or found[0][2] < 1000:
            return None
        row, per = found
        apart = self.told_apart(p, "property-tax", MONEY + "revenue", "Property tax", row, asked, p["name"])
        if apart:
            return apart
        everything = self.at(p, MONEY + "revenue", "", row[1])
        if everything and row[2] < 0.01 * everything[2]:
            return None
        say = f"{when(row[0])}, {p['name']} collected {money(row[2])} in property tax" + (f", or {each(per)} for each resident." if per else ".")
        return self.fact("property-tax", "taxes", asked, say, MONEY + "revenue", row[0], money(row[2]), f"in property tax, {lower(when(row[0]))}")

    def debt(self, p):
        """What a state's own office says a place owes, and nothing where no office counts it: beside those counts, the Census Bureau's
        was off by two times or more for 1 city in 6. A state's own debt is the Bureau's, which it checks."""
        school, asked = p["kind"] == "school", f"What does {NOUN[p['kind']]} owe?"
        if p["kind"] != "state":
            found = self.by_state(p, "debt")
            if not found:
                return None
            through, value, say, measure, _ = found
            return self.fact("debt", "taxes", asked, say, measure, through, money(value),
                             f"owed at the end of {MONTHS[int(through[5:7]) - 1]} {through[:4]}", "schools" if school else "")
        found = self._money(p, MONEY + "debt", "", "Debt")
        if not found or found[0][2] < 1000:
            return None
        row, per = found
        y, m = int(row[0][:4]), int(row[0][5:7])
        say = f"{ruler(p)} owed {money(row[2])} at the end of {MONTHS[m - 1]} {y}" + (f", or {each(per)} for each resident." if per else ".")
        return self.fact("debt", "taxes", asked, say, MONEY + "debt", row[0], money(row[2]), f"owed at the end of {MONTHS[m - 1]} {y}")

    def staffed(self, p):
        row = self.newest(p, JOBS + "full_time")
        if not row or row[2] < 1 or self.guessed(p, JOBS, row[1], "Employees"):
            return None
        y, m = row[0][:4], int(row[0][5:7])
        people = "person" if row[2] == 1 else "people"
        say = f"{count(row[2])} {people} worked full time for {p['name']} in {MONTHS[m - 1]} {y}."
        return self.fact("staff", "services", f"How many people work for {NOUN[p['kind']]}?", say, JOBS + "full_time", row[0], count(row[2]),
                         f"full-time workers, {MONTHS[m - 1]} {y}", "jobs")

    school_staff = staffed

    def crime(self, p):
        if p["kind"] in ("state", "country"):
            return self._crime_estimated(p)
        kind = "county_police" if p["kind"] == "county" else "police"
        violent, theft = self.newest(p, CRIME + kind + "_violent"), self.newest(p, CRIME + kind + "_property")
        if not violent or not theft or violent[1] != theft[1]:
            return None
        year = violent[1]
        if self.noted(p, kind, year)["likely_error"]:
            return None
        served, who = self._served(p, kind, year)
        if kind == "police" and served is not None and served < 1000:
            return None
        crimes = f"{many(violent[2], 'violent crime', 'violent crimes')} and {many(theft[2], 'property crime', 'property crimes')}"
        rate = violent[2] / served * 1000 if served and violent[2] >= 20 else None
        say = f"{p['name']}'s police department reported {crimes} in {year}." if kind == "county_police" else f"Police in {p['name']} reported {crimes} in {year}."
        if rate:
            say += f" That is {rate:.1f} violent crimes for every 1,000 {who}."
        elif served is None:
            say += " " + who
        say += self._since([r for r in self.rows[CRIME + kind + "_violent", ""].get(p["pk"], ())
                            if r[1] <= year and r[3] != "partial" and not self.noted(p, kind, r[1])["likely_error"]])
        before = str(int(year) - 1)
        earlier = None if self.noted(p, kind, before)["likely_error"] else self.at(p, CRIME + kind + "_violent", "", before)
        counted = [(self.at(p, CRIME + kind + part, name, year), self.at(p, CRIME + kind + part, name, before) if earlier else None, *words)
                   for part, name, *words in (("_violent", "Murder", "murder", "murders"), ("_property", "Vehicle theft", "vehicle theft", "vehicle thefts"))]
        if all(now for now, *_ in counted):
            say += " Police counted " + ", and ".join(many(now[2], one, more) + (f" ({count(then[2])} in {before})" if then else "") for now, then, one, more in counted) + "."
        if violent[3] == "provisional":
            say += " The FBI's yearly tables leave this department out, so this comes from its file of monthly reports."
        return self.fact("crime", "results", "How much crime is reported?", say, CRIME + kind + "_violent", violent[0],
                         *((f"{rate:.1f}", f"violent crimes reported for every 1,000 {who}, {year}") if rate else
                           (count(violent[2] + theft[2]), f"crimes reported by {'the county' if kind == 'county_police' else 'local'} police, {year}")), "safety")

    def _served(self, p, kind, year):
        """How many people the department serves, and what to call them. Its city's residents, unless a note says it serves a
        wider area: Vinita Park has 1,934 people, and its police serve 8,852. None when nobody says how many."""
        if kind == "county_police":
            return None, "Cities with their own police aren't in it."
        notes = self.noted(p, kind, year)["context"]
        counted = next((m for note in notes for m in [re.match(r"The FBI puts ([\d,]+) people in this department's area", note)] if m), None)
        if counted:
            return int(counted[1].replace(",", "")), "people in the area they serve"
        if notes:
            return None, notes[0]
        people = self.people(p, f"{year}-12-31")
        return (people, "residents") if people else (0, "")

    @staticmethod
    def _since(rows):
        """Up or down since 2022, or the lowest or highest of those years, when it is more than chance. If not, only the counts."""
        rows = [r for r in rows if r[1] >= "2022"]
        if len(rows) < 2:
            return ""
        first, last, counts = rows[0], rows[-1], [r[2] for r in rows]
        way = sure.way_of_counts(counts)
        if way in ("up", "down"):
            return f" The number of violent crimes went {way} {percent(100 * abs(last[2] / first[2] - 1))} from {first[1]}, when there were {count(first[2])}."
        if way == "same":
            return f" There were about as many violent crimes in {first[1]}: {count(first[2])}."
        every = listed([f"{count(r[2])} in {r[1]}" for r in rows])
        if way in ("lowest", "highest"):
            return f" The number of violent crimes was the {way} in {sure.years(len(rows))}: {every}."
        if way == "mixed":
            return f" The number of violent crimes goes up and down: {every}."
        at = sure.jump_in(counts) if len(rows) > 2 and max(counts) >= sure.ENOUGH else -1
        if at > 0:
            return (f" The count of violent crimes went from {count(counts[at - 1])} in {rows[at - 1][1]} to {count(counts[at])} in {rows[at][1]}. "
                    "Police departments change how they count, and the FBI's file doesn't say if this one did.")
        chance = " A difference this size can be chance." if len(rows) > 2 and max(counts) >= sure.ENOUGH else ""
        # Two kinds of crime stand before this, so it says which one it counts.
        return f" In {first[1]} there {'was' if first[2] == 1 else 'were'} {many(first[2], 'violent crime', 'violent crimes')}.{chance}"

    def _crime_estimated(self, p):
        """The FBI's own estimates, which go back to 1979. The rates use its count of people, and years it warns about stay out."""
        rows = {m: {r[1]: r for r in self.rows[CRIME + m, ""].get(p["pk"], ())} for m in ("estimated_violent", "estimated_property", "crime_population")}
        violent, theft, people = rows.values()
        year = max(violent, default="")
        if not year or year not in theft or year not in people:
            return None
        fair = {y: violent[y][2] / people[y][2] * 1000 for y in violent if y in people and y != "2021" and not any(self.noted(p, "estimated", y)[k] for k in ("likely_error", "partial"))}
        if year not in fair:
            return None
        who = "police across the country" if p["kind"] == "country" else f"police in {p['name']}"
        say = (f"The FBI estimates that {who} heard about {many(violent[year][2], 'violent crime', 'violent crimes')} and "
               f"{many(theft[year][2], 'property crime', 'property crimes')} in {year}. That is {fair[year]:.1f} violent crimes for every 1,000 people.")
        high = max(fair, key=fair.get)
        if len(fair) >= 20 and int(year) - int(high) >= 5:
            say += f" At its highest since {min(fair)}, in {high}, it was {fair[high]:.1f}."
        say += self._since([violent[y] for y in sorted(violent) if y in fair and y <= year])
        return self.fact("crime", "results", "How much crime is reported?", say, CRIME + "estimated_violent", violent[year][0],
                         f"{fair[year]:.1f}", f"violent crimes for every 1,000 people, {year}", "safety")

    def congress(self, p):
        """Who a place has in Congress. It gives the day each seat's term ends, so it stays true after that day."""
        state = self.by_id.get(p["state"])
        if not self.seats or not state:
            return None
        senators = [name for id, name in self.seats.items() if id.startswith(f"senate-{p['state']}-")]
        today = f"As of {said_day(self.as_of)}, "
        senate = f"{state['name']}'s senators are {listed(senators)}." if senators else ""
        alone = self.seats.get(f"house-{p['state']}-00")
        whole = (f"{alone} represents all of {state['name']} in the U.S. House." if senators else
                 f"{alone} speaks for {state['name']} in the U.S. House, and can't vote when it passes a bill.")
        if p is state:
            house = [name for id, name in sorted(self.seats.items()) if id.startswith(f"house-{p['state']}-")]
            if not house:
                return None
            head = whole if alone else f"{p['name']} has {len(house)} seats in the U.S. House."
            return self._in_congress(p, f"{today}{head} {senate}".strip(), self.as_of, alone or f"{len(house)} seats", "in the U.S. House")
        held = list(self.districts.get(p["pk"], {}).items())
        if not held:
            return None
        ((_, ends), now), later = held[0], held[1:]

        def where(rows, names):
            whole = sum(v for _, v in rows)
            said = []
            for category, value in rows[:4]:
                district = nth(category)
                seat = self.seats.get(f"house-{p['state']}-{int(re.search(r'[0-9]+$', category)[0]):02d}" if district else f"house-{p['state']}-00")
                who = f" ({'empty seat' if seat == 'Vacant' else seat})" if names and seat else ""
                said.append(f"the {district}{who}" + (f" with {share(value, whole)}" + " of its land" * (not said) if len(rows) > 1 else ""))
            if len(rows) > 4:
                said.append(f"{len(rows) - 4} more")
            return listed(said)

        if alone:
            return self._in_congress(p, f"{today}{whole} {senate}".strip(), self.as_of, alone, "in the U.S. House")
        if len(now) == 1:
            say = f"{p['name']} is in one U.S. House district: {where(now, True)}. That term ends on {said_day(ends)}."
        else:
            say = f"{p['name']} is split between {len(now)} U.S. House districts: {where(now, True)}. Land isn't people. Those terms end on {said_day(ends)}."
        say += f" {today}{senate}"
        if later and p["state"] in self.redrawn:
            say += (f" {state['name']} drew new districts for the next Congress, and {p['name']} stays where it is." if later[0][1] == now else
                    f" {state['name']} drew new districts. From {said_day(ends)}, {p['name']} is in {where(later[0][1], False)}.")
        return self._in_congress(p, say, ends, nth(now[0][0]) if len(now) == 1 else f"{len(now)} U.S. House districts", f"until {said_day(ends)}")

    def _in_congress(self, p, say, through, short, label):
        made = self.fact("congress", "officials", "Who represents it in Congress?", say, HOUSE, through, short, label, "congress")
        return dict(made, by="Census Bureau, House Clerk and Senate", url="https://clerk.house.gov/Members")

    def noted(self, p, kind, year):
        """What the source says about this place's crime counts in one year, by the kind of note."""
        return self.crime_notes[p["pk"], kind, year]

    def voted(self, p):
        row = self.newest(p, VOTES + "voted")
        if not row or row[2] < 1 or row[1] < "2020":
            return None
        year = row[1]
        share = self.at(p, VOTES + "turnout", "", year)
        say = f"{count(row[2])} {'person' if row[2] == 1 else 'people'} voted in {p['name']} in November {year}."
        if share:
            say += f" That is {percent(share[2])} of the adult citizens who live there."
            state = self.by_id.get(p["state"])
            there = state and state is not p and self.at(state, VOTES + "turnout", "", year)
            if there:
                say += f" For all of {whole(state)} it was {percent(there[2])}."
        return self.fact("voted", "elections", "How many people vote?", say, VOTES + ("turnout" if share else "voted"), row[0],
                         percent(share[2]) if share else count(row[2]), f"of adult citizens voted, November {year}" if share else f"people voted, November {year}")

    def unemployment(self, p):
        row = self.newest(p, WORK + "unemployment_rate")
        if not row:
            return None
        say = f"{row[2]:.1f}% of workers in {p['name']} were unemployed, on average, in {row[1]}."
        state = self.by_id.get(p["state"])
        there = state and state is not p and self.at(state, WORK + "unemployment_rate", "", row[1])
        if there:
            say += f" For all of {whole(state)} it was {there[2]:.1f}%."
        return self.fact("unemployment", "about", "How many people are out of work?", say, WORK + "unemployment_rate", row[0],
                         f"{row[2]:.1f}%", f"of workers unemployed, {row[1]}", "jobs")

    def water(self, p):
        if p["kind"] == "tribe":
            return self._water_of_a_nation(p)
        systems = [c for m, c in self.rows if m == WATER + "health_violations" and p["pk"] in self.rows[m, c]]
        if not systems and p["pk"] in self.may_serve:
            return self._water_unsure(p)
        if len(systems) != 1:
            return None
        bad, still, missed = (self.newest(p, WATER + m, systems[0]) for m in ("health_violations", "still_open", "missed_tests"))
        n, late = bad[2], missed[2] if missed else 0
        tests = f"{count(late)} violation{'s' * (late != 1)} for missed or late tests"
        found = f"{count(n)} health violation{'s' * (n != 1)}" if n else f"no health violations but {tests}" if late else "no health violations and no missed tests"
        say = f"The EPA lists {found} at the water system {p['name']} is served by, from October 2021 to September 2026."
        if n:
            say += self._rules(p)
            it = "it" if n == 1 else "all of them"
            say += (f" The EPA has archived {'it' if n == 1 else 'some of them'} and doesn't say if {'it was' if n == 1 else 'they were'} fixed." if not still else f" The EPA marks {it} resolved." if not still[2] else
                    " It is still open." if n == 1 else f" {count(still[2])} {'is' if still[2] == 1 else 'are'} still open.")
            if late:
                say += f" The EPA also lists {tests}."
        elif late:
            say += " Where a test was missed, the record can't say if the water met the limit."
        other = self.newest(p, WATER + "other_violations", systems[0])
        if other and other[2]:
            kinds = sorted(((r[2], c) for c in self.notices for r in [self.newest(p, WATER + "other_violations", c)] if r and r[2]), reverse=True)
            say += (f" It {'also ' * bool(n or late)}lists {count(other[2])} violation{'s' * (other[2] != 1)} of {'another kind' if len(kinds) == 1 else 'other kinds'}: "
                    + "; ".join(lower(c) + f" ({count(v)})" * (len(kinds) > 1) for v, c in kinds) + ".")
        if p["pk"] in self.may_serve:
            say += f" The EPA's map also puts part of {p['name']} in the area of {self._systems(p)}. Nothing else in its files says so."
        short, label = (count(n), "health violations in five years") if n else (count(late), "violations for missed or late tests in five years, and no health violations") if late else (
            "no", "health violations or missed tests in five years" + (f", and {count(other[2])} of other kinds" if other and other[2] else ""))
        return self.fact("water", "results", "Did the drinking water meet health rules?", say, WATER + "health_violations", bad[0], short, label, "water")

    def _systems(self, p, held=None):
        """The systems that may serve a place, by name, the largest first."""
        held = sorted(held or self.may_serve[p["pk"]], key=lambda c: -self.newest(p, WATER + "may_serve", c)[2])
        called = [re.sub(r" \(\w+\)$", "", c) for c in held]
        return f"{'a water system' if len(called) == 1 else 'water systems'} called {called[0] if len(called) == 1 else ', '.join(called[:-1]) + ' and ' + called[-1]}"

    def _water_unsure(self, p):
        """Where only the EPA's map gives a place a system. What the system did is said about the system, and only where the record has it."""
        name, held = p["name"], self.may_serve[p["pk"]]
        known = [c for c in held if (WATER + "may_serve_violations", c) in self.rows and p["pk"] in self.rows[WATER + "may_serve_violations", c]]
        if not known:
            listed = p["pk"] in self.two_ways
            say = f"The EPA's {'files point' if listed else 'map puts ' + name + ' in the area of'} {'to ' if listed else ''}{self._systems(p)}{f' for {name}' if listed else ''}. " + (
                "Its map and its list of cities don't agree, so the record can't say which one is right." if listed else "Nothing else in its files says that. So no violations are listed here.")
            return self.fact("water-system", "results", "Which water system serves it?", say, WATER + "may_serve", self.newest(p, WATER + "may_serve", held[0])[0], topic="water")
        bad, late, still = (self.newest(p, WATER + "may_serve_" + m, known[0]) for m in ("violations", "missed", "open"))
        n, tests = bad[2], f"{count(late[2])} violation{'s' * (late[2] != 1)} for missed or late tests"
        say = f"On the EPA's map, most of {name} is in the area of {self._systems(p, known)}. The EPA lists " + (
            f"{count(n)} health violation{'s' * (n != 1)}" if n else f"no health violations but {tests}" if late[2] else "no health violations and no missed tests") + " at that system from October 2021 to September 2026."
        if n:
            say += (" The EPA doesn't say if all of them were fixed." if not still else f" The EPA marks {'it' if n == 1 else 'all of them'} resolved." if not still[2] else
                    " It is still open." if n == 1 else f" {count(still[2])} {'is' if still[2] == 1 else 'are'} still open.")
            say += f" The EPA also lists {tests} there." if late[2] else ""
        elif late[2]:
            say += " Where a test was missed, the record can't say if the water met the limit."
        return self.fact("water-system", "results", "Which water system serves it?", say + f" Nothing else in its files says that the system serves {name}.", WATER + "may_serve_violations", bad[0], topic="water")

    def _water_of_a_nation(self, p):
        """A tribal nation can have one system or a hundred. They count here the way they do for a county."""
        have, broke, still, unsure = (self.newest(p, WATER + m) for m in ("systems", "systems_violating", "systems_open", "systems_unsure"))
        if not have:
            return None
        n, bad = have[2], broke[2]
        say = f"{p['name']} has {count(n)} water system{'s' * (n != 1)} for homes on the EPA's record. "
        say += (("None of them" if n > 1 else "It has not") + " broke" + "n" * (n == 1) + " a health rule from October 2021 to September 2026." if not bad else
                ("It" if n == 1 else "All of them" if bad == n else f"{count(bad)} of them") + " broke a health rule from October 2021 to September 2026" + (
                    ", and none still has one open." if not still[2] and n > 1 else "." if not still[2] else ", and that is still open." if n == 1 else
                    f", and {count(still[2])} still {'has' if still[2] == 1 else 'have'} one open."))
        if unsure[2]:
            say += f" {'But it' if n == 1 else f'But {count(unsure[2])} of them' if not bad else 'One more' if unsure[2] == 1 else 'Another ' + count(unsure[2])} missed a test or reported it late, so nobody can be sure about {'it' if unsure[2] == 1 else 'those'}."
        say += " The Navajo Nation watches over most of them itself, and the EPA over the rest." if p["id"] == "tribes/navajo-nation" else f" The EPA itself watches over {'it' if n == 1 else 'them'}, and not a state."
        return self.fact("water-systems", "results", "Did its water systems meet health rules?", say, WATER + "systems_violating", have[0], topic="water")

    def _rules(self, p):
        """What was wrong, and when. The newest first."""
        kinds = self.broken[p["pk"]]
        if not kinds:
            return ""
        began, ended = said_day(min(k[1] for k in kinds)), "" if any(not k[2] for k in kinds) else said_day(max(k[2] for k in kinds))
        if len(kinds) == 1:
            return f" What was wrong: {kinds[0][0]}, " + (f"from {began} to {ended}." if ended else f"since {began}.")
        names = [k[0] for k in kinds[:3]] + [f"{len(kinds) - 3} other kind{'s' * (len(kinds) != 4)}"] * (len(kinds) > 3)
        return f" What was wrong: {'; '.join(names[:-1])}; and {names[-1]}. The first began {began}" + (f", and the last ended {ended}." if ended else ".")

    def enrolled(self, p):
        rows = self.rows[STUDENTS + "students", ""].get(p["pk"])
        if not rows or rows[-1][2] < 1:
            return None
        now, then = rows[-1], next((r for r in rows if p["kind"] == "state" or r[1] >= first_count(p["state"])), rows[-1])
        schools = self.at(p, STUDENTS + "schools", "", now[1])
        say = f"{many(now[2], 'student was', 'students were')} enrolled in {p['name']} in the fall of {now[1][:4]}" + (f", in {many(schools[2], 'school', 'schools')}." if schools and schools[2] else ".")
        if then[1] != now[1] and then[2] >= 20:
            change = 100 * (now[2] / then[2] - 1)
            say += (f" In {then[1][:4]} there were {count(then[2])}. A change this big can also come from a merger, an online school or a new way of counting." if abs(change) > CHANGES["students"] else
                    f" That is about the same as in {then[1][:4]}." if abs(change) < 1 else
                    f" That is {percent(abs(change))} {'more' if change > 0 else 'fewer'} than in {then[1][:4]}.")
        return self.fact("students", "services", "How many students are there?", say, STUDENTS + "students", now[0], count(now[2]),
                         f"students, fall {now[1][:4]}", "schools")

    def per_student(self, p):
        row = self.newest(p, SCHOOL + "current")
        # What a district spent in 2013-14 says nothing about today, and some of those have closed.
        if not row or row[3] == "estimated" and p["kind"] == "school" or row[2] <= 0 or row[1] < "2018-19":
            return None
        year = f"the {row[1][:4]}-{row[1][-2:]} school year"
        who = p["name"] if p["kind"] == "school" else f"Public schools in {p['name']}"
        say = f"{who} spent {each(row[2])} on each student in {year}, not counting buildings and debt."
        bars = None
        if p["kind"] == "school":
            def value(q):
                # A center for vocational classes counts few students of its own, because most are enrolled at home.
                r = q["function"] != VOCATIONAL and self.at(q, SCHOOL + "current", "", row[1])
                return r[2] if r and r[2] > 0 else None
            if row[1] not in self.schools:
                self.schools[row[1]] = {pk: v for pk in self.rows[SCHOOL + "current", ""] for v in [value(self.places[pk])] if v}
            found, said = self.peers(p, self.schools[row[1]], self.few_students) if value(p) else (None, None)
            say += self.beside(row[2], found and (sorted(found)[len(found) // 2], said, len(found)))
            near = self.near(p, value)
            bars = [dict(id=q["id"], name=q["name"], value=round(v), through=row[0]) for q, v in [(p, row[2]), *near]] if near else None
        return self.fact("per-student", "spending", "What is spent on each student?", say, SCHOOL + "current", row[0], each(row[2]),
                         f"for each student, {row[1]}", "schools", bars)

    def class_size(self, p):
        row = self.newest(p, STUDENTS + "students_per_teacher")
        if not row or not 2 <= row[2] <= 60:
            return None
        say = f"{p['name']} had one full-time teacher for every {row[2]:.0f} students in the fall of {row[1][:4]}. Classes can be larger or smaller."
        return self.fact("teachers", "services", "How many students for each teacher?", say, STUDENTS + "students_per_teacher", row[0],
                         f"{row[2]:.0f}", f"students for each full-time teacher, fall {row[1][:4]}", "schools")

    def scores(self, p):
        rows, us = self.rows[SCORES + "reading4", ""].get(p["pk"]), self.by_id.get("us")
        if not rows:
            return None
        there = us and self.at(us, SCORES + "reading4", "", rows[-1][1])
        say = f"Fourth graders in {p['name']} scored {rows[-1][2]:.0f} out of 500 in reading on the national test in {rows[-1][1]}."
        if there and us is not p:
            say += f" The national average was {there[2]:.0f}."
        return self.fact("reading", "results", "Are children learning to read?", say, SCORES + "reading4", rows[-1][0],
                         f"{rows[-1][2]:.0f}", f"of 500 in fourth-grade reading, {rows[-1][1]}", "schools")

    def graduated(self, p):
        row = self.newest(p, SCORES + "graduation")
        if not row:
            return None
        say = f"{percent(row[2])} of high school students in {p['name']} graduated in four years, in the class of {int(row[1][:4]) + 1}."
        return self.fact("graduation", "results", "How many students finish high school?", say, SCORES + "graduation", row[0], percent(row[2]),
                         f"graduated in four years, class of {int(row[1][:4]) + 1}", "schools")


SAYS_THE_SAME = {"people": "people", "count": "people", "students": "students", "enrolled": "students", "police": "police",
                 "per_student": "per-student", "water": "water"}


def told(made: Facts, openings, p) -> list[dict]:
    """Everything a page says about one place: the opening first, and the fact it was made from last."""
    facts = made.of(p)
    first = openings.fact(openings.places[p["pk"]]) if p["active"] else None
    if not first:
        return facts
    same = SAYS_THE_SAME.get(first["rule"])
    return [first] + sorted(facts, key=lambda f: f["id"] == same)


TABLE = "CREATE TABLE facts (place INTEGER PRIMARY KEY, json TEXT NOT NULL)"


def note_jumps(db: sqlite3.Connection, made: Facts) -> None:
    """A note on each year of spending that doesn't fit the year before."""
    spending = db.execute("SELECT pk FROM measures WHERE id=?", (MONEY + "spending",)).fetchone()
    db.execute("DELETE FROM notes WHERE kind='jumps'")
    db.executemany("INSERT INTO notes VALUES (?,?,'',?,'jumps',?)", [
        (pk, spending[0], new, f"The Census Bureau's file for this year and its file for {old.replace('FY', '')} don't fit together here: a whole line is gone, or many times as large. "
         f"We don't know which of the two is off, so we use {old.replace('FY', '')} and don't compare this one.") for (pk, new), old in made.unfit.items()])


def write(db: sqlite3.Connection, into: sqlite3.Connection | None = None) -> int:
    """Fill the facts table. One row per place that has any. `into` is another database to put the table in, when `db`
    is the kept national tables: they have the notes on jumps already, and nothing is written to them."""
    from engine.opening import Openings  # it takes its words from this module

    if into is None:
        made = Facts(db)
        note_jumps(db, made)
    else:      # The numbers are read as they were before those notes, in the same order as above.
        db.execute("CREATE TEMP VIEW notes AS SELECT * FROM main.notes WHERE kind<>'jumps'")
        made = Facts(db)
        db.execute("DROP VIEW temp.notes")
    into = into or db
    openings = Openings(db, made)
    into.execute("DROP TABLE IF EXISTS facts")
    into.execute(TABLE)
    rows = ((p["pk"], json.dumps(f, ensure_ascii=False, separators=(",", ":"))) for p in made.places.values() for f in [told(made, openings, p)] if f)
    into.executemany("INSERT INTO facts VALUES (?,?)", rows)
    return into.execute("SELECT COUNT(*) FROM facts").fetchone()[0]


# How many places have each kind of sentence at least: nine tenths of the release build of December 25, 2026. "a state's own count" is how many of a kind
# say a number that the state's office counts and not the Census Bureau. A build that lost a kind stops here. Everything else about it can be fine: the
# sentences on what a town owes were once all gone, and no other check said a word.
LEAST = {
    "opening": 83_112, "tax-up": 46_196, "spending": 45_540, "congress": 45_141, "staff": 34_869, "people": 34_862, "tax-bill": 30_090,
    "income": 29_277, "rent": 23_707, "biggest": 18_846, "water": 14_730, "police": 13_557, "property-tax": 12_934,
    ("property-tax", "a state's own count"): 12_919, "receipt": 11_609, "students": 10_775, "teachers": 10_749, "per-student": 9_999, "crime": 8_340,
    "voted": 5_542, "water-system": 5_348, "unemployment": 4_535, "debt": 3_557, ("debt", "a state's own count"): 3_511, "who-spends": 1_640,
    "water-systems": 198, "reading": 46, "graduation": 46, "governments": 45, "run-by": 4
}


def lost(db):
    """What a finished us.db has too few of, in words, or nothing."""
    have = Counter()
    for held, in db.execute("SELECT json FROM facts"):
        for fact in json.loads(held):
            have[fact["id"]] += 1
            have[fact["id"], "a state's own count"] += fact["id"] in ("debt", "property-tax") and not fact["source"].startswith("us/spending-governments")
    return [f"{' by '.join(kind) if isinstance(kind, tuple) else kind}: {have[kind]:,} places, and it should be {least:,} or more" for kind, least in LEAST.items() if have[kind] < least]


if __name__ == "__main__":
    build = sqlite3.connect(f"file:{Path(__file__).resolve().parents[1] / 'build' / 'us.db'}?mode=ro", uri=True)
    held = Facts(build)
    for name in sys.argv[1:]:
        print(f"\n{name}")
        for f in held.of(held.by_id[name]):
            print(f"  [{f['id']}] {f['say']}  ({f['by']})" + (f"\n      {' · '.join(b['name'] + ' $' + format(b['value'], ',') for b in f['bars'])}" if f.get("bars") else ""))
