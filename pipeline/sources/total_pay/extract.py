"""All the wages and salaries paid in Washington, for years ending in June, from the Bureau of Economic Analysis.

This is pay only. personal_income in prices_and_incomes is wider: it adds Social Security and other benefits, interest and dividends.
"""
import csv
import io
import sys
import zipfile
from datetime import date
from pathlib import Path
from statistics import mean

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from state_operating_budget.fiscal import check, contract, fetch

SID = HERE.name
URL = "https://apps.bea.gov/regional/zip/SQINC.zip"
LAST = 2026


def main():
    with zipfile.ZipFile(io.BytesIO(fetch(URL))) as book:
        files = [n for n in book.namelist() if n.startswith("SQINC4_WA_")]
        check("Washington file", len(files), 1)
        rows = [r for r in csv.reader(io.StringIO(book.read(files[0]).decode("latin1")), skipinitialspace=True) if len(r) > 8]
    header, lines = rows[0], {r[4].strip(): r for r in rows[1:]}
    pay, income = lines["50"], lines["10"]
    check("pay line", (pay[6].strip(), pay[7]), ("Wages and salaries", "Millions of dollars"))
    check("income line", income[6].strip()[:15], "Personal income")

    def year(line, y):
        """Quarterly amounts are yearly rates, so a year is their average."""
        quarters = [f"{y - 1}:Q3", f"{y - 1}:Q4", f"{y}:Q1", f"{y}:Q2"]
        return 1e6 * mean(float(line[header.index(q)]) for q in quarters)

    # The income line of the same table has to match the income this site already uses.
    known = {r["period"]: float(r["value"]) for r in contract.read_source(HERE.parent / "prices_and_incomes")["figures"]
             if r["measure_id"] == "personal_income" and r["period_type"] == "fiscal_year"}
    for y in (2019, 2025, 2026):
        if abs(year(income, y) / known[f"FY{y}"] - 1) > 1e-6:
            raise ValueError(f"personal income for {y} is not the figure in prices_and_incomes. Rebuild both together.")
    check("pay in the year ending June 2019, millions", round(year(pay, 2019) / 1e6), 245807)
    figures = [dict(government_id="wa", measure_id="total_pay", category="", period_type="fiscal_year", period=f"FY{y}", value=year(pay, y),
                    status="final", data_through="") for y in range(1949, LAST + 1)]
    measure = dict(
        id="total_pay", source_id=SID, label="Total wages and salaries paid in Washington", unit="usd", basis="context",
        definition="Bureau of Economic Analysis, table SQINC4, line 50. The average of four quarterly amounts at yearly rates, July to June. Before taxes, as paid. "
                   "Counted where the job is, not where the worker lives. It leaves out employer payments for health and retirement plans, business owners' profits, "
                   "benefits, interest and dividends. It grows when more people work, so it is not the raise one worker got.")
    source = dict(
        id=SID, title="Total pay in Washington", publisher="U.S. Bureau of Economic Analysis", url=URL, retrieved_at=date.today().isoformat(),
        data_through=f"FY{LAST}", update_cadence="Every quarter, with revisions",
        covers=f"All wages and salaries paid at jobs in Washington, for years ending June 1949 to June {LAST}.",
        leaves_out="Income that is not pay, such as Social Security, interest and dividends. Pay earned in other states.")
    folder = contract.write_source(source, [measure], figures, [dict(id="wa", kind="state", name="Washington", county="")], [])
    check("contract", contract.problems([contract.read_source(folder)]), [])
    for y in (2019, 2025, 2026):
        print(y, f"${year(pay, y) / 1e9:,.1f} billion")


if __name__ == "__main__":
    main()
