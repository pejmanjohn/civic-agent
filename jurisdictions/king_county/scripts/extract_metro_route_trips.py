#!/usr/bin/env python3
"""Extract per-route weekday trip counts for King County Metro from a GTFS feed.

Computes, for a single --service-date, the number of scheduled trips per route
for KC Metro ONLY (routes.txt agency_id == "1"), resolving active service_ids
via calendar.txt + calendar_dates.txt. Trips belonging to any other agency in
the feed (Sound Transit agency_id=40, Seattle Streetcar agency_id=23, King
County Marine Division "KMD", ...) are excluded and their counts recorded.

Source walls (docs/source-probes/metro-permits-kcdept.md, Metro section):
  * AGENCY CONTAMINATION - the feed is multi-agency. Filtering is done on
    routes.txt agency_id (== "1"), never on trip counts alone. The current
    feed's agency.txt additionally carries a malformed King County Marine
    Division row whose agency_id column collides with Metro's "1"; the
    water-taxi routes carry agency_id "KMD" in routes.txt so the routes.txt
    filter stays correct. The malformation is detected and recorded.
  * SERVICE CHANGES - feeds rotate at twice-yearly service changes and a
    single feed can span a change (different service_ids activate in each
    period). Trip counts are only meaningful pinned to a service_date; compare
    like day-types across periods, never arbitrary dates.
  * KC Metro's producer ships no feed_info.txt; feed_version is derived from
    the calendar.txt validity window (min start_date - max end_date) when
    feed_info.txt is absent.

Outputs (under --out-dir, default jurisdictions/king_county/data/metro-route-trips):
  * route-trips.jsonl - one row per Metro route with >=1 trip on the service
    date: {feed_version, service_date, route_short_name, route_long_name,
    trips}. Appended per feed, keyed by feed_version: re-running for the same
    feed_version replaces that feed's rows (idempotent).
  * summary.json - per-feed provenance: url, sha256, feed_info presence /
    version, validity window, agency breakdown with excluded trip counts.

Examples:
  # current live feed
  extract_metro_route_trips.py --url https://metro.kingcounty.gov/GTFS/google_transit.zip \
      --service-date 2026-08-12 \
      --expect-metro-trips 11427 --expect-metro-routes 126 --expect-route 101=118

  # historical capture via Wayback (id_ suffix returns the original bytes)
  extract_metro_route_trips.py \
      --url "https://web.archive.org/web/20250602013942id_/https://metro.kingcounty.gov/GTFS/google_transit.zip" \
      --service-date 2025-06-11 \
      --expect-metro-trips 11077 --expect-route 101=114

Stdlib only (zipfile + csv + urllib).
"""

from __future__ import annotations

import argparse
import csv
import datetime as dt
import hashlib
import io
import json
import sys
import urllib.request
import zipfile
from collections import Counter
from pathlib import Path

METRO_AGENCY_ID = "1"
WEEKDAY_COLUMNS = [
    "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday",
]
DEFAULT_OUT_DIR = Path(__file__).resolve().parents[1] / "data" / "metro-route-trips"
USER_AGENT = "civic-agent/metro-route-trips (stdlib urllib)"


class ExtractionError(RuntimeError):
    """Fatal problem with the feed or a failed enforced validation."""


# ---------------------------------------------------------------------------
# Feed loading
# ---------------------------------------------------------------------------

def fetch_feed(url: str | None, zip_path: str | None) -> tuple[bytes, str]:
    """Return (zip bytes, provenance url or path)."""
    if url:
        req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
        with urllib.request.urlopen(req, timeout=300) as resp:
            return resp.read(), url
    assert zip_path is not None
    return Path(zip_path).read_bytes(), zip_path


def read_table(zf: zipfile.ZipFile, name: str, required: bool = True) -> list[dict]:
    """Read a GTFS CSV member into a list of dicts (utf-8-sig tolerant)."""
    if name not in zf.namelist():
        if required:
            raise ExtractionError(f"feed is missing required file {name}")
        return []
    with zf.open(name) as fh:
        reader = csv.DictReader(io.TextIOWrapper(fh, encoding="utf-8-sig"))
        return list(reader)


