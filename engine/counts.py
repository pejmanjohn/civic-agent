"""What a program can count in the publisher's own tables: who is in them and not here, what stands there twice, and which
of our numbers look like somebody else's.

./civic check says these to the author before anybody else sees the record. Whoever reads it later gets the ones that are left."""
from __future__ import annotations

import hashlib
import json
import math
import re
import unicodedata
from collections import Counter, defaultdict
from dataclasses import dataclass, field, replace
from decimal import Decimal
from functools import lru_cache

from engine import check, documents, match, online, privacy, proof, records, registry, source

KINDS = {"school": "school districts", "district": "special districts", "county": "counties", "city": "cities and villages", "town": "towns and townships", "state": "states", "tribe": "nations"}
MONEY = re.compile(r"\$ ?(\d[\d,]*(?:\.\d+)?)(?: (thousand|million|billion|trillion))?", re.I)
SIZE = {"thousand": 10**3, "million": 10**6, "billion": 10**9, "trillion": 10**12}
YEAR_END = re.compile(r"\b(?:fiscal|fy|report\w*|period|budget)\b.{0,14}\bend|\byear.?end|\bend(?:ing)?.?(?:date|month|day)\b|\bfye\b", re.I)
TOUCHED = re.compile(r"updat|modif|verif|\bas.?of\b|last.?(?:edit|chang|review|filed)|lastup", re.I)
DATE = re.compile(r"(?<!\d)(?:(19|20)(\d\d)-\d\d?-\d\d?|\d\d?/\d\d?/(19|20)(\d\d))(?!\d)")
MONTHS = re.compile(r"^(?!.*\b(?:end|start)).*\bmonths?\b|\bcoverage\b|\bcomplete(?:ness)?\b", re.I)
KIND = re.compile(r"\b(?:type|kind|class|category)\b", re.I)
MARKS = {"-1", "-2", "-3", "-4", "-9", "-99", "-999"}      # Some files write a hidden number as one that can't be.
SMALL = 500             # People. A number for each resident of a smaller place can be anything.
OUT = "leaves_out"


@dataclass
class Fact:
    kind: str
    says: str               # one true sentence or two
    ask: str                # what it raises, for somebody who judges our words
    weight: float = 1
    about: tuple = ()       # the measures it is about, so that one hole isn't told twice
    do: str = ""            # what the author can do about it


@dataclass
class Row:
    """What the publisher's table holds for one name and one period."""
    id: str
    place: str
    period: str
    name: str = ""
    values: dict = field(default_factory=lambda: defaultdict(Decimal))      # measure -> the whole
    parts: dict = field(default_factory=lambda: defaultdict(Decimal))       # measure -> the sum of its categories
    numbers: dict = field(default_factory=lambda: defaultdict(float))       # the other columns
    texts: dict = field(default_factory=dict)
    county: str = ""
    sure: str = ""          # the place that ./civic match would give it, when it is sure
    near: tuple = ()        # and the likeliest ones when it isn't
    doc: str = ""

    def amount(self, measure):
        return self.values[measure] if measure in self.values else self.parts.get(measure)


@dataclass
class Book:
    """All of its rows, and what stood beside them."""
    rows: list = field(default_factory=list)
    lines: dict = field(default_factory=dict)          # (filter, the value we take) -> {another value: [ids, sum]}
    taken: dict = field(default_factory=dict)          # the same key -> [ids, sum]
    whose: dict = field(default_factory=dict)          # (filter, line) -> the measure that takes it whole
    near: dict = field(default_factory=dict)           # filter -> {line: whether it stands between two of those}
    used: dict = field(default_factory=lambda: defaultdict(set))        # filter -> the lines that the record takes, for a whole or for a part
    said: dict = field(default_factory=dict)           # words of ours about what is out -> {place: [rows, an example]}
    each: dict = field(default_factory=lambda: defaultdict(dict))       # (filter, line) -> {(place, period): number}, for the lines that the record doesn't take
    beside_labels: dict = field(default_factory=dict)  # (filter, line) -> the group of accounts it stands in
    labels: dict = field(default_factory=dict)         # (filter, line) -> what the file calls it
    order: dict = field(default_factory=dict)          # filter -> its lines in the order they are printed
    marks: dict = field(default_factory=dict)          # measure -> period -> Counter of what stands where a number should be
    dates: dict = field(default_factory=dict)          # column -> Counter of what it says, for the places that are here
    between: dict = field(default_factory=dict)        # measure -> the columns that stand between its parts and its whole
    named: bool = False                                # whether a column of theirs says who each row is
    complete: dict = field(default_factory=dict)       # a column about how whole a row is -> (place, period) -> what it says there
    members: list = field(default_factory=list)        # what sums.members found
    unnamed: dict = field(default_factory=dict)        # place -> what stands in its rows where its name should be


def book(s, papers) -> Book:
    """The tables of this record, for everybody who asks in one check. To go through a large one takes seconds."""
    seen = id(s), tuple(str(papers.path(d)[0]) for d in papers.docs)
    if not papers.book or papers.book[0] != seen:
        papers.book = seen, read(s, lambda doc: papers.path(doc)[0], papers.folder)
    return papers.book[1]


def facts(s, file, folder, book=None) -> list[Fact]:
    """`file` gives the path of a document on this computer, or None."""
    from engine import sums, tally
    book, record = book or read(s, file, folder), tally.Record(s)
    found = [*_missing(record, book), *_misplaced(record, book), *_twice(record, book), *_apart(record, book), *_same(record), *_named(record), *_said_out(record, book), *_inside(record, book), *_hidden(record, book), *_second(record, book), *_beside(record, book), *_crooked(record, book), *_tiny(record, book), *_covered(record, book), *_lopsided(record, book),
             *_dates(record, book, file), *_total(record, file), *sums.facts(record, book), *_unnamed(record, book)]
    if any(m.get("record") == "payments" for m in s.measures.values()):      # Whoever a government pays may be a person, so no name out of its file is said.
        found = [f for f in found if f.kind in ("missing", "apart", "tiny", "below", "days", "months", "total")]
    for f in found:
        f.says = " ".join("".join(c if unicodedata.category(c)[0] != "C" else " " for c in check.HIDDEN.sub("", f.says)).split())
    return [f if not online.gives_orders(f.says) else quiet(f) for f in found if not online.gives_orders(f.says) or f.kind in {**HUSHED, **DOUBTS}]


# These hold a record. When one can't be printed, because of a name or of words that talk to a program, the doubt stays.
HUSHED = {"unnamed": "Some rows of the official file don't have the name of the place that they are taken for.", "member": "A row that the official file calls a total seems to be taken for one of its group.", "ahead": "The headline says who comes first in a rate or a time, and the official file has others ahead that match no place here.",
          "share": "A count, a second count and their share don't fit each other in many rows.", "wholes": "A total isn't the sum of its parts in many rows.", "unit": "One part of a total has another unit than the rest.",
          "complete": "The official file calls some of its rows incomplete.", "older": "A few places have the row of another year.", "minutes": "The minutes and our count of the votes differ."}
DOUBTS = {"misplaced": "A number seems to sit on the wrong place.", "first": "The headline says who comes first, and another one has more. It isn't in this record.", "named": "A name that our words say is left out is here, or fits two places."}


def _named_or_quiet(names, *fact) -> Fact:
    """Each name is looked at by itself, because in the middle of a sentence "SMITH, JOHN" looks like anything else."""
    return quiet(Fact(*fact)) if any(map(privacy.text_problem, names)) else Fact(*fact)


def quiet(fact) -> Fact:
    return replace(fact, says={**HUSHED, **DOUBTS}[fact.kind] + " Its name isn't printed here, because it may be a person's, or talks to a program.")


# Reading

def read(s, file, folder) -> Book:
    """Each table that the proof replays, read once, whatever the number of ways it is asked."""
    book, groups = Book(), defaultdict(list)
    for spec in online._replays(s.proof)[:600]:
        if isinstance(spec.get("columns"), dict) and spec.get("id_column"):
            groups[(*(str(spec.get(k) or "") for k in ("doc", "file", "sheet", "header_row")), json.dumps(spec.get("fixed"), sort_keys=True))].append(spec)
    phrases = _phrases(s)
    counted = defaultdict(set)
    for specs in groups.values():
        path = file(str(specs[0].get("doc")))
        if not path:
            continue
        try:
            given = path
            path, _ = online._inside(path, specs[0], folder)
            codes = {id(spec): online.code_list(spec, file, folder) for spec in specs if spec.get("codes")}
            _table(book, s, path, specs, phrases, counted, codes, online.publishers_words(specs[0], given, path))
        except (documents.CannotRead, documents.NotThere, ValueError, KeyError, IndexError, ArithmeticError):
            continue
    book.rows = _once(book.rows)
    _again(s, book)
    for c, days in counted.items():
        book.dates[c] = Counter(day for _, day in days)
    return book


def _period(spec, cells):
    from engine import tally
    return tally.period_of(spec, cells)


