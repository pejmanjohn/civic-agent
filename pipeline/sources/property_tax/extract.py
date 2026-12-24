"""Property tax billed by every Washington taxing district, tax years 2002 on.

    python3 pipeline/sources/property_tax/extract.py            download and rebuild
    python3 pipeline/sources/property_tax/extract.py --cached   reuse the last download

Source rows are one per levy. The nine-digit code gives county (2 digits), kind of
district (2), district (3), levy type (1) and a sequence digit. DOR explains the codes in
https://dor.wa.gov/sites/default/files/2022-02/LevyDetailExplan.pdf
"""

from __future__ import annotations

import collections
import datetime
import hashlib
import re
import sys
from pathlib import Path
from typing import NamedTuple

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parents[1]), str(HERE), str(HERE.parent / "school_finance")]
from agency_files import SourceChanged, Workbook, fetch_all  # noqa: E402
from contract import government_id, write_source  # noqa: E402
from legacy_xls import read_xls  # noqa: E402

SITE = "https://dor.wa.gov"
DETAIL_PAGE = f"{SITE}/about/statistics-reports/data-statistics/local-taxing-district-levy-detail"
TABLES_PAGE = f"{SITE}/about/statistics-reports/data-statistics/property-tax-statistics"
LIMIT_PAGE = f"{SITE}/forms-publications/publications-subject/tax-topics/property-tax-how-1-property-tax-levy-limit-works"
RCW = "https://app.leg.wa.gov/RCW/default.aspx?cite="

COUNTIES = [
    "Adams", "Asotin", "Benton", "Chelan", "Clallam", "Clark", "Columbia", "Cowlitz", "Douglas", "Ferry",
    "Franklin", "Garfield", "Grant", "Grays Harbor", "Island", "Jefferson", "King", "Kitsap", "Kittitas",
    "Klickitat", "Lewis", "Lincoln", "Mason", "Okanogan", "Pacific", "Pend Oreille", "Pierce", "San Juan",
    "Skagit", "Skamania", "Snohomish", "Spokane", "Stevens", "Thurston", "Wahkiakum", "Walla Walla",
    "Whatcom", "Whitman", "Yakima",
]

# Code digits 3-4. Anything not listed is a small district such as a cemetery, water or mosquito district.
OTHER_KIND = "Other districts"
KINDS = {
    "00": "State schools", "04": "Local school districts", "01": "County government", "02": "County roads",
    "03": "Cities and towns", "07": "Fire protection", "27": "Fire protection", "28": "Fire protection",
    "29": "Fire protection", "12": "Emergency medical services", "06": "Hospital districts", "05": "Libraries",
    "23": "Libraries", "09": "Ports", "10": "Ports", "19": "Ports", "08": "Parks", "13": "Parks",
    "30": "Sound Transit", "17": "Flood control",
}

# A joint school district has one code per county. County plus number, then the district's OSPI code.
JOINT_SCHOOLS = {
    "01087": "38126", "01128": "38264", "01157": "22105", "01161": "13146", "01162": "11051", "01163": "22008",
    "01308": "38308", "03200": "39200", "04070": "24122", "06093": "30029", "06102": "08404", "07037": "36402",
    "07044": "12110", "07357": "36402", "08029": "21018", "07100": "36401", "09012": "04129", "09055": "13165", "09101": "13144", "09151": "13151",
    "09203": "24111", "09302": "13301", "10212": "33212", "11043": "01109", "11055": "01147", "12027": "02250",
    "12035": "02250", "12250": "02250", "13158": "22017", "13163": "01147", "13166": "22105", "14061": "34401",
    "14079": "23311", "14197": "14097", "14300": "25200", "15401": "31401", "16323": "05323", "16402": "05402",
    "17888": "27417", "18403": "23403", "19003": "39003", "19119": "39119", "20116": "03116", "21400": "14400",
    "21402": "34401", "21404": "27404", "21412": "08401", "22067": "01160", "22202": "13167", "22303": "13301",
    "23065": "14065", "23068": "14068", "24050": "10050", "24075": "09075", "24129": "04129", "24304": "13301",
    "24309": "10309", "25172": "14172", "25301": "21301", "26183": "33183", "26414": "32414", "26416": "32416",
    "27002": "34002", "27408": "17408", "29330": "31330", "30006": "06112", "30405": "20405", "31417": "17417",
    "32009": "22009", "32080": "38265", "32401": "38322", "32410": "38320", "32415": "26056", "33179": "32325",
    "33200": "32414", "33209": "10065", "34409": "21401", "35155": "25155", "37011": "29011", "37101": "29101",
    "38185": "02250", "38312": "01109", "38316": "32360", "39024": "20203",
}
CITY_NAMES = {"LaCenter": "La Center", "LaConner": "La Conner", "Beaux Arts": "Beaux Arts Village", "Sedro Wooley": "Sedro Woolley"}

