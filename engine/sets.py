"""Questions that need many records to answer. Each is a file in registry/sets, and a piece is one record, such as one state's tax rates.

A piece counts once its record is in and a second agent has read it. Some questions need more than one year: "periods" in the set's file says how many in a row.
registry/order.json names the one question that comes before all others."""
from __future__ import annotations

import csv
import json
import re
from collections import defaultdict
from dataclasses import dataclass
from functools import lru_cache

from engine import records, registry, source

FOLDER = registry.FOLDER / "sets"
SYSTEMS = registry.FOLDER / "systems.tsv"          # Which website keeps each council's papers, and whether a program may read it.

# What one costs an agent. A file, a read and a file's minutes are from our own test agents in December 2026. The others are guesses.
TOKENS = {"file": 151_000, "read": 77_000, "confirm": 25_000, "document": 200_000}
# As new agents took them on December 26, 2026: 7 and 16 minutes for a state's file, and 8 and 9 to add a year to one.
MINUTES = {"load": 12, "years": 15, "update": 9, "check": 5, "link": 5, "document": 10, "confirm": 10}


@dataclass(frozen=True)
class Set:
    id: str
    title: str
    asks: str
    opens: str
    each: str
    pieces: tuple
    measure: str = ""
    periods: int = 1            # Years in a row that one record has to hold, from the same files.
    settled: tuple = ()         # Pieces that need no years, because something else answers the question there. The set's file says what.


def first() -> str:
    """The question that the owner put before all others."""
    order = json.loads((registry.FOLDER / "order.json").read_text(encoding="utf-8"))
    return next((line.get("question", "") for line in order if line["take"] == "first"), "")


def in_a_row(years, many: int) -> bool:
    return any(all(y - n in years for n in range(many)) for y in years)


@lru_cache(maxsize=None)
def years(folder: str) -> frozenset[int]:
    """The years a record holds of one and the same number, the number that has the most of them in a row. A year counts when at least half of the places are
    in it, or a late list with ten towns would look like a year."""
    found = defaultdict(lambda: defaultdict(set))
    for r in source.rows(source.PLACES / folder):
        year = records.period_year(r["period_type"], r["period"])
        if year:
            found[r["measure"]][year].add(r["place"])
    full = [frozenset(y for y, places in held.items() if len(places) * 2 >= max(map(len, held.values()))) for held in found.values()]
    return max(full, key=lambda held: (sum(y - 1 in held for y in held), max(held)), default=frozenset())


def published(line: dict, many: int) -> list[int]:
    """The newest years that the state has files for, as the line in registry/wanted says: [2024, 2025] from 2021-2025."""
    said = [int(y) for y in re.findall(r"\b(?:19|20)\d{2}\b", line.get("years", ""))]
    return list(range(max(said) - many + 1, max(said) + 1)) if said else []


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


def waiting_for(id: str) -> list[Set]:
    """The questions that take several years of this record. It looks at nothing else, so it is quick enough for ./civic new and the check."""
    said = [json.loads(path.read_text(encoding="utf-8")) for path in sorted(FOLDER.glob("*.json"))]
    return [Set(**{**s, "pieces": (id,), "settled": ()}) for s in said if s.get("periods", 1) > 1 and id in s["pieces"]]


def load(rows) -> list[Set]:
    """Every set, with the pieces its file names and those that a line of registry/wanted adds by naming the set."""
    found = []
    for path in sorted(FOLDER.glob("*.json")):
        said = json.loads(path.read_text(encoding="utf-8"))
        pieces = said["pieces"] if isinstance(said["pieces"], list) else _cities(said["pieces"])
        said["settled"] = tuple(said.get("settled", ()))
        pieces = [*said["settled"], *pieces]
        pieces += [r["source"] for r in rows if said["id"] in r["sets"].split("|") and r["source"] not in pieces]
        found.append(Set(**{**said, "pieces": tuple(pieces)}))
    return found


def advice(id: str) -> str:
    """For whoever starts on a line of registry/wanted: how many years it takes, and for which question."""
    from engine import wanted
    line = wanted.named(id) if id else None
    return next((f"{Progress(one, {}, lines={id: line}).needs(id)} The question that waits for it: {one.title}" for one in waiting_for(id)), "") if line else ""


class Progress:
    """How far one set is. `made` says which folder holds each finished row, because a record can have another name than its row."""

    def __init__(self, set: Set, made: dict[str, str], ledger=None, lines=None):
        """`lines` are those of registry/wanted by their id."""
        self.set, self.inside, self.lines = set, {}, lines or {}
        for piece in set.pieces:
            folder = made.get(piece) or (piece if (source.PLACES / piece / "source.json").is_file() else "")
            if folder:
                self.inside[piece] = folder
        # In, and with too few years for this question: the ones to add.
        self.short = {p: self._add(p, years(folder)) for p, folder in self.inside.items() if set.periods > 1 and p not in set.settled and not in_a_row(years(folder), set.periods)}
        was_read = lambda folder: ledger is None or (ledger / "reads" / f"{folder.replace('/', '__')}.jsonl").is_file()
        self.done = [p for p, folder in self.inside.items() if p not in self.short and was_read(folder)]
        self.unread = [folder for p, folder in self.inside.items() if p not in self.short and p not in self.done]
        self.left = [p for p in set.pieces if p not in self.inside or p in self.short]

    def _add(self, piece, held) -> list[int]:
        out = published(self.lines.get(piece, {}), self.set.periods)
        return [y for y in out if y not in held] or [max(held) - 1] if held else out

    def says(self) -> dict:
        """What an item says about the set it belongs to. `unread` are in, and wait for a second agent."""
        return {"id": self.set.id, "title": self.set.title, "have": len(self.done), "unread": len(self.unread), "of": len(self.set.pieces), "each": self.set.each}

    def needs(self, piece: str) -> str:
        """What an agent has to know before it opens the first file."""
        if self.set.periods < 2:
            return ""
        add = " and ".join(map(str, self.short.get(piece) or published(self.lines.get(piece, {}), self.set.periods)))
        why = "One year alone can’t show what changed."
        if piece in self.short and years(self.inside[piece]):
            return f"Add {add} to the record that is there, and keep its other numbers as they are. {why}"
        return f"Bring {add or f'{self.set.periods} years in a row'} in one go. {why}"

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
                "tokens_left": self.tokens_left(), "next": [p for p in self.left if p in offered][:3], "periods": self.set.periods, "first": self.set.id == first(),
                # What is missing, by the place it is about, so that the page of a town can say it. `short` are the years to add to what is there.
                "missing": {p.rpartition("/")[0]: {"id": p, "publisher": self.lines.get(p, {}).get("publisher", ""), "years": self.short.get(p) or published(self.lines.get(p, {}), self.set.periods), "add": p in self.short}
                            for p in self.left if p in offered}}
