#!/usr/bin/env python3
"""Extend the King County Open Budget Dashboard snapshot with department x year history.

Sibling of extract_open_budget.py. It replays one additional reviewed Power BI
query (Year.Year + AssignmentbyDetailedEntity.Department + Sum(Expenditures)
+ Sum(Revenues), no Where clause, blank CacheKey) and writes
department-by-year.jsonl into the EXISTING snapshot directory, updating
summary.json and provenance.json minimally.

RESTATED-HISTORY WALL: the dashboard maps ALL years onto today's org chart
(DLS - created 2019 - shows 2017-2018 values). Trends are internally
consistent but will not match old budget-book PDFs, and any model refresh can
silently rewrite history. This script therefore ABORTS if the live model
LastRefreshTime no longer matches the refresh time recorded in the checked-in
snapshot.

PARSER TRAP: the multi-year response uses the DSR "R" repeat bitmask and
"Ø" null-omission bitmask (Non KC 2023-2027 and IND revenue rows come
back as omitted nulls meaning zero). extract_open_budget.parse_c_rows is
shaped around the FY2026 single-year response and must NOT be reused here;
this script carries its own bitmask-aware parser.
"""

from __future__ import annotations

import argparse
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))

import extract_open_budget as base  # noqa: E402

ExtractionError = base.ExtractionError

TEMPLATE_KEY = "department_by_year"
TEMPLATE_FILENAME = "department-by-year.query.json"
TEMPLATE_PATH = base.QUERY_TEMPLATE_ROOT / TEMPLATE_FILENAME

EXPECTED_ROWS = 242
EXPECTED_DEPARTMENTS = 22
EXPECTED_YEARS = 11
RESTATEMENT_TELL_DEPARTMENT = "DLS - Local Services"
RESTATED_HISTORY_NOTE = (
    "Department x year history is restated onto the CURRENT org chart: "
    "DLS - Local Services (created 2019) reports 2017-2018 values. Trends are "
    "internally consistent but will not match archived budget-book PDFs, and a "
    "model refresh can silently rewrite history."
)

# The DSR null-omission bitmask key is the literal character U+00D8.
NULL_BITMASK_KEY = "Ø"


def main() -> None:
    args = parse_args()
    source = base.load_json(base.SOURCE_CARD_PATH)
    template = base.load_json(TEMPLATE_PATH)

    require_blank_cachekey(template)

    live_refresh_time: str | None = None
    if args.response_file:
        response = base.load_json(args.response_file)
    else:
        metadata = base.fetch_models_and_exploration(source)
        base.verify_metadata(source, metadata)
        live_refresh_time = base.model_metadata(metadata).get("LastRefreshTime")
        expected_refresh_time = source["observed_model_refresh_time"]
        if live_refresh_time != expected_refresh_time:
            raise ExtractionError(
                "ABORT: live model LastRefreshTime "
                f"{live_refresh_time!r} does not match the checked-in snapshot "
                f"refresh time {expected_refresh_time!r}. The dashboard model "
                "has refreshed since the snapshot was captured, which means "
                "history may have been RESTATED onto a new org chart. Do not "
                "mix this pull into the existing snapshot; capture a new "
                "snapshot version instead."
            )
        response = base.post_querydata(source, template)
        if args.raw_dir:
            base.write_raw_responses(args.raw_dir, {TEMPLATE_KEY: response})

    rows = normalize_department_by_year(response)

    snapshot_dir = base.DATASET_ROOT / str(source["snapshot_version"])
    checks = enforce_validations(rows, snapshot_dir=snapshot_dir)

    rows.sort(key=lambda row: (row["year"], -row["budgeted_expenditure"], row["department"]))
    base.write_jsonl(snapshot_dir / "normalized" / "department-by-year.jsonl", rows)
    update_summary(snapshot_dir, checks)
    update_provenance(
        snapshot_dir,
        template=template,
        response=response,
        checks=checks,
        live_refresh_time=live_refresh_time,
        expected_refresh_time=source["observed_model_refresh_time"],
    )

    print(
        f"Wrote {len(rows)} department x year rows to "
        f"{(snapshot_dir / 'normalized' / 'department-by-year.jsonl').relative_to(base.ROOT)}"
    )
    for name, value in checks.items():
        print(f"  check {name}: {value}")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--response-file",
        type=Path,
        help="Replay a saved raw querydata response instead of fetching live "
        "(skips the live model refresh-time check).",
    )
    parser.add_argument(
        "--raw-dir",
        type=Path,
        help="Optional local directory for the reviewed raw live response.",
    )
    return parser.parse_args()


def require_blank_cachekey(template: dict[str, Any]) -> None:
    # CACHEKEY TRAP: a stale CacheKey copied from another visual makes the
    # service serve that visual's cached result instead of this query.
    for query in template.get("queries", []):
        if query.get("CacheKey") != "":
            raise ExtractionError(
                "department-by-year template must carry a blank CacheKey "
                "(modified templates must not reuse a recorded CacheKey)"
            )


