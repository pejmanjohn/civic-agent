"""Census Bureau, day-to-day school spending per student in every state, from table 8 of the 2024 survey."""
import re
import sys
from datetime import date
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parent), str(HERE.parent / "school_finance")]
from agency_files import Workbook
from state_operating_budget.fiscal import check, contract, fetch

SID, YEAR = HERE.name, "2023-24"
TABLES = "https://www2.census.gov/programs-surveys/school-finances/tables/2024/secondary-education-finance/elsec24_sumtables.xlsx"


def main():
    book = Workbook(fetch(TABLES))
    rows = book.rows("8")
    title = " ".join(str(c) for r in rows[:6] for c in r if c)
    check("the right table", "Per Pupil Amounts for Current Spending" in title and "2024" in title, True)
    spent = {re.sub(r"[ .]+$", "", r[0].strip()): r[2] for r in rows if len(r) > 5 and isinstance(r[0], str) and isinstance(r[2], float)}
    check("the country, the states and the District of Columbia", len(spent), 52)
    # Table 11 of the same report ranks the states. Column by column, a rank and then an abbreviation with its amount.
    ranked = [round(c, 2) for r in book.rows("11") for a, c in zip(r, r[1:]) if isinstance(a, str) and re.match(r"WA\.", a) and isinstance(c, float)]
    check("table 11 has the same amount for Washington", round(spent["Washington"], 2) in ranked, True)
    printed = next(float(r["value"]) for r in contract.read_source(HERE.parent / "school_spending_states")["figures"]
                   if (r["category"], r["period"]) == ("Washington", YEAR))
    check("matches the source with three states", round(spent["Washington"], 2), printed)
    figures = [dict(government_id="wa", measure_id="school_spending_by_state", category=name, period_type="school_year", period=YEAR,
                    value=round(value, 2), status="final", data_through="") for name, value in spent.items()]
    contract.write_source(dict(
        id=SID, title="Annual Survey of School System Finances, every state", publisher="U.S. Census Bureau",
        url="https://www.census.gov/programs-surveys/school-finances.html", files=dict(tables=TABLES), retrieved_at=date.today().isoformat(),
        data_through=YEAR, update_cadence="Yearly",
        covers="Day-to-day public school spending per student in every state, the District of Columbia and the country in 2023-24.",
        leaves_out="Construction, debt and payments to other school systems. Charter schools run by groups outside government. "
                   "Costs differ between states, and these figures do not adjust for that."),
        [dict(id="school_spending_by_state", source_id=SID, label="School spending per student in every state", unit="usd", basis="filed_actual",
              definition="Current spending on elementary and secondary schools divided by fall enrollment. Students are counted by head, so Washington's "
                         "figure does not match OSPI's, which counts full-time students.")], figures)
    states = sorted((v for k, v in spent.items() if k not in ("United States", "District of Columbia")), reverse=True)
    print(len(figures), "figures. Washington", spent["Washington"], "is number", states.index(spent["Washington"]) + 1, "of", len(states))


if __name__ == "__main__":
    main()
