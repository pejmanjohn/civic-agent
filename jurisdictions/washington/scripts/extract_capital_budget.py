#!/usr/bin/env python3
"""Extract the Washington Fiscal WA capital budget snapshot.

This script is intentionally source-specific. It replays reviewed Power BI
publish-to-web querydata payloads (same anonymous
wabi-west-us-api.analysis.windows.net host + X-PowerBI-ResourceKey pattern the
operating-budget extractor uses) for two accepted Fiscal WA capital budget
surfaces and normalizes the known response shapes:

  * Capital summary comparison w/ supplemental (model 12435677,
    Capitalsummarycomparisonsupp.aspx): 2025-27 biennium new appropriations and
    reappropriations by FundingCap.title fund view x FundingCap.Supp
    supplemental scope, plus agency and functional-area rollups.
  * Capital county map (model 10723624, CapitalCountyMap.aspx): county rollups
    of NewApprop plus top named projects for focus counties, for both the
    original enacted (5/20/2025) and supplemental enacted (4/1/2026) versions.

Semantic traps handled here (verified in the source probe brief
docs/source-probes/washington-capital-transportation-budgets.md):
  * FundingCap rows duplicate across the fund-view (title) x supplemental
    format (Supp) slicers. Unfiltered sums double-count (~14.7B vs the correct
    8.5B). Every reported cell is keyed and filtered on BOTH title AND Supp.
  * VersionCodes drift across republished versions (ENACTED vs ENACTED3), so
    versions are pinned via VersionInfoCap / county-view date strings, not
    codes alone.
  * The county map view includes rows beyond the summary comparison's Total
    Budgeted cell (statewide sums run high). This is documented per
    AppropType, not failed on.
  * ProjectId is NOT unique across agencies; projects are keyed on
    Agency + ProjectId.

Resource keys rotate when Fiscal WA republishes the reports, so the extractor
first scrapes each ASPX dashboard page for the current embed resource key and
falls back to the pinned constant, recording which was used.

All dollar values from both models are in THOUSANDS ("Dollars in Thousands"
marker asserted in both report explorations); normalized rows store exact
integer thousands.
"""

from __future__ import annotations

import argparse
import base64
import gzip
import hashlib
import json
import re
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[3]
DATASET_ROOT = ROOT / "jurisdictions" / "washington" / "data" / "capital-budget"

API_HOST = "https://wabi-west-us-api.analysis.windows.net"
QUERYDATA_ENDPOINT = f"{API_HOST}/public/reports/querydata?synchronous=true"

SOURCE_ID = "washington.capital_budget"
BIENNIUM = "2025-27"
DOLLARS_MARKER = "Dollars in Thousands"
AMOUNT_UNITS = "thousands_of_dollars"

FUND_VIEWS = ["Debt Limit Bonds", "Total Budgeted"]
SUPP_SCOPES = ["Biennial + Supplemental", "Supplemental Changes"]
DEFAULT_FUND_VIEW = "Total Budgeted"
CUMULATIVE_SUPP_SCOPE = "Biennial + Supplemental"
CHANGES_SUPP_SCOPE = "Supplemental Changes"

SUMMARY_SURFACE_ID = "capital_summary_comparison_supp_powerbi"
COUNTY_SURFACE_ID = "capital_county_map_powerbi"

SURFACES: dict[str, dict[str, Any]] = {
    SUMMARY_SURFACE_ID: {
        "official_dashboard_page": (
            "https://fiscal.wa.gov/statebudgets/Capitalsummarycomparisonsupp.aspx"
        ),
        "pinned_resource_key": "11832d10-7124-4ff8-901a-688bb1c1f92c",
        "pinned_model_id": 12435677,
        "pinned_dataset_id": "e66d5d40-6ca5-4792-806f-fe16613cc5f3",
        "pinned_dataset_display_name": "BudCapitalSummaryComparisonSupp",
        "expects_dollars_marker": True,
        "expected_entities": {
            "FundingCap": [
                "Biennium",
                "VersionCode",
                "Agency",
                "AppropType",
                "NewAproppAmt",
                "AmountReapprop",
                "Supp",
                "title",
            ],
            "VersionInfoCap": [
                "Biennium",
                "SessionType",
                "VersionCode",
                "Title35",
                "VerTtlDate",
                "VersionID",
                "CreateDate",
                "PublishDate",
            ],
            "Agency": ["Agency", "Title35"],
            "FunctionalArea": ["FunctionalArea", "Title35"],
        },
    },
    COUNTY_SURFACE_ID: {
        "official_dashboard_page": (
            "https://fiscal.wa.gov/statebudgets/CapitalCountyMap.aspx"
        ),
        "pinned_resource_key": "227caf3e-be4e-49d1-9758-2e070ea4b1b8",
        "pinned_model_id": 10723624,
        "pinned_dataset_id": "1328fcef-f071-412f-a9e2-114f6768c00d",
        "pinned_dataset_display_name": "CapitalProjectMapCountyMobile",
        "expects_dollars_marker": True,
        "expected_entities": {
            "CapitalProjectsCountyView": [
                "Biennium",
                "SessionType",
                "VersionCode",
                "VersionTitle",
                "VersionDate",
                "Agency",
                "AgencyTitle",
                "ProjectId",
                "ProjectTitle",
                "AppropType",
                "County",
                "NewApprop",
            ],
            "Titles_County": ["County", "Title35"],
        },
    },
}

# Version pins. Codes are recorded expectations only; selection is by the
# date-bearing label strings, which are stable for a given signed budget.
SUMMARY_ENACTED_PIN = {
    "expected_version_code": "ENACTED3",
    "session_type": "S1",
    "title": "Enacted",
    "ver_ttl_date": "Enacted - 4/1/2026",
}

COUNTY_VERSION_PINS = [
    {
        "id": "enacted_original",
        "label": "original enacted (2025 regular session)",
        "expected_version_code": "ENACTED",
        "session_type": "R1",
        "version_date": "05-20-2025",
        "version_title": "Enacted (05-20-2025)",
    },
    {
        "id": "enacted_supplemental",
        "label": "enacted including 2026 supplemental",
        "expected_version_code": "ENACTED3",
        "session_type": "S1",
        "version_date": "04-01-2026",
        "version_title": "Enacted (04-01-2026)",
    },
]

FOCUS_COUNTY_CODES = ["17", "27", "31", "98"]  # King, Pierce, Snohomish, Statewide
TOP_PROJECTS_PER_COUNTY = 10

APPROP_TYPE_TITLES = {
    "1": "State",
    "2": "Federal",
    "6": "Non-Appropriated",
    "7": "Local",
    "8": "Federal Stimulus",
    "B": "Bonds / Alternative Financing",
}

# Probe-brief expectations (docs/source-probes/washington-capital-transportation-budgets.md,
# probed live 2026-07-14). Every one of these is recomputed live by this
# extractor; summary.json reports both the live and the expected value.
PROBE_EXPECTATIONS = {
    "total_budgeted_cumulative_new_approps_thousands": 8_459_039,
    "total_budgeted_cumulative_reapprops_thousands": 10_085_604,
    "total_budgeted_supplemental_changes_new_approps_thousands": 889_555,
    "derived_original_enacted_new_approps_thousands": 7_569_484,
    "unfiltered_double_count_new_approps_thousands": 14_713_572,
    "king_county_enacted_new_approp_thousands": 1_007_037,
    "county_vs_summary_gap_pct_approx": 10.5,
}

EMBED_URL_RE = re.compile(r"https://app\.powerbi\.com/view\?r=([A-Za-z0-9%_=\-]+)")


class ExtractionError(RuntimeError):
    """Raised when a response does not match this source slice."""


# ---------------------------------------------------------------------------
# HTTP helpers (stdlib-only, mirrors extract_operating_budget.py)
# ---------------------------------------------------------------------------


def decode_response(raw: bytes, content_encoding: str | None) -> str:
    if content_encoding == "gzip" or raw.startswith(b"\x1f\x8b"):
        return gzip.decompress(raw).decode("utf-8")
    return raw.decode("utf-8")


def http_get(url: str, headers: dict[str, str]) -> str:
    request = urllib.request.Request(url, headers=headers)
    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            raw = response.read()
            encoding = response.headers.get("Content-Encoding")
    except urllib.error.URLError as exc:
        raise ExtractionError(f"failed to fetch {url}: {exc}") from exc
    return decode_response(raw, encoding)


