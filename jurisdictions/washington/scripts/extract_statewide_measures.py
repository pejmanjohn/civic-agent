#!/usr/bin/env python3
"""Snapshot WA statewide ballot-measure results from the SoS results archive.

For each requested election date the script downloads TWO verified exports from
the legacy Secretary of State archive (works 2007-2025; the SoS world splits at
2026 to results.votewa.gov, which this script refuses to guess at):

    https://results.vote.wa.gov/results/{yyyymmdd}/export/{yyyymmdd}_allstate.csv
        -> one row per (race, response) STATE ROLLUP (primary numbers)
    https://results.vote.wa.gov/results/{yyyymmdd}/export/{yyyymmdd}_allcounties.csv
        -> one row per (county, race, response) for state-level races
        -> summed across the 39 counties and required to EQUAL the rollup

Verified live 2026-07-16: both files exist for 20161108 / 20191105 / 20201103 /
20241105 and every statewide measure reconciles EXACTLY (39 counties each).
Capitalized filenames (\"_AllState.csv\") 302-redirect to the lowercase forms.

Key traps encoded here:
- race strings differ per surface and era: the allcounties file prefixes
  "State Measures "/"Advisory Votes "/"Proposed Constitutional Amendments "
  (2016), TWO LEADING SPACES (2019), or "Washington State " (2020/2024), while
  the allstate file uses the bare race name -> measures are joined on the
  extracted (type, number) key, and BOTH verbatim strings are recorded;
- the allcounties file also carries county-administered LOCAL measures
  ("City Of Duvall Advisory Vote No. 1...", "Cowlitz Advisory Vote") ->
  county rows must look statewide after prefix-stripping, and the rollup
  equality check would catch any collision that slipped through;
- responses are NOT always Yes/No: referendums + constitutional amendments use
  Approved/Rejected, advisory votes use Repealed/Maintained -> the verbatim
  labels are recorded on every row and advisory "results" are nonbinding;
- percentages use ballot responses only (the exports carry no blank/under
  votes at this grain).

Usage:
    python3 extract_statewide_measures.py            # the four seed elections
    python3 extract_statewide_measures.py 20191105   # regenerate for a subset

The snapshot (measures.jsonl / summary.json / provenance.json) is regenerated
in full for the requested election list on every run.
"""

from __future__ import annotations

import csv
import hashlib
import io
import json
import re
import sys
import urllib.request
from datetime import datetime, timezone
from pathlib import Path


ROOT = Path(__file__).resolve().parents[3]
DATA_ROOT = ROOT / "jurisdictions" / "washington" / "data" / "statewide-measures"

ARCHIVE_BASE = "https://results.vote.wa.gov/results"
HUMAN_INSPECTION_URL = "https://results.vote.wa.gov"

# November generals seeded by default. The archive era is 2007-2025 only;
# 2026+ lives on results.votewa.gov (undocumented EnhancedVoting API).
SEED_ELECTIONS = ["20161108", "20191105", "20201103", "20241105"]
ARCHIVE_ERA = (2007, 2025)
WA_COUNTY_COUNT = 39

# (type, number) join key. Number-less races ("Cowlitz Advisory Vote") never
# key, which is correct: they are local.
MEASURE_KEY = re.compile(
    r"(?P<kind>Initiative Measure|Referendum Measure|Referendum Bill"
    r"|Advisory Vote|Joint Resolution)\s+No\.\s*(?P<number>\d+)"
)

MEASURE_TYPES = {
    "Initiative Measure": "initiative",
    "Referendum Measure": "referendum",
    "Referendum Bill": "referendum",
    "Advisory Vote": "advisory_vote",
    "Joint Resolution": "constitutional_amendment",
}

# yes-side label -> no-side label; every statewide measure race carries exactly
# one of these response pairs.
RESPONSE_PAIRS = {
    "Yes": "No",
    "Approved": "Rejected",
    "Repealed": "Maintained",
}

# Known category prefixes the allcounties surface puts in front of statewide
# measure race strings (era-dependent). Rows that do not look statewide after
# this check are county-administered local measures and are excluded.
ALLCOUNTIES_STATE_PREFIXES = (
    "Washington State ",
    "State Measures ",
    "Advisory Votes ",
    "Proposed Constitutional Amendments ",
    "Proposed Amendments to the Constitution",
)
BARE_STATE_RACE = re.compile(
    r"^(Initiative Measure|Referendum Measure|Referendum Bill|Advisory Vote"
    r"|(Engrossed\s+)?(Substitute\s+)?(Senate|House) Joint Resolution)\b"
)

