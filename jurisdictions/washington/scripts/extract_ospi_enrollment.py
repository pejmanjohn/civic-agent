#!/usr/bin/env python3
"""Snapshot OSPI P-223 K-12 FTE enrollment (district x school year).

Parses two locally downloaded OSPI SAFS workbooks with the stdlib OOXML
pattern used by the other extractors in this directory:

- the historical Final Enrollment Summary workbook (one sheet per school
  year, SY2001-02 through the latest finalized year); and
- optionally the current-year monthly enrollment summary (overwritten in
  place by OSPI every month, so its rows are labeled provisional).

Emits one row per district per school year plus the statewide row
(CCDDD 00000): {ccddd, district_name, school_year, k12_fte_incl_ale,
status[, as_of_label]}.

Probe brief: docs/source-probes/ospi-enrollment-per-pupil.md
Key traps encoded here:
- 74-ish columns with DUPLICATED grade names under two-level group headers
  (K/1st/... repeat under "ALE", "NonStandard", ...) -> never parse by
  column name alone; gate on the two-level header fingerprint, then parse
  positionally within the first group only ("K-12 FTE ..."), whose span is
  delimited by the next group label;
- the K-12 grade-column layout changed over time (half-day K "1/2 K" +
  "FDK" through 2016-17; plain "K" from 2017-18) -> two known grade
  fingerprints, anything else refuses to parse;
- OSPI Drupal URLs use first-upload-month folders and mutate in place ->
  inputs are explicit --historical/--current file args, discovery goes
  through the listing page, and input sha256s are recorded in the snapshot;
- DENOMINATOR: this is the P-223 "K-12 FTE including ALE" basis (Seattle
  2024-25 = 48,570.11), NOT the larger F-196 "Total Full Enrollment" basis
  OSPI uses for its own per-pupil figures. Every per-pupil answer must name
  its basis.

Usage:
  extract_ospi_enrollment.py \
      --historical path/to/historical-enrollment-summary-2001-02.xlsx \
      --current path/to/25-26_enrollment_summary.xlsx \
      [--current-year 2025-26] [--out DIR] [--date 2026-07-14T00:00:00Z]
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
import zipfile

try:  # prefer defusedxml when present; repo is stdlib-only, so no hard dep
    import defusedxml.ElementTree as SafeET
except ImportError:
    SafeET = None
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from pathlib import Path


ROOT = Path(__file__).resolve().parents[3]
DEFAULT_OUT_DIR = ROOT / "jurisdictions" / "washington" / "data" / "ospi-enrollment"

SOURCE_ID = "washington.ospi_enrollment_p223"
# OSPI Drupal file URLs mutate (folders are first-upload-month, slugs drift
# yearly); discover current URLs from the listing page and pin by sha256.
LISTING_PAGE = "https://ospi.k12.wa.us/safs-data-files"
CANONICAL_URLS = {
    "historical": "https://ospi.k12.wa.us/sites/default/files/2024-11/historical-enrollment-summary-2001-02.xlsx",
    "current": "https://ospi.k12.wa.us/sites/default/files/2025-10/25-26_enrollment_summary.xlsx",
}

NS = {"a": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
PKG_REL_NS = {"r": "http://schemas.openxmlformats.org/package/2006/relationships"}
REL_NS = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"

CCDDD_PATTERN = re.compile(r"^\d{5}$")
SHEET_YEAR_PATTERN = re.compile(r"^(\d{4})-(\d{2})$")
STATEWIDE_CCDDD = "00000"

# The 8 districts the WA-40 school cases target; all existed for the full
# 2001-02..present window, so each must appear in every extracted year.
TARGET_DISTRICTS = {
    "17001": "Seattle",
    "17405": "Bellevue",
    "17414": "Lake Washington",
    "17415": "Kent",
    "17401": "Highline",
    "17403": "Renton",
    "17210": "Federal Way",
    "06114": "Evergreen (Clark)",
}

# Known grade-column fingerprints for the leading "K-12 FTE ..." group.
# 2001-02..2016-17: half-day K + full-day K columns; 2017-18+: single K.
GRADES_MODERN = ["K", "1st", "2nd", "3rd", "4th", "5th", "6th", "7th",
                 "8th", "9th", "10th", "11th", "12th"]
GRADES_LEGACY = ["1/2 K", "FDK"] + GRADES_MODERN[1:]
K12_GROUP_PREFIX = "K-12 FTE"

# Anchor fact recomputed from the raw sheet on every run (probe 2026-07-14).
SEATTLE_2024_25_K12_FTE = 48570.11

# Hard bands.
DISTRICT_COUNT_BAND = (295, 330)
STATEWIDE_TOLERANCE = 0.005          # statewide row vs sum of districts
STATEWIDE_YOY_TOLERANCE = 0.10       # statewide total between adjacent years
YOY_FLAG_PCT = 30.0                  # per-district swing worth flagging
YOY_FLAG_MIN_FTE = 100.0             # ignore tiny districts (0.5 FTE noise)
YOY_FLAG_SHARE_MAX = 0.05            # >5% of districts flagged => parse bug


class EnrollmentExtractError(RuntimeError):
    pass


# ---------------------------------------------------------------------------
# Stdlib xlsx reading (zipfile + ElementTree, DOCTYPE-guarded)
# ---------------------------------------------------------------------------

def parse_xml(payload: bytes) -> ET.Element:
    """DTD-guarded XML parse. XXE and entity-expansion (billion-laughs)
    attacks both require a DOCTYPE, which legitimate OOXML parts never
    carry, so any DOCTYPE is rejected outright. defusedxml is used when
    installed; the repo is stdlib-only by convention, so stdlib ET plus the
    guard is the fallback (same pattern as extract_dor_levy_detail.py)."""
    if b"<!DOCTYPE" in payload.upper():
        raise EnrollmentExtractError("XML part contains a DOCTYPE; refusing to parse.")
    if SafeET is not None:
        return SafeET.fromstring(payload)
    return ET.fromstring(payload)


def column_number(ref: str) -> int:
    number = 0
    for character in "".join(ch for ch in ref if ch.isalpha()).upper():
        number = number * 26 + ord(character) - 64
    return number


def read_shared_strings(archive: zipfile.ZipFile) -> list[str]:
    if "xl/sharedStrings.xml" not in archive.namelist():
        return []
    root = parse_xml(archive.read("xl/sharedStrings.xml"))
    return [
        "".join(text.text or "" for text in item.findall(".//a:t", NS))
        for item in root.findall("a:si", NS)
    ]


def cell_value(cell: ET.Element, shared: list[str]):
    """Return str for string cells, float for numeric cells, None if empty."""
    kind = cell.get("t")
    if kind == "inlineStr":
        return "".join(text.text or "" for text in cell.findall(".//a:is//a:t", NS))
    value = cell.find("a:v", NS)
    if value is None or value.text is None:
        return None
    text = value.text
    if kind == "s":
        return shared[int(text)]
    if kind == "str":
        return text
    try:
        return float(text)
    except ValueError:
        return text


def sheet_names(path: Path) -> list[str]:
    with zipfile.ZipFile(path) as archive:
        workbook = parse_xml(archive.read("xl/workbook.xml"))
    return [sheet.get("name") for sheet in workbook.findall("a:sheets/a:sheet", NS)]


def sheet_rows(path: Path, sheet_name: str) -> list[list]:
    with zipfile.ZipFile(path) as archive:
        shared = read_shared_strings(archive)
        workbook = parse_xml(archive.read("xl/workbook.xml"))
        relationships = parse_xml(archive.read("xl/_rels/workbook.xml.rels"))
        targets = {
            rel.get("Id"): rel.get("Target")
            for rel in relationships.findall("r:Relationship", PKG_REL_NS)
        }
        sheet_path = None
        for sheet in workbook.findall("a:sheets/a:sheet", NS):
            if sheet.get("name") == sheet_name:
                target = targets[sheet.get(REL_NS)]
                sheet_path = target.lstrip("/") if target.startswith("/") else f"xl/{target}"
                break
        if sheet_path is None:
            raise EnrollmentExtractError(f"sheet not found: {sheet_name}")
        root = parse_xml(archive.read(sheet_path))
    rows = []
    for row in root.findall(".//a:sheetData/a:row", NS):
        cells = {}
        for cell in row.findall("a:c", NS):
            cells[column_number(cell.get("r", "A1"))] = cell_value(cell, shared)
        width = max(cells, default=0)
        rows.append([cells.get(index) for index in range(1, width + 1)])
    return rows


# ---------------------------------------------------------------------------
# Header fingerprint gate + positional parse of one enrollment sheet
# ---------------------------------------------------------------------------

def text(value) -> str:
    return "" if value is None else str(value).strip()


def locate_header(rows: list[list]) -> int:
    """Find the sub-header row (CCDDD | District | grades...); the group
    header row sits directly above it."""
    for index in range(min(8, len(rows))):
        row = rows[index]
        if len(row) > 1 and text(row[0]) == "CCDDD" and text(row[1]) == "District":
            if index == 0:
                break
            return index
    raise EnrollmentExtractError(
        "Header shape changed: no 'CCDDD | District' sub-header row found in "
        "the first 8 rows. Re-probe before parsing positionally."
    )


def k12_column_span(group_row: list, sub_row: list) -> tuple[int, int]:
    """Gate the two-level header fingerprint, then return the half-open
    column span [start, end) of the leading K-12 FTE group.

    The workbook repeats grade names (K, 1st, ...) under later groups (ALE,
    NonStandard, ...), so the span is delimited by group labels, never by
    grade names."""
    if not text(group_row[2]).startswith(K12_GROUP_PREFIX):
        raise EnrollmentExtractError(
            f"Header shape changed: expected group label starting with "
            f"{K12_GROUP_PREFIX!r} at column 3, found {text(group_row[2])!r}."
        )
    next_group_columns = [
        index for index, value in enumerate(group_row)
        if index > 2 and text(value)
    ]
    if not next_group_columns:
        raise EnrollmentExtractError(
            "Header shape changed: no group label after the K-12 FTE group; "
            "cannot delimit the grade-column span."
        )
    end = min(next_group_columns)
    grades = [text(value) for value in sub_row[2:end]]
    if grades not in (GRADES_MODERN, GRADES_LEGACY):
        raise EnrollmentExtractError(
            f"Header shape changed: K-12 FTE grade columns {grades!r} match "
            "neither the modern (K..12th) nor legacy (1/2 K, FDK..12th) "
            "fingerprint. Re-probe before parsing positionally."
        )
    return 2, end


def normalize_ccddd(value) -> str | None:
    if isinstance(value, float) and value.is_integer():
        value = int(value)
    if isinstance(value, int):
        candidate = f"{value:05d}"
    else:
        candidate = text(value)
    return candidate if CCDDD_PATTERN.match(candidate) else None


def parse_enrollment_sheet(rows: list[list], context: str) -> tuple[dict, str]:
    """Parse one year sheet into {ccddd: (district_name, k12_fte)} and return
    it with the sheet's top-left label (e.g. 'FINAL 2024-25', 'June 2026')."""
    header_index = locate_header(rows)
    if header_index < 1:
        raise EnrollmentExtractError(f"{context}: sub-header found with no group row above it.")
    group_row, sub_row = rows[header_index - 1], rows[header_index]
    start, end = k12_column_span(group_row, sub_row)
    label = text(group_row[0])

    parsed: dict[str, tuple[str, float]] = {}
    for row_index, row in enumerate(rows[header_index + 1:], start=header_index + 2):
        if not row:
            continue
        ccddd = normalize_ccddd(row[0])
        if ccddd is None:
            continue  # blank spacer / note rows
        if ccddd in parsed:
            raise EnrollmentExtractError(f"{context}: duplicate CCDDD {ccddd} (row {row_index}).")
        district_name = text(row[1]) if len(row) > 1 else ""
        if not district_name:
            raise EnrollmentExtractError(f"{context}: CCDDD {ccddd} has an empty district name.")
        total = 0.0
        for column_index in range(start, min(end, len(row))):
            value = row[column_index]
            if value is None:
                continue
            if not isinstance(value, float):
                raise EnrollmentExtractError(
                    f"{context}: non-numeric grade cell {value!r} for CCDDD "
                    f"{ccddd} (row {row_index}, column {column_index + 1})."
                )
            total += value
        parsed[ccddd] = (district_name, round(total, 2))
    if STATEWIDE_CCDDD not in parsed:
        raise EnrollmentExtractError(f"{context}: statewide row (CCDDD 00000) not found.")
    if len(parsed) < 2:
        raise EnrollmentExtractError(f"{context}: no district rows parsed.")
    return parsed, label


