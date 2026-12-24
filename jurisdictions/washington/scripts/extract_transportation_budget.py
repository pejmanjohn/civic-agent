#!/usr/bin/env python3
"""Extract the Washington Fiscal WA transportation budget snapshot.

This script is intentionally source-specific. It replays reviewed Power BI
publish-to-web querydata payloads (same anonymous
wabi-west-us-api.analysis.windows.net + X-PowerBI-ResourceKey pattern the
operating-budget extractor uses) against two Fiscal WA models:

  Slice 1 - transportation summary comparison (supplemental) model
    (pinned model 12435697, Transportationsummarycomparisonsupp.aspx).
    2025-27 ENACTED Total Budgeted, operating/capital split via CapitalFlag,
    and the agency x program rollup. CRITICAL: this model's ENACTED version
    is OVERWRITTEN IN PLACE on supplemental enactment - the extractor asserts
    exactly one ENACTED VersionCode for 2025-27 and records its CreateDate
    from Operating_VersionInfo as the revision tell.

  Slice 2 - transportation projects data search model
    (pinned model 5797011, TransportationProjectsDataSearch.aspx).
    Top-15 named projects for ferries (Program W) and highways (Programs I/P)
    at VersionCode 25ENACTD. CRITICAL SEMANTIC recorded on every row: Amount
    in this model is the MULTI-BIENNIUM plan total, NOT the 2025-27
    appropriation. Program codes differ per model (projects 'W' vs summary
    'W0C') - the mapping is emitted per model and amounts are never mixed.

Resource keys rotate when Fiscal WA republishes: the extractor first scrapes
each official ASPX page for the current embed resource key and falls back to
the pinned constant, recording which was used.

All Fiscal WA report values are in THOUSANDS of dollars; the "Dollars in
Thousands" marker is asserted in each model's exploration payload and every
stored amount is an exact integer in thousands with the unit named.
"""

from __future__ import annotations

import argparse
import base64
import gzip
import hashlib
import json
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[3]
JURISDICTION_ROOT = ROOT / "jurisdictions" / "washington"
DATASET_ROOT = JURISDICTION_ROOT / "data" / "transportation-budget"

SOURCE_ID = "washington.transportation_budget"
GENERATED_BY = "jurisdictions/washington/scripts/extract_transportation_budget.py"

POWERBI_API_HOST = "https://wabi-west-us-api.analysis.windows.net"
QUERYDATA_ENDPOINT = f"{POWERBI_API_HOST}/public/reports/querydata?synchronous=true"

BIENNIUM = "2025-27"
SUMMARY_ENACTED_VERSION_CODE = "ENACTED"
PROJECTS_VERSION_CODE = "25ENACTD"
THOUSANDS_MARKER = "Dollars in Thousands"
AMOUNT_UNIT = "thousands_of_dollars"

SUMMARY_SURFACE_ID = "transportation_summary_powerbi"
PROJECTS_SURFACE_ID = "transportation_projects_search_powerbi"

SURFACES: dict[str, dict[str, Any]] = {
    SUMMARY_SURFACE_ID: {
        "official_dashboard_page": (
            "https://fiscal.wa.gov/statebudgets/Transportationsummarycomparisonsupp.aspx"
        ),
        "pinned_resource_key": "21ed4a2b-f7dd-4c7a-8b18-e852c2e38ce2",
        "pinned_model_id": 12435697,
        "expected_dataset_display_name": "BudTransportationSummaryComparisonSuppMobile",
        "required_entities": ["Transpo_Funding", "Operating_VersionInfo", "Titles_Agency"],
    },
    PROJECTS_SURFACE_ID: {
        "official_dashboard_page": (
            "https://fiscal.wa.gov/Search/TransportationProjectsDataSearch.aspx"
        ),
        "pinned_resource_key": "84e44e8a-8efc-4564-9601-7b79bcda212d",
        "pinned_model_id": 5797011,
        "expected_dataset_display_name": "TranspoProjSearch",
        "required_entities": ["Transpo_TransportationProjects"],
    },
}

WSDOT_AGENCY_CODE = "405"
FERRIES_OPERATING_PROGRAM = "X00"  # WSDOT Marine (summary model, operating)
FERRIES_CAPITAL_PROGRAM = "W0C"  # WSF Capital (summary model)
HIGHWAY_IMPROVEMENTS_PROGRAM = "I0C"  # summary model
HIGHWAY_PRESERVATION_PROGRAM = "P0C"  # summary model
REQUIRED_WSDOT_PROGRAMS = {
    FERRIES_OPERATING_PROGRAM: {"capital": False, "label": "WSDOT Marine (ferries operating)"},
    FERRIES_CAPITAL_PROGRAM: {"capital": True, "label": "Washington State Ferries capital"},
    HIGHWAY_IMPROVEMENTS_PROGRAM: {"capital": True, "label": "Highway Improvements"},
    HIGHWAY_PRESERVATION_PROGRAM: {"capital": True, "label": "Highway Preservation"},
}

PROJECTS_FERRIES_PROGRAM = "W"  # projects search model
PROJECTS_HIGHWAY_PROGRAMS = ["I", "P"]  # projects search model

# Program codes DIFFER PER MODEL. This mapping is the only sanctioned bridge;
# amounts must never be mixed across the two models (different semantics).
PROGRAM_CODE_MAPPING = [
    {
        "concept": "WSF ferries capital",
        "summary_model_program": FERRIES_CAPITAL_PROGRAM,
        "projects_model_program": PROJECTS_FERRIES_PROGRAM,
    },
    {
        "concept": "Highway improvements capital",
        "summary_model_program": HIGHWAY_IMPROVEMENTS_PROGRAM,
        "projects_model_program": "I",
    },
    {
        "concept": "Highway preservation capital",
        "summary_model_program": HIGHWAY_PRESERVATION_PROGRAM,
        "projects_model_program": "P",
    },
    {
        "concept": "WSDOT Marine ferries operating",
        "summary_model_program": FERRIES_OPERATING_PROGRAM,
        "projects_model_program": None,
        "note": "Projects search model covers capital project programs only.",
    },
]

