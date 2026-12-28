"""Every number beside the document that prints it.

"replay" compares a whole official file. A record without one had a few numbers looked up, and nobody saw the others: in one test two neighboring lines were
swapped, one number came out of the next column, and two people had each other's dates. No reader was shown any of the three. So the printed table is read here
the way a person reads it: the line by its name, the column by the numbers of ours that stand in it, and then each number where the two meet.

A number counts as compared only when its line is known by something else than the number itself: its name, or our other numbers in that line."""
from __future__ import annotations

import json
import re
import subprocess
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation
from difflib import SequenceMatcher
from functools import lru_cache
from itertools import groupby
from pathlib import Path

from engine import counts, documents, entries, match, online, proof, records, registry

PAGES, FIGURES = 400, 60_000        # The most of either that are gone through.
RARE = 12                           # A number that stands more often than this on one page says nothing about its line or its column.
CELL = re.compile(r"\(?[-−]?\$? ?\(?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?\)?%?\*?|[-–—]")
PARENS = re.compile(r"\(([^()]*[^\W\d_]{3}[^()]*)\)")
WAYS = (("place", "category"), ("place",), ("place", "period"), ("place", "measure", "category"))      # What one line of a table can be about. Its columns are about the rest.
PLAIN = {"fund", "funds", "other", "department", "office", "services", "total", "and", "of", "the", "general", "city", "county"}      # A line called "Other" names nothing.
ALL = ("place", "measure", "category", "period")


@dataclass
class Line:
    n: int | str
    label: str                      # its words
    above: str                      # the words of the line or two above it that have no number
    cells: dict = field(default_factory=dict)       # column -> Decimal


@dataclass
class Other:
    """A number of ours where the document has another one."""
    row: dict
    says: str                       # the document's words for that line
    value: Decimal                  # and its number
    where: str                      # the page or the sheet
    support: int                    # how many lines speak for its column
    sure: bool                      # ours stands right beside it, or our other numbers stand in that line. Otherwise ours may be worked out from several lines
    stands: str = ""                # where ours stands instead, when it stands right beside it


@dataclass
class Found:
    same: dict = field(default_factory=dict)        # the key of each figure that was compared and is the same -> how many lines speak for its column
    other: dict = field(default_factory=dict)       # key -> Other
    ways: Counter = field(default_factory=Counter)  # (document, one of WAYS) -> on how many pages it explained the most
    once: dict = field(default_factory=lambda: defaultdict(lambda: defaultdict(set)))      # (measure, category) -> what the line is called -> the keys of numbers that stand there, known by nothing else yet


def key(r) -> tuple:
    return r["place"], r["measure"], r["category"], r["period"]


def tables(s, file, done=frozenset()) -> Found:
    """`file` gives the path of a document on this computer, or None. `done` are the figures that were compared already."""
    found, by = Found(), defaultdict(list)
    docs = [str(d.get("id")) for d in s.proof.get("documents") or [] if isinstance(d, dict)]
    left = [r for r in s.figures if key(r) not in done]
    if len(left) > FIGURES:
        return found
    for r in left:
        by[r["doc"] or (docs[0] if len(docs) == 1 else "")].append(r)
    spots = defaultdict(list)
    for c in [*(s.proof.get("checks") or []), *(s.proof.get("totals") or [])]:
        if isinstance(c, dict):
            spots[str(c.get("doc"))].append(c)
    names = _names(s)
    for turn in range(2):       # What a line is called in one book is what it is called in the next.
        for doc, rows in sorted(by.items()):
            path = file(doc) if spots.get(doc) else None
            for where, lines in _pages(path, spots[doc], rows) if path else ():
                _page(s, doc, rows, lines, where, _times(spots[doc], rows), names, _pointed(spots[doc]), found)
    for k, lines in found.once.items():      # Four books, and in each our number stands in the line of the same name.
        taken = {name for other, called in names.items() if other != k and other[0] == k[0] for name in called}
        for label, keys in lines.items():
            if len({period for *_, period in keys}) > 1 and label not in taken and len(keys) == max(map(len, lines.values())):
                found.same.update({key: found.same.get(key, 1) for key in keys})
    for k in set(found.same) & set(found.other):       # Two tables of one document, and the one that more of our numbers stand in is ours.
        del (found.other if found.same[k] >= found.other[k].support else found.same)[k]
    return found


# Reading a table

def _pages(path, spots, rows):
    """The pages that the proof points to, and those with several of our numbers. (what to call it, its lines)"""
    try:
        if documents.kind(path) == "pdf":
            texts = _read_once(path, "", lambda: _texts(path))
            asked = {int(c["page"]) for c in spots if str(c.get("page") or "").isdigit()}
            ours = {f"{abs(Decimal(r['value'])).normalize():f}" for r in rows if len(re.sub(r"\D", "", r["value"]).strip("0")) > 2}
            likely = [n for n, text in enumerate(texts, 1) if len({m.replace(",", "") for m in re.findall(r"\d[\d,]*(?:\.\d*[1-9])?", text)} & ours) > 2]
            for n in sorted({*asked, *likely[:PAGES]}):
                if 0 < n <= len(texts):
                    yield f"page {n}", _read_once(path, n, lambda: _titled(_lines(texts[n - 1])))
        elif documents.kind(path) == "xlsx":
            for sheet in list(documents.sheets(path))[:PAGES]:
                yield f"the sheet {online.shown_name(sheet, 60)}", _read_once(path, sheet, lambda: _titled(_rows(path, sheet)))
    except (documents.CannotRead, documents.NotThere, OSError, subprocess.SubprocessError):
        return


_READ = {}      # (the file as it is, a page or a sheet) -> (what was read there, about how many letters it holds)
MOST_READ, LARGEST_READ = 100_000_000, 25_000_000


def _held(found) -> int:
    """About how many letters a list of pages or of lines holds. A stranger's document can have a page as long as a book, or a number of a thousand digits."""
    return sum(len(x) if isinstance(x, str) else 100 + len(x.label) + len(x.above) + sum(40 + len(v.as_tuple().digits) for v in x.cells.values()) for x in found)


