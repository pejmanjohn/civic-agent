"""What rent costs in Washington and how many rentals stand empty, from two Census Bureau surveys. Standard library only."""
import io
import re
import sys
import xml.etree.ElementTree as ET
import zipfile
from datetime import date
from decimal import Decimal
from pathlib import Path
from urllib.request import Request, urlopen

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1]))
from contract import write_source

ACS = "https://www2.census.gov/programs-surveys/acs/summary_file/"
# The bureau called this file layout a prototype through 2020. It published no standard one-year tables for 2020.
RENT = {y: ACS + (f"{y}/prototype/1YRData/acsdt1y{y}-b25064.dat" if y < 2020 else f"{y}/table-based-SF/data/1YRData/acsdt1y{y}-b25064.dat")
        for y in (2018, 2019, 2021, 2022, 2023, 2024, 2025)}
VACANCY = "https://www.census.gov/housing/hvs/data/rates/tab1_state05_2026_rvr.xlsx"
KNOWN_RENT = {2019: (1359, 14), 2025: (1873, 16)}
KNOWN_QUARTERS = {2019: ("3.7", "3.0", "4.4", "5.4"), 2025: ("8.0", "5.8", "5.6", "6.9")}


def fetch(url):
    with urlopen(Request(url, headers={"User-Agent": "civic-data-client/1.0"}), timeout=60) as f:
        return f.read()


def rent(year):
    lines = fetch(RENT[year]).decode().splitlines()
    if lines[0] not in ("GEO_ID|B25064_E001|B25064_M001", "#GEO_ID|B25064_001E|B25064_001M"):
        raise ValueError((year, lines[0]))
    [row] = [line.split("|") for line in lines if line.startswith("0400000US53|")]
    return int(row[1]), int(row[2])


def quarters():
    """Washington's four quarterly rates for each complete year. The year is in the heading of each block of the sheet."""
    with zipfile.ZipFile(io.BytesIO(fetch(VACANCY))) as book:
        strings = ["".join(s.itertext()) for s in ET.fromstring(book.read("xl/sharedStrings.xml"))]
        sheet = ET.fromstring(book.read("xl/worksheets/sheet1.xml"))
    year, found = None, {}
    for row in sheet.iterfind(".//{*}row"):
        cells = [strings[int(v)] if c.get("t") == "s" else v for c in row if (v := c.findtext("{*}v")) is not None]
        heading = re.search(r"Quarter\s+(20\d\d)", " ".join(cells[:3]))
        if heading:
            year = int(heading[1])
        if cells and cells[0].startswith("Washington."):
            rates = tuple(str(Decimal(v).quantize(Decimal("0.1"))) for v in cells[1::2])
            if len(rates) == 4 and year not in found:
                found[year] = rates
    return found


def main():
    figures, notes = [], []

    def add(measure, year, value):
        figures.append(dict(government_id="wa", measure_id=measure, category="", period_type="calendar_year", period=str(year),
                            value=value, status="final", data_through=""))

    for year in RENT:
        value, margin = rent(year)
        if KNOWN_RENT.get(year, (value, margin)) != (value, margin):
            raise ValueError((year, value, margin))
        add("median_rent", year, value)
        add("median_rent_moe", year, margin)
    rates = quarters()
    for year, expected in KNOWN_QUARTERS.items():
        if rates[year] != expected:
            raise ValueError((year, rates[year]))
    for year in range(2016, 2026):
        add("rental_vacancy", year, sum(map(Decimal, rates[year])) / 4)
        notes.append(dict(government_id="wa", measure_id="rental_vacancy", category="", period=str(year), kind="context",
                          note="Average of four quarterly estimates. Each quarter can be off by about 2 points either way, so small changes mean little."))
    source = dict(id=HERE.name, title="Median rent and rental vacancy in Washington", publisher="U.S. Census Bureau", url=RENT[2025],
                  urls={**{f"rent_{y}": u for y, u in RENT.items()}, "vacancy": VACANCY}, retrieved_at=date.today().isoformat(), data_through="2025-12-31",
                  update_cadence="Rent every September. Vacancy every quarter.",
                  covers="Statewide. Median gross rent from the American Community Survey, table B25064, one-year estimates. Rental vacancy from the Housing Vacancy Survey, table 1.",
                  leaves_out="No standard one-year rent estimate for 2020, because the pandemic disrupted the survey. No counties.")
    measures = [
        dict(id="median_rent", source_id=HERE.name, label="Typical monthly rent with utilities", unit="usd", basis="context",
             definition="Median gross rent, ACS table B25064. Half of renters pay more and half pay less. Includes utilities. What tenants pay now, not what a new tenant would be asked to pay. Dollars of each year."),
        dict(id="median_rent_moe", source_id=HERE.name, label="Margin of error for typical monthly rent", unit="usd", basis="context",
             definition="90 percent margin of error printed for median gross rent."),
        dict(id="rental_vacancy", source_id=HERE.name, label="Share of rentals standing empty", unit="percent", basis="context",
             definition="Rental vacancy rate. We average the four quarterly rates the Census Bureau prints for the state."),
    ]
    write_source(source, measures, figures, notes=notes)
    for row in figures:
        print(row["measure_id"], row["period"], row["value"])


if __name__ == "__main__":
    main()
