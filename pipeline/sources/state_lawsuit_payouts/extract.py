"""Rebuild settlement and judgment payouts from the state's yearly tort payout reports.

Each report repeats eight years. We read all of them, take the newest figure for each
year, and stop if any two reports disagree in a way that is not listed below.

    SSL_CERT_FILE=... python3 pipeline/sources/state_lawsuit_payouts/extract.py
"""

from __future__ import annotations

import html
import re
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path
from urllib.request import Request, urlopen

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
sys.path.insert(0, str(Path(__file__).resolve().parent))
import contract  # noqa: E402
import pdf_text  # noqa: E402

ID = "state_lawsuit_payouts"
SITE = "https://des.wa.gov"
INDEX = SITE + "/about/publications-reports"
FILES = SITE + "/sites/default/files/"
REPORTS = {
    2013: "2022-06/FY2013TortClaimIndemnityPayoutAnalysis.pdf",
    2014: "2022-06/FY2014TortClaimIndemnityPayoutAnalysis.pdf",
    2015: "2022-06/FY2015TortClaimIndemnityPayoutAnalysis.pdf",
    2016: "2022-06/FY2016TortClaimIndemnityPayoutAnalysis.pdf",
    2017: "2022-06/FY2017TortClaimIndemnityPayoutAnalysis.pdf",
    2018: "2022-06/FY2018TortClaimIndemnityPayoutAnalysis.pdf",
    2019: "2022-06/FY2019TortClaimIndemnityPayoutAnalysisW-Graphs.pdf",
    2020: "2022-06/Fiscal%2520Year%25202020.pdf",
    2021: "2022-06/FY21TortClaimIndemnityPayoutAnalysis.pdf",
    2022: "2023-04/FY22TortClaimIndemnityPayoutAnalysis.pdf",
    2023: "2023-09/FY23TortClaimIndemnityPayoutAnalysis.pdf",
    2024: "2024-10/2024-tort-claim-indemnity-payout-analysis.pdf",
    2025: "2025-10/2025-tort-claim-indemnity-payout-analysis.pdf",
    2026: "2026-10/2026-indemnity-payout-analysis-report.pdf",
}
# The same names the state checkbook uses.
AGENCIES = {
    "DCYF": "Children, Youth, and Families",
    "DSHS": "Social and Health Services",
    "DOC": "Corrections",
    "DOT": "Transportation",
    "WSP": "State Patrol",
    "DNR": "Natural Resources",
    "WSU": "Washington State University",
    "TESC": "The Evergreen State College",
}
OTHER = "All other agencies"
# Page 3 of the FY2026 report puts two FY2022 amounts beside the wrong agencies. Pages 7 and 12
# of the same report, and the FY2022 to FY2025 reports, agree on the right ones.
MISLABELED = {(2026, 2022, "DOC"): 16788109, (2026, 2022, "DOT"): 9578269}
# The FY2025 report cuts the last digit off its nine-digit amounts.
CUT_OFF = {(2025, 2023), (2025, 2024), (2025, 2025)}
REVISED_AFTER = {2013: {2007, 2009, 2010, 2011, 2012, 2013}}  # report -> years later reports changed

NUMBER = re.compile(r"\(?-?\$?\d[\d,]*(?:\.\d+)?\)?")


def check(label: str, actual, expected, within: int = 0) -> None:
    same = abs(actual - expected) <= within if within else actual == expected
    if not same:
        raise ValueError(f"{label}: got {actual}, expected {expected}")


def fetch(url: str) -> bytes:
    with urlopen(Request(url, headers={"User-Agent": "civic-data-client/1.0"}), timeout=60) as response:
        return response.read()


def check_index(page: str) -> None:
    """Stop when DES lists a report we do not read."""
    start = page.index("Tort Claim Indemnity Payout Analysis")
    links = re.findall(r'href="([^"]+)"[^>]*>(.*?)</a>', page[start:], re.S)
    found: dict[int, set] = {}
    for href, text in links:
        year = re.fullmatch(r"Fiscal Year\s(\d{4})", html.unescape(re.sub("<[^>]+>", "", text)).strip())
        if year and re.search("tort|indemnity|Fiscal", href, re.I):
            found.setdefault(int(year[1]), set()).add(href.replace(SITE, ""))
    check("years in the DES index", sorted(found), sorted(REPORTS))
    for year, path in REPORTS.items():
        if "/sites/default/files/" + path not in found[year]:
            raise ValueError(f"DES no longer links the FY{year} report at {path}")


def dollars(cell: str) -> int:
    value = round(float(re.sub(r"[^\d.]", "", cell)))
    return -value if cell[0] in "(-" else value