def _read_once(path, what, read):
    """The pages of a document, or the lines of one page or sheet, read once while the file stays as it is. One check goes
    through each document twice, and turning a budget book into text takes a second. Nothing changes the lines afterwards.
    Only so much is held, by letters and not by pages: the oldest go first, and what is too large alone isn't held at all."""
    at = Path(path).stat()
    key = str(path), at.st_size, at.st_mtime_ns, what
    if key in _READ:
        return _READ[key][0]
    found = read()
    size = _held(found)
    if size <= LARGEST_READ:
        while _READ and size + sum(held for _, held in _READ.values()) > MOST_READ:
            del _READ[next(iter(_READ))]
        _READ[key] = found, size
    return found


def _pointed(spots) -> dict:
    found = defaultdict(set)
    for c in spots:
        about = c if c.get("measure") else c.get("adds_up") if isinstance(c.get("adds_up"), dict) else {}
        found[about.get("measure"), about.get("period")].add(f"page {c['page']}" if c.get("page") else f"the sheet {online.shown_name(c.get('sheet') or '', 60)}")
    return found


def _texts(path) -> list[str]:
    done = subprocess.run(["pdftotext", "-layout", "-enc", "UTF-8", str(path), "-"], capture_output=True, timeout=120) if documents.can_read_pdf() else None
    return done.stdout[:documents.BIGGEST_TEXT].decode("utf-8", "replace").split("\f") if done and not done.returncode else []


def _number(text):
    text = text.replace("−", "-").strip()
    if text in ("-", "–", "—"):
        return Decimal(0)
    try:
        value = Decimal(re.sub(r"[^\d.]", "", text))
    except InvalidOperation:
        return None
    return -value if text.startswith(("(", "-", "$(", "$-")) else value


def _lines(text) -> list[Line]:
    """A page as pdftotext lays it out. Columns are known by where their numbers end."""
    raw, ends = [], Counter()
    for n, line in enumerate(text.split("\n")):
        words, cells = [], []
        for piece in re.finditer(r"\S+(?: \S+)*", line):
            parts = list(CELL.finditer(piece[0]))
            if parts and not re.sub(r"[\s$()%*]", "", CELL.sub("", piece[0])):
                cells += [(piece.start() + p.end() - (p[0][-1] in ")%*"), _number(p[0])) for p in parts]
            else:
                words.append(piece[0])
        raw.append((n, " ".join(words), [c for c in cells if c[1] is not None]))
        ends.update(end for end, _ in cells)
    column, last = {}, None
    for end in sorted(ends):      # A number in parentheses can end one or two letters further right.
        column[end] = column[last] if last is not None and end - last <= 2 else end
        last = end
    lines, above = [], []
    for n, words, cells in raw:
        if cells:
            lines.append(Line(n, words, " ".join(above[-2:]), {column[end]: v for end, v in cells}))
            above = above if not words else []
        elif words:
            above.append(words)
        elif above and above[-1]:
            above.append("")
    return lines


def _rows(path, sheet) -> list[Line]:
    lines, above = [], []
    for n, cells in documents._sheet(path, sheet):
        numbers = {c: online._loose(v) for c, v in cells.items() if str(v).strip()}
        words = " ".join(str(v) for c, v in cells.items() if str(v).strip() and numbers.get(c) is None)
        numbers = {c: v for c, v in numbers.items() if v is not None and v.is_finite()}
        if numbers:
            lines.append(Line(n, words, " ".join(above[-2:]), numbers))
        elif words:
            above.append(words)
    return lines


def _as_shares(lines, digits) -> list[Line]:
    """A file can hold 93.442622951 or 0.0872 where a person writes 93.4% or 8.72%. The same line again, rounded, and as parts of a hundred."""
    more = []
    for times in (1, 100):
        for d in sorted(digits):
            step = Decimal(1).scaleb(-d)
            for line in lines:
                cells = {c: (v * times).quantize(step, ROUND_HALF_UP).normalize() for c, v in line.cells.items() if abs(v) < 10**6}
                if any(cells[c] != line.cells[c] for c in cells):
                    more.append(Line(f"{line.n} {times} {d}", line.label, line.above, cells))
    return more


def _titled(lines) -> list[Line]:
    """Some tables print a block for each place: its name, and then lines that are called the same in every block. The name is what those lines are about."""
    often = {label for label, n in Counter(online._squeeze(line.label) for line in lines).items() if n > 4 and label}
    title = ""
    for line in lines:
        if online._squeeze(line.label) in often:
            line.above = title or line.above
        elif line.label:
            title = line.label
    return lines


def _times(spots, rows) -> dict:
    said = {c.get("measure") or (c.get("adds_up") or {}).get("measure"): proof.scale(c.get("times", 1)) for c in spots if c.get("measure") or isinstance(c.get("adds_up"), dict)}
    usual = next(iter(said.values())) if len(set(said.values())) == 1 else Decimal(1)
    return {m: said.get(m, usual) for m in {r["measure"] for r in rows}}


# What a line can be called

def _names(s) -> dict:
    """(measure, category) -> the ways the document may say it: our own words, the document's in parentheses, and the words the proof gives.
    (measure, None) -> what a line of a place's block is called, when the proof gives the same words for many places."""
    names, near = defaultdict(set), defaultdict(set)
    for c in s.proof.get("checks") or []:
        if isinstance(c, dict) and c.get("near") and c.get("place"):
            near[c.get("measure"), online._squeeze(str(c["near"]))].add(c["place"])
    for (measure, words), places in near.items():
        if len(places) > 2:
            names[measure, None].add(words)
    for r in {(r["measure"], r["category"]): r for r in s.figures}.values():
        category = r["category"]
        for text in (category, PARENS.sub("", category), *PARENS.findall(category)) if category else (str(s.measures.get(r["measure"], {}).get("label") or ""),):
            names[r["measure"], category].add(online._squeeze(text))
    for c in s.proof.get("checks") or []:
        if isinstance(c, dict) and c.get("near") and (not c.get("place") or c["place"] == s.place):
            names[c.get("measure"), c.get("category") or ""].add(online._squeeze(str(c["near"])))
    return defaultdict(set, {k: {n for n in v if len(n) > 1} for k, v in names.items()})