# DOR rows whose code contradicts the row's own name: (year, code, start of name) -> corrected code.
CODE_FIXES = {
    (2002, "081000380", "Port of Orcas"): "281000380",
    (2002, "210430310", "White Pass #303 Bond"): "210430330",
    (2003, "210430310", "White Pass #303 Bond"): "210430330",
    (2004, "011400200", "State School"): "020000000",
    (2004, "020000000", "County General"): "020100000",
    (2004, "020100000", "Cnty Gen Aquatic"): "020100040",
    (2005, "310301640", "Sultan Bond"): "310301740",
    (2006, "310301640", "Sultan Bond"): "310301740",
    (2010, "080300240", "Castle Rock Excess"): "080300140",
    (2011, "080300240", "Castle Rock Excess"): "080300140",
    (2023, "210440411", "Eatonville #404 Cap Proj"): "210440420",
    (2023, "210440420", "Eatonville #404 Enrichment"): "210440410",
    **{(y, "350420010", "Wahkiakum #200 Bond"): "350420030" for y in range(2002, 2007)},
}
# The 2016 and 2017 files end with six Yakima rows left over from 2015. DOR's own totals leave them out.
STALE_TAIL = {2016: (6, "390900280", 5_856_850), 2017: (6, "390900280", 5_856_850)}

# Where DOR's county table and its levy detail disagree: (year, county) -> detail minus table, in dollars.
KNOWN_GAPS = {
    (2002, "Cowlitz"): -37_953,   # the table counts Port of Orcas here, the row fixed above
    (2002, "San Juan"): 37_953,
    (2002, "Klickitat"): -168_331,
    (2006, "King"): 494_228,      # the detail has a Fire District 40 bond the table lacks
    (2014, "Clallam"): -240_553,
    (2019, "Clark"): 470,
    (2020, "Klickitat"): 537_093,
}


class Levy(NamedTuple):
    code: str
    name: str
    value: float   # assessed value
    rate: float    # dollars per $1,000
    amount: float  # dollars billed

    @property
    def county(self) -> str:
        return COUNTIES[int(self.code[:2]) - 1]

    @property
    def kind(self) -> str:
        return self.code[2:4]

    @property
    def type(self) -> str:
        return self.code[7]


# ---------------------------------------------------------------- reading


def sheets_of(body: bytes) -> dict[str, list[list]]:
    if body[:4] == b"\xd0\xcf\x11\xe0":
        return read_xls(body)
    book = Workbook(body)
    return {name: book.rows(name) for name in book.sheets}


def read_levies(body: bytes, year: int) -> list[Levy]:
    filled = {name: rows for name, rows in sheets_of(body).items() if rows}
    if len(filled) != 1:
        raise SourceChanged(f"{year}: expected one filled sheet, found {list(filled)}")
    rows = next(iter(filled.values()))
    heading = " ".join(str(c) for row in rows[:10] for c in row if isinstance(c, str)).upper()
    if str(year) not in heading or not re.search(r"TDCODE.*DISTRICT NAME.*RATE", heading):
        raise SourceChanged(f"{year}: heading changed: {heading[:200]}")
    levies = []
    for row in rows:
        if not row or row[0] is None:
            continue
        code = f"{int(row[0]):09d}" if isinstance(row[0], float) else str(row[0]).strip()
        if not re.fullmatch(r"\d{9}", code):
            continue
        name = re.sub(r"\s+", " ", str(row[1])).strip()
        value, rate, amount = (c if isinstance(c, float) else 0.0 for c in (row[2:5] + [None] * 3)[:3])
        levies.append(Levy(code, name, value, rate, amount))
    if year in STALE_TAIL:
        count, first, total = STALE_TAIL[year]
        tail = levies[-count:]
        if tail[0].code != first or round(sum(l.amount for l in tail)) != total:
            raise SourceChanged(f"{year}: the leftover rows changed; check the file again")
        levies = levies[:-count]
    for (fix_year, code, name), correct in CODE_FIXES.items():
        if fix_year == year:
            hits = [i for i, l in enumerate(levies) if l.code == code and l.name.startswith(name)]
            if len(hits) != 1:
                raise SourceChanged(f"{year}: expected one row {code} {name}, found {len(hits)}")
            levies[hits[0]] = levies[hits[0]]._replace(code=correct)
    if len({l.code[:2] for l in levies}) != 39:
        raise SourceChanged(f"{year}: not all 39 counties are present")
    return levies


