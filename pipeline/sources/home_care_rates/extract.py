"""What the state pays for an hour of home care, what caregivers earn, and what different kinds of long-term care cost a month.

Needs pdftotext. All three tables are in the briefing books of the board that sets home care rates.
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
PAGE = "https://www.dshs.wa.gov/altsa/stakeholders/consumer-directed-employer-rate-setting-board"
FILES = "https://www.dshs.wa.gov/sites/default/files/"
RATES = FILES + "ALTSA/stakeholders/documents/CDE/Briefing%20Book%208-30-2024.pdf"
WAGES = FILES + "2026-08/Briefing%20Book%2006-10-26.pdf"
COSTS = FILES + "2026-09/Briefing%20Book%207-15-26.pdf"
CARE = ["Individual providers", "Home care agencies", "Adult family homes", "Adult residential care", "Assisted living", "Nursing homes"]


def pages(url, words):
    text = subprocess.run(["pdftotext", "-layout", "-", "-"], input=fetch(url), capture_output=True, check=True).stdout.decode()
    return next(page for page in text.split("\f") if all(w in page for w in words))


def main():
    page = pages(RATES, ["Proposed CDE Labor & Admin Rate", "FY2027"])
    row = lambda name: [float(n) for n in re.findall(r"\$([\d.]+)", re.search(name + r"[^\n]*", page)[0])]
    labor, admin = row("CDE Labor  "), row("CDE Admin  ")
    total = [float(n) for n in re.findall(r"\$([\d.]+)", page[page.index("Total CDE"):])]
    check("labor and administration add up", [round(a + b, 2) for a, b in zip(labor, admin)], total)
    check("rates for the year ending June 2026", (labor[1], admin[1]), (35.43, 2.13))

    wages = pages(WAGES, ["Wage Comparables", "Connecticut"])
    check("months in the wage table", re.findall(r"\d\d-20\d\d", wages)[:4], ["07-2025", "01-2026", "07-2026", "01-2027"])
    low, high = (float(n) for n in re.search(r"\$([\d.]+)-\$([\d.]+)\s+\$[\d.]+-\$[\d.]+", wages).groups())
    check("base pay in January 2026", (low, high), (22.63, 26.22))

    costs = pages(COSTS, ["Home and Community Living Administration", "Monthly Per Capita Cost"])
    line = re.search(r"FY26[^\n]*", costs[costs.index("Monthly Per Capita Cost"):])[0]
    monthly = [int(n.replace(",", "")) for n in re.findall(r"\$([\d,]+)", line)]
    check("monthly costs", (len(monthly), monthly[0], monthly[-1]), (6, 4556, 11229))

    def figure(measure, year, value, name="", status="final"):
        return dict(government_id="wa", measure_id=measure, category=name, period_type="fiscal_year", period=year, value=value,
                    status=status, data_through="")

    rows = [r for i, y in enumerate(("FY2025", "FY2026", "FY2027")) for r in (figure("home_care_labor_rate", y, labor[i]), figure("home_care_admin_rate", y, admin[i]))]
    rows += [figure("home_care_wage", "FY2026", low, "Lowest"), figure("home_care_wage", "FY2026", high, "Highest")]
    rows += [figure("long_term_care_month", "FY2026", v, name, "provisional") for name, v in zip(CARE, monthly, strict=True)]
    measures = [
        dict(id="home_care_labor_rate", source_id=SID, label="Labor part of the hourly home care rate", unit="usd", basis="enacted_budget",
             definition="Rate Setting Board briefing book, August 30, 2024. Paid to the consumer directed employer for each hour of care. By law it can go only to caregivers' pay, payroll taxes and benefits. The 2025-27 state budget pays for the board's rates."),
        dict(id="home_care_admin_rate", source_id=SID, label="Administrative part of the hourly home care rate", unit="usd", basis="enacted_budget",
             definition="Same table. Pays the employer to run the program, and its business tax. The state later added money for a business tax increase, which is not in this figure."),
        dict(id="home_care_wage", source_id=SID, label="Base pay of home caregivers in January 2026", unit="usd", basis="context",
             definition="Rate Setting Board briefing book, June 10, 2026, wage comparison shown by the caregivers' union. Lowest and highest steps of the contract scale for an hour. Leaves out extra pay for certificates."),
        dict(id="long_term_care_month", source_id=SID, label="Monthly cost of long-term care for each person", unit="usd", basis="forecast",
             definition="Rate Setting Board briefing book, July 15, 2026, Home and Community Living Administration, Summer 2026 forecast of monthly per capita cost. Leaves out clients of the Developmental Disabilities Administration."),
    ]
    source = dict(
        id=SID, title="Home care rates and costs", publisher="Washington Department of Social and Health Services", url=PAGE,
        reports={"rates": RATES, "wages": WAGES, "monthly costs": COSTS},
        retrieved_at=date.today().isoformat(), data_through="FY2027", update_cadence="Every two years, when the board meets",
        covers="The hourly rate the state pays the employer of home caregivers, caregivers' base pay in January 2026, and the monthly cost of six kinds of long-term care.",
        leaves_out="What the employer really spent, and the care needs of people in each setting. People in nursing homes usually need more care.")
    folder = contract.write_source(source, measures, rows, [dict(id="wa", kind="state", name="Washington", county="")], [])
    check("contract", contract.problems([contract.read_source(folder)]), [])
    print("labor", labor, "admin", admin, "wages", low, high, "monthly", dict(zip(CARE, monthly)))


if __name__ == "__main__":
    main()