def _fits(way, one, line, names, many) -> float:
    """How well a line's words name what `one` figure is about: 1 is its whole name, 0.6 is a line that has all of its words."""
    best = 1.0
    if many:
        place = registry.place(one["place"])
        core = _core(one["place"]) if place else frozenset()
        mine = lambda text: _tokens(text)
        lined, said = names.get((one["measure"], None)), online._squeeze(line.label)
        best = 1.0 if core and core <= mine(line.label) else (1.0 if lined and said in lined else 0.5 if lined else 0.9) if core and core <= mine(line.above) else 0.0
        if best < 0.9 or len(way) == 1 and not one["category"]:
            return best
    if "category" in way or "measure" in way:
        said, called = online._squeeze(line.label), names[one["measure"], one["category"]]
        if not one["category"] and "measure" not in way:
            return min(best, 1.0 if many else 0.6 if re.search(r"\b(?:total|all)\b", said) else 0.0)
        words = set(said.split())
        return min(best, 1.0 if said in called else 0.6 if any(set(c.split()) <= words or words and words <= set(c.split()) - PLAIN for c in called) else 0.0)
    if "period" in way:
        return min(best, 1.0 if _year(one["period"]) & _years(line) else 0.0)
    return best


@lru_cache(maxsize=60_000)
def _core(id) -> frozenset:
    return counts._words(id)


def _alone(id, text, where="", kinds=frozenset()) -> bool:
    """Can this line mean nobody else of the kinds that this record holds? "North Union" isn't Union, and New Jersey has six Washington Townships, so the county has to stand there, too."""
    place, words, core = registry.place(id), _tokens(text), _core(id)
    if not place or place.state not in registry.states():
        return True
    homes, over = set(place.counties or ()), _tokens(where)
    if homes and any(_core(c) <= over and not any(_core(c) == _core(h) for h in homes) for w in over for c in _by_word(place.state).get(w, ()) if registry.place(c).kind == "county"):
        return False        # A sheet about another county.
    others = [p for w in words for p in _by_word(place.state).get(w, ()) if p != id and _core(p) <= words and not _core(p) < core and registry.place(p).kind in (kinds or {place.kind})]
    others = [p for p in others if p not in homes and not any(_core(p) == _core(h) and _core(h) != core for h in homes)]
    if any(_core(p) != core for p in others):
        return False
    return not others or any(_core(h) <= over or _core(h) <= words - core for h in homes) and not any(homes & set(registry.place(p).counties or ()) or p in homes for p in others)


@lru_cache(maxsize=8)
def _by_word(state) -> dict:
    """The first word of each place's name in the alphabet -> those places, so that a line is only held against a few."""
    found = defaultdict(list)
    for p in registry.places(state).values():
        if p.active and _core(p.id):
            found[min(_core(p.id))].append(p.id)
    return found


def _year(period) -> set:
    return set(re.findall(r"(?:19|20)\d\d", period))


def _years(line) -> set:
    return set(re.findall(r"\b(?:19|20)\d\d\b", line.label)) | {str(int(v)) for v in line.cells.values() if 1900 < v < 2100 and v == v.to_integral_value()}


@lru_cache(maxsize=100_000)
def _tokens(text) -> frozenset:
    return frozenset(match._tokens(text))


# Comparing

def _page(s, doc, rows, lines, where, times, names, pointed, found):
    """Try each way a table can be laid out, and take the one that explains most of our numbers."""
    if not lines:
        return
    at, rates = defaultdict(list), {m for m, about in s.measures.items() if about.get("unit") in records.CANNOT_ADD}
    ours = {key(r): Decimal(r["value"]) / (1 if r["measure"] in rates else times[r["measure"]]) for r in rows}
    shares = {digits for r in rows if r["measure"] in rates for digits in (len(r["value"].partition(".")[2]),)}
    lines = [*lines, *_as_shares(lines, shares)] if shares else lines
    for line in lines:
        for column, value in line.cells.items():
            at[value].append((line, column))
    here = [r for r in rows if ours[key(r)] in at]
    if len(here) < 2:
        return
    if len({r["place"] for r in rows}) > 1:
        seen = {r["place"] for r in here if ours[key(r)]}
        rows = [r for r in rows if r["place"] in seen]
    many = len({r["place"] for r in s.figures}) > 1
    index = defaultdict(set)
    for line in lines:
        for w in {*_tokens(f"{line.label} {line.above}"), *online._squeeze(line.label).split(), *_years(line)}:
            index[w].add(line.n)
    # A book lays its tables out alike, so the way that worked on the last page goes first.
    best, enough = None, 0.6 * sum(bool(ours[key(r)]) for r in here if len(at[ours[key(r)]]) <= RARE)
    for way in sorted(WAYS, key=lambda w: -found.ways[doc, w]):
        laid = _laid(way, rows, here, lines, at, ours, names, many, index, where, rates)
        if best is None or (len(laid[0]) + len(laid[1]), len(laid[0])) > (len(best[0]) + len(best[1]), len(best[0])):      # It explains a number when it finds its place, also when another number stands there.
            best, won = laid, way
        if len(best[0]) > max(5, enough) and len(best[0]) > 4 * len(best[1]):
            break
    found.ways[doc, won] += 1
    same, other, called, once = best
    speaks = lambda k, support: support + 10_000 * (where in pointed.get((k[1], k[3]), ()))      # The page that the proof names for this number goes before any other.
    for k, support in same.items():
        found.same[k] = max(speaks(k, support), found.same.get(k, 0))
    for k, (label, figure) in once.items():
        found.once[k][label].add(figure)
    for k, line in called.items():      # The document's own words for it, for the next page and the next book.
        if line.label:
            names[k].add(online._squeeze(line.label))
    mine = {key(r): r for r in rows}
    for k, (line, value, support, sure, stands) in other.items():
        support = speaks(k, support)
        if k not in found.other or support > found.other[k].support:
            found.other[k] = Other(mine[k], online.shown_name(line.label or line.above, 80), value, where, support, sure, stands)