class Controls:
    """Totals DOR publishes separately. Tables are found by title: numbers and file names get reused."""

    def __init__(self, bodies: dict[int, list[bytes]]):
        self.billed: dict[tuple, float] = {}       # (year, county) dollars
        self.value: dict[tuple, float] = {}        # (year, county) assessed value
        self.fund: dict[tuple, float] = {}         # (year, label) dollars
        self.rate: dict[tuple, float] = {}         # (year, county or Statewide, part) dollars per $1,000
        for edition in sorted(bodies):  # a later edition may restate a year; the year's own edition wins
            for body in bodies[edition]:
                for rows in sheets_of(body).values():
                    title = " ".join(str(c) for r in rows[:9] for c in r if isinstance(c, str))
                    if "Comparison of Property Tax Levies" in title:
                        self._two_years(rows, title, self.billed, edition)
                    elif "Total Assessed Value of All Taxable Property" in title:
                        self._two_years(rows, title, self.value, edition)
                    elif "Property Taxes by Fund" in title:
                        self._funds(rows)
                    elif "Comparison of Average Levy Rates" in title:
                        self._average_rates(rows)
                    elif "Comparison of Regular and Special Levy Rates" in title:
                        self._rate_parts(rows, title)

    @staticmethod
    def _cells(row: list) -> list:
        return [c for c in row if c is not None and not (isinstance(c, str) and c.strip() in ("", "%"))]

    def _two_years(self, rows, title, into, edition) -> None:
        years = [int(y) for y in re.search(r"(20\d\d)\s*(?:-|and)\s*(20\d\d)", title).groups()]
        for row in map(self._cells, rows):
            county = row[0].strip().title() if row and isinstance(row[0], str) else ""
            if county in COUNTIES:
                for year, amount in zip(years, row[1:3]):
                    if year == edition or (year, county) not in into:
                        into[(year, county)] = amount * 1000

    def _funds(self, rows) -> None:
        years = None
        for row in map(self._cells, rows):
            as_years = [re.fullmatch(r"\s*((?:19|20)\d\d)(?:\.0)?\s*", str(c)) for c in row]
            if years is None and sum(map(bool, as_years)) >= 2:
                years = [int(m[1]) for m in as_years if m]
            elif years and isinstance(row[0] if row else None, str) and len(row) > 2 * len(years):
                label = re.sub(r"\s*\d$", "", row[0].strip()).replace("State (Regular)", "State Part 1 (Regular)")
                for i, year in enumerate(years):
                    if isinstance(row[1 + 2 * i], float):
                        self.fund[(year, label)] = row[1 + 2 * i] * 1000

    def _average_rates(self, rows) -> None:
        years = None
        for row in map(self._cells, rows):
            if row and str(row[0]).strip() == "County":
                years = [int(float(c)) for c in row[1:]]
            elif years and row and isinstance(row[0], str) and row[0].strip().title() in [*COUNTIES, "Statewide"]:
                for year, rate in zip(years, row[1:]):
                    self.rate[(year, row[0].strip().title(), "")] = rate

    def _rate_parts(self, rows, title) -> None:
        years = [int(y) for y in re.search(r"Due in (20\d\d) and (20\d\d)", title).groups()]
        parts = {"State": "State school levy", "Local Regular": "Local regular levies", "Local Special": "Local voted levies"}
        place = [None, None]
        for row in rows:
            texts = [(i, c.strip()) for i, c in enumerate(row) if isinstance(c, str) and c.strip()]
            for i, text in texts:
                if text.title() in [*COUNTIES, "Statewide"]:
                    place[0 if i < 4 else 1] = text.title()
                elif text.title() in parts:
                    numbers = [c for c in row[i + 1 : i + 4] if isinstance(c, float)]
                    side = 0 if i < 4 else 1
                    if place[side] and len(numbers) >= 2:
                        for year, rate in zip(years, numbers):
                            self.rate[(year, place[side], parts[text.title()])] = rate


