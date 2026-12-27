"""The receipt of a place: where its property tax goes, line by line, as the site, the share picture and the MCP print it.

It is built from every folder called taxes-who-gets-it, in us/ or in a state, so a state's receipts appear when somebody adds
its table. A town with a split of its own gets a receipt in dollars, for its average or typical bill. A county divides $100 and
never says "your bill": beside 26 real city bills, a county's split was 7 points off at the middle.

    python3 -m engine.receipts il/naperville     print a receipt from build/us.db
"""
from __future__ import annotations

import csv
import json
import re
import sqlite3
import sys
from collections import Counter, defaultdict
from datetime import date
from functools import lru_cache
from pathlib import Path
from statistics import median

from engine import national, registry, source

ROOT = Path(__file__).resolve().parents[1]
RECORD, SURVEY = "taxes-who-gets-it", "us/about-people-and-homes/property_tax"
SURVEYED = "2024"           # The last year of the survey that a slip takes its bill from, and its words. The one of five years before is in the same table.
SPENDS, PEOPLE, CENSUS = "us/spending-who-spends-it", "about-population/population", "us/spending-governments"
# A county where the Census Bureau worked out more than this percent of the money itself gets no second receipt.
MOST_FILLED = 10
# A town is held against the others of its state, the small ones apart, when there are at least so many.
SMALL, ENOUGH = 2500, 20
KINDS = {"Township": "townships", "City": "cities", "Town": "towns", "Village": "villages", "Borough": "boroughs"}
# A county is held against its whole state, when so much of it has a receipt in dollars.
NEARLY_ALL = .9
# An update is held against the year before. A line that moved further than this many cents of a dollar is worth a look.
MOVED, SOME = 10, 12
HALLS = {"City": "City hall", "Village": "Village hall", "Borough": "Borough hall", "Town": "Town hall", "Township": "The township"}
# "Special districts: parks" says what a district is for, where the table does. The slip has one line for all, and names the two largest.
BOARDS, BOARDS_DO = "Special districts: ", "Separate boards for one job, such as parks or a library"
SPECIAL = {
    "Special districts": ("Special districts", BOARDS_DO),
    "Special districts and city development areas": ("Special districts", "And the tax kept by city development areas"),
    "Special districts, and county taxes for some areas": ("Special districts", "And county taxes that only some areas pay"),
    "County, with fire and water districts": ("County", "Fire and water districts are in this line"),
    "Town around the village": ("The town", "The town that the village is in"),
}
# Where one body charges the whole tax and runs the schools with it. Its share is all of the bill, or what a town leaves.
WA_BOARDS = {"Fire protection": "fire", "Emergency medical services": "ambulance", "Libraries": "libraries", "Hospital districts": "hospitals", "Parks": "parks", "Ports": "ports", "Sound Transit": "trains and buses",
             "Flood control": "flood control"}
# The Census Bureau's words for what a district does. The rest have no plain word, and are never named.
JOBS = {"Fire Protection District": "fire", "Local Fire Protection": "fire", "Fire Protection and Water Supply": "fire", "Emergency Management Service": "ambulance", "Park and Recreation District": "parks",
        "Parks and Recreation": "parks", "Library District": "libraries", "Libraries": "libraries", "Hospital District": "hospitals", "Hospitals": "hospitals", "Health": "health", "Health District": "health",
        "Water Supply Utility": "water", "Water/Sewer District": "water", "Sewerage and Water Supply": "water", "Natural Resources and Water Supply": "water", "Sewerage": "sewers", "Irrigation": "irrigation",
        "Irrigation and Reclamation District": "irrigation", "Flood Control": "flood control", "Flood Control District": "flood control", "Drainage": "drainage", "Diking/Drainage District": "drainage", "Highways": "roads",
        "Transportation Benefit District": "roads", "Toll Highways": "roads", "Public Mass Transit Utility": "buses and trains", "Transportation Authority": "buses and trains", "Air Transportation": "airports",
        "Port/Airport District": "ports", "Sea and Inland Port Facilities": "ports", "Cemeteries": "cemeteries", "Cemetery District": "cemeteries", "Solid Waste Management": "garbage",
        "Mosquito/Pest/Weed District": "mosquito control", "Housing and Community Development": "housing"}
RUNS_SCHOOLS = {"City or town, which runs the schools": "City or town", "County, which runs the schools": "County"}
# Where nobody else charges property tax, and the schools are paid with other money, as in Hawaii.
ALONE = {"City or town, which charges the whole tax": "City or town", "County, which charges the whole tax": "County"}
WHOLE = {**RUNS_SCHOOLS, **ALONE}


def whose(category):
    """Whose line a category is: "County, with fire and water districts" is the county's."""
    return WHOLE.get(category) or SPECIAL.get(category, (category,))[0]


