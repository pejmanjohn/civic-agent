"""Do a record's sentences still hold over new numbers? "Boise has the largest budget" was read for last year's table.

A renewal changes numbers, periods and dates, and leaves the words as they were. So each sentence that says a number or an order is looked at again:

    it says so of a year that is over, and that year's numbers are       it stays true
    the same
    our tables made it true, and the new ones do so in the same way      a program has proven it
    anything else                                                        somebody has to read it

A year only counts for what stands beside it. "Boise spends $600 million, up from $590 million in 2025" says something about now.
A sentence can mean several things. "Crime was highest in 2024" is about the places in 2024 or about the years. Each way that our tables made it true has to hold again.
"""
from __future__ import annotations

import re
from collections import Counter, defaultdict
from decimal import Decimal

from engine import counts, headline, online, records, registry, words

# With one of these a sentence is about whatever is newest, also when it names a year.
OPEN = re.compile(r"\b(?:ever|record (?:high|low)|so far|(?<!were )(?<!was )still|now|today|currently|latest|newest|(?:this|last|next|each|every) year|yearly|since|always|never|in a row|again)\b", re.I)
THE_MOST = re.compile(r"\b(?:(?<!at )most|largest|biggest|highest)\b", re.I)
THE_LEAST = re.compile(r"\b(?:(?<!at )least|lowest|smallest|fewest)\b", re.I)
AHEAD = re.compile(r"\b(?:(?:comes?|came|is|was|ranks?|ranked) (?:first|at the top)|tops|leads?(?! to\b)|more than any)\b", re.I)
BEHIND = re.compile(r"\b(?:comes?|came|is|was|ranks?|ranked) (?:last|at the bottom)\b", re.I)
MANY = re.compile(r"(?<!\bthe )(?<!\bat )\bmost (?=of\b|often\b|[\w'’-]+s\b|\d|tax\b|money\b|(?:[\w'’-]+,? ){1,5}(?:and|or) )", re.I)      # "Most cities" is how many, and "the most" is who.
COMPARED = re.compile(r"\b(?:more|fewer|less|higher|lower|larger|smaller|bigger) (?:than|(?:in )?(?:every|each) year)\b|\b(?:up|down) from\b|\b(?:same|compared|ahead of|behind|against|versus|vs|as (?:much|many|high|low|large|small))\b|\b(?:above|below|beyond|over|under) (?:its |their |the |that of )?(?:FY ?)?(?:19|20)\d\d\b", re.I)
MOVED = re.compile(r"\b(?:grew|grow(?:s|n|ing)?|r[oi]se[sn]?|rising|fell|falls?|falling|dropp(?:ed|ing)(?! out)|doubl\w+|tripl\w+|halv\w+|increas\w+|decreas\w+|climb\w+|shr[aiu]nk\w*)\b", re.I)
PARTS = re.compile(r"\b(?:half|(?<!people )twice|(?:a|one|two|three) (?:third|quarter|fifth|tenth)s?|(?:one|two|three|four|five) (?:in|out of) [a-z]+)\b", re.I)
SPELLED = re.compile(rf"\b({'|'.join(headline.COUNT)}|eleven|twelve)\b(?= (?:of (?:the |our |its )?)?(?:[\w'’-]+ )?{words.KINDS}\b)", re.I)
EVERY = re.compile(rf"\b(?:every|each|all(?: of)?(?: the)?) (?:[\w'’-]+ ){{0,3}}?(?:{words.ONE}|{words.KINDS})\b", re.I)
UNIT = re.compile(r"\b(?:per|for each|for every|of each|of every|on each|on every) $", re.I)      # "For each $1,000 of value" says how it is counted.
MONTH = "January|February|March|April|May|June|July|August|September|October|November|December"
# Which day it was counted, how old somebody is and which grade they are in. No table of ours can change that.
COUNTED = re.compile(rf"\b(?:{MONTH}) \d{{1,2}}\b|\bgrades? \d+(?:(?:,| to| and|, and) \d+)*|\b(?:aged?|under|over|people|adults|residents|children|workers) \d\d(?: (?:and|or|to) (?:older|over|younger|\d\d))?\b(?![,.]?\d|%| percent)", re.I)
A_FALLS = re.compile(r"\b[A-Z]\w+ Falls\b")                                                     # Idaho Falls didn't fall.
WHO = re.compile(r"^(?:which|what|who|whose|where)\b(?![^?]*\b(?:years?|quarters?|months?)\b[^?]*\?)", re.I)      # It asks for somebody, and not for a year.
# What the largest one is the largest of: "budget" in "the largest budget". It ends where the next part of the sentence begins.
THING = re.compile(r"^((?: (?!(?:in|on|of|for|by|at|to|from|with|among|here|per|than|and|or|but|is|are|was|were|did|do|does|has|have|had|a|the|that|which|who|when|each|every|any|all)\b)[A-Za-z'’-]+){0,4})")
CLASS = re.compile(r"\bclass(?:es)? of ((?:19|20)\d\d)\b", re.I)                                    # It finished in that year, so the school year that starts then has nothing to do with it.
YEAR = re.compile(r"(?<![\d$,.-])((?:19|20)\d\d)(?!\d|[,.]\d|-\d)")
UP_FROM = re.compile(r"\b(?:up|down) from (?:about |around |nearly )?$", re.I)
PAUSE = re.compile(rf"(?<=[.?!;:,])\s+|\s(?=(?:and|or|but|while|though|although|whereas)\s(?!{words.KINDS}\b))", re.I)      # Between two of these, a year is about what is said.
FIRST = re.compile(r"^\W*(?:in|for|by|during|on|at the end of)\b[^.?!;:]{0,40},\s*$", re.I)          # "In 2025, police reported".
PRESENT = re.compile(r"\b(?:is|are|has|have|does|do|spends?|owes?|costs|pays?|charges?|collects?|gets?|gives?|takes?|needs?|makes?|runs?|serves?|budgets)\b", re.I)
ENDS = re.compile(r"(?<=[.!?])\s+(?=[\"“(]?[A-Z0-9$])")
COUNT = {**headline.COUNT, "eleven": 11, "twelve": 12}