# ---------------------------------------------------------------- turning levies into figures


def billed_type(levy: Levy) -> str:
    if levy.kind == "00":
        return "State school levy"
    if levy.kind == "04":
        return {"1": "School enrichment levies", "2": "School building, technology and bus levies", "3": "School bonds"}[levy.type]
    if levy.type in "08":
        return "Regular local levies"
    if levy.type == "5":
        return "City levy increases billed separately"
    return "Other voted bonds" if levy.type in "346" else "Other special levies"


def own_category(levy: Levy) -> str:
    if levy.kind == "00":
        return "Part 2, added in 2018" if levy.code[6] == "2" else "Part 1"
    if levy.kind == "04":
        return {"1": "Enrichment levy", "2": "Building, technology and bus levy", "3": "Bonds"}[levy.type]
    if levy.kind == "02":
        return "County roads, unincorporated areas only"
    if levy.type in "346":
        return "Voted bonds"
    if levy.kind == "01":
        return "General fund levy" if levy.code[2:] == "0100000" else "Other countywide levies"
    return {"0": "Regular levy", "8": "Regular levy", "5": "Voter-approved increase, billed separately"}.get(levy.type, "Other special levy")


def owner(levy: Levy, city_ids: dict[str, str]) -> str | None:
    """The government that sets this levy, for the kinds this dataset follows one by one."""
    if levy.kind == "00":
        return "wa"
    if levy.kind in ("01", "02"):
        return government_id("county", levy.county)
    if levy.kind == "03":
        return city_ids[levy.code[:7]]
    if levy.kind == "04":
        number = levy.code[:2] + levy.code[4:7]
        return f"school:{JOINT_SCHOOLS.get(number, number)}"
    return None


def city_lookup(by_year: dict[int, list[Levy]]) -> dict[str, str]:
    ids = {}
    for year in sorted(by_year):
        for levy in by_year[year]:
            if levy.kind == "03" and levy.code[7:] == "00":
                name = re.sub(r"\s*(\(.*|\+.*|-? ?(joint|temp lid|perm lid).*)$", "", levy.name, flags=re.I).strip()
                ids[levy.code[:7]] = government_id("city", CITY_NAMES.get(name, name))
    return ids


def build(by_year: dict[int, list[Levy]], controls: Controls) -> list[dict]:
    figures = []

    def add(government, measure, category, year, value, digits=2):
        if value:
            figures.append({
                "government_id": government, "measure_id": measure, "category": category, "period_type": "tax_year",
                "period": str(year), "value": round(value, digits), "status": "final", "data_through": "",
            })

    cities = city_lookup(by_year)
    for year, levies in by_year.items():
        by_kind, by_type = collections.Counter(), collections.Counter()
        # One piece is one government's levies in one county. Rates add up inside a piece.
        amounts = collections.Counter()
        rates = collections.Counter()
        values: dict[tuple, float] = {}
        for levy in levies:
            for area in ("wa", government_id("county", levy.county)):
                by_kind[(area, KINDS.get(levy.kind, OTHER_KIND))] += levy.amount
                by_type[(area, billed_type(levy))] += levy.amount
            government = owner(levy, cities)
            if government and levy.amount:
                piece = (government, levy.county, own_category(levy))
                amounts[piece] += levy.amount
                rates[piece] += levy.rate
                values[piece] = max(values.get(piece, 0), levy.value)

        for measure, cells in (("property_tax_billed", by_kind), ("property_tax_billed_by_type", by_type)):
            totals = collections.Counter()
            for (area, category), amount in cells.items():
                add(area, measure, category, year, amount)
                totals[area] += amount
            for area, amount in totals.items():
                add(area, measure, "", year, amount)

        for government in {g for g, _, _ in amounts}:
            pieces = [p for p in amounts if p[0] == government]
            add(government, "property_tax_own_levy", "", year, sum(amounts[p] for p in pieces))
            total_rate = 0.0
            for category in {c for _, _, c in pieces}:
                mine = [p for p in pieces if p[2] == category]
                rate = sum(rates[p] * values[p] for p in mine) / sum(values[p] for p in mine)
                add(government, "property_tax_own_levy", category, year, sum(amounts[p] for p in mine))
                add(government, "property_tax_own_rate", category, year, rate, 5)
                if not category.startswith("County roads"):
                    total_rate += rate
            add(government, "property_tax_own_rate", "", year, total_rate, 5)
            if not government.startswith(("county:", "wa")):
                counties = {c for _, c, _ in pieces}
                add(government, "assessed_value", "", year,
                    sum(max(values[p] for p in pieces if p[1] == county) for county in counties))

        state_value = 0.0
        for county in COUNTIES:
            general = next(l.value for l in levies if l.county == county and l.code[2:] == "0100000")
            add(government_id("county", county), "assessed_value", "", year, general)
            state_value += general
        add("wa", "assessed_value", "", year, state_value)

        for (rate_year, place, part), rate in controls.rate.items():
            if rate_year == year:
                area = "wa" if place == "Statewide" else government_id("county", place)
                add(area, "property_tax_average_rate", part, year, rate, 5)
    return figures


