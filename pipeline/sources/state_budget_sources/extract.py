"""Where the money in the two-year operating budget comes from.

Fiscal WA's public budget data gives every line of the revised 2025-27 budget with the account that pays for it.
We put those accounts into a few groups a reader can follow, and add up federal money by agency. The state forecast
council supplies the taxes expected in the same two years, because a budget lists accounts and not taxes.
"""
import hashlib
import importlib.util
import sys
from collections import defaultdict
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from state_operating_budget.fiscal import Budget, PUBLISHER, check, contract, figure, measure, parallel, save

ID = HERE.name
PERIOD = "2025-27"
TABLES = dict(f="Operating_Funding", v="Operating_VersionInfo", c="ComboFundBridge")
ENACTED = {"v.Title35": ["Enacted"], "f.Biennium": [PERIOD], "v.SessionType": ["S1"]}

# Account and kind of money. 1 is state money. The federal kinds are named in Fiscal WA's own list of accounts.
MAIN = {("001", "1"): 74_124_509, ("08A", "1"): 3_964_863, ("17F", "1"): 412_153, ("24J", "1"): 1_702_459}
MEDICAID = "C"
FEDERAL = {"0": "Fed Grnt", "2": "Federal", "A": "Fam Supt", "C": "Medicaid", "D": "TANF", "H": "ARPA"}
COLLEGES = {"143", "145", "148", "149", "443", "505"}
NAMED = {
    ("001", "7"): "Local and private money in the General Fund",
    ("16W", "1"): "Fees hospitals pay toward Medicaid",
    ("577", "6"): "Lottery sales",
    ("547", "6"): "Fund for claims against the state",
}
MAIN_NAME, MEDICAID_NAME, FEDERAL_NAME = "State main account", "Federal money for Medicaid", "Other federal money"
COLLEGE_NAME, REST = "Colleges' own money", "Other money set aside for one use"

# November 2026 forecast, Table 3.9, millions of dollars. The value is the column for all of 2025-27.
TAXES = {
    "Retail sales**": "Sales tax", "Use**": "Use tax", "Business & occupation": "Business and occupation tax",
    "Property (state school levy)": "State property tax", "Real estate excise***": "Tax on real estate sales",
    "Insurance premiums": "Insurance premium tax", "Total Taxes": "All taxes",
}
# The governor's book, page 79. Transcribed. It is an estimate by his office for the next two-year budget.
FEDERAL_LOSS = 2_360_000_000