PROJECTS_AMOUNT_SEMANTICS = "multi_biennium_plan_total"
PROJECTS_AMOUNT_SEMANTICS_NOTE = (
    "Amount in the projects search model is the MULTI-BIENNIUM plan total for the "
    "project (thousands of dollars), NOT the 2025-27 biennial appropriation. Never "
    "mix these amounts with summary-model biennial amounts (ferries Program W plan "
    "total is ~5x the W0C 2025-27 appropriation)."
)

# Verified numbers from docs/source-probes/washington-capital-transportation-budgets.md
# (probed 2026-07-14). Every value is recomputed live; disagreements are reported
# side-by-side in summary.json rather than silently overwritten.
PROBE_BRIEF = {
    "total_budgeted_thousands": 17_948_487,
    "operating_thousands": 6_732_571,
    "capital_thousands": 11_215_916,
    "ferries_marine_operating_x00_thousands": 776_088,
    "ferries_capital_w0c_thousands": 1_166_000,
    "highway_improvements_i0c_thousands": 5_852_420,
    "highway_preservation_p0c_thousands": 1_713_424,
    "projects_ferries_w_plan_total_thousands": 6_118_703,
}

TOLERANCE_PCT = 0.001  # 0.1%
TOP_N_PROJECTS = 15


class ExtractionError(RuntimeError):
    """Raised when the Power BI response does not match this source slice."""


def main() -> None:
    args = parse_args()
    if not args.live:
        raise ExtractionError("Washington transportation extraction currently requires --live")

    surfaces: dict[str, dict[str, Any]] = {}
    for surface_id, spec in SURFACES.items():
        surfaces[surface_id] = resolve_surface(surface_id, spec)

    responses = run_queries(surfaces)
    if args.raw_dir:
        write_raw_responses(args.raw_dir, responses)

    output_dir = args.output_dir or DATASET_ROOT
    write_snapshot(surfaces=surfaces, responses=responses, output_dir=output_dir)
    print(f"Wrote Washington transportation snapshot to {output_dir}")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--live",
        action="store_true",
        help="Fetch live Power BI metadata and querydata responses.",
    )
    parser.add_argument(
        "--output-dir",
        type=Path,
        help="Snapshot output directory. Defaults to data/transportation-budget/.",
    )
    parser.add_argument(
        "--raw-dir",
        type=Path,
        help="Optional local directory for reviewed raw live responses.",
    )
    return parser.parse_args()


# ---------------------------------------------------------------------------
# Resource-key resolution (keys rotate on republish; scrape first, pin second)
# ---------------------------------------------------------------------------


def resolve_surface(surface_id: str, spec: dict[str, Any]) -> dict[str, Any]:
    """Resolve the live resource key for a surface and verify its model."""
    pinned_key = spec["pinned_resource_key"]
    scrape_error: str | None = None
    scraped_keys: list[str] = []
    try:
        scraped_keys = scrape_embed_resource_keys(spec["official_dashboard_page"])
    except Exception as exc:  # noqa: BLE001 - fall back to the pinned constant
        scrape_error = f"{type(exc).__name__}: {exc}"

    resource_key: str | None = None
    resource_key_source: str | None = None
    if pinned_key in scraped_keys:
        resource_key = pinned_key
        resource_key_source = "scraped_aspx_embed_matches_pinned"
    elif scraped_keys:
        resource_key, resource_key_source = select_rotated_key(spec, scraped_keys)
    if resource_key is None:
        resource_key = pinned_key
        resource_key_source = "pinned_constant_fallback" + (
            f" (scrape failed: {scrape_error})" if scrape_error else " (no scraped key matched)"
        )

    metadata = fetch_models_and_exploration(resource_key)
    conceptual_schema = fetch_conceptual_schema(resource_key)
    model = metadata_model(metadata)
    model_id = model.get("id")

    if resource_key == pinned_key and model_id != spec["pinned_model_id"]:
        raise ExtractionError(
            f"{surface_id}: pinned resource key now serves model {model_id}, "
            f"expected {spec['pinned_model_id']}"
        )
    missing = [
        entity
        for entity in spec["required_entities"]
        if entity not in conceptual_entity_names(conceptual_schema)
    ]
    if missing:
        raise ExtractionError(f"{surface_id}: model {model_id} is missing entities {missing}")

    marker_found = THOUSANDS_MARKER in json.dumps(metadata)
    if not marker_found:
        raise ExtractionError(
            f"{surface_id}: '{THOUSANDS_MARKER}' marker not found in exploration payload; "
            "unit assumption (thousands of dollars) no longer verifiable"
        )

    exploration = metadata.get("exploration", {})
    return {
        "id": surface_id,
        "official_dashboard_page": spec["official_dashboard_page"],
        "pinned_resource_key": pinned_key,
        "pinned_model_id": spec["pinned_model_id"],
        "resource_key": resource_key,
        "resource_key_source": resource_key_source,
        "scraped_resource_keys": scraped_keys,
        "model_id": model_id,
        "model_id_matches_pinned": model_id == spec["pinned_model_id"],
        "dataset_id": model.get("dbName"),
        "dataset_display_name": model.get("displayName"),
        "expected_dataset_display_name": spec["expected_dataset_display_name"],
        "model_last_refresh_time": model.get("LastRefreshTime"),
        "report_id": exploration.get("report", {}).get("objectId"),
        "dollars_in_thousands_marker_asserted": marker_found,
    }


