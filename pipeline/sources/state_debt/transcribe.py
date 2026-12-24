"""Refresh schedules.csv from pdftotext -layout output for the two pinned editions.

Run python3 transcribe.py FY2017.txt FY2026.txt. Printed pages 191-194,
290-291, 300-303 in 2017 and 217-224, 346, 354-355 in 2026.
"""

import csv
import re
import sys
from pathlib import Path

OLD = "go revenue certificates capital government business_go business_revenue business_certificates business_capital business total income_share per_person"
NEW = "go revenue certificates leases subscriptions installments government business_revenue business_certificates business_leases business_subscriptions business_installments business total income_share per_person"
MARGIN = "mean rate limit repeated_limit peak available bond_capacity subject authorization unused_percent"


def columns(page, width):
    for line in page.splitlines():
        cells = re.findall(r"(?<!\S)(?:[\d,.]+%?|[—-])(?=\s|$)", line)
        if len(cells) >= width:
            yield [s.replace(",", "").rstrip("%") if s not in ("—", "-") else "" for s in cells[-width:]]


def schedules(year, path):
    pages = [""] + Path(path).read_text().split("\f")
    old = year == 2017
    assert len(pages) - 2 == (336 if old else 386)
    for table, names, first in [
        (10, OLD if old else NEW, 308 if old else 363),
        (11, MARGIN, 310 if old else 364),
    ]:
        rows = list(columns(pages[first], 4 if old else 10))
        if old:
            rows = [a + b for a, b in zip(rows, columns(pages[first + 1], 6), strict=True)]
        assert list(map(int, rows[0])) == list(range(year, year - 10, -1))
        for name, values in zip(names.split(), rows[1:]):
            yield [year, table, name, year, *values]

    left = pages[298 if old else 355].split("Debt service:")[1].split("Total Expenditures")[0]
    service = list(columns(left, 4 if old else 10))
    if old:
        right = list(columns(pages[299], 6))
        end = next(i for i, r in enumerate(right) if r[0] == "37111")
        service = [a + b for a, b in zip(service, right[end - 2 : end], strict=True)]
    for name, values in zip(["principal", "interest"], service, strict=True):
        yield [year, 4, name, year, *values]

    for i in range(199, 203) if old else range(226, 234):
        page = pages[i]
        plans = re.findall(r"\(([A-Z]{3,})\) Plan ([123/]+)", page)
        ratios = re.findall(r"Plan fiduciary net position as a percentage.*\n([^\n]+)", page)
        for (plan, number), line in zip(plans, ratios, strict=True):
            values = re.findall(r"([\d.]+)\s*%", line)
            start = 2016 if old else 2025 if i % 2 == 0 else 2020
            assert len(values) == (3 if old else 5)
            yield [year, "RSI", plan + " " + number, start, *values]


if __name__ == "__main__":
    with Path(__file__).with_name("schedules.csv").open("w", newline="") as f:
        writer = csv.writer(f, lineterminator="\n")
        writer.writerow(["edition", "schedule", "row", "first_year", *[f"year-{i}" for i in range(10)]])
        for edition, path in zip([2017, 2026], sys.argv[1:], strict=True):
            for row in schedules(edition, path):
                writer.writerow(row + [""] * (14 - len(row)))
