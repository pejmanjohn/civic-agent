#!/usr/bin/env python3
"""Extract Seattle's budgetary comparison schedules from the ACFR PDF.

Outputs (all under jurisdictions/seattle/data/acfr-budget-vs-actual/):
- summary.json: General Fund (schedule C-1) top-line totals.
- departments.jsonl: C-1 per-department/program expenditure rows plus computed
  department subtotals.
- funds.jsonl: one row per annually budgeted governmental fund across ALL
  budget-vs-actual schedules (C-1 General Fund, C-2 Transportation, C-3
  special revenue, C-4 debt service, C-5 capital projects, C-6 permanent).
  The FY2024 edition prints the same schedules under D-11..D-14 labels;
  rows are keyed by the fund-category prefix, not the printed label.
- allfunds-summary.json: all-funds rollup across those schedules. Annually
  budgeted governmental funds only - NOT the full citywide budget.

Budgetary basis, thousands. Two walls travel with every number: EXPENDITURES
INCLUDE ENCUMBRANCES, and budgetary basis is neither GAAP nor the SAO FIT
filed basis.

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
DEPT_OUT_PATH = OUT_PATH.parent / "departments.jsonl"
FUNDS_OUT_PATH = OUT_PATH.parent / "funds.jsonl"
ALLFUNDS_OUT_PATH = OUT_PATH.parent / "allfunds-summary.json"
LANDING_PAGE = (
    "https://www.seattle.gov/city-finance/financial-and-audit-reports/"
    "annual-financial-reports/annual-comprehensive-financial-report"
)

C1_HEADER = re.compile(r"MAJOR GOVERNMENTAL - GENERAL FUND")
YEAR_ENDED = re.compile(r"For the Year Ended December 31, (\d{4})")
NUMBER = re.compile(r"\(?-?[\d,]+\)?|—")

# --- Department-level parsing (C-1 expenditure section) ---------------------
#
# Layout: all-caps DEPARTMENT headers (occasionally wrapped onto a second
# all-caps line, and repeated at page breaks) with indented mixed-case program
# sub-rows carrying five columns (Original | Final | Change | Actual |
# Variance). Departments with no program breakdown carry their five values on
# the header line itself. The PDF prints no per-department subtotals - if it
# ever starts to ("Total <dept>" rows), the printed values win and computed
# sums are validated against them.

EXPENDITURE_SECTION_START = "EXPENDITURES AND ENCUMBRANCES"
EXPENDITURE_SECTION_END = "Total Expenditures and Encumbrances"
VALUE_TOKEN = re.compile(r"^(?:—|\(?\$?[\d,]+\)?)$")
PAGE_NOISE = [
    re.compile(pattern)
    for pattern in (
        r"MAJOR GOVERNMENTAL - GENERAL FUND",
        r"SCHEDULE OF REVENUES",
        r"^Page \d+ of \d+",
        r"^For the Year Ended December 31",
        r"^\(In Thousands\)$",
        r"^Budgeted Amounts$",
        r"^Original\s+Final\s+Change\s+Actual\s+Variance$",
        r"^Required Supplementary Information$",
        r"^The City of Seattle$",
        r"^\d+$",
    )
]
PROGRAM_ROW_BAND = (140, 250)  # FY2024 prints 146 program rows, FY2025 163; a dropped page loses ~30
DEPARTMENT_BAND = (25, 80)
TOTAL_REL_TOLERANCE = 0.001  # +/-0.1% vs the schedule's printed grand totals
CROSS_FOOT_TOLERANCE = 1.0  # thousands; printed columns round independently


def is_all_caps(name: str) -> bool:
    return name == name.upper() and any(c.isalpha() for c in name)


def split_data_row(stripped: str) -> tuple[str, list[str]]:
    """Split a C-1 line into (label, trailing value tokens).

    Collects at most five value-shaped tokens from the right so labels that
    start with numbers ('911 Call Response', '2008 Parks Levy') stay intact.
    """
    tokens = stripped.split()
    values: list[str] = []
    index = len(tokens)
    while index > 0 and len(values) < 5 and VALUE_TOKEN.match(tokens[index - 1]):
        values.append(tokens[index - 1])
        index -= 1
    values.reverse()
    return " ".join(tokens[:index]), values


def parse_departments(c1_pages: list[str]) -> dict[str, dict]:
    """Parse expenditure department/program rows from the C-1 pages.

    Returns an insertion-ordered dict: department name ->
    {"programs": [(program, [5 values])], "direct": [5 values] | None,
     "printed_total": [5 values] | None}.
    """
    departments: dict[str, dict] = {}
    in_section = False
    current: str | None = None
    header_parts: list[str] = []
    program_prefix: str | None = None

    def finalize_header() -> None:
        nonlocal current, header_parts
        if not header_parts:
            return
        name = " ".join(header_parts)
        header_parts = []
        # Continuation headers at page breaks reuse the existing entry.
        departments.setdefault(name, {"programs": [], "direct": None, "printed_total": None})
        current = name

    for page in c1_pages:
        for raw_line in page.splitlines():
            stripped = raw_line.strip()
            if not stripped:
                continue
            if not in_section:
                if stripped == EXPENDITURE_SECTION_START:
                    in_section = True
                continue
            if stripped.startswith(EXPENDITURE_SECTION_END):
                if header_parts or program_prefix:
                    raise SystemExit(
                        f"C-1 parse: dangling header/program wrap at section end: "
                        f"{header_parts or program_prefix!r}"
                    )
                return departments
            if any(noise.search(stripped) for noise in PAGE_NOISE):
                continue
            label, value_tokens = split_data_row(stripped)
            if value_tokens and len(value_tokens) != 5:
                raise SystemExit(f"C-1 parse: expected 5 value columns, got {len(value_tokens)}: {stripped!r}")
            if value_tokens and not label:
                raise SystemExit(f"C-1 parse: value row without a label: {stripped!r}")
            if len(value_tokens) == 5:
                values = [parse_number(token) for token in value_tokens]
                if program_prefix is not None:
                    label = f"{program_prefix} {label}"
                    program_prefix = None
                    if current is None:
                        raise SystemExit(f"C-1 parse: program row before any department: {label!r}")
                    departments[current]["programs"].append((label, values))
                elif label.startswith("Total "):
                    if current is None:
                        raise SystemExit(f"C-1 parse: printed subtotal outside a department: {label!r}")
                    departments[current]["printed_total"] = values
                elif is_all_caps(label):
                    if header_parts:
                        raise SystemExit(f"C-1 parse: wrapped header carries values: {label!r}")
                    entry = departments.setdefault(
                        label, {"programs": [], "direct": None, "printed_total": None}
                    )
                    if entry["direct"] is not None or entry["programs"]:
                        raise SystemExit(f"C-1 parse: department appears twice with values: {label!r}")
                    entry["direct"] = values
                    current = label
                else:
                    finalize_header()
                    if current is None:
                        raise SystemExit(f"C-1 parse: program row before any department: {label!r}")
                    if departments[current]["direct"] is not None:
                        raise SystemExit(
                            f"C-1 parse: department {current!r} mixes an inline value row with program rows"
                        )
                    departments[current]["programs"].append((label, values))
            elif is_all_caps(label):
                if program_prefix is not None:
                    raise SystemExit(f"C-1 parse: program wrap ran into a header: {label!r}")
                header_parts.append(label)
            else:
                finalize_header()
                if program_prefix is not None:
                    raise SystemExit(f"C-1 parse: two consecutive program name wraps: {label!r}")
                program_prefix = label
    raise SystemExit("C-1 expenditure section end (Total Expenditures and Encumbrances) not found.")


def build_department_rows(departments: dict[str, dict]) -> tuple[list[dict], list[str]]:
    """Flatten parsed departments into JSONL rows plus validation failures."""
    columns = ("original", "final", "change", "actual", "variance")
    rows: list[dict] = []
    failures: list[str] = []

    def make_row(department: str, program: str | None, values: list[float], row_type: str) -> dict:
        row = {"department": department, "program": program}
        row.update(dict(zip(columns, values)))
        row["row_type"] = row_type
        return row

    for name, entry in departments.items():
        program_rows: list[tuple[str | None, list[float]]] = []
        if entry["direct"] is not None:
            program_rows.append((None, entry["direct"]))
        program_rows.extend(entry["programs"])
        if not program_rows:
            failures.append(f"department {name!r} has no rows")
            continue
        for program, values in program_rows:
            rows.append(make_row(name, program, values, "program"))
        computed = [sum(values[i] for _, values in program_rows) for i in range(5)]
        printed = entry["printed_total"]
        if printed is not None and any(
            abs(p - c) > CROSS_FOOT_TOLERANCE for p, c in zip(printed, computed)
        ):
            failures.append(
                f"department {name!r} printed subtotal {printed} != computed {computed}"
            )
        subtotal = make_row(name, None, printed if printed is not None else computed, "department_total")
        subtotal["subtotal_source"] = "printed" if printed is not None else "computed"
        rows.append(subtotal)
    return rows, failures


def validate_departments(rows: list[dict], expenditures: list[float]) -> dict:
    program_rows = [row for row in rows if row["row_type"] == "program"]
    department_names = {row["department"] for row in rows if row["row_type"] == "department_total"}

    def sums_to_total(column: str, total_index: int) -> bool:
        total = expenditures[total_index]
        summed = sum(row[column] for row in program_rows)
        return abs(summed - total) <= abs(total) * TOTAL_REL_TOLERANCE

    return {
        "program_actuals_sum_to_total_expenditures": sums_to_total("actual", 3),
        "program_originals_sum_to_total_expenditures": sums_to_total("original", 0),
        "program_finals_sum_to_total_expenditures": sums_to_total("final", 1),
        "every_row_variance_is_actual_minus_final": all(
            abs(row["variance"] - (row["actual"] - row["final"])) <= CROSS_FOOT_TOLERANCE
            for row in rows
        ),
        "every_row_change_is_original_minus_final": all(
            abs(row["change"] - (row["original"] - row["final"])) <= CROSS_FOOT_TOLERANCE
            for row in rows
        ),
        "police_department_present": "POLICE" in department_names,
        "parks_department_present": any("PARKS" in name for name in department_names),
        "program_row_count_in_band": PROGRAM_ROW_BAND[0] <= len(program_rows) <= PROGRAM_ROW_BAND[1],
        "department_count_in_band": DEPARTMENT_BAND[0] <= len(department_names) <= DEPARTMENT_BAND[1],
    }


def parse_number(token: str) -> float:
    token = token.strip()
    if token == "—":
        return 0.0
    token = token.replace("$", "").replace(",", "")
    negative = token.startswith("(") and token.endswith(")")
    token = token.strip("()")
    value = float(token)
    return -value if negative else value


def numbers_after(
    label: str, pages: list[str], count: int, required: bool = True
) -> list[float] | None:
    for page in pages:
        for line in page.splitlines():
            stripped = line.strip()
            if stripped.startswith(label):
                remainder = stripped[len(label):]
                tokens = [t for t in NUMBER.findall(remainder) if t == "—" or any(c.isdigit() for c in t)]
                if len(tokens) >= count:
                    return [parse_number(t) for t in tokens[:count]]
    if required:
        raise SystemExit(f"Label not found with {count} numbers on schedule pages: {label!r}")
    return None


# --- Other budgeted funds (schedules C-2..C-6) -------------------------------
#
# One budgetary comparison per annually budgeted governmental fund, one fund
# per page (C-2 Transportation spans two pages; header repeats). FY2025 labels
# them C-2..C-6; FY2024 prints the identical schedules as D-11..D-14 (its C-3
# is pension RSI), so funds are keyed by the category prefix in the title line
# ("SPECIAL REVENUE - PARKS AND RECREATION FUND"), never by the printed label.
# Every fund page prints Total Expenditures and Encumbrances, Total Other
# Financing Sources (Uses), and Net Change in Fund Balance; FY2024 omits the
# Total Revenues row when the revenues section has a single line, so revenues
# fall back to summing the section rows (cross-footed against the printed Net
# Change, which keeps the check real). No schedule with more than one fund
# prints a cross-fund total in either year.

FUND_SCHEDULE_TITLE = "CHANGES IN FUND BALANCE - BUDGET AND ACTUAL"
FUND_CATEGORY_TO_SCHEDULE = {
    "MAJOR GOVERNMENTAL": "C-2",  # General Fund is C-1 and parsed above
    "SPECIAL REVENUE": "C-3",
    "DEBT SERVICE": "C-4",
    "CAPITAL PROJECTS": "C-5",
    "PERMANENT": "C-6",
}
FUND_HEADER = re.compile(
    r"^([A-Z]-\d+)\s+(" + "|".join(FUND_CATEGORY_TO_SCHEDULE) + r") - (.+? FUND)\s*\d*$"
)
FUND_COUNT_BANDS = {"C-2": (1, 1), "C-3": (15, 25), "C-4": (2, 6), "C-5": (25, 40), "C-6": (1, 3)}
FUND_COLUMNS = ("original", "final", "change", "actual", "variance")
REVENUES_SECTION_START = "REVENUES"
OTHER_FINANCING_SECTION_START = "OTHER FINANCING SOURCES (USES)"


def column_dict(values: list[float]) -> dict:
    return dict(zip(FUND_COLUMNS, values))


def find_fund_pages(pages: list[str]) -> list[dict]:
    """Locate budget-vs-actual fund pages and group consecutive pages per fund.

    Returns [{"printed_schedule", "schedule", "fund_category", "fund_name",
    "page_numbers", "pages"}] in document order, excluding the General Fund
    (C-1, parsed separately). Any budget-vs-actual page whose title line does
    not parse is a hard error - that is how a new cross-fund totals page or a
    layout change would surface.
    """
    groups: list[dict] = []
    for index, page in enumerate(pages):
        if FUND_SCHEDULE_TITLE not in page:
            continue
        match = None
        for line in page.splitlines():
            match = FUND_HEADER.match(line.strip())
            if match:
                break
        if not match:
            raise SystemExit(
                f"Budget-vs-actual page {index + 1} has no parsable fund title line."
            )
        printed_schedule, category, fund_name = match.group(1), match.group(2), match.group(3)
        if category == "MAJOR GOVERNMENTAL" and fund_name == "GENERAL FUND":
            continue
        schedule = FUND_CATEGORY_TO_SCHEDULE[category]
        previous = groups[-1] if groups else None
        if (
            previous is not None
            and previous["schedule"] == schedule
            and previous["fund_name"] == fund_name
            and previous["page_numbers"][-1] == index
        ):
            previous["page_numbers"].append(index + 1)
            previous["pages"].append(page)
            continue
        if any(g["schedule"] == schedule and g["fund_name"] == fund_name for g in groups):
            raise SystemExit(f"Fund appears twice non-consecutively: {schedule} {fund_name!r}")
        groups.append(
            {
                "printed_schedule": printed_schedule,
                "schedule": schedule,
                "fund_category": category,
                "fund_name": fund_name,
                "page_numbers": [index + 1],
                "pages": [page],
            }
        )
    if not groups:
        raise SystemExit("No C-2..C-6 budget-vs-actual fund pages found.")
    return groups


def sum_revenue_section(group: dict) -> list[float]:
    """Fallback when a fund page omits the Total Revenues row (FY2024 prints
    no total when the revenues section has a single line): sum the section's
    printed rows. Refuses to guess when the section carries its own subtotals
    (e.g. Total Taxes) - those layouts always print Total Revenues."""
    rows: list[list[float]] = []
    for page in group["pages"]:
        in_section = False
        for raw_line in page.splitlines():
            stripped = raw_line.strip()
            if not stripped:
                continue
            if stripped == REVENUES_SECTION_START:
                in_section = True
                continue
            if stripped == EXPENDITURE_SECTION_START:
                in_section = False
                continue
            if not in_section:
                continue
            tokens = [t for t in stripped.split() if t != "$"]
            values: list[str] = []
            index = len(tokens)
            while index > 0 and len(values) < 5 and VALUE_TOKEN.match(tokens[index - 1]):
                values.append(tokens[index - 1])
                index -= 1
            if len(values) != 5 or index == 0:
                continue
            label = " ".join(tokens[:index])
            if label.startswith("Total "):
                raise SystemExit(
                    f"{group['fund_name']}: revenue subtotal {label!r} present "
                    "but no printed Total Revenues row"
                )
            rows.append([parse_number(t) for t in reversed(values)])
    if not rows:
        raise SystemExit(f"{group['fund_name']}: no revenue rows found to sum")
    return [sum(row[i] for row in rows) for i in range(5)]


def parse_fund_schedules(pages: list[str]) -> list[dict]:
    """Parse every non-General-Fund budget-vs-actual schedule into fund rows."""
    fund_rows: list[dict] = []
    for group in find_fund_pages(pages):
        revenues = numbers_after("Total Revenues", group["pages"], 5, required=False)
        revenues_source = "printed_total"
        if revenues is None:
            revenues = sum_revenue_section(group)
            revenues_source = "summed_revenue_rows"
        expenditures = numbers_after("Total Expenditures and Encumbrances", group["pages"], 5)
        other_financing = numbers_after(
            "Total Other Financing Sources (Uses)", group["pages"], 5
        )
        net_change = numbers_after("Net Change in Fund Balance", group["pages"], 5)
        fund_rows.append(
            {
                "schedule": group["schedule"],
                "fund_name": group["fund_name"],
                "fund_category": group["fund_category"],
                "printed_schedule": group["printed_schedule"],
                "revenues": column_dict(revenues),
                "revenues_source": revenues_source,
                "expenditures_and_encumbrances": column_dict(expenditures),
                "other_financing_sources_uses": column_dict(other_financing),
                "net_change": column_dict(net_change),
                "pdf_pages": group["page_numbers"],
            }
        )
    return fund_rows


def validate_funds(fund_rows: list[dict]) -> dict:
    """Arithmetic and structural checks across every fund row (C-1 included).

    Sign conventions proven on C-1: variance = actual - final for revenues AND
    expenditures (an expenditure overspend is a positive variance); change =
    original - final; net change cross-foots as revenues - expenditures +
    other financing sources (uses), column by column.
    """
    blocks = ("revenues", "expenditures_and_encumbrances", "other_financing_sources_uses", "net_change")

    def block_ok(row: dict, block: str) -> bool:
        values = row[block]
        return (
            abs(values["variance"] - (values["actual"] - values["final"])) <= CROSS_FOOT_TOLERANCE
            and abs(values["change"] - (values["original"] - values["final"])) <= CROSS_FOOT_TOLERANCE
        )

    def cross_foots(row: dict) -> bool:
        return all(
            abs(
                row["net_change"][column]
                - (
                    row["revenues"][column]
                    - row["expenditures_and_encumbrances"][column]
                    + row["other_financing_sources_uses"][column]
                )
            )
            <= CROSS_FOOT_TOLERANCE
            for column in FUND_COLUMNS
        )

    counts: dict[str, int] = {}
    for row in fund_rows:
        counts[row["schedule"]] = counts.get(row["schedule"], 0) + 1

    validations = {
        f"every_fund_{block}_recomputes": all(block_ok(row, block) for row in fund_rows)
        for block in blocks
    }
    validations.update(
        {
            "every_fund_net_change_cross_foots": all(cross_foots(row) for row in fund_rows),
            "general_fund_row_present_from_c1": any(
                row["schedule"] == "C-1" and row["fund_name"] == "GENERAL FUND"
                for row in fund_rows
            ),
            "transportation_fund_present_in_c2": any(
                row["schedule"] == "C-2" and "TRANSPORTATION" in row["fund_name"]
                for row in fund_rows
            ),
        }
    )
    for schedule, (low, high) in FUND_COUNT_BANDS.items():
        key = f"{schedule.replace('-', '').lower()}_fund_count_in_band"
        validations[key] = low <= counts.get(schedule, 0) <= high
    # Schedule-level totals: only single-fund schedules print one (the fund's
    # own Total rows). Multi-fund schedules print no cross-fund total in
    # either year, so their rollups are computed sums - nothing to check.
    totals = schedule_totals(fund_rows)
    validations["schedule_fund_rows_sum_to_printed_totals_where_printed"] = all(
        totals[row["schedule"]]["revenues"] == row["revenues"]
        and totals[row["schedule"]]["expenditures_and_encumbrances"]
        == row["expenditures_and_encumbrances"]
        for row in fund_rows
        if counts[row["schedule"]] == 1
    )
    return validations


def schedule_totals(fund_rows: list[dict]) -> dict:
    """Computed per-schedule sums of the fund rows (all five columns)."""
    totals: dict[str, dict] = {}
    for row in fund_rows:
        entry = totals.setdefault(
            row["schedule"],
            {
                "fund_count": 0,
                "revenues": {column: 0.0 for column in FUND_COLUMNS},
                "expenditures_and_encumbrances": {column: 0.0 for column in FUND_COLUMNS},
            },
        )
        entry["fund_count"] += 1
        for column in FUND_COLUMNS:
            entry["revenues"][column] += row["revenues"][column]
            entry["expenditures_and_encumbrances"][column] += row[
                "expenditures_and_encumbrances"
            ][column]
    return totals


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

    departments = parse_departments(c1_pages)
    department_rows, subtotal_failures = build_department_rows(departments)
    if subtotal_failures:
        raise SystemExit(f"Department subtotal failures: {subtotal_failures}")
    department_validations = validate_departments(department_rows, expenditures)
    failed_departments = [name for name, passed in department_validations.items() if not passed]
    if failed_departments:
        raise SystemExit(f"Department validation failures: {failed_departments}")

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

    DEPT_OUT_PATH.write_text(
        "".join(json.dumps(row) + "\n" for row in department_rows), encoding="utf-8"
    )
    program_count = sum(1 for row in department_rows if row["row_type"] == "program")
    department_count = len(departments)
    printed_count = sum(
        1 for row in department_rows if row.get("subtotal_source") == "printed"
    )
    subtotal_note = (
        f"{printed_count} printed subtotals" if printed_count else "no printed subtotals; sums computed"
    )
    print(
        f"Wrote {DEPT_OUT_PATH.relative_to(ROOT)} "
        f"({program_count} program rows, {department_count} departments, {subtotal_note})"
    )

    # --- Schedules C-2..C-6 plus the C-1 General Fund row --------------------
    general_fund_row = {
        "schedule": "C-1",
        "fund_name": "GENERAL FUND",
        "fund_category": "MAJOR GOVERNMENTAL",
        "printed_schedule": "C-1",
        "revenues": row(revenues),
        "revenues_source": "printed_total",
        "expenditures_and_encumbrances": row(expenditures),
        "other_financing_sources_uses": row(other_financing),
        "net_change": row(net_change),
        "pdf_pages": c1_page_numbers,
    }
    fund_rows = [general_fund_row] + parse_fund_schedules(pages)
    fund_validations = validate_funds(fund_rows)
    failed_funds = [name for name, passed in fund_validations.items() if not passed]
    if failed_funds:
        raise SystemExit(f"Fund validation failures: {failed_funds}")

    FUNDS_OUT_PATH.write_text(
        "".join(json.dumps(fund_row) + "\n" for fund_row in fund_rows), encoding="utf-8"
    )
    fund_counts: dict[str, int] = {}
    for fund_row in fund_rows:
        fund_counts[fund_row["schedule"]] = fund_counts.get(fund_row["schedule"], 0) + 1
    counts_note = ", ".join(f"{s} {n}" for s, n in sorted(fund_counts.items()))
    print(f"Wrote {FUNDS_OUT_PATH.relative_to(ROOT)} ({len(fund_rows)} funds: {counts_note})")

    per_schedule = schedule_totals(fund_rows)
    all_funds_totals = {
        block: {
            column: sum(fund_row[block][column] for fund_row in fund_rows)
            for column in FUND_COLUMNS
        }
        for block in ("revenues", "expenditures_and_encumbrances")
    }
    allfunds = {
        "government": "City of Seattle",
        "report_fiscal_year": report_year,
        "budget_period": f"fiscal year {report_year}",
        "scope": (
            "annually budgeted governmental funds only - NOT the full citywide "
            "budget (proprietary funds are excluded and budgeted only by request)"
        ),
        "basis": (
            "Budgetary basis (not GAAP), in thousands of dollars. "
            "EXPENDITURES INCLUDE ENCUMBRANCES."
        ),
        "units": "thousands",
        "fund_counts": fund_counts,
        "all_funds_totals": all_funds_totals,
        "per_schedule_totals": per_schedule,
        "schedules_with_printed_totals": {
            schedule: (
                "single-fund schedule - the fund's printed Total rows are the schedule totals"
                if totals["fund_count"] == 1
                else "no printed cross-fund total in the ACFR; totals are computed sums of the fund rows"
            )
            for schedule, totals in sorted(per_schedule.items())
        },
        "validations": fund_validations,
        "provenance": {
            "landing_page": LANDING_PAGE,
            "pdf_sha256": hashlib.sha256(args.pdf.read_bytes()).hexdigest(),
            "pdf_pages_by_schedule": {
                schedule: sorted(
                    page
                    for fund_row in fund_rows
                    if fund_row["schedule"] == schedule
                    for page in fund_row["pdf_pages"]
                )
                for schedule in sorted(fund_counts)
            },
            "extraction": (
                "pdftotext -layout + fund-category title regex "
                "(printed schedule labels drift across years) + label parse"
            ),
        },
    }
    ALLFUNDS_OUT_PATH.write_text(json.dumps(allfunds, indent=2) + "\n", encoding="utf-8")
    print(
        f"Wrote {ALLFUNDS_OUT_PATH.relative_to(ROOT)} "
        f"(all-funds actual: revenues {all_funds_totals['revenues']['actual']:,.0f}K, "
        f"expenditures+encumbrances "
        f"{all_funds_totals['expenditures_and_encumbrances']['actual']:,.0f}K)"
    )


if __name__ == "__main__":
    sys.exit(main())
