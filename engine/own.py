"""Money that a state's own office counts for the places in it, from registry/rulers.json.

engine/ruler.py holds the Census Bureau's file against these numbers. Where that file is wrong too often, a place's page says the
state's number and not the Bureau's: the rows with "says" are for the page, and have its sentence.
"""
from __future__ import annotations

import json
import re
from collections import defaultdict
from datetime import date
from functools import lru_cache
from pathlib import Path

from engine import registry, source

TABLE = Path(__file__).resolve().parents[1] / "registry" / "rulers.json"


def day(text):
    return date.fromisoformat(text)


@lru_cache(maxsize=None)
def table():
    return json.loads(TABLE.read_text(encoding="utf-8"))


def of_states():
    """The states' own records that a page's sentences are made from. A build that keeps those sentences makes them again when one of these changes."""
    return sorted({r["source"] for r in table() if "says" in r and not r["source"].startswith("us/")})


@lru_cache(maxsize=None)
def filed(name):
    """{place: {(measure, category): {day: value}}} of one state's table."""
    held, folder = defaultdict(lambda: defaultdict(dict)), source.PLACES / name
    ends = json.loads((folder / "source.json").read_text(encoding="utf-8")).get("year_ends") or "12-31"
    for r in source.rows(folder):
        if r["period_type"].endswith("_year"):
            held[r["place"]][r["measure"], r["category"]][r["through"] or f"20{r['period'][-2:]}-{ends}"] = float(r["value"])
    return held


def counted(rules):
    """(place, rule, {day: value}) for each place that one of these rows has a number for."""
    for rule in rules:
        optional = set(rule.get("optional", ()))
        for place, held in filed(rule["source"]).items():
            p = registry.place(place)
            if not p or p.kind not in rule["kinds"] or p.state not in rule.get("states", (p.state,)) or "not_named" in rule and re.search(rule["not_named"], p.name, re.I):
                continue
            parts = [held.get(tuple(key), {}) for key in rule["add"]]
            less = [held.get(tuple(key), {}) for key in rule.get("less", ())]
            unless = held.get(tuple(rule["unless"]), {}) if "unless" in rule else {}
            days = {when: sum(part.get(when, 0) for part in parts) - sum(part.get(when, 0) for part in less)
                    for when in set().union(*parts) if when not in unless and all(when in part for i, part in enumerate(parts) if i not in optional)}
            if days:
                yield place, rule, days


@lru_cache(maxsize=None)
def newest(number):
    """{place: (rule, day, value)}, the newest number of a state's own office that a page can say. A place that the newest table doesn't
    have, or the one before it, may owe nothing any more, and nothing is said."""
    found = {place: (rule, max(days), days[max(days)]) for place, rule, days in counted([r for r in table() if r["number"] == number and "says" in r])}
    last = {}
    for rule, when, _ in found.values():
        last[rule["source"]] = max(when, last.get(rule["source"], ""))
    # One table of 20 states has each state's own newest year.
    return {place: held for place, held in found.items() if held[0]["source"].startswith("us/") or (day(last[held[0]["source"]]) - day(held[1])).days <= 400}
