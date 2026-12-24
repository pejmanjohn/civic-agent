"""How many people get care the state pays for, what lawmakers added to it, and how much of Medicaid the federal government pays.

Needs pdftotext. The counts and the budget items are in the Legislature's budget notes. Their amounts are for two years.
"""
import csv
import html
import io
import re
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from state_operating_budget.fiscal import check, contract, fetch

SID = HERE.name
NOTES = "https://fiscal.wa.gov/lbns/{}LBN.pdf"
ADULTS = "https://download.medicaid.gov/data/medicaid-cms-64-new-adult-group-expenditures-dataset-02172026.csv"
BOOK = "https://ofm.wa.gov/wp-content/uploads/2026/12/WA-Governors_2027-29_Proposed_Budget_Full.pdf"
CHILD_CARE_LAW = "https://lawfilesext.leg.wa.gov/biennium/2021-22/Pdf/Bill%20Reports/Senate/5237-S2.E%20SBR%20FBR%2021.pdf"
LAWS = "https://lawfilesext.leg.wa.gov/biennium/{}/Htm/Bills/Session%20Laws/{}-S.SL.htm"
POVERTY = "https://aspe.hhs.gov/2021-poverty-guidelines"
BUDGET_LAWS = {2019: LAWS.format("2019-20", "House/1109"), 2025: LAWS.format("2025-26", "Senate/5167")}
YEARS = [f"FY{y}" for y in range(2018, 2026)]  # the table also has two budget years, which we leave out
LOW_INCOME = "Low-income adults"

# Our name, words that find the page, the heading above the line, the line, and the count for 2019.
COUNTS = [
    ("State mental hospitals", "Mental Health Program- State Hospitals", "State Hospitals\n", "Avg Daily Census/Month", 1_085),
    ("Personal care for people with developmental disabilities", "Developmental Disabilities\n", "Personal Care\n", "Number of Clients Served", 15_534),
    ("Group homes and supported living", "Developmental Disabilities\n", "Community Residential Programs", "Avg Caseload", 4_520),
    ("Long-term care", "Long-Term Care Services", "Combined Total", "Avg Persons Served", 65_876),
    ("Mental health treatment", "Community Behavioral Health", "Community Mental Health Services", "Avg Persons Served Per Month- Outpatient Services", 122_254),
    ("Drug and alcohol treatment", "Community Behavioral Health", "Community Substance Use Disorder Services", "Avg Persons Served Per Month- All Services", 38_975),
    ("Apple Health", "Low-Income Medical Assistance", "WORKLOAD HISTORY", "Total Eligibles per Month", 1_797_638),
    ("Children in subsidized child care", "Early Learning\n", "Working Connections Child Care", "Avg # Children Served/Month", 47_412),
]

# Our name, period, the items that make it up (notes, program heading, item, name, state money or other money) and the total in thousands.
STATE, OTHER = 0, 1
LTC, EARLY, BEHAVIOR = "Long-Term Care", "Early Learning", "Community Behavioral Health"
ITEMS = [
    ("Higher pay and rates in long-term care", "2023-25", [
        (2023, LTC, 1, "Adjust CDE Rates", STATE), (2023, LTC, 2, "CDE Administrative Rate", STATE), (2023, LTC, 3, "Agency Provider Parity", STATE),
        (2023, LTC, 4, "Agency Provider Administrative Rate", STATE), (2023, LTC, 5, "Adult Family Home Award/Agreement", STATE),
        (2023, LTC, 16, "Nursing Homes Rate Increase", STATE), (2023, LTC, 17, "Nursing Home Specialty Rates", STATE),
        (2023, LTC, 18, "Assisted Living Facility Rates", STATE), (2023, LTC, 19, "Specialty Dementia Care Rates", STATE),
        (2023, LTC, 20, "Enhanced Service Facility Rates", STATE)], 550_661),
    ("Mental health and drug treatment rates up 15%", "2023-25", [(2023, BEHAVIOR, 10, "MCO Behavioral Health Rate Increase", STATE)], 95_286),
    ("Child care law, paid with federal money", "2021-23", [
        (2021, EARLY, 14, "WCCC Income Expansion", OTHER), (2021, EARLY, 15, "WCCC: Copayment Changes", OTHER), (2021, EARLY, 16, "WCCC: Student Parents", OTHER),
        (2021, EARLY, 17, "WCCC: Provider Rate Increase", OTHER), (2021, EARLY, 18, "ECEAP: Provider Rate Increase", OTHER)], 234_617),
    ("Infant and toddler program moved from the schools budget", "2019-21", [(2020, EARLY, 23, "ESIT Program Transfer", STATE)], 85_552),
    ("Added to food and cash help in one line", "2023-25", [(2025, "2025 Supplemental", 131, "Maintenance Level Changes", STATE)], 366_955),
]
PROGRAMS = {"Other": "Washington State Health Care Authority", BEHAVIOR: "Washington State Health Care Authority",
            LTC: "Department of Social and Health Services", EARLY: "Department of Children, Youth, and Families"}
