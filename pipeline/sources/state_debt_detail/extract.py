"""What the state borrowed for, last year's new borrowing, and what it owes besides debt.

Needs pdftotext and SSL_CERT_FILE. Three kinds of official documents: the State Treasurer's 2026 Debt and Credit
Analysis, the Treasurer's summary of each bond sale, and the state's annual financial report for the year that ended in
June 2026. Every table is checked against its printed total. The amounts in the Treasurer's tables are what is left to
repay (principal). The annual report's total debt also counts bond premiums and leases, so it is larger.
"""
import re
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from state_operating_budget.fiscal import check, contract, fetch

SID = HERE.name
TREASURER = "https://tre.wa.gov/sites/default/files/"
ANALYSIS = TREASURER + "2026-01/Debt%20and%20Credit%20Analysis%20-%20FY%202026%20-%20Web%20-%20vFinal_0.pdf"
REPORT = "https://ofm.wa.gov/wp-content/uploads/2026/12/2026_ACFR_State_of_Washington.pdf"
SALES = {s: f"{TREASURER}{month}/{s}_-_bond_sale_summary_-_final.pdf" for month, names in {
    "2025-08": ("2026a", "2026b", "2026t"), "2026-02": ("2026c", "2026d", "2026t-2"), "2026-06": ("2026e", "2026f", "2026t-3"),
}.items() for s in names}

USES = {
    "Various Purpose GO Bonds (Capital Budget)": "Buildings, land and other projects",
    "MVFT GO Bonds": "Roads, bridges and ferries",
    "MVFT/VRF GO Bonds": "Roads, bridges and ferries",
    "Triple Pledge Bonds": "Roads, bridges and ferries",
    "GARVEE Bonds": "Roads, bridges and ferries",
    "TIFIA Loan": "Roads, bridges and ferries",
    "COPs -- State": "Equipment and offices bought over time",
    "COPs -- LOCAL": "Equipment and offices bought over time",
    "63-20 Lease Revenue Bonds": "Equipment and offices bought over time",
}
AREAS = {
    "Governmental Operations": "Housing, local projects and state offices",
    "Human Services": "Health and human services",
    "Natural Resources": "Natural resources and parks",
    "Higher Education": "Colleges and universities",
    "K-12 Education": "Public schools",
}
# Premiums on bonds and on certificates, first for general government and then for business activities, in thousands.
PREMIUMS = [r"Plus: Unamortized premiums on bonds sold", r"Plus: Unamortized premiums on COPs sold"]


def words(raw, *how):
    return subprocess.run(["pdftotext", *how, "-", "-"], input=raw, capture_output=True, check=True).stdout.decode()


def pdf(url):
    """The text as laid out on the page, for tables, and in reading order on one line, for sentences."""
    raw = fetch(url)
    return words(raw, "-layout"), re.sub(r"\s+", " ", words(raw))


def numbers(text):
    return [0 if n == "--" else float(n.replace(",", "")) for n in re.findall(r"\$?\s*(--|\d[\d,]*(?:\.\d+)?)", text)]


def row(text, label, count):
    line = re.search(rf"^\s*{re.escape(label)}\*?\s+(.*)$", text, re.M)
    found = numbers(line[1])
    check(f"{label} columns", len(found), count)
    return found


def one(text, pattern):
    found = set(re.findall(pattern, text))
    check(pattern, len(found), 1)
    return float(found.pop().replace(",", ""))