def cells(line: str) -> list[str]:
    # A minus sign and digits can be separate pieces of text.
    line = re.sub(r"(?<=\s)-\s+(?=\d)", "-", line)
    line = re.sub(r"(?<=\d)\s+(?=,)|(?<=,)\s+(?=\d{3})", "", line)
    return [cell.strip() for cell in line.split("  ") if cell.strip()]


def squash(lines: list[str]) -> str:
    return re.sub(r"\s", "", " ".join(lines)).lower()


def yearly_table(page: list[str]) -> dict[str, dict[int, int]]:
    """Rows under a header of fiscal years: {label: {year: dollars}}."""
    years, rows = [], {}
    for line in page:
        found = re.findall(r"FY\s*(\d{4}|\d{2})\b", line)
        if len(found) == 8 and not re.search(r"[a-z]{3}", line):
            years = [int(y) if len(y) == 4 else 2000 + int(y) for y in found]
        elif years:
            values = [c for c in cells(line) if NUMBER.fullmatch(c)]
            label = " ".join(c for c in cells(line) if not NUMBER.fullmatch(c))
            if len(values) == 8:
                rows[label] = dict(zip(years, map(dollars, values)))
    return rows


def find(report: int, pages: list[list[str]], *titles: str) -> list[str]:
    for page in pages:
        text = squash(page)
        if all(title in text for title in titles) and yearly_table(page):
            return page
    raise ValueError(f"FY{report} report: no page with {titles}")


def size_table(pages: list[list[str]]) -> dict[int, tuple[int, int]]:
    """{year: (paid on incidents over $100,000, paid on the rest)} from the large payouts page."""
    result: dict[int, tuple[int, int]] = {}
    year, large = 0, 0
    for page in pages:
        if "eventspayouts" not in squash(page) and "smallnumberofevents" not in squash(page) and "byevent" not in squash(page):
            continue
        for line in page:
            header = re.match(r"(?:FY\s*)?(20\d\d)\s.*Amount", line)
            if header:
                year, large = int(header[1]), 0
            row = re.match(r"Events\s*([<>])=?\s*\$100K\s+(.*)", line)
            if row and year:
                values = [c for c in cells(row[2]) if NUMBER.fullmatch(c)]
                amount = sum(map(dollars, values[1::2])) if len(values) == 10 else None
                if amount is None:
                    year = 0
                elif row[1] == ">":
                    large = amount
                else:
                    result.setdefault(year, (large, amount))
        if result:
            break
    return result


