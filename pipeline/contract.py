"""The one shape every public-money figure takes.

Each folder in pipeline/sources/<source_id>/ owns its files and nothing else:

    source.json       who published it, where, when we fetched it, what it leaves out
    measures.json     the measures this source reports
    governments.json  governments this source introduces (optional)
    figures.csv.gz    one row per figure
    notes.json        warnings about single figures or series (optional)
    extract.py        rebuilds the files above from the official source

pipeline/build.py loads every folder, rejects anything that breaks these rules,
and writes build/public-money.db for the website and the MCP server.
"""

from __future__ import annotations

import csv
import gzip
import io
import json
import re
import unicodedata
from pathlib import Path
from typing import Iterable

ROOT = Path(__file__).resolve().parents[1]
SOURCES = ROOT / "pipeline" / "sources"

GOVERNMENT_KINDS = {"state", "county", "city", "school", "special"}

# Two figures may be compared only when their basis matches.
BASES = {
    "enacted_budget": "What lawmakers approved to spend",
    "proposed_budget": "What was proposed, not yet approved",
    "filed_actual": "What the government reported it took in or spent",
    "payment": "What was paid out to a vendor",
    "levy": "Property tax billed for the year",
    "forecast": "An estimate of a future amount",
    "count": "A count of people, students or jobs",
    "context": "A fact about life in Washington that is not money, such as prices, crime or test scores",
}
UNITS = {
    "usd", "usd_per_1000_av", "people", "students", "fte", "percent",
    "index", "offenses", "claims", "households",
}
PERIOD_TYPES = {
    "calendar_year": r"\d{4}",
    "fiscal_year": r"FY\d{4}",
    "school_year": r"\d{4}-\d{2}",
    "biennium": r"\d{4}-\d{2}",
    "tax_year": r"\d{4}",
}
STATUSES = {"final", "partial", "provisional", "proposed"}

FIGURE_FIELDS = [
    "government_id",
    "measure_id",
    "category",      # "" is the total; otherwise a plain-English label
    "period_type",
    "period",
    "value",         # dollars, never thousands; "" is not allowed, drop the row
    "status",
    "data_through",  # YYYY-MM or YYYY-MM-DD for partial periods, else ""
]
SOURCE_FIELDS = {
    "id", "title", "publisher", "url", "retrieved_at", "data_through",
    "covers", "leaves_out", "update_cadence",
}
MEASURE_FIELDS = {"id", "label", "basis", "unit", "definition", "source_id"}
GOVERNMENT_FIELDS = {"id", "name", "kind", "county"}

# We publish official figures as filed, even when they look wrong. A note says so.
NOTE_KINDS = {
    "likely_error": "The filed figure looks wrong. Leave it out of rankings and trends.",
    "series_break": "The jump into this period comes from a change in reporting, or may do.",
    "context": "Something a reader needs to know to read this figure correctly.",
}
NOTE_FIELDS = {"government_id", "measure_id", "category", "period", "kind", "note"}


class ContractError(ValueError):
    pass


def slug(text: str) -> str:
    ascii_text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", ascii_text.lower().replace("'", "")).strip("-")


def government_id(kind: str, name_or_code: str) -> str:
    """state -> wa, county:king, city:walla-walla, school:17001 (OSPI code), special:0987 (MCAG)."""
    if kind == "state":
        return "wa"
    if kind in {"school", "special"}:
        return f"{kind}:{name_or_code}"
    name = re.sub(r"^(city|town|county) of ", "", name_or_code.strip(), flags=re.I)
    name = re.sub(r"( county)?(, washington)?$", "", name, flags=re.I) if kind == "county" else name
    return f"{kind}:{slug(name)}"


def check_figure(row: dict) -> None:
    if set(row) != set(FIGURE_FIELDS):
        raise ContractError(f"figure fields {sorted(row)} != {sorted(FIGURE_FIELDS)}")
    pattern = PERIOD_TYPES.get(row["period_type"])
    if pattern is None or not re.fullmatch(pattern, row["period"]):
        raise ContractError(f"bad period {row['period_type']} {row['period']!r}")
    if row["status"] not in STATUSES:
        raise ContractError(f"bad status {row['status']!r}")
    if row["status"] == "partial" and not row["data_through"]:
        raise ContractError(f"partial figure needs data_through: {row}")
    float(row["value"])