# For the national table: who publishes each state's part, the page for people, and what a homeowner there should know. A
# state's own folder says the first two in its source.json.
STATES = {
    "mi": (None, None, "Community colleges are with the schools."),
    "co": ("Colorado Division of Property Taxation", "https://dpt.colorado.gov/annual-reports", "School tax is on more of a home’s value than other taxes, so a home pays the schools a little more than this."),
    "fl": ("Florida Department of Revenue", "https://floridarevenue.com/property/Pages/DataPortal.aspx", "Part of the value of a home you live in is taxed only for schools, so a home pays the schools more of its bill than this."),
    "il": ("Illinois Department of Revenue", "https://tax.illinois.gov/research/taxstats/propertytaxstatistics.html", ""),
    "md": ("Maryland Department of Assessments and Taxation", "https://dat.maryland.gov/pages/tax-rates.aspx", "Taxes that only parts of a county pay aren’t on it."),
    "mn": ("Minnesota Department of Revenue", "https://www.revenue.state.mn.us/property-tax-history-data", "The state’s own tax is left off, because homes don’t pay it."),
    "mt": ("Montana Department of Revenue", "https://revenue.mt.gov/publications/biennial-reports", ""),
    "nc": ("North Carolina Department of Revenue", "https://www.ncdor.gov/taxes-forms/property-tax/property-tax-rates", "Fire districts aren’t on it."),
    "nd": ("North Dakota Tax Commissioner", "https://www.tax.nd.gov/tax-types/property-tax", "The state’s credit for homeowners isn’t taken off."),
    "ne": ("Nebraska Department of Revenue", "https://revenue.nebraska.gov/PAD/research-statistical-reports", "The state’s credits aren’t taken off. They lower the schools’ part."),
    "nj": ("New Jersey Department of Community Affairs", "https://www.nj.gov/dca/dlgs/resources/Property_Tax_info.shtml", "Fire districts aren’t on it."),
    "nm": ("New Mexico Department of Finance and Administration", "https://www.nmdfa.state.nm.us/local-government/budget-finance-bureau/property-taxes/", "Flood and conservancy districts aren’t on it."),
    "nv": ("Nevada Department of Taxation", "https://tax.nv.gov/boards/state-board-of-equalization/", ""),
    "ny": ("New York State Comptroller", "https://www.osc.ny.gov/local-government/data", "It adds the January bill and the school bill. STAR isn’t taken off. In a village, the village’s tax comes on top."),
    "or": ("Oregon Legislative Revenue Office", "https://www.oregonlegislature.gov/lro", "2023 is the newest year it has printed this way."),
    "sd": ("South Dakota Department of Revenue", "https://dor.sd.gov/individuals/taxes/property-tax/", ""),
    "tn": ("Tennessee Comptroller of the Treasury", "https://www.comptroller.tn.gov/office-functions/pa.html", ""),
    "tx": ("Texas Comptroller of Public Accounts", "https://comptroller.texas.gov/taxes/property-tax/rates/", "Part of the value of a home you live in isn’t taxed for schools, so a home pays the schools less than this."),
    "ut": ("Utah State Tax Commission", "https://propertytax.utah.gov/annual-reports", ""),
    "vt": (None, None, "Many households pay a smaller school tax by income."),
    "wa": ("Washington State Department of Revenue", "https://dor.wa.gov/about/statistics-reports/data-statistics/local-taxing-district-levy-detail", ""),
    "wi": ("Wisconsin Department of Revenue", "https://www.revenue.wi.gov/Pages/Report/Home.aspx", "The state’s credits aren’t taken off."),
    "wv": ("West Virginia Tax Division", "https://tax.wv.gov/Business/PropertyTax/Pages/PropertyTax.aspx", ""),
}
# Printed as their own pages have them, inside California's table, or a city that is its own county: who publishes it, where, and what to know.
OWN_PAGE = {
    "md/baltimore": ("Maryland Department of Assessments and Taxation", "https://dat.maryland.gov/pages/tax-rates.aspx", ""),
    "tn/nashville": ("Tennessee Comptroller of the Treasury", "https://www.comptroller.tn.gov/office-functions/pa.html", "Homes outside the Urban Services District pay a little less."),
    "ca/los-angeles-county": ("Los Angeles County Auditor-Controller", "https://auditor.lacounty.gov/revenue-allocation-summary/",
                              ""),
    "ca/sacramento-county": ("Sacramento County Assessor", "https://assessor.saccounty.gov/us/en/annual-reports.html",
                             "It’s the basic 1% tax, as the county counts it. School bonds come on top."),
}
PLURAL = {"Schools", "Special districts", "Townships", "City halls", "Cities and towns", "Counties"}
# In these states a town's rates are those of a home with its owner in it. In South Dakota the schools charge a rented home nearly half more, in Vermont a rented home has another
# school rate, in Michigan it pays a tax for the schools that the owner's is free of, and in Arizona the state pays a part of an owner's school tax.
OWNED = {"az", "mi", "sd", "vt"}
# "2023 Pay 2024": the tax has the name of the year in which it is charged, and it is due in the next one.
DUE_NEXT = {"sd"}
# What the state's average bill leaves out or has taken off already, from the words of its own table.
# Illinois prints one average home for each township, and taxes it at the rates of every city there. Half its cities share theirs.
SHARED_HOME, SAME_HOME = {"il"}, 1.25
BEFORE = {"il": ", after the break for living in your own home", "nj": ", before credits and deductions. What the state pays back, such as ANCHOR, comes apart from the bill"}
# In these states the county pays for the schools out of its own tax, or a city that runs its own does.
ALSO_COUNTY = {"ca/san-francisco"}
SCHOOLS_INSIDE = {"md", "nc", "tn"}
# One body charges everything in some places there, and little in others, so a sum is true of no town: New York City with its
# schools, Virginia's cities, which are in no county, and Hawaii, where each island has one county and nothing else. In South
# Carolina the home you live in pays no tax for running the schools, and stores and rentals do, so a sum is true of no home.
NO_SUM = {"hi", "ny", "sc", "va"}
# How a home there differs from all property together, for a slip made from the Census Bureau's count. From places/<state>/taxes-rules.
HOMES = {"la": "The first $75,000 of a home you live in is free of most taxes, but not of most city taxes. So a home pays city hall more of its bill than this.",
         "pa": "The home you live in can get part of the school tax off, so it pays the schools less than this."}
# For a whole state: who pays for the schools out of its own tax, where the schools charge little or none.
SCHOOLS_IN_HALLS, SCHOOLS_IN_BOTH = {"ma", "ri", "ct"}, {"va"} | SCHOOLS_INSIDE
# Large taxes that most homes there pay are missing from the state's table: fire, transit and parks. Its own page contradicts it.
HELD = {"md/montgomery-county", "md/prince-georges-county"}
STATE_LINE = {"mi": "A state tax for schools", "mo": "Pensions for blind people", "md": "Pays off state bonds", "nm": "Pays off state bonds", "nd": "For the state medical center", "nv": "Mostly pays off state debt",
              "mt": "For schools and the state universities", "wa": "A state tax for schools", "wv": "A very small state tax"}
