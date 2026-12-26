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


def _held(folder, state: str, meta: dict | None):
    """The files with this state's figures, unpacked. A large one that isn't on this computer is left out."""
    files = source.figure_files(folder)
    by_state = [f for f in files if f.parent.name == "figures"]
    held = []
    for path in [f for f in by_state if f.name.split(".")[0] == state] if by_state else files:
        held.append(gzip.decompress(path.read_bytes()) if path.suffix == ".gz" else path.read_bytes())
    if (meta or {}).get("files"):
        held.append(source.cached_state(folder, meta["files"], state) or b"")
    return held


def of_places(measure: str, places, fetch=False):
    """Every row of one national measure, such as us/elections-run/registered, for some places. A large file that isn't on this
    computer is fetched only when `fetch` says so, and otherwise there is nothing."""
    where, name = measure.rsplit("/", 1)
    folder = source.PLACES / where
    if not (folder / "source.json").is_file():
        return
    meta = source.read(folder, figures=False).meta
    # Pay comes with the count of who gets it, so that what one person earns can stay out.
    wanted = {(place.encode(), one.encode()) for place in places for one in (name, *source.counted(meta.get("measures") or {}).get(name, ()))}
    if fetch and meta.get("files"):
        source.keep_large(folder, meta["files"])
    for state in sorted({place.split("/")[0] for place in places}):
        for data in _held(folder, state, meta):
            head, *lines = data.split(b"\n")
            if head.lstrip(b"\xef\xbb\xbf").startswith(b"place,measure,"):
                found = source.parse(b"\n".join([head, *(line for line in lines if tuple(line.split(b",", 2)[:2]) in wanted)]), source.shown(folder))
                yield from (row for row in source.public(folder, found) if row["measure"] == name)


def rows_for(folder, place_id: str, meta: dict | None = None) -> list[dict]:
    """Only the lines about one place, without parsing the others. Quick even in a large file."""
    found = []
    for data in _held(folder, place_id.split("/")[0], meta):
        head = data.split(b"\n", 1)[0].lstrip(b"\xef\xbb\xbf")
        if head.startswith(b"place,"):
            lines = re.findall(rb"(?m)^" + re.escape(place_id.encode()) + rb",.*$", data)
            found += source.public(folder, source.parse(b"\n".join([head, *lines]), source.shown(folder))) if lines else []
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


def _counted():
    return _counts(source.PLACES)


@lru_cache(maxsize=2)
def _counts(places):
    """{place: {year: residents}} from the Census Bureau's July counts, and the (place, year) pairs it counted inside later borders."""
    folder = places / "us" / "about-population"
    held = {}
    if not (folder / "figures.csv.gz").is_file():       # A small copy of the folders. Then the count in registry/ is all there is.
        return held, set()
    for line in gzip.decompress((folder / "figures.csv.gz").read_bytes()).decode().splitlines()[1:]:
        place, measure, category, _, period, value = line.split(",")[:6]
        if measure == "population" and not category:
            held.setdefault(place, {})[int(period)] = int(value)
    return held, {(n["place"], int(n["period"])) for n in source.read(folder, figures=False).notes if n["kind"] == "restated"}


def middle_year(through: str) -> int:
    """The July nearest the middle of the year that ended then."""
    return int(through[:4]) - (int(through[5:7] or 12) < 6)


# March pay is for 31 days.
MARCHES_IN_A_YEAR = 365 / 31


def closest_march(year: str, months) -> str:
    """The March of the jobs count to hold a year of spending, such as FY2024, against: its own, or the closest within a year."""
    near = min(months, key=lambda m: (abs(int(m[:4]) - int(year[2:6])), m), default="")
    return near if near and abs(int(near[:4]) - int(year[2:6])) <= 1 else ""


def closest_count(years, through: str, redrawn=()):
    """The year whose count of residents goes with money of a year that ended then, or None when no count does. A count more than
    two years away is of other people, and one made inside later borders is of another town: Stacy, Minnesota had 1,700 people in 2023, and its borders of today had 4,348."""
    middle = middle_year(through)
    best = min(years, key=lambda y: abs(y - middle), default=None)
    return None if best is None or abs(best - middle) > 2 or best in redrawn else best


def residents(place, through: str) -> int | None:
    """Who lived there in the year that ended then. Nobody divides money by people without asking here."""
    held, redrawn = _counted()
    years = held.get(place.id)
    if not years:
        return place.population if str(place.population_year)[:4].isdigit() and abs(int(str(place.population_year)[:4]) - middle_year(through)) <= 2 else None
    best = closest_count(years, through, {y for p, y in redrawn if p == place.id})
    return best and years[best]


def spending(place) -> Fact | None:
    """What the Census Bureau says this government spent in total."""
    if place.kind == "school":
        return None
    return next((f for f in facts(place.id) if f.source == "us/spending-governments" and f.measure == "spending"), None)
