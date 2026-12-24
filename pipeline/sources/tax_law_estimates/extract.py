"""What the 2025 tax increases were expected to bring in, from the state's revenue forecast that June. Needs pdftotext.

These are forecasts made when the laws passed. Nobody publishes how much each law really brought in, because collections
do not say which rule they came from.
"""
import re
import subprocess
import sys
from datetime import date
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from state_operating_budget.fiscal import check, contract, fetch

SID = HERE.name
URL = "https://erfc.wa.gov/sites/default/files/2025-07/jun25pub.pdf"
LAWS = {"5814": "Sales tax on more services", "2081": "Higher business taxes", "5813": "Higher taxes on large investment gains and estates"}
YEARS = ["FY2026", "FY2027", "FY2028", "FY2029"]
# Rows printed for each law, across three accounts, and the totals printed for two of the accounts.
ROWS = {"5814": 4, "2081": 2, "5813": 2}
KNOWN = {("2081", "FY2026"): 486.0, ("5814", "FY2026"): 428.8, ("5813", "FY2026"): 160.9}


def main():
    text = subprocess.run(["pdftotext", "-layout", "-", "-"], input=fetch(URL), capture_output=True, check=True).stdout.decode()
    table = text[text.rindex("Legislative and Budget-Driven Revenue Changes from 2025 Legislative Session"):]
    check("units", "Amounts in millions of dollars" in table[:300], True)
    found = {law: [] for law in LAWS}
    for line in table.splitlines():
        if line[:4] in LAWS:
            found[line[:4]].append([float(n.replace(",", "")) for n in re.findall(r"-?\d[\d,]*\.\d", line)][-4:])
    check("rows for each law", {law: len(rows) for law, rows in found.items()}, ROWS)
    totals = {(law, year): round(sum(row[i] for row in rows), 1) for law, rows in found.items() for i, year in enumerate(YEARS)}
    for key, printed in KNOWN.items():
        check(f"estimate {key}", totals[key], printed)
    rows = [dict(government_id="wa", measure_id="tax_law_estimate", category=LAWS[law], period_type="fiscal_year", period=year, value=1e6 * value,
                 status="provisional", data_through="") for (law, year), value in totals.items()]
    measure = dict(
        id="tax_law_estimate", source_id=SID, label="What the 2025 tax increases were expected to bring in", unit="usd", basis="forecast",
        definition="Economic and Revenue Forecast Council, June 2025 forecast, Table 3.20. The three largest tax laws of 2025, ESSB 5814, ESHB 2081 and ESSB 5813, added "
                   "across the General Fund, Education Legacy Trust Account and Workforce Education Investment Account. Changes to other taxes, the gas tax "
                   "and money moved between accounts are left out. A forecast, not what came in.")
    source = dict(
        id=SID, title="What the 2025 tax increases were expected to bring in", publisher="Washington Economic and Revenue Forecast Council", url=URL,
        retrieved_at=date.today().isoformat(), data_through="FY2029", update_cadence="Once, when the laws passed",
        covers="The June 2025 forecast of new money from the three largest tax laws of 2025, for the years ending June 2026 to June 2029.",
        leaves_out="What the laws really brought in, smaller tax laws, and the gas tax increase, which goes to transportation.")
    folder = contract.write_source(source, [measure], rows, [dict(id="wa", kind="state", name="Washington", county="")], [])
    check("contract", contract.problems([contract.read_source(folder)]), [])
    for year in YEARS:
        print(year, f"${sum(v for (_, y), v in totals.items() if y == year):,.1f} million")


if __name__ == "__main__":
    main()
