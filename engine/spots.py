"""One printed number speaks for one figure. Two figures that are proven by the same cell, or by the same number of the same line, can't both be read right:
one of them has the number of a neighbor, of another year or of another group, and its proof points there, too. So the number and the proof agree, and both are wrong.

Only a name can differ: a city's total that the document gives once, and the record under two measures. Then somebody is asked."""
from __future__ import annotations

import json
import re
from collections import defaultdict
from decimal import Decimal
from typing import NamedTuple


class Figure(NamedTuple):
    place: str
    measure: str
    category: str
    period: str


class Shared(NamedTuple):
    where: str                  # the spot, in words
    figures: tuple              # the different figures that it proves
    line: int | None            # of the last one, in proof.json
    points: tuple = ()          # what the proof says about each, as it is written there

    @property
    def differs(self) -> list[str]:
        return [said for said, part in (("place", 0), ("year", 3), ("group", 2)) if len({f[part] for f in self.figures}) > 1]


DO = "Open the document and read each one in its own line, with the name of the place in \"near\" or \"row\". If it gives one number for both, point only one of them at it, and say so in a note."


def standing(s: Shared, published: dict) -> bool:
    """Was every one of these in the proof before? A pair with one new point in it is new."""
    there = {_as_it_is(c) for name in ("checks", "replay") for c in (published.get(name) if isinstance(published.get(name), list) else [published.get(name)]) if isinstance(c, dict)}
    return bool(s.points) and there.issuperset(s.points)


def _as_it_is(point) -> str:
    return json.dumps(point, sort_keys=True, ensure_ascii=False)


def says(s: Shared, label=str) -> str:
    """"book, page 6, near "Total" stands behind the numbers of 2 places: Boise and Nampa." """
    from engine import registry
    called = lambda f: ", ".join(filter(None, (getattr(registry.place(f.place), "name", ""), f.category and label(f.category), f.period))) if s.differs else f.measure
    names = list(dict.fromkeys(map(called, s.figures)))
    return (f"{s.where} stands behind {len(s.figures)} different numbers, and one printed number speaks for one: {'; '.join(names[:4])}" + f" and {len(names) - 4} more" * (len(names) > 4)
            + f". They differ in the {' and the '.join(s.differs) or 'name of the measure'}.")


def _plain(text) -> str:
    return re.sub(r"[^\w%$]+", " ", str(text or "")).strip().lower()


def _spot(spot: dict, number) -> tuple | None:
    """The cell, or the line and the number in it. Two columns of one line that are both named are two spots."""
    at = str(spot.get("doc")), _plain(spot.get("file")), str(spot.get("page") or ""), _plain(spot.get("sheet"))
    cell = re.fullmatch(r"\$?([A-Z]{1,3})\$?(\d{1,7})", str(spot.get("cell") or "").strip().upper())          # As documents.cell reads it. A page beside it says nothing.
    if cell:
        return at[0], at[1], "", at[3], "cell", cell[1], int(cell[2])
    if spot.get("row") and spot.get("column"):
        return (*at, "row", _plain(spot["row"]), _plain(spot["column"]))
    if spot.get("near"):
        return (*at, "near", _plain(spot["near"]), number)
    return None


def _shared(held: dict) -> list[Shared]:
    """`held` is spot -> [(figure, line, where in words, what the proof says, the column if one is named)]."""
    found = []
    for some in held.values():
        named = {column for *_, column in some}
        for column in named if "" not in named else ("",):          # A line with a named column for each is one spot for each.
            mine = [s for s in some if not column or s[4] == column]
            figures = tuple(dict.fromkeys(f for f, *_ in mine))
            if len(figures) > 1:
                found.append(Shared(mine[-1][2], figures, mine[-1][1], tuple(s[3] for s in mine)))
    return found


def checks(wants) -> list[Shared]:
    """Among the numbers that a proof points to one by one. A total that several figures add up to isn't one of them."""
    from engine import proof
    held = defaultdict(list)
    for w in wants:
        if w.kind != "check" or w.place == "*" or w.category == "*":
            continue
        spot = _spot(w.spot, w.number)
        if spot and not (spot[4] == "near" and not w.number):          # Zeros stand side by side in one line.
            held[spot].append((Figure(w.place, w.measure, w.category, w.period), w.line, f"{w.doc}, {proof.spot(w.spot)}", _as_it_is(w.spot), _plain(w.spot.get("column"))))
    return _shared(held)