# ---------------------------------------------------------------------------
# Workbook-level extraction
# ---------------------------------------------------------------------------

def extract_historical(path: Path) -> dict[str, dict]:
    """Parse every year sheet of the historical workbook. Sheet names are the
    school years; the sheet's own 'FINAL <year>' label must agree."""
    by_year: dict[str, dict] = {}
    for name in sheet_names(path):
        if not SHEET_YEAR_PATTERN.match(name):
            continue  # ignore any future lookup/notes sheets (stale cached formulas)
        rows = sheet_rows(path, name)
        parsed, label = parse_enrollment_sheet(rows, f"historical sheet {name}")
        if name not in label:
            raise EnrollmentExtractError(
                f"historical sheet {name}: top-left label {label!r} does not "
                "mention the sheet's school year; sheet/label drift."
            )
        if not label.upper().startswith("FINAL"):
            raise EnrollmentExtractError(
                f"historical sheet {name}: label {label!r} is not marked FINAL."
            )
        by_year[name] = parsed
    if not by_year:
        raise EnrollmentExtractError("historical workbook: no year sheets found.")
    return by_year


def infer_current_year(path: Path) -> str:
    match = re.search(r"(\d{2})-(\d{2})", path.name)
    if not match:
        raise EnrollmentExtractError(
            f"cannot infer school year from current-file name {path.name!r}; "
            "pass --current-year explicitly."
        )
    return f"20{match.group(1)}-{match.group(2)}"


