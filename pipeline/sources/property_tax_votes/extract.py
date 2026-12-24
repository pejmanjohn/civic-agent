"""Who approved each property tax, and what the growth limit let the rest add.

    python3 pipeline/sources/property_tax_votes/extract.py            download and rebuild
    python3 pipeline/sources/property_tax_votes/extract.py --cached   reuse the last download

Reads the same Department of Revenue levy files as property_tax, but the columns that source leaves out: new
construction, last year's rate, the highest earlier levy and the yearly limit. A levy counts as approved by voters only
when the law requires a vote for it or when its own row says it is an increase voters approved. Counties enter many such
increases inside a regular levy, so every voter total here is a minimum.
"""
import collections
import datetime
import importlib.util
import re
import sys
import time
import urllib.request
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parents[1]), str(HERE.parent / "school_finance"), str(HERE.parent / "property_tax")]
from agency_files import SourceChanged, Workbook  # noqa: E402
from contract import government_id, read_source, write_source  # noqa: E402

spec = importlib.util.spec_from_file_location("levies", HERE.parent / "property_tax" / "extract.py")
levies = importlib.util.module_from_spec(spec)
spec.loader.exec_module(levies)

SID = HERE.name
YEARS = range(2015, 2026)
SITE = "https://dor.wa.gov"
FILES = SITE + "/sites/default/files/"
CODES = FILES + "2022-02/LevyDetailExplan.pdf"
VALUES = {2015: FILES + "2022-03/Table_22_5.xlsx", 2025: FILES + "2025-10/Table_22_2025.xlsx"}
RELIEF = {2015: FILES + "2022-03/Table_18_5.xlsx", 2025: FILES + "2025-10/Table_18_2025.xlsx"}
# Printed totals: value of all real property, households with senior or disability relief, and what they saved.
PRINTED = {2015: (830_215_285_152, 106_456, 160_875_085), 2025: (1_993_933_665_105, 131_236, 438_902_351)}

SCHOOL, BONDS, AMBULANCE, TRANSIT, LIFTS, STATE, OTHER = (
    "Local school levies and bonds", "Bonds of other local governments", "Ambulance levies", "Sound Transit",
    "Other increases voters approved, billed on their own line", "State school tax", "Other local levies")
LIFT = re.compile(r"lid ?lift|led lift|temp lid|no senior|sr\.? exempt", re.I)
# King County voters approved this levy on April 25, 2023. Its row does not say so. The county assessor's list of
# voter-approved measures does: a temporary lid lift for 2024 to 2032.
CRISIS = "170100007"
FIRE = ("07", "28", "12")
COLUMNS = {4: "LEVY", 5: "HIGHEST PRIOR", 6: "NEW", 7: "LEVY RATE", 15: "PERCENT"}
HOUSES = "Houses"
USES = {"Single Family Residence": HOUSES, "Multiple Family Residence": "Apartments",
        "Commercial Establishments": "Stores, offices and other commercial property", "Manufacturing Establishments": "Factories"}


def approved_by(code: str, name: str) -> str:
    kind, levy_type = code[2:4], code[7]
    if kind == "00":
        return STATE
    if kind == "04":
        return SCHOOL
    if levy_type in "346":
        return BONDS
    if kind == "12":
        return AMBULANCE
    if kind == "30":
        return TRANSIT
    if levy_type == "5" or LIFT.search(name) or code == CRISIS:
        return LIFTS
    return OTHER


def fetch(url: str, reuse: bool) -> bytes:
    """One file at a time, to be gentle with the site."""
    cache = HERE / "tmp"
    cache.mkdir(exist_ok=True)
    saved = cache / re.sub(r"[^\w.-]+", "_", url.removeprefix(SITE))
    if not (reuse and saved.exists()):
        request = urllib.request.Request(url, headers={"User-Agent": "civic-data-client/1.0"})
        with urllib.request.urlopen(request, timeout=60) as response:
            saved.write_bytes(response.read())
        time.sleep(0.3)
    return saved.read_bytes()


