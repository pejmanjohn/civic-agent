"""Facts about Medicaid and other care in Washington that explain its cost: drugs, Medicare bills, other states, audits, waiting times and what comes next.

Needs pdftotext. Each number is matched in the words of an official document, so the run stops if a document changes.
"""
import html
import io
import re
import subprocess
import sys
import zipfile
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path
from xml.etree import ElementTree

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from state_operating_budget.fiscal import check, contract, fetch

SID = HERE.name
CMS = "https://www.cms.gov/"
RATE_NOTES = CMS + "Medicare/Health-Plans/MedicareAdvtgSpecRateStats/Downloads/Announcement{}.pdf"
LAWS = "https://lawfilesext.leg.wa.gov/biennium/"
NOTES = "https://fiscal.wa.gov/lbns/{}LBN.pdf"
DSHS = "https://www.dshs.wa.gov/sites/default/files/BHSIA/FMHS/Trueblood/"
DOCS = {
    "federal data book, December 2020": "https://www.macpac.gov/wp-content/uploads/2020/12/MACStats-Medicaid-and-CHIP-Data-Book-December-2020.pdf",
    "federal data book, December 2021": "https://www.macpac.gov/wp-content/uploads/2021/12/MACStats-Medicaid-and-CHIP-Data-Book-December-2021.pdf",
    "federal data book, December 2026": "https://www.macpac.gov/wp-content/uploads/2026/12/MACSTATS_Dec2026_WEB-508.pdf",
    "drug bill, 2020": CMS + "files/document/covid-state-medicaid-director-letter-2020-phased-down-state-contributions.pdf",
    "drug bill, late 2024": CMS + "files/document/phaseddownstatecontributionratesmemocy2024oct-dec.pdf",
    "drug bill, 2025": CMS + "files/document/clawback-rates-memo-cy2025-q4-final.pdf",
    "drug cost increase, 2019": RATE_NOTES.format(2019), "drug cost increase, 2020": RATE_NOTES.format(2020),
    "drug cost increase, 2025": CMS + "files/document/2025-announcement.pdf",
    "budget notes 2021": NOTES.format(2021), "budget notes 2023": NOTES.format(2023), "budget notes 2024": NOTES.format(2024), "budget notes 2025": NOTES.format(2025),
    "auditor, people in two states": "https://sao.wa.gov/sites/default/files/audit_reports/PA_Medicaid_Concurrent_Enrollment_ar-1035630.pdf",
    "auditor, federal money in 2025": "https://portal.sao.wa.gov/ReportSearch/Home/ViewReportFile?arn=1039325&isFinding=false&sp=false",
    "waits, June 2019": DSHS + "2019Trueblood/Trueblood-Report-2019-08.pdf", "waits, June 2025": DSHS + "2025Trueblood/Trueblood-Report-2025-08.pdf",
    "uninsured": "https://ofm.wa.gov/wp-content/uploads/sites/default/files/public/dataresearch/researchbriefs/brief118.pdf",
    "caseload forecast": "https://cfc.wa.gov/sites/default/files/Documents/ForecastNarratives.pdf",
    "governor's book": "https://ofm.wa.gov/wp-content/uploads/2026/12/WA-Governors_2027-29_Proposed_Budget_Full.pdf",
}
BUDGET_2018 = LAWS + "2017-18/Htm/Bills/Session%20Laws/Senate/6032-S.SL.htm"
MEDICARE_COUNTS = CMS + "files/zip/quarterly-release-06-2015-12-2025.zip"
FRAUD = "https://oig.hhs.gov/documents/evaluation/11556/Statistical_Chart_-_2025.xlsx"
SHEET = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"


def pages(url):
    raw = subprocess.run(["pdftotext", "-layout", "-", "-"], input=fetch(url), capture_output=True, check=True).stdout.decode(errors="replace")
    return raw.replace("\ua7f5", "").split("\f")


def numbers(line):
    return [float(n.replace(",", "")) for n in re.findall(r"-?\$?\d[\d,]*\.?\d*", line.replace("$", ""))]


