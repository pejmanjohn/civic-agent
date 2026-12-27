"""Why a property tax bill goes up: the one fact `tax-up` of each place.

A bill is what the home is worth to the tax office, times the tax rate, less what is taken off. We never see one home. We do
see the rate where a state prints it every year, so the answer can say whether it was the rate. If it wasn't, a higher bill
comes from the other two. That is arithmetic. Who is to blame, or why a rate changed, is never said here.

What a body charges in all is not the rate: a town with more homes charges more while no bill goes up.

Any folder named `<state>/taxes` with two years in a row is read, with no code here. See "Two years of rates" in docs/format.md.
"""
from __future__ import annotations

import json
import math
import re
import sqlite3
from collections import defaultdict
from typing import NamedTuple

from engine import receipts, source

ID = "tax-up"
HOMES, MONEY = "us/about-people-and-homes/", "us/spending-governments/revenue"
FOLDER = re.compile(r"[a-z]{2}/taxes(-schools|-property)?")
RATE, WHOLE, LEVY, VALUE, ALL = "rate", "whole_rate", "levy", "value", "whole_levy"
# What tables from before the names were settled call the same things. None leaves a column out. New York's rate is worked
# out on market value, and an owner looks for it on the bill in vain.
NAMES = {"nj/taxes": {"rate": WHOLE, "levy": ALL}, "il/taxes": {"billed": LEVY}, "ny/taxes": {"rate": None}, "ny/taxes-schools": {"rate": None, "library": None},
         "wa/taxes-property": {"property_tax_own_rate": RATE, "property_tax_own_levy": LEVY, "assessed_value": VALUE}}
PART = ((re.compile("County"), "County"), (re.compile("School"), "Schools"), (re.compile("Town|City|Village"), "City or town"))
# Washington prints what everybody in a county charges together, and the state's own part of it.
AVERAGE = ("wa/taxes-property", "property_tax_average_rate")
# When the bill for a tax year comes, where it isn't that year. Illinois Department of Revenue, PTAX-1004: "Tax bills are
# generally sent by May 1 of the year after the assessment year."
LATER = {"il"}
# Under one percent nobody sees it on a bill. A charge that jumps by more than this is more often a new way of keeping books.
SAME, STRANGE = 0.01, 0.10
# Values that move by more than this together were mostly set anew, and then the rate alone misleads: Paterson's fell by 56% in the
# year its values more than doubled.
ANEW = 0.15
# What a body charges, divided by its rate, is the value it taxes. Held against the values that the states print, it is right to one
# point for 3,575 of 3,590 bodies in Indiana and Illinois. These are the others.
ODD = {"in/bluffton", "in/brownsburg", "in/danville", "in/greenfield", "in/greenwood", "in/hamlet", "in/montgomery-county", "in/pittsboro", "in/union-township-gibson-county", "in/williamsport", "in/yorktown", "il/andalusia", "il/cook-county", "il/elizabethtown", "il/lake-barrington"}
# The rows have to hold this many cents of the dollar before they speak for the whole bill, and this many before they come first.
# It is 95 because the rest can move, too: in King County, Washington, small levies that nobody lists beside the county's turned a
# fall of 6% into a rise of 3%.
MOST, HALF = 95, 50
SCHOOLS_INSIDE = receipts.SCHOOLS_INSIDE | {"va"}
# Where the law fixes the rate, that is the answer. From the state's own record, <state>/taxes-rules: yearly-rise-rate and yearly-rise. What ends the limit or
# isn't in it belongs to the sentence: without that, it was wrong for everybody who built, or whose value was lowered for a while.
FIXED = {"ca": ("In California the basic property tax rate is 1%, and it stays there.", "A home’s taxed value goes up 2% a year at most, until it has a new owner. New building adds to it, and a value that was lowered in a weak market can come back faster.")}


class Row(NamedTuple):
    part: str           # As in a receipt: "Schools", "City or town", "County", "State"
    name: str
    was: float
    now: float
    year: str = ""          # When it isn't everybody's: a school year
    some: bool = False      # Some homes here pay another district


