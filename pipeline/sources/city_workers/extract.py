"""How many people work in each Washington city, wherever they live, from the Census Bureau's yearly survey."""
import csv
import io
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from state_operating_budget.fiscal import check, contract, fetch

SID = HERE.name
CENSUS = "https://www2.census.gov/"
YEAR = "2024"
FILE = CENSUS + f"programs-surveys/acs/summary_file/{YEAR}/table-based-SF/data/5YRData/acsdt5y{YEAR}-b08604.dat"
PLACES = CENSUS + "geo/docs/maps-data/data/gazetteer/2024_Gazetteer/2024_gaz_place_53.txt"
TABLE = "https://data.census.gov/table/ACSDT5Y2024.B08604"


def main():
    with ThreadPoolExecutor(2) as pool:
        table, names = (body.decode() for body in pool.map(fetch, (FILE, PLACES)))
    places = {"1600000US" + r[1]: contract.government_id("city", r[3].rsplit(" ", 1)[0])
              for r in csv.reader(io.StringIO(names), delimiter="\t") if r[5] == "A"}
    check("incorporated places", len(set(places.values())), 281)
    header, *lines = table.splitlines()
    check("columns", header, "GEO_ID|B08604_E001|B08604_M001")
    found = {places[code]: (int(value), int(margin)) for code, value, margin in (line.split("|") for line in lines) if code in places}
    check("every city", len(found), 281)
    check("Seattle, Tukwila, Burien", [found[f"city:{c}"] for c in ("seattle", "tukwila", "burien")],
          [(610496, 5446), (31074, 1609), (16940, 1112)])
    rows = [dict(government_id=city, measure_id=measure, category="", period_type="calendar_year", period=YEAR, value=value, status="final", data_through="")
            for city, pair in found.items() for measure, value in zip(("city_workers", "city_workers_moe"), pair)]
    same = "Census Bureau American Community Survey table B08604, five-year estimate. The year is the last of five survey years. "
    measures = [
        dict(id="city_workers", source_id=SID, label="People who work in the city", unit="people", basis="count",
             definition=same + "People 16 and over by the place where they worked last week, wherever they live. Includes people who work from home there. "
                               "Counts each person once, at the main job, so it runs below counts of jobs. Leaves out shoppers and visitors."),
        dict(id="city_workers_moe", source_id=SID, label="Margin of error for people who work in the city", unit="people", basis="count",
             definition=same + "90% confidence. Add or subtract this from the same city's estimate. It is wide for small towns."),
    ]
    source = dict(
        id=SID, title="People who work in each city", publisher="U.S. Census Bureau", url=TABLE, files=[FILE, PLACES],
        retrieved_at=date.today().isoformat(), data_through=YEAR, update_cadence="Yearly",
        covers="Workers by place of work in all 281 Washington cities and towns, survey years 2020 to 2024.",
        leaves_out="Shoppers, students and visitors. Second jobs. The survey covers five years, two of them early in the pandemic, so it can miss recent changes.")
    folder = contract.write_source(source, measures, rows, [], [])
    check("contract", contract.problems([contract.read_source(folder), contract.read_source(HERE.parent / "ofm_population")]), [])
    print(len(rows), "figures")


if __name__ == "__main__":
    main()