WASHINGTON = {"Cities and towns": "City or town", "County government": "County", "County roads": "County", "Local school districts": "Schools", "State schools": "State"}


def splits(folders, before=None):
    """{place: {"year", "parts": {category: number}, "bill", "source", "about"}} from every table. A state's own folder wins over
    the national one. `about` is who publishes it and where, when the folder is a state's own. With `before`, a year, only what is older than that counts."""
    found = {}
    for folder in sorted(folders, key=lambda f: source.source_id(f).startswith("us/")):
        item = source.source_id(folder)
        if item == "wa/taxes-property":
            year, counties, jobs = washington(folder)
            for place, parts in counties.items():
                found.setdefault(place, dict(year=year, parts=parts, jobs=jobs[place], bill=None, source=item, dollars=True))
        elif item.endswith("/" + RECORD):
            table, here = source.read(folder), {}
            about = None if item.startswith("us/") else (table.meta["publisher"], table.meta["url"])
            # A folder keeps its older years. Each place shows its newest.
            newest = {}
            for row in table.figures:
                if not before or number(row["period"]) < before:
                    newest[row["place"]] = max(row["period"], newest.get(row["place"], ""))
            for row in table.figures:
                if row["period"] != newest.get(row["place"]):
                    continue
                split, category = here.setdefault(row["place"], dict(year=row["period"], parts={}, jobs={}, bill=None, source=item, about=about)), row["category"]
                if row["measure"] == "average_bill":
                    split["bill"] = float(row["value"])
                else:
                    if category == "Special districts" or category.startswith(BOARDS):
                        job = category.removeprefix("Special districts").removeprefix(": ")
                        split["jobs"][job] = split["jobs"].get(job, 0) + float(row["value"])
                        category = "Special districts"
                    split["parts"][category] = split["parts"].get(category, 0) + float(row["value"])
                    split["rates"], split["dollars"] = row["measure"] == "rate", row["measure"] == "levied"
            for place, split in here.items():
                if split["parts"]:
                    found.setdefault(place, split)
    return {place: split for place, split in found.items() if place not in wrong_cents()}


def boards(jobs, whole=None) -> str:
    """What the special districts here do, by the two largest. `whole` is what they all charge, when `jobs` comes from another count:
    then two that make up less than half of it say nothing."""
    named = [(job, v) for job, v in sorted(jobs.items(), key=lambda j: -j[1]) if job and v > .005 * sum(jobs.values())]
    top = [job for job, _ in named[:2]]
    if not top or whole and sum(v for _, v in named[:2]) < whole / 2:
        return BOARDS_DO
    more = len(named) > 2 or jobs.get("", 0) > .005 * sum(jobs.values()) or whole
    if whole:
        text = f"mostly {' and '.join(top)}"
    else:
        text = f"{', '.join(top)} and others" if more else ", and ".join(top) if any(" and " in t for t in top) else " and ".join(top)
    return text[0].upper() + text[1:]


def washington(folder):
    """Our own record of Washington has every levy by county."""
    rows = [r for r in source.read(folder).figures if r["measure"] == "property_tax_billed" and r["category"] and r["place"].count("/") == 1]
    year, counties, jobs = max(r["period"] for r in rows), defaultdict(lambda: defaultdict(float)), defaultdict(lambda: defaultdict(float))
    for row in rows:
        if row["period"] == year:
            counties[row["place"]][WASHINGTON.get(row["category"], "Special districts")] += float(row["value"])
            if row["category"] not in WASHINGTON:
                jobs[row["place"]][WA_BOARDS.get(row["category"], "")] += float(row["value"])
    return year, counties, jobs


def number(period) -> int:
    """2025 from "2025" and from "FY2025"."""
    return int(re.search(r"\d{4}", period)[0])


def moved(old, new) -> tuple[float, str, float, float]:
    """The line that moved the most between two splits: by how many cents of a dollar, its name, and from what to what."""
    share = lambda split: {k: 100 * v / sum(split["parts"].values()) for k, v in split["parts"].items()}
    a, b = share(old), share(new)
    line = max({**a, **b}, key=lambda k: abs(b.get(k, 0) - a.get(k, 0)))
    return abs(b.get(line, 0) - a.get(line, 0)), line, a.get(line, 0), b.get(line, 0)


def cents(amounts, first):
    """Whole cents of a dollar that add up to 100. The one people will quote is rounded by itself, and the rest take up the slack."""
    whole = sum(amounts)
    exact = [100 * a / whole for a in amounts]
    out = [int(e) for e in exact]
    if first is not None:
        out[first] = int(exact[first] + 0.5)
    order = sorted((i for i in range(len(exact)) if i != first), key=lambda i: exact[i] - out[i], reverse=True)
    left = 100 - sum(out)
    for i in (order * 2)[:max(0, left)]:
        out[i] += 1
    if left < 0:
        out[max(order, key=lambda i: out[i])] += left
    return out


def dollars(amounts, total, step):
    """The parts of a total in steps of a dollar or a cent, so that they add up to it exactly."""
    units, whole = round(total / step), sum(amounts)
    exact = [units * a / whole for a in amounts]
    out = [int(e) for e in exact]
    for i in sorted(range(len(out)), key=lambda i: exact[i] - out[i], reverse=True)[:units - sum(out)]:
        out[i] += 1
    return [round(o * step, 2) for o in out]


def answered():
    """The years of the survey that the bill beside these words is from."""
    return f"in answers from {int(SURVEYED) - 4} to {SURVEYED}"


def spoken(name):
    """A line's name inside a sentence. A county keeps its capital."""
    lower = name[0].lower() + name[1:]
    return "the community college" if name == "Community college" else "the state school tax" if name == "State school tax" else lower if name in ("Schools", "City halls", "Special districts", "State school tax", "The state", "The township", "Townships", "Cities and towns") else name


@lru_cache(maxsize=1)
def most_live():
    """{place: the county where most of its people live}, for places in more than one."""
    most = {}
    with (ROOT / "registry" / "county-shares.tsv").open(encoding="utf-8", newline="") as f:
        for r in csv.DictReader(f, delimiter="\t"):
            most[r["place"]] = max(most.get(r["place"], (0, "")), (float(r["share"]), r["county"]))
    return {place: county for place, (_, county) in most.items()}