def _laid(way, rows, here, lines, at, ours, names, many, index, where, rates) -> tuple:
    """({figure that is the same: how many lines speak for its column}, {figure: (line, its number, how many speak for its column, whether that is sure, where ours stands)}, {(measure, category): line}, {(measure, category): (the only line that has its number, figure)})"""
    across = tuple(k for k in ALL if k not in way)
    of, to = lambda r: tuple(r[k] for k in way), lambda r: tuple(r[k] for k in across)
    votes = defaultdict(lambda: defaultdict(set))
    for r in here:
        spots = at[ours[key(r)]]
        for line, column in spots if ours[key(r)] and len(spots) <= RARE else ():
            votes[to(r)][column].add(of(r))
    by_n, by, near = {line.n: line for line in lines}, defaultdict(list), {}
    kinds = frozenset(registry.place(id).kind for id in {r["place"] for r in rows} if registry.place(id)) if many else frozenset()
    for r in rows:
        by[of(r)].append(r)
    whose = {} if many or "category" not in way else {n: {k for k, called in names.items() if online._squeeze(line.label) in called} for n, line in by_n.items()}
    for who, mine in by.items():
        one, about = mine[0], (mine[0]["measure"], mine[0]["category"])
        if many:
            words = _core(one["place"])
            some = set(index[min(words, key=lambda w: len(index[w]))]) if words else set()
        else:
            some = {n for w in {w for name in names[about] for w in name.split()[:1]} | (_year(one["period"]) if "period" in way else set()) for n in index[w]}
        near[who] = {n: _fits(way, one, by_n[n], names, many) for n in some}
    column = {}
    for turn in range(3):       # The columns by our rarest numbers, the lines by those columns and their names, and then the columns again by all numbers in those lines.
        column, lined = _columns(votes, across), {}
        for who, mine in by.items():
            mine = [r for r in mine if to(r) in column]
            if not mine:
                continue
            stands = {line.n for r in mine if ours[key(r)] and len(at.get(ours[key(r)], ())) <= RARE for line, c in at.get(ours[key(r)], ()) if c == column[to(r)][0]}
            # What speaks for a line: each number of ours that stands where it should. A 2 stands there by chance, and 4,623,703 doesn't.
            hits = {n: sum(_weight(ours[key(r)]) for r in mine if by_n[n].cells.get(column[to(r)][0]) == ours[key(r)]) for n in {*near[who], *stands}}
            fits = {n: near[who][n] if n in near[who] else _fits(way, mine[0], by_n[n], names, many) for n in hits}
            about = mine[0]["measure"], mine[0]["category"]
            n, sure = _pick(fits, hits, {n for n, these in whose.items() if these and about not in these}, many)
            lined[who] = n, sure, hits, stands, mine
        votes = defaultdict(lambda: defaultdict(set))
        for who, (n, _, _, _, _) in lined.items():
            for r in by[who] if n is not None else ():
                for c, value in by_n[n].cells.items():
                    if value == ours[key(r)] and value:
                        votes[to(r)][c].add(who)
    same, other, called, once = {}, {}, {}, {}
    fits_it = defaultdict(lambda: [0, 0])       # A column that fits two lines by chance fits few of the others.
    for n, _, _, _, mine in lined.values():
        for r in mine if n is not None else ():
            if column[to(r)][0] in by_n[n].cells:
                fits_it[to(r)][by_n[n].cells[column[to(r)][0]] == ours[key(r)]] += 1
    for who, (n, sure, hits, stands, mine) in lined.items():
        one, about = mine[0], (mine[0]["measure"], mine[0]["category"])
        if n is None:
            if not many and "category" in way and one["category"] and len(stands) == len(mine) == 1:
                label = online._squeeze(by_n[next(iter(stands))].label)
                once.update({about: (label, key(one))} if len(label) > 2 else {})
            continue
        line = by_n[n]
        sure = sure and (not many or _alone(one["place"], f"{line.label} {line.above}", where, kinds))
        for r in mine:
            c, support = column[to(r)]
            theirs = line.cells.get(c)
            differ, agree = fits_it[to(r)]
            if theirs is None or agree <= differ:
                continue
            if theirs == ours[key(r)] or theirs and online._same(r["value"], theirs, r["measure"] in rates, 1):
                same[key(r)] = support
            elif sure and support > 2 and (agree >= 4 * differ or differ < 4):
                there = _beside(ours[key(r)], line, c, lines)
                if many and any(SequenceMatcher(None, a, b).ratio() > 0.85 for a in _core(one["place"]) for b in _tokens(there)):      # New Jersey prints Chersterfield, too.
                    continue
                if there or hits[n] >= 1 or not many and agree >= 4 * differ and about in whose.get(n, ()):
                    other[key(r)] = line, theirs, support, bool(there) or hits[n] >= 1, there
        if hits[n] > 1 and not many and "category" in way:
            called[about] = line
    return same, other, called, once


def _columns(votes, across) -> dict:
    """What our figures are about -> (its column, how many lines say so). Two of one measure can't share a column, so the one with the most lines takes it."""
    ranked = sorted(((len(who), c, column) for c, seen in votes.items() for column, who in seen.items()), key=lambda x: (-x[0], str(x[1]), str(x[2])))
    measure = across.index("measure") if "measure" in across else None
    column, taken = {}, set()
    for n, c, k in ranked:
        mine = c[measure] if measure is not None else c
        if n > 1 and c not in column and (mine, k) not in taken and not any(len(who) == n and other != k and (mine, other) not in taken for other, who in votes[c].items()):
            column[c] = k, n
            taken.add((mine, k))
    return column


def _weight(value) -> float:
    digits = len(re.sub(r"\D", "", f"{value.normalize():f}").strip("0"))
    return 1 if digits > 2 else 0.3 * digits


def _pick(fits, hits, others, many):
    """The one line that a row of ours is about, and whether that is certain. Its name and one of our numbers, two of our numbers, or its whole name and nothing else like it.
    In a list of many places the name goes first, because another place can have the same small numbers, or ours."""
    for good, sure in (([n for n in fits if fits[n] >= 0.9 and hits[n]], True), ([n for n in fits if hits[n] >= (3 if many else 2) and n not in others and not (many and max(fits.values()) >= 0.9)], True), ([n for n in fits if fits[n] == 1], True), ([n for n in fits if fits[n] >= 0.6 and hits[n]], False)):
        most = [n for n in good if hits[n] == max(hits[m] for m in good)]
        if len(most) == 1:
            return most[0], sure
        if most and hits[most[0]]:
            named = [n for n in most if fits[n] == max(fits[m] for m in most)]
            return (named[0], sure) if len(named) == 1 else (None, False)
    return None, False