class Rates(NamedTuple):
    of: str             # RATE or LEVY
    was: str
    now: str
    rows: list[Row]
    whole: float | None     # The change of the whole rate, when we know it
    source: str
    printed: tuple[float, float] | None = None      # The whole rate itself in both years, where the state prints one for everybody
    share: float | None = None      # How many cents of the dollar the rows get, when somebody says so

    @property
    def change(self) -> float:
        """Of the whole rate, or of the rows together when that is all we know."""
        return self.whole if self.whole is not None else sum(r.now for r in self.rows) / sum(r.was for r in self.rows) - 1


def percent(change: float) -> str:
    """"14%". Under ten percent a half counts: "4.5%"."""
    n = abs(change) * 100
    return f"{n:.0f}%" if n >= 9.95 or abs(n - round(n)) < .05 else f"{n:.1f}%"


def joined(names) -> str:
    return names[0] if len(names) == 1 else f"{', '.join(names[:-1])} and {names[-1]}"


def usd(v: float) -> str:
    return f"${v:,.0f}"


def tables(folders):
    """{measure: {place: {year: {category: value}}}} from every state that prints its rates by year, the folder each came from, and
    what that folder calls the year."""
    held, came, called = defaultdict(lambda: defaultdict(lambda: defaultdict(dict))), {}, {}
    for folder in folders:
        name = source.source_id(folder)
        if not FOLDER.fullmatch(name):
            continue
        table = source.read(folder)
        for row in table.figures:
            measure = NAMES.get(name, {}).get(row["measure"], row["measure"])
            if (name, row["measure"]) == AVERAGE:
                measure = "average"
            if measure in (RATE, WHOLE, LEVY, VALUE, ALL, "average"):
                year = receipts.number(row["period"])
                # Rates are kept in dollars for each $100.
                per = .1 if measure in (RATE, WHOLE, "average") and table.measures[row["measure"]].get("unit") == "usd_per_1000_av" else 1
                held[measure][row["place"]][year][row["category"]] = float(row["value"]) * per
                called[measure, row["place"], year] = row["period"].removeprefix("FY")
                came[measure, row["place"]] = (name, table.meta.get("publisher", ""), table.meta.get("url", ""))
    return held, came, called


def pair(years):
    """The two newest years, when they follow each other."""
    newest = max(years, default=0)
    return (newest - 1, newest) if newest - 1 in years else None