def write_source(
    source: dict,
    measures: list[dict],
    figures: Iterable[dict],
    governments: list[dict] | None = None,
    notes: list[dict] | None = None,
) -> Path:
    folder = SOURCES / source["id"]
    folder.mkdir(parents=True, exist_ok=True)
    _write_json(folder / "source.json", source)
    _write_json(folder / "measures.json", measures)
    if governments:
        _write_json(folder / "governments.json", sorted(governments, key=lambda g: g["id"]))
    if notes:
        _write_json(folder / "notes.json", notes)
    buffer = io.StringIO()
    writer = csv.DictWriter(buffer, FIGURE_FIELDS, lineterminator="\n")
    writer.writeheader()
    ordered = sorted(figures, key=lambda r: tuple(str(r[f]) for f in FIGURE_FIELDS[:5]))
    for row in ordered:
        check_figure(row)
        writer.writerow(row)
    with (folder / "figures.csv.gz").open("wb") as raw:
        with gzip.GzipFile(fileobj=raw, mode="wb", mtime=0, filename="") as gz:
            gz.write(buffer.getvalue().encode())
    return folder


def read_source(folder: Path) -> dict:
    def load(name: str, default=None):
        path = folder / name
        return json.loads(path.read_text()) if path.exists() else default

    with gzip.open(folder / "figures.csv.gz", "rt", newline="") as handle:
        figures = list(csv.DictReader(handle))
    return {
        "source": load("source.json"),
        "measures": load("measures.json"),
        "governments": load("governments.json", []),
        "notes": load("notes.json", []),
        "figures": figures,
    }


def problems(parsed: list[dict]) -> list[str]:
    """Every contract violation across all sources, as sentences."""
    found: list[str] = []
    governments: dict[str, dict] = {}
    measures: dict[str, dict] = {}
    for item in parsed:
        sid = (item["source"] or {}).get("id", "?")
        missing = SOURCE_FIELDS - set(item["source"] or {})
        if missing:
            found.append(f"{sid}: source.json lacks {sorted(missing)}")
        for gov in item["governments"]:
            if GOVERNMENT_FIELDS - set(gov) or gov["kind"] not in GOVERNMENT_KINDS:
                found.append(f"{sid}: bad government {gov}")
            elif gov["id"] in governments and governments[gov["id"]]["kind"] != gov["kind"]:
                found.append(f"{sid}: {gov['id']} already exists with another kind")
            governments.setdefault(gov.get("id", "?"), gov)
        for measure in item["measures"]:
            if MEASURE_FIELDS - set(measure):
                found.append(f"{sid}: measure lacks fields {measure}")
            elif measure["basis"] not in BASES or measure["unit"] not in UNITS:
                found.append(f"{sid}: bad basis or unit in {measure['id']}")
            if measure.get("id") in measures:
                found.append(f"{sid}: measure {measure['id']} defined twice")
            measures[measure.get("id", "?")] = measure
    for item in parsed:
        sid = item["source"]["id"]
        seen: set[tuple] = set()
        unknown_governments: set[str] = set()
        for row in item["figures"]:
            key = tuple(row[f] for f in FIGURE_FIELDS[:5])
            if key in seen:
                found.append(f"{sid}: duplicate figure {key}")
            seen.add(key)
            if row["measure_id"] not in measures:
                found.append(f"{sid}: unknown measure {row['measure_id']}")
            if row["government_id"] not in governments:
                unknown_governments.add(row["government_id"])
        keys = {(k[0], k[1], k[2], k[4]) for k in seen}
        for note in item["notes"]:
            if NOTE_FIELDS - set(note) or note["kind"] not in NOTE_KINDS:
                found.append(f"{sid}: bad note {note}")
            elif (note["government_id"], note["measure_id"], note["category"], note["period"]) not in keys:
                found.append(f"{sid}: note points at no figure {note}")
        if unknown_governments:
            sample = sorted(unknown_governments)[:8]
            found.append(f"{sid}: {len(unknown_governments)} unknown governments, e.g. {sample}")
    return found


def _write_json(path: Path, data) -> None:
    path.write_text(json.dumps(data, indent=2, ensure_ascii=False, sort_keys=True) + "\n")