def select_rotated_key(
    spec: dict[str, Any], scraped_keys: list[str]
) -> tuple[str | None, str | None]:
    """Pick among rotated scraped keys by display name, then required entities."""
    candidates: list[tuple[str, str, list[str]]] = []
    for key in scraped_keys:
        try:
            metadata = fetch_models_and_exploration(key)
            schema = fetch_conceptual_schema(key)
        except ExtractionError:
            continue
        display_name = metadata_model(metadata).get("displayName") or ""
        candidates.append((key, display_name, conceptual_entity_names(schema)))
    for key, display_name, entities in candidates:
        if display_name == spec["expected_dataset_display_name"] and all(
            entity in entities for entity in spec["required_entities"]
        ):
            return key, "scraped_aspx_embed_rotated_display_name_match"
    for key, _display_name, entities in candidates:
        if all(entity in entities for entity in spec["required_entities"]):
            return key, "scraped_aspx_embed_rotated_entity_match"
    return None, None


def scrape_embed_resource_keys(page_url: str) -> list[str]:
    html = http_get_text(page_url)
    keys: list[str] = []
    for encoded in re.findall(r"app\.powerbi\.com/view\?r=([A-Za-z0-9%_\-=]+)", html):
        encoded = urllib.parse.unquote(encoded)
        padded = encoded + "=" * (-len(encoded) % 4)
        try:
            embed = json.loads(base64.b64decode(padded))
        except (ValueError, json.JSONDecodeError):
            continue
        key = embed.get("k")
        if isinstance(key, str) and key and key not in keys:
            keys.append(key)
    if not keys:
        raise ExtractionError(f"no Power BI embed resource keys found on {page_url}")
    return keys


def http_get_text(url: str) -> str:
    request = urllib.request.Request(
        url,
        headers={
            "Accept": "text/html,application/xhtml+xml",
            "Accept-Encoding": "gzip",
            "User-Agent": "Mozilla/5.0",
        },
    )
    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            raw = response.read()
            encoding = response.headers.get("Content-Encoding")
    except urllib.error.URLError as exc:
        raise ExtractionError(f"failed to fetch {url}: {exc}") from exc
    return decode_response(raw, encoding)


# ---------------------------------------------------------------------------
# Power BI publish-to-web replay (same pattern as extract_operating_budget.py)
# ---------------------------------------------------------------------------


def powerbi_headers(resource_key: str) -> dict[str, str]:
    return {
        "Accept": "application/json, text/plain, */*",
        "Accept-Encoding": "gzip",
        "User-Agent": "Mozilla/5.0",
        "X-PowerBI-ResourceKey": resource_key,
    }


def fetch_models_and_exploration(resource_key: str) -> dict[str, Any]:
    url = (
        f"{POWERBI_API_HOST}/public/reports/{resource_key}"
        "/modelsAndExploration?preferReadOnlySession=true"
    )
    return get_json(url, resource_key)


def fetch_conceptual_schema(resource_key: str) -> dict[str, Any]:
    url = f"{POWERBI_API_HOST}/public/reports/{resource_key}/conceptualschema"
    return get_json(url, resource_key)


def get_json(url: str, resource_key: str) -> dict[str, Any]:
    request = urllib.request.Request(url, headers=powerbi_headers(resource_key))
    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            raw = response.read()
            encoding = response.headers.get("Content-Encoding")
    except urllib.error.URLError as exc:
        raise ExtractionError(f"failed to fetch {url}: {exc}") from exc
    return json.loads(decode_response(raw, encoding))


def post_querydata(surface: dict[str, Any], query_template: dict[str, Any]) -> dict[str, Any]:
    payload = json.dumps(query_template, separators=(",", ":")).encode("utf-8")
    request = urllib.request.Request(
        QUERYDATA_ENDPOINT,
        data=payload,
        method="POST",
        headers={
            **powerbi_headers(surface["resource_key"]),
            "ActivityId": "11111111-1111-4111-8111-111111111111",
            "Content-Type": "application/json;charset=UTF-8",
            "Origin": "https://app.powerbi.com",
            "Referer": "https://app.powerbi.com/",
            "RequestId": "22222222-2222-4222-8222-222222222222",
        },
    )
    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            raw = response.read()
            encoding = response.headers.get("Content-Encoding")
    except urllib.error.URLError as exc:
        raise ExtractionError(f"failed to post querydata: {exc}") from exc
    return json.loads(decode_response(raw, encoding))


def decode_response(raw: bytes, content_encoding: str | None) -> str:
    if content_encoding == "gzip" or raw.startswith(b"\x1f\x8b"):
        return gzip.decompress(raw).decode("utf-8")
    return raw.decode("utf-8")


def metadata_model(metadata: dict[str, Any]) -> dict[str, Any]:
    try:
        return metadata["models"][0]
    except (KeyError, IndexError, TypeError) as exc:
        raise ExtractionError("metadata response does not include models[0]") from exc


def conceptual_entity_names(conceptual_schema: dict[str, Any]) -> list[str]:
    schemas = conceptual_schema.get("schemas", [])
    if not schemas:
        raise ExtractionError("conceptual schema response is missing schemas")
    entities = schemas[0].get("schema", {}).get("Entities", [])
    return [entity.get("Name") for entity in entities]


# ---------------------------------------------------------------------------
# Query builders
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
    return {
        "Aggregation": sum_expression(source, property_name)["Aggregation"],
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
                "Values": [[{"Literal": {"Value": powerbi_literal(value)}}] for value in values],
            }
        }
    }


def not_null_filter(source: str, property_name: str) -> dict[str, Any]:
    return {
        "Condition": {
            "Not": {
                "Expression": {
                    "In": {
                        "Expressions": [column_expression(source, property_name)],
                        "Values": [[{"Literal": {"Value": "null"}}]],
                    }
                }
            }
        }
    }


def order_by(expression: dict[str, Any], direction: int = 1) -> dict[str, Any]:
    return {"Direction": direction, "Expression": expression}


def querydata_payload(
    surface: dict[str, Any],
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
                                            {"Projections": list(range(len(query["Select"])))}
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
                    "DatasetId": surface["dataset_id"],
                    "Sources": [
                        {
                            "ReportId": surface["report_id"],
                            "VisualId": visual_id,
                        }
                    ],
                },
            }
        ],
        "cancelQueries": [],
        "modelId": surface["model_id"],
    }