def parse_dsr_bitmask_rows(payload: dict[str, Any]) -> list[dict[str, Any]]:
    """Expand DSR rows honoring the R repeat bitmask and the null bitmask.

    Bit i of "R" means field i repeats the previous row's value and is omitted
    from "C". Bit i of the null bitmask means field i is null and is omitted
    from "C" (the dashboard uses this for zero measures). Dictionary-encoded
    values (descriptor "DN") are looked up in dsr.DS[0].ValueDicts.
    """
    data = base.response_data(payload)
    try:
        ds0 = data["dsr"]["DS"][0]
    except (KeyError, IndexError, TypeError) as exc:
        raise ExtractionError("querydata response is missing dsr.DS[0]") from exc
    value_dicts = ds0.get("ValueDicts", {})
    raw_rows = base.primary_rows(payload, "DM0")

    descriptors: list[dict[str, Any]] | None = None
    previous: list[Any] = []
    parsed: list[dict[str, Any]] = []
    for row in raw_rows:
        if "S" in row:
            descriptors = row["S"]
        if not any(key in row for key in ("C", "R", NULL_BITMASK_KEY)):
            continue
        if descriptors is None:
            raise ExtractionError("data row encountered before schema (S) row")
        repeat_bits = int(row.get("R", 0))
        null_bits = int(row.get(NULL_BITMASK_KEY, 0))
        values = iter(row.get("C", []))
        current: list[Any] = []
        for index, descriptor in enumerate(descriptors):
            bit = 1 << index
            if repeat_bits & bit:
                if index >= len(previous):
                    raise ExtractionError(
                        f"repeat bit set for field {index} with no previous row value"
                    )
                current.append(previous[index])
                continue
            if null_bits & bit:
                current.append(None)
                continue
            try:
                value = next(values)
            except StopIteration as exc:
                raise ExtractionError(
                    "C row has fewer values than the bitmask expansion requires"
                ) from exc
            dictionary_name = descriptor.get("DN")
            if dictionary_name is not None:
                try:
                    value = value_dicts[dictionary_name][value]
                except (KeyError, IndexError, TypeError) as exc:
                    raise ExtractionError(
                        f"value dictionary lookup failed for {dictionary_name}[{value!r}]"
                    ) from exc
            current.append(value)
        leftovers = list(values)
        if leftovers:
            raise ExtractionError(
                f"C row has {len(leftovers)} unconsumed values after bitmask expansion"
            )
        previous = current
        parsed.append(
            {descriptor["N"]: value for descriptor, value in zip(descriptors, current)}
        )
    return parsed


def normalize_department_by_year(payload: dict[str, Any]) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for parsed in parse_dsr_bitmask_rows(payload):
        year = parsed.get("G0")
        department = parsed.get("G1")
        if year is None or department is None:
            raise ExtractionError(f"row is missing year or department: {parsed!r}")
        rows.append(
            {
                "year": int(year),
                "department": str(department),
                "budgeted_expenditure": whole_dollars(parsed.get("M0"), "expenditure"),
                "budgeted_revenue": whole_dollars(parsed.get("M1"), "revenue"),
            }
        )
    return rows


def whole_dollars(value: Any, label: str) -> int:
    if value is None:
        # Null-omission zero (e.g. Non KC 2023-2027 revenue, IND revenue).
        return 0
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ExtractionError(f"{label} value is not numeric: {value!r}")
    if float(value) != int(value):
        raise ExtractionError(f"{label} value is not a whole-dollar amount: {value!r}")
    return int(value)


