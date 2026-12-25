"""The one thing to know in a record: a question, and an answer whose numbers are all in the folder."""
from __future__ import annotations

import re
from collections import Counter, defaultdict
from itertools import combinations
from typing import NamedTuple

from engine import proof, records, registry

MOST_WORDS = 25
EXAMPLE = '"headline": {"asks": "What is Riverton spending more on?", "answers": "The airport. Its budget doubles to $46 million in 2027."}'
SIZES = {None: 1, "thousand": 10**3, "million": 10**6, "billion": 10**9, "trillion": 10**12}
NUMBER = re.compile(r"(?<![\w.,$])(\$ ?)?(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)(?: (thousand|million|billion|trillion))?(%| percent\b| (?:percentage )?points?\b| times\b)?(?![\w%]|[.,]\d)", re.I)
PERIOD = re.compile(r"\b(?:FY ?\d{4}|(?:19|20)\d\d-(?:Q\d|\d\d))\b")
A_NAME = re.compile(r"\b(?:grade|district|ward|page|measure|proposition|prop\.|initiative|type|route|highway|no\.|number|chapter|title|precinct) $", re.I)
COUNT = {w: n for n, w in enumerate("one two three four five six seven eight nine ten".split(), 1)}
GREW, PART = ("grew",), ("times", "percent")      # "Doubles" is about two years. "Twice" can be about any two figures.
SPOKEN = tuple((re.compile(rf"\b(?:{words})\b", re.I), part, kinds) for words, part, kinds in (
    ("doubl(?:e|es|ed|ing)", 2, GREW), ("tripl(?:e|es|ed|ing)", 3, GREW), ("halv(?:e|es|ed|ing)", 0.5, GREW), ("twice", 2, PART), ("half", 0.5, PART),
    ("(?:a|one) third", 1 / 3, PART), ("two thirds", 2 / 3, PART), ("(?:a|one) quarter", 0.25, PART), ("three quarters", 0.75, PART)))
ONE_IN = re.compile(rf"\b({'|'.join(COUNT)}) (?:in|out of) (?:every )?({'|'.join(COUNT)})\b", re.I)


class Fact(NamedTuple):
    kind: str           # usd, percent, points, times, grew or number
    value: float
    says: str = ""      # Empty for one worked out from two others.


def _kind(unit):
    return "usd" if str(unit).startswith("usd") else "percent" if unit == "percent" else "number"


def _between(a, b, kind):
    """What a reader may say about two figures of the same kind: how much more, how many percent more, how many times."""
    found = [Fact("points" if kind == "percent" else kind, abs(b - a))]
    for one, other in ((a, b), (b, a)):
        if one:
            found += [Fact("percent", abs(other - one) / abs(one) * 100), Fact("times", abs(other / one))]
    return found


def facts(values, measures, about) -> list[Fact]:
    """The figures of these places, and what follows from two years, a part and its total, or two measures of one thing."""
    found, years, slices, things = [], defaultdict(list), defaultdict(dict), defaultdict(list)
    for (place, name, category, kind, period), row in values.items():
        if about and place not in about:
            continue
        unit = measures.get(name, {}).get("unit", "")
        value = float(row[0])
        label = category or str(measures.get(name, {}).get("label", name)).rstrip(".")
        found.append(Fact(_kind(unit), abs(value), f"{proof.money(row[0], unit)}, {label}, {period}"))
        years[place, name, category, kind].append((_kind(unit), value, period))
        slices[place, name, kind, period][category] = value
        things[place, category, kind, period, unit].append((_kind(unit), value))
    if len(found) > 3000:
        return found
    for group in years.values():
        for (kind, a, _), (_, b, _) in combinations(sorted(group, key=lambda g: g[2])[:40], 2):
            found += [*_between(a, b, kind), *([Fact("grew", b / a)] if a else [])]
    for group in things.values():
        for (kind, a), (_, b) in combinations(group[:40], 2):
            found += _between(a, b, kind)
    for parts in slices.values():
        total = parts.pop("", None) or sum(parts.values())
        found += [Fact("percent", abs(v / total) * 100) for v in parts.values() if total]
        found += [Fact("times", abs(a / b)) for a in list(parts.values())[:60] for b in list(parts.values())[:60] if b and a != b]
    return found