def load_outlook():
    spec = importlib.util.spec_from_file_location("state_outlook_extract", HERE.parent / "state_outlook" / "extract.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def group(account, kind):
    if (account, kind) in MAIN:
        return MAIN_NAME
    if kind in FEDERAL:
        return MEDICAID_NAME if kind == MEDICAID else FEDERAL_NAME
    if account in COLLEGES:
        return COLLEGE_NAME
    return NAMED.get((account, kind), REST)


def budget_rows():
    model = Budget("operatingsummarygraphicprior", "BudOpSummaryBudgetVersionsPrior")
    everything, main = ({**ENACTED, "c.Title35": [view]} for view in ("Total Budgeted", "Outlook Funds (NGF-O)"))
    return parallel(
        lambda: model.rows(TABLES, ["f.Fund", "f.AppropType"], ["Amount"], everything),
        lambda: model.rows(TABLES, ["f.Fund", "f.AppropType"], ["Amount"], main),
        lambda: model.rows(dict(**TABLES, a="Titles_Agency"), ["a.Title50", "f.Fund", "f.AppropType"], ["Amount"], everything),
        lambda: model.rows(dict(**TABLES, g="Operating_ActiveFunds"), ["g.Fund", "g.AppropType", "g.Title50"], ["Amount"], everything))


def main():
    accounts, main_account, agencies, names = budget_rows()
    # The same totals as the 2026 Legislative Budget Notes, page 2 and the statewide operating table.
    check("all money", (sum(r[2] for r in accounts), sum(r[3] for r in agencies)), (157_299_314, 157_299_314))
    check("main account", {(a, k): v for a, k, v in main_account}, MAIN)
    kinds = {k: name.split(" - ")[1] for a, k, name, _ in names if a == "001" and k in FEDERAL}
    check("names of the federal kinds", kinds, FEDERAL)
    check("kinds of money", {k for _, k, _ in accounts} - set(FEDERAL), {"1", "6", "7"})
    titles = {(a, k): name for a, k, name, _ in names}
    check("college accounts", all(titles[a, "6"].startswith(("Inst of Hi Ed", "University of Washington Hospital")) for a in COLLEGES), True)

    sources, federal, medicaid = defaultdict(int), defaultdict(int), defaultdict(int)
    for account, kind, value in accounts:
        sources[group(account, kind)] += value
    for agency, _, kind, value in agencies:
        if kind in FEDERAL:
            federal[agency] += value
        if kind == MEDICAID:
            medicaid[agency] += value
    check("federal money both ways", sum(federal.values()), sources[MEDICAID_NAME] + sources[FEDERAL_NAME])
    check("Medicaid both ways", sum(medicaid.values()), sources[MEDICAID_NAME])
    check("sources", dict(sources), {
        MAIN_NAME: 80_203_984, MEDICAID_NAME: 33_383_638, FEDERAL_NAME: 12_609_987, COLLEGE_NAME: 12_841_156,
        "Local and private money in the General Fund": 2_212_327, "Fees hospitals pay toward Medicaid": 1_832_346,
        "Lottery sales": 1_305_866, "Fund for claims against the state": 1_133_981, REST: 11_776_029})

    outlook = load_outlook()
    cells, _ = outlook.table(outlook.load_document("quarterly"), "Table 3.9", 412)
    check("tax table", (cells[1], cells[3], cells[20:23]),
          ("November 2026 General Fund-State forecast detail", "(Millions of Dollars)", ["2026", "2027", "Biennium"]))
    taxes = {name: outlook.dollars(cells[cells.index(label) + 6]) for label, name in TAXES.items()}
    check("all taxes", taxes.pop("All taxes"), 68_190_300_000)
    url, pages, digest = outlook.DOCUMENTS["highlights"]
    check(f"review the {pages}-page governor's book", hashlib.sha256(outlook.fetch(url)).hexdigest(), digest)

    scope = "Revised 2025-27 operating budget, enacted April 1, 2026. Excludes the separate transportation and capital budgets."
    measures = [
        measure(ID, "operating_by_source", "Operating budget by where the money comes from",
                f"{scope} Accounts grouped by us from Fiscal WA's account list. The main account is the four funds subject to the "
                "budget outlook (NGF-O). Federal money is the federal part of every account. It leaves out research grants that "
                "colleges receive directly, which are in the colleges' own money with tuition and hospital patients."),
        measure(ID, "operating_federal_by_agency", "Federal money in the operating budget, by agency", f"{scope} Part of operating_by_source."),
        measure(ID, "operating_medicaid_by_agency", "Federal money for Medicaid in the operating budget, by agency", f"{scope} Part of operating_federal_by_agency."),
        measure(ID, "main_account_tax_forecast", "Taxes expected in the General Fund",
                "Economic and Revenue Forecast Council, November 2026, Table 3.9, General Fund-State, cash, all of 2025-27. "
                "Leaves out taxes that go to the other three funds in the main account.", "forecast"),
        measure(ID, "governor_federal_loss", "Federal money the governor's office expects the state to lose",
                "Governor's Proposed 2027-29 Budget and Policy Highlights, December 2026, page 79. An estimate by the governor's office, "
                "across health care, natural resources and housing. Not limited to money in the state budget.", "forecast"),
    ]
    figures = [figure("operating_by_source", PERIOD, 157_299_314_000)]
    figures += [figure("operating_by_source", PERIOD, value * 1000, name) for name, value in sources.items()]
    figures.append(figure("operating_federal_by_agency", PERIOD, sum(federal.values()) * 1000))
    figures += [figure("operating_federal_by_agency", PERIOD, value * 1000, name) for name, value in federal.items() if value]
    figures.append(figure("operating_medicaid_by_agency", PERIOD, sources[MEDICAID_NAME] * 1000))
    figures += [figure("operating_medicaid_by_agency", PERIOD, value * 1000, name) for name, value in medicaid.items() if value]
    figures += [figure("main_account_tax_forecast", PERIOD, value, name, status="provisional") for name, value in taxes.items()]
    figures.append(figure("main_account_tax_forecast", PERIOD, 68_190_300_000, status="provisional"))
    figures.append(figure("governor_federal_loss", "2027-29", FEDERAL_LOSS, status="provisional"))
    save(dict(id=ID, title="Where the state's operating budget gets its money", publisher=PUBLISHER,
              url="https://fiscal.wa.gov/statebudgets/operatingsummarygraphicprior.aspx",
              tax_forecast_url=outlook.DOCUMENTS["quarterly"][0], federal_loss_url=url + "#page=79",
              data_through="2026-12-18", update_cadence="At budget enactment, and quarterly for the tax forecast",
              covers="The revised 2025-27 operating budget by the account that pays for it, federal money by agency, and the taxes "
                     "forecast for the same two years.",
              leaves_out="Money already received or spent. The transportation and capital budgets. A budget names accounts, not taxes, so the "
                         "tax amounts come from the forecast and do not add up to the main account's spending, which also uses money left "
                         "from earlier years and money moved from other accounts."), measures, figures)
    check("contract", contract.problems([contract.read_source(HERE)]),
          [f"{ID}: 1 unknown governments, e.g. ['wa']"])


if __name__ == "__main__":
    main()