class Book:
    """The figures by measure, category and period."""

    def __init__(self, rows, about):
        self.held, self.lines, self.parts, self.last = defaultdict(dict), defaultdict(dict), defaultdict(dict), {}
        years = {(r["period_type"], r["period"]) for r in rows}
        self.spans = {p: headline._years({(kind, p)}) for kind, p in years}
        years = {p: (records.period_year(kind, p) or 0, p) for kind, p in years}
        for r in rows:
            measure, category, place, period, value = r["measure"], r["category"], r["place"], r["period"], float(r["value"])
            self.held[measure, category, period][place] = self.lines[measure, category, place][period] = value
            if category:
                self.parts[measure, place, period][category] = value
            self.last[measure] = max(self.last.get(measure, years[period]), years[period])
        self.newest = {(m, c): held for (m, c, p), held in self.held.items() if p == self.last[m][1]}
        self.places = {place for held in self.held.values() for place in held}
        self.kinds = {p: getattr(registry.place(p), "kind", "") for p in self.places}
        self.units = {m: headline._kind((about.get(m) or {}).get("unit", "")) for m in self.last}
        self.says = {m: _stems(" ".join(str((about.get(m) or {}).get(k) or "") for k in ("label", "definition", "topic", "record"))) | {_stem(w) for w in ("dollars money amount" if self.units[m] == "usd" else "share percent" if self.units[m] == "percent" else "number").split()} for m in self.last}


def _stem(word):
    return re.sub(r"(?:ing|ed|es|s|e)$", "", word.lower()) if len(word) > 4 else word.lower()


def _stems(text) -> set:
    return {_stem(w) for w in re.findall(r"[A-Za-z]+", text)}


def stale(before, after, meta: dict, notes=()) -> list[str]:
    """The sentences that nobody has shown to be true of the new numbers, each with where it stands. `before` and `after` are rows of figures.csv, `meta` and `notes` are the new source.json and notes.json."""
    key = lambda r: (r["place"], r["measure"], r["category"], r["period"])
    held, fresh = {key(r): Decimal(r["value"]) for r in after}, {(r["period_type"], r["period"]) for r in after} - {(r["period_type"], r["period"]) for r in before}
    same = all(held.get(key(r)) == Decimal(r["value"]) for r in before)
    began = min((y for y in headline._years(fresh)), default=0) if same else 0          # Years before this one are over. When their numbers changed too, none is.
    about = meta.get("measures") or {}
    old, new = Book(before, about), Book(after, about)
    # A note about one number of a year that is over stands beside that number.
    loose = [n for n in notes if not same or not n.get("period") or n["period"] not in old.spans]
    return [f"{where} says \"{text}\", and the numbers under it are new." for where, text in _sentences(meta, loose) if not _holds(text, where, old, new, began, fresh)]


def _sentences(meta, notes=()):
    """Everything a reader is shown in our words (engine/report.py), but for the license and when the publisher updates it."""
    head = meta.get("headline") if isinstance(meta.get("headline"), dict) else {}
    found = [("The headline", f"{head.get('asks') or ''} {head.get('answers') or ''}".strip()), ("The title", str(meta.get("title") or ""))]      # A question and its answer name their year once.
    found += [(f"\"{field}\"", text) for field in ("covers", "leaves_out", "beside", "none", "body") for text in ENDS.split(str(meta.get(field) or ""))]
    for name, about in (meta.get("measures") or {}).items():
        called = about.get("label") or name
        found += [(f"The meaning of \"{called}\"", text) for text in (str(called), *ENDS.split(str(about.get("definition") or "")))]
    found += [("A note", text) for n in notes for text in ENDS.split(str(n.get("note") or ""))]
    seen = set()
    for where, text in found:              # Six measures often share a sentence.
        if text and text not in seen:
            seen.add(text)
            yield where, text