@lru_cache(maxsize=1)
def wrong_cents() -> dict[str, list]:
    """The cities whose row in Illinois's table has the school rate of another district, so that the cents of a receipt would be wrong: registry/main_schools.py works them out again.
    They have the receipt of their county until the figures have the right rate."""
    return json.loads((ROOT / "registry" / "receipts-off.json").read_text(encoding="utf-8"))


def main_schools() -> dict[str, list[str]]:
    with (ROOT / "registry" / "main-schools.tsv").open(encoding="utf-8", newline="") as f:
        return {r["place"]: r["schools"].split("|") + [mark for mark in [{"Y": "others"}.get(r["others"], r["others"])] if mark] for r in csv.DictReader(f, delimiter="\t")}


class Receipts:
    def __init__(self, db, folders):
        db = db.cursor()
        db.row_factory = sqlite3.Row
        self.places = {p["id"]: dict(p) for p in db.execute("SELECT pk,id,name,kind,state,county,function,active,population FROM places WHERE kind IN ('state','county','city','town','school')")}
        self.splits = splits(folders)
        # The typical bill, and where it is so high that the bureau only says "$10,000 or more". Only of today's survey: Fairfield, Connecticut,
        # is over the limit now, and the number from five years before stood on its receipt.
        self.bills, self.at_least = ({r[0]: r[1] for r in db.execute(
            "SELECT p.id,f.value FROM figures f JOIN places p ON p.pk=f.place JOIN measures m ON m.pk=f.measure WHERE m.id=? AND f.category=? AND f.period=?", (*asked, SURVEYED))} for asked in ((SURVEY, ""), (SURVEY + "_limit", "At least")))
        # What the special districts of a county and of a state took in from property tax in 2022, by what they do.
        self.near = defaultdict(lambda: defaultdict(float))
        for county, state, function, value in db.execute("SELECT p.county,p.state,p.function,f.value FROM figures f JOIN measures m ON m.pk=f.measure JOIN places p ON p.pk=f.place WHERE m.id=? AND f.category='Property tax' "
                                                         "AND f.period='FY2022' AND p.kind='district'", (CENSUS + "/revenue",)):
            for place in (county.split("|")[0], state):
                self.near[place][JOBS.get(function, "")] += value
        self.schools = main_schools()

    @classmethod
    def of_registry(cls, held):
        """The same without a database, for a check before anything is built. It knows no typical bill until ask() is called."""
        self = cls.__new__(cls)
        states = {id.split("/")[0] for id in held}
        self.places = {p.id: dict(id=p.id, name=p.name, kind=p.kind, county="|".join(p.counties), function=p.function, state=p.state, active=p.active, population=p.population)
                       for st in states for p in registry.places(st).values()}
        self.splits, self.bills, self.at_least, self.schools, self.near = held, {}, {}, main_schools(), {}
        return self

    def ask(self, id) -> bool:
        """Learn one place's typical bill from the survey itself, as the build does. False when its file isn't on this computer."""
        survey, measure = SURVEY.rsplit("/", 1)
        folder = source.PLACES / survey
        rows = list(national.rows_for(folder, id, source.read(folder, figures=False).meta))
        for r in rows:
            for held, asked in ((self.bills, (measure, "")), (self.at_least, (measure + "_limit", "At least"))):
                if (r["measure"], r["category"], r["period"]) == (*asked, SURVEYED):
                    held[id] = float(r["value"])
        return bool(rows)

    def hall(self, place):
        name = HALLS.get(place["function"], "Town hall" if place["kind"] == "town" else "City hall")
        if place["kind"] == "town" and re.search(r"\bTownship$", place["name"]):
            name = "The township"
        who = place["name"]
        if name != "The township" and not re.search(r"^(City|Town|Village|Borough) of |\b(City|Township|Borough|Village)$", who):
            who = f"{name.split()[0]} of {who}"
        return name, who

    def school_name(self, place):
        ids = self.schools.get(place["id"], [])
        named = [self.places[s]["name"] for s in ids if s in self.places]
        short = [re.sub(r"\b(Community (Unit|Consolidated)|Consolidated|Independent|Unified|Public|Local|City) (?=School|District)", "", n) for n in named]
        # For some cities Illinois has only the rate of a district that has a corner of it, or none of it. Neither that one nor the city's own fits beside the amounts.
        if not named or len(" and ".join(short)) > 62 or {"corner", "stranger"} & set(ids):
            return "The school districts here"
        # Excelsior Township in Michigan is half in one district and half in another. A home there pays one of them.
        return f"{short[0]} or {short[1]}, by address" if "or" in ids else " and ".join(short) + (". Some homes are in another district" if {"others", "most"} & set(ids) else "")

    def line(self, place, category):
        """What a line is called, and who gets it."""
        if category in WHOLE:
            return self.line(place, WHOLE[category])[0], "It runs the schools too" if category in RUNS_SCHOOLS else "Nobody else charges property tax here"
        state, town = place["state"], place["kind"] != "county"
        county = self.places.get(most_live().get(place["id"]) or place["county"].split("|")[0]) if town else place
        if category == "City or town":
            if place["id"] in ALSO_COUNTY:
                return "City hall", "It is also the county"
            # Minnesota's table has one column for both.
            return self.hall(place) if town else ("Cities and towns", "All of them in the county") if state == "mn" else ("City halls", "All the cities and towns in the county")
        if category == "Schools":
            who = self.school_name(place) if town else "All the school districts in the county"
            return "Schools", ("A state tax. Each town has its own rate" if state == "vt" else who)
        if category == "County":
            return (county["name"] if county else "The county"), ("It pays for the schools too" if state in SCHOOLS_INSIDE else "The county itself")
        if category in SPECIAL:
            name, who = SPECIAL[category]
            if state == "ny" and town:
                who = "Fire, sewers and others. The town runs some of them"
            elif category == "Special districts":
                split = self.splits[place["id"]]
                who = boards(split["jobs"]) if any(split.get("jobs") or ()) else boards(self.near.get(place["id"], {}), split["parts"][category]) if split.get("dollars") and not town else who
            return (county["name"] if name == "County" and county else name), who
        if category == "State":
            return ("State school tax", "Charged by the state") if STATE_LINE.get(state) == "A state tax for schools" else ("The state", STATE_LINE.get(state, ""))
        if category == "Townships":
            return ("The township", "Roads and help for people in need") if town else ("Townships", "All of them in the county")
        return category, ""

    def of(self, place):
        split = self.splits.get(place["id"])
        if not split or set(place["county"].split("|")) & HELD:
            return None
        state, town = place["state"], place["kind"] != "county"
        by, url, note = STATES.get(state) or (None, None, "")
        by, url = split.get("about") or (by, url)
        by, url, note = OWN_PAGE.get(place["id"]) or (by, url, note)
        # A town's own zero is a line when the table prints it. Without a row for the town itself nobody has said zero, and below
        # zero the others' parts would be too large.
        if any(v < 0 for v in split["parts"].values()) or town and not any(WHOLE.get(k, k) == "City or town" for k in split["parts"]):
            return None
        parts = sorted(((k, v) for k, v in split["parts"].items() if v > 0 or town and WHOLE.get(k, k) == "City or town"), key=lambda p: -p[1])
        if len(parts) < 2 and (not parts or parts[0][0] not in WHOLE):
            return None
        survey, bill = self.bills.get(place["id"]), split["bill"]
        # A township's average home often says little about the city: Park Forest's would pay three times what its homeowners say. So it stands on
        # a city's slip only where today's survey has a number, and about the same one.
        if bill and state in SHARED_HOME and not (survey and 1 / SAME_HOME <= bill / survey <= SAME_HOME):
            bill = None
        total = bill or survey if town else None
        amounts = [v for _, v in parts]
        # The line in blue belongs to whoever's slip it is, and the sentence at the foot is about the same one.
        hall = next((i for i, (k, _) in enumerate(parts) if whose(k) == ("City or town" if town else "County")), None)
        shares, paid = cents(amounts, hall), dollars(amounts, round(total) if total else 100, 1 if total else 0.01)
        lines = []
        for i, ((category, _), cent, amount) in enumerate(zip(parts, shares, paid)):
            name, who = self.line(place, category)
            who = who if amounts[i] else "It charges no property tax"
            lines.append(dict(name=name, who=who, amount=amount, cents=cent, **({"hall": True} if i == hall else {})))
        got = hall if hall is not None else 0
        who, much = lines[got]["name"], shares[got]
        near_none = hall is not None and amounts[hall] / sum(amounts) < 0.005
        # A printed bill was paid. An estimate is what somebody pays, about.
        guess = bool(total) and not bill
        verb = ("get" if who in PLURAL else "gets") if guess else "got"
        schools = f", and {'run' if verb == 'get' else 'runs' if guess else 'ran'} the schools with it" if parts[got][0] in RUNS_SCHOOLS and much > 50 else ""
        foot = f"{who} {verb} every cent{schools}." if len(parts) == 1 else f"{who} {verb} nearly every cent{schools}." if much == 100 else f"{who} {verb} nothing." if not amounts[got] else f"{who} {verb} {'about ' * (guess and not near_none)}{'less than a cent' if near_none else '1 cent' if much == 1 else f'{much} cents'} of every dollar{schools}."
        # "FY2025" is a clerk's word. The bills are for 2024-25.
        year = split["year"] if split["year"].isdigit() else f"{number(split['year']) - 1}-{number(split['year']) % 100:02}"
        if not town:
            small, how = "All property tax in the county, not one home’s bill.", f"This is all property tax charged in the county in {year}, cut down to $100. Homes, stores and farms all pay it. Inside a city, city hall can get more."
        elif bill:
            small, how = "The average home here. Yours can differ.", f"The total is the state’s own average bill for a home here in {year}{BEFORE.get(state, '')}. It is split by what each one charged."
            if state in SHARED_HOME:
                small, how = "An average home in this area. Yours can differ.", f"The state took the average home of the township around here, not only of {place['name']}, and taxed it at the rates charged here in {year}{BEFORE.get(state, '')}."
            elif survey:          # The question box says the middle bill, and the slip the average one: $8,226 and $12,633 in Long Branch.
                how += f" Half the homeowners here told the Census Bureau, {answered()}, that they pay ${survey:,.0f} or less.{' A few expensive homes can pull an average up.' if bill > survey else ''}"
        elif total:
            small = "An estimate for a typical home. Yours can differ."
            how = f"The total is what the middle homeowner here told the Census Bureau they pay, {answered()}. We divided it {'by the rates charged here' if split.get('rates') else 'the way all property tax here is divided'} in {year}. So the two are from different years."
        else:
            small, how = "Out of every $100 of property tax here. Yours can differ.", f"This is how the property tax charged here in {year} divides."
        if hall is not None and not amounts[hall]:
            how += f" The table itself has a zero for {who[0].lower() + who[1:]}."
        owned, due = town and state in OWNED, str(int(year) + 1) if state in DUE_NEXT else ""
        if owned:
            small = "An estimate if the owner lives there. Yours can differ." if total else "Out of every $100 if the owner lives there. Yours can differ."
            how += " It is for a home the owner lives in."
        if due:
            how += f" The tax for {year} is due in {due}."
        return dict(of="town" if town else "county", total=paid and round(total) if total else 100,
                    each=("a year, for an average home in this area" if state in SHARED_HOME else "a year, for the average home") if bill and town else "a year, for the typical home" if total else "of property tax",
                    **({"estimate": True} if guess else {}), lines=lines, foot=foot, small=small, how=" ".join([how, note]).strip(), by=by, year=year, **({"due": due} if due else {}), source=split["source"], url=url)

    def fact(self, place):
        """The receipt as one more fact of the place, with the words that the MCP and the question box say."""
        slip = self.of(place)
        if not slip:
            return None
        lines, where = slip["lines"], ("the " if re.match("(Town|Village|City) of ", place["name"]) else "") + place["name"]
        hall = next((l for l in lines if l.get("hall")), lines[0])
        guess, year, due = slip.get("estimate"), slip["year"], slip.get("due")
        by_rates = f", by the rates of {year}{f' for the tax due in {due}' if due else ''}" if self.splits[place["id"]].get("rates") else f", going by what was charged in {year}"
        rest = [f"{spoken(l['name'])} {('get' if l['name'] in PLURAL else 'gets') if guess else 'got'} {l['cents']}" for l in lines if l is not hall and l["cents"]]
        others = (", ".join(rest[:-1]) + " and " + rest[-1] if len(rest) > 1 else rest[0] if rest else "").strip()
        others = f" {others[0].upper()}{others[1:]}." if others else ""
        got, _, schools = slip["foot"][:-1].partition(", and ")
        tax = "a homeowner’s property tax" if slip["of"] == "town" and place["state"] in OWNED else "property tax"
        by_when = (by_rates if guess else f" for {year}, due in {due}" if due else f" in {year}") + (", and it runs the schools too" if schools else "")
        the = "" if tax != "property tax" else "the "
        say = f"{got} of {the}{tax} in {where}{by_when}." if len(lines) == 1 else f"{got} of {'' if hall['amount'] else the}{tax} {('charged there' if hall['name'] == place['name'] else f'charged in {where}') if slip['of'] == 'county' else f'in {where}'}{by_when}.{others}"
        cent = f"{hall['cents']} cent{'' if hall['cents'] == 1 else 's'}"
        return dict(id="receipt", record="taxes", question=f"Where does property tax go in {where}?", say=say, lead=len(say) - len(others), short=cent,
                    label=f"of {'every property tax' if tax == 'property tax' else tax} dollar went to {hall['name'][0].lower() + hall['name'][1:] if hall.get('hall') and slip['of'] == 'town' else hall['name']}, {year}{f', due in {due}' if due else ''}",
                    source=slip.pop("source"), by=slip["by"], url=slip["url"], through=f"{number(slip['year'])}-12-31", topic="housing", receipt=slip)


