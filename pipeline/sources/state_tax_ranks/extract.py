"""Where Washington ranks among the 50 states for taxes in the year ending June 2023, from the state budget office.

tax_comparison holds the Department of Revenue's longer series, which ends a year earlier. The two offices use the same
Census Bureau tax records but divide them by different editions of income, so never join their amounts into one line.
"""
import html
import re
import sys
from datetime import date
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from state_operating_budget.fiscal import check, contract, fetch
from sources.school_finance.agency_files import Workbook

SID = HERE.name
PAGE = "https://ofm.wa.gov/washington-data-research/statewide-data/washington-trends/revenue-expenditures-trends/state-local-taxes-1000-personal-income"
MAPS = "https://ofm.wa.gov/wp-content/uploads/2026/03/mapdata{}.xlsx"
REVENUE = "https://dor.wa.gov/sites/default/files/2025-06/Comparative_2022.xlsx"
PERIOD = "FY2023"
KINDS = {"Sales & Gross Receipts Tax": "Sales and gross receipts taxes", "Property Tax": "Property tax",
         "Individual & Corporate Income Tax": "Income taxes", "Other Taxes": "Other taxes"}


def ranked(number, title):
    """One state map: rank and amount for each of the 50 states."""
    book = Workbook(fetch(MAPS.format(number)))
    rows = [r for r in book.rows(book.sheets[0]) if r and r[0] not in (None, "")]
    check(f"map {number}", str(rows[0][2]).replace("&amp;", "&"), title)
    states = {r[1]: (int(float(r[0])), float(r[2])) for r in rows[1:]}
    check("states", len(states), 50)
    for state, (rank, amount) in states.items():
        check(f"rank of {state}", rank, 1 + sum(other > amount for _, other in states.values()))
    return states


def main():
    page = " ".join(html.unescape(re.sub(r"<[^>]+>", " ", fetch(PAGE).decode("utf-8", "replace"))).split())
    for sentence in ("Washington ranked 14th among the 50 states in total state and local taxes per capita",
                     "Washington ranked 2nd in per capita state and local sales tax collections among all states, just behind Hawaii",
                     "rank among the 50 states in state and local taxes per $1,000 of personal income fell from 11th to 28th"):
        check(f"the page still says {sentence!r}", sentence in page, True)
    income = ranked(505, "Comparing the states: state & local taxes per $1,000 personal income")
    person = ranked(504, "Comparing the states: state & local taxes per capita")
    check("Washington", (income["Washington"][0], round(income["Washington"][1], 2), person["Washington"][0], round(person["Washington"][1])), (28, 95.12, 14, 7713))

    # The page's own list of where the money came from, in millions of dollars.
    listed = page[page.index("($ millions) Source Amount"):][:900]
    kinds = {name: 1e6 * float(re.search(re.escape(label) + r" \$([\d,]+)", listed)[1].replace(",", "")) for label, name in KINDS.items()}
    total = sum(kinds.values())
    # Taxes divided by taxes per person has to be a believable population, and the same for income.
    if not 7.75e6 < total / person["Washington"][1] < 7.95e6 or not 6.2e11 < 1000 * total / income["Washington"][1] < 6.5e11:
        raise ValueError("the kinds of tax no longer add up to the ranked total")

    # Income per person in 2023, from the Department of Revenue's Table 5.
    book = Workbook(fetch(REVENUE))
    sheet = next(s for s in book.sheets if s.strip() == "Table 5")
    rows = [r for r in book.rows(sheet) if r and isinstance(r[0], str)]
    check("newest year in Table 5", book.rows(sheet)[4][10], 2023.0)
    earn = {r[0].strip().title(): (r[10], int(r[11])) for r in rows if len(r) >= 12 and isinstance(r[10], float) and isinstance(r[11], float)}
    check("states with income", len(earn), 50)
    check("Washington income", (round(earn["Washington"][0]), earn["Washington"][1]), (80930, 7))
    check("income rank", 1 + sum(amount > earn["Washington"][0] for amount, _ in earn.values()), 7)

    wa = lambda measure, category, value, kind="fiscal_year", period=PERIOD: dict(
        government_id="wa", measure_id=measure, category=category, period_type=kind, period=period, value=value, status="final", data_through="")
    figures = [wa("states_tax_per_1000_income", s, v) for s, (_, v) in income.items()] + [wa("states_tax_per_person", s, v) for s, (_, v) in person.items()]
    figures += [wa("states_tax_rank", "Share of income", income["Washington"][0]), wa("states_tax_rank", "Per person", person["Washington"][0]),
                wa("states_tax_rank", "Sales taxes per person", 2), wa("states_income_rank", "", earn["Washington"][1], "calendar_year", "2023")]
    figures += [wa("state_local_taxes_by_kind", name, value) for name, value in kinds.items()] + [wa("state_local_taxes_by_kind", "", total)]
    basis = "Washington Office of Financial Management, from Census Bureau state and local government finances. All state and local taxes, including those businesses and visitors pay. "
    measures = [
        dict(id="states_tax_per_1000_income", source_id=SID, label="State and local taxes per $1,000 of personal income, every state", unit="usd", basis="context",
             definition=basis + "The category is the state. Income is the Bureau of Economic Analysis's personal income."),
        dict(id="states_tax_per_person", source_id=SID, label="State and local taxes per person, every state", unit="usd", basis="context",
             definition=basis + "The category is the state."),
        dict(id="states_tax_rank", source_id=SID, label="Washington's rank among the 50 states for taxes", unit="index", basis="context",
             definition=basis + "Number 1 is the highest. The rank for sales taxes per person is the one the office prints. It covers general and selective sales taxes, such as those on gas and alcohol. The office does not say whether it counts the business and occupation tax."),
        dict(id="states_income_rank", source_id=SID, label="Washington's rank among the 50 states for income per person", unit="index", basis="context",
             definition="Washington Department of Revenue, Comparative State and Local Taxes 2022, Table 5. Number 1 is the highest."),
        dict(id="state_local_taxes_by_kind", source_id=SID, label="State and local taxes in Washington, by kind", unit="usd", basis="context",
             definition=basis + "Sales and gross receipts taxes include the business and occupation tax and taxes on single goods, such as gas and alcohol. The total is our sum."),
    ]
    source = dict(
        id=SID, title="How Washington's taxes rank among the states, 2023", publisher="Washington Office of Financial Management", url=PAGE,
        files={"per $1,000 of income": MAPS.format(505), "per person": MAPS.format(504), "income per person": REVENUE}, retrieved_at=date.today().isoformat(),
        data_through=PERIOD, update_cadence="Yearly, about two years behind",
        covers="State and local taxes in all 50 states for the year ending June 2023, per person and per $1,000 of income, and Washington's taxes by kind.",
        leaves_out="Federal taxes. Who pays: the totals mix households, businesses and visitors. Tax changes after June 2023.")
    folder = contract.write_source(source, measures, figures, [dict(id="wa", kind="state", name="Washington", county="")], [])
    check("contract", contract.problems([contract.read_source(folder)]), [])
    print(len(figures), "figures;", {k: round(v / 1e6) for k, v in kinds.items()}, round(total / 1e9, 1))


if __name__ == "__main__":
    main()
