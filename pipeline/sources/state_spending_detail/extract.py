"""What the state's spending went to, by agency and by type.

Two Fiscal WA reports. The first is the same export as outlook_actual_spending in state_history, with the agency lines
that source adds up. The second splits all operating money, federal included, into pay, contracts, grants and so on.
"""
import sys
import time
from datetime import date
from decimal import Decimal
from pathlib import Path
from urllib.parse import urlencode, urljoin
from urllib.request import Request

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
sys.path.insert(0, str(HERE.parent / "state_history"))
from state_operating_budget.fiscal import CLIENT, check, contract, figure
import extract_revenue as viewer
import extract as history

SID = HERE.name
BY_TYPE = "https://fiscal.wa.gov/Spending/SpendHistSOFStatewide.aspx"
TYPES = {
    "Salaries and Wages": "Pay",
    "Employee Benefits": "Benefits for employees",
    "Professional Service Contracts": "Professional contracts",
    "Goods and Other Services": "Goods and other services",
    "Travel": "Travel",
    "Capital Outlays": "Equipment and other capital",
    "Interagency/Fund Transfers": "Transfers between agencies and funds",
    "Grants, Benefits & Client Services": "Grants, benefits and services for people",
    "Debt Service": "Debt payments",
    "Interagency Reimbursements": "Reimbursements between agencies",
    "Intra-Agency Reimbursements": "Reimbursements within agencies",
    "Cost of Goods Sold": "Cost of goods sold",
    "Total Objects": "",
}
BIENNIA = ["2013-15", "2015-17", "2017-19", "2019-21", "2021-23", "2023-25"]


def export(url, choice):
    """The report server is slow. Ask for one report at a time and try again if it stops answering."""
    for attempt in range(4):
        try:
            opener = viewer.make_opener()

            def get(address, data=None):
                with opener.open(Request(address, data, {"User-Agent": CLIENT}), timeout=60) as response:
                    return response.geturl(), response.read()

            address, raw = get(url)
            form, fields = viewer.parse_report_form(raw.decode())
            field = next(f for f in fields if any(o.text.strip() == choice for o in f.options))
            form[field.name] = next(o.value for o in field.options if o.text.strip() == choice)
            form.update(__EVENTTARGET=field.name, __EVENTARGUMENT="")
            _, raw = get(address, urlencode(form).encode())
            return get(urljoin(address, viewer.report_export_base(raw.decode())) + "EXCELOPENXML")[1]
        except TimeoutError:
            time.sleep(5 * (attempt + 1))
    raise TimeoutError(url)


def agencies():
    count = history.FUNDS["outlook_actual_spending"][1]
    rows = history.xlsx(history.fiscal_export("outlook_actual_spending"), "SpendHistFund", count)
    check("fiscal years", rows[13][5:17], [f"FY {y}" for y in range(2014, 2026)])
    starts = [i for i, r in enumerate(rows) if len(r) > 16 and r[4] in history.AREAS]
    seen = set()
    for start, stop in zip(starts, starts[1:]):
        area = history.AREAS[rows[start][4]]
        for line in rows[start + 1:stop]:
            name = " ".join(line[4].split())
            if name in seen:
                name = f"{name} ({area})"
            check("agency listed once", name in seen, False)
            seen.add(name)
            for column in range(5, 17):
                amount = (Decimal(line[column]) * 1000).quantize(Decimal(".01"))
                if amount:
                    yield figure("outlook_agency_spending", f"FY{2014 + column - 5}", amount, name)


def types():
    rows = [[c for c in r if c not in ("", None)] for r in viewer.parse_xlsx_rows(export(BY_TYPE, "Operating"), 200)]
    rows = [r for r in rows if r]
    check("biennia", next(r for r in rows if r[0] == "2013-15"), BIENNIA)
    found = {r[0]: r[1:] for r in rows if r[0] in TYPES}
    check("types of spending", set(found), set(TYPES))
    for j, period in enumerate(BIENNIA):
        amounts = {name: Decimal(found[name][j]) for name in TYPES}
        total = amounts.pop("Total Objects")
        if abs(sum(amounts.values()) - total) > 1:
            raise ValueError(f"{period}: the types do not add up to the total")
        for name, amount in [*amounts.items(), ("Total Objects", total)]:
            if amount:
                yield figure("state_spending_by_type", period, (amount * 1000).quantize(Decimal(".01")), TYPES[name])


def main():
    rows = [*agencies(), *types()]
    printed = {r["period"]: r["value"] for r in contract.read_source(HERE.parent / "state_history")["figures"]
               if r["measure_id"] == "outlook_actual_spending" and not r["category"]}
    for year in range(2014, 2026):
        period = f"FY{year}"
        parts = sum(r["value"] for r in rows if r["measure_id"] == "outlook_agency_spending" and r["period"] == period)
        if abs(float(parts) - float(printed[period])) > 100:
            raise ValueError(f"{period}: the agencies do not add up to state_history")
    total = {r["period"]: r["value"] for r in rows if r["measure_id"] == "state_spending_by_type" and not r["category"]}
    check("2023-25 total", round(total["2023-25"] / 1000000), 150604)
    measures = [
        dict(id="outlook_agency_spending", source_id=SID, label="Spending from the state's main accounts, by agency",
             definition="Fiscal WA Funds Subject to Outlook (NGF-O). Operating and capital, including transportation. Some large agencies are "
                        "split into programs. Names are the state's own short forms. Earlier years can be recast to today's agencies. "
                        "The lines add up to outlook_actual_spending. Do not add the two.", unit="usd", basis="filed_actual"),
        dict(id="state_spending_by_type", source_id=SID, label="State operating spending by type",
             definition="Fiscal WA Staff/Objects/Funds History. All operating money for two years, including federal money, tuition and the "
                        "University of Washington's hospitals. Wider than the main accounts. Grants, benefits and services for people includes "
                        "payments to school districts, health plans, care providers, local governments and families.", unit="usd", basis="filed_actual"),
    ]
    source = dict(
        id=SID, title="Washington spending by agency and by type",
        publisher="Washington Legislature (LEAP) and Office of Financial Management",
        url="https://fiscal.wa.gov/Spending/SpendHistFundStatewide.aspx", by_type_url=BY_TYPE,
        glossary="https://fiscal.wa.gov/HelpAndSupport/Glossary.aspx",
        retrieved_at=date.today().isoformat(), data_through="2025-06", update_cadence="Yearly actuals, revised by reporting agencies",
        covers="Yearly spending from the main accounts by agency since 2014, and all operating spending by type for each two-year budget since 2013-15.",
        leaves_out="Enacted budgets. The report by type cannot be limited to the main accounts. School districts' own staff are inside the grants "
                   "line, because the state pays the districts and the districts pay the staff.")
    gov = [dict(id="wa", kind="state", name="Washington", county="")]
    folder = contract.write_source(source, measures, rows, gov, [])
    check("contract", contract.problems([contract.read_source(folder)]), [])
    print(SID, len(rows), "rows")


if __name__ == "__main__":
    main()
