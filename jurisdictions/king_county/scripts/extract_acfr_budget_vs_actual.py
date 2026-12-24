#!/usr/bin/env python3
"""Extract King County's General Fund budgetary comparison from the ACFR PDF.

Produces jurisdictions/king_county/data/acfr-budget-vs-actual/summary.json:
top-line budget-vs-actual totals (budgetary basis, thousands) with page-level
provenance and arithmetic validations.

THE BIENNIAL TRAP: King County budgets biennially but reports annually. Only
EVEN-year ACFRs carry biennium-cumulative actuals against the biennial budget;
odd-year reports show year-1 actuals against the full biennial budget and
their variances are meaningless. The extractor stamps `decision_grade`
accordingly and refuses to emit variances for odd years.

Requires poppler's pdftotext (brew install poppler). The ACFR PDF URL carries
rotating rev/hash query params - discover the current link on the landing
page, download, then run:

    python3 extract_acfr_budget_vs_actual.py --pdf /path/to/kc-acfr.pdf
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
OUT_PATH = ROOT / "jurisdictions" / "king_county" / "data" / "acfr-budget-vs-actual" / "summary.json"
LANDING_PAGE = (
    "https://kingcounty.gov/en/dept/executive-services/about-king-county/business-operations/"
    "finance-business-operations/financial-management/acfr"
)

# Title wording drifts between editions: "Budget to Actual" (2024) vs
# "Budget and Actual" (2023).
SCHEDULE_TITLE = re.compile(r"Budget (to|and) Actual", re.IGNORECASE)
YEAR_ENDED = re.compile(r"For the Year Ended December 31, (\d{4})")
BIENNIUM = re.compile(r"(\d{4})-(\d{4}) BUDGETED AMOUNTS")

NUMBER = re.compile(r"\(?-?[\d,]+\)?")


def parse_number(token: str) -> float:
    token = token.strip().replace("$", "").replace(",", "")
    negative = token.startswith("(") and token.endswith(")")
    token = token.strip("()")
    value = float(token)
    return -value if negative else value


def numbers_after(label: str, lines: list[str], count: int) -> list[float]:
    for line in lines:
        if line.strip().startswith(label):
            tokens = [t for t in NUMBER.findall(line[len(label) + line.index(label):]) if any(c.isdigit() for c in t)]
            if len(tokens) < count:
                raise SystemExit(f"Expected {count} numbers after {label!r}, found {len(tokens)}: {line!r}")
            return [parse_number(t) for t in tokens[:count]]
    raise SystemExit(f"Label not found in schedule: {label!r}")


def pdftotext(pdf: Path) -> list[str]:
    if shutil.which("pdftotext") is None:
        raise SystemExit("pdftotext not found - install poppler (brew install poppler).")
    with tempfile.NamedTemporaryFile(suffix=".txt") as handle:
        subprocess.run(["pdftotext", "-layout", str(pdf), handle.name], check=True)
        return Path(handle.name).read_text(encoding="utf-8", errors="replace").split("\f")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--pdf", required=True, type=Path, help="Downloaded King County ACFR PDF")
    args = parser.parse_args()

    pages = pdftotext(args.pdf)
    schedule = None
    page_number = None
    for index, page in enumerate(pages):
        if SCHEDULE_TITLE.search(page) and "General Fund" in page and "REVENUES" in page:
            schedule, page_number = page, index + 1
            break
    if schedule is None:
        raise SystemExit("General Fund budgetary comparison schedule not found (title regex).")

    report_year = int(YEAR_ENDED.search(schedule).group(1))
    biennium_match = BIENNIUM.search(schedule)
    biennium = f"{biennium_match.group(1)}-{biennium_match.group(2)}"
    decision_grade = report_year == int(biennium_match.group(2))
    if not decision_grade:
        raise SystemExit(
            f"REFUSING to extract: FY{report_year} is year 1 of the {biennium} biennium. "
            "Odd-year KC ACFRs show partial-biennium actuals against the full biennial "
            "budget; their variances are meaningless. Wait for the even-year report."
        )

    lines = schedule.splitlines()
    revenues = numbers_after("Total revenues", lines, 4)
    expenditures = numbers_after("Total expenditures", lines, 4)
    excess = numbers_after("Excess (deficiency)", lines, 4)
    adjustment = numbers_after("Adjustment from budgetary basis", lines, 1)[0]
    net_change = numbers_after("Net change in fund balance", lines, 1)[0]
    beginning_restated = numbers_after("Fund balance - beginning as restated", lines, 1)[0]
    ending = numbers_after("Fund balance - ending", lines, 1)[0]

    validations = {
        "revenue_variance_recomputes": revenues[3] == revenues[2] - revenues[1],
        "expenditure_variance_recomputes": expenditures[3] == expenditures[1] - expenditures[2],
        "excess_cross_foots": excess[2] == revenues[2] - expenditures[2],
        "net_change_ties": net_change == excess[2] + adjustment,
        "fund_balance_rolls_forward": ending == beginning_restated + net_change,
    }
    failed = [name for name, passed in validations.items() if not passed]
    if failed:
        raise SystemExit(f"Validation failures: {failed}")

    def row(values: list[float]) -> dict:
        return {"original": values[0], "final": values[1], "actual": values[2], "variance": values[3]}

    summary = {
        "government": "King County, Washington",
        "report_fiscal_year": report_year,
        "budget_period": f"{biennium} biennium",
        "decision_grade": decision_grade,
        "decision_grade_note": (
            "Even-year report: actuals are biennium-cumulative against the biennial budget."
            if decision_grade
            else "ODD-YEAR REPORT: actuals cover year 1 only against the full biennial budget; "
            "variances are NOT over/underspend signals. Do not answer budget-vs-actual from this year."
        ),
        "basis": "Budgetary basis (not GAAP), in thousands of dollars.",
        "general_fund": {
            "revenues": row(revenues),
            "expenditures": row(expenditures),
            "excess_deficiency": row(excess),
            "budgetary_to_gaap_adjustment": adjustment,
            "net_change_in_fund_balance": net_change,
            "fund_balance_beginning_restated": beginning_restated,
            "fund_balance_ending": ending,
        },
        "units": "thousands",
        "validations": validations,
        "provenance": {
            "landing_page": LANDING_PAGE,
            "pdf_sha256": hashlib.sha256(args.pdf.read_bytes()).hexdigest(),
            "pdf_page": page_number,
            "extraction": "pdftotext -layout + title-regex page location + label parse",
        },
    }
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUT_PATH.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {OUT_PATH.relative_to(ROOT)} (FY{report_year}, decision_grade={decision_grade})")


if __name__ == "__main__":
    sys.exit(main())