def _beside(value, line, column, lines) -> str:
    """Where our number stands instead: in this line under another heading, or in this column a line or a few further."""
    if not value:
        return ""
    if any(v == value for c, v in line.cells.items() if c != column):
        return "in the same line, under another heading"
    near = next((other for other in lines if other.cells.get(column) == value and other is not line), None)
    return f"in the line \"{online.shown_name(near.label or near.above, 60)}\"" if near else ""


# People and dated items

MONTHS = {m: n for n, m in enumerate("january february march april may june july august september october november december".split(), 1)}
A_DATE = re.compile(r"(?<!\d)(\d{4})-(\d\d)-(\d\d)(?!\d)|(?<!\d)(20\d\d|19\d\d)([01]\d)([0-3]\d)(?!\d)|(?<![\d/])(\d{1,2})/(\d{1,2})/(\d{4}|\d\d)(?![\d/])|\b(" + "|".join(MONTHS) + r"|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)\.? +(\d{1,2})(?:st|nd|rd|th)?,? +(\d{4})\b", re.I)


@dataclass
class Dates:
    all: int = 0
    same: int = 0
    other: list = field(default_factory=list)       # (entry, "date" or "until", ours, the document's dates for this person, whose ours is)
    unchecked: list = field(default_factory=list)
    apart: list = field(default_factory=list)
    years: list = field(default_factory=list)       # tax rules whose own pages and words don't say which year they are for


def dates_in(text) -> set:
    found = set()
    for m in A_DATE.finditer(text):
        if m[1] or m[4]:
            year, month, day = (m[1], m[2], m[3]) if m[1] else (m[4], m[5], m[6])
        elif m[7]:
            year, month, day = m[9] if len(m[9]) == 4 else "20" + m[9], m[7], m[8]
        else:
            year, month, day = m[12], next(n for name, n in MONTHS.items() if name.startswith(m[10].lower()[:3])), m[11]
        if 1 <= int(month) <= 12 and 1 <= int(day) <= 31:
            found.add(f"{year}-{int(month):02}-{int(day):02}")
    return found


END_LABEL = r"ends?|ending|expires?|expiring|until"
END_MONTH = re.compile(r"\b(?:" + END_LABEL + r")\s*:?\s*(" + "|".join(MONTHS) + r")\s+(\d{4})\b", re.I)


def _terms(block):
    return dates_in(block) | {f"{m[2]}-{MONTHS[m[1].lower()]:02}" for m in END_MONTH.finditer(block)}


POSITION = re.compile(r"\b(position|seat|district|ward|place|post|division)\s*(?:no\.?|number|#)?\s*([0-9]+[a-z]?|(?-i:[A-Z]))\b|\b(\d+)(?:st|nd|rd|th) (district|ward|position|seat)\b|\b(at[ -]large)\b", re.I)
OFFICE = re.compile(r"\b(?:(?:vice|deputy|assistant)[ -])?(?:mayor|clerk|treasurer|chair(?:man|woman|person)?|president|supervisor|trustee|alderman|board of aldermen|commissioner|council ?member|auditor|recorder|sheriff|coroner|surveyor|assessor)\b", re.I)


def _office(text):
    match = OFFICE.search(text)
    return re.sub("[ -]", "", match[0].lower()) if match else ""


LEADERS = ("mayor", "president", "chair", "chairman", "chairwoman", "chairperson")


def _headings(text):
    """District 1, Seat B is one heading. A later seat in a biography is a different one."""
    start, end, parts = None, 0, {}
    for m in POSITION.finditer(text):
        kind, value = ("atlarge", "") if m[5] else ((m[1] or m[4]).lower(), (m[2] or m[3]).lower())
        if parts and (kind in parts or text[end:m.start()].strip(" ,:/-\t\r\n")):
            yield start, parts
            parts = {}
        if not parts:
            start = m.start()
        parts[kind] = value
        end = m.end()
    if parts:
        yield start, parts


def _position(text):
    return next((parts for _, parts in _headings(text)), {})