# ---------------------------------------------------------------------------
# GTFS semantics
# ---------------------------------------------------------------------------

def active_service_ids(calendar: list[dict], calendar_dates: list[dict],
                       service_date: dt.date) -> set[str]:
    """service_ids active on service_date per calendar + calendar_dates."""
    ds = service_date.strftime("%Y%m%d")
    day_col = WEEKDAY_COLUMNS[service_date.weekday()]
    active: set[str] = set()
    for row in calendar:
        if row["start_date"] <= ds <= row["end_date"] and row.get(day_col) == "1":
            active.add(row["service_id"])
    for row in calendar_dates:
        if row["date"] != ds:
            continue
        if row["exception_type"] == "1":
            active.add(row["service_id"])
        elif row["exception_type"] == "2":
            active.discard(row["service_id"])
    return active


def feed_identity(zf: zipfile.ZipFile, calendar: list[dict]) -> tuple[str, dict]:
    """(feed_version, feed_info summary). KC Metro ships no feed_info.txt, so
    fall back to the calendar.txt validity window as the version key."""
    start = min(row["start_date"] for row in calendar)
    end = max(row["end_date"] for row in calendar)
    window = {"start_date": start, "end_date": end, "source": "calendar.txt"}
    feed_info_rows = read_table(zf, "feed_info.txt", required=False)
    if feed_info_rows:
        info = feed_info_rows[0]
        version = info.get("feed_version") or f"{start}-{end}"
        return version, {
            "present": True,
            "feed_version": info.get("feed_version"),
            "feed_start_date": info.get("feed_start_date"),
            "feed_end_date": info.get("feed_end_date"),
            "validity_window": window,
        }
    return f"{start}-{end}", {
        "present": False,
        "note": ("feed_info.txt absent from this producer's feed; feed_version "
                 "derived from calendar.txt validity window"),
        "validity_window": window,
    }


def parse_agencies(agency_rows: list[dict]) -> tuple[dict[str, str], list[str]]:
    """agency_id -> agency_name, plus notes about malformed rows.

    The current KC Metro feed contains a malformed King County Marine Division
    row (an extra leading field shifts every column, so its agency_id column
    reads "1" - colliding with Metro Transit - while routes.txt references it
    as "KMD"). Recover by also mapping the agency_name field when it looks
    like the routes.txt-side id, and record a note.
    """
    names: dict[str, str] = {}
    notes: list[str] = []
    for row in agency_rows:
        agency_id = (row.get("agency_id") or "").strip()
        agency_name = (row.get("agency_name") or "").strip()
        malformed = row.get(None) is not None  # more fields than headers
        if malformed:
            notes.append(
                f"agency.txt row malformed (extra field): agency_id column={agency_id!r}, "
                f"agency_name column={agency_name!r}; row excluded from the id->name map "
                f"and mapped via its name field instead")
            # Shifted row: the name field usually holds the id routes.txt uses.
            if agency_name and agency_name not in names:
                names[agency_name] = row.get("agency_url", "").strip() or agency_name
            continue
        if agency_id in names:
            notes.append(f"duplicate agency_id {agency_id!r} in agency.txt")
            continue
        names[agency_id] = agency_name
    return names, notes


# ---------------------------------------------------------------------------
# Extraction
# ---------------------------------------------------------------------------