class Rise:
    def __init__(self, db, folders, made: receipts.Receipts):
        self.made, self.places = made, made.places
        self.held, self.came, self.called = tables(folders)
        self.older = {}
        db = db.cursor()
        self.cpi = {p: v for p, v in db.execute("SELECT f.period,f.value FROM figures f JOIN measures m ON m.pk=f.measure WHERE m.id='us/about-inflation/cpi_us' AND f.category=''")}
        asked = "SELECT p.id,f.period,f.value FROM figures f JOIN places p ON p.pk=f.place JOIN measures m ON m.pk=f.measure WHERE m.id=? AND f.category=? AND f.period IN ('2019','2024')"
        self.bills, self.margins, self.most = ({(p, y): v for p, y, v in db.execute(asked, (HOMES + m, c))}
                                               for m, c in (("property_tax", ""), ("margin_usd", "Typical yearly property tax bill"), ("property_tax_limit", "At least")))
        self.moved = {p for p, in db.execute("SELECT p.id FROM notes n JOIN places p ON p.pk=n.place JOIN measures m ON m.pk=n.measure WHERE m.id=? AND n.kind='series_break'", (HOMES + "property_tax",))}
        self.schools = defaultdict(dict)
        for place, year, value, status in db.execute("SELECT p.id,f.period,f.value,f.status FROM figures f JOIN places p ON p.pk=f.place JOIN measures m ON m.pk=f.measure "
                                                     "WHERE m.id=? AND f.category='Property tax' AND p.kind='school' "
                                                     "AND NOT EXISTS (SELECT 1 FROM notes n WHERE n.place=f.place AND n.measure=f.measure AND n.category=f.category AND n.period=f.period AND n.kind='contradicts')", (MONEY,)):
            if status == "final":
                self.schools[place][receipts.number(year)] = value

    # What changed since last year

    def body(self, part, name, ids, measure, years):
        """One row: what these bodies charge together. All of them have to be known, for both years."""
        both = [self.held[measure].get(i, {}) for i in ids]
        if not both or any("" not in b.get(y, {}) for b in both for y in years):
            return None
        was, now = (sum(b[y][""] for b in both) for y in years)
        return Row(part, name, was, now, self.called[measure, ids[0], years[1]]) if was > 0 else None

    def bodies(self, place):
        """Who is on a bill here: (part of the receipt, name, ids)."""
        if place["kind"] in ("school", "county"):
            return [("Schools" if place["kind"] == "school" else "County", place["name"], [place["id"]])]
        found = [("City or town", place["name"], [place["id"]])]
        # Not where a home has one of two, where more than a tenth of the people have another one, or where the state has the rates of a part only: nobody can say then what homes here
        # pay their schools.
        ids = [] if {"or", "corner", "most"} & set(self.made.schools.get(place["id"], [])) else [i for i in self.made.schools.get(place["id"], []) if i in self.places]
        if ids:
            found.append(("Schools", self.places[ids[0]]["name"] if len(ids) == 1 and ids[0] in self.places else "The school districts", ids))
        county = self.places.get(receipts.most_live().get(place["id"]) or place["county"].split("|")[0])
        if county and county["id"] != place["id"] and place["id"] not in receipts.ALSO_COUNTY:
            found.append(("County", county["name"], [county["id"]]))
        return found

    def own(self, place):
        """Each body's own rate, from the state's table. Where nobody prints a rate as it is on a bill, what each one charges."""
        bodies = self.bodies(place)
        for measure in (RATE, LEVY):
            theirs = {b: max((p for i in b[2] for p in [pair(self.held[measure].get(i, {}))] if p), default=None) for b in map(lambda b: (*b[:2], tuple(b[2])), bodies)}
            years = max(filter(None, theirs.values()), default=None)
            if not years:
                continue
            # Rates are added up, so they have to be of one year. A charge stands by itself, and a school year ends in the next one.
            rows = [r for b, own in theirs.items() for r in [self.body(*b, measure, own if measure == LEVY and own and own[1] == years[1] - 1 else years)] if r]
            if "others" in self.made.schools.get(place["id"], []):
                rows = [r._replace(some=r.part == "Schools") for r in rows]
            average = {}
            if measure == LEVY:
                rows = [r for r in rows if abs(r.now / r.was - 1) <= STRANGE]
            elif place["kind"] in ("city", "town"):
                average = self.held["average"].get(next((ids[0] for part, _, ids in bodies if part == "County"), ""), {})
                state = [average.get(y, {}).get("State school levy") for y in years]
                if all(state):
                    rows.append(Row("State", "The state", *state))
            if rows:
                share = self.share(place, rows, average.get(years[1], {}).get(""))
                # Only a receipt can say that nothing large is missing. A county's average is another town's bill.
                known = place["id"] in self.made.splits and share and share >= MOST and not any(r.some for r in rows)
                whole = sum(r.now for r in rows) / sum(r.was for r in rows) - 1 if measure == RATE and known else None
                return Rates(measure, str(years[0]), str(years[1]), rows, whole, next(self.came[measure, i][0] for _, _, ids in bodies for i in ids if (measure, i) in self.came), share=share)
        return None

    def share(self, place, rows, average=None):
        """How many cents of the dollar the rows get: by the receipt, or by what is charged in the county on average."""
        split = self.made.splits.get(place["id"])
        if place["kind"] in ("county", "school"):
            return None
        if split:
            return 100 * sum(v for k, v in split["parts"].items() if receipts.WHOLE.get(k, k) in {r.part for r in rows}) / sum(split["parts"].values())
        return 100 * sum(r.now for r in rows) / average if average else None

    def printed(self, place):
        """One rate for everybody on the bill together, as some states print it, with the parts where they are printed too."""
        years = pair(self.held[WHOLE].get(place["id"], {}))
        if not years:
            return None
        before, after = (self.held[WHOLE][place["id"]][y] for y in years)
        if not before.get("") or not after.get(""):
            return None
        parts = defaultdict(lambda: [0.0, 0.0])
        for i, side in enumerate((before, after)):
            for category, v in side.items():
                part = next((p for words, p in PART if category and words.match(category)), None)
                if part:
                    parts[part][i] += v
        names = {part: name for part, name, _ in self.bodies(place)}
        rows = [Row(k, names.get(k, "The schools" if k == "Schools" else k), *v) for k, v in parts.items() if v[0] > 0]
        return Rates(RATE, str(years[0]), str(years[1]), rows, after[""] / before[""] - 1, self.came[WHOLE, place["id"]][0], (before[""], after[""]))

    def split(self, place):
        """Two years of the receipt's own table."""
        now = self.made.splits.get(place["id"])
        if not now or not now.get("rates"):
            return None
        year = receipts.number(now["year"])
        was = self.before(year).get(place["id"])
        if not was or not was.get("rates") or receipts.number(was["year"]) != year - 1 or was["source"] != now["source"]:
            return None
        names = {part: name for part, name, _ in self.bodies(place)}
        a, b = was["parts"], now["parts"]
        rows = [Row(k, names.get(k, "The schools" if k == "Schools" else k), a[k], b[k]) for k in b if a.get(k, 0) > 0]
        return Rates(RATE, str(year - 1), str(year), rows, sum(b.values()) / sum(a.values()) - 1, now["source"])

    def before(self, year):
        if year not in self.older:
            self.older[year] = receipts.splits(self.folders, before=year) if self.folders else {}
        return self.older[year]

    folders = ()

    def rates(self, place):
        """The newest that somebody printed. Of the same year, the one that knows the whole bill. A whole state has none: what it
        charges itself is a small part of any bill."""
        if place["kind"] not in ("city", "town", "county", "school"):
            return None
        found = [r for r in (self.split(place), self.printed(place), self.own(place)) if r]
        best = max(found, key=lambda r: (r.of == RATE, r.now, r.whole is not None), default=None)
        if not best or best.whole is not None or place["kind"] in ("county", "school"):
            return best
        # A row that gets six cents of the dollar explains nobody's bill, and neither does a township by itself.
        parts = {x.part for x in best.rows}
        return best if (best.share >= HALF if best.share else "Schools" in parts or "City or town" in parts and place["function"] != "Township") else None

    def value(self, place, r: Rates):
        """How much more everything taxed here is worth together, new homes and all: printed, or else what is charged over the rate."""
        years, id = (int(r.was), int(r.now)), place["id"]
        at = lambda measure: [self.held[measure].get(id, {}).get(y, {}).get("", 0) for y in years]
        printed = at(VALUE)
        for charged, rate in ((LEVY, RATE), (ALL, WHOLE)):
            if not all(printed) and all(at(charged)) and all(at(rate)) and id not in ODD:
                printed = [a / b for a, b in zip(at(charged), at(rate))]
        return printed[1] / printed[0] - 1 if all(printed) else None

    def complete(self, place, r: Rates) -> bool:
        """The town, its county and its schools are all in the rows, or the town and the county where one of them pays for the schools."""
        here, known = {part for part, *_ in self.bodies(place)}, {x.part for x in r.rows}
        return r.of == RATE and here <= known and ("Schools" in known or place["state"] in SCHOOLS_INSIDE)

    # The typical bill, five years apart

    def compared(self, id):
        """Then and now in the survey, by its own margins of error. Nothing when it can't tell, and never a number at its limit."""
        if id in self.moved:
            return None
        was, now, top = self.bills.get((id, "2019")), self.bills.get((id, "2024")), [(id, y) in self.most for y in ("2019", "2024")]
        if any(top):          # The survey cuts the upper end off, so a step to it or from it may not be one. Only what is so today is said.
            return dict(way="limit", now=now, **({"both": True} if all(top) else {})) if top[1] or now else None
        if not was or not now:
            return None
        a, b = (self.margins.get((id, y), 0) for y in ("2019", "2024"))
        times = self.cpi["2024"] / self.cpi["2019"]
        change, sure = now - was, abs(now - was) > math.hypot(a, b)
        real, beyond = now - times * was, abs(now - times * was) > math.hypot(times * a, b)
        if not sure or abs(change) < .03 * was:
            if math.hypot(a, b) > .10 * was:
                return None
            way = "same"
        else:
            way = "fell" if change < 0 else "about" if not beyond else "more" if real > 0 else "less"
        return dict(way=way, was=round(was), now=round(now), alone=round(times * was))

    def bill(self, place):
        """The place's own, or else its county's, or else its state's."""
        county = receipts.most_live().get(place["id"]) or place["county"].split("|")[0]
        for id in dict.fromkeys((place["id"], county, place["state"])):
            found = self.places.get(id) and self.compared(id)
            if found:
                return dict(found, **({} if id == place["id"] else {"of": self.places[id]["name"], "why": "land" if place["id"] in self.moved else "small"}))
        return None

    def school(self, place):
        """What the one school district here took in, from the national count. It is only for a place without any rate."""
        # It has the district's name, so it stays true where some homes are in another one.
        ids = [place["id"]] if place["kind"] == "school" else [i for i in self.made.schools.get(place["id"], []) if i not in ("others", "most")]
        years = self.schools.get(ids[0], {}) if len(ids) == 1 else {}
        if not all(years.get(y, 0) > 0 for y in (2017, 2022, 2024)):
            return None
        a, b, c = (years[y] for y in (2017, 2022, 2024))
        if not min(a, c) * .85 <= b <= max(a, c) * 1.15:       # One odd year in the middle, and the count isn't sure of itself.
            return None
        change, inflation = c / a - 1, self.cpi["2024"] / self.cpi["2017"] - 1
        beside = "about as much as" if abs(change - inflation) < .03 else "more than" if change > inflation else "less than"
        return dict(name=self.places[ids[0]]["name"], change=round(change, 4), was="2017", now="2024", beside=beside)

    # The words

    def fact(self, place):
        name, r, bill = ("the " if re.match("(Town|Village|City) of ", place["name"]) else "") + place["name"], self.rates(place), self.bill(place)
        if place["id"] == "us":
            name = "the United States"
        if not r and not bill:
            return None
        value = self.value(place, r) if r else None
        anew = r and r.whole is not None and value is not None and abs(value) > ANEW and value * r.whole < 0
        said = ([told_anew(r, value, name, place) if anew else told_rates(r, name, place)] if r else []) + ([told_bill(bill, name, own="of" not in bill)] if bill else [])
        # Without a receipt nobody says how much of a bill the rows are. Then the bill itself comes first, unless everybody with a large
        # part of it is there.
        first = r and (not bill or r.whole is not None or bool(r.share) or place["kind"] not in ("city", "town") or self.complete(place, r))
        if r and not first:
            said.reverse()
        if place["id"] == "us":
            ways = [b["way"] for p in self.places.values() if p["kind"] == "state" and p["id"] not in ("dc", "pr") for b in [self.compared(p["id"])] if b]
            said[0] = (said[0][0], f"{said[0][1]} It did in {ways.count('more')} of {len(ways)} states. In {ways.count('less')} it went up less than inflation.")
        fixed = FIXED.get(place["state"])
        if fixed:
            said.insert(0, fixed)
        # So many letters of `say` are the answer, so many with what belongs to it, and the rest stands further down.
        rise = {"lead": len(said[0][0]), "note": len(" ".join(x for x in said[0] if x))}
        said = [part for pair in said for part in pair if part]
        if r:
            split = self.made.splits.get(place["id"])
            whole = sum(split["parts"].values()) if split and place["kind"] in ("city", "town") else 0
            of_dollar = {k: 100 * sum(v for c, v in split["parts"].items() if receipts.WHOLE.get(c, c) == k) / whole for k in {r.part for r in r.rows}} if whole else {}
            year = split and str(receipts.number(split["year"]))
            if r.printed:       # The rates themselves say who gets how much of this year's dollar, and the receipt may be a year old.
                of_dollar, year = dict(zip([x.part for x in r.rows], receipts.cents([x.now for x in r.rows], None))), r.now
            rise["rates"] = dict(of=r.of, was=billed(r.was, place), now=billed(r.now, place), **({"whole": round(r.whole, 6)} if r.whole is not None else {}), **({"printed": [round(x, 5) for x in r.printed]} if r.printed else {}), **({"value": round(value, 4)} if value is not None else {}), **({"later": True} if place["state"] in LATER else {}), **({"dollar": billed(year, place)} if of_dollar and year != r.now else {}),
                                 rows=[dict(name=x.name, change=round(x.now / x.was - 1, 4), **({"year": x.year} if x.year and x.year != r.now else {}), **({"cents": round(of_dollar[x.part])} if of_dollar.get(x.part) else {}), **({"some": True} if x.some else {}), **({"rate": [round(x.was, 5), round(x.now, 5)]} if r.printed else {}))
                                       for x in sorted(r.rows, key=lambda x: -(of_dollar.get(x.part) or x.now))])
            theirs = next((v for v in self.came.values() if v[0] == r.source), None) or (r.source, *self.published(r.source))
            rise["rates"]["by"] = theirs[1]
        # Whoever counted what the answer leads with. The page names the others under "How we know".
        if first:
            origin = theirs
        elif fixed:
            origin = (f"{place['state']}/taxes-rules", *self.published(f"{place['state']}/taxes-rules"))
        else:
            origin = (HOMES[:-1], "U.S. Census Bureau", "https://www.census.gov/programs-surveys/acs/data/summary-file.html")
        school = None if r else self.school(place)
        if school:
            rise["school"] = school
        if bill:
            rise["bill"] = bill
        big = percent(r.whole) if r and r.whole is not None and abs(r.whole) >= SAME else None
        # Somebody asked why. Where it didn't go up, the question says so before the answer does.
        still = not first and bill and bill["way"] in ("fell", "same")
        return dict(id=ID, record="taxes", question=f"{'Is' if still else 'Why is'} property tax going up in {name}?", say=" ".join(said), short=big or (usd(bill["now"]) if bill and bill["now"] and "of" not in bill else ""),
                    label=(f"{'higher' if r.whole > 0 else 'lower'} property tax rate in {billed(r.now, place)} than in {billed(r.was, place)}" if big else "a year, the typical property tax bill"),
                    source=origin[0], by=origin[1], url=origin[2], through=f"{r.now if first else 2024}-12-31", topic="housing", rise=rise)

    def published(self, name):
        meta = source.read(source.PLACES / name, figures=False).meta
        return meta.get("publisher", ""), meta.get("url", "")