ROW = re.compile(r"\s*(\d+)\.\s+(.*?\S)\s{2,}(-?[\d,]+)\s+(-?[\d,]+)\s+(-?[\d,]+)\s*$")
SUBTOTAL = re.compile(r"\s*Policy -- (\w[\w ]*) Total\s+(-?[\d,]+)\s+(-?[\d,]+)\s")


def text(url):
    # Poppler complains about marked content in one of these files and still reads every page.
    return subprocess.run(["pdftotext", "-layout", "-", "-"], input=fetch(url), capture_output=True, check=True).stdout.decode()


def law_text(url):
    return " ".join(html.unescape(re.sub(r"<[^>]+>", " ", fetch(url).decode("utf-8-sig"))).split())


def number(words):
    return int(words.replace(",", ""))


def counts(notes):
    pages = [p for p in notes.split("\f") if "WORKLOAD HISTORY" in p]
    for name, page, heading, line, known in COUNTS:
        found = [p for p in pages if page in p[:600].replace("  ", "")]
        check(f"pages about {name}", len(found), 1)
        part = found[0][found[0].index(heading):]
        values = [number(n) for n in re.findall(r"(?<=\s)[\d,]{3,}(?=\s)", re.search(re.escape(line) + r"[^\n]*\n", part)[0])]
        check(f"years for {name}", len(values), 10)
        check(f"{name} in 2019", values[1], known)
        yield name, dict(zip(YEARS, values))
    # A new program: the table has this year and the two budget years.
    new = re.search(r"Apple Health Expansion\s+([\d,]+)\s+([\d,]+)\s+([\d,]+)\s*\n", notes)
    check("Apple Health Expansion", [number(n) for n in new.groups()], [11_704, 11_666, 11_666])
    yield "Apple Health Expansion", {"FY2025": number(new[1])}


def items(notes, year):
    """Every numbered item, by program. State and other money must add up on each line and to every printed subtotal."""
    found, group, matched = {}, [0, 0], 0
    for page in notes.split("\f"):
        lines = [line for line in page.splitlines() if line.strip()]
        if "Dollars In Thousands" not in " ".join(" ".join(line.split()) for line in lines[:4]):
            continue
        title = " ".join(lines[0].split())
        if title.startswith("2023-25 Omnibus Operating Budget -- 2025 Supplemental"):  # its numbers run through the whole list, unlike the lists in older notes
            program = "2025 Supplemental"
        else:
            program = next((p for p, agency in PROGRAMS.items() if title.startswith(agency) and any(" ".join(line.split()) == p for line in lines[1:3])), None)
        if not program:
            continue
        for line in page.split("Comments:")[0].splitlines():
            row, subtotal = ROW.match(line), SUBTOTAL.match(line)
            if line.rstrip().endswith("Changes:"):
                group = [0, 0]
            elif row:
                n, name, *amounts = row.groups()
                state, other, total = map(number, amounts)
                check(f"{year} {program} item {n}", state + other, total)
                check(f"{year} {program} item {n} listed before", (program, int(n)) in found, False)
                found[program, int(n)] = (" ".join(name.split()), (state, other))
                group = [group[0] + state, group[1] + other]
            elif subtotal:
                check(f"{year} {program} {subtotal[1]} total", group, [number(subtotal[2]), number(subtotal[3])])
                matched += 1
    if matched < 7:
        raise ValueError(f"{year}: only {matched} printed subtotals found")
    return found


def medicaid():
    """Quarters added into state years, July to June. The file has a few numbers with stray spaces."""
    rows = [r for r in csv.DictReader(io.StringIO(fetch(ADULTS).decode("utf-8-sig"))) if r["State"].strip() == "Washington"]
    quarters = {}
    for r in rows:
        month, _, year = (int(n) for n in r["Quarter End Date"].strip().split("/"))
        check("quarter listed once", (year, month) in quarters, False)
        quarters[year, month] = [number(r[c].strip()) for c in (
            "Total Computable All Medical Assistance Expenditures", "Total Federal Share All Medical Assistance Expenditures",
            "Total Computable VIII Group Expenditures", "Total Federal Share VIII Group Expenditures")]
    for year in range(2015, 2026):
        spent = [quarters[q] for q in ((year - 1, 9), (year - 1, 12), (year, 3), (year, 6))]
        yield f"FY{year}", [sum(q[i] for q in spent) for i in range(4)]