def summary_enacted_where() -> list[dict[str, Any]]:
    return [
        in_filter("f", "Biennium", [BIENNIUM]),
        in_filter("f", "VersionCode", [SUMMARY_ENACTED_VERSION_CODE]),
    ]


def build_query_templates(surfaces: dict[str, dict[str, Any]]) -> dict[str, dict[str, Any]]:
    summary = surfaces[SUMMARY_SURFACE_ID]
    projects = surfaces[PROJECTS_SURFACE_ID]

    version_info = {
        "Version": 2,
        "From": [{"Name": "v", "Entity": "Operating_VersionInfo", "Type": 0}],
        "Select": [
            select_column("v", "Biennium", "biennium"),
            select_column("v", "VersionCode", "version_code"),
            select_column("v", "BudgetType", "budget_type"),
            select_column("v", "Title35", "version_title"),
            select_column("v", "CreateDate", "create_date"),
        ],
        "Where": [in_filter("v", "Biennium", [BIENNIUM])],
        "OrderBy": [order_by(column_expression("v", "VersionCode"), 1)],
    }

    total_budgeted = {
        "Version": 2,
        "From": [{"Name": "f", "Entity": "Transpo_Funding", "Type": 0}],
        "Select": [
            select_column("f", "TOTB", "fund_view"),
            select_sum("f", "Amount", "amount_thousands"),
        ],
        "Where": summary_enacted_where(),
    }

    capital_split = {
        "Version": 2,
        "From": [{"Name": "f", "Entity": "Transpo_Funding", "Type": 0}],
        "Select": [
            select_column("f", "Supp", "supp_view"),
            select_column("f", "CapitalFlag", "capital_flag"),
            select_sum("f", "Amount", "amount_thousands"),
        ],
        "Where": summary_enacted_where(),
        "OrderBy": [order_by(column_expression("f", "Supp"), 1)],
    }

    agency_program_rollup = {
        "Version": 2,
        "From": [{"Name": "f", "Entity": "Transpo_Funding", "Type": 0}],
        "Select": [
            select_column("f", "Agency", "agency_code"),
            select_column("f", "Program", "program_code"),
            select_column("f", "CapitalFlag", "capital_flag"),
            select_sum("f", "Amount", "amount_thousands"),
        ],
        "Where": summary_enacted_where(),
        "OrderBy": [order_by(sum_expression("f", "Amount"), 2)],
    }

    agency_titles = {
        "Version": 2,
        "From": [{"Name": "a", "Entity": "Titles_Agency", "Type": 0}],
        "Select": [
            select_column("a", "Agency", "agency_code"),
            select_column("a", "Title35", "agency"),
        ],
        "Where": [in_filter("a", "Biennium", [BIENNIUM])],
        "OrderBy": [order_by(column_expression("a", "Agency"), 1)],
    }

    projects_versions = {
        "Version": 2,
        "From": [{"Name": "p", "Entity": "Transpo_TransportationProjects", "Type": 0}],
        "Select": [
            select_column("p", "Biennium", "biennium"),
            select_column("p", "VersionCode", "version_code"),
            select_column("p", "VersionTitle", "version_title"),
        ],
        "Where": [in_filter("p", "Biennium", [BIENNIUM])],
        "OrderBy": [order_by(column_expression("p", "VersionCode"), 1)],
    }

    projects_program_totals = {
        "Version": 2,
        "From": [{"Name": "p", "Entity": "Transpo_TransportationProjects", "Type": 0}],
        "Select": [
            select_column("p", "Program", "program_code"),
            select_column("p", "ProgramTitle", "program"),
            select_sum("p", "Amount", "amount_thousands"),
        ],
        "Where": [
            in_filter("p", "Biennium", [BIENNIUM]),
            in_filter("p", "VersionCode", [PROJECTS_VERSION_CODE]),
        ],
        "OrderBy": [order_by(column_expression("p", "Program"), 1)],
    }

    def top_projects_query(programs: list[str]) -> dict[str, Any]:
        return {
            "Version": 2,
            "From": [{"Name": "p", "Entity": "Transpo_TransportationProjects", "Type": 0}],
            "Select": [
                select_column("p", "Agency", "agency_code"),
                select_column("p", "AgencyTitle", "agency"),
                select_column("p", "Program", "program_code"),
                select_column("p", "ProgramTitle", "program"),
                select_column("p", "ProjectId", "project_id"),
                select_column("p", "ProjectTitle", "project_title"),
                select_sum("p", "Amount", "amount_thousands"),
            ],
            "Where": [
                in_filter("p", "Biennium", [BIENNIUM]),
                in_filter("p", "VersionCode", [PROJECTS_VERSION_CODE]),
                in_filter("p", "Program", programs),
                not_null_filter("p", "ProjectTitle"),
            ],
            "OrderBy": [order_by(sum_expression("p", "Amount"), 2)],
        }

    return {
        "version_info": querydata_payload(summary, version_info, "codex_tr_version_info", 200),
        "total_budgeted": querydata_payload(summary, total_budgeted, "codex_tr_total_budgeted", 50),
        "capital_split": querydata_payload(summary, capital_split, "codex_tr_capital_split", 50),
        "agency_program_rollup": querydata_payload(
            summary, agency_program_rollup, "codex_tr_agency_program_rollup", 5000
        ),
        "agency_titles": querydata_payload(summary, agency_titles, "codex_tr_agency_titles", 2000),
        "projects_versions": querydata_payload(
            projects, projects_versions, "codex_tr_projects_versions", 200
        ),
        "projects_program_totals": querydata_payload(
            projects, projects_program_totals, "codex_tr_projects_program_totals", 200
        ),
        "projects_top_ferries": querydata_payload(
            projects, top_projects_query([PROJECTS_FERRIES_PROGRAM]), "codex_tr_top_ferries", 500
        ),
        "projects_top_highways": querydata_payload(
            projects, top_projects_query(PROJECTS_HIGHWAY_PROGRAMS), "codex_tr_top_highways", 500
        ),
    }