def powerbi_headers(resource_key: str) -> dict[str, str]:
    return {
        "Accept": "application/json, text/plain, */*",
        "Accept-Encoding": "gzip",
        "User-Agent": "Mozilla/5.0",
        "X-PowerBI-ResourceKey": resource_key,
    }


def get_powerbi_json(url: str, resource_key: str) -> dict[str, Any]:
    return json.loads(http_get(url, powerbi_headers(resource_key)))


def metadata_endpoint(resource_key: str) -> str:
    return (
        f"{API_HOST}/public/reports/{resource_key}"
        "/modelsAndExploration?preferReadOnlySession=true"
    )


def conceptual_schema_endpoint(resource_key: str) -> str:
    return f"{API_HOST}/public/reports/{resource_key}/conceptualschema"


def post_querydata(resource_key: str, payload: dict[str, Any]) -> dict[str, Any]:
    body = json.dumps(payload, separators=(",", ":")).encode("utf-8")
    request = urllib.request.Request(
        QUERYDATA_ENDPOINT,
        data=body,
        method="POST",
        headers={
            **powerbi_headers(resource_key),
            "ActivityId": "11111111-1111-4111-8111-111111111111",
            "Content-Type": "application/json;charset=UTF-8",
            "Origin": "https://app.powerbi.com",
            "Referer": "https://app.powerbi.com/",
            "RequestId": "22222222-2222-4222-8222-222222222222",
        },
    )
    try:
        with urllib.request.urlopen(request, timeout=90) as response:
            raw = response.read()
            encoding = response.headers.get("Content-Encoding")
    except urllib.error.URLError as exc:
        raise ExtractionError(f"failed to post querydata: {exc}") from exc
    return json.loads(decode_response(raw, encoding))


# ---------------------------------------------------------------------------
# Resource-key resolution (keys rotate on republish)
# ---------------------------------------------------------------------------


def decode_embed_resource_key(embed_r_param: str) -> str | None:
    """Decode the base64 r= payload of a publish-to-web URL into its key."""
    try:
        raw = urllib.parse.unquote(embed_r_param)
        padded = raw + "=" * (-len(raw) % 4)
        decoded = json.loads(base64.b64decode(padded).decode("utf-8"))
        key = decoded.get("k")
        return str(key) if key else None
    except (ValueError, KeyError):
        return None


def scrape_embed_resource_keys(page_url: str) -> list[str]:
    html = http_get(
        page_url,
        {
            "Accept": "text/html,application/xhtml+xml",
            "User-Agent": "Mozilla/5.0",
        },
    )
    keys: list[str] = []
    for match in EMBED_URL_RE.finditer(html):
        key = decode_embed_resource_key(match.group(1))
        if key and key not in keys:
            keys.append(key)
    return keys


def schema_matches_surface(schema: dict[str, Any], surface: dict[str, Any]) -> bool:
    entities = conceptual_entities(schema)
    for entity, fields in surface["expected_entities"].items():
        if entity not in entities:
            return False
        missing = set(fields) - set(entities[entity])
        if missing:
            return False
    return True


def resolve_resource_key(surface_id: str, surface: dict[str, Any]) -> dict[str, Any]:
    """Scrape the ASPX page for the live embed key; fall back to the pin."""
    pinned = surface["pinned_resource_key"]
    resolution: dict[str, Any] = {
        "official_dashboard_page": surface["official_dashboard_page"],
        "pinned_resource_key": pinned,
        "scraped_candidate_keys": [],
        "scrape_error": None,
    }
    try:
        candidates = scrape_embed_resource_keys(surface["official_dashboard_page"])
        resolution["scraped_candidate_keys"] = candidates
    except ExtractionError as exc:
        resolution["scrape_error"] = str(exc)
        resolution["resource_key"] = pinned
        resolution["resource_key_source"] = "pinned_fallback_scrape_failed"
        return resolution

    if pinned in candidates:
        resolution["resource_key"] = pinned
        resolution["resource_key_source"] = "aspx_scrape_confirmed_pin"
        return resolution

    # Pin rotated out: probe each candidate's conceptual schema for the
    # expected entities/fields and take the first match.
    for candidate in candidates:
        try:
            schema = get_powerbi_json(
                conceptual_schema_endpoint(candidate), candidate
            )
        except ExtractionError:
            continue
        if schema_matches_surface(schema, surface):
            resolution["resource_key"] = candidate
            resolution["resource_key_source"] = "aspx_scrape_schema_match"
            return resolution

    resolution["resource_key"] = pinned
    resolution["resource_key_source"] = "pinned_fallback_no_scraped_match"
    return resolution


# ---------------------------------------------------------------------------
# Semantic query builders
# ---------------------------------------------------------------------------


def column_expression(source: str, property_name: str) -> dict[str, Any]:
    return {
        "Column": {
            "Expression": {"SourceRef": {"Source": source}},
            "Property": property_name,
        }
    }


def select_column(source: str, property_name: str, name: str) -> dict[str, Any]:
    expression = column_expression(source, property_name)
    expression["Name"] = name
    return expression


def sum_expression(source: str, property_name: str) -> dict[str, Any]:
    return {
        "Aggregation": {
            "Expression": column_expression(source, property_name),
            "Function": 0,
        }
    }


def select_sum(source: str, property_name: str, name: str) -> dict[str, Any]:
    return {"Aggregation": sum_expression(source, property_name)["Aggregation"], "Name": name}


def select_min(source: str, property_name: str, name: str) -> dict[str, Any]:
    return {
        "Aggregation": {
            "Expression": column_expression(source, property_name),
            "Function": 4,
        },
        "Name": name,
    }


def powerbi_literal(value: str) -> str:
    escaped = value.replace("'", "''")
    return f"'{escaped}'"


def in_filter(source: str, property_name: str, values: list[str]) -> dict[str, Any]:
    return {
        "Condition": {
            "In": {
                "Expressions": [column_expression(source, property_name)],
                "Values": [
                    [{"Literal": {"Value": powerbi_literal(value)}}] for value in values
                ],
            }
        }
    }


def order_by(expression: dict[str, Any], direction: int = 1) -> dict[str, Any]:
    return {"Direction": direction, "Expression": expression}


def querydata_payload(
    surface_state: dict[str, Any],
    query: dict[str, Any],
    visual_id: str,
    count: int,
) -> dict[str, Any]:
    return {
        "version": "1.0.0",
        "queries": [
            {
                "Query": {
                    "Commands": [
                        {
                            "SemanticQueryDataShapeCommand": {
                                "Query": query,
                                "Binding": {
                                    "Primary": {
                                        "Groupings": [
                                            {
                                                "Projections": list(
                                                    range(len(query["Select"]))
                                                )
                                            }
                                        ]
                                    },
                                    "DataReduction": {
                                        "DataVolume": 3,
                                        "Primary": {"Window": {"Count": count}},
                                    },
                                    "Version": 1,
                                },
                                "ExecutionMetricsKind": 1,
                            }
                        }
                    ]
                },
                "QueryId": "",
                "ApplicationContext": {
                    "DatasetId": surface_state["dataset_id"],
                    "Sources": [
                        {
                            "ReportId": surface_state["report_object_id"],
                            "VisualId": visual_id,
                        }
                    ],
                },
            }
        ],
        "cancelQueries": [],
        "modelId": surface_state["model_id"],
    }


# ---------------------------------------------------------------------------
# DSR response parsing
# ---------------------------------------------------------------------------


def response_data(payload: dict[str, Any]) -> dict[str, Any]:
    try:
        return payload["results"][0]["result"]["data"]
    except (KeyError, IndexError, TypeError) as exc:
        raise ExtractionError(
            "querydata response is missing results[0].result.data: "
            + json.dumps(payload)[:400]
        ) from exc


def primary_rows(payload: dict[str, Any], block_name: str = "DM0") -> list[dict[str, Any]]:
    data = response_data(payload)
    try:
        ds = data["dsr"]["DS"][0]
    except (KeyError, IndexError, TypeError) as exc:
        raise ExtractionError("querydata response is missing dsr.DS[0]") from exc
    if "RT" in ds:
        raise ExtractionError(
            "querydata response window truncated (RT restart token present); "
            "increase the DataReduction window count"
        )
    for block in ds.get("PH", []):
        if block_name in block:
            rows = block[block_name]
            if isinstance(rows, list):
                return rows
    raise ExtractionError(f"querydata response does not include {block_name}")