def rows_of(body: bytes, year: int) -> list[tuple]:
    """Code, name, levy, highest earlier levy, new construction, last year's rate and the yearly limit."""
    book = Workbook(body)
    rows = [row for name in book.sheets for row in book.rows(name)]
    for column, words in COLUMNS.items():
        heading = " ".join(str(row[column]) for row in rows[:10] if len(row) > column and row[column] is not None).upper()
        if not all(word in heading for word in words.split()):
            raise SourceChanged(f"{year}: column {column} should be {words}, not {heading}")
    out = []
    for row in rows:
        if not row or row[0] is None:
            continue
        code = f"{int(row[0]):09d}" if isinstance(row[0], float) else str(row[0]).strip()
        if re.fullmatch(r"\d{9}", code):
            cells = [c if isinstance(c, float) else 0.0 for c in (list(row) + [None] * 16)[:16]]
            out.append((code, re.sub(r"\s+", " ", str(row[1])).strip(), cells[4], cells[5], cells[6], cells[7], cells[15]))
    return out[: -levies.STALE_TAIL[year][0]] if year in levies.STALE_TAIL else out


def last_numbers(body: bytes, sheet: int, label: str) -> list[float]:
    book = Workbook(body)
    found = [numbers for row in book.rows(book.sheets[sheet]) if any(isinstance(c, str) and c.strip().upper() == label for c in row)
             and (numbers := [c for c in row if isinstance(c, float)])]
    if len(found) != 1:
        raise SourceChanged(f"expected one row {label}, found {len(found)}")
    return found[0]


def property_values(body: bytes, year: int) -> dict[str, float]:
    """What houses and other real property are worth. The two editions lay out the same table differently."""
    if year == 2015:
        first, second = last_numbers(body, 0, "STATE TOTAL"), last_numbers(body, 1, "STATE TOTAL")
        houses, apartments, factories, commercial, total = first[1], first[3], first[5], second[1], second[7]
    else:
        homes, business, total_row = last_numbers(body, 0, "TOTAL"), last_numbers(body, 1, "TOTAL"), last_numbers(body, 3, "STATE TOTAL")
        houses, apartments, factories, commercial, total = homes[1], homes[4], business[1], business[4], total_row[1]
    named = dict(zip(USES.values(), (houses, apartments, commercial, factories)))
    return {**named, "Farms, land and other property": total - sum(named.values()), "": total}