def _table(book, s, path, specs, phrases, counted, codes=None, calls=""):
    from engine import sums, tally
    by, near, used = defaultdict(lambda: defaultdict(list)), defaultdict(set), set()
    for spec in specs:
        where = {str(k): str(v) for k, v in (spec.get("where") or {}).items()}
        keys = tuple(sorted(where))
        by[keys][tuple(where[k] for k in keys)].append((spec, tally.ids(spec, s), proof.scale(spec.get("times", 1))))
        used |= {*keys, *spec["columns"].values(), *str(spec["id_column"]).split(" + "), spec["id_column"], str(spec.get("category_column")), str(spec.get("period_column"))}
        for k in keys:
            near[k].add(where[k])
    top = int(specs[0].get("header_row") or 1)
    heading = next((cells if n == top else {} for n, cells in documents._rows(path, specs[0].get("sheet") or "") if n >= top), {}) if documents.kind(path) == "xlsx" and top < 30 else {}
    double = Counter(" ".join(v.split()) for v in heading.values())
    known = {id: place for spec in specs for id, place in tally.ids(spec, s).items()} if len(near) < 3 and all(len(v) < 4 for v in near.values()) else {}
    held, dates, whole, summed, turns = {}, None, set(), {}, {id(spec): n for n, spec in enumerate(specs)}
    matched, by_name = defaultdict(list), not s.id.startswith("us/")
    kind = re.sub(r"\d+", "", str(specs[0].get("doc")))      # The same report for another year has the same lines. Another report hasn't.
    tag = lambda column: f"{column}\0{kind}"
    for spec in specs:
        if isinstance(spec.get("categories"), dict):
            book.used[tag(spec["category_column"])] |= set(spec["categories"])
            book.whose.update({(tag(spec["category_column"]), k): next(iter(spec["columns"])) for k, v in spec["categories"].items() if not v})
    lines = {spec.get("category_column") for spec in specs if isinstance(spec.get("categories"), dict)}
    only = next(iter(lines)) if len(lines) == 1 and all(isinstance(spec.get("categories"), dict) for spec in specs) else ""
    for row in documents.table(path, specs[0]):
        if only and held:      # A report with hundreds of lines for each place, of which the record takes a few.
            line = str(row.get(only, "")).strip()
            if line not in book.used[tag(only)]:
                if line and len(book.order.setdefault(tag(only), {})) < 5000:
                    book.order[tag(only)].setdefault(line)
                if not _worth(book, tag(only), line):
                    continue
        cells = {k: str(v).strip() for k, v in row.items() if k}
        if dates is None:
            _between(book, list(cells), specs, tag("(columns)"))
            dates = {c for c in cells if YEAR_END.search(_apart_words(c)) or TOUCHED.search(_apart_words(c)) or MONTHS.search(_apart_words(c))}
            whole = {c for c in cells if c not in used and sums.COMPLETE.search(_apart_words(c))}
        hits = [(spec, ids, times) for keys, table in by.items() for spec, ids, times in table.get(tuple(cells.get(k, "") for k in keys), ())]
        if not hits:
            _other(book, cells, by, known, tag)
            continue
        placed, added = False, set()
        for turn in (True, False):      # A row that one question matches isn't missing because another one asks for somebody else.
            for spec, ids, times in hits if turn or not placed else ():
                said = online.joined(cells, spec["id_column"])
                sort, named = cells.get(str(spec.get("category_column")), ""), spec.get("categories")
                if not said.strip("|"):
                    continue
                if sort and turn and len(book.order.get(tag(spec["category_column"]), ())) < 5000:
                    book.order.setdefault(tag(spec["category_column"]), {}).setdefault(sort)
                if named is not None and sort not in named:
                    if turn and sort and ids.get(said):
                        _line(book, tag(spec["category_column"]), next((k for k, v in named.items() if not v), ""), sort, said, cells.get(next(iter(spec["columns"].values())), ""), times, (ids[said], tally.period_of(spec, cells)), cells)
                    continue
                place = ids.get(online._plain(said) if spec.get("matches") == "name" else said) or ids.get(said) or ""
                if bool(place) != turn:
                    continue
                period = tally.period_of(spec, cells)
                if place:
                    for c in whole:
                        book.complete.setdefault(c, {}).setdefault((place, period), set()).add(cells.get(c, "")[:60])
                    if by_name:
                        matched[id(spec)].append((registry.place(place), cells, said))
                        by_name = sum(map(len, matched.values())) <= MANY if len(matched[id(spec)]) % 1000 == 0 else True
                    if any(sums.TOTAL.search(v) for v in cells.values()):
                        summed[turns[id(spec)], said, period] = place
                bare = re.sub(r"\W*\btotal$", "", said, flags=re.I)
                key = bare, period, () if place else tuple(str(v) for v in (spec.get("where") or {}).values())
                mine = held.setdefault((key, said, place), Row(bare, place, period, doc=str(spec.get("doc"))))
                first, mine.place = not mine.texts, mine.place or place
                if first:
                    mine.texts = {c: v for c, v in cells.items() if re.search(r"[^\W\d_]{2}", v)}
                for target, column in spec["columns"].items():
                    if (key, place, target, column) in added:      # Two blocks of the proof can both pass a name by, and it is missing once.
                        continue
                    added.add((key, place, target, column))
                    value, (measure, _, category) = online._loose(cells.get(column, "")), target.partition("/")
                    if not category and not sort and sum(map(bool, cells.values())) > 2 and (value is None or cells.get(column, "").removesuffix(".0") in MARKS):
                        book.marks.setdefault(measure, {}).setdefault(period, {})[said] = cells.get(column, "")
                    if value is None or not value.is_finite():
                        continue
                    category = (named or {}).get(sort, "") if named is not None else sort if spec.get("category_column") else category
                    value *= 1 if times == 100 and "%" in cells.get(column, "") else times      # 0.0725 and 7.25% are the same share.
                    if category:
                        mine.parts[measure] += value
                    elif measure not in mine.values or spec.get("adds") or _of(s, measure).get("unit") not in records.CANNOT_ADD:      # A city in two counties can stand there twice, with one rate.
                        mine.values[measure] += value
                    for k, v in [*(spec.get("where") or {}).items(), *([(tag(spec["category_column"]), sort)] if named is not None else [])]:
                        if place and not category:
                            has = book.taken.setdefault((k, str(v)), [set(), Decimal(0)])
                            has[0].add(said)
                            has[1] += value
                if turn and not placed or not turn:
                    for c, v in cells.items():
                        if c not in used and double.get(c, 1) < 2 and v and (v[0].isdigit() or v[0] in "-($."):
                            try:
                                mine.numbers[c] += float(v.replace(",", "").strip("$()"))
                            except ValueError:
                                pass
                    if place:
                        for c in dates:
                            counted[c].add((place, _day(cells.get(c, ""))))
                        words = " ".join(cells.values()).lower() if phrases else ""
                        for phrase, pattern in phrases.items():
                            if pattern.search(words):
                                has = book.said.setdefault(phrase, {}).setdefault(place, [0, next((v for v in cells.values() if pattern.search(v.lower())), "")])
                                has[0] += 1
                placed = placed or turn
    rows = _together(held)
    for r in rows:
        for c, n in r.numbers.items() if r.place else ():
            book.each[tag("(columns)"), c][r.place, r.period] = n
    book.named |= _name(rows)
    book.rows += rows
    for spec in specs if by_name else ():
        for place, cells in online.whose([m for m in matched[id(spec)] if m[0]], bool(spec.get("places")), (codes or {}).get(id(spec), {}), calls, not spec.get("fixed"))[1].items():
            book.unnamed.setdefault(place, set()).update(cells)
    book.members += sums.members(s, path, specs, summed)          # Last, so that a file which can't be read twice still counts.


def _together(held) -> list[Row]:
    """A table can print a name's funds under one number, and their total under the same number with the word Total. And two counties can both have a city number 251."""
    groups = defaultdict(list)
    for ((bare, period, more), said, _), row in held.items():
        groups[bare, period, more].append((said, row))
    rows = []
    for same in groups.values():
        placed = {r.place: r for _, r in reversed(same) if r.place}
        totals = [r for said, r in same if re.search(r"\btotal$", said, re.I)]
        for keep in placed.values() or [(totals or [r for _, r in same])[0]]:
            for _, row in same:
                if row.place in ("", keep.place):
                    keep.texts = {**row.texts, **keep.texts}
                    for c, n in row.numbers.items():
                        keep.numbers.setdefault(c, n)
            rows.append(keep)
    return rows


def _other(book, cells, by, known, tag):
    """A row that one filter alone keeps out: another line, or another way of counting, for the same names."""
    for keys, table in by.items():
        for n, k in enumerate(keys):
            mine = cells.get(k, "")
            for values, asked in table.items():
                if values[n] != mine and all(cells.get(o, "") == v for m, (o, v) in enumerate(zip(keys, values)) if m != n):
                    for spec, ids, times in asked[:6] if (tag(k), mine) in book.each or len(book.each) < 400 else asked[:1]:
                        said = online.joined(cells, spec["id_column"])
                        place = ids.get(said) or known.get(said)
                        if place and mine:
                            text = cells.get(next(iter(spec["columns"].values())), "")
                            _line(book, k, values[n], mine, said, text, times) if spec is asked[0][0] else None
                            if (tag(k), mine) in book.each or len(book.each) < 400:
                                value = online._loose(text)
                                book.each[tag(k), mine][place, _period(spec, cells)] = float(value) if value is not None and value.is_finite() else 0.0
            if len(table) > 40:
                break


def _between(book, columns, specs, wide):
    """In a wide table the lines of a whole stand beside the ones the record took. Anywhere else a number that fits inside it is an accident."""
    at = {c: n for n, c in enumerate(columns)}
    spots = defaultdict(set)
    for spec in specs:
        for target, column in spec["columns"].items():
            if column in at:
                spots[target.partition("/")[0]].add(at[column])
    book.order[wide] = dict.fromkeys(columns)
    for those in spots.values():
        book.used[wide] |= {columns[n] for n in those}
    for spec in specs:
        book.whose.update({(wide, column): measure for measure, column in spec["columns"].items() if "/" not in measure})
    for measure, those in spots.items():
        if len(those) > 2:
            book.between[measure] = [c for c in columns[min(those):max(those) + 1] if at[c] not in set().union(*spots.values())]