def _profiles(path, rows, page=None):
    """Choose the layout by how many names have a heading, without consulting our assignment of names to seats."""
    if documents.kind(path) in ("json", "xml"):
        return _blocks(path)
    if page:
        text = documents.page(path, page)
    else:
        text = documents.cells(path) if documents.kind(path) == "xlsx" else documents.text(path)
    by_first = defaultdict(set)
    for e in rows:
        name = tuple(re.findall(r"[^\W\d_]+", e["text"].lower()))
        if name:
            by_first[name[0]].add(name)

    def names(block):
        words = list(re.finditer(r"[^\W\d_]+", block.lower()))
        plain = tuple(w[0] for w in words)
        for i, w in enumerate(words):
            for name in by_first.get(w[0], ()):
                if plain[i:i + len(name)] == name:
                    yield w.start(), name

    heads = [i for i, _ in names(text)]
    # Other lists on a directory page may have ward numbers even when these offices do not.
    numbered = any(_position(e.get("title", "")) or _position(e["where"]) for e in rows)
    marks = [i for i, _ in _headings(text)] if numbered else []
    anchor = POSITION if marks else OFFICE

    def anchors(block):
        # A second role in parentheses after a name does not start a new list.
        plain = re.sub(r"\([^()\n]*\)", lambda m: " " * len(m[0]), block) if anchor is OFFICE else block
        return [m.start() for m in anchor.finditer(plain)]

    marks = marks or anchors(text)
    if not heads or not marks:
        return []
    # "Mayor Sam Smith" and "Commissioner District 2" start with the office.
    def start(i):
        if anchor is OFFICE:
            return i
        return next((m.start() for m in OFFICE.finditer(text, max(0, i - 32), i) if not text[m.end():i].strip(" ,\t\r\n")), i)

    def split(cuts):
        return [text[a:b] for a, b in zip(cuts, cuts[1:] + [len(text)])]

    # Rows and columns have stronger boundaries than guesses from continuous prose.
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    table = [re.split(r"\t+| {3,}", line) for line in lines]
    layouts = [lines]
    columns = []
    for width, rows_of_width in groupby(table, len):
        group = list(rows_of_width)
        if width > 1 and len(group) > 1:
            columns.extend(" ".join(column) for column in zip(*group))
    if columns:
        layouts.append(columns)
    by_heading = split([start(i) for i in marks])
    layouts += [split([start(i) for i in heads]), by_heading]

    def score(blocks):
        covered, single = set(), set()
        for block in blocks:
            if not anchors(block):
                continue
            people = {name for _, name in names(block)}
            covered.update(people)
            if len(people) == 1:
                single.update(people)
        return len(covered), len(single)

    # Two lists with no visible boundaries between the corresponding items prove nothing.
    if len(heads) > 1 and len(marks) > 1 and (heads[-1] < marks[0] or marks[-1] < heads[0]):
        layouts = layouts[:-2]
        if not any(score(layout)[1] for layout in layouts):
            return []
    best = max(layouts, key=score)
    if best is by_heading and anchor is POSITION:
        # A county directory can interleave district seats and other offices.
        headings = {start(i) for i in marks}
        for m in OFFICE.finditer(text):
            line = text[max(0, m.start() - 64):m.start()].rsplit("\n", 1)[-1].strip()
            if (not line or line.isdigit()) and re.match(r"[ \t\r]*\n", text[m.end():m.end() + 64]):
                headings.add(m.start())
        best = split(sorted(headings))
    profiles = []
    for block in best:
        people = list(names(block))
        if len({name for _, name in people}) > 1:
            if len(anchors(block)) != 1:
                continue
            # A single heading can cover several members. Keep each member's own dates.
            prefix = block[:people[0][0]]
            for (i, _), end in zip(people, [i for i, _ in people[1:]] + [len(block)]):
                profiles.append(prefix + block[i:end])
        else:
            profiles.append(block)
    return profiles


def _office_days(block, role):
    """A term beside a numbered council position belongs to that position. Look separately for the office's dates."""
    found = set()
    for m in OFFICE.finditer(block):
        if _office(m[0]) == role:
            following = block[m.end():m.end() + 120]
            term = re.split(r"[\n;]|\.\s+[A-Z]", POSITION.split(following, 1)[0])[0]
            found.update(_terms(term))
    return found


def _different_term(block, e):
    """A range gives both endpoints. A label such as 'Ends: 2028' only gives the end year."""
    marks = list(A_DATE.finditer(block))
    for left, right in zip(marks, marks[1:]):
        if re.fullmatch(r"\s*(?:-|–|—|to|through|until)\s*", block[left.end():right.start()], re.I):
            return True
    for label, key in ((END_LABEL, "until"), (r"starts?|begins?", "date")):
        if not e.get(key):
            continue
        for m in re.finditer(rf"\b(?:{label})\s*:?\s*", block, re.I):
            if key == "until" and (month := END_MONTH.match(block, m.start())):
                if e[key][:7] != f"{month[2]}-{MONTHS[month[1].lower()]:02}":
                    return True
            elif day := A_DATE.match(block, m.end()):
                if e[key] not in dates_in(day[0]):
                    return True
            elif year := re.match(r"20\d\d\b", block[m.end():m.end() + 5]):
                if e[key][:4] != year[0]:
                    return True
    return False


def _beside_name(text, name):
    """In a notice, read the office attached to the name. A ward or a department elsewhere says nothing."""
    person = r"\b" + r"\s+".join(map(re.escape, name.split())) + r"\b"
    join = r"(?:\s*[,–—:-]\s*|\s+)"
    other = r"(?:former|retired|past|(?:chief\s+)?deputy|assistant|candidate(?:\s+for)?)"
    county = rf"(?:(?:(?!{other}\b)[\w'.-]+[ \t]+){{0,3}}(?:county|city|town|village)\s+)?"
    office = rf"(?P<other>\b{other}\s+)?" + county + rf"(?P<within>{other}\s+)?(?P<office>" + OFFICE.pattern + ")"
    titles = set()
    for pattern in (office + join + person, person + join + office + r"(?!['’]s\b|\s+office\b)"):
        for m in re.finditer(pattern, text, re.I):
            titles.add("another" if m["other"] or m["within"] else _office(m["office"]))
    return titles