# Independent anchors: certified outcomes known from sources OTHER than these
# exports (SoS certification news coverage / voters' pamphlet history). The
# recomputed numbers must agree in direction and land within tolerance.
INDEPENDENT_ANCHORS = [
    {
        "election": "20191105",
        "key": ("initiative", "976"),
        "label": "I-976 ($30 car tabs) certified APPROVED ~53% yes",
        "expected_result": "approved",
        "expected_yes_pct": 53.0,
        "tolerance_pp": 1.0,
    },
    {
        "election": "20241105",
        "key": ("initiative", "2109"),
        "label": "I-2109 (capital gains tax repeal) certified REJECTED ~36-64",
        "expected_result": "rejected",
        "expected_yes_pct": 36.0,
        "tolerance_pp": 1.0,
    },
    {
        "election": "20241105",
        "key": ("initiative", "2117"),
        "label": "I-2117 (Climate Commitment Act repeal) certified REJECTED ~38-62",
        "expected_result": "rejected",
        "expected_yes_pct": 38.0,
        "tolerance_pp": 1.0,
    },
    {
        "election": "20161108",
        "key": ("initiative", "1433"),
        "label": "I-1433 (minimum wage) certified APPROVED ~57.4% yes",
        "expected_result": "approved",
        "expected_yes_pct": 57.4,
        "tolerance_pp": 1.0,
    },
]


class MeasureExtractError(RuntimeError):
    pass


def download(url: str) -> bytes:
    request = urllib.request.Request(
        url,
        headers={
            "User-Agent": "civic-agent-sos-extractor (+https://github.com/pejmanjohn/civic-agent)"
        },
    )
    with urllib.request.urlopen(request, timeout=120) as response:
        return response.read()


def parse_csv(payload: bytes, required_columns: set[str], url: str) -> list[dict]:
    text = payload.decode("utf-8-sig")
    rows = list(csv.DictReader(io.StringIO(text)))
    if not rows:
        raise MeasureExtractError(f"no rows parsed from {url}")
    missing = required_columns - set(rows[0])
    if missing:
        raise MeasureExtractError(
            f"schema changed at {url}: missing columns {sorted(missing)}. Re-probe."
        )
    return rows


def measure_key(race: str) -> tuple[str, str] | None:
    match = MEASURE_KEY.search(race)
    if not match:
        return None
    return (MEASURE_TYPES[match.group("kind")], match.group("number"))


def looks_statewide_on_allcounties(race: str) -> bool:
    stripped = race.strip()
    if any(stripped.startswith(prefix) for prefix in ALLCOUNTIES_STATE_PREFIXES):
        return True
    return bool(BARE_STATE_RACE.match(stripped))


def validate_election_date(yyyymmdd: str) -> str:
    if not re.fullmatch(r"\d{8}", yyyymmdd):
        raise MeasureExtractError(f"election date must be yyyymmdd, got {yyyymmdd!r}")
    datetime.strptime(yyyymmdd, "%Y%m%d")  # raises on impossible dates
    year = int(yyyymmdd[:4])
    if not ARCHIVE_ERA[0] <= year <= ARCHIVE_ERA[1]:
        raise MeasureExtractError(
            f"{yyyymmdd} is outside the legacy archive era {ARCHIVE_ERA}; "
            "2026+ results live on results.votewa.gov (different, undocumented API) - re-probe."
        )
    return yyyymmdd


def election_label(yyyymmdd: str) -> str:
    iso = f"{yyyymmdd[:4]}-{yyyymmdd[4:6]}-{yyyymmdd[6:]}"
    kind = "general" if yyyymmdd[4:6] == "11" else "election"
    return f"{iso} {kind}"


def split_responses(
    votes_by_response: dict[str, int], context: str
) -> tuple[str, str]:
    """Return (yes_label, no_label) after enforcing a known two-response pair."""
    labels = set(votes_by_response)
    if len(labels) != 2:
        raise MeasureExtractError(
            f"{context}: expected exactly 2 responses, got {sorted(labels)}"
        )
    for yes_label, no_label in RESPONSE_PAIRS.items():
        if labels == {yes_label, no_label}:
            return yes_label, no_label
    raise MeasureExtractError(f"{context}: unknown response pair {sorted(labels)}")


