"""Who works for the state, which agencies hire contractors, and what three big agencies spend by program.

Every number is from Fiscal WA's report pages, the same place as state_spending_detail. The site is slow, so ask for one
report at a time. The run takes a few minutes.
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
from state_operating_budget.fiscal import CLIENT, check, contract
import extract_revenue as viewer

SID = HERE.name
SITE = "https://fiscal.wa.gov/"
STAFF, STAFF_PROGRAM = "Staffing/StaffHistory.aspx", "Staffing/StaffHistoryByAgency.aspx"
CONTRACTS, PROGRAMS = "Spending/SpendHistObjectStatewide.aspx", "Spending/SpendHistFundAgency.aspx"
MAIN = "Funds Subject to Outlook (NGF-O)"
YEARS = [f"FY {y}" for y in range(2014, 2026)]
TWICE = {
    "Children, Youth, and Families": ["Children and Families Services", "Early Learning", "Juvenile Rehabilitation", "Program Support"],
    "WA State Health Care Authority": ["Administration", "Mental Health", "Alcohol And Substance Abuse", "Medical Assistance", "Information Technology",
                                       "Public Emp Benefits Administration", "School Employees Benefit Board"],
}
BIENNIA = ["2013-15", "2015-17", "2017-19", "2019-21", "2021-23", "2023-25"]
# Headings in the statewide reports, in order. Each total comes before the agencies it covers.
AREAS = ["Legislative", "Judicial", "Governmental Operations", "Other Human Services", "DSHS", "Natural Resources", "Transportation",
         "Public Schools", "Higher Education", "Other Education", "Special Appropriations"]


def export(page, *choices):
    """Pick each option in turn, as a person would, then take the spreadsheet."""
    for attempt in range(4):
        try:
            opener = viewer.make_opener()

            def get(address, data=None):
                with opener.open(Request(address, data, {"User-Agent": CLIENT}), timeout=90) as response:
                    return response.geturl(), response.read()

            address, raw = get(SITE + page)
            for choice in choices:
                form, fields = viewer.parse_report_form(raw.decode())
                field = next(f for f in fields if any(o.text.strip() == choice for o in f.options))
                form[field.name] = next(o.value for o in field.options if o.text.strip() == choice)
                form.update(__EVENTTARGET=field.name, __EVENTARGUMENT="")
                _, raw = get(address, urlencode(form).encode())
            _, raw = get(urljoin(address, viewer.report_export_base(raw.decode())) + "EXCELOPENXML")
            rows = [[c for c in r if c not in ("", None)] for r in viewer.parse_xlsx_rows(raw, 400)]
            return [r for r in rows if r]
        except TimeoutError:
            time.sleep(5 * (attempt + 1))
    raise TimeoutError(page)


def table(rows, first):
    """The header and the lines under it. Final columns come first, then enacted budgets, which we leave out."""
    header = next(r[r.index(first):] for r in rows if first in r)
    lines = [(" ".join(r[0].split()), [Decimal(c) for c in r[1:]]) for r in rows if len(r) == len(header) + 1 and r[0] != "Program Title"]
    return header, lines


def statewide(rows, periods):
    """Agency lines from a statewide report, checked against every printed subtotal and the total."""
    header, lines = table(rows, periods[0])
    check("periods", header[:len(periods)], periods)
    check("headings", [n for n, _ in lines if n in AREAS], [a for a in AREAS if any(n == a for n, _ in lines)])
    total = dict(lines)["Total"]
    area, sums, found = None, {}, {}
    for name, values in lines:
        if name in AREAS:
            area = name
            sums[area] = (values, [Decimal(0)] * len(values))
        elif name != "Total":
            label = name if name not in found else f"{name} ({area})"
            check("agency listed once", label in found, False)
            found[label] = values
            sums[area] = (sums[area][0], [a + b for a, b in zip(sums[area][1], values)])
    for name, (printed, added) in sums.items():
        for j in range(len(periods)):
            if abs(printed[j] - added[j]) > 1:
                raise ValueError(f"{name} {periods[j]}: agencies add up to {added[j]}, printed {printed[j]}")
    return found, total


def programs(rows, periods, last):
    header, lines = table(rows, periods[0])
    check("periods", header[:len(periods)], periods)
    lines = dict(lines)
    total = lines.pop(last)
    for j, period in enumerate(periods):
        if abs(sum(v[j] for v in lines.values()) - total[j]) > 1:
            raise ValueError(f"{period}: programs do not add up")
    return lines, total


def main():
    rows = []

    def add(measure, period, value, category):
        if value:
            rows.append(dict(government_id="wa", measure_id=measure, category=category, value=value, status="final", data_through="",
                             period_type="fiscal_year" if period.startswith("FY") else "biennium", period=period.replace("FY ", "FY")))

    history = contract.read_source(HERE.parent / "state_history")["figures"]
    detail = contract.read_source(HERE.parent / "state_spending_detail")["figures"]

    staff, total = statewide(export(STAFF, "Fiscal Year"), YEARS)
    printed = {r["period"]: float(r["value"]) for r in history if r["measure_id"] == "state_fte" and not r["category"]}
    for j, year in enumerate(YEARS):
        # OFM's yearly report is a separate count of the same jobs. The two have never been more than 1% apart.
        if abs(float(total[j]) / printed[year.replace(" ", "")] - 1) > 0.01:
            raise ValueError(f"{year}: staff do not match the state's financial report")
        add("state_staff_by_agency", year, total[j], "")
        for name, values in staff.items():
            add("state_staff_by_agency", year, values[j], name)

    university, total = programs(export(STAFF_PROGRAM, "University of Washington"), BIENNIA, "Agency Total")
    for j, period in enumerate(BIENNIA):
        years = [staff["University of Washington"][YEARS.index(f"FY {int(period[:4]) + k}")] for k in (1, 2)]
        if abs(sum(years) / 2 - total[j]) > 1:
            raise ValueError(f"{period}: the university's programs do not match its yearly staff")
        for name, values in [*university.items(), ("", total)]:
            add("university_staff_by_program", period, values[j], name)

    contracts, total = statewide(export(CONTRACTS, "Operating", "Professional Service Contracts"), BIENNIA)
    # This report lists two agencies and then their programs, and its total counts both. Keep the agencies.
    for programs_of in TWICE.values():
        for name in programs_of:
            total = [t - v for t, v in zip(total, contracts.pop(name))]
    printed = {r["period"]: float(r["value"]) for r in detail if r["measure_id"] == "state_spending_by_type" and r["category"] == "Professional contracts"}
    for j, period in enumerate(BIENNIA):
        if abs(float(total[j]) * 1000 - printed[period]) > 2000:
            raise ValueError(f"{period}: contracts do not match state_spending_detail")
        for name, values in [*contracts.items(), ("", total)]:
            add("professional_contracts_by_agency", period, (values[j] * 1000).quantize(Decimal(".01")), name)

    yearly = {(r["category"], r["period"]): float(r["value"]) for r in detail if r["measure_id"] == "outlook_agency_spending"}
    for agency, short, funds, measure in (
            ("Children, Youth, and Families", "Children, Youth, and Families", MAIN, "main_account_programs"),
            ("Health Care Authority", "WA State Health Care Authority", MAIN, "main_account_programs"),
            ("Children, Youth, and Families", "Children, Youth, and Families", "Total Budgeted (TOT-B)", "all_funds_programs")):
        found, total = programs(export(PROGRAMS, funds, agency, "Fiscal Year"), YEARS, "Total")
        for j, year in enumerate(YEARS):
            if measure == "main_account_programs" and abs(float(total[j]) * 1000 - yearly[short, year.replace(" ", "")]) > 2000:
                raise ValueError(f"{agency} {year}: programs do not match state_spending_detail")
            for name, values in found.items():
                add(measure, year, (values[j] * 1000).quantize(Decimal(".01")), f"{agency} / {name}")

    measures = [
        dict(id="state_staff_by_agency", source_id=SID, label="State jobs by agency", unit="fte", basis="count",
             definition="Fiscal WA Staff History, operating and capital. Annual paid hours in full-time jobs, whatever money pays for them. Some large "
                        "agencies are split into programs. Includes state universities and their hospitals. Leaves out school district staff. Close to "
                        "state_fte in state_history, which comes from another report and can differ by up to 1%."),
        dict(id="university_staff_by_program", source_id=SID, label="University of Washington jobs by program", unit="fte", basis="count",
             definition="Fiscal WA Staff History by Agency. Yearly average for each two-year budget. The university changed accounting systems in mid-2023 and "
                        "sorted its staff into programs differently from then on, so compare 2023-25 with earlier years only for the total and with care for hospitals."),
        dict(id="professional_contracts_by_agency", source_id=SID, label="Professional contracts by agency", unit="usd", basis="filed_actual",
             definition="Fiscal WA Expenditure History by Object, Professional Service Contracts, operating money for two years. Consultants and other experts hired "
                        "for a set task. Adds up to professional contracts in state_spending_by_type. The University of Washington changed accounting systems in mid-2023, so its 2023-25 amount may not be comparable."),
        dict(id="main_account_programs", source_id=SID, label="Main account spending by program", unit="usd", basis="filed_actual",
             definition="Fiscal WA Expenditure History by Agency, Funds Subject to Outlook (NGF-O), operating and capital. Agency and program. The programs of an "
                        "agency add up to outlook_agency_spending."),
        dict(id="all_funds_programs", source_id=SID, label="Children's department spending by program, all money", unit="usd", basis="filed_actual",
             definition="Fiscal WA Expenditure History by Agency, Total Budgeted (TOT-B), operating and capital. Includes federal money."),
    ]
    source = dict(
        id=SID, title="Washington state jobs, contracts and programs by agency",
        publisher="Washington Legislature (LEAP) and Office of Financial Management", url=SITE + STAFF,
        reports={"staff": SITE + STAFF, "university staff": SITE + STAFF_PROGRAM, "contracts": SITE + CONTRACTS, "programs": SITE + PROGRAMS},
        object_definitions=SITE + "Spending/ObjectSubObjectDefinitions.pdf",
        retrieved_at=date.today().isoformat(), data_through="2025-06", update_cadence="Yearly actuals, revised by reporting agencies",
        covers="Full-time jobs by agency each year since 2014, professional contracts by agency for each two-year budget since 2013-15, and yearly "
               "spending by program for the children's department and the Health Care Authority.",
        leaves_out="Enacted budgets, which can plan for fewer jobs than agencies end up filling. Who the contractors were. Programs of other agencies.")
    folder = contract.write_source(source, measures, rows, [dict(id="wa", kind="state", name="Washington", county="")], [])
    check("contract", contract.problems([contract.read_source(folder)]), [])
    print(SID, len(rows), "rows")


if __name__ == "__main__":
    main()