# One sentence

def _holds(text, where, old, new, began, fresh) -> bool:
    blank = lambda m: " " * len(m[0])          # So that every word keeps its place.
    bare = COUNTED.sub(blank, headline.PERIOD.sub(blank, CLASS.sub(blank, text)))
    amounts = [m for m in headline.NUMBER.finditer(bare) if not YEAR.fullmatch(m[0].strip()) and not UNIT.search(bare[:m.start()].rstrip() + " ") and not headline.A_NAME.search(bare[:m.start()])]
    ordered, many = MANY.sub(blank, text), []
    most, least, news = [*THE_MOST.finditer(ordered)], [*THE_LEAST.finditer(ordered)], []
    compared, spelled, everyone = [], [], []
    if not where.startswith("The meaning"):          # What a word means says "the last bond" and "lower than enrollment", and is no news about anybody.
        plain, many = A_FALLS.sub(blank, text), [*MANY.finditer(text)]
        most, least = most + [*AHEAD.finditer(ordered)], least + [*BEHIND.finditer(ordered)]
        news = [*MOVED.finditer(plain), *PARTS.finditer(plain), *(many if where in ("The headline", "The title") else ())]
        compared, spelled, everyone = [*COMPARED.finditer(plain)], [*SPELLED.finditer(text)], [*EVERY.finditer(text), *many]
    over = _is_over(text, bare, began, fresh)
    dated = lambda m: bool(over) and _beside_a_year(text, bare, m.start())
    then = lambda m: dated(m) or bool(over) and _then(m, text, over, old)
    if most and least or any(not _order(text, m, bool(most), over if dated(m) else set(), where == "The headline" and bool(WHO.search(text)), old, new) for m in most + least):
        return False
    settled = bool(compared and over) and len(amounts) > 1 and all(_then(m, text, over, old, bool(UP_FROM.search(text[:m.start()]))) for m in amounts)          # Both sides are numbers of years that are over.
    if compared and not settled:
        return False
    return (all(map(dated, news)) and (settled or all(then(m) or _amount(m, bare, old, new) for m in amounts)) and all(dated(m) or _count(COUNT[m[1].lower()], old, new) for m in spelled)
            and (all(map(dated, everyone)) or _nobody_gone(old, new)))


def _beside_a_year(text, bare, at) -> bool:
    """Does a year stand in the same part of the sentence, or open it, as in "In 2025, police reported"?"""
    ends = [0, *(m.end() for m in PAUSE.finditer(text)), len(text)]
    n = max(k for k, end in enumerate(ends[:-1]) if end <= at)
    named = lambda k: bool(headline.PERIOD.search(text[ends[k]:ends[k + 1]]) or CLASS.search(text[ends[k]:ends[k + 1]]) or YEAR.search(bare[ends[k]:ends[k + 1]]))
    opens = next((k for k in range(n - 1, -1, -1) if FIRST.match(text[ends[k]:ends[k + 1]]) and named(k)), None)
    return named(n) or opens is not None and not re.search(r"[.?!;:]\s", text[ends[opens]:at]) and not PRESENT.search(text[ends[opens + 1]:ends[n + 1]])


def _then(m, text, over, old, earlier=False) -> bool:
    """An amount of whoever is named, or of the state, in one of those years: "Which town budgeted the most for 2026? Elizabeth, at $387 million."
    `earlier` is for what it is up from: a year before the ones that are named."""
    fits, kinds = _fits(m)
    here = {p for p in old.places if old.kinds[p] == "state" or len(old.places) == 1} | _here(text, old)
    last = max((max(old.spans[p], default=0) for p in old.spans if _about(p, over, old)), default=0)
    when = {p for p in old.spans if (max(old.spans[p], default=0) < last if earlier else _about(p, over, old))}
    return any(fits(held[p]) for (measure, _, period), held in old.held.items() if old.units[measure] in kinds and period in when for p in here & held.keys())


def _here(text, book) -> set:
    return {p for p in book.places if book.kinds[p] and counts.alike(p, text) == 1}


def _about(period, over, book) -> bool:
    """Is this one of the periods that a sentence names? "2026" can be FY2026, 2026-Q3 and both school years."""
    return any(int(p[6:]) == max(book.spans[period], default=0) if p.startswith("class ") else p == period or p.removeprefix("FY") == period.removeprefix("FY") or len(p) == 4 and int(p) in book.spans[period] for p in over)