def enforce_validations(
    rows: list[dict[str, Any]], *, snapshot_dir: Path
) -> dict[str, Any]:
    if len(rows) != EXPECTED_ROWS:
        raise ExtractionError(f"expected {EXPECTED_ROWS} rows, got {len(rows)}")

    years = sorted({row["year"] for row in rows})
    departments = sorted({row["department"] for row in rows})
    if len(years) != EXPECTED_YEARS:
        raise ExtractionError(f"expected {EXPECTED_YEARS} years, got {len(years)}: {years}")
    if len(departments) != EXPECTED_DEPARTMENTS:
        raise ExtractionError(
            f"expected {EXPECTED_DEPARTMENTS} departments, got {len(departments)}"
        )
    for year in years:
        count = sum(1 for row in rows if row["year"] == year)
        if count != EXPECTED_DEPARTMENTS:
            raise ExtractionError(
                f"year {year} has {count} department rows, expected {EXPECTED_DEPARTMENTS}"
            )

    overview_rows = read_jsonl(snapshot_dir / "normalized" / "overview-by-year.jsonl")
    overview_years = [row["year"] for row in overview_rows]
    if years != sorted(overview_years):
        raise ExtractionError(
            f"history years {years} do not match overview years {sorted(overview_years)}"
        )
    for overview in overview_rows:
        year = overview["year"]
        expenditure_sum = sum(
            row["budgeted_expenditure"] for row in rows if row["year"] == year
        )
        revenue_sum = sum(row["budgeted_revenue"] for row in rows if row["year"] == year)
        if expenditure_sum != overview["budgeted_expenditure"]:
            raise ExtractionError(
                f"{year} department expenditure sum {expenditure_sum} != overview "
                f"total {overview['budgeted_expenditure']}"
            )
        if revenue_sum != overview["budgeted_revenue"]:
            raise ExtractionError(
                f"{year} department revenue sum {revenue_sum} != overview "
                f"total {overview['budgeted_revenue']}"
            )

    fy2026_snapshot = read_jsonl(
        snapshot_dir / "normalized" / "department-revenue-expenditure-by-year.jsonl"
    )
    expected_fy2026 = {
        (
            row["department"],
            row["budgeted_expenditure"],
            row["budgeted_revenue"],
        )
        for row in fy2026_snapshot
    }
    actual_fy2026 = {
        (
            row["department"],
            row["budgeted_expenditure"],
            row["budgeted_revenue"],
        )
        for row in rows
        if row["year"] == 2026
    }
    if actual_fy2026 != expected_fy2026:
        raise ExtractionError(
            "FY2026 slice does not match the reviewed department snapshot; "
            f"only_in_history={sorted(actual_fy2026 - expected_fy2026)!r} "
            f"only_in_snapshot={sorted(expected_fy2026 - actual_fy2026)!r}"
        )

    dls_2017 = any(
        row["year"] == 2017 and row["department"] == RESTATEMENT_TELL_DEPARTMENT
        for row in rows
    )
    if not dls_2017:
        raise ExtractionError(
            f"{RESTATEMENT_TELL_DEPARTMENT} is missing from 2017: the model no "
            "longer restates history onto the current org chart, so this "
            "snapshot's restatement assumptions are invalid"
        )

    return {
        "department_by_year_rows": len(rows),
        "department_by_year_departments": len(departments),
        "department_by_year_years": len(years),
        "department_by_year_sums_match_overview_all_years": True,
        "department_by_year_fy2026_matches_department_snapshot": True,
        "department_by_year_dls_present_in_2017": dls_2017,
    }


def read_jsonl(path: Path) -> list[dict[str, Any]]:
    import json

    rows = []
    with path.open(encoding="utf-8") as handle:
        for line in handle:
            line = line.strip()
            if line:
                rows.append(json.loads(line))
    return rows


def update_summary(snapshot_dir: Path, checks: dict[str, Any]) -> None:
    summary_path = snapshot_dir / "summary.json"
    summary = base.load_json(summary_path)
    summary["row_counts"][TEMPLATE_KEY] = checks["department_by_year_rows"]
    summary["validation_checks"].update(checks)
    if RESTATED_HISTORY_NOTE not in summary["notes"]:
        summary["notes"].append(RESTATED_HISTORY_NOTE)
    fingerprint = summary.get("source_fingerprint", {})
    if "row_counts" in fingerprint:
        fingerprint["row_counts"][TEMPLATE_KEY] = checks["department_by_year_rows"]
    if "checks" in fingerprint:
        fingerprint["checks"].update(checks)
    base.write_json(summary_path, summary)


def update_provenance(
    snapshot_dir: Path,
    *,
    template: dict[str, Any],
    response: dict[str, Any],
    checks: dict[str, Any],
    live_refresh_time: str | None,
    expected_refresh_time: str,
) -> None:
    provenance_path = snapshot_dir / "provenance.json"
    provenance = base.load_json(provenance_path)

    template_entry = {
        "template_path": str(TEMPLATE_PATH.relative_to(base.ROOT)),
        "template_sha256": base.sha256_json(template),
        "response_sha256": base.sha256_json(response),
        "visual_id": base.visual_id(template),
        "year_filter": base.template_year(template),
    }
    metrics_entry = {"row_count": base.metric_row_count(response)}

    provenance["query_templates"][TEMPLATE_KEY] = template_entry
    provenance["response_metrics"][TEMPLATE_KEY] = metrics_entry
    integrity = provenance.get("source_fingerprint", {}).get("integrity", {})
    if "query_templates" in integrity:
        integrity["query_templates"][TEMPLATE_KEY] = template_entry
    if "response_metrics" in integrity:
        integrity["response_metrics"][TEMPLATE_KEY] = metrics_entry
    fingerprint = provenance.get("source_fingerprint", {})
    if "row_counts" in fingerprint:
        fingerprint["row_counts"][TEMPLATE_KEY] = checks["department_by_year_rows"]
    if "checks" in fingerprint:
        fingerprint["checks"].update(checks)

    provenance["department_history_extension"] = {
        "generated_by": "jurisdictions/king_county/scripts/extract_open_budget_department_history.py",
        "extended_at": datetime.now(timezone.utc).isoformat(),
        "generated_from_live_powerbi": live_refresh_time is not None,
        "live_model_last_refresh_time": live_refresh_time,
        "snapshot_model_refresh_time": expected_refresh_time,
        "matches_snapshot_model_refresh_time": live_refresh_time == expected_refresh_time
        if live_refresh_time is not None
        else None,
        "restated_history_note": RESTATED_HISTORY_NOTE,
    }
    base.write_json(provenance_path, provenance)


if __name__ == "__main__":
    main()