def extract(feed_bytes: bytes, source_url: str, service_date: dt.date) -> dict:
    """Compute Metro per-route trip counts and provenance for one feed."""
    sha256 = hashlib.sha256(feed_bytes).hexdigest()
    zf = zipfile.ZipFile(io.BytesIO(feed_bytes))

    calendar = read_table(zf, "calendar.txt")
    calendar_dates = read_table(zf, "calendar_dates.txt", required=False)
    routes = read_table(zf, "routes.txt")
    trips = read_table(zf, "trips.txt")
    agency_rows = read_table(zf, "agency.txt")

    feed_version, feed_info = feed_identity(zf, calendar)
    window = feed_info["validity_window"]
    ds = service_date.strftime("%Y%m%d")
    if not (window["start_date"] <= ds <= window["end_date"]):
        raise ExtractionError(
            f"service date {service_date.isoformat()} is outside the feed validity "
            f"window {window['start_date']}..{window['end_date']}")

    active = active_service_ids(calendar, calendar_dates, service_date)
    if not active:
        raise ExtractionError(
            f"no service_ids active on {service_date.isoformat()}; not a service day "
            "for this feed")

    agency_names, agency_notes = parse_agencies(agency_rows)
    routes_by_id = {row["route_id"]: row for row in routes}
    if len(routes_by_id) != len(routes):
        raise ExtractionError("duplicate route_id values in routes.txt")

    # Enforced invariant: every route referenced by trips.txt resolves in routes.txt.
    unresolved = sorted({t["route_id"] for t in trips} - set(routes_by_id))
    if unresolved:
        raise ExtractionError(
            f"{len(unresolved)} route_id(s) in trips.txt do not resolve in routes.txt: "
            f"{unresolved[:10]}")

    metro_trips_by_route: Counter[str] = Counter()
    trips_by_agency: Counter[str] = Counter()
    for trip in trips:
        if trip["service_id"] not in active:
            continue
        agency_id = (routes_by_id[trip["route_id"]].get("agency_id") or "").strip()
        trips_by_agency[agency_id] += 1
        if agency_id == METRO_AGENCY_ID:
            metro_trips_by_route[trip["route_id"]] += 1

    def route_sort_key(route_id: str):
        short = routes_by_id[route_id]["route_short_name"]
        return (0, int(short)) if short.isdigit() else (1, short)

    rows = [
        {
            "feed_version": feed_version,
            "service_date": service_date.isoformat(),
            "route_short_name": routes_by_id[rid]["route_short_name"],
            "route_long_name": routes_by_id[rid]["route_long_name"],
            "trips": count,
        }
        for rid, count in sorted(metro_trips_by_route.items(),
                                 key=lambda kv: route_sort_key(kv[0]))
    ]

    routes_by_agency = Counter((r.get("agency_id") or "").strip() for r in routes)
    agency_breakdown = [
        {
            "agency_id": agency_id,
            "agency_name": agency_names.get(agency_id),
            "included": agency_id == METRO_AGENCY_ID,
            "routes_in_feed": routes_by_agency.get(agency_id, 0),
            "trips_on_service_date": trips_by_agency.get(agency_id, 0),
        }
        for agency_id in sorted(set(routes_by_agency) | set(trips_by_agency))
    ]
    excluded_by_agency = {a: n for a, n in sorted(trips_by_agency.items())
                          if a != METRO_AGENCY_ID}

    summary = {
        "url": source_url,
        "sha256": sha256,
        "feed_info": feed_info,
        "service_date": service_date.isoformat(),
        "metro": {
            "agency_id": METRO_AGENCY_ID,
            "trips": sum(metro_trips_by_route.values()),
            "routes_with_service": len(metro_trips_by_route),
        },
        "excluded": {
            "trips_total": sum(excluded_by_agency.values()),
            "trips_by_agency": excluded_by_agency,
        },
        "agencies": agency_breakdown,
        "notes": agency_notes,
        "extracted_at": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
    }
    return {"feed_version": feed_version, "rows": rows, "summary": summary}


# ---------------------------------------------------------------------------
# Enforced validations
# ---------------------------------------------------------------------------

def enforce_expectations(result: dict, args: argparse.Namespace) -> None:
    summary = result["summary"]
    failures: list[str] = []
    if args.expect_metro_trips is not None and \
            summary["metro"]["trips"] != args.expect_metro_trips:
        failures.append(f"metro trips {summary['metro']['trips']} != "
                        f"expected {args.expect_metro_trips}")
    if args.expect_metro_routes is not None and \
            summary["metro"]["routes_with_service"] != args.expect_metro_routes:
        failures.append(f"metro routes {summary['metro']['routes_with_service']} != "
                        f"expected {args.expect_metro_routes}")
    by_short = {row["route_short_name"]: row["trips"] for row in result["rows"]}
    for spec in args.expect_route or []:
        short, _, want = spec.partition("=")
        if not want.isdigit():
            raise ExtractionError(f"--expect-route wants SHORT=N, got {spec!r}")
        got = by_short.get(short)
        if got != int(want):
            failures.append(f"route {short} trips {got} != expected {want}")
    if failures:
        raise ExtractionError("enforced validation failed: " + "; ".join(failures))