def _is_over(text, bare, began, fresh) -> set:
    """The periods it names, when all of them ended before the new one: "Boise budgeted $600 million in 2027" is as true as it was."""
    named = {p.replace(" ", "") for p in headline.PERIOD.findall(text)} | {f"class {y}" for y in CLASS.findall(text)} | set(YEAR.findall(bare))
    ends = max(headline._years(fresh), default=0)

    def over(p):
        if p.startswith("class "):
            return int(p[6:]) < ends
        if "-Q" in p:
            return p < min(q for _, q in fresh) if all("-Q" in q for _, q in fresh) else int(p[:4]) < began
        if re.fullmatch(r"\d{4}-\d\d", p):
            return int(p[:4]) + 1 < ends
        return int(p[-4:]) < began
    return named if named and began and not OPEN.search(text) and all(map(over, named)) else set()


def _same_again(old: set, now) -> bool:
    """The ways to read a sentence that the last tables made true, and whether each is true again."""
    return bool(old) and all(map(now, old))


def _fits(m):
    """Is a figure this amount, rounded as it is written? And which units it can have."""
    digits, size, after = m[2].replace(",", ""), headline.SIZES[m[3].lower() if m[3] else None], (m[4] or "").strip().lower()
    value = float(digits) * size
    kinds = {"usd"} if m[1] else set() if after == "times" else {"percent"} if after else {"number", "usd"}
    return lambda v: abs(value - abs(v)) <= value / 10 + size and headline._fair(value, digits, size, abs(v), False), kinds


def _amount(m, text, old, new) -> bool:
    """An amount without its year is some newest figure of ours, or a count of places."""
    if not m[1] and not m[4] and words.OF_THEM.match(text[m.end():]):
        return _count(int(float(m[2].replace(",", "")) * headline.SIZES[m[3].lower() if m[3] else None]), old, new)
    fits, kinds = _fits(m)
    return _same_again({(key, place) for key, held in old.newest.items() if old.units[key[0]] in kinds for place, v in held.items() if fits(v)},
                       lambda at: at[1] in new.newest.get(at[0], {}) and fits(new.newest[at[0]][at[1]]))


def _count(n, old, new) -> bool:
    """So many cities, so many places in a measure, or so many in all, in the newest year or in any."""
    def ways(book):
        who, kinds = defaultdict(set), book.kinds
        for (measure, _), held in book.newest.items():
            who["now", measure] |= held.keys()
        for (measure, _, _), held in book.held.items():
            who["ever", measure] |= held.keys()
        who["ever", ""] = book.places
        return {(*way, kind) for way, places in who.items() for kind, many in {**Counter(kinds[p] for p in places), "": len(places)}.items() if many == n}
    return _same_again(ways(old), ways(new).__contains__)


def _order(text, m, most, over, who, old, new) -> bool:
    """Whoever is named came first among the places, the parts or the years, and comes first in each of those again. It counts for a measure whose words name the thing:
    a budget table can't show who has the largest park, or which town is the largest."""
    thing = _stems(THING.match(text[m.end():])[1])
    if re.match(r" to\b", text[m.end():]):          # "Boise was first to vote."
        return False
    best, said = max if most else min, f" {online._squeeze(text)} "

    def about(period, measure, book):
        return _about(period, over, book) if over else period == book.last[measure][1]

    def first(held, named):
        ranked = {k: v for k, v in held.items() if v or most}          # An empty line isn't the lowest one.
        if len(ranked) < 2:
            return False
        top = best(ranked, key=ranked.get)
        return named(top) and list(ranked.values()).count(ranked[top]) == 1

    def ways(book):
        here, fits = _here(text, book), {m for m, says in book.says.items() if thing <= says}
        found = {("places", m, c, p if over else "") for (m, c, p), held in book.held.items() if m in fits and about(p, m, book) and first(held, here.__contains__)}
        found |= {("parts", m, place, p if over else "") for (m, place, p), held in book.parts.items() if m in fits and about(p, m, book) and first(held, lambda c: f" {online._squeeze(c)} " in said)}
        if over and not who:          # "Boise has the largest budget" isn't about Boise's own years, and "highest in 2026" may be. "Which town was highest in 2026?" isn't.
            found |= {("years", m, c, place) for (m, c, place), held in book.lines.items() if m in fits and (place in here or not here) and first(held, lambda p: about(p, m, book))}
        return found
    return _same_again(ways(old), ways(new).__contains__)


def _nobody_gone(old, new) -> bool:
    return all(held.keys() <= new.newest.get(key, {}).keys() for key, held in old.newest.items())