def whole_states(db, made):
    """{state: fact}: how all property tax of a state divides, for the towns whose own slip is still blank. From the states' own
    tables when nearly every county is in one. Otherwise from the Census Bureau's count of what every local body took in in 2022.
    Where the state itself takes a real part, the count and a local bill can call the same money by other names, as in Arkansas,
    so there is none."""
    ours, counties = defaultdict(list), Counter(p["state"] for p in made.places.values() if p["kind"] == "county" and p["active"])
    for id, split in made.splits.items():
        if split.get("dollars") and id in made.places and made.places[id]["kind"] == "county":
            ours[id.split("/")[0]].append(split)
    counted = defaultdict(Counter)
    for state, kind, value in db.execute("SELECT p.state,p.kind,sum(f.value) FROM figures f JOIN measures m ON m.pk=f.measure JOIN places p ON p.pk=f.place "
                                         "WHERE m.id=? AND f.category='Property tax' AND f.period='FY2022' GROUP BY 1,2", (CENSUS + "/revenue",)):
        counted[state][kind] += value
    link = db.execute("SELECT url FROM sources WHERE id=?", (SPENDS,)).fetchone()          # The bureau's page for 2022.
    facts = {}
    for place in made.places.values():
        state, name = place["state"], place["name"]
        if place["kind"] != "state" or state in NO_SUM:
            continue
        kinds, splits_ = counted[state], ours[state]
        if len(splits_) >= max(2, NEARLY_ALL * counties[state]):
            parts, year, jobs = Counter(), Counter(s["year"] for s in splits_).most_common(1)[0][0], Counter()
            for split in splits_:
                jobs.update(split.get("jobs") or {})
                for category, value in split["parts"].items():
                    parts[SPECIAL.get(category, (category,))[0]] += value
            by, url, note = STATES.get(state) or (None, None, "")
            by, url = splits_[0].get("about") or (by, url)
            source_id, small = splits_[0]["source"], f"All property tax charged in the state in {year}, cut down to $100."
        elif link and kinds["school"] + kinds["city"] + kinds["county"] and kinds["state"] < .03 * sum(kinds.values()):
            parts = Counter({"Schools": kinds["school"], "City or town": kinds["city"] + kinds["town"], "County": kinds["county"], "Special districts": kinds["district"]})
            year, by, url, source_id, jobs = "2022", "U.S. Census Bureau", link[0], CENSUS, made.near.get(state, {})
            note = HOMES.get(state, "")
            small = "What all local bodies in the state took in from property tax in 2022, cut down to $100."
        else:
            continue
        halls = "City and town halls" if kinds["town"] else "City halls"
        pays = {"City or town": state in SCHOOLS_IN_HALLS | SCHOOLS_IN_BOTH, "County": state in SCHOOLS_IN_BOTH}
        names = {"City or town": (halls, "All the cities and towns"), "County": ("Counties", "All of them"), "Schools": ("Schools", "All the school districts"), "Community college": ("Community colleges", ""),
                 "Townships": ("Townships", ""), "State": ("State school tax", "Charged by the state") if STATE_LINE.get(state) == "A state tax for schools" else ("The state", STATE_LINE.get(state, "")),
                 "Special districts": ("Special districts", boards(jobs))}
        rows = sorted(((k, v) for k, v in parts.items() if v >= .005 * sum(parts.values())), key=lambda r: -r[1])
        amounts, hall = [v for _, v in rows], next((i for i, (k, _) in enumerate(rows) if k == "City or town"), None)
        if hall is None or not by:
            continue
        shares, paid = cents(amounts, hall), dollars(amounts, 100, .01)
        lines = [dict(name=names[k][0], who=names[k][1] + ". They pay for the schools too" * pays.get(k, False), amount=a, cents=c, **({"hall": True} if i == hall else {}))
                 for i, ((k, _), c, a) in enumerate(zip(rows, shares, paid))]
        foot, due = f"{halls} got {shares[hall]} cents of every dollar.", str(int(year) + 1) if state in DUE_NEXT and source_id != CENSUS else ""
        rest = [f"{'the ' * (l['name'] == 'State school tax')}{l['name'][0].lower() + l['name'][1:]} got {l['cents']}" for l in lines if not l.get("hall")]
        say = f"{foot[:-1]} of property tax in {name} {f'for {year}, due in {due}' if due else f'in {year}'}." + (f" {rest[0][0].upper()}{rest[0][1:]}{''.join(', ' + r for r in rest[1:-1])}{' and ' + rest[-1] if len(rest) > 1 else ''}." if rest else "")
        slip = dict(of="state", total=100, each="of property tax", lines=lines, foot=foot, small="All property tax in the state. One town can be very different.", how=" ".join(filter(None, [small, "Homes, stores and farms all pay it.", due and f"The tax for {year} is due in {due}.", note])), by=by, year=year, **({"due": due} if due else {}), url=url)
        facts[place["id"]] = dict(id="receipt", record="taxes", question=f"Where does property tax go in {name}?", say=say, short=f"{shares[hall]} cents", label=f"of every property tax dollar went to {halls[0].lower() + halls[1:]}, {year}{f', due in {due}' if due else ''}",
                                  source=source_id, by=by, url=url, through=f"{year}-12-31", topic="housing", receipt=slip)
    return facts