def main():
    with ThreadPoolExecutor(6) as pool:
        texts = dict(zip(["analysis", "report", *SALES], pool.map(pdf, [ANALYSIS, REPORT, *SALES.values()])))
    (analysis, analysis_words), (report, report_words), rows = texts["analysis"], texts["report"], []

    def add(measure, period, value, category="", period_type="fiscal_year"):
        rows.append(dict(government_id="wa", measure_id=measure, category=category, period_type=period_type, period=period,
                         value=round(value), status="final", data_through=""))

    table = analysis[analysis.index("Figure 2.2. Outstanding Debt"):][:4500]
    parts = {label: row(table, label, 5) for label in USES}
    printed = row(table, "Total Outstanding", 5)
    for i, year in enumerate(range(2021, 2026)):
        if abs(sum(p[i] for p in parts.values()) - printed[i]) > 2:
            raise ValueError(f"{year}: the kinds of debt do not add up to the printed total")
        for use in dict.fromkeys(USES.values()):
            add("debt_principal_by_use", f"FY{year}", 1e6 * sum(p[i] for label, p in parts.items() if USES[label] == use), use)
        add("debt_principal_by_use", f"FY{year}", 1e6 * printed[i])
    check("principal in June 2025", printed[4], 24055)

    table = analysis[analysis.index("Figure 5.1. New Capital Budget"):][:2600]
    parts = {label: row(table, label, 6) for label in AREAS}
    printed = [float(n.replace(",", "")) for n in re.findall(r"^\s*Bond Appropriations\s+\$.*$", table, re.M)[0].replace("$", "").split()[2:]]
    for i, years in enumerate(("2015-17", "2017-19", "2019-21", "2021-23", "2023-25", "2025-27")):
        if abs(sum(p[i] for p in parts.values()) - printed[i]) > 2:
            raise ValueError(f"{years}: the areas do not add up to the printed total")
        for label, amounts in parts.items():
            add("debt_bonds_approved", years, 1e6 * amounts[i], AREAS[label], "biennium")
        add("debt_bonds_approved", years, 1e6 * printed[i], "", "biennium")

    check("June 2025 school bonds", "total principal outstanding of $15.1 billion" in analysis_words, True)
    add("school_bonds_guaranteed", "FY2025", 1e9 * row(analysis, "Guaranteed principal amount outstanding", 5)[4])
    check("share of revenue", "In FY 2025, VP GO debt service was equal to 4.55% of the Operating Budget’s GSRs" in analysis_words, True)
    check("highest share", "hit a highwater mark of 7.88% in FY 2002" in analysis_words, True)
    for year, share in ((2002, 7.88), (2025, 4.55)):
        rows.append(dict(government_id="wa", measure_id="debt_share_of_revenue", category="", period_type="fiscal_year", period=f"FY{year}",
                         value=share, status="final", data_through=""))

    # New borrowing in the year that ended in June 2026, by the day the money arrived.
    new = {}
    for name in SALES:
        amount = one(texts[name][0], r"Total Resized Par Amount\s+\$([\d,]+)")
        day = datetime.strptime(re.search(r"Delivery Date\s+([\d/]+)", texts[name][0])[1], "%m/%d/%Y")
        new[day] = new.get(day, 0) + amount
    check("days the money arrived", [d.strftime("%Y-%m-%d") for d in sorted(new)], ["2025-08-14", "2026-02-24", "2026-06-25"])
    issued = re.search(r"General obligation \(GO\) bonds\s+\$?\s*22,407,430\s+\$?\s*([\d,]+)", report)
    issued = 1000 * float(issued[1].replace(",", ""))
    # The report prints the four refinancings to the nearest $0.1 million, on two-column pages.
    for amount in ("$538.2", "$225.8 million", "$548.7 million", "$241.9"):
        check(f"refinancing of {amount}", amount in report, True)
    refinanced = 1e6 * (538.2 + 225.8 + 548.7 + 241.9)
    if abs(sum(new.values()) + refinanced - issued) > 3e5:
        raise ValueError(f"new borrowing {sum(new.values()):,.0f} plus refinancing {refinanced:,.0f} is not the {issued:,.0f} in the annual report")
    for day, amount in new.items():
        add("debt_new_bonds", "FY2026", amount, day.strftime("%B %Y"))
    add("debt_new_bonds", "FY2026", sum(new.values()))

    # The annual report. Amounts in its tables are in thousands.
    premiums = [1000 * float(line.replace(",", "")) for p in PREMIUMS
                for line in re.findall(rf"{p}\s+[\d,]+\s+[\d,]+\s+[\d,]+\s+([\d,]+)", report)]
    check("premiums", premiums, [3740917000, 156277000, 23149000, 22211000])
    add("debt_premiums", "FY2026", sum(premiums))
    waiting = one(report_words, r"authorized \$([\d.]+) billion general obligation")
    check("approved, not sold", waiting, 15.32)
    add("debt_approved_not_borrowed", "FY2026", 1e9 * waiting)
    room = one(report, r"Remaining state general obligation debt capacity \(3\)\s+\$ ([\d,]+)")
    check("room under the limit", room, 12048)
    add("debt_room", "FY2025", 1e6 * room)
    block = report[report.index("Schedule of Changes in Total OPEB Liability and Related Ratios\nMeasurement Date"):]
    ending = numbers(re.search(r"Total OPEB Liability--Ending\s+(.*)", block)[1])
    paid = [float(n.replace(",", "")) for n in re.findall(r"\(([\d,]+)\)", re.search(r"Benefit payments\s+(.*)", block)[1])]
    check("retiree health", (ending[0], paid[0]), (3801477, 115314))
    for i, year in enumerate((2025, 2024, 2023, 2022)):
        add("retiree_health_owed", f"FY{year}", 1000 * ending[i])
        add("retiree_health_paid", f"FY{year}", 1000 * paid[i])
    claims = re.search(r"Claims and judgments payable\s+([\d,]+)\s+([\d,]+)\s+([\d,]+)\s+([\d,]+)", report)
    check("legal claims", claims[4], "4,814,074")
    add("legal_claims_owed", "FY2026", 4814074000)
    check("injured workers", "include $31.72 billion for supplemental pension cost of living adjustments (COLAs) that by statute are not to be fully funded" in report_words, True)
    add("injured_worker_raises_owed", "FY2026", 31.72e9)

    same = "State Treasurer, 2026 Debt and Credit Analysis, "
    annual = "Annual financial report for the year ended June 30, 2026, "
    measures = [dict(id=i, label=label, basis=basis, unit=unit, definition=text, source_id=SID) for i, label, basis, unit, text in (
        ("debt_principal_by_use", "What the state borrowed for, still to be repaid", "filed_actual", "usd",
         same + "Figure 2.2. Principal on June 30. Leaves out bonds that colleges repay from their own income, bond premiums, office leases and software. Do not add years, and do not compare with debt_total."),
        ("debt_bonds_approved", "Bonds approved for the capital budget, by what they pay for", "enacted_budget", "usd",
         same + "Figure 5.1. New appropriations paid with bonds, by two-year budget. Approved, not yet spent or borrowed. Roads are not included. Local projects such as housing, clinics and water systems are in the first group."),
        ("debt_share_of_revenue", "Payments on capital budget bonds as a share of general state revenue", "context", "percent",
         same + "pages 5 and 20. Bonds repaid from the main account only. 2002 was the highest year."),
        ("school_bonds_guaranteed", "School district bonds the state guarantees", "context", "usd",
         same + "Figure 10.2. Principal on June 30. The districts owe this. It is not state debt."),
        ("debt_new_bonds", "New state bonds by the month the money arrived", "filed_actual", "usd",
         "State Treasurer's bond sale summaries, final amounts by delivery date. Leaves out refinancing. New bonds plus refinancing match the general obligation bonds issued in Note 7.G of the annual report."),
        ("debt_premiums", "Bond premiums counted in state debt", "filed_actual", "usd",
         annual + "Note 7.G. What lenders paid above the face value of bonds and certificates in return for higher interest. Part of debt_total."),
        ("debt_approved_not_borrowed", "Bonds lawmakers approved that the state has not sold", "filed_actual", "usd",
         annual + "Note 7.A. General obligation bonds authorized but unissued on June 30."),
        ("debt_room", "Room left under the debt limit, as new bonds", "forecast", "usd",
         annual + "Schedule 11, from the Treasurer's December 12, 2025 certification. The most the state could have borrowed under the limit on June 30, 2025, if it borrowed all at once. Later borrowing is not counted."),
        ("retiree_health_owed", "Cost of future help with retirees' health insurance", "filed_actual", "usd",
         annual + "schedule of changes in total OPEB liability, by measurement date. An estimate in today's dollars. Nothing is set aside, and the Legislature can change the benefit."),
        ("retiree_health_paid", "Paid toward retirees' health insurance", "filed_actual", "usd", annual + "same schedule, benefit payments in the year before the measurement date."),
        ("legal_claims_owed", "Estimated cost of claims against the state", "filed_actual", "usd",
         annual + "Note 7.G, claims and judgments payable, governmental activities. An estimate that includes claims not yet filed."),
        ("injured_worker_raises_owed", "Future cost of living raises for injured workers, not set aside", "filed_actual", "usd",
         annual + "Note 7.E. By law these are paid from premiums as they come due. The rest of what injured workers are owed is covered by investments."),
    )]
    source = dict(
        id=SID, title="State Treasurer's debt analysis and the state's annual report", publisher="Washington State Treasurer and Office of Financial Management",
        url="https://tre.wa.gov/financing-and-debt/state-debt-information/state-financial-statements-forecasts-and-reports",
        files={"analysis": ANALYSIS, "annual report": REPORT, **SALES}, retrieved_at=date.today().isoformat(), data_through="2026-06-30", update_cadence="Yearly",
        covers="What state bonds paid for, bonds approved and sold, and what the state owes for retiree health care, legal claims and injured workers.",
        leaves_out="Debt of cities, counties, school districts and other local governments. The Treasurer's totals leave out college bonds, bond premiums and most leases, so they are smaller than the debt in the annual report.")
    folder = contract.write_source(source, measures, rows, [dict(id="wa", kind="state", name="Washington", county="")], [])
    check("contract", contract.problems([contract.read_source(folder)]), [])
    print(len(rows), "figures")


if __name__ == "__main__":
    main()
