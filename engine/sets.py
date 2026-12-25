"""Questions that need many records to answer. Each is a file in registry/sets, and a piece is one record, such as one state's tax rates.

A piece counts once its record is in and a second agent has read it."""
from __future__ import annotations

import csv
import json
from dataclasses import dataclass
from functools import lru_cache

from engine import registry, source

FOLDER = registry.FOLDER / "sets"
SYSTEMS = registry.FOLDER / "systems.tsv"          # Which website keeps each council's papers, and whether a program may read it.

# What one costs an agent. A file, a read and a file's minutes are from our own test agents in December 2026. The others are guesses.
TOKENS = {"file": 151_000, "read": 77_000, "confirm": 25_000, "document": 200_000}
MINUTES = {"load": 6, "update": 6, "check": 5, "link": 5, "document": 10, "confirm": 3}


@dataclass(frozen=True)
class Set:
    id: str
    title: str
    asks: str
    opens: str
    each: str
    pieces: tuple
    measure: str = ""


@lru_cache(maxsize=1)
def confirmable() -> dict[str, str]:
    """The places whose council keeps its papers where a program may read them, and the page."""
    if not SYSTEMS.is_file():
        return {}
    with SYSTEMS.open(encoding="utf-8", newline="") as stream:
        # A place can have two systems. The first one is said.
        return {r["place"]: r["page"] for r in reversed(list(csv.DictReader(stream, delimiter="\t"))) if r["may_read"] == "yes"}


def _cities(rule: dict) -> list[str]:
    """{"cities_over": 500000, "record": "budget"}, or {"largest_cities": 100, "record": "laws", "system": true} for those whose council a program can read."""
    cities = sorted((p for state in registry.states() if state not in ("us", "tribes") for p in registry.places(state).values() if p.kind == "city" and p.active and p.population),
                    key=lambda p: (-p.population, p.id))
    chosen = cities[:rule["largest_cities"]] if "largest_cities" in rule else [p for p in cities if p.population > rule["cities_over"]]
    return [f"{p.id}/{rule['record']}" for p in chosen if not rule.get("system") or p.id in confirmable()]


def load(rows) -> list[Set]:
    """Every set, with the pieces its file names and those that a line of registry/wanted adds by naming the set."""
    found = []
    for path in sorted(FOLDER.glob("*.json")):
        said = json.loads(path.read_text(encoding="utf-8"))
        pieces = said["pieces"] if isinstance(said["pieces"], list) else _cities(said["pieces"])
        pieces += [r["source"] for r in rows if said["id"] in r["sets"].split("|") and r["source"] not in pieces]
        found.append(Set(**{**said, "pieces": tuple(pieces)}))
    return found


class Progress:
    """How far one set is. `made` says which folder holds each finished row, because a record can have another name than its row."""

    def __init__(self, set: Set, made: dict[str, str], ledger=None):
        self.set, self.inside = set, {}
        for piece in set.pieces:
            folder = made.get(piece) or (piece if (source.PLACES / piece / "source.json").is_file() else "")
            if folder:
                self.inside[piece] = folder
        was_read = lambda folder: ledger is None or (ledger / "reads" / f"{folder.replace('/', '__')}.jsonl").is_file()
        self.done = [p for p, folder in self.inside.items() if was_read(folder)]
        self.unread = [folder for p, folder in self.inside.items() if p not in self.done]
        self.left = [p for p in set.pieces if p not in self.inside]

    def short(self) -> dict:
        """What an item says about the set it belongs to. `unread` are in, and wait for a second agent."""
        return {"id": self.set.id, "title": self.set.title, "have": len(self.done), "unread": len(self.unread), "of": len(self.set.pieces), "each": self.set.each}

    def tokens_left(self) -> int:
        each = lambda piece: TOKENS["file" if piece.count("/") == 1 else "confirm" if piece.rpartition("/")[0] in confirmable() and piece.endswith("/laws") else "document"]
        return sum(each(p) + TOKENS["read"] for p in self.left) + TOKENS["read"] * len(self.unread)

    def comparable(self) -> int:
        """How many of its pieces can stand side by side, because they count the same thing. Without a shared measure nobody can say."""
        measures = (source.read(source.PLACES / self.inside[p], figures=False).measures for p in self.done)
        return sum(any(m.get("same_as") == self.set.measure for m in found.values()) for found in measures) if self.set.measure else 0

    def site(self, offered) -> dict:
        """What the website shows. `offered` are the pieces an agent can take."""
        return {"id": self.set.id, "title": self.set.title, "asks": self.set.asks.replace("{place}", f"each {self.set.each}"), "opens": self.set.opens, "each": self.set.each,
                "have": len(self.done), "of": len(self.set.pieces), "unread": len(self.unread), "comparable": self.comparable(),
                "tokens_left": self.tokens_left(), "next": [p for p in self.left if p in offered][:3]}