def write(db: sqlite3.Connection, folders) -> int:
    """Put each receipt after the facts of its place."""
    made, spends, n = Receipts(db, folders), spending(db, folders), 0
    taxes = {p["id"]: f for p in made.places.values() if p["active"] and p["id"] in made.splits for f in [made.fact(p)] if f}
    beside(made, taxes)
    taxes.update(whole_states(db, made))
    for place in made.places.values():
        mine = [taxes.get(place["id"]), spends.get(place["id"])]
        if any(mine):
            row = db.execute("SELECT json FROM facts WHERE place=?", (place["pk"],)).fetchone()
            facts = [f for f in json.loads(row[0]) if f["id"] not in ("receipt", "who-spends")] if row else []
            db.execute("INSERT OR REPLACE INTO facts VALUES (?,?)", (place["pk"], json.dumps(facts + [f for f in mine if f], ensure_ascii=False, separators=(",", ":"))))
            n += 1
    return n


def beside(made, facts):
    """The part of a dollar that is in blue, held against something fair. A town: the middle one of the towns like it in its state. A
    county: all counties of its state together, because the middle county is a rural one with few cities."""
    towns, counties, all_of = defaultdict(list), defaultdict(list), Counter(p["state"] for p in made.places.values() if p["kind"] == "county" and p["active"])
    for id, fact in facts.items():
        place = made.places[id]
        if fact["receipt"]["of"] == "county":
            counties[place["state"]].append(id)
        else:
            towns[place["state"], place["kind"], (place["population"] or 0) < SMALL].append((id, next(l["cents"] for l in fact["receipt"]["lines"] if l.get("hall"))))
    for (state, _, small), rows in towns.items():
        if len(rows) >= ENOUGH:
            # Townships aren't counted as towns: they do much less, and a reader in Indiana saw it at once.
            kinds = Counter(next((k for k in KINDS if made.places[id]["function"].endswith(k)), "Town") for id, _ in rows)
            named = [KINDS[k] for k in KINDS if kinds[k] >= len(rows) / 20]
            who = f"{made.places[state]['name']} {', '.join(named[:-1])}{' and ' * (len(named) > 1)}{named[-1]} with {'fewer than ' if small else ''}{SMALL:,} people{'' if small else ' or more'}"
            for id, _ in rows:
                facts[id]["receipt"]["beside"] = dict(n=len(rows), who=who, middle=round(median(c for _, c in rows)))
    for state, ids in counties.items():
        parts = [made.splits[id]["parts"] for id in ids if made.splits[id].get("dollars")]
        if len(parts) >= max(2, NEARLY_ALL * all_of[state]):
            whole = round(100 * sum(v for p in parts for k, v in p.items() if whose(k) == "County") / sum(sum(p.values()) for p in parts))
            for id in ids:
                facts[id]["receipt"]["beside"] = dict(who=f"{made.places[state]['name']}’s counties together", whole=whole)


