#!/usr/bin/env python3
"""Snapshot OSPI 10-year F-196 General Fund per-pupil finance data.

Parses the three raw district x school-year matrix sheets of OSPI's
"10-Year F-196 Data" workbook (Enrollment, REV by District, EXP by District)
with the stdlib OOXML pattern used by the other extractors and emits one
record per district per school year:

    {ccddd, district_name, school_year, total_full_enrollment,
     gf_revenue, gf_expenditure, per_pupil_revenue, per_pupil_expenditure}

Probe brief: docs/source-probes/ospi-enrollment-per-pupil.md
Key traps encoded here:
- THE DENOMINATOR: this workbook's enrollment is F-196 **Total Full
  Enrollment** (adds TK/RS/Open Doors/Ancillary/NonStd plus ages 3-5 SPED and
  Institution Ed), NOT the P-223 K-12 FTE (~4% smaller for Seattle). OSPI's
  own cached per-pupil cells divide by Total Full Enrollment; the cached-cell
  recomputation check below fails loudly if the denominator ever drifts.
- Front lookup sheets (e.g. Table 3's "General Fund Data by Dist") carry
  stale cached formula values keyed to a saved dropdown selection. All DATA
  here comes from raw back sheets; the only front-sheet reads are the two
  OSPI-cached statewide per-pupil cells used as validation targets, guarded
  by an enrollment cross-check against the raw matrices.
- Year column headers shift every edition -> parse positionally, gated by
  header-fingerprint checks on the stable leading columns and the
  two-digit-span year pattern.
- OSPI Drupal URLs use first-upload-month folders, mutate in place, and
  slugs drift yearly -> this extractor takes explicit local --file paths and
  records sha256 of every input; rediscover files via the listing pages in
  DISCOVERY_PAGES.

Usage:
    python3 extract_ospi_per_pupil.py \
        --ten-year-file /path/to/10_year_f-196_data_2024-25.xlsx \
        --table3-file /path/to/table-3-district-comparison-tool-24-25.xlsx

Exits nonzero if any validation fails.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
import zipfile

try:  # prefer defusedxml when present; the repo itself stays stdlib-only
    import defusedxml.ElementTree as ET  # type: ignore[import-not-found]
except ImportError:
    import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from pathlib import Path


ROOT = Path(__file__).resolve().parents[3]
DEFAULT_OUT_DIR = ROOT / "jurisdictions" / "washington" / "data" / "ospi-per-pupil"
SNAPSHOT_VERSION = "f196-10yr-2024-25"

# OSPI Drupal file URLs mutate in place; rediscover via these listing pages.
DISCOVERY_PAGES = [
    "https://ospi.k12.wa.us/safs-data-files",
    "https://ospi.k12.wa.us/policy-funding/school-apportionment/financial-reporting-summary",
]
# Verified download URLs as of the 2026-07-14 probe (expected to drift).
PROBED_URLS = {
    "ten_year": "https://ospi.k12.wa.us/sites/default/files/2025-12/10_year_f-196_data_2024-25.xlsx",
    "table3": "https://ospi.k12.wa.us/sites/default/files/2025-12/table-3-district-comparison-tool-24-25.xlsx",
}

# Raw back matrix sheets in the 10-year workbook (district x school-year).
MATRIX_SHEETS = {
    "enrollment": ("Enrollment", "Enrollment by District"),
    "revenue": ("REV by District", "General Fund Revenue by District"),
    "expenditure": ("EXP by District", "General Fund Expenditures by District"),
}
STATEWIDE_LABELS = {"Statewide", "Grand Total"}
STATEWIDE_CCDDD = "OSPI"  # F-196 files label the statewide roll-up "OSPI"

# Table 3 front lookup sheet: OSPI-cached statewide per-pupil validation cells.
TABLE3_FRONT_SHEET = "General Fund Data by Dist"

CCDDD_PATTERN = re.compile(r"^\d{5}$")
YEAR_PATTERN = re.compile(r"^(\d{2})-(\d{2})$")

TARGET_DISTRICTS = {
    "17001": "Seattle",
    "17405": "Bellevue",
    "17414": "Lake Washington",
    "17415": "Kent",
    "17401": "Highline",
    "17403": "Renton",
    "17210": "Federal Way",
    "06114": "Evergreen",
}

# Enforced expectations (independently recomputed during the 2026-07-14 probe).
SEATTLE_CCDDD = "17001"
EXPECTED_SEATTLE_PP_EXP = {"2024-25": 23660.61, "2023-24": 22563.84}
PER_PUPIL_TOLERANCE = 0.01  # dollars
STATEWIDE_SUM_TOLERANCE = 0.005  # relative
DISTRICT_ROW_BAND = (295, 330)

NS = {"a": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
PKG_REL_NS = {"r": "http://schemas.openxmlformats.org/package/2006/relationships"}
REL_NS = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"


class PerPupilExtractError(RuntimeError):
    pass


def parse_xml(payload: bytes) -> ET.Element:
    """Stdlib ET with a DTD guard: XXE and entity-expansion (billion-laughs)
    attacks both require a DOCTYPE, which legitimate OOXML parts never carry.
    The repo is stdlib-only by convention, so guard instead of adding
    defusedxml."""
    if b"<!DOCTYPE" in payload[:4096].upper():
        raise PerPupilExtractError("XML part contains a DOCTYPE; refusing to parse.")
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
    """Typed cell value: shared/inline strings stay str, numbers become float."""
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


def parse_sheet(path: Path, sheet_name: str) -> list[list]:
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
            names = [s.get("name") for s in workbook.findall("a:sheets/a:sheet", NS)]
            raise PerPupilExtractError(f"sheet not found: {sheet_name!r} (have {names})")
        root = parse_xml(archive.read(sheet_path))
    rows = []
    for row in root.findall(".//a:sheetData/a:row", NS):
        cells = {}
        for cell in row.findall("a:c", NS):
            cells[column_number(cell.get("r", "A1"))] = cell_value(cell, shared)
        width = max(cells, default=0)
        rows.append([cells.get(index) for index in range(1, width + 1)])
    return rows


def normalize_school_year(label) -> str:
    """'13-14' -> '2013-14'; gate on the two-digit consecutive-span pattern."""
    match = YEAR_PATTERN.match(str(label).strip())
    if not match:
        raise PerPupilExtractError(f"year header does not look like NN-NN: {label!r}")
    start, end = int(match.group(1)), int(match.group(2))
    if (start + 1) % 100 != end:
        raise PerPupilExtractError(f"year header span is not consecutive: {label!r}")
    return f"20{match.group(1)}-{match.group(2)}"


def normalize_ccddd(value) -> str | None:
    if value is None:
        return None
    if isinstance(value, float) and value.is_integer():
        value = int(value)
    text = str(value).strip()
    if text.isdigit():
        text = text.zfill(5)
    return text if CCDDD_PATTERN.match(text) else None


def parse_matrix(path: Path, sheet_name: str, expected_title: str):
    """Parse one district x year matrix sheet into
    (years, {ccddd: {year: value}}, {ccddd: name}, {year: statewide_value})."""
    rows = parse_sheet(path, sheet_name)
    if len(rows) < 4:
        raise PerPupilExtractError(f"{sheet_name}: too few rows ({len(rows)})")

    # Header-fingerprint gate before any positional parsing.
    title = next((c for c in rows[0] if isinstance(c, str) and c.strip()), "")
    if title.strip() != expected_title:
        raise PerPupilExtractError(
            f"{sheet_name}: title changed ({title!r} != {expected_title!r}); "
            "re-probe before parsing positionally."
        )
    header = rows[1]
    if len(header) < 4:
        raise PerPupilExtractError(f"{sheet_name}: header row too short: {header!r}")
    years = [normalize_school_year(label) for label in header[3:]]
    if len(set(years)) != len(years):
        raise PerPupilExtractError(f"{sheet_name}: duplicate year columns: {years}")

    values: dict[str, dict[str, float]] = {}
    names: dict[str, str] = {}
    statewide: dict[str, float] = {}
    for row in rows[2:]:
        if not any(cell is not None for cell in row):
            continue
        ccddd = normalize_ccddd(row[1] if len(row) > 1 else None)
        name = str(row[2]).strip() if len(row) > 2 and row[2] is not None else ""
        cells = row[3 : 3 + len(years)]
        if ccddd is None:
            if name in STATEWIDE_LABELS:
                for year, cell in zip(years, cells):
                    if isinstance(cell, (int, float)):
                        statewide[year] = float(cell)
                continue
            raise PerPupilExtractError(
                f"{sheet_name}: unrecognized row (no CCDDD, name {name!r})"
            )
        if ccddd in values:
            raise PerPupilExtractError(f"{sheet_name}: duplicate CCDDD {ccddd}")
        names[ccddd] = name
        values[ccddd] = {
            year: float(cell)
            for year, cell in zip(years, cells)
            if isinstance(cell, (int, float))
        }
    if not statewide:
        raise PerPupilExtractError(f"{sheet_name}: statewide/grand-total row not found")
    return years, values, names, statewide


def read_table3_cached_cells(path: Path) -> dict:
    """Pull OSPI's own cached statewide per-pupil cells from Table 3's front
    lookup sheet. These are VALIDATION TARGETS ONLY, never emitted as data:
    front lookup sheets cache formula results for a saved dropdown selection,
    so the caller must cross-check the cached enrollment against the raw
    matrices before trusting the cached per-pupil values."""
    rows = parse_sheet(path, TABLE3_FRONT_SHEET)
    panel = next((c for c in rows[0][3:8] if isinstance(c, str) and c.strip()), "")
    if panel.strip() != "Statewide":
        raise PerPupilExtractError(
            f"Table 3 front sheet: left panel selection is {panel!r}, not "
            "'Statewide'; cached cells would not be statewide values."
        )

    def find(label: str) -> list:
        for row in rows:
            for cell in row[:4]:
                if isinstance(cell, str) and cell.strip() == label:
                    return row
        raise PerPupilExtractError(f"Table 3 front sheet: label not found: {label!r}")

    def number_at(row: list, index: int, label: str) -> float:
        value = row[index] if len(row) > index else None
        if not isinstance(value, (int, float)):
            raise PerPupilExtractError(
                f"Table 3 front sheet: {label!r} column {index} is not numeric: {value!r}"
            )
        return float(value)

    enrollment_row = find("Total District Enrollment")
    revenue_row = find("Total District Revenue")
    expenditure_row = find("Total District Expenditures")
    return {
        "statewide_total_full_enrollment": number_at(enrollment_row, 4, "enrollment"),
        "statewide_gf_revenue": number_at(revenue_row, 4, "revenue"),
        "statewide_per_pupil_revenue_cached": number_at(revenue_row, 6, "revenue per pupil"),
        "statewide_gf_expenditure": number_at(expenditure_row, 4, "expenditure"),
        "statewide_per_pupil_expenditure_cached": number_at(
            expenditure_row, 6, "expenditure per pupil"
        ),
    }


def round2(value: float | None) -> float | None:
    return None if value is None else round(value, 2)


def build_records(enrollment, revenue, expenditure) -> list[dict]:
    enr_years, enr_values, enr_names, enr_statewide = enrollment
    _, rev_values, rev_names, rev_statewide = revenue
    _, exp_values, exp_names, exp_statewide = expenditure

    all_years = sorted(set(enr_years) | set(rev_statewide) | set(exp_statewide))
    all_ccddds = sorted(set(enr_values) | set(rev_values) | set(exp_values))

    def make_record(ccddd, name, year, enr, rev, exp):
        per_pupil_rev = rev / enr if rev is not None and enr else None
        per_pupil_exp = exp / enr if exp is not None and enr else None
        return {
            "ccddd": ccddd,
            "district_name": name,
            "school_year": year,
            "total_full_enrollment": round2(enr),
            "gf_revenue": round2(rev),
            "gf_expenditure": round2(exp),
            "per_pupil_revenue": round2(per_pupil_rev),
            "per_pupil_expenditure": round2(per_pupil_exp),
        }

    records = []
    for ccddd in all_ccddds:
        name = enr_names.get(ccddd) or rev_names.get(ccddd) or exp_names.get(ccddd) or ""
        for year in all_years:
            enr = enr_values.get(ccddd, {}).get(year)
            rev = rev_values.get(ccddd, {}).get(year)
            exp = exp_values.get(ccddd, {}).get(year)
            if enr is None and rev is None and exp is None:
                continue
            records.append(make_record(ccddd, name, year, enr, rev, exp))
    for year in all_years:
        enr = enr_statewide.get(year)
        rev = rev_statewide.get(year)
        exp = exp_statewide.get(year)
        if enr is None and rev is None and exp is None:
            continue
        records.append(make_record(STATEWIDE_CCDDD, "Statewide", year, enr, rev, exp))
    records.sort(key=lambda r: (r["school_year"], r["ccddd"]))
    return records


def validate(enrollment, revenue, expenditure, cached, failures: list[str]) -> dict:
    enr_years, enr_values, enr_names, enr_statewide = enrollment
    _, rev_values, _, rev_statewide = revenue
    _, exp_values, _, exp_statewide = expenditure
    checks: dict = {}

    # District row-count band (probe: 326 district rows).
    for label, values in (
        ("enrollment", enr_values),
        ("revenue", rev_values),
        ("expenditure", exp_values),
    ):
        count = len(values)
        checks[f"district_rows_{label}"] = count
        if not DISTRICT_ROW_BAND[0] <= count <= DISTRICT_ROW_BAND[1]:
            failures.append(
                f"district row count for {label} sheet out of band "
                f"{DISTRICT_ROW_BAND}: {count}"
            )

    # 8 target CCDDDs present in all three matrices.
    for ccddd, expected_name in sorted(TARGET_DISTRICTS.items()):
        present = ccddd in enr_values and ccddd in rev_values and ccddd in exp_values
        checks[f"target_present_{ccddd}"] = present
        if not present:
            failures.append(
                f"target district {ccddd} ({expected_name}) missing from a matrix sheet"
            )

    # Statewide row == sum of districts within 0.5%, every sheet, every year.
    worst = 0.0
    for label, values, statewide in (
        ("enrollment", enr_values, enr_statewide),
        ("revenue", rev_values, rev_statewide),
        ("expenditure", exp_values, exp_statewide),
    ):
        for year, statewide_value in sorted(statewide.items()):
            district_sum = sum(
                per_year[year] for per_year in values.values() if year in per_year
            )
            rel = abs(district_sum - statewide_value) / abs(statewide_value)
            worst = max(worst, rel)
            if rel > STATEWIDE_SUM_TOLERANCE:
                failures.append(
                    f"{label} {year}: statewide row {statewide_value} vs district "
                    f"sum {district_sum} differs by {rel:.4%} (> 0.5%)"
                )
    checks["statewide_vs_district_sum_worst_rel_diff"] = worst

    # Seattle per-pupil expenditure pins (recomputed, not quoted).
    for year, expected in sorted(EXPECTED_SEATTLE_PP_EXP.items()):
        enr = enr_values.get(SEATTLE_CCDDD, {}).get(year)
        exp = exp_values.get(SEATTLE_CCDDD, {}).get(year)
        if not enr or exp is None:
            failures.append(f"Seattle {year}: missing enrollment or expenditure")
            continue
        computed = exp / enr
        checks[f"seattle_pp_expenditure_{year}"] = computed
        if abs(computed - expected) > PER_PUPIL_TOLERANCE:
            failures.append(
                f"Seattle {year} per-pupil expenditure {computed:.4f} != "
                f"expected {expected} (numerator {exp}, denominator {enr}) — "
                "possible denominator drift"
            )

    # Recompute OSPI's own cached statewide per-pupil cells to <$0.01.
    # This is THE denominator check: the cached cells divide by Total Full
    # Enrollment; K-12 FTE (~4% smaller) would miss by hundreds of dollars.
    latest = max(exp_statewide)
    checks["cached_cells_year"] = latest
    ten_year_enr = enr_statewide.get(latest)
    if ten_year_enr is None:
        failures.append(f"no statewide enrollment for {latest} in 10-year file")
    else:
        # Staleness guard on the front lookup sheet's cache.
        drift = abs(cached["statewide_total_full_enrollment"] - ten_year_enr)
        checks["table3_vs_ten_year_statewide_enrollment_diff"] = drift
        if drift > 0.01:
            failures.append(
                "Table 3 cached statewide enrollment "
                f"{cached['statewide_total_full_enrollment']} != 10-year matrix "
                f"{ten_year_enr}; front-sheet cache is stale or editions mismatch"
            )
        for measure, statewide_values, cached_key in (
            ("revenue", rev_statewide, "statewide_per_pupil_revenue_cached"),
            ("expenditure", exp_statewide, "statewide_per_pupil_expenditure_cached"),
        ):
            recomputed = statewide_values[latest] / ten_year_enr
            cached_value = cached[cached_key]
            diff = abs(recomputed - cached_value)
            checks[f"cached_pp_{measure}_recomputed"] = recomputed
            checks[f"cached_pp_{measure}_ospi_cached"] = cached_value
            checks[f"cached_pp_{measure}_abs_diff"] = diff
            if diff > PER_PUPIL_TOLERANCE:
                failures.append(
                    f"statewide per-pupil {measure} {latest}: recomputed "
                    f"{recomputed:.6f} vs OSPI cached {cached_value:.6f} "
                    f"(diff ${diff:.4f} > $0.01) — denominator drift"
                )
    return checks


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def write_json(path: Path, data: dict) -> None:
    with path.open("w", encoding="utf-8") as handle:
        json.dump(data, handle, indent=2, sort_keys=True)
        handle.write("\n")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument(
        "--ten-year-file",
        required=True,
        type=Path,
        help="local path to OSPI's 10_year_f-196_data_*.xlsx workbook",
    )
    parser.add_argument(
        "--table3-file",
        required=True,
        type=Path,
        help="local path to OSPI's table-3-district-comparison-tool-*.xlsx "
        "(source of the cached per-pupil validation cells)",
    )
    parser.add_argument(
        "--out-dir",
        type=Path,
        default=DEFAULT_OUT_DIR,
        help=f"snapshot output directory (default: {DEFAULT_OUT_DIR})",
    )
    args = parser.parse_args()

    enrollment = parse_matrix(args.ten_year_file, *MATRIX_SHEETS["enrollment"])
    revenue = parse_matrix(args.ten_year_file, *MATRIX_SHEETS["revenue"])
    expenditure = parse_matrix(args.ten_year_file, *MATRIX_SHEETS["expenditure"])
    cached = read_table3_cached_cells(args.table3_file)

    failures: list[str] = []
    checks = validate(enrollment, revenue, expenditure, cached, failures)
    records = build_records(enrollment, revenue, expenditure)

    district_counts_by_year: dict[str, int] = {}
    for record in records:
        if record["ccddd"] != STATEWIDE_CCDDD:
            year = record["school_year"]
            district_counts_by_year[year] = district_counts_by_year.get(year, 0) + 1

    if failures:
        for failure in failures:
            print(f"VALIDATION FAILURE: {failure}", file=sys.stderr)
        print(
            json.dumps({"ok": False, "failures": failures, "checks": checks},
                       indent=2, sort_keys=True, default=str),
            file=sys.stderr,
        )
        sys.exit(1)

    args.out_dir.mkdir(parents=True, exist_ok=True)
    with (args.out_dir / "per-pupil.jsonl").open("w", encoding="utf-8") as handle:
        for record in records:
            handle.write(json.dumps(record, sort_keys=True) + "\n")

    enr_names = enrollment[2]
    row_counts = {"per-pupil.jsonl": len(records)}
    source_files = [
        {
            "role": role,
            "filename": path.name,
            "bytes": path.stat().st_size,
            "sha256": sha256_file(path),
            "probed_url_2026_07_14": PROBED_URLS[key],
        }
        for role, key, path in (
            ("ten_year_f196_matrices", "ten_year", args.ten_year_file),
            ("table3_cached_per_pupil_validation", "table3", args.table3_file),
        )
    ]
    summary = {
        "source_id": "washington.ospi_f196_per_pupil",
        "snapshot_version": SNAPSHOT_VERSION,
        "grain": (
            "one row per district per school year (plus a statewide roll-up row "
            f"with ccddd='{STATEWIDE_CCDDD}'); districts sum to the statewide row"
        ),
        "denominator_basis": (
            "total_full_enrollment = F-196 Total Full Enrollment (K-12 incl "
            "TK/RS/Open Doors/Ancillary/NonStd, plus ages 3-5 SPED and "
            "Institution Ed). NOT the P-223 K-12 FTE, which runs ~4% lower "
            "(Seattle 2024-25: 50,542.03 vs 48,570.11). OSPI's own cached "
            "per-pupil cells use this basis; every per-pupil answer must name it."
        ),
        "measures": [
            "total_full_enrollment (annual average full enrollment, F-196 basis)",
            "gf_revenue (general fund revenues, dollars)",
            "gf_expenditure (general fund expenditures, dollars)",
            "per_pupil_revenue = gf_revenue / total_full_enrollment",
            "per_pupil_expenditure = gf_expenditure / total_full_enrollment",
        ],
        "school_years": {
            "enrollment": enrollment[0],
            "finance": revenue[0],
            "note": "enrollment starts 2013-14; revenues/expenditures start 2014-15",
        },
        "row_counts": row_counts,
        "district_counts_by_year": district_counts_by_year,
        "target_districts": {
            ccddd: enr_names.get(ccddd, "") for ccddd in sorted(TARGET_DISTRICTS)
        },
        "statewide_ccddd": STATEWIDE_CCDDD,
        "discovery_pages": DISCOVERY_PAGES,
        "source_files": source_files,
        "validation_checks": checks,
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "generator": "jurisdictions/washington/scripts/extract_ospi_per_pupil.py",
        "probe_brief": "docs/source-probes/ospi-enrollment-per-pupil.md",
        "source_fingerprint": {
            "snapshot_version": SNAPSHOT_VERSION,
            "public_inspection_urls": DISCOVERY_PAGES,
            "row_counts": row_counts,
            "checks": checks,
        },
    }
    write_json(args.out_dir / "summary.json", summary)

    print(
        json.dumps(
            {
                "ok": True,
                "snapshot_version": SNAPSHOT_VERSION,
                "rows": len(records),
                "checks": checks,
                "output_dir": str(args.out_dir),
            },
            indent=2,
            sort_keys=True,
        )
    )


if __name__ == "__main__":
    main()