def billed(year: str, place) -> str:
    """The year on the bill somebody holds."""
    return str(int(year) + 1) if place["state"] in LATER else year


def told_rates(r: Rates, name: str, place) -> tuple[str, str]:
    """What happened to the rate, and what belongs to it. A town's total never stands here for a bill."""
    was, now = (f"the {billed(y, place)} bills" if place["state"] in LATER else y for y in (r.was, r.now))
    if r.of == LEVY:
        how = lambda x: "about the same" if abs(x.now / x.was - 1) < SAME else f"{percent(x.now / x.was - 1)} {'more' if x.now > x.was else 'less'}"
        when = lambda x: "in " + now if place["state"] in LATER else "for " + (x.year or now)
        said = joined([f"{x.name} charged {how(x)} {when(x)} {'as' if 'same' in how(x) else 'than'} the year before" for x in r.rows])
        if len(r.rows) > 1 and {(how(x), when(x)) for x in r.rows} == {("about the same", when(r.rows[0]))}:
            said = f"{joined([x.name for x in r.rows])} each charged about the same {when(r.rows[0])} as the year before"
        return f"{said}.", "That is from everybody together, and new homes pay a part of it."
    change, town = r.change, any(x.part == "City or town" for x in r.rows)
    names = ["its schools" if town and x.part == "Schools" else "the " + x.name[4:] if x.name.startswith("The ") else x.name for x in r.rows]
    alone = r.whole is not None or len(names) == 1
    how = f"{'is' if alone else 'are'} about the same in {now} as in {was}" if abs(change) < SAME else f"went {'up' if change > 0 else 'down'} {percent(change)} from {was.removesuffix(' bills')} to {now}"
    if change >= SAME:
        who = f"The property tax rate in {name}" if r.whole is not None else f"The property tax rate of {names[0]}" if alone else f"Together, the tax rates of {joined(names)}"
        return f"{who} {how}.", f"On the same taxed value, a bill is about {percent(change)} higher." if r.whole is not None else "Others on the bill have rates of their own." if alone else ""
    # Somebody's bill went up, and it wasn't this. So the answer says that first, and then what is left. Even a whole rate leaves
    # something out: fees, and fire districts in New Jersey.
    if r.whole is not None:
        return f"It’s not the tax rate. In {name} that {how}.", "That leaves the home’s value, its discounts, and any extra charges on the bill."
    whose = names[0] if alone else f"{', '.join(names[:-1])} or {names[-1]}"
    return f"It’s not the tax rate{'' if alone else 's'} of {whose}. {'That' if alone else 'Together they'} {how}.", "That leaves the home’s value, its discounts, and other districts on the bill."