def extract_election(yyyymmdd: str) -> tuple[list[dict], dict]:
    allstate_url = f"{ARCHIVE_BASE}/{yyyymmdd}/export/{yyyymmdd}_allstate.csv"
    allcounties_url = f"{ARCHIVE_BASE}/{yyyymmdd}/export/{yyyymmdd}_allcounties.csv"

    allstate_payload = download(allstate_url)
    allcounties_payload = download(allcounties_url)

    state_rows = parse_csv(
        allstate_payload,
        {"Race", "Candidate", "Votes", "JurisdictionName"},
        allstate_url,
    )
    county_rows = parse_csv(
        allcounties_payload,
        {"County", "Race", "Candidate", "Votes"},
        allcounties_url,
    )

    # State rollup: the statewide measure set (local measures never appear on
    # this surface - verified: Duvall/Seattle 2016 and Cowlitz 2024 are absent).
    rollup: dict[tuple[str, str], dict] = {}
    for row in state_rows:
        key = measure_key(row["Race"])
        if key is None:
            continue
        entry = rollup.setdefault(
            key, {"race_string": row["Race"], "votes": {}}
        )
        if entry["race_string"] != row["Race"]:
            raise MeasureExtractError(
                f"{yyyymmdd}: key {key} maps to two allstate race strings: "
                f"{entry['race_string']!r} vs {row['Race']!r}"
            )
        response = row["Candidate"].strip()
        entry["votes"][response] = entry["votes"].get(response, 0) + int(row["Votes"])

    # Per-county sums for the same measures (local look-alikes excluded).
    county_sums: dict[tuple[str, str], dict] = {}
    for row in county_rows:
        if not looks_statewide_on_allcounties(row["Race"]):
            continue
        key = measure_key(row["Race"])
        if key is None:
            continue
        entry = county_sums.setdefault(
            key, {"race_string": row["Race"], "votes": {}, "counties": set()}
        )
        response = row["Candidate"].strip()
        entry["votes"][response] = entry["votes"].get(response, 0) + int(row["Votes"])
        entry["counties"].add(row["County"])

    unexpected = sorted(set(county_sums) - set(rollup))
    if unexpected:
        raise MeasureExtractError(
            f"{yyyymmdd}: statewide-looking county measures absent from the "
            f"state rollup: {unexpected}. Local-measure filter needs re-probing."
        )

    label = election_label(yyyymmdd)
    measures = []
    for key in sorted(rollup, key=lambda k: (k[0], int(k[1]))):
        measure_type, number = key
        state_entry = rollup[key]
        context = f"{yyyymmdd} {state_entry['race_string']!r}"

        county_entry = county_sums.get(key)
        if county_entry is None:
            raise MeasureExtractError(f"{context}: no per-county rows found")
        if len(county_entry["counties"]) != WA_COUNTY_COUNT:
            raise MeasureExtractError(
                f"{context}: {len(county_entry['counties'])} counties reporting, "
                f"expected {WA_COUNTY_COUNT}"
            )
        if county_entry["votes"] != state_entry["votes"]:
            raise MeasureExtractError(
                f"{context}: per-county sum {county_entry['votes']} != "
                f"state rollup {state_entry['votes']}"
            )

        yes_label, no_label = split_responses(state_entry["votes"], context)
        yes_votes = state_entry["votes"][yes_label]
        no_votes = state_entry["votes"][no_label]
        total = yes_votes + no_votes
        if yyyymmdd[4:6] == "11" and total <= 1_000_000:
            raise MeasureExtractError(
                f"{context}: total {total} <= 1,000,000 for a statewide "
                "November general measure - wrong file or truncated download"
            )
        if yes_votes == no_votes:
            raise MeasureExtractError(f"{context}: exact tie is not credible")

        if measure_type == "advisory_vote":
            # Nonbinding: "yes" side is Repealed by convention here.
            result = "repealed" if yes_votes > no_votes else "maintained"
        else:
            result = "approved" if yes_votes > no_votes else "rejected"

        measures.append(
            {
                "election": label,
                "election_date": f"{yyyymmdd[:4]}-{yyyymmdd[4:6]}-{yyyymmdd[6:]}",
                "race_string": state_entry["race_string"],
                "race_string_allcounties": county_entry["race_string"],
                "measure_type": measure_type,
                "measure_number": number,
                "yes_label": yes_label,
                "no_label": no_label,
                "yes_votes": yes_votes,
                "no_votes": no_votes,
                "total_votes": total,
                "yes_pct": round(100 * yes_votes / total, 2),
                "result": result,
                "counties_reporting": len(county_entry["counties"]),
                "county_sum_matches_state_rollup": True,
                "nonbinding": measure_type == "advisory_vote",
            }
        )

    provenance = {
        "election": label,
        "election_date": f"{yyyymmdd[:4]}-{yyyymmdd[4:6]}-{yyyymmdd[6:]}",
        "allstate_url": allstate_url,
        "allstate_sha256": hashlib.sha256(allstate_payload).hexdigest(),
        "allstate_bytes": len(allstate_payload),
        "allcounties_url": allcounties_url,
        "allcounties_sha256": hashlib.sha256(allcounties_payload).hexdigest(),
        "allcounties_bytes": len(allcounties_payload),
        "statewide_measures": len(measures),
    }
    if not measures:
        provenance["empty_result_note"] = (
            "No statewide measures on this ballot: both exports downloaded and "
            "parsed, zero races matched the statewide-measure patterns."
        )
    return measures, provenance