def exhibit(book, number, state):
    """One state's numbers from a data book table, which can run over several pages."""
    lines = [line for page in book if re.search(rf"EXHIBIT {number}\.", page) and "TABLE OF CONTENTS" not in page.upper()
             for line in page.splitlines() if re.match(rf"\s*{re.escape(state)}\d?(?:, \d)*\s+\$?-?[\d,]", line)]
    check(f"exhibit {number}, {state}", len(lines), 1)
    return numbers(lines[0].split(state)[1])


def workbook(raw):
    """Each sheet of a workbook as rows of text."""
    book = zipfile.ZipFile(io.BytesIO(raw))
    links = {r.get("Id"): r.get("Target") for r in ElementTree.fromstring(book.read("xl/_rels/workbook.xml.rels"))}
    words = ["".join(t.text or "" for t in s.iter(SHEET + "t")) for s in ElementTree.fromstring(book.read("xl/sharedStrings.xml")).findall(SHEET + "si")]
    for sheet in ElementTree.fromstring(book.read("xl/workbook.xml")).iter(SHEET + "sheet"):
        target = links[sheet.get("{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id")].lstrip("/")
        yield sheet.get("name"), lambda t=target: [
            ["" if (v := c.find(SHEET + "v")) is None else words[int(v.text)] if c.get("t") == "s" else v.text for c in row.findall(SHEET + "c")]
            for row in ElementTree.fromstring(book.read(t if t.startswith("xl/") else "xl/" + t)).iter(SHEET + "row")]


def on_both():
    """People with full Medicaid and Medicare in Washington: the average of four quarters in each state year."""
    release = zipfile.ZipFile(io.BytesIO(fetch(MEDICARE_COUNTS)))
    sheets = dict(workbook(release.read(next(n for n in release.namelist() if n.endswith(".xlsx")))))
    count = {}
    for name, rows in sheets.items():
        when = re.fullmatch(r"State ?(\d\d)\.(\d{4})", name.strip())
        if when and when[2] in ("2018", "2019", "2024", "2025"):
            cells = next(r for r in rows() if r and r[0] == "WA")
            # One quarter in 2020 to mid-2025 has an extra column for a group with nobody in it, between the fourth and fifth.
            check(f"{name} columns", cells[5] in ("0", "-") or len([c for c in cells if c]) == 8, True)
            values = [int(c) for c in cells[1:] if c not in ("", "-", "0")]
            check(f"{name} adds up", sum(values[:-1]), values[-1])
            count[int(when[2]), int(when[1])] = values[1] + values[3] + values[5]
    return {f"FY{y}": sum(count[q] for q in ((y - 1, 9), (y - 1, 12), (y, 3), (y, 6))) / 4 for y in (2019, 2025)}