# ---------------------------------------------------------------------------
# Output (keyed by feed_version, idempotent per feed)
# ---------------------------------------------------------------------------

def write_outputs(result: dict, out_dir: Path) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    feed_version = result["feed_version"]

    jsonl_path = out_dir / "route-trips.jsonl"
    existing: list[dict] = []
    if jsonl_path.exists():
        with jsonl_path.open(encoding="utf-8") as fh:
            existing = [json.loads(line) for line in fh if line.strip()]
    kept = [row for row in existing if row.get("feed_version") != feed_version]
    with jsonl_path.open("w", encoding="utf-8") as fh:
        for row in kept + result["rows"]:
            fh.write(json.dumps(row, ensure_ascii=False) + "\n")

    summary_path = out_dir / "summary.json"
    summary_doc = {
        "dataset": "kc-metro-route-trips",
        "description": ("Per-route weekday trip counts for King County Metro "
                        "(routes.txt agency_id=1) computed from GTFS "
                        "calendar/calendar_dates/trips/routes for a pinned "
                        "service date; other agencies excluded and recorded."),
        "generated_by": "jurisdictions/king_county/scripts/extract_metro_route_trips.py",
        "feeds": {},
    }
    if summary_path.exists():
        summary_doc = json.loads(summary_path.read_text(encoding="utf-8"))
    summary_doc.setdefault("feeds", {})[feed_version] = result["summary"]
    summary_doc["feeds"] = dict(sorted(summary_doc["feeds"].items()))
    summary_path.write_text(json.dumps(summary_doc, indent=2, ensure_ascii=False) + "\n",
                            encoding="utf-8")


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------

def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description=__doc__.splitlines()[0],
        formatter_class=argparse.RawDescriptionHelpFormatter)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--zip", dest="zip_path", metavar="PATH",
                        help="path to a GTFS zip already on disk")
    source.add_argument("--url", metavar="URL",
                        help="GTFS zip URL to download (Metro live feed or a "
                             "web.archive.org capture; use the id_ URL form for "
                             "original bytes)")
    parser.add_argument("--source-url", metavar="URL",
                        help="provenance URL to record when using --zip (e.g. the "
                             "URL the zip was fetched from)")
    parser.add_argument("--service-date", required=True, metavar="YYYY-MM-DD",
                        help="service date to count trips for (pin to a mid-service-"
                             "period weekday; feeds rotate at service changes)")
    parser.add_argument("--out-dir", type=Path, default=DEFAULT_OUT_DIR,
                        help=f"output directory (default: {DEFAULT_OUT_DIR})")
    parser.add_argument("--expect-metro-trips", type=int, metavar="N",
                        help="enforce total Metro trips == N (exit non-zero, no "
                             "output written, on mismatch)")
    parser.add_argument("--expect-metro-routes", type=int, metavar="N",
                        help="enforce Metro routes with service == N")
    parser.add_argument("--expect-route", action="append", metavar="SHORT=N",
                        help="enforce trips for route SHORT == N (repeatable)")
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    try:
        service_date = dt.date.fromisoformat(args.service_date)
    except ValueError:
        print(f"error: invalid --service-date {args.service_date!r}", file=sys.stderr)
        return 2

    try:
        feed_bytes, fetched_from = fetch_feed(args.url, args.zip_path)
        source_url = args.url or args.source_url or fetched_from
        result = extract(feed_bytes, source_url, service_date)
        enforce_expectations(result, args)
        write_outputs(result, args.out_dir)
    except ExtractionError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1

    s = result["summary"]
    print(f"feed_version={result['feed_version']} sha256={s['sha256'][:12]}... "
          f"service_date={s['service_date']}")
    print(f"  metro trips={s['metro']['trips']} across "
          f"{s['metro']['routes_with_service']} routes; excluded "
          f"{s['excluded']['trips_total']} trips {s['excluded']['trips_by_agency']}")
    for note in s["notes"]:
        print(f"  note: {note}")
    print(f"  wrote {args.out_dir / 'route-trips.jsonl'} and "
          f"{args.out_dir / 'summary.json'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