def _line(book, column, taken, other, said, text, times, who=None, cells=()):
    has = book.lines.setdefault((column, taken), {}).setdefault(other, [set(), Decimal(0)])
    has[0].add(said)
    value = online._loose(text)
    value = value * times if value is not None and value.is_finite() else Decimal(0)
    has[1] += value
    if who and value and _worth(book, column, other):
        book.each[column, other][who] = float(value)
        if (column, other) not in book.labels:
            words = [v for c, v in cells.items() if v != other and re.search(r"desc|label|title|line|item|field", _apart_words(c), re.I) and re.search(r"[^\W\d_]{4}", v)]
            book.labels[column, other] = max(words, key=len, default=other)
            book.beside_labels[column, other] = next((v for c, v in cells.items() if re.search(r"group|fund", _apart_words(c), re.I) and v != book.labels[column, other]), "")


def _worth(book, column, line) -> bool:
    """Is this one of the lines to remember for each place? Every one of a short list, and in a long one those that stand between two that the record takes."""
    return len(book.order.get(column, ())) < 60 or bool(_neighbors(book, column, line)) or (column, _whole_of(line, book.used[column])) in book.whose


def _whole_of(line, used) -> str:
    """T2R73C6 is one column of the line whose total is T2R73C7."""
    parts = re.split(r"(\d+)", line)
    return next((u for u in used if u != line and re.split(r"(\d+)", u)[:-2] == parts[:-2]), "") if len(parts) > 4 else ""


def _neighbors(book, column, line) -> set:
    """The lines beside this one that the record takes. T2R27C7 stands beside T2R26C7, wherever the file prints it. Lines without such a number stand where they are printed."""
    known = book.near.setdefault(column, {})
    if line in book.used[column]:
        return set()
    if line in known:
        return known[line]
    used, parts = book.used[column], re.split(r"(\d+)", line)
    if len(parts) > 1 and any(re.search(r"\d", u) for u in used):
        same = [u for u in (re.split(r"(\d+)", x) for x in used) if len(u) == len(parts)]
        n = max(range(1, len(parts), 2), key=lambda n: len({u[n] for u in same}))      # The part that counts the lines, and not the table or the column.
        known[line] = {"".join([*parts[:n], str(int(parts[n]) + by).zfill(len(parts[n])), *parts[n + 1:]]) for by in (-2, -1, 1, 2)} & used
        return known[line]
    lines = list(book.order.get(column, ()))
    n = lines.index(line) if line in lines else 0
    beside = set(lines[max(0, n - 2):n + 3]) & used
    if len(lines) > n + 3:
        known[line] = beside
    return beside


def _once(rows) -> list[Row]:
    """Two documents, or a list and its parts, can hold the same name for the same year."""
    kept = {}
    for r in rows:
        mine = kept.setdefault((r.id, r.period, r.place, r.name), r)
        if mine is not r:
            for held, more in ((mine.values, r.values), (mine.parts, r.parts), (mine.numbers, r.numbers)):
                for k, v in more.items():
                    held[k] = max(held[k], v, key=abs) if k in held else v
            mine.texts = {**r.texts, **mine.texts}
    return list(kept.values())


def _top(text) -> str:
    """The first line of a cell. Missouri writes a city's name there and the districts inside it below, and with all of them it fits nobody."""
    return next((line for line in str(text or "").splitlines() if line.strip()), "")


def _name(rows) -> bool:
    """Find the column that says who each row is: the one whose words are most often our name for the place."""
    placed = [r for r in rows if r.place][:400]
    columns = Counter(c for r in placed for c in r.texts)
    score = {c: sum(alike(r.place, _top(r.texts.get(c, ""))) for r in placed) / len(placed) for c, n in columns.items() if n > len(placed) / 3}
    best = max(score, key=lambda c: (score[c], c), default="")
    good = bool(best) and score[best] >= 0.35
    state = registry.place(placed[0].place).state if placed and registry.place(placed[0].place) else ""
    world = match._places(state) if state in registry.states() else None
    where = {c: sum(bool(world.county(r.texts.get(c, ""))) for r in placed) / len(placed) for c in columns if c != best} if world else {}
    home = max(where, key=lambda c: (where[c], c), default="")
    for r in rows if where.get(home, 0) > 0.6 else ():
        r.county = r.texts.get(home, "")
    for r in rows:
        worded = [v for v in r.texts.values() if re.search(r"[^\W\d_]{3}", v)]
        r.name = online.shown_name(_top(r.texts.get(best)) or r.id if good else r.id if re.search(r"[^\W\d_]{3}", r.id) else max(worded, key=len, default=r.id))
    return good


