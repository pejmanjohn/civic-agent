"""How often is a number from the Census Bureau's file of local money right? In some states another office counts the same money, and
registry/rulers.json says which. This holds the two together, for each sentence that a place's page says.

    python3 -m engine.ruler                   the table: sentence, kind of place, state, how many are within a tenth, how many are off by two times or more
    python3 -m engine.ruler --list debt       every place that is off by two times or more, the furthest first
    python3 -m engine.ruler --wanted          writes registry/rulers-wanted.json: the states whose own offices nobody has asked yet

Two years that end far apart aren't held together. Run it again after each new file of the Bureau.
"""
from __future__ import annotations

import argparse
import json
import sqlite3
from collections import Counter, defaultdict, namedtuple
from pathlib import Path

from engine import facts, own, registry

MONEY = facts.MONEY
# What each number is in the Bureau's file, and the total whose share it filled in.
NUMBERS = {"spending": ("spending", "", "Spending"), "police": ("spending", "Police", "Spending"), "fire": ("spending", "Fire", "Spending"),
           "roads": ("spending", "Roads", "Spending"), "property-tax": ("revenue", "Property tax", "Money in"), "revenue": ("revenue", "", "Money in"), "debt": ("debt", "", "Debt")}
# Days. A tax grows slowly, and a bill for one year is collected in the next. What a place spends can double from one year to the next.
APART, FOR_TAXES = 200, 1100
CLOSE, QUARTER, OFF = 1.1, 1.25, 2
KINDS = ("city", "county", "town", "school", "district")
ASKED = ("spending", "police", "revenue", "property-tax", "debt")
Pair = namedtuple("Pair", "place number kind state said said_on other other_on counts")


def states(number):
    """{place: (rule, {day: value})} for one number, from every state whose own office counts it."""
    found = {}
    for place, rule, days in own.counted([r for r in own.table() if r["number"] == number and "because" in r]):
        found.setdefault(place, (rule, {}))[1].update(days)
    return found


def beside(when, days, most):
    """The day of the other count that is closest, if it is close enough."""
    near = min(days, key=lambda d: (abs((own.day(d) - own.day(when)).days), d))
    return near if abs((own.day(near) - own.day(when)).days) <= most else None


def pages(maker, number):
    """The Bureau's number that a page says, or would say: {place: (value, day, period)}. None as the value where the page itself says that two counts don't fit."""
    measure, category, what = NUMBERS[number]
    told = {"spending": maker.spent, "police": maker.policed}.get(number)
    for p in maker.places.values():
        if not p["active"] or p["kind"] not in KINDS:
            continue
        found = maker._money(p, MONEY + measure, category, what)
        fact = told and found and told(p)
        if found and (fact or not told):
            row = found[0]
            yield p["id"], (None if fact and fact.get("apart") else row[2], row[0], row[1])


def pairs(number, said, without=None):
    """`said` is {place: (value, day, period)}. `without(place, period, categories)` is what a state leaves out of the same number."""
    for place, (rule, days) in states(number).items():
        if place not in said or said[place][0] is None:
            continue
        value, when, period = said[place]
        near = beside(when, days, FOR_TAXES if number == "property-tax" else APART)
        if near is None:
            continue
        if rule.get("without") and without:
            value -= without(place, period, rule["without"])
        if rule.get("between") and without:
            value = min(max(days[near], value - without(place, period, rule["between"])), value)
        if rule.get("up_to") and without:
            value = max(min(days[near], value + without(place, period, rule["up_to"])), value)
        p = registry.place(place)
        yield Pair(place, number, p.kind, p.state, value, when, days[near], near, rule["counts"])


def times(pair):
    """How many times one is the other, 1 for the same. A number beside a zero is off without end."""
    low, high = sorted((max(pair.said, 0), max(pair.other, 0)))
    return 1.0 if high == low else high / low if low else float("inf")


def summed(found):
    """places, within a tenth, off by a quarter or more, by two times or more, and of those how many the page has too low."""
    rows = list(found)
    off = [p for p in rows if times(p) >= OFF]
    return len(rows), sum(times(p) <= CLOSE for p in rows), sum(times(p) >= QUARTER for p in rows), len(off), sum(p.said < p.other for p in off)


def without_of(maker):
    def off(place, period, categories):
        p = maker.by_id[place]
        rows = [maker.at(p, MONEY + "capital", "", period) if c == "building" else maker.at(p, MONEY + "spending", c, period) for c in categories]
        return sum(r[2] for r in rows if r)
    return off


def wanted():
    """The states where nobody else's count stands beside the Bureau's, the most pages first. What somebody wrote about where to find one is kept."""
    path = own.TABLE.with_name("rulers-wanted.json")
    known = {row["state"]: row["lead"] for row in json.loads(path.read_text(encoding="utf-8")) if "lead" in row} if path.exists() else {}
    have = defaultdict(set)
    for number in ASKED:
        for place in states(number):
            have[place.split("/")[0]].add(number)
    rows = []
    for state in registry.states():
        pages = Counter(p.kind for p in registry.places(state).values() if p.active and p.kind in KINDS)
        lacks = [n for n in ASKED if n not in have[state]]
        if pages and lacks and state not in ("us", "tribes") and registry.place(state):
            rows.append(dict(state=state, pages=sum(pages.values()), lacks=lacks, **({"lead": known[state]} if state in known else {})))
    rows.sort(key=lambda r: -r["pages"])
    path.write_text("[\n" + ",\n".join("  " + json.dumps(r, ensure_ascii=False) for r in rows) + "\n]\n", encoding="utf-8")
    print(f"{len(rows)} states in {path.name}")


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--db", default=str(Path(__file__).resolve().parents[1] / "build" / "us.db"))
    parser.add_argument("--list", metavar="NUMBER", choices=NUMBERS)
    parser.add_argument("--wanted", action="store_true")
    args = parser.parse_args()
    if args.wanted:
        return wanted()
    maker = facts.Facts(sqlite3.connect(f"file:{args.db}?mode=ro", uri=True))
    out = without_of(maker)
    if args.list:
        found = [p for p in pairs(args.list, dict(pages(maker, args.list)), out) if times(p) >= OFF]
        print("place\tkind\tthe page says\ton\tthe state's own list\ton\ttimes off")
        for p in sorted(found, key=lambda p: (-times(p), p.place)):
            print(f"{p.place}\t{p.kind}\t{p.said:.0f}\t{p.said_on}\t{p.other:.0f}\t{p.other_on}\t{times(p):.1f}")
        return
    print("number\tkind\tstate\tthe state counts\tpages that say it\tchecked\twithin a tenth\toff by a quarter or more\toff by 2 times or more\tof those too low\tshare off by a quarter\tby 2 times")
    for number in NUMBERS:
        said = dict(pages(maker, number))
        held = list(pairs(number, said, out))
        groups = defaultdict(list)
        for p in held:
            groups[p.kind, p.state, p.counts].append(p)
        tell = defaultdict(int)
        for place, (value, *_) in said.items():
            q = registry.place(place)
            tell[q.kind, q.state] += value is not None
        for (kind, state, counts), rows in sorted(groups.items()):
            n, close, quarter, off, low = summed(rows)
            print(f"{number}\t{kind}\t{state}\t{counts}\t{tell[kind, state]}\t{n}\t{close}\t{quarter}\t{off}\t{low}\t{100 * quarter / n:.1f}%\t{100 * off / n:.1f}%")


if __name__ == "__main__":
    main()