def main():
    with ThreadPoolExecutor(max_workers=4) as pool:  # one request at a time to each site
        budget_notes = pool.submit(lambda: {year: text(NOTES.format(year)) for year in (2020, 2021, 2023, 2025)})
        spending = pool.submit(lambda: list(medicaid()))
        book = pool.submit(text, BOOK)
        laws = pool.submit(lambda: (text(CHILD_CARE_LAW), {year: law_text(url) for year, url in BUDGET_LAWS.items()}, law_text(POVERTY)))
        budget_notes, spending, book = budget_notes.result(), spending.result(), " ".join(book.result().split())
        law, budget_laws, poverty = laws.result()
        law = " ".join(law.split())

    def figure(measure, period, value, name="", status="final"):
        return dict(government_id="wa", measure_id=measure, category=name, period_type="fiscal_year" if period.startswith("FY") else "biennium",
                    period=period, value=value, status=status, data_through="")

    rows = [figure("care_people", y, n, name, "provisional" if y == "FY2025" else "final")
            for name, years in counts(budget_notes[2025]) for y, n in years.items()]

    listed = {year: items(notes, year) for year, notes in budget_notes.items()}
    for name, period, parts, known in ITEMS:
        total = 0
        for year, program, n, title, money in parts:
            found, amounts = listed[year][program, n]
            check(f"{year} {program} item {n}", found, title)
            total += amounts[money]
        check(name, total, known)
        rows.append(figure("care_budget_items", period, total * 1000, name))

    # What the 2025 law sets aside for Apple Health Expansion in the year ending June 2025, medical care and then treatment.
    expansion = 0
    for amount in ("64,622,000", "5,778,000"):
        words = rf"\${amount} of the general fund\s*—\s*state appropriation for fiscal year 2025 (?:is|are) provided solely for the authority, beginning July 1, 2024, " \
            r"to implement a program .{0,160}?for adult individuals who: \(i\) Have an immigration status making them ineligible for federal medicaid"
        check(f"coverage for immigrants, {amount}", len(re.findall(words, budget_laws[2025])), 1)
        expansion += number(amount)
    rows.append(figure("care_budget_items", "2023-25", expansion, "Coverage regardless of immigration status"))

    for period, (total, federal, adults, adults_federal) in spending:
        rows += [figure("medicaid_spending", period, total), figure("medicaid_spending", period, adults, LOW_INCOME),
                 figure("medicaid_federal", period, federal), figure("medicaid_federal", period, adults_federal, LOW_INCOME)]
    check("low-income adults in the year ending June 2025", spending[-1][1][2:], [6_857_185_254, 6_195_210_891])

    # The page has two columns, so each phrase is matched on its own.
    for words in ("Losing $1.2 billion in federal funds", "supporting health care and core human", "cost the state $172 million in the 2027–29"):
        check(words, words in book, True)
    rows += [figure("care_federal_loss", "2027-29", 1.2e9, status="provisional"), figure("care_federal_rules_cost", "2027-29", 172e6, status="provisional")]

    def measure(name, label, unit, basis, definition):
        return dict(id=name, source_id=SID, label=label, unit=unit, basis=basis, definition=definition)

    # Help used to stop at 200 percent of the poverty level. From October 2021 it stops at 60 percent of the state median income. The bill
    # report prints $43,440 for the old limit, which is the 2020 poverty level. Both limits here use 2021 amounts.
    for words in ("income at or below 200 percent of the federal poverty level (FPL)", "the 2021 SMI is $86,340",
                  "beginning October 1, 2021, a family is eligible when the household's annual income is at or below 60 percent of SMI"):
        check(words, words in law, True)
    check("2021 poverty level for a family of three", re.search(r"48 CONTIGUOUS STATES.*? 2 \$17,420 3 \$([\d,]+) 4 ", poverty)[1], "21,960")
    rows += [figure("child_care_income_limit", "FY2021", 2 * 21_960, "Family of three"), figure("child_care_income_limit", "FY2022", round(0.6 * 86_340), "Family of three")]

    # The most the state may pay nursing homes for a day of care, on average. Each law amends the year before it, and the new number comes last.
    rate = "the weighted average nursing facility payment rate"
    for year, words, value in (
            (2019, f"{rate} shall not exceed $200.47 for fiscal year 2018 and shall not exceed $216.64 for fiscal year 2019", 216.64),
            (2025, f"{rate} may not exceed $341.41 for fiscal year 2024 and may not exceed (( $364.67 )) $376.54 for fiscal year 2025", 376.54)):
        check(words, words in budget_laws[year], True)
        rows.append(figure("nursing_home_day_rate", f"FY{year}", value))

    measures = [
        measure("care_people", "People who get care the state helps pay for", "people", "count",
                "Legislative Budget Notes for 2025-27, workload history tables. Averages for each year. The year ending June 2025 is the Legislature's estimate. "
                "State mental hospitals is patients a day and leaves out smaller treatment sites. One person can be counted in more than one program, so do not add them up."),
        measure("care_budget_items", "Single items lawmakers added or moved for care", "usd", "enacted_budget",
                "Legislative Budget Notes, 2020 to 2025, and chapter 424, Laws of 2025, sections 1211 and 1215, for coverage regardless of immigration status. State money from the main accounts, except where the name says federal money. "
                "What lawmakers set aside in a two-year budget, not what was spent. Some items cover only part of the two years: coverage regardless of immigration status is for the year ending June 2025. The notes don't say what the line for food and cash help was for."),
        measure("medicaid_spending", "Medicaid spending in Washington, all money", "usd", "filed_actual",
                "Centers for Medicare and Medicaid Services, CMS-64 New Adult Group Expenditures. Medical assistance, state and federal money together. Quarters added into years that end in June. Leaves out administration."),
        measure("medicaid_federal", "Federal part of Medicaid spending in Washington", "usd", "filed_actual",
                "Same file. The part the federal government paid, including the extra share it paid from January 2020 to December 2023."),
        measure("care_federal_loss", "Federal money for health care and other help for people the governor's office expects to lose", "usd", "forecast",
                "Governor's Proposed 2027-29 Budget and Policy Highlights, page 79. Two years. Not limited to money in the state budget."),
        measure("care_federal_rules_cost", "What the governor's office expects new federal rules for human services to cost the state", "usd", "forecast",
                "Governor's Proposed 2027-29 Budget and Policy Highlights, page 79. Two years."),
        measure("nursing_home_day_rate", "Most the state may pay nursing homes for a day of care, on average", "usd", "enacted_budget",
                "Budget laws, Long-Term Care program, weighted average nursing facility payment rate. State and federal money together. 2019 is in chapter 415, Laws of 2019, and 2025 in chapter 424, Laws of 2025."),
        measure("child_care_income_limit", "Most a family of three can earn and get help paying for child care", "usd", "context",
                "The usual limit for a family that applies, at 2021 amounts, our multiplication. The first year is 200 percent of the 2021 federal poverty level of $21,960. The second is 60 percent of the 2021 state median income of $86,340, "
                "from the final bill report for E2SSB 5237, and starts in October 2021."),
    ]
    source = dict(
        id=SID, title="Care the state pays for", publisher="Washington Legislature (LEAP), Centers for Medicare and Medicaid Services, and Office of Financial Management",
        url=NOTES.format(2025), reports={**{f"budget notes {y}": NOTES.format(y) for y in budget_notes}, "Medicaid spending": ADULTS, "governor's book": BOOK, "child care law": CHILD_CARE_LAW, "2021 poverty level": POVERTY,
                 **{f"budget law {y}": u for y, u in BUDGET_LAWS.items()}},
        retrieved_at=date.today().isoformat(), data_through="FY2025", update_cadence="Each spring for the budget notes, each quarter for Medicaid spending",
        covers="People served by nine kinds of care since 2018, single budget items and rates that explain why care costs more, and the federal part of Medicaid spending since 2015.",
        leaves_out="What each person's care cost, and why. The items are what lawmakers set aside, not what was spent.")
    folder = contract.write_source(source, measures, rows, [dict(id="wa", kind="state", name="Washington", county="")])
    check("contract", contract.problems([contract.read_source(folder)]), [])
    print(len(rows), "rows")
    for r in rows:
        if r["period"] in ("FY2019", "FY2025") or not r["period"].startswith("FY"):
            print(r["measure_id"], r["category"], r["period"], r["value"])


if __name__ == "__main__":
    main()