QUERY_SURFACES = {
    "version_info": SUMMARY_SURFACE_ID,
    "total_budgeted": SUMMARY_SURFACE_ID,
    "capital_split": SUMMARY_SURFACE_ID,
    "agency_program_rollup": SUMMARY_SURFACE_ID,
    "agency_titles": SUMMARY_SURFACE_ID,
    "projects_versions": PROJECTS_SURFACE_ID,
    "projects_program_totals": PROJECTS_SURFACE_ID,
    "projects_top_ferries": PROJECTS_SURFACE_ID,
    "projects_top_highways": PROJECTS_SURFACE_ID,
}


def run_queries(surfaces: dict[str, dict[str, Any]]) -> dict[str, dict[str, Any]]:
    templates = build_query_templates(surfaces)
    responses: dict[str, dict[str, Any]] = {"__templates__": templates}
    for key, template in templates.items():
        responses[key] = post_querydata(surfaces[QUERY_SURFACES[key]], template)
    return responses


# ---------------------------------------------------------------------------
# DSR response parsing (compressed rows, repeat bitmask R, null bitmask Ø,
# dictionary-encoded strings) - same shape the operating extractor replays.
# ---------------------------------------------------------------------------


def response_data(payload: dict[str, Any]) -> dict[str, Any]:
    try:
        return payload["results"][0]["result"]["data"]
    except (KeyError, IndexError, TypeError) as exc:
        raise ExtractionError("querydata response is missing results[0].result.data") from exc


def parse_rows(payload: dict[str, Any], output_fields: list[str]) -> list[dict[str, Any]]:
    data = response_data(payload)
    try:
        ds = data["dsr"]["DS"][0]
    except (KeyError, IndexError, TypeError) as exc:
        raise ExtractionError("querydata response is missing dsr.DS[0]") from exc
    dictionaries = ds.get("ValueDicts", {})

    schema: list[dict[str, Any]] | None = None
    previous: list[Any] = []
    parsed: list[dict[str, Any]] = []
    for block in ds.get("PH", []):
        for rows in block.values():
            if not isinstance(rows, list):
                continue
            for row in rows:
                if "S" in row:
                    schema = row["S"]
                if "C" not in row:
                    continue
                if schema is None:
                    raise ExtractionError("compressed row encountered before schema row")
                compressed_values = row["C"]
                compressed_index = 0
                repeat_mask = int(row.get("R", 0))
                null_mask = int(row.get("Ø", 0))
                values: list[Any] = []
                for index, field_schema in enumerate(schema):
                    if null_mask & (1 << index):
                        values.append(None)
                        continue
                    if repeat_mask & (1 << index):
                        values.append(previous[index])
                        continue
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


def amount_int(value: Any, context: str) -> int:
    if value is None:
        raise ExtractionError(f"null amount for {context}")
    number = float(value)
    rounded = round(number)
    if abs(number - rounded) > 1e-6:
        raise ExtractionError(f"non-integer thousands amount {value!r} for {context}")
    return int(rounded)


def powerbi_datetime_to_iso(value: Any) -> str | None:
    if value in (None, ""):
        return None
    if isinstance(value, (int, float)):
        return (
            datetime.fromtimestamp(value / 1000, tz=timezone.utc)
            .isoformat()
            .replace("+00:00", "Z")
        )
    return str(value)


# ---------------------------------------------------------------------------
# Snapshot assembly + enforced validations
# ---------------------------------------------------------------------------


def within_tolerance(actual: int, expected: int, tolerance_pct: float = TOLERANCE_PCT) -> bool:
    return abs(actual - expected) <= abs(expected) * tolerance_pct


def probe_comparison(live: int, probe: int) -> dict[str, Any]:
    return {
        "live_thousands": live,
        "probe_brief_thousands": probe,
        "matches_probe_brief": live == probe,
    }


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


def write_raw_responses(raw_dir: Path, responses: dict[str, dict[str, Any]]) -> None:
    raw_dir.mkdir(parents=True, exist_ok=True)
    for key, response in responses.items():
        if key == "__templates__":
            continue
        write_json(raw_dir / f"{key}.response.json", response)