def spending(db, folders):
    """{county: fact}: what everybody there spent for each resident in 2022, for the second receipt."""
    folder = next((f for f in folders if source.source_id(f) == SPENDS), None)
    if not folder:
        return {}
    item, counties = source.read(folder), defaultdict(dict)
    for row in item.figures:
        counties[row["place"]][row["measure"], row["category"]] = float(row["value"])
    rows = db.execute("SELECT p.id,p.name,f.value FROM figures f JOIN places p ON p.pk=f.place JOIN measures m ON m.pk=f.measure "
                      "WHERE p.kind='county' AND p.active=1 AND m.id=? AND f.category='' AND f.period='2022' "
                      # Residents counted inside borders that came later aren't the people who got that money.
                      "AND NOT EXISTS (SELECT 1 FROM notes n WHERE n.place=f.place AND n.measure=f.measure AND n.kind='restated' AND n.period LIKE '2022%')", ("us/" + PEOPLE,))
    made = {}
    for id, name, people in rows:
        mine = counties.get(id, {})
        spent = {k[1]: v for k, v in mine.items() if k[0] == "spent" and v > 0}
        if not people or len(spent) < 2 or mine.get(("filled_in", ""), 100) > MOST_FILLED:
            continue
        halls, schools = spent.pop("Cities", 0) + spent.pop("Towns and townships", 0), spent.pop("School and college districts", 0)
        lines = [("Schools", "School and college districts", schools), ("City halls", "All the cities and towns in the county", halls),
                 (name, "The county itself. It pays for the schools too" if not schools and id[:2] in SCHOOLS_INSIDE | {"va", "ak"} else "The county itself", spent.pop("Counties", 0)), ("Special districts", BOARDS_DO, spent.pop("Special districts", 0))]
        lines = sorted((l for l in lines if l[2]), key=lambda l: -l[2])
        amounts = [l[2] for l in lines]
        # The county's own line, or the cities' where it has none to speak of.
        hall = next((i for of in (name, "City halls") for i, l in enumerate(lines) if l[0] == of and l[2] >= sum(amounts) / 200), None)
        total = round(sum(amounts) / people)
        shares, each = cents(amounts, hall), dollars(amounts, total, 1)
        got = hall if hall is not None else 0
        foot = f"{lines[got][0]} spent {'1 cent' if shares[got] == 1 else f'{shares[got]} cents'} of every dollar."
        slip = dict(of="county", total=total, each="for each resident. Not a bill: it counts all money", foot=foot, by="U.S. Census Bureau", year="2022", url=item.meta["url"], spends=True,
                    lines=[dict(name=n, who=w, amount=a, cents=c, **({"hall": True} if i == hall else {})) for i, ((n, w, _), a, c) in enumerate(zip(lines, each, shares))],
                    small="All money, not only taxes. Nobody’s bill.", how="It counts what people pay for water, buses or a public hospital too, and state and federal aid. The state’s own offices aren’t on it.")
        rest = [f"{spoken(l[0])} spent {c}" for i, (l, c) in enumerate(zip(lines, shares)) if i != got]
        say = f"{foot[:-1]} that local bodies {'there' if lines[got][0] == name else f'in {name}'} spent in 2022. {rest[0][0].upper()}{rest[0][1:]}{''.join(', ' + r for r in rest[1:-1])}{' and ' + rest[-1] if len(rest) > 1 else ''}. Together it was ${total:,} for each resident."
        made[id] = dict(id="who-spends", record="spending", question=f"Who spends the money in {name}?", say=say, short=f"{shares[got]} cents", label=f"of every local dollar was spent by {spoken(lines[got][0])}, 2022",
                        source=SPENDS, by="Census Bureau", url=item.meta["url"], through="2022-06-30", topic="general", receipt=slip)
    return made