def main() -> None:
    with ThreadPoolExecutor(max_workers=8) as pool:
        index = pool.submit(fetch, INDEX)
        documents = dict(zip(REPORTS, pool.map(lambda path: fetch(FILES + path), REPORTS.values())))
        check_index(index.result().decode())
    reports = {year: pdf_text.read(data) for year, data in documents.items()}
    newest_first = sorted(reports, reverse=True)

    # What each report says about each agency and year.
    said: dict[tuple[int, str], dict[int, int]] = {}
    sums: dict[int, dict[int, int]] = {}
    for report, pages in reports.items():
        rows = {k: v for k, v in yearly_table(find(report, pages[1:4], "statewideindemnitypayouts")).items()
                if not k.startswith("Total")}
        check(f"FY{report} report, agencies", len(rows), 5)
        for year in range(report - 7, report + 1):
            if (report, year) not in CUT_OFF:
                sums.setdefault(year, {})[report] = sum(row[year] for row in rows.values())
        for agency, row in rows.items():
            for year, value in row.items():
                if (report, year) in CUT_OFF and agency == "DCYF":
                    continue
                if (report, year, agency) in MISLABELED:
                    check(f"FY{report} report, {agency} in FY{year}", value, MISLABELED[report, year, agency])
                    continue
                if agency != "All Others":
                    said.setdefault((year, agency), {})[report] = value
    for (year, agency), values in said.items():
        steady = {v for r, v in values.items() if year not in REVISED_AFTER.get(r, ())}
        if max(steady) - min(steady) > 1:
            raise ValueError(f"Reports disagree on {agency} in FY{year}: {values}")

    # Each report prints its own year's total. Use it unless a later report changed the year.
    totals: dict[int, int] = {}
    for year in sorted(sums):
        latest = sums[year][max(sums[year])]
        for report, value in sums[year].items():
            if year not in REVISED_AFTER.get(report, ()):
                check(f"FY{year} in the FY{report} report", value, latest, within=1)
        totals[year] = latest
        if year in reports:
            page = next(p for p in reports[year][2:5] if "payoutdistribution" in squash(p))
            printed = {dollars(m) for m in re.findall(r"\(\$(\d[\d,]+)\)|^Total\s+(\d[\d,]+)$", "\n".join(page), re.M) for m in m if m}
            check(f"FY{year} printed totals", len(printed), 1)
            printed = printed.pop()
            check(f"FY{year} printed total and table", printed, sums[year].get(year, latest), within=1)
            if abs(printed - latest) <= 1:
                totals[year] = printed
            print(f"FY{year}: report prints {printed:,}; its agencies add to {sums[year].get(year, latest):,}; we use {totals[year]:,}")

    figures = []

    def add(measure: str, year: int, value: int, category: str = "") -> None:
        figures.append(dict(government_id="wa", measure_id=measure, category=category, period_type="fiscal_year",
                            period=f"FY{year}", value=value, status="final", data_through=""))

    for year, total in totals.items():
        add("lawsuit_payouts", year, total)
        named = 0
        for agency, label in AGENCIES.items():
            values = said.get((year, agency))
            if not values or (agency == "DCYF" and year < 2019):  # printed as 0 before the department existed
                continue
            value = values[max(values)]
            named += value
            add("lawsuit_payouts", year, value, label)
        add("lawsuit_payouts", year, total - named, OTHER)

    sizes: dict[int, tuple[int, int]] = {}
    for report in newest_first:
        for year, pair in size_table(reports[report]).items():
            if abs(sum(pair) - totals[year]) <= 5:
                sizes.setdefault(year, pair)
    # The FY2006 size table adds to more than that year's total, so FY2006 is left out.
    check("years with payouts by size", sorted(sizes), list(range(2007, 2027)))
    for year, (large, small) in sizes.items():
        add("lawsuit_payouts_by_size", year, large, "Over $100,000")
        add("lawsuit_payouts_by_size", year, small, "Under $100,000")

    jobs: dict[int, int] = {}
    for report in newest_first:
        page = find(report, reports[report][8:20], "employmentindemnitypayouts")
        rows = {k: v for k, v in yearly_table(page).items() if not k.startswith("Total")}
        printed = [dollars(m) for m in re.findall(r"\d[\d,]{6,}", " ".join(c for line in page for c in cells(line)))]
        for year in range(report - 7, report + 1):
            value = sum(row[year] for row in rows.values())
            if year not in jobs and year > 2006:  # the FY2006 column has blank cells that shift its rows
                match = [p for p in printed if abs(p - value) <= 1]
                if not match:
                    raise ValueError(f"FY{report} report does not print {value:,} for FY{year} employment payouts")
                jobs[year] = match[0]
    for year, value in jobs.items():
        add("lawsuit_payouts_employment", year, value)

    # Through FY2023 one line covered staff and outside lawyers. Reports since FY2024 print two lines, but
    # for older years the first line still includes outside lawyers, so their totals count them twice.
    # Audited tort defense payments, in thousands, equal the old line less outside lawyers: 24,331 for
    # FY2022 and 32,697 for FY2023 (Annual Comprehensive Financial Report 2023, risk management note).
    defense: dict[int, int] = {}
    for report in [r for r in newest_first if r <= 2023]:
        rows = yearly_table(find(report, reports[report][5:19], "defensecosts", "agodefensecosts"))
        check(f"FY{report} report, defense rows", len(rows), 1)
        for year, value in next(iter(rows.values())).items():
            defense.setdefault(year, value)
    page = find(2026, reports[2026][10:20], "agodefensecosts", "saagcosts")
    rows = yearly_table(page)
    for year in (2024, 2025, 2026):
        staff, outside = rows["AGO Defense Costs"][year], rows["SAAG Costs"][year]
        defense[year] = staff + outside
        if f"{staff + outside:,}" not in " ".join(page):
            raise ValueError(f"The FY2026 report does not print {staff + outside:,} for FY{year}")
        add("lawsuit_defense_costs", year, staff, "Attorney General's Office")
        add("lawsuit_defense_costs", year, outside, "Outside lawyers")
    for year, value in defense.items():
        add("lawsuit_defense_costs", year, value)
    check("years covered", sorted(totals), list(range(2006, 2027)))
    check("employment years", sorted(jobs), list(range(2007, 2027)))
    check("defense years", sorted(defense), sorted(totals))

    # The notes below quote these pages.
    for report, words in [(2016, "$59.75m"), (2016, "contributed$49.75m"), (2020, "$51.18m"), (2020, "contributed$40m"),
                          (2020, "contributed$16.5m"), (2020, "$11.87m"), (2020, "newlyformedinjuly2018"),
                          (2026, "accountsfor$101minfy2023"), (2023, "fy2023includes$8,733,715paymentforspecialaag"),
                          (2022, "fy2022includes$4,415,788paymentforsaag")]:
        if words not in "".join(squash(page) for page in reports[report][:19]):
            raise ValueError(f"FY{report} report no longer says {words}")

    def note(period: int, text: str, kind: str = "context", category: str = "", measure: str = "lawsuit_payouts") -> dict:
        return dict(government_id="wa", measure_id=measure, category=category, period=f"FY{period}", kind=kind, note=text)

    audited = " This figure is from the FY{} report. Its Attorney General's Office part matches the state's audited annual report."
    notes = [
        note(2016, "One settlement over the Taylor Bridge Fire was $59.75 million. Insurers paid $49.75 million of it."),
        note(2017, "One landslide settlement was $51.18 million. Insurers paid $40 million of it."),
        note(2019, "Two settlements, over a vehicle accident and a landslide, came to about $41 million. Insurers paid about $28 million of that."),
        note(2023, "One child abuse settlement was $101 million."),
        note(2019, "The report says this department was newly formed in July 2018. Child welfare payouts before FY2019 are under Social "
                   "and Health Services.", "series_break", AGENCIES["DCYF"]),
        note(2019, "Child welfare claims moved to the new Department of Children, Youth, and Families this year.",
             "series_break", AGENCIES["DSHS"]),
        *(note(2022, "Page 3 of the FY2026 report shows a different amount for this agency in FY2022. Page 7 of that report "
                     "and four earlier reports agree on this one.", category=AGENCIES[a]) for a in ("DOC", "DOT")),
        note(2022, "DES reports since FY2024 show $33.2 million for this year, which counts outside lawyers twice." + audited.format(2022), measure="lawsuit_defense_costs"),
        note(2023, "DES reports since FY2024 show $56.6 million for this year and do not explain the change. Part of it appears to be "
             "outside lawyers counted twice." + audited.format(2023), measure="lawsuit_defense_costs"),
    ]

    def measure(name: str, label: str, definition: str) -> dict:
        return dict(id=name, label=label, basis="payment", unit="usd", definition=definition, source_id=ID)

    apart = "Do not add it to agency payments into the self-insurance account, which is the fund that pays these claims."
    measures = [
        measure("lawsuit_payouts", "Settlements and judgments paid",
                "What the state paid to settle tort claims or satisfy court judgments, by the agency the claim was about. A tort claim says the "
                "state caused harm. The reports call these payments indemnity. Includes claims settled without a lawsuit. Does not include the state's defense costs. Money that insurers "
                f"later paid back is not subtracted. {apart} All other agencies is the total less the agencies named that year, so its "
                "members change from year to year."),
        measure("lawsuit_payouts_by_size", "Settlements and judgments paid, by size",
                "The same payouts split by whether an incident cost more or less than $100,000. One incident can lead to several claims."),
        measure("lawsuit_payouts_employment", "Settlements and judgments paid on employment claims",
                "The part of the payouts that went to employment claims. Already included in settlements and judgments paid."),
        measure("lawsuit_defense_costs", "Cost of defending the state against tort claims",
                "Attorney General's Office costs plus outside lawyers hired as special assistant attorneys general. Separate from payouts. "
                f"{apart}"),
    ]
    source = {
        "id": ID,
        "title": "Tort Claim Indemnity Payout Analysis, fiscal years 2013 through 2026",
        "publisher": "Washington Department of Enterprise Services, Office of Risk Management",
        "url": FILES + REPORTS[2026],
        "index_url": INDEX,
        "files": [FILES + path for path in REPORTS.values()],
        "retrieved_at": date.today().isoformat(),
        "data_through": "2026-06",
        "covers": "Settlements and court judgments paid on tort claims against state agencies, July 2005 through June 2026, and the cost of "
                  "defending the state. Fourteen yearly reports. Includes claims against the state ferries.",
        "leaves_out": "The University of Washington. Refunds from insurers, which are not subtracted. How many claims were paid, and separate "
                      "amounts for settlements and for judgments. Each report names only the four or five agencies with the largest amounts.",
        "update_cadence": "Yearly, between August and October. Each report restates the previous seven years.",
    }
    folder = contract.write_source(source, measures, figures, notes=notes)
    saved = contract.read_source(folder)["figures"]
    check("saved rows", len(saved), len(figures))
    for item in measures:
        rows = [r for r in saved if r["measure_id"] == item["id"]]
        print(f"{item['id']}: {len(rows)} rows, {min(r['period'] for r in rows)} to {max(r['period'] for r in rows)}")
    print(f"{ID}: {len(saved)} rows, {len(notes)} notes")


if __name__ == "__main__":
    main()
