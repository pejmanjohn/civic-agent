#!/usr/bin/env python3
"""Extract Seattle's General Fund budgetary comparison (schedule C-1) from the
ACFR PDF into jurisdictions/seattle/data/acfr-budget-vs-actual/summary.json.

Top-line totals only, budgetary basis, thousands. Two walls travel with every
number: EXPENDITURES INCLUDE ENCUMBRANCES, and budgetary basis is neither GAAP
nor the SAO FIT filed basis.

Requires poppler's pdftotext (brew install poppler). Seattle's PDF filename
convention changes yearly - discover the current link on the landing page,
download, then run:

    python3 extract_acfr_budget_vs_actual.py --pdf /path/to/seattle-acfr.pdf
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
OUT_PATH = ROOT / "jurisdictions" / "seattle" / "data" / "acfr-budget-vs-actual" / "summary.json"
LANDING_PAGE = (
    "https://www.seattle.gov/city-finance/financial-and-audit-reports/"
    "annual-financial-reports/annual-comprehensive-financial-report"
)

C1_HEADER = re.compile(r"MAJOR GOVERNMENTAL - GENERAL FUND")
YEAR_ENDED = re.compile(r"For the Year Ended December 31, (\d{4})")
NUMBER = re.compile(r"\(?-?[\d,]+\)?|—")


def parse_number(token: str) -> float:
    token = token.strip()
    if token == "—":
        return 0.0
    token = token.replace("$", "").replace(",", "")
    negative = token.startswith("(") and token.endswith(")")
    token = token.strip("()")
    value = float(token)
    return -value if negative else value


def numbers_after(label: str, pages: list[str], count: int) -> list[float]:
    for page in pages:
        for line in page.splitlines():
            stripped = line.strip()
            if stripped.startswith(label):
                remainder = stripped[len(label):]
                tokens = [t for t in NUMBER.findall(remainder) if t == "—" or any(c.isdigit() for c in t)]
                if len(tokens) >= count:
                    return [parse_number(t) for t in tokens[:count]]
    raise SystemExit(f"Label not found with {count} numbers on C-1 pages: {label!r}")


def pdftotext(pdf: Path) -> list[str]:
    if shutil.which("pdftotext") is None:
        raise SystemExit("pdftotext not found - install poppler (brew install poppler).")
    with tempfile.NamedTemporaryFile(suffix=".txt") as handle:
        subprocess.run(["pdftotext", "-layout", str(pdf), handle.name], check=True)
        return Path(handle.name).read_text(encoding="utf-8", errors="replace").split("\f")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--pdf", required=True, type=Path, help="Downloaded Seattle ACFR PDF")
    args = parser.parse_args()

    pages = pdftotext(args.pdf)
    c1_pages = []
    c1_page_numbers = []
    for index, page in enumerate(pages):
        if C1_HEADER.search(page) and "BUDGET AND ACTUAL" in page:
            c1_pages.append(page)
            c1_page_numbers.append(index + 1)
    if not c1_pages:
        raise SystemExit("Schedule C-1 (General Fund budget and actual) not found.")

    report_year = int(YEAR_ENDED.search(c1_pages[0]).group(1))

    revenues = numbers_after("Total Revenues", c1_pages, 5)
    expenditures = numbers_after("Total Expenditures and Encumbrances", c1_pages, 5)
    other_financing = numbers_after("Total Other Financing Sources (Uses)", c1_pages, 5)
    net_change = numbers_after("Net Change in Fund Balance", c1_pages, 5)
    beginning = numbers_after("Fund Balance - Beginning of Year", c1_pages, 1)[0]
    non_budgetary = numbers_after("Non-Budgetary Revenues/(Expenditures)", c1_pages, 1)[0]
    ending = numbers_after("Fund Balance - End of Year", c1_pages, 1)[0]

    validations = {
        "revenue_variance_recomputes": revenues[4] == revenues[3] - revenues[1],
        "expenditure_variance_recomputes": expenditures[4] == expenditures[3] - expenditures[1],
        "change_column_is_original_minus_final": expenditures[2] == expenditures[0] - expenditures[1],
        "net_change_cross_foots": net_change[3] == revenues[3] - expenditures[3] + other_financing[3],
        "fund_balance_rolls_forward": ending == beginning + net_change[3] + non_budgetary,
    }
    failed = [name for name, passed in validations.items() if not passed]
    if failed:
        raise SystemExit(f"Validation failures: {failed}")

    def row(values: list[float]) -> dict:
        return {
            "original": values[0],
            "final": values[1],
            "change": values[2],
            "actual": values[3],
            "variance": values[4],
        }

    summary = {
        "government": "City of Seattle",
        "report_fiscal_year": report_year,
        "budget_period": f"fiscal year {report_year}",
        "decision_grade": True,
        "basis": (
            "Budgetary basis (not GAAP), in thousands of dollars. "
            "EXPENDITURES INCLUDE ENCUMBRANCES."
        ),
        "general_fund": {
            "revenues": row(revenues),
            "expenditures_and_encumbrances": row(expenditures),
            "other_financing_sources_uses": row(other_financing),
            "net_change_in_fund_balance": row(net_change),
            "fund_balance_beginning": beginning,
            "non_budgetary_items": non_budgetary,
            "fund_balance_ending": ending,
        },
        "units": "thousands",
        "validations": validations,
        "provenance": {
            "landing_page": LANDING_PAGE,
            "pdf_sha256": hashlib.sha256(args.pdf.read_bytes()).hexdigest(),
            "pdf_pages_c1": c1_page_numbers,
            "extraction": "pdftotext -layout + C-1 header regex + label parse",
        },
    }
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUT_PATH.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {OUT_PATH.relative_to(ROOT)} (FY{report_year}, C-1 pages {c1_page_numbers})")


if __name__ == "__main__":
    sys.exit(main())