def check_anchors(measures_by_key: dict) -> dict:
    checks = {}
    for anchor in INDEPENDENT_ANCHORS:
        lookup = (anchor["election"], *anchor["key"])
        row = measures_by_key.get(lookup)
        if row is None:
            continue  # anchor's election not part of this run
        name = f"anchor_{anchor['key'][0]}_{anchor['key'][1]}"
        if row["result"] != anchor["expected_result"]:
            raise MeasureExtractError(
                f"{anchor['label']}: recomputed result {row['result']!r} "
                f"contradicts certified outcome {anchor['expected_result']!r}"
            )
        drift = abs(row["yes_pct"] - anchor["expected_yes_pct"])
        if drift > anchor["tolerance_pp"]:
            raise MeasureExtractError(
                f"{anchor['label']}: recomputed yes_pct {row['yes_pct']} is "
                f"{drift:.2f}pp from the independently known {anchor['expected_yes_pct']}"
            )
        checks[f"{name}_yes_pct"] = row["yes_pct"]
        checks[f"{name}_result"] = row["result"]
    return checks


def main(argv: list[str]) -> None:
    dates = [validate_election_date(d) for d in (argv or SEED_ELECTIONS)]
    if len(set(dates)) != len(dates):
        raise MeasureExtractError("duplicate election dates requested")

    all_measures: list[dict] = []
    election_provenance: list[dict] = []
    for yyyymmdd in sorted(dates):
        measures, provenance = extract_election(yyyymmdd)
        all_measures.extend(measures)
        election_provenance.append(provenance)

    measures_by_key = {
        (m["election_date"].replace("-", ""), m["measure_type"], m["measure_number"]): m
        for m in all_measures
    }
    checks = {
        "elections": len(election_provenance),
        "measures": len(all_measures),
        "all_county_sums_match_state_rollup": all(
            m["county_sum_matches_state_rollup"] for m in all_measures
        ),
        "min_total_votes": min((m["total_votes"] for m in all_measures), default=0),
    }
    for provenance in election_provenance:
        checks[f"measures_{provenance['election_date']}"] = provenance[
            "statewide_measures"
        ]
    checks.update(check_anchors(measures_by_key))

    DATA_ROOT.mkdir(parents=True, exist_ok=True)
    with (DATA_ROOT / "measures.jsonl").open("w", encoding="utf-8") as handle:
        for measure in all_measures:
            handle.write(json.dumps(measure, sort_keys=True) + "\n")

    row_counts = {"measures.jsonl": len(all_measures)}
    summary = {
        "source_id": "washington.statewide_ballot_measures",
        "grain": "one row per statewide measure per election; state-rollup numbers, validated against the 39-county sum",
        "elections": [p["election"] for p in election_provenance],
        "empty_elections": [
            p["election"] for p in election_provenance if p["statewide_measures"] == 0
        ],
        "measures": ["yes_votes", "no_votes", "yes_pct (ballot responses only)"],
        "response_semantics": {
            "initiative": "Yes/No",
            "referendum": "Approved/Rejected",
            "constitutional_amendment": "Approved/Rejected",
            "advisory_vote": "Repealed/Maintained (NONBINDING; 'yes' side = Repealed)",
        },
        "row_counts": row_counts,
        "validation_checks": checks,
        "source_fingerprint": {
            "public_inspection_urls": [HUMAN_INSPECTION_URL],
            "row_counts": row_counts,
            "checks": checks,
        },
    }
    write_json(DATA_ROOT / "summary.json", summary)

    provenance_doc = {
        "source_id": "washington.statewide_ballot_measures",
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "generator": "jurisdictions/washington/scripts/extract_statewide_measures.py",
        "archive": HUMAN_INSPECTION_URL,
        "archive_era": f"{ARCHIVE_ERA[0]}-{ARCHIVE_ERA[1]} (2026+ splits to results.votewa.gov)",
        "elections": election_provenance,
        "independent_anchors": [a["label"] for a in INDEPENDENT_ANCHORS],
    }
    write_json(DATA_ROOT / "provenance.json", provenance_doc)

    print(
        json.dumps(
            {
                "ok": True,
                "rows": len(all_measures),
                "checks": checks,
                "output_dir": str(DATA_ROOT.relative_to(ROOT)),
            },
            indent=2,
            sort_keys=True,
        )
    )


def write_json(path: Path, data: dict) -> None:
    with path.open("w", encoding="utf-8") as handle:
        json.dump(data, handle, indent=2, sort_keys=True)
        handle.write("\n")


if __name__ == "__main__":
    main(sys.argv[1:])
