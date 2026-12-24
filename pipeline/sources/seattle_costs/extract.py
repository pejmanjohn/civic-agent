"""What everyday things cost in the Seattle area, year by year, from the Bureau of Labor Statistics.

BLS surveys one metro area in Washington, Seattle-Tacoma-Bellevue. Its yearly averages say how fast each kind of cost
rose, not what it costs. BLS warns that area numbers rest on smaller samples than national ones, so they move around more.
"""
import sys
from datetime import date
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from state_operating_budget.fiscal import check, contract, fetch

SID = HERE.name
URL = "https://downloadt.bls.gov/pub/time.series/cu/cu.data.10.OtherWest"
# Every main group BLS publishes for the area, with food, housing and transportation split into the parts people pay for.
ITEMS = {
    "SA0": "", "SEFV": "Eating out", "SETB01": "Gasoline", "SAH1": "Housing", "SAH3": "Furniture and household supplies",
    "SAF11": "Groceries", "SAR": "Recreation", "SAM": "Medical care", "SETA01": "New cars and trucks",
    "SAE": "School, phones and internet", "SAA": "Clothing",
}
FIRST, LAST = 2018, 2025
KNOWN = {("SA0", 2019): 277.984, ("SA0", 2025): 362.039, ("SEFV", 2019): 314.927, ("SAF11", 2025): 329.37}


def main():
    found = {}
    for line in fetch(URL).decode().splitlines()[1:]:
        series, year, period, value = line.split()[:4]
        if series.startswith("CUURS49D") and period == "M13" and FIRST <= int(year) <= LAST and series[8:] in ITEMS:
            found[series[8:], int(year)] = float(value)
    check("every item has every year", sorted(found), sorted((item, year) for item in ITEMS for year in range(FIRST, LAST + 1)))
    for key, printed in KNOWN.items():
        check(f"printed value {key}", found[key], printed)
    shared = {(r["period"]): float(r["value"]) for r in contract.read_source(HERE.parent / "prices_and_incomes")["figures"]
              if r["measure_id"] == "cpi_seattle" and r["period_type"] == "calendar_year"}
    for year in range(FIRST, LAST + 1):
        check(f"{year} matches prices_and_incomes", found["SA0", year], shared[str(year)])
    rows = [dict(government_id="wa", measure_id="seattle_costs", category=ITEMS[item], period_type="calendar_year", period=str(year),
                 value=value, status="final", data_through="") for (item, year), value in found.items()]
    measure = dict(
        id="seattle_costs", source_id=SID, label="What everyday things cost in the Seattle area", unit="index", basis="context",
        definition="BLS consumer price index, all urban consumers, Seattle-Tacoma-Bellevue, not seasonally adjusted, yearly averages. The empty "
                   "category is all items. Series CUURS49D followed by " + ", ".join(f"{item} ({name or 'all items'})" for item, name in ITEMS.items())
                   + ". Housing is BLS shelter: rent, and what homeowners would pay to rent their own home. It leaves out energy and furniture. "
                   "Compare a category with itself over time. Never compare the levels of two categories.")
    source = dict(
        id=SID, title="Consumer prices in the Seattle area, by kind of cost", publisher="US Bureau of Labor Statistics", url=URL,
        retrieved_at=date.today().isoformat(), data_through=str(LAST), update_cadence="Every month or every second month, with yearly averages in January",
        covers=f"How fast ten kinds of everyday costs rose in the Seattle area, {FIRST} to {LAST}.",
        leaves_out="The rest of Washington, which BLS does not survey by itself. BLS published no full-year 2025 figure for electricity and natural gas, "
                   "and stopped publishing car insurance for the area.")
    folder = contract.write_source(source, [measure], rows, [dict(id="wa", kind="state", name="Washington", county="")], [])
    check("contract", contract.problems([contract.read_source(folder)]), [])
    for item, name in ITEMS.items():
        print(f"{name or 'All items':34}{100 * (found[item, 2025] / found[item, 2019] - 1):6.1f}% from 2019 to 2025")


if __name__ == "__main__":
    main()
