"""What national records say about one place, read straight from places/us/."""
from __future__ import annotations

import gzip
import re
from dataclasses import dataclass
from functools import lru_cache

from engine import records, source


@dataclass(frozen=True)
class Fact:
    source: str
    publisher: str
    measure: str
    label: str
    unit: str
    basis: str
    same_as: str
    category: str
    period_type: str
    period: str
    value: float
    status: str
    through: str = ""


def rows_for(folder, place_id: str, meta: dict | None = None) -> list[dict]:
    """Only the lines about one place, without parsing the others. Quick even in a large file."""
    state = place_id.split("/")[0]
    files = source.figure_files(folder)
    by_state = [f for f in files if f.parent.name == "figures"]
    found = []
    held = []
    for path in [f for f in by_state if f.name.split(".")[0] == state] if by_state else files:
        held.append(gzip.decompress(path.read_bytes()) if path.suffix == ".gz" else path.read_bytes())
    if (meta or {}).get("files"):
        held.append(source.cached_state(folder, meta["files"], state) or b"")
    for data in held:
        head = data.split(b"\n", 1)[0].lstrip(b"\xef\xbb\xbf")
        if head.startswith(b"place,"):
            lines = re.findall(rb"(?m)^" + re.escape(place_id.encode()) + rb",.*$", data)
            found += source.parse(b"\n".join([head, *lines]), source.shown(folder)) if lines else []
    return found


@lru_cache(maxsize=None)
def _sources():
    found = []
    for folder in source.folders("us"):
        try:
            found.append(source.read(folder, figures=False))
        except source.SourceError:
            continue
    return tuple(found)


@lru_cache(maxsize=64)
def facts(place_id: str) -> tuple[Fact, ...]:
    """The newest total for each national measure."""
    newest = {}
    for s in _sources():
        try:
            rows = rows_for(s.folder, place_id, s.meta)
        except source.SourceError:
            continue
        for row in rows:
            m = s.measures.get(row["measure"])
            year = records.period_year(row["period_type"], row["period"])
            if m is None or year is None or row["category"]:
                continue
            old = newest.get((s.id, row["measure"]))
            if old is None or year > old[0]:
                newest[(s.id, row["measure"])] = (year, Fact(
                    s.id, s.meta.get("publisher", ""), row["measure"], m.get("label", row["measure"]), m.get("unit", ""),
                    m.get("basis", ""), m.get("same_as", ""), row["category"], row["period_type"], row["period"],
                    float(row["value"]), row["status"], row.get("through", "")))
    return tuple(fact for _, fact in newest.values())


def spending(place) -> Fact | None:
    """What the Census Bureau says this government spent in total."""
    if place.kind == "school":
        return None
    return next((f for f in facts(place.id) if f.source == "us/spending-governments" and f.measure == "spending"), None)