def extract_current(path: Path, school_year: str) -> tuple[dict, str]:
    """Parse the single-year monthly file. It usually has one anonymous sheet
    ('A'); find the unique sheet that passes the header fingerprint."""
    candidates = []
    for name in sheet_names(path):
        rows = sheet_rows(path, name)
        try:
            parsed, label = parse_enrollment_sheet(rows, f"current sheet {name}")
        except EnrollmentExtractError:
            continue
        candidates.append((name, parsed, label))
    if len(candidates) != 1:
        raise EnrollmentExtractError(
            f"current-year workbook: expected exactly 1 enrollment sheet, "
            f"found {len(candidates)} ({[c[0] for c in candidates]})."
        )
    name, parsed, label = candidates[0]
    if not label:
        raise EnrollmentExtractError(f"current sheet {name}: empty as-of label.")
    if not SHEET_YEAR_PATTERN.match(school_year):
        raise EnrollmentExtractError(f"bad --current-year {school_year!r}; want e.g. 2025-26.")
    return parsed, label


# ---------------------------------------------------------------------------
# Validation
# ---------------------------------------------------------------------------

def validate(by_year: dict[str, dict], final_years: set[str]) -> tuple[dict, list[dict]]:
    """Hard checks (raise on failure) + soft YoY flags (returned)."""
    checks: dict = {}
    failures: list[str] = []
    years = sorted(by_year)

    for year in years:
        parsed = by_year[year]
        statewide = parsed[STATEWIDE_CCDDD][1]
        districts = {c: v for c, v in parsed.items() if c != STATEWIDE_CCDDD}
        district_sum = round(sum(fte for _, fte in districts.values()), 2)
        count = len(districts)

        checks[f"{year}_district_rows"] = count
        checks[f"{year}_statewide_fte"] = statewide
        checks[f"{year}_district_sum_fte"] = district_sum

        low, high = DISTRICT_COUNT_BAND
        if not (low <= count <= high):
            failures.append(f"{year}: district row count {count} outside [{low}, {high}].")

        if statewide <= 0:
            failures.append(f"{year}: statewide FTE {statewide} is not positive.")
        elif abs(statewide - district_sum) / statewide > STATEWIDE_TOLERANCE:
            failures.append(
                f"{year}: statewide {statewide} vs district sum {district_sum} "
                f"differs by more than {STATEWIDE_TOLERANCE:.1%}."
            )

        missing = sorted(c for c in TARGET_DISTRICTS if c not in districts)
        if missing:
            failures.append(
                f"{year}: target districts missing: "
                + ", ".join(f"{c} ({TARGET_DISTRICTS[c]})" for c in missing)
            )

    # Anchor fact: Seattle SD 2024-25 K-12 FTE incl ALE, recomputed from raw cells.
    if "2024-25" in by_year:
        seattle = by_year["2024-25"].get("17001", ("", None))[1]
        checks["seattle_2024_25_k12_fte"] = seattle
        if seattle != SEATTLE_2024_25_K12_FTE:
            failures.append(
                f"2024-25: Seattle SD K-12 FTE {seattle} != expected "
                f"{SEATTLE_2024_25_K12_FTE} (anchor fact from probe)."
            )
    elif final_years:
        failures.append("historical workbook no longer contains a 2024-25 sheet; anchor fact unverifiable.")

    # Statewide YoY: adjacent extracted years must stay within a tight band
    # (a wrong column span would shift the statewide total far more).
    for previous, current in zip(years, years[1:]):
        prior = by_year[previous][STATEWIDE_CCDDD][1]
        now = by_year[current][STATEWIDE_CCDDD][1]
        change = (now - prior) / prior
        checks[f"{current}_statewide_yoy_pct"] = round(change * 100, 2)
        if abs(change) > STATEWIDE_YOY_TOLERANCE:
            failures.append(
                f"{current}: statewide FTE moved {change:+.1%} vs {previous} "
                f"(band +/-{STATEWIDE_YOY_TOLERANCE:.0%})."
            )

    # Per-district YoY: genuine >30% swings exist (ALE/virtual programs), so
    # individual swings are flags; a broad shift is a parse bug and fails.
    flags: list[dict] = []
    for previous, current in zip(years, years[1:]):
        prior_rows = by_year[previous]
        current_rows = by_year[current]
        compared = 0
        year_flags = 0
        for ccddd, (name, now) in current_rows.items():
            if ccddd == STATEWIDE_CCDDD or ccddd not in prior_rows:
                continue
            prior = prior_rows[ccddd][1]
            if prior < YOY_FLAG_MIN_FTE:
                continue
            compared += 1
            change_pct = (now - prior) / prior * 100
            if abs(change_pct) > YOY_FLAG_PCT:
                year_flags += 1
                flags.append(
                    {
                        "ccddd": ccddd,
                        "district_name": name,
                        "from_year": previous,
                        "to_year": current,
                        "prior_fte": prior,
                        "current_fte": now,
                        "change_pct": round(change_pct, 1),
                    }
                )
        checks[f"{current}_yoy_flagged_districts"] = year_flags
        if compared and year_flags / compared > YOY_FLAG_SHARE_MAX:
            failures.append(
                f"{current}: {year_flags}/{compared} districts swung more than "
                f"{YOY_FLAG_PCT:.0f}% year-over-year; systematic shift suggests a parse bug."
            )

    if failures:
        raise EnrollmentExtractError("validation failed:\n- " + "\n- ".join(failures))
    return checks, flags


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