def main():
    sites = {}
    for name, url in DOCS.items():
        sites.setdefault(url.split("/")[2], []).append(name)
    jobs = [lambda names=names: {n: pages(DOCS[n]) for n in names} for names in sites.values()]  # one request at a time to each site
    with ThreadPoolExecutor(max_workers=len(jobs) + 2) as pool:
        waiting = [pool.submit(job) for job in jobs]
        law = pool.submit(lambda: " ".join(html.unescape(re.sub(r"<[^>]+>", " ", fetch(BUDGET_2018).decode("utf-8-sig"))).split()))
        fraud = pool.submit(lambda: next(r for _, rows in workbook(fetch(FRAUD)) for r in rows() if r and r[0] == "WASHINGTON"))
        docs = {k: v for job in waiting for k, v in job.result().items()}
        law, fraud = law.result(), fraud.result()
    duals = on_both()
    flat = {name: " ".join(" ".join(p).split()) for name, p in docs.items()}
    rows = []

    def add(measure, period, value, name="", status="final"):
        rows.append(dict(government_id="wa", measure_id=measure, category=name, period_type="biennium" if "-" in period else "fiscal_year",
                         period=period, value=value, status=status, data_through=""))

    def says(doc, *phrases):
        for words in phrases:
            check(f"{doc}: {words}", words in (law if doc == "law" else flat[doc]), True)

    # Medicaid here and across the country. Federal budget years, October to September.
    old, middle, new = (docs[f"federal data book, December {year}"] for year in (2020, 2021, 2026))
    for period, book in (("FY2019", old), ("FY2025", new)):
        benefits, _, _, office, _, _, total = exhibit(book, 16, "Washington")[:7]
        check(f"{period} adds up", abs(benefits + office - total) <= 1, True)
        country = exhibit(book, 16, "Subtotal (states)")
        add("medicaid_benefits", period, benefits * 1e6)
        add("medicaid_benefits", period, country[0] * 1e6, "All states")
        add("medicaid_office", period, office * 1e6)
        add("medicaid_total", period, total * 1e6)
        by_kind = exhibit(book, 17, "Washington")
        check(f"{period} exhibit 17 matches 16", by_kind[0], benefits)
        add("medicaid_medicare_premiums", period, by_kind[-2] * 1e6)
        add("medicaid_prescriptions", period, exhibit(book, 27, "Washington")[0] * 1000)
        gross, _, _, rebates = exhibit(book, 28, "Washington")[:4]
        add("medicaid_drugs", period, gross * 1e6, "Before rebates")
        # What an average brand-name prescription cost: the brand share of spending over the brand share of prescriptions.
        spent, filled = exhibit(book, 26, "Washington"), exhibit(book, 27, "Washington")
        check(f"{period} exhibits 26 and 28 match", spent[0], gross)
        add("medicaid_brand_price", period, round(spent[0] * 1e6 * spent[1] / (filled[0] * 1000 * filled[1]), 2))
        add("medicaid_drugs", period, (gross + rebates) * 1e6, "After rebates")
        insured = exhibit(book, 33, "Washington")
        check(f"{period} children's insurance adds up", abs(insured[0] - insured[1] - insured[2]) < 0.2, True)
        add("children_insurance_state", period, insured[2] * 1e6)
    # 2018 was unusually low here: spending jumped 26 percent the next year. So the comparison starts in 2019.
    for period, book, known in (("FY2019", middle, 8_425), ("FY2024", new, 10_975)):
        here = next(n for n in exhibit(book, 22, "Washington") if n > 100)  # the footnote numbers after the name come first
        check(f"{period} for each member", here, known)
        add("medicaid_per_member", period, here)
        add("medicaid_per_member", period, exhibit(book, 22, "Total")[0], "All states")
    people, spent = exhibit(new, 14, "Washington"), exhibit(new, 21, "Washington")
    check("groups add up", (abs(sum(people[1:6]) - people[0]) <= 2, abs(sum(spent[1:6]) - 100) < 0.2), (True, True))
    add("medicaid_older_disabled", "FY2024", 100 * (people[4] + people[5]) / people[0], "Share of members")
    add("medicaid_older_disabled", "FY2024", spent[4] + spent[5], "Share of spending")

    # What Medicare bills the state for each person's drugs. The rate for a year moves by the national increase for that year.
    rate = {year: float(re.search(r"\bWA\s+Washington\s+([\d.]+)", flat[doc])[1])
            for year, doc in ((2020, "drug bill, 2020"), (2024, "drug bill, late 2024"), (2025, "drug bill, 2025"))}
    grew = {year: float(re.search(rf"Annual percentage increase for {year} ([\d.]+)%", flat[f"drug cost increase, {year}"])[1]) for year in (2019, 2020, 2025)}
    check("the 2025 rate follows the national increase", abs(rate[2024] * (1 + grew[2025] / 100) / rate[2025] - 1) < 0.002, True)
    rate[2019] = rate[2020] / (1 + grew[2020] / 100)
    rate[2018] = rate[2019] / (1 + grew[2019] / 100)
    for year in (2019, 2025):
        monthly = (rate[year - 1] + rate[year]) / 2
        add("medicare_drug_bill_rate", f"FY{year}", round(monthly, 2), status="provisional")
        add("medicare_and_medicaid", f"FY{year}", round(duals[f"FY{year}"]))
        add("medicare_drug_bill", f"FY{year}", round(monthly * 12 * duals[f"FY{year}"]), status="provisional")
    late = re.search(r"176\. Part D Belated Claim ([\d,]+) 0 ([\d,]+)", flat["budget notes 2025"])
    says("budget notes 2025", "One-time funding is provided for Part D claims from FY 2024 that were paid in FY 2025.")
    add("medicare_drug_bill_late", "FY2025", int(late[1].replace(",", "")) * 1000)

    # Insurance for the state's own workers.
    says("law", "For fiscal year 2019, the monthly employer funding rate shall not exceed (( $957 )) $916 per eligible employee.")
    says("budget notes 2024", "Employees' Benefits Board of $1,170 per member per month, from the enacted rate of $1,191.")
    add("state_worker_insurance", "FY2019", 916)
    add("state_worker_insurance", "FY2025", 1170)

    # Waste and fraud.
    listed = lambda doc, n, name: int(re.search(rf"{n}\. {name} ([\d,]+) ", flat[doc])[1].replace(",", "")) * 1000
    add("savings_put_back", "2021-23", listed("budget notes 2021", 3, "Restore Program Integrity Savings"))
    add("savings_put_back", "2023-25", listed("budget notes 2023", 32, "Program Integrity") + listed("budget notes 2024", 39, "Restore Program Integrity Savings"))
    says("budget notes 2021", "The savings assumed in the current budget will not be realized.")
    says("budget notes 2024", "The savings assumed in the 2023-25 budget will not be realized.")
    says("auditor, people in two states", "On average, Washington paid $8.6 million a year on unnecessary premiums for clients")
    add("medicaid_two_states", "FY2022", 8.6e6)
    says("auditor, federal money in 2025", "The Health Care Authority improperly charged $5,634,756 to the Medicaid Program", "the program spent more than $23.7 billion in federal and state funds",
         "procedures to safeguard against unnecessary utilization of care and services for the Medicaid program", "requirements to ensure it referred all credible allegations of provider fraud to the state’s Medicaid Fraud Control Unit")
    add("medicaid_overpaid_found", "FY2025", 5_634_756)
    check("fraud recoveries add up", abs(sum(map(float, fraud[12:15])) - float(fraud[11])) < 1, True)
    add("medicaid_fraud_recovered", "FY2025", round(float(fraud[11])))

    # Waiting in jail for treatment ordered by a court, for people too ill to stand trial. June is the last complete month in each report.
    # Both reports have the same table for all hospitals together: average, median, then percent done within 7 days of the judge's signature.
    says("waits, June 2019", "The combined average is 45.1 days.")
    for period, doc, row in (("FY2019", "waits, June 2019", r"Jun-19 139 .{0,40}? 158 ([\d.]+) 49\.0 (\d+)%"), ("FY2025", "waits, June 2025", r"Jun-25 175 .{0,50}? 172 ([\d.]+) 5\.0 (\d+) ?%")):
        days, on_time = re.search(row, flat[doc]).groups()
        check(f"{doc}, all hospitals", (days, on_time), {"FY2019": ("45.1", "18"), "FY2025": ("4.8", "90")}[period])
        add("jail_wait_days", period, float(days))
        add("jail_wait_on_time", period, int(on_time))

    says("uninsured", "declining from 6.1% to 4.8% in that time")
    add("uninsured_rate", "FY2019", 6.1)
    add("uninsured_rate", "FY2023", 4.8)

    # State-paid coverage for children who can't get federal coverage because of their immigration status.
    children = numbers(re.search(r"Undocumented Children((?:\s+[\d,]+){10})", flat["budget notes 2025"])[1])
    check("children with state-paid coverage", (children[1], children[7]), (18_705, 32_109))
    add("state_paid_children", "FY2019", children[1])
    add("state_paid_children", "FY2025", children[7], status="provisional")

    homes = numbers(re.search(r"Avg # Served per Day((?:\s+[\d,]+){10})", flat["budget notes 2025"])[1])
    check("nursing homes in 2019", homes[1], 9_635)
    add("nursing_home_people", "FY2019", homes[1])

    # What comes next.
    forecast = [int(re.search(r"\n\s*2029\s+([\d,]+)", docs["caseload forecast"][i])[1].replace(",", "")) for i in (56, 58)]
    check("long-term care forecast", forecast, [8_379, 96_397])
    add("long_term_care_forecast", "FY2029", sum(forecast), status="provisional")
    says("governor's book", "($68 million General Fund-State savings)", "($33 million General Fund-State savings; $75", "($24 million General Fund-State savings; $25 million")
    check("long-term care savings", "($35.7 million General Fund-State savings; $41.7" in flat["governor's book"], True)
    for name, value in (("Higher bar for long-term care", 35.7e6), ("Smaller plan for some immigrants", 68e6), ("Paying pharmacies at state rates", 33e6), ("Savings test for help with Medicare", 24e6)):
        add("governor_health_savings", "2027-29", value, name, "proposed")
    check("work rules", all(w in flat["governor's book"] for w in ("around 600,000 residents would", "120,000 residents would be vulnerable to", "hospitals by $800 million through 2031")), True)
    add("work_rule_people", "FY2027", 600_000, "Facing checks", "provisional")
    add("work_rule_people", "FY2027", 120_000, "Could lose coverage", "provisional")
    add("hospital_payment_cut", "FY2031", 800e6, status="provisional")

    macpac = "Medicaid and CHIP Payment and Access Commission, MACStats data books of December 2020, 2021 and 2026"
    m = lambda name, label, unit, basis, words: dict(id=name, source_id=SID, label=label, unit=unit, basis=basis, definition=words)
    measures = [
        m("medicaid_benefits", "Medicaid spending on care, all money", "usd", "filed_actual", macpac + ", exhibit 16. Federal budget years, October to September. All states leaves out the territories."),
        m("medicaid_office", "Medicaid spending on running the program, all money", "usd", "filed_actual", "Same exhibit. State program administration. Leaves out what insurers spend on their own offices."),
        m("medicaid_total", "Medicaid spending, care and administration, all money", "usd", "filed_actual", "Same exhibit."),
        m("medicaid_medicare_premiums", "What Medicaid pays for Medicare premiums and shares of bills, all money", "usd", "filed_actual", macpac + ", exhibit 17. The federal government pays about half of this."),
        m("medicaid_prescriptions", "Medicaid prescriptions", "claims", "count", macpac + ", exhibit 27. Some covered drugs given by doctors are included."),
        m("medicaid_drugs", "Medicaid spending on drugs, all money", "usd", "filed_actual", macpac + ", exhibit 28. Rebates are money drug makers pay back."),
        m("medicaid_brand_price", "Average cost of a brand-name prescription in Medicaid, before rebates", "usd", "context", macpac + ", exhibits 26 and 27. Our division of spending on brand-name drugs by the number of brand-name prescriptions. State and federal money, before drug makers pay rebates."),
        m("medicaid_per_member", "Medicaid spending on care for each full-year member, all money", "usd", "filed_actual", macpac + ", exhibit 22. Federal budget years 2019, from the book of December 2021, and 2024. The commission warns that Washington's reported spending moved by more than 20 percent in both years, up 26 percent in 2019 and down 27 percent in 2024."),
        m("medicaid_older_disabled", "Older and disabled people in Washington Medicaid", "percent", "context", "MACStats, December 2026, exhibits 14 and 21, federal budget year 2024."),
        m("medicare_drug_bill_rate", "Monthly bill from Medicare for one person's drugs", "usd", "context", "Centers for Medicare and Medicaid Services, phased-down state contribution for Washington. Average of the two calendar years in each state year. 2018 and 2019 are worked back from the 2020 rate with the published national increases."),
        m("medicare_and_medicaid", "People with Medicare and full Medicaid", "people", "count", "Centers for Medicare and Medicaid Services, quarterly enrollment snapshots. Average of four quarters. More people have Medicare and only some Medicaid help, and the state is not billed for their drugs."),
        m("medicare_drug_bill", "What Medicare bills the state for drugs", "usd", "context", "Our estimate: the monthly bill for one person, times 12, times the people with Medicare and full Medicaid. The bills themselves were not checked."),
        m("medicare_drug_bill_late", "Late payment of the Medicare drug bill", "usd", "enacted_budget", "Legislative Budget Notes, 2025 supplemental, item 176. Bills for the year before, paid in the year ending June 2025."),
        m("state_worker_insurance", "What the state sets aside each month for one worker's health insurance", "usd", "enacted_budget", "Chapter 299, Laws of 2018, for 2019, and Legislative Budget Notes, 2024 supplemental, for 2025. For public employees outside schools."),
        m("savings_put_back", "Money added because planned savings on waste and fraud fell short", "usd", "enacted_budget", "Legislative Budget Notes 2021, 2023 and 2024, Health Care Authority, program integrity items. State money from the main accounts, two years. The 2023 item also pays for a study of drug costs."),
        m("medicaid_two_states", "Premiums paid each year for people who had moved to another state", "usd", "context", "State Auditor, October 2024. The auditor's estimate for an average year from 2019 to 2022, all money. It counts only people in insurers' plans who lived in one of seven other states for a long time."),
        m("medicaid_overpaid_found", "Medicaid money the State Auditor found was wrongly charged", "usd", "context", "State of Washington Single Audit 2025, finding 2025-041. The federal part of 5,592 ambulance payments worked out the wrong way from January 1 to April 24, 2025. The state found the error before the audit and was getting the money back."),
        m("medicaid_fraud_recovered", "Money owed to Medicaid from the state fraud unit's cases", "usd", "context", "Office of Inspector General, US Department of Health and Human Services, statistical chart for federal budget year 2025. What defendants have to pay under judgments and settlements, not what was collected. Most of it is from civil cases by a group of states."),
        m("jail_wait_days", "Average wait in jail for court-ordered treatment, people too ill to stand trial", "index", "context", "Department of Social and Health Services, monthly reports of August 2019 and August 2025 for the court case over long waits in jail for treatment. Waits that ended in June of each year, all hospitals together. A wait can also end because the order was withdrawn or dismissed."),
        m("jail_wait_on_time", "Waits in jail for treatment that ended within seven days", "percent", "context", "Same reports. Counted from the day the judge signed the order."),
        m("uninsured_rate", "People without health insurance", "percent", "context", "Office of Financial Management, research brief 118, January 2025. Calendar years 2019 and 2023."),
        m("state_paid_children", "Children with state-paid coverage because of their immigration status", "people", "count", "Legislative Budget Notes 2025-27, Low-Income Medical Assistance workload history. 2025 is an estimate."),
        m("children_insurance_state", "State share of the children's insurance program", "usd", "filed_actual", macpac + ", exhibit 33. Below zero because the state also gets a separate federal payment for children on Medicaid."),
        m("nursing_home_people", "People in nursing homes the state helps pay for", "people", "count", "Legislative Budget Notes 2025-27, Long-Term Care workload history. Average each day. Later years are nursing_home_clients in state_history."),
        m("long_term_care_forecast", "People expected to get long-term care", "people", "forecast", "Caseload Forecast Council, November 2026, pages 57 and 59. Nursing homes, and care at home or in the community."),
        m("governor_health_savings", "Savings in health care the governor proposes", "usd", "proposed_budget", "Governor's Proposed 2027-29 Budget and Policy Highlights, pages 95 and 96. State general fund, two years."),
        m("work_rule_people", "People affected by federal work rules for Medicaid", "people", "forecast", "Governor's Proposed 2027-29 Budget and Policy Highlights, page 82. The state is suing to stop the rules."),
        m("hospital_payment_cut", "Hospital payments Washington expects to lose through 2031", "usd", "forecast", "Governor's Proposed 2027-29 Budget and Policy Highlights, page 80."),
    ]
    source = dict(
        id=SID, title="Medicaid in Washington: drugs, Medicare bills, audits and what comes next", publisher="Federal and state agencies named in each measure",
        url=DOCS["federal data book, December 2026"], reports={**DOCS, "budget law 2018": BUDGET_2018, "people with Medicare and Medicaid": MEDICARE_COUNTS, "fraud recoveries": FRAUD},
        retrieved_at=date.today().isoformat(), data_through="2025-09", update_cadence="Each year",
        covers="What Medicaid spends on drugs, Medicare bills and offices, how it compares with other states, what auditors found, waits for state hospital beds, and what is expected through 2031.",
        leaves_out="What doctors, hospitals and insurers were paid for each kind of care, and how much of the change was prices and how much was more care.")
    folder = contract.write_source(source, measures, rows, [dict(id="wa", kind="state", name="Washington", county="")])
    check("contract", contract.problems([contract.read_source(folder)]), [])
    for r in rows:
        print(r["measure_id"], r["category"], r["period"], r["value"])


if __name__ == "__main__":
    main()