def main() -> None:
    reuse = "--cached" in sys.argv[1:]
    page = fetch(levies.DETAIL_PAGE, reuse).decode()
    urls = {int(y): SITE + p for p, y in re.findall(r'href="(/sites/default/files/[^"]*Levy_Detail_(20\d\d)\w*\.xlsx)"', page)}
    if max(urls) != max(YEARS):
        raise SourceChanged(f"the newest levy file is for {max(urls)}")
    billed = {(f["government_id"], f["period"]): f["value"] for f in read_source(HERE.parent / "property_tax")["figures"]
              if f["measure_id"] == "property_tax_billed" and f["category"] == ""}

    figures = []

    def add(government, measure, category, year, value):
        if value:
            figures.append(dict(government_id=government, measure_id=measure, category=category, period_type="tax_year", period=str(year),
                                value=round(value, 2), status="final", data_through=""))

    for year in YEARS:
        approved, room, lifted = collections.Counter(), collections.Counter(), 0.0
        for code, name, levy, highest, building, rate, limit in rows_of(fetch(urls[year], reuse), year):
            county = government_id("county", levies.COUNTIES[int(code[:2]) - 1])
            who = approved_by(code, name)
            for area in ("wa", county):
                approved[(area, who)] += levy
                approved[(area, "")] += levy
            if code[2:4] in FIRE and code[7] in "08" and 0.0101 < limit < 0.5:
                lifted += levy
            if who == OTHER and highest and rate:
                room["The yearly 1%"] += highest * min(max(limit, 0), 0.01)
                room["New construction"] += building * rate / 1000
        for (area, who), amount in approved.items():
            if who == "" and abs(amount - float(billed[(area, str(year))])) > 1:
                raise SourceChanged(f"{year} {area}: {amount:,.0f} does not match property_tax")
            add(area, "property_tax_by_approval", who, year, amount)
        add("wa", "fire_tax_above_limit", "", year, lifted)
        if year > min(YEARS):
            for cause, amount in room.items():
                add("wa", "property_tax_growth_room", cause, year, amount)
        print(year, f"voters at least {sum(v for (a, w), v in approved.items() if a == 'wa' and w not in ('', STATE, OTHER)) / 1e6:,.0f}",
              f"of {approved[('wa', '')] / 1e6:,.0f} million, fire above the limit {lifted / 1e6:,.0f}")

    for year, (value, households, saved) in PRINTED.items():
        values = property_values(fetch(VALUES[year], reuse), year)
        relief = last_numbers(fetch(RELIEF[year], reuse), 0, "TOTAL")
        if (round(values[""]), round(relief[0]), round(relief[-1])) != (value, households, saved):
            raise SourceChanged(f"{year}: printed totals moved: {values['']:,.0f} {relief}")
        for use, amount in values.items():
            add("wa", "real_property_value", use, year, amount)
        add("wa", "senior_relief_households", "", year, households)
        add("wa", "senior_relief_saved", "", year, saved)

    def measure(mid, label, unit, definition, basis="levy"):
        return dict(id=mid, label=label, basis=basis, unit=unit, definition=definition, source_id=SID)

    measures = [
        measure("property_tax_by_approval", "Property tax billed, by who approved it", "usd",
                "All property tax billed for the year, split by who had to approve it. School levies and bonds, bonds of other local governments, "
                "ambulance levies and Sound Transit's tax need a public vote by law. Increases voters approved are counted only when the county "
                "bills them on their own line, so the amount voters approved is a minimum. In 2024 about $100 million of Seattle's voter-approved increases "
                "was entered in its regular levy, so that year is low. The state school tax is set by the Legislature. Other "
                "local levies mix amounts set by councils and boards with increases voters approved that the files do not separate."),
        measure("property_tax_growth_room", "What the growth limit let other local levies add", "usd",
                "For the other local levies in property_tax_by_approval, the amount the yearly 1% allowed for that year and the tax on new "
                "construction, as counties reported them to the Department of Revenue. Leaves out levies with no earlier amount on file. "
                "Districts may take less than the limit allows."),
        measure("fire_tax_above_limit", "Fire and ambulance taxes that voters let grow faster than 1%", "usd",
                "Regular fire and ambulance levies whose limit for that year was above 1%. The Department says the limit is 1% or inflation, "
                "whichever is less, unless voters approved an increase."),
        measure("real_property_value", "Taxable value of land and buildings", "usd",
                "Locally assessed real property by use, for taxes due in the year. Values were set the year before. Houses are what the "
                "Department calls single family residences. Leaves out business equipment and property the state assesses.", "context"),
        measure("senior_relief_households", "Households with senior or disability property tax relief", "households",
                "Homeowners in the property tax exemption program for seniors and people with disabilities, for taxes due in the year.", "count"),
        measure("senior_relief_saved", "What senior and disability relief saved homeowners", "usd",
                "Total property tax the exemption program saved those homeowners, for taxes due in the year."),
    ]
    source = dict(
        id=SID, title="Levy detail: votes, limits and new construction", publisher="Washington State Department of Revenue",
        url=levies.DETAIL_PAGE, retrieved_at=datetime.date.today().isoformat(), data_through=str(max(YEARS)),
        covers=f"Every property tax levy in all 39 counties for taxes due in {min(YEARS)} to {max(YEARS)}, sorted by whether voters had to approve it. "
               "Also what the 1% limit and new construction let other levies add, the value of houses and other property, and relief for seniors "
               "and people with disabilities.",
        leaves_out="How much voters approved inside a regular levy. Most counties enter such an increase as part of the levy it raised.",
        update_cadence="Once a year, usually in October, for bills due that year", codes=CODES,
        files={str(y): urls[y] for y in YEARS}, tables=[*VALUES.values(), *RELIEF.values()])
    write_source(source, measures, figures)
    print(f"Wrote {len(figures):,} figures")


if __name__ == "__main__":
    main()