def value_dicts(payload: dict[str, Any]) -> dict[str, list[Any]]:
    return response_data(payload)["dsr"]["DS"][0].get("ValueDicts", {})


def parse_rows(payload: dict[str, Any], output_fields: list[str]) -> list[dict[str, Any]]:
    """Decode PBI DSR rows (C values, R repeat bitmask, Ø null bitmask)."""
    rows = primary_rows(payload)
    dictionaries = value_dicts(payload)
    schema: list[dict[str, Any]] | None = None
    previous: list[Any] = []
    parsed: list[dict[str, Any]] = []

    for row in rows:
        if "S" in row:
            schema = row["S"]
        if "C" not in row and "R" not in row and "Ø" not in row:
            continue
        if schema is None:
            raise ExtractionError("compressed row encountered before schema row")

        values: list[Any] = []
        compressed_values = row.get("C", [])
        compressed_index = 0
        repeat_mask = int(row.get("R", 0))
        null_mask = int(row.get("Ø", 0))
        for index, field_schema in enumerate(schema):
            if null_mask & (1 << index):
                values.append(None)
                continue
            if repeat_mask & (1 << index):
                values.append(previous[index])
                continue
            if compressed_index >= len(compressed_values):
                raise ExtractionError("DSR row is missing expected compressed values")
            value = compressed_values[compressed_index]
            compressed_index += 1
            dictionary_name = field_schema.get("DN")
            if dictionary_name and isinstance(value, int):
                value = dictionaries[dictionary_name][value]
            values.append(value)

        previous = values
        if len(values) != len(output_fields):
            raise ExtractionError(
                f"expected {len(output_fields)} fields, parsed {len(values)}"
            )
        parsed.append(dict(zip(output_fields, values)))
    return parsed


def metric_row_count(payload: dict[str, Any]) -> int | None:
    events = response_data(payload).get("metrics", {}).get("Events", [])
    for event in events:
        metrics = event.get("Metrics", {})
        if "RowCount" in metrics:
            return int(metrics["RowCount"])
    return None


def amount_thousands(value: Any) -> int:
    """Coerce a Power BI sum (already in thousands) to an exact int."""
    if value is None:
        return 0
    if isinstance(value, bool):
        raise ExtractionError(f"unexpected boolean amount: {value!r}")
    if isinstance(value, int):
        return value
    if isinstance(value, float):
        if value != int(value):
            raise ExtractionError(f"non-integer thousands amount: {value!r}")
        return int(value)
    raise ExtractionError(f"unexpected amount type: {value!r}")


def powerbi_date_to_iso(value: Any) -> str | None:
    if value in (None, ""):
        return None
    if isinstance(value, (int, float)):
        return (
            datetime.fromtimestamp(value / 1000, tz=timezone.utc)
            .replace(tzinfo=None)
            .isoformat()
        )
    return str(value)


# ---------------------------------------------------------------------------
# Metadata helpers
# ---------------------------------------------------------------------------


def conceptual_entities(conceptual_schema: dict[str, Any]) -> dict[str, list[str]]:
    schemas = conceptual_schema.get("schemas", [])
    if not schemas:
        raise ExtractionError("conceptual schema response is missing schemas")
    entities = schemas[0].get("schema", {}).get("Entities", [])
    return {
        entity.get("Name"): [prop.get("Name") for prop in entity.get("Properties", [])]
        for entity in entities
    }


def model_metadata(metadata: dict[str, Any]) -> dict[str, Any]:
    try:
        model = metadata["models"][0]
    except (KeyError, IndexError, TypeError) as exc:
        raise ExtractionError("metadata response does not include models[0]") from exc
    exploration = metadata.get("exploration", {})
    report = exploration.get("report", {})
    return {
        "model_id": model.get("id"),
        "display_name": model.get("displayName"),
        "dataset_id": model.get("dbName"),
        "last_refresh_time": model.get("LastRefreshTime"),
        "exploration_id": exploration.get("id"),
        "report_id": exploration.get("reportId"),
        "report_object_id": report.get("objectId"),
    }


def load_surface_state(surface_id: str, surface: dict[str, Any]) -> dict[str, Any]:
    """Resolve the resource key, then fetch and verify live model metadata."""
    resolution = resolve_resource_key(surface_id, surface)
    resource_key = resolution["resource_key"]
    metadata = get_powerbi_json(metadata_endpoint(resource_key), resource_key)
    schema = get_powerbi_json(conceptual_schema_endpoint(resource_key), resource_key)

    if not schema_matches_surface(schema, surface):
        raise ExtractionError(
            f"{surface_id}: conceptual schema for key {resource_key} is missing "
            "expected entities/fields"
        )

    meta = model_metadata(metadata)
    marker_count = json.dumps(metadata).count(DOLLARS_MARKER)
    if surface["expects_dollars_marker"] and marker_count < 1:
        raise ExtractionError(
            f"{surface_id}: '{DOLLARS_MARKER}' marker not found in report "
            "exploration metadata; unit semantics may have changed"
        )

    warnings: list[str] = []
    if meta["model_id"] != surface["pinned_model_id"]:
        warnings.append(
            f"model id drifted from pinned {surface['pinned_model_id']} to "
            f"{meta['model_id']} (report republished)"
        )
    if meta["dataset_id"] != surface["pinned_dataset_id"]:
        warnings.append(
            f"dataset id drifted from pinned {surface['pinned_dataset_id']} to "
            f"{meta['dataset_id']} (report republished)"
        )

    return {
        "surface_id": surface_id,
        "official_dashboard_page": surface["official_dashboard_page"],
        "resource_key": resource_key,
        "resource_key_source": resolution["resource_key_source"],
        "resource_key_resolution": resolution,
        "model_id": meta["model_id"],
        "dataset_id": meta["dataset_id"],
        "dataset_display_name": meta["display_name"],
        "report_object_id": meta["report_object_id"] or "",
        "last_refresh_time": meta["last_refresh_time"],
        "dollars_in_thousands_marker_count": marker_count,
        "pinned_model_id": surface["pinned_model_id"],
        "pinned_dataset_id": surface["pinned_dataset_id"],
        "warnings": warnings,
        "model_metadata": meta,
        "conceptual_entity_fields": {
            entity: fields
            for entity, fields in conceptual_entities(schema).items()
            if entity in surface["expected_entities"]
        },
    }


# ---------------------------------------------------------------------------
# Slice 1: summary comparison model (FundingCap)
# ---------------------------------------------------------------------------


def summary_where(version_code: str) -> list[dict[str, Any]]:
    return [
        in_filter("f", "Biennium", [BIENNIUM]),
        in_filter("f", "VersionCode", [version_code]),
        in_filter("f", "title", FUND_VIEWS),
        in_filter("f", "Supp", SUPP_SCOPES),
    ]