def sha256_of(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def write_json(path: Path, data: dict) -> None:
    with path.open("w", encoding="utf-8") as handle:
        json.dump(data, handle, indent=2, sort_keys=True)
        handle.write("\n")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--historical", required=True, type=Path,
                        help="path to the historical Final Enrollment Summary xlsx")
    parser.add_argument("--current", type=Path, default=None,
                        help="path to the current-year monthly enrollment summary xlsx")
    parser.add_argument("--current-year", default=None,
                        help="school year of --current (e.g. 2025-26); inferred from the filename if omitted")
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT_DIR,
                        help=f"output directory (default {DEFAULT_OUT_DIR})")
    parser.add_argument("--date", default=None,
                        help="extraction timestamp to record (ISO 8601); defaults to now UTC")
    args = parser.parse_args(argv)

    try:
        by_year = extract_historical(args.historical)
        final_years = set(by_year)

        current_label = None
        current_year = None
        if args.current is not None:
            current_year = args.current_year or infer_current_year(args.current)
            if current_year in by_year:
                raise EnrollmentExtractError(
                    f"current-year {current_year} already finalized in the historical "
                    "workbook; drop --current or re-probe."
                )
            parsed, current_label = extract_current(args.current, current_year)
            by_year[current_year] = parsed

        checks, yoy_flags = validate(by_year, final_years)
    except EnrollmentExtractError as error:
        print(f"ERROR: {error}", file=sys.stderr)
        return 1

    extracted_at = args.date or datetime.now(timezone.utc).isoformat(timespec="seconds")

    records = []
    for year in sorted(by_year):
        provisional = year not in final_years
        for ccddd in sorted(by_year[year]):
            district_name, fte = by_year[year][ccddd]
            record = {
                "ccddd": ccddd,
                "district_name": district_name,
                "school_year": year,
                "k12_fte_incl_ale": fte,
                "status": "provisional" if provisional else "final",
            }
            if provisional:
                record["as_of_label"] = current_label
            records.append(record)

    out_dir = args.out
    out_dir.mkdir(parents=True, exist_ok=True)
    with (out_dir / "enrollment.jsonl").open("w", encoding="utf-8") as handle:
        for record in records:
            handle.write(json.dumps(record, sort_keys=True) + "\n")

    input_files = [
        {
            "role": "historical_final_summary",
            "file": args.historical.name,
            "sha256": sha256_of(args.historical),
            "bytes": args.historical.stat().st_size,
            "canonical_url": CANONICAL_URLS["historical"],
        }
    ]
    if args.current is not None:
        input_files.append(
            {
                "role": "current_year_monthly",
                "file": args.current.name,
                "sha256": sha256_of(args.current),
                "bytes": args.current.stat().st_size,
                "canonical_url": CANONICAL_URLS["current"],
                "school_year": current_year,
                "as_of_label": current_label,
            }
        )

    years = sorted(by_year)
    summary = {
        "source_id": SOURCE_ID,
        "measure": "k12_fte_incl_ale",
        "measure_notes": (
            "P-223 K-12 FTE including ALE (sum of the leading grade-column "
            "group). NOT the F-196 'Total Full Enrollment' basis OSPI uses "
            "for its own per-pupil figures (~4% larger for Seattle); every "
            "per-pupil answer must name its basis."
        ),
        "grain": "one row per district per school year, plus statewide (CCDDD 00000)",
        "school_years": years,
        "provisional_school_years": sorted(set(years) - final_years),
        "current_year_as_of_label": current_label,
        "discovery_page": LISTING_PAGE,
        "extracted_at": extracted_at,
        "input_files": input_files,
        "row_counts_per_year": {
            year: {
                "districts": len(by_year[year]) - 1,
                "total_rows_incl_statewide": len(by_year[year]),
            }
            for year in years
        },
        "statewide_k12_fte_incl_ale": {
            year: by_year[year][STATEWIDE_CCDDD][1] for year in years
        },
        "target_districts": {
            ccddd: {
                "label": TARGET_DISTRICTS[ccddd],
                "k12_fte_incl_ale": {
                    year: by_year[year][ccddd][1]
                    for year in years
                    if ccddd in by_year[year]
                },
            }
            for ccddd in sorted(TARGET_DISTRICTS)
        },
        "validation_checks": checks,
        "yoy_flags": {
            "rule": (
                f"abs district YoY change > {YOY_FLAG_PCT:.0f}% with prior-year "
                f"FTE >= {YOY_FLAG_MIN_FTE:.0f}; hard failure only if more than "
                f"{YOY_FLAG_SHARE_MAX:.0%} of a year's districts are flagged"
            ),
            "count": len(yoy_flags),
            "flags": yoy_flags,
        },
        "row_counts": {"enrollment.jsonl": len(records)},
    }
    write_json(out_dir / "summary.json", summary)

    print(
        json.dumps(
            {
                "ok": True,
                "rows": len(records),
                "school_years": f"{years[0]}..{years[-1]}",
                "provisional_school_years": summary["provisional_school_years"],
                "yoy_flags": len(yoy_flags),
                "seattle_2024_25_k12_fte": checks.get("seattle_2024_25_k12_fte"),
                "output_dir": str(out_dir),
            },
            indent=2,
            sort_keys=True,
        )
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
