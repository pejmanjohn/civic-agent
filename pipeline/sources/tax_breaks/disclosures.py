"""Build the public, screened snapshot from DOR IncRpt table exports.

Use python3 disclosures.py DIRECTORY with one YEAR.json per report. Each file
is the visible table's rows (lists of cell strings), in page order including
the repeated heading and account grouping rows. Keep those files outside
the checkout. Never publish raw rows, account identifiers or uncertain names.
"""

import json
import re
import sys
from collections import Counter, defaultdict
from decimal import Decimal
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1]))
import privacy

HEADER = ["Account Id", "Business Name", "Non Disclosure", "Program", "Amount", "Annual Deferral Amount"]
YEARS = range(2013, 2026)
COUNTS = [2513, 2501, 2061, 2192, 2470, 2388, 2137, 2032, 1624, 1554, 1465, 1412, 1316]
SUFFIX = re.compile(r"\b(?:L L C|LLC|INC|LTD|LLP|LP|COMPANY|CORPORATION|CORP|INCORPORATED|LIMITED|CO)\.?$")
EXCLUDE = re.compile(
    r"\b(?:NONPROFIT|UNIVERSITY|DISTRICT|FOUNDATION|SCHOOL|CHARITY|CHURCH|ASSOCIATION|HOSPITAL|PUBLIC|CLUB|COUNCIL|COLLEGE|TRUST|FAMILY|STATE OF)\b"
)
MINIMUM = 100_000
# 2025 Descriptive Statistics, calendar 2024. Controls include all filers,
# before screening. Some programs changed between the report and the portal.
CONTROLS = {
    "High Technology Sales & Use Tax Deferral": (18, 241002504),
    "Equitable Access B&O Tax Credit": (14, 5902363),
    "Public Research Institution Machinery & Equipment Sales & Use Tax Exemption": (5, 6907627),
    "High Unemployment County Sales & Use Tax Deferral": (43, 23227639),
}


def eligible(company):
    return privacy.organization(company) and SUFFIX.search(company) and not EXCLUDE.search(company)


def verify(controls):
    if len(controls) != len(CONTROLS):
        raise ValueError("Missing DOR controls")
    for program, (accounts, amount) in controls.items():
        actual = accounts, round(Decimal(amount))
        if actual != CONTROLS[program]:
            raise ValueError(f"{program}: {actual} vs {CONTROLS[program]}")


def read_year(directory, year, count):
    records = set()
    account = None
    pages = lines = 0
    for row in json.loads((directory / f"{year}.json").read_text()):
        if row == HEADER:
            pages += 1
        elif len(row) == 1 and row[0]:
            account = row[0]
        elif len(row) == 6 and account and not row[0]:
            lines += 1
            _, company, withheld, program, amount, annual = row
            if withheld:
                continue
            records.add(
                (
                    account,
                    company,
                    program,
                    Decimal(amount.replace(",", "")),
                    Decimal(annual.replace(",", "")) if annual else None,
                )
            )
        else:
            raise ValueError(f"Unexpected disclosure layout in {year}")
    if (lines, pages) != (count, (count + 99) // 100):
        raise ValueError(f"{year}: {lines} records on {pages} pages")
    return records


def screen(directory):
    output = defaultdict(list)
    controls = {}
    for year, count in zip(YEARS, COUNTS, strict=True):
        records = read_year(directory, year, count)
        accounts, amounts = defaultdict(set), Counter()
        totals, annuals = Counter(), Counter()
        incomplete = set()
        for account, company, program, amount, annual in records:
            accounts[program].add(account)
            amounts[program] += amount
            if not eligible(company):
                continue
            key = company, program
            totals[key] += amount
            if "Defer" in program:
                if annual:
                    annuals[key] += annual
                elif amount:
                    incomplete.add(key)
            elif annual:
                raise ValueError("Unexpected annual deferral")
        if year == 2024:
            controls = {p: (len(accounts[p]), str(amounts[p])) for p in CONTROLS}
            verify(controls)
        for key, amount in sorted(totals.items()):
            company, program = key
            if amount >= MINIMUM and len(accounts[program]) >= 3:
                item = dict(company=company, program=program)
                if "Defer" in program:
                    item["project_total_never_add_across_years"] = str(amount)
                    if key in annuals and key not in incomplete:
                        item["annual_deferral"] = str(annuals[key])
                else:
                    item["claimed"] = str(amount)
                output[year].append(item)
    (HERE / "companies.json").write_text(json.dumps(output, indent=2, sort_keys=True) + "\n")
    (HERE / "controls.json").write_text(json.dumps(controls, indent=2, sort_keys=True) + "\n")
    print(sum(map(len, output.values())), "company-program-years")


if __name__ == "__main__":
    screen(Path(sys.argv[1]))