def build_summary_queries(version_code: str) -> dict[str, dict[str, Any]]:
    funding_from = [{"Name": "f", "Entity": "FundingCap", "Type": 0}]
    queries: dict[str, dict[str, Any]] = {}

    queries["version_info"] = {
        "query": {
            "Version": 2,
            "From": [{"Name": "v", "Entity": "VersionInfoCap", "Type": 0}],
            "Select": [
                select_column("v", "Biennium", "biennium"),
                select_column("v", "SessionType", "session_type"),
                select_column("v", "VersionCode", "version_code"),
                select_column("v", "Title35", "version_title"),
                select_column("v", "VerTtlDate", "version_label"),
                select_min("v", "CreateDate", "create_date"),
                select_min("v", "PublishDate", "publish_date"),
            ],
            "Where": [in_filter("v", "Biennium", [BIENNIUM])],
            "OrderBy": [order_by(column_expression("v", "VersionCode"), 1)],
        },
        "fields": [
            "biennium",
            "session_type",
            "version_code",
            "version_title",
            "version_label",
            "create_date",
            "publish_date",
        ],
        "count": 500,
    }

    queries["totals_by_fund_view_and_supp"] = {
        "query": {
            "Version": 2,
            "From": funding_from,
            "Select": [
                select_column("f", "title", "fund_view"),
                select_column("f", "Supp", "supp_scope"),
                select_sum("f", "NewAproppAmt", "new_appropriations_thousands"),
                select_sum("f", "AmountReapprop", "reappropriations_thousands"),
            ],
            "Where": summary_where(version_code),
            "OrderBy": [order_by(column_expression("f", "title"), 1)],
        },
        "fields": [
            "fund_view",
            "supp_scope",
            "new_appropriations_thousands",
            "reappropriations_thousands",
        ],
        "count": 100,
    }

    # Deliberate trap-documentation query: same version, NO title/Supp filter.
    # The result double-counts across the two slicers (~2x) and is only used
    # to document that hazard, never reported as a budget total.
    queries["unfiltered_double_count_check"] = {
        "query": {
            "Version": 2,
            "From": funding_from,
            "Select": [
                select_column("f", "Biennium", "biennium"),
                select_sum("f", "NewAproppAmt", "new_appropriations_thousands"),
            ],
            "Where": [
                in_filter("f", "Biennium", [BIENNIUM]),
                in_filter("f", "VersionCode", [version_code]),
            ],
        },
        "fields": ["biennium", "new_appropriations_thousands"],
        "count": 10,
    }

    queries["by_agency"] = {
        "query": {
            "Version": 2,
            "From": funding_from + [{"Name": "a", "Entity": "Agency", "Type": 0}],
            "Select": [
                select_column("f", "title", "fund_view"),
                select_column("f", "Supp", "supp_scope"),
                select_column("a", "Agency", "agency_code"),
                select_column("a", "Title35", "agency"),
                select_sum("f", "NewAproppAmt", "new_appropriations_thousands"),
                select_sum("f", "AmountReapprop", "reappropriations_thousands"),
            ],
            "Where": summary_where(version_code),
            "OrderBy": [order_by(sum_expression("f", "NewAproppAmt"), 2)],
        },
        "fields": [
            "fund_view",
            "supp_scope",
            "agency_code",
            "agency",
            "new_appropriations_thousands",
            "reappropriations_thousands",
        ],
        "count": 2000,
    }

    queries["by_functional_area"] = {
        "query": {
            "Version": 2,
            "From": funding_from
            + [{"Name": "fa", "Entity": "FunctionalArea", "Type": 0}],
            "Select": [
                select_column("f", "title", "fund_view"),
                select_column("f", "Supp", "supp_scope"),
                select_column("fa", "FunctionalArea", "functional_area_code"),
                select_column("fa", "Title35", "functional_area"),
                select_sum("f", "NewAproppAmt", "new_appropriations_thousands"),
                select_sum("f", "AmountReapprop", "reappropriations_thousands"),
            ],
            "Where": summary_where(version_code),
            "OrderBy": [order_by(sum_expression("f", "NewAproppAmt"), 2)],
        },
        "fields": [
            "fund_view",
            "supp_scope",
            "functional_area_code",
            "functional_area",
            "new_appropriations_thousands",
            "reappropriations_thousands",
        ],
        "count": 500,
    }

    queries["by_approp_type"] = {
        "query": {
            "Version": 2,
            "From": funding_from,
            "Select": [
                select_column("f", "title", "fund_view"),
                select_column("f", "Supp", "supp_scope"),
                select_column("f", "AppropType", "approp_type"),
                select_sum("f", "NewAproppAmt", "new_appropriations_thousands"),
            ],
            "Where": summary_where(version_code),
            "OrderBy": [order_by(column_expression("f", "AppropType"), 1)],
        },
        "fields": [
            "fund_view",
            "supp_scope",
            "approp_type",
            "new_appropriations_thousands",
        ],
        "count": 500,
    }

    return queries


def pin_summary_version(version_rows: list[dict[str, Any]]) -> dict[str, Any]:
    matches = [
        row
        for row in version_rows
        if row["version_label"] == SUMMARY_ENACTED_PIN["ver_ttl_date"]
    ]
    if len(matches) != 1:
        raise ExtractionError(
            "expected exactly one VersionInfoCap row with VerTtlDate "
            f"{SUMMARY_ENACTED_PIN['ver_ttl_date']!r}, found {len(matches)}: "
            f"{[row['version_label'] for row in version_rows]}"
        )
    pinned = dict(matches[0])
    pinned["create_date"] = powerbi_date_to_iso(pinned.get("create_date"))
    pinned["publish_date"] = powerbi_date_to_iso(pinned.get("publish_date"))
    pinned["version_code_matches_pin"] = (
        pinned["version_code"] == SUMMARY_ENACTED_PIN["expected_version_code"]
    )
    pinned["expected_version_code"] = SUMMARY_ENACTED_PIN["expected_version_code"]
    return pinned


# ---------------------------------------------------------------------------
# Slice 2: county map model (CapitalProjectsCountyView)
# ---------------------------------------------------------------------------


def county_where(pin: dict[str, Any], version_code: str) -> list[dict[str, Any]]:
    return [
        in_filter("p", "Biennium", [BIENNIUM]),
        in_filter("p", "SessionType", [pin["session_type"]]),
        in_filter("p", "VersionCode", [version_code]),
    ]


def build_county_discovery_queries() -> dict[str, dict[str, Any]]:
    view_from = [{"Name": "p", "Entity": "CapitalProjectsCountyView", "Type": 0}]
    return {
        "county_version_info": {
            "query": {
                "Version": 2,
                "From": view_from,
                "Select": [
                    select_column("p", "Biennium", "biennium"),
                    select_column("p", "SessionType", "session_type"),
                    select_column("p", "VersionCode", "version_code"),
                    select_column("p", "VersionTitle", "version_title"),
                    select_column("p", "VersionDate", "version_date"),
                ],
                "Where": [in_filter("p", "Biennium", [BIENNIUM])],
                "OrderBy": [order_by(column_expression("p", "VersionCode"), 1)],
            },
            "fields": [
                "biennium",
                "session_type",
                "version_code",
                "version_title",
                "version_date",
            ],
            "count": 500,
        },
        "county_names": {
            "query": {
                "Version": 2,
                "From": [{"Name": "t", "Entity": "Titles_County", "Type": 0}],
                "Select": [
                    select_column("t", "County", "county_code"),
                    select_column("t", "Title35", "county_name"),
                ],
                "Where": [],
                "OrderBy": [order_by(column_expression("t", "County"), 1)],
            },
            "fields": ["county_code", "county_name"],
            "count": 500,
        },
    }


def build_county_version_queries(
    pin: dict[str, Any], version_code: str
) -> dict[str, dict[str, Any]]:
    view_from = [{"Name": "p", "Entity": "CapitalProjectsCountyView", "Type": 0}]
    queries: dict[str, dict[str, Any]] = {
        f"by_county::{pin['id']}": {
            "query": {
                "Version": 2,
                "From": view_from,
                "Select": [
                    select_column("p", "County", "county_code"),
                    select_sum("p", "NewApprop", "new_appropriations_thousands"),
                ],
                "Where": county_where(pin, version_code),
                "OrderBy": [order_by(column_expression("p", "County"), 1)],
            },
            "fields": ["county_code", "new_appropriations_thousands"],
            "count": 500,
        },
        f"county_by_approp_type::{pin['id']}": {
            "query": {
                "Version": 2,
                "From": view_from,
                "Select": [
                    select_column("p", "AppropType", "approp_type"),
                    select_sum("p", "NewApprop", "new_appropriations_thousands"),
                ],
                "Where": county_where(pin, version_code),
                "OrderBy": [order_by(column_expression("p", "AppropType"), 1)],
            },
            "fields": ["approp_type", "new_appropriations_thousands"],
            "count": 100,
        },
    }
    for county_code in FOCUS_COUNTY_CODES:
        queries[f"county_projects::{pin['id']}::{county_code}"] = {
            "query": {
                "Version": 2,
                "From": view_from,
                "Select": [
                    select_column("p", "Agency", "agency_code"),
                    select_column("p", "AgencyTitle", "agency"),
                    select_column("p", "ProjectId", "project_id"),
                    select_column("p", "ProjectTitle", "project_title"),
                    select_sum("p", "NewApprop", "new_appropriations_thousands"),
                ],
                "Where": county_where(pin, version_code)
                + [in_filter("p", "County", [county_code])],
                "OrderBy": [order_by(sum_expression("p", "NewApprop"), 2)],
            },
            "fields": [
                "agency_code",
                "agency",
                "project_id",
                "project_title",
                "new_appropriations_thousands",
            ],
            "count": 8000,
        }
    return queries