def write_snapshot(
    *,
    surfaces: dict[str, dict[str, Any]],
    responses: dict[str, dict[str, Any]],
    output_dir: Path,
) -> None:
    templates = responses["__templates__"]
    validations: dict[str, Any] = {}

    # --- Slice 1: summary model -------------------------------------------
    version_rows = parse_rows(
        responses["version_info"],
        ["biennium", "version_code", "budget_type", "version_title", "create_date"],
    )
    enacted_rows = [
        row for row in version_rows if row["version_code"] == SUMMARY_ENACTED_VERSION_CODE
    ]
    if len(enacted_rows) != 1:
        raise ExtractionError(
            f"expected exactly one {SUMMARY_ENACTED_VERSION_CODE} VersionCode for {BIENNIUM}, "
            f"found {len(enacted_rows)}: {enacted_rows}"
        )
    enacted = enacted_rows[0]
    enacted_create_date_iso = powerbi_datetime_to_iso(enacted["create_date"])
    validations["exactly_one_enacted_version_2025_27"] = {
        "passed": True,
        "version_codes_2025_27": sorted(row["version_code"] for row in version_rows),
        "enacted_create_date": enacted_create_date_iso,
    }

    total_rows = parse_rows(responses["total_budgeted"], ["fund_view", "amount_thousands"])
    if len(total_rows) != 1 or total_rows[0]["fund_view"] != "Total Budgeted":
        raise ExtractionError(f"unexpected TOTB fund views for ENACTED {BIENNIUM}: {total_rows}")
    total_budgeted = amount_int(total_rows[0]["amount_thousands"], "Total Budgeted")

    split_rows = parse_rows(
        responses["capital_split"], ["supp_view", "capital_flag", "amount_thousands"]
    )
    # ENACTED rows PARTITION across the Supp views ('Biennial + Supplemental'
    # holds original biennial items, 'Supplemental Changes' the supplemental
    # delta items); the revised enacted total is the sum of BOTH views.
    by_supp_view: dict[str, dict[str, int]] = {}
    operating_total = 0
    capital_total = 0
    for row in split_rows:
        amount = amount_int(row["amount_thousands"], f"capital split {row}")
        bucket = "capital" if row["capital_flag"] else "operating"
        view = by_supp_view.setdefault(row["supp_view"], {})
        view[bucket] = view.get(bucket, 0) + amount
        if row["capital_flag"]:
            capital_total += amount
        else:
            operating_total += amount

    if operating_total + capital_total != total_budgeted:
        raise ExtractionError(
            "operating + capital does not cross-foot Total Budgeted exactly: "
            f"{operating_total} + {capital_total} != {total_budgeted}"
        )
    validations["operating_plus_capital_equals_total_budgeted"] = {
        "passed": True,
        "operating_thousands": operating_total,
        "capital_thousands": capital_total,
        "total_budgeted_thousands": total_budgeted,
    }

    title_rows = parse_rows(responses["agency_titles"], ["agency_code", "agency"])
    agency_titles: dict[str, str] = {}
    for row in title_rows:
        code = str(row["agency_code"])
        title = row["agency"]
        if code in agency_titles and agency_titles[code] != title:
            raise ExtractionError(
                f"conflicting Titles_Agency titles for {code}: "
                f"{agency_titles[code]!r} vs {title!r}"
            )
        agency_titles[code] = title

    rollup_raw = parse_rows(
        responses["agency_program_rollup"],
        ["agency_code", "program_code", "capital_flag", "amount_thousands"],
    )
    rollup_rows: list[dict[str, Any]] = []
    rollup_index: dict[tuple[str, str, bool], int] = {}
    for row in rollup_raw:
        agency_code = str(row["agency_code"])
        program_code = str(row["program_code"])
        capital_flag = bool(row["capital_flag"])
        amount = amount_int(row["amount_thousands"], f"rollup {agency_code}/{program_code}")
        key = (agency_code, program_code, capital_flag)
        if key in rollup_index:
            raise ExtractionError(f"duplicate rollup key {key}")
        rollup_index[key] = amount
        rollup_rows.append(
            {
                "source_id": SOURCE_ID,
                "source_surface_id": SUMMARY_SURFACE_ID,
                "biennium": BIENNIUM,
                "budget_version_code": SUMMARY_ENACTED_VERSION_CODE,
                "budget_version": enacted["version_title"],
                "budget_version_create_date": enacted_create_date_iso,
                "revision_scope": "biennial_plus_supplemental_revised_in_place",
                "agency_code": agency_code,
                "agency": agency_titles.get(agency_code),
                "program_code": program_code,
                "budget_type": "capital" if capital_flag else "operating",
                "capital_flag": capital_flag,
                "amount_thousands": amount,
                "amount_unit": AMOUNT_UNIT,
            }
        )
    rollup_total = sum(row["amount_thousands"] for row in rollup_rows)
    if rollup_total != total_budgeted:
        raise ExtractionError(
            f"agency x program rollup does not cross-foot Total Budgeted: "
            f"{rollup_total} != {total_budgeted}"
        )
    validations["rollup_cross_foots_total_budgeted"] = {
        "passed": True,
        "rollup_total_thousands": rollup_total,
        "total_budgeted_thousands": total_budgeted,
        "rollup_row_count": len(rollup_rows),
    }

    wsdot_key_programs: dict[str, Any] = {}
    for program_code, spec in REQUIRED_WSDOT_PROGRAMS.items():
        key = (WSDOT_AGENCY_CODE, program_code, spec["capital"])
        if key not in rollup_index:
            raise ExtractionError(
                f"required WSDOT program missing from rollup: {WSDOT_AGENCY_CODE}/{program_code} "
                f"(capital={spec['capital']})"
            )
        wsdot_key_programs[program_code] = {
            "agency_code": WSDOT_AGENCY_CODE,
            "label": spec["label"],
            "budget_type": "capital" if spec["capital"] else "operating",
            "amount_thousands": rollup_index[key],
            "amount_unit": AMOUNT_UNIT,
        }
    validations["required_wsdot_programs_present"] = {
        "passed": True,
        "programs": sorted(REQUIRED_WSDOT_PROGRAMS),
    }

    ferries_operating = wsdot_key_programs[FERRIES_OPERATING_PROGRAM]["amount_thousands"]
    ferries_capital = wsdot_key_programs[FERRIES_CAPITAL_PROGRAM]["amount_thousands"]
    for name, live, probe_key in (
        ("ferries_marine_operating_x00_within_0p1pct", ferries_operating,
         "ferries_marine_operating_x00_thousands"),
        ("ferries_capital_w0c_within_0p1pct", ferries_capital,
         "ferries_capital_w0c_thousands"),
    ):
        expected = PROBE_BRIEF[probe_key]
        if not within_tolerance(live, expected):
            raise ExtractionError(
                f"{name}: live {live} deviates from probe {expected} by more than 0.1%"
            )
        validations[name] = {
            "passed": True,
            "live_thousands": live,
            "probe_brief_thousands": expected,
            "tolerance_pct": TOLERANCE_PCT * 100,
        }

    # --- Slice 2: projects search model ------------------------------------
    projects_version_rows = parse_rows(
        responses["projects_versions"], ["biennium", "version_code", "version_title"]
    )
    projects_versions = {row["version_code"]: row["version_title"] for row in projects_version_rows}
    if PROJECTS_VERSION_CODE not in projects_versions:
        raise ExtractionError(
            f"projects model does not retain version {PROJECTS_VERSION_CODE} for {BIENNIUM}; "
            f"found {sorted(projects_versions)}"
        )
    validations["projects_model_retains_25enactd"] = {
        "passed": True,
        "version_code": PROJECTS_VERSION_CODE,
        "version_title": projects_versions[PROJECTS_VERSION_CODE],
        "versions_retained_2025_27": len(projects_versions),
    }

    program_total_rows = parse_rows(
        responses["projects_program_totals"], ["program_code", "program", "amount_thousands"]
    )
    projects_program_totals = [
        {
            "program_code": str(row["program_code"]),
            "program": row["program"],
            "amount_thousands": amount_int(row["amount_thousands"], f"program {row}"),
            "amount_unit": AMOUNT_UNIT,
            "amount_semantics": PROJECTS_AMOUNT_SEMANTICS,
        }
        for row in program_total_rows
    ]
    by_program = {row["program_code"]: row["amount_thousands"] for row in projects_program_totals}
    if PROJECTS_FERRIES_PROGRAM not in by_program:
        raise ExtractionError(
            f"projects model has no Program {PROJECTS_FERRIES_PROGRAM} rows at "
            f"{PROJECTS_VERSION_CODE}"
        )
    ferries_plan_total = by_program[PROJECTS_FERRIES_PROGRAM]

    # The two-model wall: projects-model Amount is the multi-biennium plan
    # total, so ferries Program W must dwarf the summary-model W0C biennial
    # appropriation. If this ever converges, the semantics changed.
    plan_to_biennial_ratio = ferries_plan_total / ferries_capital if ferries_capital else None
    if plan_to_biennial_ratio is None or plan_to_biennial_ratio <= 2.0:
        raise ExtractionError(
            "two-model wall sanity failed: projects-model ferries plan total "
            f"{ferries_plan_total} is not >> summary-model W0C biennial {ferries_capital}"
        )
    validations["projects_ferries_plan_total_dwarfs_biennial"] = {
        "passed": True,
        "projects_model_program_w_plan_total_thousands": ferries_plan_total,
        "summary_model_program_w0c_biennial_thousands": ferries_capital,
        "plan_to_biennial_ratio": round(plan_to_biennial_ratio, 2),
        "threshold_ratio": 2.0,
    }

    def normalize_top_projects(response_key: str, category: str) -> list[dict[str, Any]]:
        rows = parse_rows(
            responses[response_key],
            [
                "agency_code",
                "agency",
                "program_code",
                "program",
                "project_id",
                "project_title",
                "amount_thousands",
            ],
        )
        normalized = []
        for row in rows:
            title = (row["project_title"] or "").strip()
            if not title:
                continue
            normalized.append(
                {
                    "source_id": SOURCE_ID,
                    "source_surface_id": PROJECTS_SURFACE_ID,
                    "biennium": BIENNIUM,
                    "budget_version_code": PROJECTS_VERSION_CODE,
                    "budget_version": projects_versions[PROJECTS_VERSION_CODE],
                    "category": category,
                    "agency_code": str(row["agency_code"]),
                    "agency": row["agency"],
                    "program_code": str(row["program_code"]),
                    "program": row["program"],
                    "project_id": str(row["project_id"]),
                    # ProjectId is not unique across agencies; key on both.
                    "project_key": f"{row['agency_code']}:{row['project_id']}",
                    "project_title": title,
                    "amount_thousands": amount_int(
                        row["amount_thousands"], f"project {row['project_id']}"
                    ),
                    "amount_unit": AMOUNT_UNIT,
                    "amount_semantics": PROJECTS_AMOUNT_SEMANTICS,
                    "amount_semantics_note": PROJECTS_AMOUNT_SEMANTICS_NOTE,
                }
            )
        normalized.sort(key=lambda row: (-row["amount_thousands"], row["project_title"]))
        top = normalized[:TOP_N_PROJECTS]
        for rank, row in enumerate(top, start=1):
            row["rank"] = rank
        return top

    top_ferries = normalize_top_projects("projects_top_ferries", "ferries")
    top_highways = normalize_top_projects("projects_top_highways", "highways")
    if len(top_ferries) < TOP_N_PROJECTS or len(top_highways) < TOP_N_PROJECTS:
        raise ExtractionError(
            f"expected at least {TOP_N_PROJECTS} named projects per category, got "
            f"ferries={len(top_ferries)} highways={len(top_highways)}"
        )
    validations["top15_named_projects_per_category"] = {
        "passed": True,
        "ferries_rows": len(top_ferries),
        "highways_rows": len(top_highways),
    }

    # --- Probe-brief comparison (report both sides on any disagreement) ----
    probe_brief_comparison = {
        "total_budgeted": probe_comparison(
            total_budgeted, PROBE_BRIEF["total_budgeted_thousands"]
        ),
        "operating": probe_comparison(operating_total, PROBE_BRIEF["operating_thousands"]),
        "capital": probe_comparison(capital_total, PROBE_BRIEF["capital_thousands"]),
        "ferries_marine_operating_x00": probe_comparison(
            ferries_operating, PROBE_BRIEF["ferries_marine_operating_x00_thousands"]
        ),
        "ferries_capital_w0c": probe_comparison(
            ferries_capital, PROBE_BRIEF["ferries_capital_w0c_thousands"]
        ),
        "highway_improvements_i0c": probe_comparison(
            wsdot_key_programs[HIGHWAY_IMPROVEMENTS_PROGRAM]["amount_thousands"],
            PROBE_BRIEF["highway_improvements_i0c_thousands"],
        ),
        "highway_preservation_p0c": probe_comparison(
            wsdot_key_programs[HIGHWAY_PRESERVATION_PROGRAM]["amount_thousands"],
            PROBE_BRIEF["highway_preservation_p0c_thousands"],
        ),
        "projects_ferries_w_plan_total": probe_comparison(
            ferries_plan_total, PROBE_BRIEF["projects_ferries_w_plan_total_thousands"]
        ),
    }

    # --- Write outputs ------------------------------------------------------
    write_jsonl(output_dir / "agency-program-rollup.jsonl", rollup_rows)
    write_jsonl(output_dir / "projects-top15.jsonl", top_ferries + top_highways)

    summary = {
        "source_id": SOURCE_ID,
        "jurisdiction": "washington",
        "dataset": "transportation-budget",
        "generated_by": GENERATED_BY,
        "extracted_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "amount_unit": AMOUNT_UNIT,
        "amount_unit_note": (
            "All amounts are exact integers in THOUSANDS of dollars, as published by "
            "Fiscal WA; the 'Dollars in Thousands' marker was asserted in both models' "
            "exploration payloads."
        ),
        "biennium": BIENNIUM,
        "budget_version": {
            "version_code": SUMMARY_ENACTED_VERSION_CODE,
            "version_title": enacted["version_title"],
            "budget_type": enacted["budget_type"],
            "create_date": enacted_create_date_iso,
            "create_date_epoch_ms": enacted["create_date"],
            "revision_tell_note": (
                "The summary model's ENACTED version is OVERWRITTEN IN PLACE on "
                "supplemental enactment. Operating_VersionInfo.CreateDate is the "
                "revision tell: if it moves, the enacted totals were revised. The "
                "original May-2025 enacted figures survive only in the projects "
                "search model as version 25ENACTD."
            ),
        },
        "surfaces": surfaces,
        "totals": {
            "total_budgeted_thousands": total_budgeted,
            "operating_thousands": operating_total,
            "capital_thousands": capital_total,
            "amount_unit": AMOUNT_UNIT,
            "by_supp_view_thousands": by_supp_view,
            "supp_view_note": (
                "ENACTED rows partition across Transpo_Funding.Supp views: "
                "'Biennial + Supplemental' holds the original biennial items and "
                "'Supplemental Changes' the supplemental delta items; the revised "
                "enacted total is the sum of both views (verified to cross-foot the "
                "unfiltered Total Budgeted sum exactly)."
            ),
        },
        "wsdot_key_programs": wsdot_key_programs,
        "program_code_mapping": PROGRAM_CODE_MAPPING,
        "projects_model": {
            "version_code": PROJECTS_VERSION_CODE,
            "version_title": projects_versions[PROJECTS_VERSION_CODE],
            "versions_retained_2025_27": sorted(projects_versions),
            "amount_semantics": PROJECTS_AMOUNT_SEMANTICS,
            "amount_semantics_note": PROJECTS_AMOUNT_SEMANTICS_NOTE,
            "program_plan_totals": projects_program_totals,
            "ferries_program_w_plan_total_thousands": ferries_plan_total,
            "top15_ferries_program_w": top_ferries,
            "top15_highways_programs_i_p": top_highways,
        },
        "row_counts": {
            "version_info": len(version_rows),
            "agency_program_rollup": len(rollup_rows),
            "agency_titles": len(title_rows),
            "projects_versions_2025_27": len(projects_version_rows),
            "projects_program_totals": len(projects_program_totals),
            "top15_ferries": len(top_ferries),
            "top15_highways": len(top_highways),
        },
        "validation_checks": validations,
        "probe_brief_comparison": probe_brief_comparison,
        "notes": [
            "Amounts are budgeted/authorized report values, not actual spending.",
            (
                "Summary model (pinned 12435697) and projects search model (pinned "
                "5797011) use DIFFERENT program codes (W0C vs W) and DIFFERENT amount "
                "semantics (2025-27 biennial vs multi-biennium plan total); use "
                "program_code_mapping and never mix amounts across models."
            ),
            (
                "Resource keys rotate on republish; the extractor scrapes the "
                "official ASPX pages for the current embed key and falls back to the "
                "pinned constant (see surfaces[*].resource_key_source)."
            ),
        ],
    }
    untitled_agencies = sorted(
        {row["agency_code"] for row in rollup_rows if not row["agency"]}
    )
    if untitled_agencies:
        summary["notes"].append(
            "Titles_Agency (2025-27) has no title row for agency code(s) "
            f"{', '.join(untitled_agencies)}; those rollup rows carry agency=null "
            "(source gap in the model, amounts still cross-foot)."
        )
    write_json(output_dir / "summary.json", summary)

    provenance = {
        "source_id": SOURCE_ID,
        "generated_by": GENERATED_BY,
        "generated_from_live_powerbi": True,
        "extracted_at": summary["extracted_at"],
        "api_host": POWERBI_API_HOST,
        "querydata_endpoint": QUERYDATA_ENDPOINT,
        "source_surfaces": surfaces,
        "queries": {
            key: {
                "source_surface_id": QUERY_SURFACES[key],
                "template_sha256": sha256_json(template),
                "response_sha256": sha256_json(responses[key]),
                "response_row_count_metric": metric_row_count(responses[key]),
            }
            for key, template in templates.items()
        },
        "raw_response_policy": {
            "committed_raw_live_responses": False,
            "reproduction": (
                "python3 jurisdictions/washington/scripts/extract_transportation_budget.py "
                "--live --raw-dir jurisdictions/washington/data/transportation-budget/local_raw"
            ),
        },
        "probe_brief": "docs/source-probes/washington-capital-transportation-budgets.md",
    }
    write_json(output_dir / "provenance.json", provenance)

    print(
        json.dumps(
            {
                "total_budgeted_thousands": total_budgeted,
                "operating_thousands": operating_total,
                "capital_thousands": capital_total,
                "enacted_create_date": enacted_create_date_iso,
                "wsdot_key_programs": {
                    code: item["amount_thousands"] for code, item in wsdot_key_programs.items()
                },
                "projects_ferries_w_plan_total_thousands": ferries_plan_total,
                "validations_passed": sorted(validations),
            },
            indent=2,
        )
    )


if __name__ == "__main__":
    try:
        main()
    except ExtractionError as error:
        print(f"extraction failed: {error}", file=sys.stderr)
        sys.exit(1)
