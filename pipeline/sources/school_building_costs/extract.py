"""What it costs to put up a new school building in the United States, from the Bureau of Labor Statistics.

The producer price index for new school building construction follows what contractors charge to put up the same building.
It is national. BLS publishes no such index for Washington. Yearly values are BLS's own annual averages.
"""
import sys
from datetime import date
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from state_operating_budget.fiscal import check, contract, fetch

SID = HERE.name
SERIES = "PCU236222236222"
FILES = "https://downloadt.bls.gov/pub/time.series/pc/"


def main():
    named = [line.split("\t") for line in fetch(FILES + "pc.series").decode().splitlines() if line.startswith(SERIES + " ")]
    check("series", len(named), 1)
    check("series title", "New school building construction, not seasonally adjusted" in "\t".join(named[0]), True)
    monthly, yearly = {}, {}
    for line in fetch(FILES + "pc.data.75.Construction").decode().splitlines():
        cells = [c.strip() for c in line.split("\t")]
        if cells[0] == SERIES:
            (yearly if cells[2] == "M13" else monthly)[cells[1] if cells[2] == "M13" else (cells[1], cells[2])] = float(cells[3])
    for year, value in yearly.items():
        months = [v for (y, _), v in monthly.items() if y == year]
        if len(months) == 12 and abs(sum(months) / 12 - value) > 0.06:
            raise ValueError(f"{year}: the months average {sum(months) / 12:.2f} and BLS prints {value}")
    check("known years", (yearly["2010"], yearly["2025"]), (131.5, 230.973))
    years = sorted(y for y in yearly if y >= "2010")
    check("no missing years", years, [str(y) for y in range(2010, int(years[-1]) + 1)])
    rows = [dict(government_id="wa", measure_id="school_construction_price", category="", period_type="calendar_year", period=y, value=yearly[y],
                 status="final", data_through="") for y in years]
    measures = [dict(id="school_construction_price", source_id=SID, label="Price of building a new school, United States", unit="index", basis="context",
                     definition=f"BLS {SERIES}, producer price index for new school building construction, not seasonally adjusted, December 2005 = 100. Annual average. "
                                "What contractors charge to put up the same building, including their overhead and profit. National, not Washington. "
                                "Leaves out land, design and furniture.")]
    source = dict(id=SID, title="Price of building a new school", publisher="US Bureau of Labor Statistics", url="https://www.bls.gov/ppi/",
                  retrieved_at=date.today().isoformat(), data_through=years[-1], update_cadence="Monthly. A year is final a few months after it ends",
                  covers="A national yearly price index for new school buildings since 2010.",
                  leaves_out="Washington alone, land, design work, furniture, and changes in the size or quality of schools.")
    folder = contract.write_source(source, measures, rows, [dict(id="wa", kind="state", name="Washington", county="")], [])
    check("contract", contract.problems([contract.read_source(folder)]), [])
    print({r["period"]: r["value"] for r in rows})


if __name__ == "__main__":
    main()
