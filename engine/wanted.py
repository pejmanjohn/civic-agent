"""The best statewide files nobody has added yet. A person opened each one and wrote down what it covers."""
from __future__ import annotations

import csv
from functools import lru_cache

from engine import registry, source

FOLDER = registry.FOLDER / "wanted"
FIELDS = ("source", "record", "topic", "title", "publisher", "url", "file", "covers", "places", "years", "format", "access", "notes")
EASY = {"csv": 0, "xlsx": 0, "xls": 0, "api": 1, "html": 2, "portal": 3, "pdf": 3}


@lru_cache(maxsize=None)
def rows(state: str) -> tuple[dict, ...]:
    path = FOLDER / f"{state}.csv"
    if not path.is_file():
        return ()
    with path.open(encoding="utf-8", newline="") as stream:
        return tuple(csv.DictReader(stream))


def left(state: str) -> list[dict]:
    """The files of one state that nobody has added, the ones that light the most places first."""
    there = [f for f in source.folders(state) if f.parent == source.PLACES / state]
    used = {source.read(f, figures=False).meta.get("url") for f in there} if there else set()
    found = [r for r in rows(state) if not (source.PLACES / r["source"] / "source.json").is_file() and r["url"] not in used and r["record"] != "payments"]
    return sorted(found, key=lambda r: (r["access"] != "open", EASY.get(r["format"], 3) > 1, -int(r["places"] or 0), r["source"]))


def covering(place, missing) -> list[dict]:
    """Tables that fill a square this place is missing. One that has to be clicked through takes longer than the town's own budget."""
    found = [r for r in left(place.state) if place.kind in r["covers"].split("|") and r["record"] in missing and EASY.get(r["format"], 3) < 2]
    return sorted(found, key=lambda r: (r["topic"] == "schools") != (place.kind == "school"))


def says(row: dict, place=None) -> str:
    many = f"One file, {int(row['places']):,} places" if int(row["places"] or 0) > 1 else "One file"
    many += f". Check that {place.name} is in it" if place and place.id != place.state else ""
    how = {"asks not to": " Its site asks programs to stay out, so a person has to download it.", "refused": " Its site refused a program, so a person has to download it.",
           "sign-in": " It needs a free sign-up."}.get(row["access"], "")
    return f"{row['title']}. {many}. {row['publisher']}, {row['years'] or 'years not checked'}, {row['format']}.{how}"