def preview(folder) -> str:
    """What `./civic check` says about a folder like this one: the slip of its largest place, and whose slips it changes."""
    mine, every = splits([folder]), splits(source.folders())
    made, id = Receipts.of_registry(mine), source.source_id(folder)
    facts = {p: f for p in mine if p in made.places for f in [made.fact(made.places[p])] if f}
    if not facts:
        return "\nNo place in this folder gets a slip yet. A slip needs who charges what, in the categories of docs/format.md."
    first = max(facts, key=lambda p: (made.places[p]["kind"] != "county", made.places[p]["population"] or 0))
    known = made.places[first]["kind"] == "county" or made.ask(first)
    facts[first] = made.fact(made.places[first])
    won = sum(every[p]["source"] == id for p in facts)
    old = sorted(p for p, s in every.items() if s["source"].startswith("us/") and p.split("/")[0] in {q.split("/")[0] for q in facts} and p not in mine)
    lines = ["\nTHE SLIP OF ITS LARGEST PLACE" + shown(facts[first]).replace("\n\n", "\n"), "", f"{won:,} places will show this folder's numbers, {facts[first]['receipt']['year']} the newest here."]
    if not known:
        lines.insert(1, "The page may show another total. It also asks the Census Bureau what a typical home here pays, and that file isn't on this computer.")
    if won < len(facts):
        lines.append(f"{len(facts) - won:,} will not, because another folder has them.")
    year = number(mine[first]["year"])
    old_by = date.today().year - year
    if old_by >= 2:
        lines.append(f"That is {old_by} years ago. Readers stop at an old year first, so look once more for a newer edition.")
    past = {p: s for p, s in splits(source.folders(), before=year).items() if p in facts and number(mine[p]["year"]) == year}
    far = sorted(((*moved(past[p], mine[p]), p) for p in past), reverse=True)
    if far:
        far = [m for m in far if m[0] > MOVED]
        lines += ["", f"Beside the year before, {len(far):,} of {len(past):,} slips have a line that moved more than {MOVED} cents of a dollar." + " Each is real, or the table was read wrong or changed its meaning. Look at them:" * bool(far),
                  *(f"  {p}: {line}, {a:.0f} cents in {past[p]['year']} and {b:.0f} in {mine[p]['year']}" for _, line, a, b, p in far[:SOME]), *[f"  … and {len(far) - SOME:,} more"] * (len(far) > SOME)]
    if old and not id.startswith("us/"):
        lines.append(f"{len(old):,} other places in the state still show the national folder's older numbers, such as {', '.join(old[:3])}.")
    return "\n".join(lines)


def shown(fact):
    slip = fact["receipt"]
    money = (lambda v: f"${v:,.0f}") if slip["total"] != 100 else (lambda v: f"${v:,.2f}")
    rows = [f"  {l['name']:<28}{money(l['amount']):>9}{l['cents']:>5}¢  {l['who']}" for l in slip["lines"]]
    return "\n".join([f"\n{fact['question']}", *rows, f"  {'Total':<28}{money(slip['total']):>9}   {slip['each']}", f"  {slip['foot']}", f"  {slip['small']}", f"  {slip['by']}", f"  > {fact['say']}"])


if __name__ == "__main__":
    build = sqlite3.connect(f"file:{ROOT / 'build' / 'us.db'}?mode=ro", uri=True)
    held = Receipts(build, [f for f in source.folders() if source.source_id(f).endswith("/" + RECORD) or source.source_id(f) == "wa/taxes-property"])
    for name in sys.argv[1:]:
        fact, also = held.fact(held.places[name]), spending(build, [source.PLACES / "us" / "spending-who-spends-it"]).get(name)
        print(shown(fact) if fact else f"\n{name}: no receipt", shown(also) if also else "")