def _together(rows, path, page=None):
    """Yield dates for a match, None for a contradiction. Omit unresolved rows."""
    unsaid = False      # A notice with one officer whose office doesn't stand at the name. A heading further up can confirm it and never refute it.
    if len(rows) == 1 and documents.kind(path) in ("html", "text"):
        e = rows[0]
        title = e.get("title", "")
        role = _office(title)
        if (role in {"assessor", "auditor", "clerk", "coroner", "recorder", "sheriff", "surveyor", "treasurer"}
                and not (e.get("date") or e.get("until") or _position(title) or _position(e["where"]) or re.search(r"\bperson \d+", e["where"], re.I))):
            text, name = documents.text(path), entries.roster_name(e["text"])
            titles = _beside_name(text, name)
            if len(titles) == 1:
                yield e, set() if role in titles else None
                return
            # "Surveyor: Alex Lee" says who it is. Then another name further down isn't the surveyor.
            named = re.findall(rf"\b(?i:{role})[ \t]*[:,–—-]?[ \t]+([A-Z][\w'’-]+(?: [A-Z]\.?)? [A-Z][\w'’-]+)", text)
            if named and not any(set(entries.name_words(name)) <= set(entries.name_words(n)) for n in named):
                return
            # Somebody on the staff of "the Surveyor's Office" isn't the surveyor.
            if not re.search(rf"\b{role}\b(?!['’]s\b|\s+office\b)", text, re.I):
                return
            unsaid = True
    blocks = _profiles(path, rows, page)
    indexed = [(set(entries.name_words(b)), set(online._squeeze(b).split()), _position(b), _terms(b), _office(b[:160]), b) for b in blocks]
    numbers = {token for _, tokens, *_ in indexed for token in tokens if token.isdigit()}
    for e in rows:
        role = _office(e.get("title", ""))
        if role == "boardofaldermen" and re.search(r"\bpresident\b", e["title"], re.I):
            role = "president"
        seat = _position(e.get("title", "")) or _position(e["where"])
        person = re.search(r"\bperson (\d+)\b", e["where"], re.I)
        name = set(entries.name_words(e["text"]))
        if not (seat or person or role) or name in ({"empty"}, {"vacant"}) or not name:
            continue
        days = {e.get(k) for k in ("date", "until") if e.get(k)}
        matches, conflicts = [], False
        for words, tokens, place, dates, office, block in indexed:
            if not name <= words:
                continue
            if person:
                if person[1] in tokens:
                    matches.append(dates)
                elif person[1] in numbers:
                    conflicts = True
                continue
            if seat and not place or not seat and not office:
                continue
            if office == "boardofaldermen" and role == "president" and re.search(r"\b(?:board )?president\b", block, re.I):
                # A parenthetical second office by the name does not inherit the member's term.
                if days:
                    conflicts = True
                else:
                    matches.append(set())
                continue
            council = role == "councilmember" and office.endswith(LEADERS) and place
            if any(seat[k] != place[k] for k in seat.keys() & place.keys()) or role and office and role != office and not council:
                conflicts = True
                continue
            if seat and ("atlarge" in seat) != ("atlarge" in place):
                conflicts = True
                continue
            if not seat.keys() <= place.keys():
                continue
            if role.endswith(LEADERS) and place:
                own = _office_days(block, role)
                if days and days <= dates and not days <= own:
                    conflicts = True
                    continue
                if not days <= own:
                    conflicts |= len(own) >= 2
                    continue
                dates = own
            if days <= dates:
                matches.append(dates)
            elif _different_term(block, e):
                conflicts = True
        if matches:
            yield e, matches[0]
        elif conflicts and not unsaid:
            yield e, None


def dates(s, paths, quoted=None, row=None) -> Dates:
    """Each date of an entry beside the document. Somebody in office is found by their number in the publisher's list, or by their whole name. A vote or a meeting is
    found by its own number, too: a long file has every day in it somewhere, so that a day stands there proves nothing. `row` opens one row of a service that gives each its own address."""
    found, by = Dates(), defaultdict(list)
    for e in s.entries:
        mine = [(k, e[k]) for k in ("date", "until") if e.get(k) and e[k] != s.meta.get("retrieved")]
        found.all += len(mine)
        if (mine or e["record"] == "officials") and paths.get(e["doc"]):
            people = e["record"] == "officials"
            # A report can list prior officers, too. Read the chart on the page being cited.
            page = entries.page(e["where"]) if people and documents.kind(paths[e["doc"]]) == "pdf" else None
            by[e["doc"], people, page].append((e, mine))
    for (doc, people, number), some in by.items():
        try:
            together = {e["id"]: days for e, days in _together([e for e, _ in some], paths[doc], number)} if people else {}
            blocks = [(set(online._squeeze(b).split()), {str(w).strip(".,;") for w in b.split()}, dates_in(b)) for b in _blocks(paths[doc])] if people and documents.kind(paths[doc]) == "json" else []
        except (documents.CannotRead, documents.NotThere, OSError, ValueError, subprocess.SubprocessError):
            continue
        whose = {}
        for e, _ in some if people else ():
            if e["id"] not in together:
                found.unchecked.append(e["id"])
            elif together[e["id"]] is None:
                found.apart.append(e)
            whose[e["id"]] = together.get(e["id"]) or (_theirs(e, blocks) if documents.kind(paths[doc]) == "json" else set())
        for e, mine in some:
            if not people and e["record"] != "taxes":
                theirs = _own_days(e, paths[doc]) or (_own_days(e, page) if row and (page := row(doc, e)) else set())
                for what, day in mine:
                    if day in theirs or not theirs and day in dates_in((quoted or {}).get(e["id"], "")):
                        found.same += 1
                    elif theirs and documents.kind(paths[doc]) != "pdf":          # The top of minutes can also give the day they were approved.
                        found.other.append((e, what, day, sorted(theirs), ""))
                continue
            if not people:
                printed = _printed(paths[doc], entries.page(e["where"])) | (_years_in((quoted or {}).get(e["id"], "")) if e["record"] == "taxes" else set())
                stood = sum(day in printed or e["record"] == "taxes" and day[:4] in printed for _, day in mine)      # A rule's date is the first day of its tax year, and the document says 2026.
                found.same += stood
                if stood < len(mine) and e["record"] == "taxes":
                    found.years.append(e)
                continue
            theirs = whose[e["id"]]
            for what, day in mine:
                if day in theirs:
                    found.same += 1
                elif theirs:
                    owner = next((x for x, _ in some if x is not e and x["text"] != e["text"] and day in whose[x["id"]]), None)
                    if owner:
                        found.other.append((e, what, day, sorted(theirs), owner["text"]))
    return found


WRITTEN = re.compile(r"modif|updat|creat|publish|version|utc|retriev|posted", re.I)          # When a row was written, and not what it is about.
NOT_ITS_OWN = ("line", "page", "pages", "vote", "code")
AN_ID = re.compile(r"(?=[\w.-]*\d{3})[\w.-]+")


def _own_days(e, path) -> set:
    """The days that the document gives for this one: in the row with its number, or at the top of its own minutes."""
    try:
        if documents.kind(path) == "pdf":
            page = entries.page(e["where"]) or 1
            top = dates_in("\n".join(online._try_page(path, 1).splitlines()[:12]))
            own = {day for line in online._try_page(path, page).splitlines() for day in dates_in(line) if online._own(online._squeeze(e["id"]), line)}
            return own or (top if len(top) == 1 else set())
        rows = _numbered(path)
    except (documents.CannotRead, documents.NotThere, OSError, ValueError, subprocess.SubprocessError):
        return set()
    # A year in a quotation can also occur in a completely unrelated list item.
    where = e["where"]
    stated = dates_in(where)
    for word, number in reversed(re.findall(r"([A-Za-z_]+)?,? ?((?=[\w.-]*\d)[\w.-]*\w)", A_DATE.sub(" ", where))):
        if word.lower() not in NOT_ITS_OWN and rows.get(number):
            return rows[number]
    if stated and documents.kind(path) in ("html", "text") and online._has(where, online._whole(documents.text(path))):
        return stated
    return set()


