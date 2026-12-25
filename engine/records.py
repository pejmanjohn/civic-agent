"""The twelve records, and the words the format allows. Details for each record are in records/<id>.json."""
from __future__ import annotations

import json
import re
from functools import lru_cache
from pathlib import Path

from engine.source import RECORDS

FOLDER = Path(__file__).resolve().parent.parent / "records"

QUESTIONS = (
    ("Who decided?", RECORDS[0:4]),
    ("What did it cost?", RECORDS[4:8]),
    ("What came of it?", RECORDS[8:12]),
)
NAMES = {
    "officials": "People in office", "meetings": "Meetings", "laws": "Votes, laws and rules", "elections": "Elections",
    "budget": "Budget", "spending": "Spending and pay", "taxes": "Taxes, fees and debt", "payments": "Who gets paid",
    "services": "Services", "results": "Results", "audits": "Audits", "lawsuits": "Courts and claims",
    "about": "About the place",
}
SMALL_DISTRICT = ("officials", "meetings", "spending", "taxes", "services", "audits")

UNITS = {"usd", "usd_per_1000_av", "people", "students", "fte", "households", "offenses", "claims", "percent",
         "index", "count", "minutes"}
CANNOT_ADD = {"usd_per_1000_av", "percent", "index"}
BASES = {
    "enacted_budget": "what was approved, by a council, a school board or lawmakers",
    "proposed_budget": "what somebody proposed",
    "filed_actual": "what the government reported it took in or spent",
    "payment": "what was paid out",
    "contract": "what was agreed, which can differ from what is paid",
    "levy": "property tax billed",
    "forecast": "an estimate of the future",
    "count": "a count of people, students, jobs or things",
    "context": "a fact about life there",
}
HAPPENED = {"filed_actual", "payment", "count"}
PERIODS = {
    "calendar_year": (r"(\d{4})", "2025"),
    "fiscal_year": (r"FY(\d{4})", "FY2025"),
    "school_year": (r"(\d{4})-(\d{2})", "2024-25"),
    "biennium": (r"(\d{4})-(\d{2})", "2025-27"),
    "tax_year": (r"(\d{4})", "2025"),
    "quarter": (r"(\d{4})-Q([1-4])", "2026-Q2"),
    "month": (r"(\d{4})-(0[1-9]|1[0-2])", "2026-11"),
}
STATUSES = {"final", "partial", "provisional", "proposed", "estimated"}
ENTRY_STATUSES = {"planned", "done", "cancelled"}
NOTE_KINDS = {"moved", "partial", "restated", "as_filed", "other"}


def period_year(kind: str, period: str) -> int | None:
    """The year a period starts in, or None when it isn't written the way the format asks."""
    match = re.fullmatch(PERIODS[kind][0], period) if kind in PERIODS else None
    if not match:
        return None
    year = int(match[1])
    # Seattle's two-year budget is 2025-26 and Washington's is 2025-27. Both are bienniums.
    steps = {"school_year": (1,), "biennium": (1, 2)}.get(kind)
    if steps and all((year + step) % 100 != int(match[2]) for step in steps):
        return None
    return year if 1700 <= year <= 2150 else None


@lru_cache(maxsize=None)
def load(record: str) -> dict:
    """Everything records/<record>.json says, or {} while that file doesn't exist."""
    path = FOLDER / f"{record}.json"
    return json.loads(path.read_text(encoding="utf-8")) if record in NAMES and path.is_file() else {}


@lru_cache(maxsize=None)
def _first() -> dict:
    return json.loads((FOLDER / "first.json").read_text(encoding="utf-8"))


def first(kind: str, does: str = "") -> list[dict]:
    """What to look for first in a government like this one, in order. What it does comes before what it is."""
    said = _first()
    return said["does"].get(does, []) + said["kinds"].get(kind, [])


@lru_cache(maxsize=None)
def shared() -> dict[str, dict]:
    """The measures any source may point to with same_as, such as budget/total."""
    found = {}
    for record in NAMES:
        measures = load(record).get("measures") or []
        items = measures.items() if isinstance(measures, dict) else ((m["id"], m) for m in measures)
        for name, measure in items:
            found[name if "/" in name else f"{record}/{name}"] = measure
    return found


@lru_cache(maxsize=None)
def topics() -> set[str]:
    path = FOLDER / "topics.json"
    if not path.is_file():
        return set()
    data = json.loads(path.read_text(encoding="utf-8"))
    data = data.get("topics", data) if isinstance(data, dict) else data
    return {t if isinstance(t, str) else t["id"] for t in data}


def applies(place) -> tuple[str, ...]:
    """The squares a kind of government can have. A small district shows only the ones that fit."""
    return SMALL_DISTRICT if place.kind == "district" else RECORDS


def questions(record: str, place_name: str) -> list[str]:
    return [q.replace("{place}", place_name) for q in load(record).get("opens", [])]