def _says_kind(matched, about) -> tuple[str, set]:
    """What the file itself says its rows are: (the column with the kind of each, the kinds that its sheet or a heading names, or all of them). The author's own word for it proves nothing."""
    typed = lambda text: match._typed_kind(match.Row("", "", kind=str(text)))
    some = [row for _, row, _ in matched[::len(matched) // 100 + 1]]
    column = next((c for c in (some[0] if some else {}) if c and KIND.search(_apart_words(c)) and sum(bool(typed(r.get(c, ""))) for r in some) > len(some) / 2), "")
    words = " ".join(match._tokens(_apart_words(about)))
    said = {k for k, pattern in (("town", r"\b(?:towns?|townships?)\b"), ("city", r"\b(?:cit(?:y|ies)|villages?|boroughs?)\b"), ("school", r"\bschools?\b")) if re.search(pattern, words)}
    return column, said or ({"school", "district"} if re.search(r"\bdist(?:ricts?|s|name)?\b", words) else {"city", "town"} if re.search(r"\bmunicipalit(?:y|ies)\b", words) else set(match.KINDS))


_SURE = {}      # What `_surely` found for the same rows of the same file. One check asks twice, and the planted mistakes ask again for each mistake.


def surely(matched, about="", headed=True) -> dict:
    """`_surely`, worked out once for the same rows. Matching 29,000 names takes most of a second, and the rows of an official file don't change."""
    asked = hashlib.sha256(repr((str(registry.FOLDER), registry.states(), about, headed, [(place.id, said, list(row.items())) for place, row, said in matched])).encode()).hexdigest()
    if asked not in _SURE:
        if len(_SURE) >= 32:
            del _SURE[next(iter(_SURE))]
        _SURE[asked] = _surely(matched, about, headed)
    return dict(_SURE[asked])


def _surely(matched, about="", headed=True) -> dict:
    """(place, what the id column says) -> the place that ./civic match gives that row by name, kind and county, or "" when the file names nobody or it isn't sure.
    A borough and a township can share a name and a county. Then the row or the file has to say which one is meant. `about` is what the publisher calls the file and the sheet. `headed` is False when the headings are the author's own, as for a file that has none."""
    rows = [Row(said, place.id, "", texts={c: str(v) for c, v in row.items() if c and re.search(r"[^\W\d_]{2}", str(v))}) for place, row, said in matched]
    states = {place.state for place, *_ in matched}
    if len(rows) > MANY or len(states) != 1 or not states <= set(registry.states()) or not _name(rows):
        return {}
    heading = Counter(c for r in rows[::len(rows) // 100 + 1] for c, v in r.texts.items() if online.shown_name(_top(v)) == r.name).most_common(1)
    (column, named), world = _says_kind(matched, f"{about} {heading[0][0] if heading and headed else ''}"), match._places(next(iter(states)))
    column = column if headed else ""
    asked, typed, keys = {}, {}, [(r.id, r.name, r.county, str(row.get(column, "")) if column else "") for r, (_, row, _) in zip(rows, matched)]          # Two rows of one name and another kind are two questions.
    for key, r in zip(keys, rows):
        said = asked.setdefault(key, match.Row(*key))
        typed[key] = {k} if (k := match._typed_kind(said) or match._worded_kind(match._tokens(r.name))) and (said.kind or k in named) else named          # "Carteret Borough" in a list of districts is a district.
    match.match(list(asked.values()), next(iter(states)), tuple(k for k in match.KINDS if k in {place.kind for place, *_ in matched}))
    found = defaultdict(set)
    for key, r in zip(keys, rows):
        sure, home = asked[key].place, world.county(r.county)
        words = match._tokens(r.name)
        others = {id for k in typed[key] if len(typed[key]) > 1 for id in match._named(words, k, world) if id != sure and (not home or home in world.is_in[id])}
        found[r.place, r.id].add("" if others or sure and registry.place(sure).kind not in typed[key] else sure)
    return {key: next(iter(those)) if len(those) == 1 else "" for key, those in found.items()}


def _again(s, book):
    """Match every row anew, by name, kind and county. Where that is sure and says another place, or isn't sure at all, a number can sit on the wrong one."""
    state = s.place.partition("/")[0]
    if not book.named or state not in registry.states() or len(book.rows) > 60_000:
        return
    kinds = {registry.place(r.place).kind for r in book.rows if r.place and registry.place(r.place)}
    asked = {}
    for r in book.rows:
        asked.setdefault((r.id, r.name, r.county), match.Row(r.id, r.name, r.county))
    match.match(list(asked.values()), state, tuple(k for k in match.KINDS if k in kinds))
    for r in book.rows:
        said = asked[r.id, r.name, r.county]
        r.sure, r.near = said.place, tuple(said.near)


@lru_cache(maxsize=60_000)
def _words(id) -> frozenset:
    place = registry.place(id)
    return frozenset(match._core(match._tokens(place.name), place.kind)) if place and place.kind in match.KINDS else frozenset()


def alike(place, text) -> float:
    mine = _words(place)
    return len(mine & set(match._tokens(text))) / len(mine) if mine else 0


def _apart_words(heading):
    return re.sub(r"([a-z])([A-Z])|_", r"\1 \2", heading)


def _day(text) -> str:
    """The year of a date, or a year's last day as it is written, such as 0630."""
    found = DATE.search(text)
    if found:
        return (found[1] or found[3]) + (found[2] or found[4])
    return text[:20]


# Counting

def _show(value, unit) -> str:
    from engine import show
    return show.big(float(value), unit or "")


def _of(s, measure) -> dict:
    return s.measures.get(measure, {})


@lru_cache(maxsize=8)
def _shared_names(state) -> frozenset:
    seen = Counter((p.kind, p.name) for p in registry.places(state).values())
    return frozenset(k for k, n in seen.items() if n > 1)


def _place(id) -> str:
    """Its name, and its county when another place in the state has the same one."""
    place = registry.place(id)
    if not place:
        return id
    if place.state in registry.states() and (place.kind, place.name) in _shared_names(place.state) and place.counties and registry.place(place.counties[0]):
        return f"{place.name} ({registry.place(place.counties[0]).name})"
    return place.name


def _stem(word):
    return re.sub(r"(?:ies|es|s|y|e)$", "", word) if len(word) > 3 else word


def _told(text, said, counties=frozenset()) -> bool:
    """Do our words name this one already? "County education offices" names the Santa Clara County Office of Education."""
    mine = {_stem(w) for w in match._tokens(text)} - {_stem(w) for w in ("district", "city", "county", "special", "school", "of", "the", "fund", "and")} - counties
    return bool(mine) and mine <= said


def _said(s) -> str:
    return " ".join(str(x) for x in (s.meta.get("covers"), s.meta.get(OUT), *(n.get("note") for n in s.notes[:60]), *((s.meta.get("headline") or {}).values())) if x)


def _amounts(text) -> list[Decimal]:
    return [Decimal(n.replace(",", "")) * SIZE.get((size or "").lower(), 1) for n, size in MONEY.findall(text)]


def gone(record, book, only="") -> tuple | None:
    """Who the official file has and the record hasn't, for the measure where that is the largest share:
    (measure, period, rows, whether its numbers add up, their sum, that share, how many rows the file has)"""
    s, best = record.s, None
    for measure in [only] if only else s.measures:
        adds = not _is_rate(s, measure)          # Dollars for each student don't add up to anything.
        ours = {p for m, _ in record.held for p in record.held[m, _] if m == measure} | ({r["period"] for r in s.figures if r["measure"] == measure and r["place"] != s.place} if not record.many else set())
        rows = [r for r in book.rows if r.amount(measure) is not None and r.period in ours]
        if not rows:
            continue
        period = max(r.period for r in rows)
        rows = [r for r in rows if r.period == period]
        here = record.places
        twice = _in_parts(rows, measure) if adds else set()
        out = [r for r in rows if not r.place and r.sure not in here and not any(map(online.ADDED_UP.search, [r.id, r.name])) and id(r) not in twice]
        amount = sum((r.amount(measure) for r in out), Decimal(0)) if adds else Decimal(0)
        whole = sum((r.amount(measure) for r in rows if r.place), Decimal(0)) + amount if adds else Decimal(0)
        share = float(amount / whole) if whole > 0 else len(out) / len(rows)
        if out and (best is None or adds and not best[3] or share > best[5] and adds == best[3]):
            best = measure, period, out, adds, amount, share, len(rows)
    return best


def _in_parts(rows, measure) -> set:
    """Rows that the file prints twice, once whole and once in parts, so that they aren't missing: the parts of a place that is here, right under or over its own row,
    and a row that holds the sum of those under or over it."""
    twice = set()
    for way in (rows, rows[::-1]):
        for n, r in enumerate(way):
            whole = r.amount(measure)
            if not whole or whole < 100:
                continue
            total, parts = Decimal(0), []
            for other in way[n + 1:n + 400]:
                if other.doc != r.doc or r.place and other.place:
                    break
                total += other.amount(measure) or 0
                parts.append(other)
                if total >= whole or (other.amount(measure) or 0) < 0:
                    break
            exact = len(re.sub(r"\D", "", str(whole)).strip("0"))          # 10,000 and 20,000 make the 30,000 below them by chance.
            if total == whole and (len(parts) > 1 and exact >= (3 if len(parts) > 2 else 5) or r.place and alike(r.place, parts[0].name) >= 1):
                twice |= {id(p) for p in parts if not p.place} if r.place else {id(r)}
    return twice


MANY = 60_000           # Rows of a file whose names are looked at here. In a larger one nobody is asked about a line, and the record waits for the owner.
FEW = 8                 # Lines without the name we give them that a reader can look at one by one.


def _unnamed(record, book):
    """Rows that have neither the name of their place nor a code that a program can look up. A few of them are a question for whoever reads the record."""
    rows = sorted((registry.place(id).name, id, cell) for id, cells in book.unnamed.items() if id in record.places for cell in cells)
    if rows:
        shown = [f"\"{online.shown_name(cell, 50)}\" is our {_place(id)}" for _, id, cell in rows[:FEW if len(rows) <= FEW else 4]]
        ask = Fact("unnamed", f"{len(rows):,} row{'s' * (len(rows) > 1)} of the official file {'don' if len(rows) > 1 else 'doesn'}'t have the name of the place that we take {'them' if len(rows) > 1 else 'it'} for{', such as' if len(rows) > FEW else ':'} {'; '.join(shown)}.",
                              "Is each of them the right place? \"yes\", or \"false: which one, and whose row it is\"." if len(rows) <= FEW else "Are they the right places?", 6.1, (),
                              "Look at each of these. A list of the publisher with each code and its name can be added to \"replay\" as \"codes\".")
        yield quiet(ask) if any(online.NOT_PRINTED in cell for *_, cell in rows) else ask


def beside_ours(record, row) -> str:
    """What sets a row apart when it has the name of a place that is here: "Smithtown" that is a library district there. An author who was told that Smithtown is missing wrote that down, and it was false."""
    name = " ".join(match._tokens(row.name))
    if not hasattr(record, "names"):
        record.names = {" ".join(words) for p in map(registry.place, record.places) if p and p.kind in match.SAYS_KIND for words in (match._tokens(p.name), match._core(match._tokens(p.name), p.kind))}
    if name not in record.names and not (row.near and " ".join(match._tokens(online.shown_name(row.id))) in record.names):
        return ""
    says = lambda v: {w for w in match._tokens(v)} & (match.ONLY_DISTRICTS | match.DOES | {"district", "village", "town", "township", "city", "county", "school", "schools", "part"}) - set(match._tokens(row.name))
    kind = next((v for v in row.texts.values() if len(v) < 60 and says(v) and not privacy.text_problem(v) and not online.gives_orders(v)), "")
    return f" (the file says \"{online.shown_name(kind, 40)}\")" if kind else " (another row of that name, and one is here)"


def _missing(record, book):
    """How much isn't here, and the largest of it by name. "Such as many lighting districts" hides a fire department with a billion dollars."""
    s, said = record.s, _said(record.s)
    words = {_stem(w) for w in match._tokens(said)}
    counties = {_stem(w) for p in registry.places(s.place.partition("/")[0]).values() if p.kind == "county" for w in match._tokens(p.name)} if s.place.partition("/")[0] in registry.states() else set()
    payments = any(m.get("record") == "payments" for m in s.measures.values())      # Whoever a government pays may be a person.
    found = gone(record, book)
    if not found:
        return
    measure, period, out, adds, amount, share, count = found
    about = _of(s, measure)
    column = "" if adds else _biggest(out)
    size = lambda r: float(r.amount(measure)) if adds else r.numbers.get(column, 0)
    ranked = sorted(out, key=lambda r: (-size(r), r.name))
    answers = str((s.meta.get("headline") or {}).get("answers") or "")
    top = max((Decimal(x["value"]) for x in s.figures if (x["measure"], x["period"], x["category"]) == (measure, period, "") and x["place"] != s.place), default=Decimal(0))
    if adds and not payments and f" {' '.join(match._tokens(ranked[0].name))} " not in f" {' '.join(match._tokens(answers))} " and size(ranked[0]) > float(top) > 0 and online.FIRST_IS.search(answers):
        yield _named_or_quiet([ranked[0].name], "first", f"The headline says who comes first, and \"{ranked[0].name}\" has more, {_show(size(ranked[0]), about.get('unit'))}. It isn't in this record.", "Does the headline say what its order leaves out?", 5.7, (measure,), "Say it in the headline, or choose another one.")
    new = [r for r in ranked if not _told(r.name, words, counties)][:4]
    exact = adds and any(abs(a - amount) < abs(amount) / 20 for a in _amounts(str(s.meta.get(OUT))))
    if not new or exact and len(new) < 3 or not adds and str(len(out)) in re.findall(r"\d+", said.replace(",", "")):
        return
    if adds and amount <= 0:
        return
    says = f"{len(out):,} name{'s' * (len(out) != 1)} in the official file match{'es' * (len(out) == 1)} no place here for {online.shown_name(period, 20)}."
    if adds:
        says += f" Together: {_show(amount, about.get('unit'))}, {str(about.get('label', measure)).rstrip('.')}" + (f", {100 * share:.0f}% of the file" if 0.01 <= share < 1 else "") + "."
    shown = [f"\"{r.name}\"{beside_ours(record, r)}" + (f", {_show(size(r), about.get('unit') if adds else '')}" if size(r) else "") for r in new if not privacy.text_problem(r.name)]
    easy = [r for r in out if r.sure]
    if easy and len(easy) > 2:
        says += f" ./civic match is sure of {len(easy):,} of them."
    if shown and not payments:
        says += (f" The largest that our words don't name: {'; '.join(shown)}." if adds else f" The largest by \"{online.shown_name(column, 40)}\": {'; '.join(shown)}." if column else f" Such as {', '.join(shown)}.")
    yield Fact("missing", says, "Do our words name these, or say how much is missing?", 2.6 + min(2.2, 5 * share) + 0.5 * (len(out) < 20), (measure,),
               "Match them, or name the largest in \"leaves_out\" with their numbers. Small names hide a big one.")


def _biggest(rows) -> str:
    """The column that says how large each one is, when what we take from the file is a rate."""
    sums = Counter()
    for r in rows:
        for c, n in r.numbers.items():
            sums[c] += max(n, 0) if n < 1e12 else 0
    dated = {c for c in sums if sum(19_000_101 <= r.numbers.get(c, 0) <= 21_001_231 for r in rows) > len(rows) / 2}          # 20230101 is a day, and not 20 million.
    return next((c for c, n in sums.most_common(3) if n > 1000 * len(rows) and c not in dated and not re.search(r"\bid\b|code|year|number|zip|phone", _apart_words(c), re.I)), "")


def _elsewhere(row) -> bool:
    """The same name, and a county that this place isn't in."""
    place = registry.place(row.place)
    county = match._places(place.state).county(row.county) if row.county else ""
    return bool(county and place.counties and county not in place.counties)


def _misplaced(record, book):
    """Rows that were put on one place while their name, kind and county say another."""
    s, found = record.s, {}
    for r in book.rows:
        if r.place and r.sure and r.sure != r.place and registry.place(r.place) and (alike(r.place, r.name) < 1 or _elsewhere(r)):
            found.setdefault((r.name, r.county, r.place), (r.sure, r.period, r))
    if not found:
        return
    (name, county, place), (sure, period, r) = max(found.items(), key=lambda x: (max(map(abs, x[1][2].values.values()), default=0), x[0]))
    more = [k for k in sorted(found) if k != (name, county, place)]
    measure = max(r.values, key=lambda m: (abs(r.values[m]), m), default="")
    label = record.label(measure) if measure else ""
    number = f"{label}, {_show(r.values[measure], _of(s, measure).get('unit'))}," if label and not privacy.text_problem(label) and not online.gives_orders(label) else "number"
    yield _named_or_quiet([name, *(n for n, _, _ in more[:3])], "misplaced", f"The official file calls a row \"{name}\"{f' ({online.shown_name(county, 30)})' if county else ''}, and the record puts its {number} for {period} on {_place(place)}. By name, kind and county it is {_place(sure)}."
               + (f" {len(more):,} more {'row is' if len(more) == 1 else 'rows are'} like that: " + ", ".join(f"\"{n}\" on {_place(p)}" for n, _, p in more[:3]) + "." if more else ""),
               "Which place is it really?", 5.8, (), "Run ./civic match, and see why these two differ.")


def _twice(record, book):
    """One government under two numbers, such as a district with a part in the next county, of which only one is here."""
    s, here, found = record.s, defaultdict(list), []
    for r in book.rows:
        if r.place:
            here[r.period, " ".join(match._tokens(r.name))].append(r)
    often = Counter((r.period, c, v) for r in book.rows for c, v in {**r.numbers, **{m: float(v) for m, v in r.values.items()}}.items())
    for r in book.rows:
        if r.place or len(r.name) < 5:
            continue
        for other in here.get((r.period, " ".join(match._tokens(r.name))), ()):
            mine = {**r.numbers, **{m: float(v) for m, v in r.values.items()}}
            theirs = {**other.numbers, **{m: float(v) for m, v in other.values.items()}}
            shared = next((c for c, v in mine.items() if abs(v) >= 1000 and theirs.get(c) == v and len(str(int(abs(v))).rstrip("0")) > 2 and often[r.period, c, v] == 2), None) if r.id != other.id and r.doc == other.doc else None      # Another report can print two cities of one name together.
            measure = next((m for m in r.values if _of(s, m).get("unit") not in records.CANNOT_ADD), None)
            if shared and (r.period, r.id) not in {(a.period, a.id) for a, *_ in found}:
                found.append((r, other, shared, r.values[measure] if measure else Decimal(0), measure))
    if not found:
        return
    newest = max(r.period for r, *_ in found)
    now = sorted((f for f in found if f[0].period == newest), key=lambda f: -f[3])
    r, other, shared, amount, measure = now[0]
    more = f", {_show(amount, _of(s, measure).get('unit'))}," if measure else ""
    column = str(_of(s, shared).get("label", shared))
    yield Fact("twice", f"\"{r.name}\" stands in the official file under two numbers for {newest}, {online.shown_name(other.id, 40)} and {online.shown_name(r.id, 40)}, with the same \"{online.shown_name(column, 40)}\", {proof.money(Decimal(str(theirs_or(r, shared))), '')}. "
               f"Only the first is here. The other{more} isn't." + (f" {len(now) - 1:,} more stand twice like that: {', '.join(online.shown_name(x[0].name, 40) for x in now[1:5])}." if len(now) > 1 else ""),
               "Is that one government with a part in another county? Then our number is too low.", 5.4, (measure,) if measure else (), "Add the two parts up: give both numbers the same place, with \"adds\": true.")


def theirs_or(row, column):
    return row.numbers.get(column) or float(row.values.get(column, 0))


def _apart(record, book):
    """The lowest and the highest among places of one kind. A number that sits on the wrong place shows there."""
    s, best = record.s, []
    names = defaultdict(set)
    for r in book.rows:
        if r.place:
            names[r.place, r.period].add(r.name)
    for (measure, kind), periods in record.held.items():
        unit = _of(s, measure).get("unit")
        if kind in ("names", "state", "") or not record.many or not periods:
            continue
        period = max(periods)
        rate = _is_rate(s, measure)
        those = [(float(r["value"]), r["place"]) for r in s.figures if (r["measure"], r["period"], r["category"]) == (measure, period, "") and _kind(r["place"]) == kind]
        if rate:
            ranked = sorted((v, id) for v, id in those if v > 0)
        elif unit in ("usd", "people", "students", "offenses", "fte", "count", "households"):
            ranked = sorted((v / registry.place(id).population, id) for v, id in those if v > 0 and (registry.place(id).population or 0) >= SMALL)
        else:
            continue
        if len(ranked) < 30:
            continue
        middle = ranked[len(ranked) // 2][0]
        low, high = _edge(ranked, middle), _edge(ranked[::-1], middle)
        for end, those in (("lowest", low), ("highest", high)):
            if those:
                best.append((_apartness(ranked, those[0][0]), end, measure, kind, period, rate, middle, len(ranked), those))
    if not best:
        return
    noted = {(n.get("place"), n.get("period")) for n in s.notes}
    best = [(*b[:8], [e for e in b[8] if (e[1], b[4]) not in noted]) for b in best if (b[8][0][1], b[4]) not in noted]
    shown = set()
    for far, end, measure, kind, period, rate, middle, count, those in sorted(best, key=lambda b: (-b[0], b[1], b[2])):
        if kind in shown or len(shown) == 3:
            continue
        shown.add(kind)
        unit = _of(s, measure).get("unit") if rate else "usd" if _of(s, measure).get("unit") == "usd" else ""
        value, id, _ = those[0]
        called = sorted(names.get((id, period), ()))
        show = lambda v: _exact(v if rate or unit else v * 1000, unit)
        yield Fact("apart", f"\"{record.label(measure)}\"{'' if rate else ' for each resident' if unit == 'usd' else ' for each 1,000 residents'}, {count:,} {KINDS.get(kind, 'places')} in {period}: the middle is {show(middle)}, and the {end} is {_place(id)}, {show(value)}."
                   + (f" The file's row for it says \"{called[0]}\"." if called and alike(id, called[0]) < 1 else "") + (f" Next: {', '.join(f'{_place(i)}, {show(v)}' for v, i, _ in those[1:3])}." if those[1:] else ""),
                   "Is that the right row for this place? If the number is right, do our words or a note say why it is so far off?", 3.6 + min(1.4, far / 10), (measure,),
                   "Open its row. A number that sits on the wrong place shows here first. If it is right, say why in a note.")


def _apartness(ranked, value) -> float:
    """How many times further from the middle than the usual place of this kind, on a scale of times and not of dollars."""
    logs = [math.log(v) for v, _ in ranked]
    middle = sorted(logs)[len(logs) // 2]
    usual = sorted(abs(x - middle) for x in logs)[len(logs) // 2]
    return abs(math.log(value) - middle) / (usual or 0.01)


def _edge(ranked, middle):
    """Those at this end that stand clearly apart from the rest: (value, place, how many times the middle). A thousandth of the middle is a remainder, and nobody's number."""
    ranked = [(v, id) for v, id in ranked if v > middle / 1000]
    far = lambda v: max(v / middle, middle / v) if middle and v else 0
    end = [(v, id, far(v)) for v, id in ranked[:3]]
    after = far(ranked[3][0])
    return [e for e in end if e[2] > 1.25 * after][:3] if end and end[0][2] >= 3 and end[0][2] > 1.25 * after else []


def _is_rate(s, measure) -> bool:
    """Is it already for each person, or a share? Then dividing it again or adding it up means nothing."""
    about = _of(s, measure)
    unit, label, means = about.get("unit"), str(about.get("label")), str(about.get("definition"))
    if unit in records.CANNOT_ADD or re.search(r"\b(?:per|for each|on each|for every)\b", label, re.I):
        return True
    if unit in ("people", "students", "fte", "households"):          # "Average daily enrollment" is a number of pupils, and two districts have both together.
        return bool(re.search(r"\b(?:rate|target|score)\b", label, re.I))
    if re.search(r"\b(?:average|median|typical)\b" + r"|\b(?:rate|target|score)\b" * (unit != "usd"), label, re.I):
        return True
    # Value "divided by the state's equalization rate" is still an amount.
    return bool(re.match(r"(?:the )?(?:average|median|typical|usual)\b|[^.]*\bdivided by (?:the |its |their )?(?:average |total )?(?:number of |daily )?(?:students?|pupils?|enrollment|residents?|people|persons?|population|households?|members|jobs)\b", means, re.I))


def _kind(id):
    place = registry.place(id)
    return place.kind if place else ""


def _exact(value, unit):
    return f"${value:,.0f}" if unit == "usd" and value >= 10 else f"${value:,.2f}" if unit == "usd" else f"{value:,.4g}" + "%" * (unit == "percent")


def _same(record):
    """Two places with one number, to the last digit."""
    s, by = record.s, defaultdict(list)
    if not record.many:
        return
    for r in s.figures:
        if not r["category"] and r["place"] != s.place and len(re.sub(r"\D", "", r["value"]).strip("0")) >= 5:
            by[r["measure"], r["period"], r["value"]].append(r["place"])
    size = defaultdict(list)
    for (measure, period, value), ids in by.items():
        size[measure, period].append(abs(float(value)))
    def chance(k):      # How many pairs like this would stand here by accident?
        value = abs(float(k[2]))
        near = sum(0.8 * value < v < 1.25 * value for v in size[k[0], k[1]])
        return near * near / (0.9 * value * 10 ** len(k[2].partition(".")[2].rstrip("0")))
    twins = sorted((k, ids) for k, ids in by.items() if len(set(ids)) > 1 and chance(k) < 0.02)
    if twins and len(twins) <= 12:
        (measure, period, value), ids = max(twins, key=lambda t: (t[0][1], len(t[0][2]), t[0]))
        yield Fact("same", f"{' and '.join(_place(i) for i in ids[:3])} have the same \"{record.label(measure)}\" for {period}, to the last digit: {proof.money(value, 'usd' if _of(s, measure).get('unit') == 'usd' else '')}."
                   + (f" {len(twins) - 1:,} more pairs are like that." if len(twins) > 1 else ""), "Can both be right, or does one carry the other's number?", 5, (measure,), "Read both rows again.")


NAME = re.compile(r"((?:[A-Z][\w'’-]+|St\.)(?: (?:(?:of|the|del?|la) ){0,2}[A-Z][\w'’-]+){0,5})(?: \(([^()]+)\))?")
GOES_ON = re.compile(r" (?:(?:and|or|but|in|on|at|by|as|to|for|from|of|with|which|that|who|is|are|was|were|has|have|had|not|did|does|didn['’]t|hasn['’]t|numbers|figures)\b|cit|count|town|village|school|district|spending|budget)|[^\w'’ -]| ?$| [A-Z(\d$]")
OF_KIND = {"cit": "city", "village": "city", "town": "town", "count": "county", "school": "school"}
HINT = {"school": r"schools?|districts?", "county": r"count(?:y|ies)", "city": r"cit(?:y|ies)|villages?|towns?", "town": r"towns?|townships?", "district": r"districts?|librar(?:y|ies)"}


def _named(record):
    """A name that our words say is left out, and that is here all the same, or that two places have."""
    s = record.s
    state = s.place.partition("/")[0]
    if not record.many or state not in registry.states():
        return
    held = defaultdict(list)
    for r in s.figures:
        held[r["place"]].append(r)
    world, kinds = match._places(state), {k for _, k in record.held} & set(match.KINDS)
    hint = {**HINT, "city": HINT["city"].replace("|towns?", "")} if any(p.kind == "town" for p in world.of.values()) else HINT
    labels = {m: {_stem(w) for w in match._tokens(str(_of(s, m).get("label")).split(",")[0]) if len(w) > 3} for m in s.measures}
    told = set()
    for sentence in re.split(r"(?<=[.;]) ", str(s.meta.get(OUT) or "")):
        if re.search(r"\b(?:19|20)\d\d\b", sentence):      # Out for one year isn't out.
            continue
        words = {_stem(w) for w in match._tokens(sentence)}
        about = {m for m, mine in labels.items() if mine & words} if len(labels) > 1 else set()
        about = about if len(about) < len(labels) else set()
        wanted = [k for k in sorted(kinds) if re.search(rf"\b(?:{hint[k]})\b", sentence, re.I)] or sorted(kinds)
        for m in NAME.finditer(sentence):
            (name, where), before, after = (m[1], m[2] or ""), sentence[:m.start()], re.sub(r"^ \d+[A-Z]?\b", "", sentence[m.end():])
            if before.endswith((" in ", " in the ")) or not GOES_ON.match(after) or name == registry.place(state).name:      # "$41.1 million of it in Kalamazoo" leaves nobody out, and Cook County forest preserves aren't Cook County.
                continue
            where = where or (re.match(r" in ((?:[A-Z][\w.'’-]+ )+County)\b", after) or ["", ""])[1]
            beside = re.search(r"\b(cit|count|town|village)\w* of $", before, re.I) or re.match(r" (cit|count|town|village|school)", after)
            mine = [OF_KIND[beside[1].lower()]] if beside and OF_KIND[beside[1].lower()] in kinds else wanted
            tokens = match._tokens(name)
            if (name, *mine) in told or all(w in match.DOES or any(w in said for said in match.SAYS_KIND.values()) for w in tokens) or not any(len(w) > 3 for w in tokens):
                continue
            told.add((name, *mine))      # "Paso Robles city" is missing in one sentence, and "Paso Robles schools" in the next.
            county = world.county(where)
            fits = {k: {id for id in world.by_name.get((k, "".join(match._core(tokens, k))), ()) if not county or county in world.is_in[id]} for k in mine}
            fits = {k: {id for id in ids if registry.place(id).name.lower().startswith(name.lower())} or ids for k, ids in fits.items()}      # Lakewood City School District isn't Lakewood Local.
            if any(ids and not any(held.get(id) and (not about or any(r["measure"] in about for r in held[id])) for id in ids) for ids in fits.values()):
                continue      # The city is missing, as our words say, and its school district isn't.
            for kind, exact in fits.items():
                rows = {id: [r for r in held.get(id, ()) if not about or r["measure"] in about] for id in exact}
                here, away = sorted(i for i in exact if rows[i]), sorted(i for i in exact if not rows[i])
                if not here:
                    continue
                newest = max(rows[here[0]], key=lambda r: (not r["category"], r["period"]))
                example = f"{len(rows[here[0]]):,} number{'s' * (len(rows[here[0]]) != 1)} for {_place(here[0])}, such as {_show(Decimal(newest['value']), newest.get('unit'))} for {newest['period']}"
                if len(exact) == 1:
                    yield Fact("named", f"Our words say \"{name}\" is left out, and the record has {example}.", "Which is right?", 5.6, (), "Take the numbers out, or the name.")
                elif away:
                    yield Fact("named", f"\"{name}\" in our words about what is missing fits {len(exact)} places. {_place(away[0])} is missing. {_place(here[0])} isn't: the record has {example}.",
                               "Would a neighbor of the second one think that theirs is missing?", 4.9, (), "Write the whole name.")


def _phrases(s) -> dict:
    """What our words say is out, as a file would write it: quoted words, and an item of the list that is nothing but two or three plain words, such as road districts."""
    text = str(s.meta.get(OUT) or "")
    found = dict.fromkeys(p.lower() for p in re.findall(r"[\"“]([^\"”]{4,40})[\"”]", text))
    for item in re.split(r"[.,;:]| and | or ", text):
        words = item.strip().split()
        if 2 <= len(words) <= 3 and all(re.fullmatch(r"[A-Za-z][a-z'’-]{3,}", w) for w in words) and all(w.islower() for w in words[1:]):
            found[item.strip().lower()] = None
    stem = lambda w: re.escape(re.sub(r"(?:ies|es|s)$", "", w))
    return {p: re.compile(r"\b" + r"\w{0,3}\W{1,3}".join(map(stem, p.split()))) for p in list(found)[:12]}


def _said_out(record, book):
    """Rows that are in, with the very words our record uses for what is out."""
    everybody = len({r.place for r in book.rows if r.place})
    for phrase, places in sorted(book.said.items(), key=lambda x: (-len(x[1]), x[0])):
        if 0 < len(places) <= max(3, everybody / 5):
            id, (_, example) = sorted(places.items(), key=lambda x: (-x[1][0], x[0]))[0]
            yield Fact("out", f"Our words say \"{phrase}\" is left out. Rows of {len(places):,} place{'s' * (len(places) != 1)} that are here say it, such as \"{online.shown_name(example, 70)}\" of {_place(id)}.",
                       "Are those counted in our numbers?", 4.7, (), "Take those rows out, or say in \"leaves_out\" what is really out.")
            return


PLAIN = re.compile(r"\b(?:amount|value|column)\b|total|\bnet\b|\bsum\b|\bpercent|%|\brate\b|\bper\b|\bbalance\b|\bcount\b|\bid\b|\bcode\b|\bnumber\b|\byear\b|\bzip\b|\bpopulation\b|\bphone\b", re.I)


def _inside(record, book):
    """The largest lines that a whole is made of, when none of our words name them."""
    s = record.s
    said = {_stem(w) for w in match._tokens(" ".join([_said(s), *(f"{m.get('label')} {m.get('definition')}" for m in s.measures.values()), *{r["category"] for r in s.figures if r["category"]}]))}
    for measure in [m for m in s.measures if _of(s, m).get("unit") == "usd" and not _is_rate(s, m)][:3]:
        rows = [r for r in book.rows if r.place and measure in r.values and r.values[measure] > 0]
        if len(rows) < 20:
            continue
        period = max(r.period for r in rows)
        rows = [r for r in rows if r.period == period]
        whole, sums = float(sum(r.values[measure] for r in rows)), {}
        for column in book.between.get(measure, ()):
            held = [(r.numbers[column], float(r.values[measure])) for r in rows if column in r.numbers]
            if len(held) >= 20 and sum(-1 <= n <= v * 1.001 for n, v in held) >= 0.97 * len(held):
                sums[column] = sum(n for n, _ in held)
        for key, others in book.lines.items():
            ids, all_ = book.taken.get(key, (set(), Decimal(0)))
            if len(others) > 5 and 0.9 * whole < float(all_) < 10 * whole:      # The same lines for several years.
                for line, (who, total) in others.items():
                    sums.setdefault(line, float(total) * whole / float(all_))
        new = [(c, v) for c, v in sorted(sums.items(), key=lambda x: (-x[1], x[0])) if 0.02 * whole < v < 0.9 * whole and not PLAIN.search(_apart_words(c)) and re.search(r"[^\W\d_]{4}", c) and not _told(_apart_words(c), said)]
        if new:
            yield Fact("inside", f"The official file prints lines inside \"{record.label(measure)}\" that our words don't name. For the places here in {period}: "
                       + "; ".join(f"\"{online.shown_name(c, 60)}\", {_show(v, 'usd')}" for c, v in new[:4]) + f", of {_show(whole, 'usd')}.",
                       "Would a neighbor expect that money in this number?", 3.4, (measure,), "Name the largest in the definition, or split it into its own category.")
            return


def _beside(record, book):
    """A line that stands right between the ones the record takes, such as one for a police and fire department together."""
    s, said, best = record.s, {_stem(w) for w in match._tokens(_said(record.s))}, None
    money = {m for m in s.measures if _of(s, m).get("unit") == "usd" and not _is_rate(s, m)}
    whole = {(r["measure"], r["place"], r["period"]): abs(float(r["value"])) for r in s.figures if r["measure"] in money and not r["category"]}
    size = Counter()
    for (measure, _, _), v in whole.items():
        size[measure] += v
    for (column, line), held in book.each.items():
        label = book.labels.get((column, line), line)
        beside = {book.whose.get((column, x)) for x in _neighbors(book, column, line)} & money if held else set()
        if not beside or PLAIN.search(_apart_words(label)) or _told(label, said) or sum(held.values()) > 2 * max(size[m] for m in beside):
            continue
        newest = max(p for _, p in held)
        gone = {id: max(whole.get((m, id, p), 0) for m in beside) for (id, p), v in held.items() if p == newest and v > 10_000 and any(whole.get((m, id, p), 99) <= 10 for m in beside)}
        lost = sum(held[id, newest] for id in gone)
        if (len(gone) > 2 or len(beside) > 1 and sum(held.values()) > 0.05 * max(size[m] for m in beside)) and (best is None or (lost, sum(held.values())) > best[0]):
            best = (lost, sum(held.values())), label, held, newest, gone, beside
    if not best:
        return
    _, label, held, newest, gone, beside = best
    says = f"Beside the lines that the record takes, the official file has \"{online.shown_name(label, 70)}\": {_show(sum(v for (_, p), v in held.items() if p == newest), 'usd')} for {sum(p == newest for _, p in held):,} places here in {newest}. Our words don't name it."
    if gone:
        id = max(gone, key=lambda i: (held[i, newest], i))
        nothing = " and ".join(f"\"{record.label(m)}\"" for m in sorted(beside) if whole.get((m, id, newest), 99) <= 10)
        says += f" {_place(id)} has {_show(held[id, newest], 'usd')} there, and next to nothing for {nothing} here." + f" {len(gone) - 1:,} more are like that." * (len(gone) > 1)
    yield Fact("beside", says, "Would a neighbor think that money isn't spent?", 5.7 if gone else 3.3, (), "Add that line to the record, or say in the definition where it stands.")


def _crooked(record, book):
    """A total that stands in no usual relation to the other lines of the same place."""
    s, best = record.s, None
    by, everybody = defaultdict(dict), Counter()
    for (column, _), held in book.each.items():
        everybody[column] = max(everybody[column], len(held))
    for (column, line), held in book.each.items():
        for who, v in held.items() if len(held) > 0.5 * everybody[column] else ():
            by[column, who][line] = v
    wholes = defaultdict(dict)
    for r in s.figures:
        if not r["category"] and _of(s, r["measure"]).get("unit") == "usd" and float(r["value"]) > 0:
            wholes[r["measure"]][r["place"], r["period"]] = float(r["value"])
    sums = defaultdict(dict)
    for (column, who), lines in by.items():
        if len(lines) > 3 and sum(lines.values()) > 0:
            sums[column][who] = sum(lines.values())
    for column, theirs in sorted(sums.items()):
        for measure, held in wholes.items():
            ratios = [(held[who] / whole, who) for who, whole in theirs.items() if who in held]
            if len(ratios) < 40:
                continue
            middle = sorted(x for x, _ in ratios)[len(ratios) // 2]
            off = sorted(((abs(math.log(x / middle)), who, x) for x, who in ratios), key=lambda o: (-o[0], o[1]))
            usual = off[len(off) // 20][0]      # Nineteen in twenty are closer than this.
            if off[0][0] > max(0.35, 2.5 * usual) and usual < 0.25 and (best is None or off[0][0] / (usual or 0.01) > best[0]):
                best = off[0][0] / (usual or 0.01), measure, off, usual, middle, held
    if best:
        _, measure, off, usual, middle, held = best
        far, who, ratio = off[0]
        yield Fact("crooked", f"\"{record.label(measure)}\" of {_place(who[0])} for {who[1]}, {_show(held[who], 'usd')}, doesn't fit its own lines in the official file. By the way the others add up, its lines make about {_show(held[who] * middle / ratio, 'usd')}. "
                   f"19 in 20 are within {100 * (math.exp(usual) - 1):.0f}%, and this one is {100 * abs(ratio / middle - 1):.0f}% off.", "Do our words warn about it?", 5.3, (measure,), "Look at its rows. If the publisher prints it that way, say so in a note.")


def _tiny(record, book):
    """A dollar where millions stand elsewhere, and a number below zero where the others aren't. Some publishers write 1 for "see another line"."""
    s, noted = record.s, {(n.get("place"), n.get("period")) for n in record.s.notes}
    by, tiny, below, count = defaultdict(dict), [], [], Counter()
    for r in s.figures:
        if r["category"] or _of(s, r["measure"]).get("unit") != "usd" or _is_rate(s, r["measure"]):
            continue
        value = float(r["value"])
        by[r["place"], r["measure"]][r["period"]] = value
        count[r["measure"]] += 1
        if (r["place"], r["period"]) not in noted:
            tiny += [r] if 0 < value <= 10 else []
            below += [r] if value < 0 else []
    for (place, measure), held in by.items():
        most = max(held.values())
        tiny += [{"place": place, "measure": measure, "period": p, "value": str(v)} for p, v in held.items() if 10 < v < most / 1000 and (place, p) not in noted]
    if tiny:
        most = lambda r: max(by[r["place"], r["measure"]].values())
        first = sorted(tiny, key=lambda r: (-most(r), r["place"], r["period"]))[:3]
        yield Fact("tiny", f"{len(tiny):,} number{'s are' if len(tiny) != 1 else ' is'} next to nothing: " + "; ".join(f"{_place(r['place'])}, \"{record.label(r['measure'])}\", {_exact(float(r['value']), 'usd')} for {r['period']}" + (f" and {_show(most(r), 'usd')} in another year" if most(r) > 1000 else "") for r in first) + ".",
                   "Is that what was spent, or a sign for something else?", 4.6, tuple({r["measure"] for r in first}), "Look at the row. If the publisher means something else by it, take it out or add a note.")
    odd = [r for r in below if sum(b["measure"] == r["measure"] for b in below) <= max(1, 0.02 * count[r["measure"]]) and count[r["measure"]] >= 20]
    if odd:
        first = sorted(odd, key=lambda r: (float(r["value"]), r["place"]))[0]
        yield Fact("below", f"{len(odd):,} number{'s are' if len(odd) != 1 else ' is'} below zero with no note, where nearly all others aren't, such as {_place(first['place'])}, \"{record.label(first['measure'])}\", {_show(float(first['value']), 'usd')} for {first['period']}.",
                   "Would a neighbor know what that means?", 4.2, (first["measure"],), "Say in a note what the publisher means by it.")


def _covered(record, book):
    """A column that says for how many months somebody reported."""
    for column, counts in sorted(book.dates.items()):
        if not MONTHS.search(_apart_words(column)) or re.search(r"\bmonths?\b", _said(record.s), re.I):
            continue
        months = {k: n for k, n in counts.items() if re.fullmatch(r"\d{1,2}(?:\.0)?", k)}
        most = max(map(float, months), default=0)
        less = sum(n for k, n in months.items() if float(k) < most)
        if less and sum(months.values()) > 10:
            yield Fact("months", f"The official file has a column \"{online.shown_name(column, 40)}\", and our words don't use it. {less:,} of the places here have less than {most:.0f} there.",
                       "Would a neighbor take part of a year for a whole one?", 5, (), "Say in \"covers\" what counts as a full year, and leave out or note the others.")
            return


def _lopsided(record, book):
    """One kind of place that is mostly missing, while the rest is mostly here."""
    newest = max((x.period for x in book.rows), default="")
    rows = [r for r in book.rows if r.period == newest]
    here = sum(bool(r.place) for r in rows)
    if len(rows) < 60 or here < 0.5 * len(rows):
        return
    said = {_stem(w) for w in match._tokens(_said(record.s))}
    for column in sorted({c for r in rows[:200] for c in r.texts if KIND.search(_apart_words(c))}):
        seen, all_ = Counter(), Counter()
        for r in rows:
            all_[r.texts.get(column, "")] += 1
            seen[r.texts.get(column, "")] += bool(r.place)
        thin = [(all_[k] - seen[k], k) for k in all_ if k and all_[k] >= 20 and seen[k] < 0.4 * all_[k] and not _told(k, said)]
        if thin and 1 < len(all_) <= 20:
            _, k = max(thin)
            yield Fact("lopsided", f"By the file's own \"{online.shown_name(column, 40)}\", {seen[k]:,} of {all_[k]:,} \"{online.shown_name(k, 50)}\" are here, and {here - seen[k]:,} of the {len(rows) - all_[k]:,} others.",
                       "Do our words say that this kind is mostly missing?", 4.4, (), "Say it in \"leaves_out\", with both numbers.")
            return


def _hidden(record, book):
    """Marks where a number should be."""
    best = None
    for measure, periods in book.marks.items():
        seen = Counter(_mark(m) for held in periods.values() for m in held.values())
        limits = sum(n for m, n in seen.items() if re.match(r"[<>≤≥]|.*\b(?:or (?:more|less|fewer)|at least|under|over)\b", m))
        if sum(seen.values()) > 2 and (best is None or (limits > 0, sum(seen.values())) > best[0]):
            best = (limits > 0, sum(seen.values())), measure, periods, seen, limits
    if not best:
        return
    _, measure, periods, seen, limits = best
    from engine import tally
    shown = ", ".join(f"{'a blank' if m == '' else chr(34) + m + chr(34)} {n:,} times" for m, n in seen.most_common(3))
    yield Fact("hidden", f"In the publisher's file, \"{record.label(measure)}\" has no number for some: {tally._runs(sorted((p, len(held)) for p, held in periods.items()))}. It prints {shown}." + f" {limits:,} of them give only a limit." * bool(limits),
               "Do our words say that some are hidden, and that missing isn't zero?", 2.6 + (limits > 0), (measure,), "Say in \"leaves_out\" what the publisher hides.")


def _mark(text):
    text = online.shown_name(text, 24) if not re.match(r"[<>≤≥*-]", text) else check.HIDDEN.sub("", text)[:12]
    return re.sub(r"\d+(?:\.\d+)?", "95" if "9" in text else "5", text) if re.match(r"[<>≤≥]", text) else text


def _second(record, book):
    """Another set of rows for the same places, which the record filters out."""
    for (key, taken), others in sorted(book.lines.items()):
        ids = book.taken.get((key, taken), (set(), 0))[0]
        left = sorted(((len(who & ids), other) for other, (who, _) in others.items() if (key, other) not in book.taken), reverse=True)
        if left and ids and left[0][0] >= 0.3 * len(ids) and len(others) <= 5:
            both, other = left[0]
            plain = re.search(r"adjust|calc|method|version|status|basis|prelim|final|weight|cohort|account(?!s)|federal|state", f"{key} {taken} {other}", re.I)
            yield Fact("second", f"The file has other rows for the same places. The record takes those where \"{online.shown_name(key)}\" is \"{online.shown_name(taken)}\". {both:,} of {len(ids):,} also have one where it is \"{online.shown_name(other) or 'blank'}\".",
                       "Do our words say which set this is, and how the other differs?", 4.5 if plain else 1.5, (), "Say in the definition which set of rows this is.")
            return


def _dates(record, book, file):
    """A column of days in the file that our words don't use: the end of each year, or when a row was last touched."""
    s, said = record.s, _said(record.s)
    seen = {c: n for c, n in book.dates.items()}
    replayed = {str(x.get("doc")) for x in online._replays(s.proof)}
    names = {}
    for doc in [str(d.get("id")) for d in s.proof.get("documents") or [] if isinstance(d, dict) and str(d.get("id")) not in replayed][:4]:
        path = file(doc)
        try:
            for column, (counts, first) in _day_columns(path, record).items() if path else ():
                seen.setdefault(column, counts)
                names.update({(column, day): name for day, name in first.items()})
        except (documents.CannotRead, documents.NotThere, ValueError, KeyError, IndexError):
            continue
    for column, counts in sorted(seen.items()):
        counts = Counter({k: n for k, n in counts.items() if k and k.upper() != "NULL"})
        total, heading = sum(counts.values()), _apart_words(column)
        if total < 10 or len(counts) < 2:
            continue
        if YEAR_END.search(heading):
            usual, most = counts.most_common(1)[0]
            odd = total - most
            if odd >= 3 and most > total / 3:
                other = Counter({k: n for k, n in counts.items() if k != usual}).most_common(1)[0][0]
                name = names.get((column, other), "")
                yield Fact("days", f"The official file has a column \"{online.shown_name(column, 40)}\". {most:,} say {usual}, and {odd:,} say something else, most often {other}" + (f", the largest of them \"{name}\"" if name and not privacy.text_problem(name) else "") + ".",
                           "Do our words say whose years end on another day? A \"2025\" can be mostly 2024.", 3.6 if re.search(r"other (?:days|dates)|closing", said, re.I) else 4.3, (), "Say in \"covers\" which day the years end, and who differs.")
        elif TOUCHED.search(heading):
            years = Counter()
            for k, n in counts.items():
                if re.fullmatch(r"(?:19|20)\d\d", k):
                    years[int(k)] += n
            if years and sum(years.values()) > total / 2:
                newest = max(years)
                old = sum(n for y, n in years.items() if y <= newest - 3)
                year = max((y for y in years if y <= newest - 3), key=lambda y: years[y], default=0)
                if old >= max(5, 0.05 * total) and str(year) not in said:
                    yield Fact("days", f"The official file has a column \"{online.shown_name(column, 40)}\", and our words don't use it. {old:,} of {total:,} rows say {newest - 3} or earlier, {years[year]:,} of them {year}. The newest say {newest}.",
                               "Do our words say how old some of this is?", 4.3, (), "Say in \"covers\" how old the oldest rows are.")


def _day_columns(path, record) -> dict:
    """The same for a document that no table of the proof reads: column -> (what it says, the largest place for each)."""
    kind, found = documents.kind(path), {}
    sheets = list(documents.sheets(path))[:3] if kind == "xlsx" else [""] if kind in ("text", "json") else []
    size, names = defaultdict(float), {}
    for r in record.s.figures:
        if not r["category"] and r["value"]:
            name = names[r["place"]] if r["place"] in names else names.setdefault(r["place"], " ".join(match._tokens(_place(r["place"]))))
            size[name] = max(size[name], float(r["value"]))
    for sheet in sheets:
        at, first = match._headed(path, {"sheet": sheet} if sheet else {})
        columns = [c for c in (first[0] if first else {}) if c and (YEAR_END.search(_apart_words(c)) or TOUCHED.search(_apart_words(c)))]
        if not columns:
            continue
        most = {}
        for row in documents.table(path, {"header_row": at, **({"sheet": sheet} if sheet else {})}):
            name = next((str(v) for c, v in row.items() if c and re.search(r"[^\W\d_]{3}", str(v))), "")
            weight = size.get(" ".join(match._tokens(name)), 0)
            for c in columns:
                day = _day(str(row.get(c, "")).strip())
                counts, first_ = found.setdefault(c, (Counter(), {}))
                counts[day] += 1
                if weight > most.get((c, day), -1):
                    most[c, day], first_[day] = weight, online.shown_name(name)
    return found


def _total(record, file):
    """The publisher's own total, in the same table as one the proof points to, beside what the record adds up to."""
    s = record.s
    for t in s.proof.get("totals") or []:
        about = t.get("adds_up") if isinstance(t, dict) else None
        cell = re.fullmatch(r"([A-Z]{1,3})\d+", str(t.get("cell") or "")) if isinstance(about, dict) else None
        path = file(str(t.get("doc"))) if cell and _of(s, about.get("measure")).get("unit") == "usd" else None
        if not path or not record.many or about.get("category") not in (None, "", "*") or about.get("place") != "*":
            continue
        ours = sum((Decimal(r["value"]) for r in s.figures if (r["measure"], r["period"], r["category"]) == (about["measure"], str(about.get("period")), "") and r["place"] != s.place), Decimal(0))
        try:
            rows = [(c.get("A", "") or c.get("B", ""), online._loose(c.get(cell[1], ""))) for _, c in documents._rows(path, str(t.get("sheet") or ""))]
        except (documents.CannotRead, documents.NotThere):
            continue
        whole = max((v for name, v in rows if v is not None and v.is_finite() and re.match(r"\W*(?:grand |state ?wide )?totals?\b", str(name), re.I)), default=None)
        if whole is None or ours <= 0 or not Decimal("1.005") * ours < whole * proof.scale(t.get("times", 1)) < 5 * ours:
            continue
        gap = whole * proof.scale(t.get("times", 1)) - ours
        told = [a for a in _amounts(str(s.meta.get(OUT))) if abs(a - gap) < gap / 20]
        if told:
            return
        wrong = next((a for a in _amounts(str(s.meta.get(OUT))) if gap / 5 < a < gap * 5), None)
        yield Fact("total", f"The official table prints a total of {_show(whole * proof.scale(t.get('times', 1)), 'usd')} for {about.get('period')}, and the record adds up to {_show(ours, 'usd')}. That is {_show(gap, 'usd')} less."
                   + (f" Our words say {_show(wrong, 'usd')}." if wrong else ""), "Do our words say how much is missing, and what?", 5.2 if wrong else 4, (about["measure"],), "Give the difference in \"leaves_out\", and name its largest part.")
        return
