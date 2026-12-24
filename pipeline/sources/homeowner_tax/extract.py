"""What the typical homeowner pays in property tax, from the Census Bureau's yearly survey.

Table B25103, median real estate taxes paid on homes that their owners live in. There is no figure for 2020: the
Census Bureau did not publish its standard one-year estimates that year. Until 2019 the files come as numbered
sequences without names, so the table's place is read from that year's own lookup file.
"""
import io
import sys
import urllib.request
import zipfile
from datetime import date
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1]))
import contract  # noqa: E402

SID = HERE.name
BASE = "https://www2.census.gov/programs-surveys/acs/summary_file/"
LOOKUP = {**dict.fromkeys((2015, 2016, 2017, 2019), "txt"), 2018: "csv"}
NEW = range(2021, 2026)
PLACES = {"wa": ("Washington", "0400000US53"), "us": ("UnitedStates", "0100000US")}
# Washington and the country, as printed in the Census Bureau's table for that year.
KNOWN = {2015: (2895, 2259), 2025: (4911, 3344)}


def fetch(url: str) -> bytes:
    request = urllib.request.Request(url, headers={"User-Agent": "civic-data-client/1.0"})
    with urllib.request.urlopen(request, timeout=60) as response:
        return response.read()


def by_name(year: int, table: str) -> dict[str, float]:
    lines = fetch(f"{BASE}{year}/table-based-SF/data/1YRData/acsdt1y{year}-{table.lower()}.dat").decode("latin-1").splitlines()
    column = lines[0].split("|").index(f"{table}_E001")
    rows = {line.split("|", 1)[0]: line.split("|") for line in lines[1:]}
    return {place: float(rows[code][column]) for place, (_, code) in PLACES.items()}


def by_sequence(year: int) -> dict[str, float]:
    lookup = fetch(f"{BASE}{year}/documentation/user_tools/ACS_1yr_Seq_Table_Number_Lookup.{LOOKUP[year]}").decode("latin-1").splitlines()
    head = [line.split(",") for line in lookup if line.startswith("ACSSF,B25103,") and "MEDIAN REAL ESTATE TAXES PAID" in line]
    if len(head) != 1:
        raise ValueError(f"{year}: the table moved")
    sequence, start = head[0][2], int(head[0][4])
    out = {}
    for place, (folder, _) in PLACES.items():
        name = f"{year}1{place}{sequence}000"
        with zipfile.ZipFile(io.BytesIO(fetch(f"{BASE}{year}/data/1_year_seq_by_state/{folder}/{name}.zip"))) as z:
            row = z.read(f"e{name}.txt").decode().splitlines()[0].split(",")
        if row[5] != "0000001":
            raise ValueError(f"{year}: the first row is not the whole {folder}")
        out[place] = float(row[start - 1])
    return out


def main():
    taxes = {**{year: by_sequence(year) for year in LOOKUP}, **{year: by_name(year, "B25103") for year in NEW}}
    for year, printed in KNOWN.items():
        if (taxes[year]["wa"], taxes[year]["us"]) != printed:
            raise ValueError(f"{year}: {taxes[year]} is not {printed}")
    homes = by_name(max(NEW), "B25077")
    rows = [dict(government_id="wa", measure_id="homeowner_tax" + ("" if place == "wa" else "_us"), category="", period_type="calendar_year",
                 period=str(year), value=value, status="final", data_through="") for year, pair in sorted(taxes.items()) for place, value in pair.items()]
    rows += [dict(government_id="wa", measure_id="home_value" + ("" if place == "wa" else "_us"), category="", period_type="calendar_year",
                  period=str(max(NEW)), value=value, status="final", data_through="") for place, value in homes.items()]
    same = "American Community Survey, one-year estimates. Homes that their owners live in. Half are higher and half are lower. People report the amount themselves. Not adjusted for inflation. "
    measures = [
        dict(id=mid, source_id=SID, label=label, unit="usd", basis="context", definition=same + more) for mid, label, more in (
            ("homeowner_tax", "Property tax the typical Washington homeowner pays", "Table B25103. The margin of error is about 1% either way."),
            ("homeowner_tax_us", "Property tax the typical US homeowner pays", "Table B25103."),
            ("home_value", "What the typical Washington home is worth", "Table B25077. The owner's own estimate."),
            ("home_value_us", "What the typical US home is worth", "Table B25077. The owner's own estimate."))]
    source = dict(
        id=SID, title="American Community Survey, property tax paid by homeowners", publisher="U.S. Census Bureau",
        url="https://data.census.gov/table/ACSDT1Y2025.B25103?g=040XX00US53", files=BASE,
        retrieved_at=date.today().isoformat(), data_through=str(max(NEW)), update_cadence="Yearly, in September for the year before",
        covers="The median yearly property tax on homes that their owners live in, for Washington and the country, 2015 to 2025.",
        leaves_out="Rented homes, second homes, and 2020, when the Census Bureau did not publish its standard one-year estimates.")
    folder = contract.write_source(source, measures, rows, [dict(id="wa", kind="state", name="Washington", county="")], [])
    found = contract.problems([contract.read_source(folder)])
    if found:
        raise ValueError(found)
    for year, pair in sorted(taxes.items()):
        print(year, pair)
    print(homes)


if __name__ == "__main__":
    main()