def told_anew(r: Rates, value: float, name: str, place) -> tuple[str, str]:
    """Rate and value moved a lot, against each other. One of them alone would be the wrong half of it."""
    way = lambda v: f"{'up' if v > 0 else 'down'} {percent(v)}"
    was, now = (f"the {billed(y, place)} bills" if place["state"] in LATER else y for y in (r.was, r.now))
    return f"In {name} the taxed value of everything together went {way(value)}, and the tax rate went {way(r.whole)}, from {was} to {now}.", ""


def told_bill(b, name, own=True) -> tuple[str, str]:
    """Then and now, held against inflation, and what somebody has to know about the number."""
    who = f"The typical bill in {name if own else b['of']}"
    five, way, note = "in the five years to 2024", b["way"], ""
    if way == "limit":
        said = f"{who} was {usd(b['now']) if b['now'] else '$10,000 or more'} in 2024{', and five years before' if b.get('both') else ''}."
        note = "The survey has no exact bill from five years before." if b["now"] else "The survey prints no exact bill above that." if b.get("both") else "The survey prints no exact bill above that, so it doesn’t say how much it changed."
    elif way == "same":
        said = f"{who} stayed about the same {five}, at {usd(b['now'])}."
    else:
        said = f"{who} went {'down ' if way == 'fell' else ''}from {usd(b['was'])} to {usd(b['now'])} {five}."
        note = {"more": "That’s more than inflation.", "less": "That’s less than inflation.", "about": "That’s about as much as inflation."}.get(way, "")
    if not own:
        note = f"{note} {name[0].upper()}{name[1:]} by itself {'has other borders than five years before' if b['why'] == 'land' else 'is too small for the survey to show a change'}.".strip()
    return said, note


def write(db: sqlite3.Connection, folders) -> int:
    """After the receipts, because a row says how many cents of the dollar it gets."""
    made = receipts.Receipts(db, folders)
    made.places.update({p[1]: dict(zip(("pk", "id", "name", "kind", "state", "county", "function", "active", "population"), p))
                        for p in db.execute("SELECT pk,id,name,kind,state,county,function,active,population FROM places WHERE id='us'")})
    rise = Rise(db, folders, made)
    rise.folders = folders
    n = 0
    for place in made.places.values():
        fact = place["active"] and rise.fact(place)
        if fact:
            row = db.execute("SELECT json FROM facts WHERE place=?", (place["pk"],)).fetchone()
            held = [f for f in json.loads(row[0]) if f["id"] != ID] if row else []
            db.execute("INSERT OR REPLACE INTO facts VALUES (?,?)", (place["pk"], json.dumps(held + [fact], ensure_ascii=False, separators=(",", ":"))))
            n += 1
    return n