# ---------------------------------------------------------------- checks

FUND_LINES = [
    # Lines of DOR's "Property Taxes by Fund" table that together cover these kinds of district.
    (("State Part 1 (Regular)", "State Part 2 (Regular)"), {"00"}),
    (("Local (Special)",), {"04"}),
    (("COUNTY",), {"01", "02"}),
    (("CITIES AND TOWNS",), {"03"}),
    (("DISTRICTS",), {f"{n:02d}" for n in range(5, 36)}),
]


# The 2022 DISTRICTS line lacks a $4,000,000 Skagit port levy that DOR's own grand total includes.
FUND_GAPS = {(2022, "DISTRICTS"): 4_000_000}


def check(by_year: dict[int, list[Levy]], controls: Controls, figures: list[dict]) -> list[str]:
    failures = []
    print("year  levies   detail total     DOR county table  difference")
    for year, levies in by_year.items():
        county_totals = collections.Counter()
        for levy in levies:
            county_totals[levy.county] += levy.amount
        table = {c: controls.billed.get((year, c)) for c in COUNTIES}
        if None in table.values():
            failures.append(f"{year}: DOR county table is missing {[c for c in table if table[c] is None]}")
            continue
        detail_total, table_total = sum(county_totals.values()), sum(table.values())
        print(f"{year}  {len(levies):>6}  {detail_total:>14,.0f}  {table_total:>16,.0f}  {detail_total - table_total:>10,.0f}")
        for county in COUNTIES:
            gap = county_totals[county] - table[county]
            if abs(gap - KNOWN_GAPS.get((year, county), 0)) > 1.5:
                failures.append(f"{year} {county}: detail {county_totals[county]:,.0f} but DOR's table says {table[county]:,.0f}")

        known = sum(abs(g) for (y, _), g in KNOWN_GAPS.items() if y == year)
        for labels, kinds in FUND_LINES:
            mine = sum(l.amount for l in levies if l.kind in kinds)
            lines = [controls.fund[(year, label)] for label in labels if (year, label) in controls.fund]
            if not lines:
                failures.append(f"{year}: no line {labels[0]} in DOR's table of taxes by fund")
            elif abs(mine - sum(lines) - FUND_GAPS.get((year, labels[0]), 0)) > 1000 + known:
                failures.append(f"{year} {labels[0]}: detail {mine:,.0f} but DOR's fund table says {sum(lines):,.0f}")

        general = sum(l.value for l in levies if l.code[2:] == "0100000")
        published = sum(controls.value.get((year, c), 0) for c in COUNTIES)
        if published and abs(general - published) > 2000 * 39:
            failures.append(f"{year}: assessed value {general:,.0f} but DOR's table says {published:,.0f}")

        rates = {l.code[:2] + l.code[4:7]: l.rate for l in levies if l.kind == "04" and l.type == "1" and l.rate}
        for piece, home in JOINT_SCHOOLS.items():
            if year >= 2010 and piece in rates and home in rates and abs(rates[piece] - rates[home]) > max(0.15, 0.12 * rates[home]):
                print(f"      note: {piece} is billed {rates[piece]} and its home district {home} {rates[home]}")

    cities = city_lookup(by_year)
    owners = {owner(l, cities) for levies in by_year.values() for l in levies}
    count = {kind: sum(str(o).startswith(kind) for o in owners) for kind in ("school:", "city:", "county:")}
    if count != {"school:": 296, "city:": 281, "county:": 39}:  # today's 295 districts plus Vader, closed in 2007
        failures.append(f"expected 296 school districts, 281 cities and 39 counties, found {count}")
    latest = max(by_year)
    billed = {(f["government_id"], f["measure_id"]): f["value"] for f in figures if f["period"] == str(latest) and f["category"] == ""}
    if round(billed[("wa", "property_tax_billed")]) != round(billed[("wa", "property_tax_billed_by_type")]):
        failures.append("the breakdowns by district and by levy type do not add to the same total")
    return failures