@lru_cache(maxsize=64)
def _numbered(path) -> dict:
    """The number of each row -> the days it gives. A number that several rows with other days have belongs to none."""
    found, what = defaultdict(list), documents.kind(path)
    if what == "json":
        def walk(data):
            if isinstance(data, dict):
                flat = {k: str(v) for k, v in data.items() if not isinstance(v, (dict, list)) and v is not None}
                days = frozenset(d for k, v in flat.items() if not WRITTEN.search(k) for d in dates_in(v))
                for v in flat.values() if days else ():
                    if AN_ID.fullmatch(v):
                        found[v].append(days)
            for part in data.values() if isinstance(data, dict) else data if isinstance(data, list) else ():
                walk(part)
        walk(json.loads(path.read_text(encoding="utf-8", errors="replace")))
    elif what == "html":
        for part in re.findall(r"<(?:tr|li)\b.{0,20000}?</(?:tr|li)>", path.read_text(encoding="utf-8", errors="replace"), re.S | re.I):
            days = frozenset(dates_in(" ".join(re.sub(r"<[^>]*>", " ", part).split())))
            for number in set(re.findall(r"(?<![\w-])\d{3,}(?![\w-])", part)) if days else ():
                found[number].append(days)
    else:
        for part in _blocks(path) if what == "xml" else (documents.cells(path) if what == "xlsx" else documents.text(path)).split("\n")[:200_000]:
            days = frozenset(dates_in(part))
            for number in set(AN_ID.findall(part)) if days else ():
                found[number].append(days)
    return {number: set(some[0]) for number, some in found.items() if len(set(some)) == 1}


def _years_in(text) -> set:
    return set(re.findall(r"(?<!\d)20\d\d(?!\d)", text))


@lru_cache(maxsize=256)
def _printed(path, page) -> frozenset:
    """The dates and years on this page and on the first two, where minutes and agendas say which day they are about."""
    seen = lambda text: frozenset(dates_in(text) | set(re.findall(r"(?<!\d)20\d\d(?!\d)", text)))
    try:
        if documents.kind(path) == "pdf":
            return seen("\n".join(online._try_page(path, n) for n in {1, 2, page or 1}))
        return seen(documents.text(path))
    except (documents.CannotRead, documents.NotThere, OSError, subprocess.SubprocessError):
        return frozenset()


def _blocks(path) -> list[str]:
    """What a list says about each one in it: an object of a feed, an element of an XML file, or a line and the two after it."""
    what = documents.kind(path)
    if what == "json":
        def objects(data):
            if isinstance(data, dict):
                flat = [str(v) for v in data.values() if not isinstance(v, (dict, list))]
                if flat:
                    yield " ".join(flat)
            for part in data.values() if isinstance(data, dict) else data if isinstance(data, list) else ():
                yield from objects(part)
        return list(objects(json.loads(path.read_text(encoding="utf-8", errors="replace"))))[:20_000]
    if what == "xml":
        raw = path.read_text(encoding="utf-8", errors="replace")
        tag = Counter(re.findall(r"<([\w-]+)[ >]", raw)).most_common(400)
        ids = [t for t, n in tag if 1 < n < 20_000 and re.search(rf"<{t}[ >].{{120,}}?</{t}>", raw[:200_000], re.S)]
        most = next(iter(ids), "")
        return [re.sub(r"<[^>]*>", lambda m: " " + " ".join(re.findall(r'"([^"]*)"', m[0])) + " ", b) for b in re.findall(rf"<{most}[ >].*?</{most}>", raw, re.S)] if most else []
    lines = [line for line in (documents.cells(path) if what == "xlsx" else documents.text(path)).split("\n") if line.strip()]
    return [" ".join(lines[n:n + 3]) for n in range(min(len(lines), 60_000))]


def _theirs(e, blocks) -> set:
    """The document's dates for this person."""
    number = next((w for w in reversed(str(e["where"]).replace(",", " ").split()) if re.search(r"\d", w) and len(w) > 1), "") if not entries.page(e["where"]) else ""
    name = set(entries.name_words(e["text"]))
    if number and (own := [days for _, words, days in blocks if number in words]):
        return set().union(*own)
    near = [days for plain, _, days in blocks if name and name <= plain]
    return set().union(*near) if 0 < len(near) < 12 else set()


# What the record says about it

def line(numbers) -> str:
    """The one line that a record carries."""
    whole, compared, of, differ = numbers.get("all", 0), numbers.get("compared", 0), numbers.get("of", "numbers"), numbers.get("differ", 0)
    right = compared - differ
    sure, unnamed = "", right - min(numbers.get("named", 0), right)
    if right > 0 and "named" in numbers:          # A number that is copied right can still be a neighbor's.
        they, are, them = ("they", "are", "them") if right > 1 else ("it", "is", "it")
        sure = f" That shows {f'the other{chr(115) * (right > 1)}' if differ else they} {are} copied right" + (f", {'each ' * (right > 1)}from a line with the name we give it." if not unnamed else
               f". {f'{unnamed:,} of them' if right > 1 else 'It'} {'stand' if unnamed > 1 else 'stands'} in a line without the name we give {them}, " + (f"and whoever reads the record is shown each of those places: {numbers['left']}." if numbers.get("left") else "so only a reader can say whether it is the right line."))
    if not whole:
        return ""
    other = f" {differ:,} {'is' if differ == 1 else 'are'} different there." if differ else ""
    if compared >= whole:
        return (f"All {whole:,} {of} compared with the document." if whole > 1 else f"Its one {of.removesuffix('s')} was compared with the document.") + other + sure
    if unmatched := numbers.get("unmatched"):
        return f"{compared:,} of {whole:,} {of} compared with the document. {unmatched:,} {'person' if unmatched == 1 else 'people'} not matched by the program."
    if not compared:
        return f"Nobody has compared its {whole:,} {of} with the document."
    return f"{compared:,} of {whole:,} {of} compared with the document.{other} Nobody has compared the {'others' if whole - compared > 1 else 'last one'}." + sure