def pin_county_versions(version_rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    pinned_versions = []
    for pin in COUNTY_VERSION_PINS:
        matches = [
            row
            for row in version_rows
            if row["version_date"] == pin["version_date"]
            and row["session_type"] == pin["session_type"]
            and str(row["version_title"]).startswith("Enacted")
        ]
        if len(matches) != 1:
            raise ExtractionError(
                f"expected exactly one county-view enacted version dated "
                f"{pin['version_date']} in session {pin['session_type']}, "
                f"found {len(matches)}"
            )
        row = matches[0]
        pinned_versions.append(
            {
                "id": pin["id"],
                "label": pin["label"],
                "biennium": row["biennium"],
                "session_type": row["session_type"],
                "version_code": row["version_code"],
                "version_title": row["version_title"],
                "version_date": row["version_date"],
                "expected_version_code": pin["expected_version_code"],
                "version_code_matches_pin": (
                    row["version_code"] == pin["expected_version_code"]
                ),
            }
        )
    return pinned_versions


def aggregate_projects(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Aggregate project rows keyed on Agency + ProjectId (ProjectId alone is
    NOT unique across agencies)."""
    keyed: dict[tuple[str, str], dict[str, Any]] = {}
    for row in rows:
        key = (str(row["agency_code"]), str(row["project_id"]))
        entry = keyed.setdefault(
            key,
            {
                "agency_code": key[0],
                "agency": row["agency"],
                "project_id": key[1],
                "project_title": row["project_title"],
                "new_appropriations_thousands": 0,
            },
        )
        if not entry["project_title"] and row["project_title"]:
            entry["project_title"] = row["project_title"]
        entry["new_appropriations_thousands"] += amount_thousands(
            row["new_appropriations_thousands"]
        )
    return sorted(
        keyed.values(),
        key=lambda item: (
            -item["new_appropriations_thousands"],
            item["agency_code"],
            item["project_id"],
        ),
    )


def top_named_projects(projects: list[dict[str, Any]], limit: int) -> list[dict[str, Any]]:
    named = [
        project
        for project in projects
        if project["project_title"] not in (None, "")
    ]
    top = []
    for rank, project in enumerate(named[:limit], start=1):
        top.append({"rank": rank, **project})
    return top


# ---------------------------------------------------------------------------
# Validation helpers
# ---------------------------------------------------------------------------


def within_pct(actual: float, expected: float, tolerance_pct: float) -> bool:
    return abs(actual - expected) <= abs(expected) * tolerance_pct / 100.0


def check(
    checks: list[dict[str, Any]],
    *,
    name: str,
    description: str,
    expected: Any,
    actual: Any,
    tolerance_pct: float | None,
    enforced: bool,
) -> None:
    if tolerance_pct is None:
        passed = actual == expected
    else:
        passed = within_pct(actual, expected, tolerance_pct)
    checks.append(
        {
            "name": name,
            "description": description,
            "expected": expected,
            "actual": actual,
            "tolerance_pct": tolerance_pct,
            "passed": passed,
            "enforced": enforced,
        }
    )


def verify_unique_keys(
    rows: list[dict[str, Any]], key_fields: list[str], label: str
) -> None:
    seen: set[tuple[Any, ...]] = set()
    for row in rows:
        key = tuple(row[field] for field in key_fields)
        if key in seen:
            raise ExtractionError(f"duplicate {label} row key: {key}")
        seen.add(key)


def totals_by_cell(rows: list[dict[str, Any]], field: str) -> dict[str, int]:
    totals: dict[str, int] = {}
    for row in rows:
        cell = f"{row['fund_view']} | {row['supp_scope']}"
        totals[cell] = totals.get(cell, 0) + row[field]
    return dict(sorted(totals.items()))


# ---------------------------------------------------------------------------
# Output helpers
# ---------------------------------------------------------------------------


def write_json(path: Path, data: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2, sort_keys=True) + "\n", encoding="utf-8")


def write_jsonl(path: Path, rows: list[dict[str, Any]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    text = "".join(json.dumps(row, sort_keys=True) + "\n" for row in rows)
    path.write_text(text, encoding="utf-8")


def sha256_json(data: Any) -> str:
    payload = json.dumps(data, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(payload).hexdigest()


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--live",
        action="store_true",
        help="Fetch live Power BI metadata and querydata responses (required).",
    )
    parser.add_argument(
        "--output-dir",
        type=Path,
        help="Snapshot output directory (default jurisdictions/washington/data/capital-budget).",
    )
    parser.add_argument(
        "--raw-dir",
        type=Path,
        help="Optional local directory for reviewed raw live responses.",
    )
    return parser.parse_args()


def run_query(
    surface_state: dict[str, Any],
    name: str,
    spec: dict[str, Any],
    raw_store: dict[str, dict[str, Any]],
    query_log: dict[str, dict[str, Any]],
) -> list[dict[str, Any]]:
    payload = querydata_payload(
        surface_state, spec["query"], f"civic_agent_{name.replace('::', '_')}", spec["count"]
    )
    response = post_querydata(surface_state["resource_key"], payload)
    raw_store[name] = response
    rows = parse_rows(response, spec["fields"])
    query_log[name] = {
        "surface_id": surface_state["surface_id"],
        "payload_sha256": sha256_json(payload),
        "response_sha256": sha256_json(response),
        "parsed_row_count": len(rows),
        "reported_row_count": metric_row_count(response),
        "window_count": spec["count"],
    }
    return rows


def main() -> None:
    args = parse_args()
    if not args.live:
        raise ExtractionError(
            "Washington capital budget extraction requires --live (Power BI replay)"
        )
    output_dir = args.output_dir or DATASET_ROOT
    extracted_at = datetime.now(timezone.utc).isoformat()

    raw_store: dict[str, dict[str, Any]] = {}
    query_log: dict[str, dict[str, Any]] = {}
    checks: list[dict[str, Any]] = []
    warnings: list[str] = []

    # ---- Surface resolution + metadata verification -----------------------
    summary_state = load_surface_state(SUMMARY_SURFACE_ID, SURFACES[SUMMARY_SURFACE_ID])
    county_state = load_surface_state(COUNTY_SURFACE_ID, SURFACES[COUNTY_SURFACE_ID])
    for state in (summary_state, county_state):
        warnings.extend(f"{state['surface_id']}: {w}" for w in state["warnings"])
        check(
            checks,
            name=f"{state['surface_id']}.dollars_in_thousands_marker",
            description=(
                "Report exploration metadata contains the 'Dollars in Thousands' "
                "unit marker"
            ),
            expected=True,
            actual=state["dollars_in_thousands_marker_count"] >= 1,
            tolerance_pct=None,
            enforced=True,
        )

    # ---- Slice 1: summary comparison model --------------------------------
    discovery = build_summary_queries("__pending__")
    version_rows = run_query(
        summary_state, "version_info", discovery["version_info"], raw_store, query_log
    )
    summary_version = pin_summary_version(version_rows)
    if not summary_version["version_code_matches_pin"]:
        warnings.append(
            "summary model enacted version code drifted from pinned "
            f"{summary_version['expected_version_code']} to "
            f"{summary_version['version_code']} (selected by date string "
            f"{SUMMARY_ENACTED_PIN['ver_ttl_date']!r})"
        )
    version_code = summary_version["version_code"]

    summary_queries = build_summary_queries(version_code)
    totals_rows = run_query(
        summary_state,
        "totals_by_fund_view_and_supp",
        summary_queries["totals_by_fund_view_and_supp"],
        raw_store,
        query_log,
    )
    trap_rows = run_query(
        summary_state,
        "unfiltered_double_count_check",
        summary_queries["unfiltered_double_count_check"],
        raw_store,
        query_log,
    )
    agency_rows = run_query(
        summary_state, "by_agency", summary_queries["by_agency"], raw_store, query_log
    )
    functional_area_rows = run_query(
        summary_state,
        "by_functional_area",
        summary_queries["by_functional_area"],
        raw_store,
        query_log,
    )
    approp_type_rows = run_query(
        summary_state,
        "by_approp_type",
        summary_queries["by_approp_type"],
        raw_store,
        query_log,
    )

    # Normalize summary rows (amounts are exact integer thousands).
    version_context = {
        "biennium": BIENNIUM,
        "budget_version_code": version_code,
        "budget_version_label": summary_version["version_label"],
        "session_type": summary_version["session_type"],
    }
    totals = []
    for row in totals_rows:
        totals.append(
            {
                **version_context,
                "fund_view": row["fund_view"],
                "supp_scope": row["supp_scope"],
                "new_appropriations_thousands": amount_thousands(
                    row["new_appropriations_thousands"]
                ),
                "reappropriations_thousands": amount_thousands(
                    row["reappropriations_thousands"]
                ),
                "amount_units": AMOUNT_UNITS,
            }
        )
    expected_cells = {
        (fund_view, supp_scope)
        for fund_view in FUND_VIEWS
        for supp_scope in SUPP_SCOPES
    }
    actual_cells = {(row["fund_view"], row["supp_scope"]) for row in totals}
    if actual_cells != expected_cells:
        raise ExtractionError(
            f"unexpected fund-view x supp cells: {sorted(actual_cells)} "
            f"(expected {sorted(expected_cells)})"
        )
    verify_unique_keys(totals, ["fund_view", "supp_scope"], "summary totals")

    def cell(fund_view: str, supp_scope: str) -> dict[str, Any]:
        for row in totals:
            if row["fund_view"] == fund_view and row["supp_scope"] == supp_scope:
                return row
        raise ExtractionError(f"missing totals cell {fund_view} | {supp_scope}")

    normalized_agency = [
        {
            **version_context,
            "fund_view": row["fund_view"],
            "supp_scope": row["supp_scope"],
            "agency_code": str(row["agency_code"]),
            "agency": row["agency"],
            "new_appropriations_thousands": amount_thousands(
                row["new_appropriations_thousands"]
            ),
            "reappropriations_thousands": amount_thousands(
                row["reappropriations_thousands"]
            ),
            "amount_units": AMOUNT_UNITS,
        }
        for row in agency_rows
    ]
    normalized_functional_area = [
        {
            **version_context,
            "fund_view": row["fund_view"],
            "supp_scope": row["supp_scope"],
            "functional_area_code": str(row["functional_area_code"]),
            "functional_area": row["functional_area"],
            "new_appropriations_thousands": amount_thousands(
                row["new_appropriations_thousands"]
            ),
            "reappropriations_thousands": amount_thousands(
                row["reappropriations_thousands"]
            ),
            "amount_units": AMOUNT_UNITS,
        }
        for row in functional_area_rows
    ]
    verify_unique_keys(
        normalized_agency,
        ["fund_view", "supp_scope", "agency_code"],
        "agency rollup",
    )
    verify_unique_keys(
        normalized_functional_area,
        ["fund_view", "supp_scope", "functional_area_code"],
        "functional area rollup",
    )

    # ---- Slice 1 validations ----------------------------------------------
    total_cumulative = cell(DEFAULT_FUND_VIEW, CUMULATIVE_SUPP_SCOPE)
    total_changes = cell(DEFAULT_FUND_VIEW, CHANGES_SUPP_SCOPE)
    derived_original_new = (
        total_cumulative["new_appropriations_thousands"]
        - total_changes["new_appropriations_thousands"]
    )
    derived_original_reapprop = (
        total_cumulative["reappropriations_thousands"]
        - total_changes["reappropriations_thousands"]
    )
    debt_cumulative = cell("Debt Limit Bonds", CUMULATIVE_SUPP_SCOPE)
    debt_changes = cell("Debt Limit Bonds", CHANGES_SUPP_SCOPE)

    check(
        checks,
        name="total_budgeted_enacted_supplemental_new_approps",
        description=(
            f"Total Budgeted / {CUMULATIVE_SUPP_SCOPE} new appropriations for "
            f"{BIENNIUM} {summary_version['version_label']} (thousands)"
        ),
        expected=PROBE_EXPECTATIONS["total_budgeted_cumulative_new_approps_thousands"],
        actual=total_cumulative["new_appropriations_thousands"],
        tolerance_pct=0.1,
        enforced=True,
    )
    check(
        checks,
        name="total_budgeted_enacted_supplemental_reapprops",
        description=(
            f"Total Budgeted / {CUMULATIVE_SUPP_SCOPE} reappropriations (thousands)"
        ),
        expected=PROBE_EXPECTATIONS["total_budgeted_cumulative_reapprops_thousands"],
        actual=total_cumulative["reappropriations_thousands"],
        tolerance_pct=0.1,
        enforced=True,
    )
    check(
        checks,
        name="derived_original_enacted_new_approps",
        description=(
            "Derived original enacted new appropriations = cumulative minus "
            "Supplemental Changes (thousands); matches the publicly reported "
            "~$7.6B original 5/20/2025 enacted capital budget"
        ),
        expected=PROBE_EXPECTATIONS["derived_original_enacted_new_approps_thousands"],
        actual=derived_original_new,
        tolerance_pct=0.1,
        enforced=True,
    )

    trap_total = sum(
        amount_thousands(row["new_appropriations_thousands"]) for row in trap_rows
    )
    four_cell_sum = sum(row["new_appropriations_thousands"] for row in totals)
    check(
        checks,
        name="unfiltered_double_count_trap",
        description=(
            "Unfiltered FundingCap sum (no title/Supp filter) equals the sum of "
            "all four fund-view x supp cells, i.e. it double-counts and must "
            "never be reported as a budget total"
        ),
        expected=four_cell_sum,
        actual=trap_total,
        tolerance_pct=None,
        enforced=True,
    )
    check(
        checks,
        name="unfiltered_double_count_vs_probe",
        description="Unfiltered double-count magnitude matches probe brief",
        expected=PROBE_EXPECTATIONS["unfiltered_double_count_new_approps_thousands"],
        actual=trap_total,
        tolerance_pct=0.1,
        enforced=False,
    )

    agency_cell_totals_new = totals_by_cell(
        normalized_agency, "new_appropriations_thousands"
    )
    fa_cell_totals_new = totals_by_cell(
        normalized_functional_area, "new_appropriations_thousands"
    )
    agency_cell_totals_re = totals_by_cell(
        normalized_agency, "reappropriations_thousands"
    )
    fa_cell_totals_re = totals_by_cell(
        normalized_functional_area, "reappropriations_thousands"
    )
    statewide_cells_new = {
        f"{row['fund_view']} | {row['supp_scope']}": row["new_appropriations_thousands"]
        for row in totals
    }
    statewide_cells_re = {
        f"{row['fund_view']} | {row['supp_scope']}": row["reappropriations_thousands"]
        for row in totals
    }
    for label, rollup_new, rollup_re in (
        ("agency", agency_cell_totals_new, agency_cell_totals_re),
        ("functional_area", fa_cell_totals_new, fa_cell_totals_re),
    ):
        check(
            checks,
            name=f"{label}_rollup_new_approps_crossfoot",
            description=(
                f"{label} rollup new appropriations cross-foot statewide totals "
                "for every fund-view x supp cell"
            ),
            expected=dict(sorted(statewide_cells_new.items())),
            actual=rollup_new,
            tolerance_pct=None,
            enforced=True,
        )
        check(
            checks,
            name=f"{label}_rollup_reapprops_crossfoot",
            description=(
                f"{label} rollup reappropriations cross-foot statewide totals "
                "for every fund-view x supp cell"
            ),
            expected=dict(sorted(statewide_cells_re.items())),
            actual=rollup_re,
            tolerance_pct=None,
            enforced=True,
        )

    # ---- Slice 2: county map model -----------------------------------------
    county_discovery = build_county_discovery_queries()
    county_version_rows = run_query(
        county_state,
        "county_version_info",
        county_discovery["county_version_info"],
        raw_store,
        query_log,
    )
    county_versions = pin_county_versions(county_version_rows)
    for pinned in county_versions:
        if not pinned["version_code_matches_pin"]:
            warnings.append(
                f"county model version code for {pinned['version_date']} drifted "
                f"from pinned {pinned['expected_version_code']} to "
                f"{pinned['version_code']} (selected by date string)"
            )

    county_name_rows = run_query(
        county_state, "county_names", county_discovery["county_names"], raw_store, query_log
    )
    county_names = {
        str(row["county_code"]): row["county_name"] for row in county_name_rows
    }
    for code in FOCUS_COUNTY_CODES:
        if code not in county_names:
            raise ExtractionError(f"Titles_County is missing focus county {code}")

    by_county_rows: list[dict[str, Any]] = []
    county_approp_type: dict[str, list[dict[str, Any]]] = {}
    county_projects: list[dict[str, Any]] = []
    county_totals_by_version: dict[str, dict[str, int]] = {}

    for pinned in county_versions:
        vqueries = build_county_version_queries(
            {"id": pinned["id"], "session_type": pinned["session_type"]},
            pinned["version_code"],
        )
        version_fields = {
            "biennium": BIENNIUM,
            "version_id": pinned["id"],
            "version_code": pinned["version_code"],
            "version_title": pinned["version_title"],
            "version_date": pinned["version_date"],
            "session_type": pinned["session_type"],
        }

        rows = run_query(
            county_state,
            f"by_county::{pinned['id']}",
            vqueries[f"by_county::{pinned['id']}"],
            raw_store,
            query_log,
        )
        totals_map: dict[str, int] = {}
        for row in rows:
            code = str(row["county_code"])
            amount = amount_thousands(row["new_appropriations_thousands"])
            totals_map[code] = amount
            by_county_rows.append(
                {
                    **version_fields,
                    "county_code": code,
                    "county_name": county_names.get(code, f"Unknown county {code}"),
                    "new_appropriations_thousands": amount,
                    "amount_units": AMOUNT_UNITS,
                }
            )
        county_totals_by_version[pinned["id"]] = totals_map

        atype_rows = run_query(
            county_state,
            f"county_by_approp_type::{pinned['id']}",
            vqueries[f"county_by_approp_type::{pinned['id']}"],
            raw_store,
            query_log,
        )
        county_approp_type[pinned["id"]] = [
            {
                "approp_type": str(row["approp_type"]),
                "approp_type_title": APPROP_TYPE_TITLES.get(
                    str(row["approp_type"]), "Unknown"
                ),
                "new_appropriations_thousands": amount_thousands(
                    row["new_appropriations_thousands"]
                ),
            }
            for row in atype_rows
        ]
        check(
            checks,
            name=f"county_rollup_crossfoot::{pinned['id']}",
            description=(
                "Sum of per-county NewApprop equals the independent per-"
                "AppropType sum for the same version (county model internal "
                "cross-foot)"
            ),
            expected=sum(
                row["new_appropriations_thousands"]
                for row in county_approp_type[pinned["id"]]
            ),
            actual=sum(totals_map.values()),
            tolerance_pct=None,
            enforced=True,
        )

        for county_code in FOCUS_COUNTY_CODES:
            qname = f"county_projects::{pinned['id']}::{county_code}"
            project_rows = run_query(
                county_state, qname, vqueries[qname], raw_store, query_log
            )
            aggregated = aggregate_projects(project_rows)
            project_sum = sum(
                item["new_appropriations_thousands"] for item in aggregated
            )
            check(
                checks,
                name=f"project_rows_crossfoot::{pinned['id']}::{county_code}",
                description=(
                    f"Project-grain rows for county {county_code} "
                    f"({county_names[county_code]}) sum to the county rollup"
                ),
                expected=totals_map.get(county_code, 0),
                actual=project_sum,
                tolerance_pct=None,
                enforced=True,
            )
            for project in top_named_projects(aggregated, TOP_PROJECTS_PER_COUNTY):
                county_projects.append(
                    {
                        **version_fields,
                        "county_code": county_code,
                        "county_name": county_names[county_code],
                        **project,
                        "amount_units": AMOUNT_UNITS,
                    }
                )

    verify_unique_keys(by_county_rows, ["version_id", "county_code"], "county rollup")
    verify_unique_keys(
        county_projects,
        ["version_id", "county_code", "agency_code", "project_id"],
        "county top project",
    )

    king_enacted = county_totals_by_version["enacted_original"].get("17", 0)
    check(
        checks,
        name="king_county_enacted_new_approp",
        description=(
            "King County 2025-27 original enacted (05-20-2025) NewApprop "
            "(thousands, county map model)"
        ),
        expected=PROBE_EXPECTATIONS["king_county_enacted_new_approp_thousands"],
        actual=king_enacted,
        tolerance_pct=0.1,
        enforced=True,
    )

    # ---- Documented (not enforced) county-vs-summary reconciliation --------
    county_total_original = sum(
        county_totals_by_version["enacted_original"].values()
    )
    county_total_supplemental = sum(
        county_totals_by_version["enacted_supplemental"].values()
    )
    summary_approp_type_cumulative = {
        str(row["approp_type"]): amount_thousands(row["new_appropriations_thousands"])
        for row in approp_type_rows
        if row["fund_view"] == DEFAULT_FUND_VIEW
        and row["supp_scope"] == CUMULATIVE_SUPP_SCOPE
    }
    county_approp_type_supplemental = {
        row["approp_type"]: row["new_appropriations_thousands"]
        for row in county_approp_type["enacted_supplemental"]
    }
    approp_type_comparison = []
    for atype in sorted(
        set(summary_approp_type_cumulative) | set(county_approp_type_supplemental)
    ):
        summary_amount = summary_approp_type_cumulative.get(atype, 0)
        county_amount = county_approp_type_supplemental.get(atype, 0)
        approp_type_comparison.append(
            {
                "approp_type": atype,
                "approp_type_title": APPROP_TYPE_TITLES.get(atype, "Unknown"),
                "summary_model_total_budgeted_cumulative_thousands": summary_amount,
                "county_model_enacted_supplemental_thousands": county_amount,
                "county_minus_summary_thousands": county_amount - summary_amount,
            }
        )
    gap_original_pct = round(
        (county_total_original - derived_original_new) / derived_original_new * 100, 2
    )
    gap_supplemental_pct = round(
        (county_total_supplemental - total_cumulative["new_appropriations_thousands"])
        / total_cumulative["new_appropriations_thousands"]
        * 100,
        2,
    )
    reconciliation = {
        "status": "documented_not_enforced",
        "explanation": (
            "The county map view (CapitalProjectsCountyView) carries a broader "
            "project universe than the summary comparison model's Total "
            "Budgeted cell, so its statewide sum runs high (probe brief: "
            "~10.5% for the original enacted version). Reconciling by "
            "AppropType shows the alternative-financing side (6 Non-"
            "Appropriated, 7 Local, B Bonds/Alternative Financing) matches the "
            "summary model exactly for the supplemental enacted version, while "
            "appropriated types 1 (State) and 2 (Federal) carry more in the "
            "county view. County-level numbers should therefore be attributed "
            "to the county map surface, not mixed with summary-model totals."
        ),
        "probe_expected_gap_pct_approx": PROBE_EXPECTATIONS[
            "county_vs_summary_gap_pct_approx"
        ],
        "enacted_original": {
            "county_model_statewide_sum_thousands": county_total_original,
            "summary_model_derived_original_enacted_thousands": derived_original_new,
            "gap_thousands": county_total_original - derived_original_new,
            "gap_pct": gap_original_pct,
        },
        "enacted_supplemental": {
            "county_model_statewide_sum_thousands": county_total_supplemental,
            "summary_model_cumulative_thousands": total_cumulative[
                "new_appropriations_thousands"
            ],
            "gap_thousands": (
                county_total_supplemental
                - total_cumulative["new_appropriations_thousands"]
            ),
            "gap_pct": gap_supplemental_pct,
        },
        "by_approp_type_enacted_supplemental": approp_type_comparison,
        "county_model_by_approp_type": county_approp_type,
    }

    # ---- Enforcement gate ---------------------------------------------------
    failed = [c for c in checks if c["enforced"] and not c["passed"]]
    if failed:
        details = "; ".join(
            f"{c['name']}: expected {c['expected']}, got {c['actual']}" for c in failed
        )
        raise ExtractionError(f"enforced validation checks failed: {details}")

    # ---- Write snapshot ------------------------------------------------------
    default_agency_rows = [
        row
        for row in normalized_agency
        if row["fund_view"] == DEFAULT_FUND_VIEW
        and row["supp_scope"] == CUMULATIVE_SUPP_SCOPE
    ]
    default_fa_rows = [
        row
        for row in normalized_functional_area
        if row["fund_view"] == DEFAULT_FUND_VIEW
        and row["supp_scope"] == CUMULATIVE_SUPP_SCOPE
    ]

    def top_rows(rows: list[dict[str, Any]], label: str, count: int) -> list[dict[str, Any]]:
        ordered = sorted(
            rows, key=lambda item: item["new_appropriations_thousands"], reverse=True
        )
        return [
            {
                label: row[label],
                "new_appropriations_thousands": row["new_appropriations_thousands"],
                "reappropriations_thousands": row["reappropriations_thousands"],
            }
            for row in ordered[:count]
        ]

    focus_counties_summary = []
    for county_code in FOCUS_COUNTY_CODES:
        entry: dict[str, Any] = {
            "county_code": county_code,
            "county_name": county_names[county_code],
            "new_appropriations_thousands_by_version": {},
            "top_named_projects_by_version": {},
        }
        for pinned in county_versions:
            entry["new_appropriations_thousands_by_version"][pinned["id"]] = (
                county_totals_by_version[pinned["id"]].get(county_code, 0)
            )
            entry["top_named_projects_by_version"][pinned["id"]] = [
                {
                    key: project[key]
                    for key in (
                        "rank",
                        "agency_code",
                        "agency",
                        "project_id",
                        "project_title",
                        "new_appropriations_thousands",
                    )
                }
                for project in county_projects
                if project["county_code"] == county_code
                and project["version_id"] == pinned["id"]
            ]
        focus_counties_summary.append(entry)

    summary = {
        "source_id": SOURCE_ID,
        "extracted_at": extracted_at,
        "biennium": BIENNIUM,
        "amount_units": AMOUNT_UNITS,
        "amount_units_note": (
            "All amounts are exact integer thousands of dollars, as published "
            "('Dollars in Thousands' marker asserted in both Power BI report "
            "explorations). Amounts are appropriations (budgeted authority), "
            "not actual spending."
        ),
        "surfaces": {
            state["surface_id"]: {
                "official_dashboard_page": state["official_dashboard_page"],
                "resource_key": state["resource_key"],
                "resource_key_source": state["resource_key_source"],
                "pinned_resource_key": SURFACES[state["surface_id"]][
                    "pinned_resource_key"
                ],
                "model_id": state["model_id"],
                "pinned_model_id": state["pinned_model_id"],
                "dataset_id": state["dataset_id"],
                "dataset_display_name": state["dataset_display_name"],
                "model_last_refresh_time": state["last_refresh_time"],
                "dollars_in_thousands_marker_count": state[
                    "dollars_in_thousands_marker_count"
                ],
            }
            for state in (summary_state, county_state)
        },
        "budget_versions": {
            "summary_model_enacted": summary_version,
            "summary_model_all_versions": [
                {
                    "version_code": row["version_code"],
                    "version_title": row["version_title"],
                    "version_label": row["version_label"],
                    "session_type": row["session_type"],
                    "create_date": powerbi_date_to_iso(row.get("create_date")),
                    "publish_date": powerbi_date_to_iso(row.get("publish_date")),
                }
                for row in version_rows
            ],
            "county_model_versions": county_versions,
        },
        "fund_views": FUND_VIEWS,
        "supp_scopes": SUPP_SCOPES,
        "default_fund_view": DEFAULT_FUND_VIEW,
        "default_supp_scope": CUMULATIVE_SUPP_SCOPE,
        "totals_by_fund_view_and_supp": totals,
        "derived_original_enacted": {
            "note": (
                "The summary comparison model only retains supplemental-session "
                "versions; the original 5/20/2025 enacted budget is derived as "
                "cumulative (Biennial + Supplemental) minus Supplemental "
                "Changes for each fund view."
            ),
            "Total Budgeted": {
                "new_appropriations_thousands": derived_original_new,
                "reappropriations_thousands": derived_original_reapprop,
            },
            "Debt Limit Bonds": {
                "new_appropriations_thousands": (
                    debt_cumulative["new_appropriations_thousands"]
                    - debt_changes["new_appropriations_thousands"]
                ),
                "reappropriations_thousands": (
                    debt_cumulative["reappropriations_thousands"]
                    - debt_changes["reappropriations_thousands"]
                ),
            },
        },
        "row_counts": {
            "totals_by_fund_view_and_supp": len(totals),
            "by_agency": len(normalized_agency),
            "by_functional_area": len(normalized_functional_area),
            "by_county": len(by_county_rows),
            "top_projects_by_county": len(county_projects),
        },
        "top_agencies_default_view": top_rows(default_agency_rows, "agency", 8),
        "top_functional_areas_default_view": top_rows(
            default_fa_rows, "functional_area", 8
        ),
        "counties": {
            "focus_counties": focus_counties_summary,
            "statewide_bucket_note": (
                "County code 98 is Fiscal WA's 'Statewide' bucket for projects "
                "not attributed to a single county, not the sum of all counties."
            ),
            "all_counties_sum_thousands_by_version": {
                pinned["id"]: sum(county_totals_by_version[pinned["id"]].values())
                for pinned in county_versions
            },
        },
        "county_vs_summary_reconciliation": reconciliation,
        "probe_expectations": PROBE_EXPECTATIONS,
        "validation_checks": checks,
        "warnings": warnings,
        "notes": [
            "Amounts are budgeted/authorized appropriations, not actual spending.",
            (
                "FundingCap rows duplicate across the fund-view (title) and "
                "supplemental-format (Supp) slicers; every cell here is keyed "
                "on both, and the unfiltered double-count trap is asserted in "
                "validation_checks."
            ),
            (
                "Versions are pinned by date-bearing label strings "
                "(VersionInfoCap.VerTtlDate / county-view VersionDate), not "
                "version codes alone, because codes drift across republishes."
            ),
            (
                "ProjectId is not unique across agencies; project rows are "
                "keyed on agency_code + project_id."
            ),
            (
                "County map totals do not reconcile exactly with the summary "
                "comparison model; see county_vs_summary_reconciliation."
            ),
        ],
    }
    write_json(output_dir / "summary.json", summary)
    write_jsonl(output_dir / "by-agency.jsonl", normalized_agency)
    write_jsonl(output_dir / "by-functional-area.jsonl", normalized_functional_area)
    write_jsonl(output_dir / "by-county.jsonl", by_county_rows)
    write_jsonl(output_dir / "top-projects-by-county.jsonl", county_projects)

    provenance = {
        "source_id": SOURCE_ID,
        "generated_by": "jurisdictions/washington/scripts/extract_capital_budget.py",
        "generated_from_live_powerbi": True,
        "extracted_at": extracted_at,
        "api_host": API_HOST,
        "querydata_endpoint": QUERYDATA_ENDPOINT,
        "source_probe_brief": (
            "docs/source-probes/washington-capital-transportation-budgets.md"
        ),
        "surfaces": {
            state["surface_id"]: {
                "official_dashboard_page": state["official_dashboard_page"],
                "resource_key": state["resource_key"],
                "resource_key_source": state["resource_key_source"],
                "resource_key_resolution": state["resource_key_resolution"],
                "metadata_endpoint": metadata_endpoint(state["resource_key"]),
                "conceptual_schema_endpoint": conceptual_schema_endpoint(
                    state["resource_key"]
                ),
                "model_metadata": state["model_metadata"],
                "pinned_model_id": state["pinned_model_id"],
                "pinned_dataset_id": state["pinned_dataset_id"],
                "conceptual_entity_fields": state["conceptual_entity_fields"],
            }
            for state in (summary_state, county_state)
        },
        "filters": {
            "biennium": BIENNIUM,
            "summary_version": summary_version,
            "county_versions": county_versions,
            "fund_views": FUND_VIEWS,
            "supp_scopes": SUPP_SCOPES,
            "focus_county_codes": FOCUS_COUNTY_CODES,
        },
        "queries": query_log,
        "raw_response_policy": {
            "committed_raw_live_responses": False,
            "reproduction": (
                "python3 jurisdictions/washington/scripts/extract_capital_budget.py "
                "--live"
            ),
        },
    }
    write_json(output_dir / "provenance.json", provenance)

    if args.raw_dir:
        args.raw_dir.mkdir(parents=True, exist_ok=True)
        for name, response in raw_store.items():
            write_json(args.raw_dir / f"{name.replace('::', '__')}.response.json", response)

    print(f"Wrote Washington capital budget snapshot to {output_dir}")
    for item in checks:
        status = "PASS" if item["passed"] else ("FAIL" if item["enforced"] else "WARN")
        print(f"  [{status}] {item['name']}: expected {item['expected']!r}, actual {item['actual']!r}")
    for warning in warnings:
        print(f"  [warning] {warning}")


if __name__ == "__main__":
    main()