# ---------------------------------------------------------------- descriptions


def describe(files: list[dict], years: list[int]) -> tuple[dict, list[dict]]:
    today = datetime.date.today().isoformat()
    source = {
        "id": "property_tax",
        "title": "Local taxing district levy detail",
        "publisher": "Washington State Department of Revenue",
        "url": DETAIL_PAGE,
        "retrieved_at": today,
        "data_through": str(max(years)),
        "covers": (
            f"Every property tax levy billed in all 39 counties, tax years {min(years)} to {max(years)}. The tax year is the "
            "year the bill is due. Includes the state school levy and all local districts. A city or school district that "
            "crosses a county line is added into one."
        ),
        "leaves_out": (
            "Individual homes, parcels and addresses. Charges that are not based on property value, such as fire benefit "
            "charges, stormwater fees and special assessments. Amounts are billed, not collected. Tax increment and timber "
            "tax details are not shown. The code for a regular levy does not say whether voters approved it, so the share "
            "that needed a vote is higher than the voted categories show."
        ),
        "update_cadence": "Once a year, usually in October, for bills due that year",
        "known_issues": [
            "The 2016 and 2017 files end with six Yakima County rows left over from 2015, worth $5,856,850. They are removed, which matches the Department's own totals.",
            "Rows whose code contradicts their name were moved to the right place: Asotin County in 2004, Sultan in 2005 and 2006, Castle Rock in 2010 and 2011, Port of Orcas in 2002, and bonds coded as operating levies for Wahkiakum (2002 to 2006) and White Pass (2002 and 2003).",
            "The Department's county table differs from its levy detail in King 2006 ($494,228), Clallam 2014 ($240,553), Clark 2019 ($470) and Klickitat 2020 ($537,093). Figures here follow the levy detail.",
            "Before 2025 most of Seattle's voter-approved levy increases were coded as regular levies. From 2025 more are billed separately, so Seattle's regular levy falls and its separate levy rises without the total doing the same.",
        ],
        "explainers": [{
            "question": "Why did my property tax go up if there is a 1% limit?",
            "answer": (
                "The 1% limit applies to the total each taxing district bills, not to your own bill. Each year a district may raise its "
                "regular levy by 1% over its highest lawful levy, or by inflation if inflation is lower and the district has at least "
                "10,000 people. It can add tax from new construction, which the new buildings pay. Your own bill can rise by more "
                "than 1% for three main reasons. Voters approved a new levy, a bond or a levy increase above the limit. Your home gained "
                "value faster than others in the district, so your share grew. Or a district started a levy it had not billed before. "
                "School enrichment levies, school building levies and voter-approved bonds are outside the limit."
            ),
            "exceptions": (
                "A district of 10,000 or more people may still use the full 1% when inflation is lower if its board finds a substantial "
                "need by a supermajority vote. A district that took less than allowed in earlier years may use that unused room later. "
                "The state school levy was exempt for bills due from 2018 to 2021 (part 1 from 2019). The state rate for bills due in "
                "2027 is set in law at $2.075355 per $1,000 of state equalized value, and the limit applies again from 2028."
            ),
            "sources": [LIMIT_PAGE, f"{RCW}84.55.010", f"{RCW}84.55.005", f"{RCW}84.55.0101", f"{RCW}84.55.050", f"{RCW}84.55.092", f"{RCW}84.52.065"],
        }],
        "files": files,
    }

    def measure(mid, label, unit, definition):
        return {"id": mid, "label": label, "basis": "levy", "unit": unit, "definition": definition, "source_id": "property_tax"}

    measures = [
        measure("property_tax_billed", "Property tax billed in this area", "usd",
                "All property tax billed for the year by every taxing district in the county, or in the state. Categories are the kind of "
                "district that gets the money. State schools is the state's own school levy. County roads is billed only outside cities. "
                "Fire protection includes regional fire authorities. Parks includes metropolitan park districts. Other districts includes "
                "public utility, cemetery, water, ferry and county transit districts. Billed is not the same as collected."),
        measure("property_tax_billed_by_type", "Property tax billed in this area, by type of levy", "usd",
                "The same total as property tax billed, split by type of levy. Regular levies are ongoing and generally fall under the 1% growth limit. "
                "They include some increases that voters approved, because the Department codes those as regular. City levy increases billed "
                "separately are voter-approved increases that exempt qualifying low-income seniors, veterans and people with disabilities. School enrichment, building and bond levies and other "
                "voted bonds all need voter approval and are outside the 1% limit."),
        measure("property_tax_own_levy", "Property tax this government bills", "usd",
                "Property tax set by this one city, county, school district or the state, added across county lines. For a county it covers "
                "the county general fund, other countywide levies, county bonds and county roads. It leaves out separate districts that a "
                "county runs, such as countywide emergency medical, flood or ferry districts. For the state it is the state school levy."),
        measure("property_tax_own_rate", "Tax rate this government charges", "usd_per_1000_av",
                "Dollars per $1,000 of assessed value for this government's own levies. A home assessed at $500,000 pays 500 times the rate. "
                "A district in more than one county shows an average weighted by assessed value. For counties the total leaves out the road "
                "levy, because only people outside cities pay it. The state figure is an average of county rates, which differ because the "
                "state adjusts for how close each county's assessments are to market value."),
        measure("property_tax_average_rate", "Average property tax rate, all districts", "usd_per_1000_av",
                "The Department's published average of all levies, in dollars per $1,000 of assessed value. A typical bill in the area is near "
                "this rate, but each address pays the rates of its own districts. The Department works out each part on its own tax base and "
                "adds them, so this can differ slightly from total tax divided by total value."),
        measure("assessed_value", "Assessed value of taxable property", "usd",
                "The value county assessors put on taxable property for this year's bill, usually set the year before. For counties and the "
                "state it includes utility property and matches the Department's published total. For cities and school districts it is the "
                "value used for their largest tax base. This is a value, not a tax."),
    ]
    return source, measures