def lines(wants, printed: dict) -> list[Shared]:
    """The same with the document open. `printed` gives the line of each want, by its number. A number that stands in its line twice can be two figures."""
    from engine import proof
    held, times = defaultdict(list), {}
    for n, w in enumerate(wants):
        line = " ".join(str(printed.get(n) or "").split())
        if w.kind != "check" or w.place == "*" or w.category == "*" or not line or not w.number or w.spot.get("cell") or not re.search("[A-Za-z]", line):
            continue
        spot = w.doc, str(w.spot.get("page") or ""), _plain(w.spot.get("sheet")), line, w.number
        times[spot] = len(re.findall(rf"(?<![\d.,]){re.escape(w.printed.strip())}(?!\d|[.,]\d)", line))
        held[spot].append((Figure(w.place, w.measure, w.category, w.period), w.line, f"{w.doc}, {proof.spot(w.spot)}", _as_it_is(w.spot), _plain(w.spot.get("column"))))
    return _shared({spot: some for spot, some in held.items() if len({f for f, *_ in some}) > max(1, times[spot])})


LONG = 5          # Digits, without the zeros at both ends.


def echoes(s, wants, printed: dict) -> list[Shared]:
    """A number that its line prints once, and that the record gives to a second figure of the same place that nobody points to: the amount of the next column, copied into this one.
    Two measures can be equal, so somebody is asked. A short number is equal by chance: a town had 187 crimes in 2020 and in 2023, and a table of 19,000 numbers is full of such pairs."""
    from engine import proof
    held, pointed = defaultdict(list), {(w.place, w.measure, w.category, w.period) for w in wants if w.kind == "check"}
    for r in s.figures:
        held[r["place"], abs(Decimal(r["value"] or 0))].append(Figure(r["place"], r["measure"], r["category"], r["period"]))
    found = []
    for n, w in enumerate(wants):
        line, me = " ".join(str(printed.get(n) or "").split()), Figure(w.place, w.measure, w.category, w.period)
        if w.kind != "check" or not line or len(re.sub(r"\D", "", w.printed).strip("0")) < LONG or len(re.findall(rf"(?<![\d.,]){re.escape(w.printed.strip().strip('()-$'))}(?!\d|[.,]\d)", line)) != 1:
            continue
        other = [f for f in held[w.place, abs(w.number)] if f != me and f not in pointed and (f.period == me.period and f.measure != me.measure or f.period != me.period and (f.measure, f.category) == (me.measure, me.category))]
        if other:
            found.append(Shared(f"{w.doc}, {proof.spot(w.spot)}", (me, other[0]), w.line))
    return found


def tables(replays) -> list[Shared]:
    """Among the columns that "replay" reads: one column of the same rows that is given out twice."""
    held = defaultdict(list)
    for n, b in enumerate(replays):
        columns = b.get("columns")
        if not isinstance(columns, dict):
            continue
        rows = str(b.get("doc")), _plain(b.get("file")), _plain(b.get("sheet")), str(b.get("header_row") or 1), json.dumps(b.get("where") or {}, sort_keys=True), json.dumps(b.get("fixed"), sort_keys=True), str(b.get("id_column"))
        period = str(b.get("period") or f"{b.get('period_as', '{}')} {b.get('period_column')}")
        for target, column in columns.items():
            measure, _, category = str(target).partition("/")
            held[(*rows, _plain(column))].append((b, Figure("", measure, category, period), str(column)))
    found = []
    for some in held.values():
        for n, (block, figure, column) in enumerate(some):
            for earlier, other, _ in some[:n]:
                if figure == other and block is not earlier:
                    a, b = (x.get("places") if isinstance(x.get("places"), dict) else None for x in (earlier, block))
                    moved = next((k for k in b if k in a and a[k] != b[k]), None) if a and b else None
                    if moved is None:
                        continue
                    figure, other = figure._replace(place=str(b[moved])), other._replace(place=str(a[moved]))
                elif figure == other or block.get("category_column") and not _together(block, earlier):
                    continue
                elif isinstance(block.get("places"), dict) and isinstance(earlier.get("places"), dict) and not block["places"].keys() & earlier["places"].keys():
                    continue          # Two states' cities, each with its own rows.
                found.append(Shared(f"{block.get('doc')}, column \"{column}\"", (other, figure), None, (_as_it_is(earlier), _as_it_is(block))))
                break
    return found


def _together(a, b) -> bool:
    """Do two blocks take a row of the same group?"""
    one, two = a.get("categories"), b.get("categories")
    return a.get("category_column") == b.get("category_column") and (not isinstance(one, dict) or not isinstance(two, dict) or bool(one.keys() & two.keys()))