def _fair(value, digits, size, fact, about) -> bool:
    """Is this the fact, rounded the way a careful person would? 460.8 million is 461 million, about 470 million, and not 500 million."""
    whole, _, cents = digits.partition(".")
    zeros = len(whole) - len(whole.rstrip("0")) if not cents else 0
    off = abs(value - fact)
    exact = off <= size * 10 ** -len(cents) / 2 * 1.0001
    return exact or bool(zeros) and off <= size * 10 ** zeros / 2 and off <= fact * (0.05 if about else 0.02)


def _spoken(text):
    """Numbers in words, such as twice or one in four: the words, how many times, and what kind of comparison they make."""
    found = [(m[0], part, kinds) for pattern, part, kinds in SPOKEN for m in pattern.finditer(text)]
    return found + [(m[0], COUNT[m[1].lower()] / COUNT[m[2].lower()], PART) for m in ONE_IN.finditer(text) if COUNT[m[1].lower()] < COUNT[m[2].lower()]]


def _years(periods):
    found = set()
    for kind, period in periods:
        year = records.period_year(kind, period)
        if year:
            found |= {year, year + 1} if kind in ("school_year", "biennium") else {year}
            found |= {year // 100 * 100 + int(period[5:7])} if kind == "biennium" else set()
    return found


def strangers(text, known, years) -> list[tuple[str, str]]:
    """The numbers in an answer that the folder doesn't hold, each with what it does hold."""
    text = re.sub(r"\bhalf a (?=(?:percentage )?point\b)", "0.5 ", text, flags=re.I)
    odd, plain = [], PERIOD.sub(lambda m: m[0] if not {int(m[0][-4:]) if m[0][0] in "Ff" else int(m[0][:4])} & years else " ", text)
    for m in NUMBER.finditer(plain):
        money, digits, size, after = m[1], m[2].replace(",", ""), SIZES[m[3].lower() if m[3] else None], (m[4] or "").strip().lower()
        if A_NAME.search(plain[:m.start()]):
            continue
        if re.fullmatch(r"(?:19|20)\d\d", m[2]) and not money and size == 1 and not after:
            if int(digits) not in years and not any(f.value == int(digits) for f in known):
                odd.append((digits, "No figure here is from that year."))
            continue
        kinds = {"usd"} if money else {"percent"} if after in ("%", "percent") else {"points", "percent"} if "point" in after else {"times"} if after == "times" else {"number", "usd", "points"}
        value = float(digits) * size
        same, about = [f for f in known if f.kind in kinds], re.search(r"\b(?:about|around|almost|nearly|roughly) $", plain[:m.start()], re.I)
        if not any(_fair(value, digits, size, f.value, about) for f in same):
            near = min((f for f in same if f.says), key=lambda f: abs(f.value - value), default=None)
            odd.append((m[0].strip(), f"The nearest is {near.says}." if near else ""))
    for words, part, kinds in _spoken(text):
        if not any(abs(f.value / (100 if f.kind == "percent" else 1) - part) <= part / 10 for f in known if f.kind in kinds):
            odd.append((words, ""))
    return odd


def unknown_numbers(text, result) -> list[tuple[str, str]]:
    """Check an answer against the folder it opens. One that names places is about those, and otherwise about the folder's own place."""
    s = result.source
    if s.id.startswith("us/"):      # Its rows aren't kept in memory.
        return []
    if s.entries and not result.values:
        said = " ".join(f"{e['title']} {e['text']} {e['date']} {e['until']}" for e in s.entries) + f" {len(s.entries)}"
        said += "".join(f" {int(e['date'][8:])}" for e in s.entries if e["date"][8:].isdigit())      # "January 4" is 2027-01-04.
        said += "".join(f" {n}" for n in Counter(e["until"][:4] for e in s.entries if e["until"]).values())      # How many terms end in one year.
        return [(m[0].strip(), "") for m in NUMBER.finditer(text) if not re.search(rf"(?<![\d.,]){re.escape(m[2])}(?![\d]|[.,]\d)", said) and not A_NAME.search(text[:m.start()])]
    held = {k[0] for k in result.values}
    named = {p for p in held if p != s.place and len(held) > 1 and re.search(rf"\b{re.escape(getattr(registry.place(p), 'name', p))}\b", text)}
    about = named | ({s.place} & held)
    return strangers(text, facts(result.values, s.measures, about), _years({(k[3], k[4]) for k in result.values}))