def main() -> None:
    reuse = "--cached" in sys.argv[1:]
    cache = HERE / "tmp"
    pages = fetch_all([DETAIL_PAGE, TABLES_PAGE], cache, reuse)
    detail_urls = {
        int(year): SITE + path
        for path, year in re.findall(r'href="(?:https://dor\.wa\.gov)?(/sites/default/files/[^"]*Levy_Detail_(20\d\d)\w*\.xlsx?)"', pages[DETAIL_PAGE].decode())
    }
    years = sorted(detail_urls)
    if years != list(range(2002, max(years) + 1)) or max(years) < 2025:
        raise SourceChanged(f"the landing page lists tax years {years}")
    editions = {
        int(y): SITE + p
        for p, y in re.findall(r'href="(/about/[^"]*property-tax-statistics-(20\d\d))"', pages[TABLES_PAGE].decode())
        if int(y) >= 2003
    }
    edition_pages = fetch_all(list(editions.values()), cache, reuse)
    table_urls = {
        year: sorted({
            SITE + p for p in re.findall(
                r'href="(?:https://dor\.wa\.gov)?(/sites/default/files/[^"]*/Table_(?:8|9|14|27|28|29)(?:[_.][^"]*)?\.?xlsx?)"',
                edition_pages[url].decode(), re.I)
        })
        for year, url in editions.items()
    }
    bodies = fetch_all(sorted({*detail_urls.values(), *(u for urls in table_urls.values() for u in urls)}), cache, reuse)

    by_year = {year: read_levies(bodies[detail_urls[year]], year) for year in years}
    controls = Controls({year: [bodies[u] for u in urls] for year, urls in table_urls.items()})
    figures = build(by_year, controls)
    failures = check(by_year, controls, figures)
    if failures:
        sys.exit("\n".join(failures[:60]) + f"\n{len(failures)} checks failed. Nothing was written.")

    files = [
        {"tax_year": y, "url": detail_urls[y], "levies": len(by_year[y]), "sha256": hashlib.sha256(bodies[detail_urls[y]]).hexdigest()}
        for y in years
    ]
    source, measures = describe(files, years)
    write_source(source, measures, figures)
    print(f"Wrote {len(figures):,} figures for tax years {years[0]} to {years[-1]}")


if __name__ == "__main__":
    main()
