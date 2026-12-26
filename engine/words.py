"""./civic words: what a program counted, for whoever writes the headline's answer and what a record leaves out.

Twenty of the first 27 sentences that misled somebody stood in these two places, and an agent had counted by hand. A program that wrote them itself got them right,
and two blind readers found nearly all of them stiffer than the author's. So the program counts, and marks what a neighbor gets wrong without it. The author writes.
The checker then looks at every number again, and never refuses a sentence for how it is put."""
from __future__ import annotations

import re
import tempfile
from collections import defaultdict
from copy import copy
from dataclasses import dataclass
from decimal import Decimal
from types import SimpleNamespace

from engine import check, counts, headline, match, online, privacy, records, registry, source, tally

OUT = "leaves_out"
A_LOT = 0.05                # Of the file's money. A record without a third of Oregon's property tax once passed every check.
KINDS = r"(?:places|names|governments|entries|districts|cities|towns|townships|villages|counties|schools|agencies|bodies|municipalities|authorities|colleges)"
VAGUE = re.compile(rf"(?:(?<=^)|(?<=[.,;:] )|(?<=\band )|(?<=such as ))(?:some|several|a few|many|most|certain|various|a number of|dozens of|hundreds of|thousands of) (?:[\w'’-]+ ){{0,2}}?{KINDS}\b", re.I)
OF_THEM = re.compile(rf"(?: of(?: the| our| its| all)?(?: [\d,]+)?)?(?: (?!\w+s\b)[\w'’-]+){{0,2}} {KINDS}\b")      # "1,044 of 6,028 governments" and "200 school entries", but not "3 years of city taxes".
LIMIT = re.compile(r"\b(?:under|below|over|above|than|least|most|to) $", re.I)      # "Payments under $25,000" is a rule of the publisher's, and no count.
RANGE = re.compile(r"\b(?:from|between)\b.*\d.*\b(?:to|and)\b.*\d|\brang(?:e|es|ed)\b", re.I)
ONE = r"(?:place|government|district|city|town|township|village|county|school|agency|body|municipality|authority|college)"
WHO = re.compile(rf"^(?:(?:which|what|whose)\b(?! (?:do|does|did|is|are|was|were|has|have|can)\b)(?: [\w'’.-]+){{0,6}}? (?:{ONE}|{KINDS})\b|who\b|where\b).*?\b(?:(most|largest|biggest|highest|first|top)|least|lowest|smallest|fewest|last)\b(?! (?:{ONE}|{KINDS})\b)", re.I)      # "Texas's largest city" is about its people, and not about its tax rate.
SAYS_FIRST = re.compile(rf"(?<!one of )\bthe (?:(most|largest|biggest|highest)|least|lowest|smallest|fewest)\b(?! (?:[\w'’-]+ )?(?:{ONE}|{KINDS})\b)|\b(more than any|(?:is|was|comes|came) (?:first|at the top))\b", re.I)      # In the answer.
APART = re.compile(r"component unit|discretely|fiduciary|custodial|pass.?through", re.I)
SHORT = {k: v for k, v in {**match.SHORT, "jc": "junior college"}.items() if k not in "san st ste no so pro id el un gen val gr cent mt ft la hd wa ra dd wd ud pt n s e w jt mun".split()}      # San Rafael isn't sanitary.
SMALL_WORDS = {"of", "and", "the", "for", "in", "at"}
PLAIN = {counts._stem(w) for w in "city county town village township school schools district districts of the and".split()}      # Words that many names share.
MISLED = """ASK YOURSELF. These four misled readers most, and no program sees them.
- Whose number is it? One town's tax rate can hold the county's and the schools' tax, too. One city's total can hold bodies of their own.
- Which months are in it? A year called 2026 can be the school year that began in 2025.
- What isn't in it that a neighbor would count? Water, sewer, an airport, taxes for special areas.
- Who might be ahead, and isn't here?"""


class Refused(Exception):
    """Said to the person's agent as it is."""


@dataclass
class Point:
    """One thing the count says."""
    says: str
    numbers: tuple = ()         # (kind, value) of each number in it, kind as in headline.Fact
    names: tuple = ()           # When our words are silent about these, a neighbor gets it wrong. One of the numbers says it too.
    words: str = ""             # The same, for a pattern that our words should match.
    wrong: bool = False         # Our own figures say something else than the headline.
    lot: tuple = ()             # (kind, value, share of the file), when that much is missing that our words have to say how much.

    @property
    def needed(self) -> bool:
        return bool(self.names or self.words)

    def said(self, text) -> bool:
        ours = {counts._stem(w) for w in match._tokens(text)}
        named = lambda name: (mine := {counts._stem(w) for w in match._tokens(name)} - PLAIN) <= ours or len(mine & ours) > len(mine) / 2
        return all(map(named, self.names)) and bool(re.search(self.words, text, re.I)) or any(_fits(c, [headline.Fact(*n) for n in self.numbers]) for c in _claims(text))

    def says_how_much(self, text) -> bool:
        """ "321 districts with $3.9 billion" does, and "32% of the whole", and a name alone doesn't."""
        if not self.lot:
            return True
        kind, value, share = self.lot
        return any(c[1] == kind and abs(float(c[2]) * c[3] - value) <= A_LOT * value for c in _claims(text)) or any(abs(float(m[1]) - 100 * share) <= 2 for m in re.finditer(r"(\d+(?:\.\d+)?)(?:%| percent\b)", text))


@dataclass
class Count:
    answer: list                # Points about the headline's answer
    out: list                   # and about what isn't here
    known: list                 # headline.Fact: the figures of this record, and what follows from two of them
    strangers: list             # what the headline says that they don't
    counted: bool               # whether there was an official file to count in


@dataclass
class Problem:
    where: str                  # "headline" or "leaves_out"
    kind: str                   # "number": it isn't ours. "uncounted": it isn't ours, and ours is there, too. "wrong": our own figures say something else. "much": a lot is missing, and not how much. "hides": a word stands for a number. "unsaid": a neighbor gets it wrong
    says: str
    point: Point | None = None


# The command

def show(name: str) -> str:
    """What was counted, and what is still wrong with the two sentences. It changes nothing."""
    from engine import read
    if not (source.PLACES / name / "source.json").is_file():
        raise Refused(f"There is no source at places/{name}/. Start one with: ./civic new {name}")
    s = read.load(name)
    if not s.figures:
        raise Refused("There are no figures here to count.")
    with tempfile.TemporaryDirectory() as into:
        papers = read.Papers(s, into)
        papers.open(list(papers.docs))
        found = count(s, papers)
    head, out = s.meta.get("headline") or {}, str(s.meta.get(OUT) or "")
    points = [*found.answer, *found.out]
    at = lambda point: 1 + next(n for n, p in enumerate(points) if p is point)
    wrong, begun = problems(s, found), out or head.get("answers")
    mark = lambda p: "" if not p.needed else "! " if not begun or any(p is w.point for w in wrong) else "(said) "
    counted = lambda some: [f"{at(p)}. {mark(p)}{p.says}" for p in some] or ["Nothing."]
    fixes = {"number": lambda p: p.says, "much": lambda p: f"\"leaves_out\" doesn't say how much is missing. See {at(p.point)}.", "wrong": lambda p: f"the figures say something else. See {at(p.point)}.",
             "hides": lambda p: f"{p.says.partition(' hides a number. ')[0]} hides a number. See {at(p.point)}."}
    todo = [f"Fix: {fixes[p.kind](p)}" for p in wrong if p.kind in fixes] + [f"Look once more: {f.says} {f.do}" for f in counts._named(tally.Record(s))] + _aloud(str(head.get("answers") or ""))
    silent = [str(at(p.point)) for p in wrong if p.kind == "unsaid"]
    todo += [f"Not said yet: {_list(silent)}."] if silent else []
    todo += [f"Look once more: {p.says}" for p in wrong if p.kind == "uncounted"]
    how = (f"\"answers\" opens the page of somebody's town, so write it the way you'd say it to them: whole sentences with a verb, the answer first, and then the one thing that changes it. "
           f"\"The city of Riverton did. It spent $46 million, and that leaves out its airport.\" People keep one number, or two. {headline.MOST_WORDS} words at most.")
    return "\n".join([
        f"COUNTED for the headline: {head.get('asks') or '(no question yet)'}", *counted(found.answer), "", "COUNTED for what isn't here", *counted(found.out), "", MISLED, "",
        f"WRITE {'both' if head else 'leaves_out'} yourself, in places/{name}/source.json. Say what has a \"!\", because a neighbor gets it wrong without it: the first list's in \"answers\", the second's in \"leaves_out\". \"(said)\" means that your words have it already. Each amount and each count comes from above or from the figures.",
        *([how] if head else []), "\"leaves_out\" begins with what a neighbor would look for. Then run this again.", "",
        "NOW IT SAYS", *([f"  {head.get('answers') or '(no answer yet)'}"] if head else []), f"  Not here: {out or '(nothing yet)'}", *(todo or ["Done. Every number holds, and nothing is missing that the count knows of. Read both aloud once."])])


def _aloud(text) -> list[str]:
    """What a neighbor would stumble over, said to the author only."""
    many = [m[0] for m in headline.NUMBER.finditer(headline.PERIOD.sub(" ", text)) if not re.fullmatch(r"(?:19|20)\d\d", m[0].strip())]
    return ([f"Say it aloud: it has {len(many)} numbers, and people keep one or two."] if len(many) > 3 else []) + (["Say it aloud: nobody speaks in colons and semicolons. Make it two sentences."] if re.search(r"[:;]", text) else [])


# Counting

def count(s, papers) -> Count:
    file = lambda doc: papers.path(doc)[0]
    book, record = counts.book(s, papers), tally.Record(s)
    known, strangers = _figures(s)
    answer, out = _answer(s, record, book, file), _out(s, record, book, file)
    more = next((p for p in out if p.says.startswith("The publisher's own total")), None)
    if more and answer and not WHO.search(str((s.meta.get("headline") or {}).get("asks") or "")):
        answer.append(Point(f"{more.says.partition(' Does the document')[0]} Could some of that be this place's?"))
    return Count(answer, out, known, strangers, bool(book.rows))


def _figures(s) -> tuple:
    values = {(r["place"], r["measure"], r["category"], r["period_type"], r["period"]): (r["value"],) for r in s.figures}
    answers = str((s.meta.get("headline") or {}).get("answers") or "")
    return headline.facts(values, s.measures, set()), headline.unknown_numbers(answers, SimpleNamespace(source=s, values=values)) if answers and not answers.startswith("?") else []


def _number(value, unit="number"):
    return headline._kind(unit), abs(float(value))


def _money(value, unit, beside=()) -> str:
    text = counts._show(value, unit)
    m = re.fullmatch(r"(-?\$?)[\d.,]+ (trillion|billion|million)", text)
    if m and value in beside:      # $1.4 billion and $1.4 billion say nothing about who is first.
        size = {"trillion": 1e12, "billion": 1e9, "million": 1e6}[m[2]]
        if 0 < abs(float(max(beside)) - float(min(beside))) < 0.15 * size:
            return f"{m[1]}{abs(float(value)) / size:.2f} {m[2]}"
    if unit == "percent":
        return f"{float(value):.2f}".rstrip("0").rstrip(".") + "%"
    return re.sub(r"\.0 (?=million|billion|trillion)", " ", text) if text[:1] in "$-" or not re.search(r"\.\d+$", text) else text.rstrip("0").rstrip(".")


def _when(row_or_period, kind="") -> str:
    period, kind = (row_or_period["period"], row_or_period["period_type"]) if isinstance(row_or_period, dict) else (row_or_period, kind)
    if kind == "biennium":
        return f"the two years {period.replace('-', ' to 20')}" if len(period) == 7 else f"the two years {period}"
    if kind == "school_year":
        return f"the {period} school year"
    return period.replace("FY", "") if not kind == "fiscal_year" else f"fiscal year {period.replace('FY', '')}"


def _title(name) -> str:
    return " ".join(w if n and w in SMALL_WORDS else w[:1].upper() + w[1:] for n, w in enumerate(name.split()))


def called(row) -> str:
    """A name out of the official file, the way a neighbor would say it: our own name when it is surely the same place, and otherwise written out."""
    if row.sure and registry.place(row.sure):
        return _place(row.sure)
    parts = [p.strip() for p in row.id.split("|") if re.search(r"[^\W\d_]{3}", p)] if "|" in row.id else []
    name = max(parts, key=lambda p: (len(set(match._tokens(p)) - {w for said in match.SAYS_KIND.values() for w in said}), len(p))) if parts else row.name
    where = next((p for p in reversed(parts) if p != name and not re.search(r"district|city|county|school", p, re.I)), row.county)
    words = re.findall(r"[A-Za-z'’&-]+|\d[\w-]*|[(),]", name)
    words = ["sanitary" if w.lower() == "san" and after.lower() in ("dist", "district") else w for w, after in zip(words, [*words[1:], ""])]
    short = [w for w in words if w.lower() in SHORT or w == "sanitary"]
    if short or name.isupper():
        name = _title(" ".join(SHORT.get(w.lower(), w.lower() if name.isupper() else w) for w in words)).replace("( ", "(").replace(" )", ")").replace(" ,", ",")
    if where and not set(match._tokens(where)) <= set(match._tokens(name)):
        name += f" ({_title(where.lower()) if where.isupper() else where}{' County' if registry.places and 'county' not in where.lower() and _is_county(row, where) else ''})"
    return online.shown_name(name, 90)


def _is_county(row, where) -> bool:
    return row.county == where or "|" in row.id


def _place(id) -> str:
    """Its name, and with a city its kind when the county has the same name."""
    place = registry.place(id)
    if not place or place.kind != "city":
        return counts._place(id)
    return f"the city of {place.name}" if any(p.kind == "county" and p.name == f"{place.name} County" for p in registry.places(place.state).values()) else place.name


def _the(name) -> str:
    return re.sub(r"^(City|Town|Village|County|State) of ", lambda m: f"the {m[0]}", name)


def _pays(s) -> bool:
    return any(m.get("record") == "payments" for m in s.measures.values())


def _sayable(row, payments) -> bool:
    """May this name out of the official file stand on the site? The words are checked as they will be printed. Whoever a government pays may be a person."""
    said = called(row)
    return not payments and "reads like an order" not in said and not privacy.text_problem(said) and not privacy.text_problem(row.name) and not online.gives_orders(said)


def _list(items) -> str:
    return items[0] if len(items) == 1 else f"{', '.join(items[:-1])} and {items[-1]}"


# What the headline is about

def _subject(s, record) -> dict | None:
    """The figure that the answer speaks of: one that has a number of its answer, of a place or a part that it names."""
    head = s.meta.get("headline") or {}
    asks, answers = str(head.get("asks") or ""), str(head.get("answers") or "")
    text, asked = f"{asks} {answers}", {counts._stem(w) for w in match._tokens(asks)}
    named = {p: p != s.place and counts.alike(p, text) == 1 for p in record.places}
    ends = defaultdict(list)
    for r in s.figures if RANGE.search(answers) else ():
        ends[r["measure"], r["category"], r["period"]].append((abs(float(r["value"])), r["place"]))
    ends = {k: {min(v)[1], max(v)[1]} for k, v in ends.items()}      # "From 0.38% to 23.41%" names nobody.
    best = None
    for m in headline.NUMBER.finditer(answers):
        value, kind = float(m[2].replace(",", "")) * headline.SIZES[m[3].lower() if m[3] else None], "usd" if m[1] else "percent" if (m[4] or "").strip().lower() in ("%", "percent") else "number"
        for r in s.figures:
            if headline._kind(r.get("unit")) != kind or not headline._fair(value, m[2].replace(",", ""), headline.SIZES[m[3].lower() if m[3] else None], abs(float(r["value"])), True):
                continue
            here = named[r["place"]] or r["place"] == s.place and not any(named.values()) or r["place"] in ends.get((r["measure"], r["category"], r["period"]), ())
            part = not r["category"] or r["category"].lower() in text.lower()
            alike = len(asked & {counts._stem(w) for w in match._tokens(record.label(r["measure"]))})
            rank = here and part, alike, bool(r["category"]), r["period"]
            if here and part and (best is None or rank > best[0]):
                best = rank, r
        if best:
            return best[1]
    return None


def _answer(s, record, book, file) -> list[Point]:
    head, one = s.meta.get("headline") or {}, _subject(s, record)
    if not one:
        return []
    who = WHO.search(str(head.get("asks") or "")) or SAYS_FIRST.search(str(head.get("answers") or ""))
    top = bool(who) and any(who.groups())
    unit, about = one.get("unit", ""), s.measures[one["measure"]]
    same = [r for r in s.figures if r["measure"] == one["measure"] and r["category"] == one["category"]]
    now = sorted(((Decimal(r["value"]), r["place"], r) for r in same if r["period"] == one["period"] and r["period_type"] == one["period_type"] and r["place"] != s.place), key=lambda x: (-x[0], x[1]))
    if not record.many:      # One place: its own parts are compared.
        now = sorted(((Decimal(r["value"]), r["category"], r) for r in s.figures if r["measure"] == one["measure"] and r["category"] and r["period"] == one["period"]), key=lambda x: (-x[0], x[1]))
    name, when, mine = _place if record.many else str, _when(one), one["place"] if record.many else one["category"]
    upper = lambda t: t[:1].upper() + t[1:]
    points, whose = [], one
    if len(now) > 1 and RANGE.search(str(head.get("answers") or "")) and one["category"] == now[0][2]["category"]:
        newest = max((r["period"] for r in same), key=lambda p: (records.period_year(one["period_type"], p) or 0, p))
        rows = sorted((abs(Decimal(r["value"])), r["place"]) for r in same if r["period"] == newest and r["place"] != s.place and float(r["value"]) > 0)
        low, high, half = rows[0], rows[-1], rows[len(rows) // 2]
        points.append(Point(f"It runs from {_money(low[0], unit)} in {_the(name(low[1]))} to {_money(high[0], unit)} in {_the(name(high[1]))}, in {_when(newest, one['period_type'])}. Half of the {len(rows):,} are under {_money(half[0], unit)}.",
                            (*(_number(x[0], unit) for x in (low, high, half)), _number(len(rows)))))
        whose = next(r for r in same if r["period"] == newest and r["place"] == high[1])
    ranked = not points and len(now) > 1 and mine and who
    if ranked:
        rows = now if top else [x for x in now if x[0] > 0][::-1]
        first, second, half = rows[0], rows[1], now[len(now) // 2][0]
        money = lambda v: _money(v, unit, [first[0], second[0]])
        if mine not in [x[1] for x in rows if x[0] == first[0]]:
            points.append(Point(f"{upper(_the(name(first[1])))} comes first in {when}, with {money(first[0])}, and not {_the(name(mine))}.", (_number(first[0], unit),), (name(first[1]),), wrong=True))
        else:
            points.append(Point(f"{upper(_the(name(first[1])))}: {money(first[0])} in {when}. That is first of {len(rows):,}. Next is {_the(name(second[1]))}, with {money(second[0])}. Half of them are under {_money(half, unit)}.",
                                (_number(first[0], unit), _number(second[0], unit), _number(half, unit), _number(len(rows)))))
        if record.many and top:
            points += _but(record, book, one["measure"], first, second)
    elif not points:
        rows = sorted((r for r in same if r["place"] == one["place"] and r["period_type"] == one["period_type"]), key=lambda r: (records.period_year(r["period_type"], r["period"]) or 0, r["period"]))
        money = lambda v: _money(float(v), unit, [float(r["value"]) for r in rows[-2:]])
        points.append(Point("; ".join([f"{upper(_the(_place(one['place'])))}{f', {chr(34)}' + one['category'] + chr(34) if one['category'] else ''}: {money(rows[-1]['value'])} in {_when(rows[-1])}",
                                       *(f"{money(r['value'])} in {_when(r)}" for r in rows[:-1][-3:][::-1])]) + ".", tuple(_number(r["value"], unit) for r in rows)))
    if record.many:
        points += [*_inside(book, one, unit), *_year_end(s, record, one["place"], file), *_elsewhere(s, book, one, file)]
    parts = sorted(((Decimal(r["value"]), r["category"]) for r in s.figures if r["measure"] == whose["measure"] and r["place"] == whose["place"] and r["period"] == whose["period"] and r["category"] and not one["category"]), reverse=True)
    if len(parts) > 1 and record.many:
        points.append(Point(f"The record has its parts, too. {upper(_the(_place(whose['place'])))}: " + ", ".join(f"\"{c}\" {_money(v, unit)}" for v, c in parts[:4]) + ".", tuple(_number(v, unit) for v, _ in parts)))
    if about.get("definition"):
        points.append(Point(f"The record explains this number as: \"{about['definition']}\" The headline can't say more than that."))
    return points


def _inside(book, one, unit) -> list[Point]:
    if not _ours(book, one):
        return []
    now = float(one["value"])
    mine = {u for (_, u), m in book.whose.items() if m == one["measure"]}
    inside = [v for (column, line), held in book.each.items() if counts._whole_of(line, mine) and 0.05 * now < (v := held.get((one["place"], one["period"]), 0)) < now
              and APART.search(f"{book.labels.get((column, line), '')} {book.beside_labels.get((column, line), '')}")]
    return [Point(f"{_money(max(inside), unit)} of that belongs to separate bodies tied to it, which the file calls component units. The government itself has the rest, {_money(now - max(inside), unit)}.",
                  (_number(max(inside), unit), _number(now - max(inside), unit)), words=r"separate|component|\btied\b|\blinked\b|bodies")] if inside else []


def _but(record, book, measure, first, second) -> list[Point]:
    """What would change who comes first."""
    gone, unit = counts.gone(record, book, measure), record.s.measures[measure].get("unit", "")
    bigger = [r for r in gone[2] if float(r.amount(measure)) > float(first[0]) and _sayable(r, _pays(record.s))][:2] if gone and gone[3] else []
    if bigger:
        return [Point(f"{_list([f'{called(r)} ({_money(r.amount(measure), unit)})' for r in bigger])} {'have' if len(bigger) > 1 else 'has'} more in the official file, and no place here matches {'those names' if len(bigger) > 1 else 'that name'}.",
                      tuple(_number(r.amount(measure), unit) for r in bigger), (called(bigger[0]),))]
    return _silent(record, measure, first, unit) or _turned(record, book, first, second, unit)


def _silent(record, measure, first, unit) -> list[Point]:
    """Places that had more in an earlier year than the first one has now, and that have no number for this year."""
    held, period = defaultdict(dict), first[2]["period"]
    for r in record.s.figures:
        if r["measure"] == measure and r["category"] == first[2]["category"] and r["place"] != record.s.place and r["period_type"] == first[2]["period_type"]:
            held[r["place"]][r["period"]] = Decimal(r["value"])
    gone = sorted(((by[max(by)], id, max(by)) for id, by in held.items() if period not in by and max(by) < period and by[max(by)] > first[0]), reverse=True)[:3]
    kind = first[2]["period_type"]
    return [Point(f"{_list([f'{_the(_place(id))} ({_money(v, unit)} in {_when(p, kind)})' for v, id, p in gone])} had more, and {'have' if len(gone) > 1 else 'has'} no number for {_when(period, kind)}.", tuple(_number(v, unit) for v, *_ in gone),
                  tuple(_place(id) for _, id, _ in gone))] if gone else []


def _turned(record, book, first, second, unit) -> list[Point]:
    """A column that the record doesn't use, and with which the second one could be first."""
    a, b, period, best = first[1], second[1], first[2]["period"], None
    here = _ours(book, first[2])
    if not _ours(book, second[2]):
        return []
    like = r"revenue|income|receipt" if re.search(r"taken in|revenue|income|receiv", record.label(first[2]["measure"]), re.I) else r"expen|spen|cost"
    for (column, line), held in sorted(book.each.items()):
        y, x = held.get((b, period), 0), held.get((a, period), 0) if here else None
        words = counts._apart_words(book.labels.get((column, line), line))
        if y > (x or 0) and float(second[0]) + y > float(first[0]) + (x or 0) and y > 0.05 * float(second[0]) and re.search(like, words, re.I) and not re.search(r"total|\bsub", words, re.I) and (best is None or y > best[0]):
            best = y, x, words
    if not best:
        return []
    y, x, words = best
    says = f"That leaves out what the file calls \"{online.shown_name(words, 60)}\". "
    if x is None:
        return [Point(says + f"{_the(_place(b))[:1].upper() + _the(_place(b))[1:]} has {_money(y, unit)} there. Look what {_the(_place(a))} has: it could change who comes first.", (_number(y, unit),), words=r"water|sewer|utilit|business|enterprise|airport|\bfees\b")]
    more = float(second[0]) + y, float(first[0]) + x
    return [Point(says + f"With it, {_the(_place(b))} comes first, {_money(more[0], unit, more)} to {_money(more[1], unit, more)}.", tuple(_number(v, unit) for v in (*more, y, x)), (_place(b),), r"\bcount(?:ed|ing)\b|\bwith\b|includ|\badd|business|water|sewer|airport|\bfees\b")]


def _ours(book, figure) -> bool:
    """Was this figure's own row found? Two cities can have one number in two counties, and then a row can hold them both."""
    return any(r.place == figure["place"] and r.period == figure["period"] and abs(float(r.amount(figure["measure"]) or 0) - float(figure["value"])) <= 1 for r in book.rows)


def _elsewhere(s, book, row, file) -> list[Point]:
    """The same workbook has another sheet about spending with this place on it, such as one for its water and sewer."""
    mine = next((r for r in book.rows if r.place == row["place"] and r.period == row["period"]), None)
    if not mine or s.measures[row["measure"]].get("unit") != "usd":
        return []
    names, county = match._tokens(mine.name), match._tokens(mine.county)
    for doc in dict.fromkeys(str(x.get("doc")) for x in online._replays(s.proof)):
        path, used = file(doc), {x.get("sheet") for x in online._replays(s.proof) if str(x.get("doc")) == doc}
        if not path or counts.documents.kind(path) != "xlsx" or None in used:
            continue
        for sheet in [n for n in counts.documents.sheets(path) if n not in used and re.search(r"fund|enterprise|utilit|spen|expen", n, re.I)][:6]:
            for _, cells in counts.documents._rows(path, sheet):
                words = [match._tokens(v) for v in cells.values()]
                if names in words and (not county or county in words) and sum(online._loose(v) is not None and abs(online._loose(v)) >= 1000 for v in cells.values()) > 1:
                    return [Point(f"That leaves out its \"{online.shown_name(sheet, 40)}\", on another sheet of the same file. Look what that is there, such as water and sewer.", words=r"water|sewer|utilit|business|enterprise|airport|electric|\bfees\b")]
    return []


def _year_end(s, record, place, file) -> list[Point]:
    """This one's year ends on another day than most."""
    months = "January February March April May June July August September October November December".split()
    replayed = {str(x.get("doc")) for x in online._replays(s.proof)}
    for doc in [str(d.get("id")) for d in s.proof.get("documents") or [] if isinstance(d, dict) and str(d.get("id")) not in replayed][:4]:
        path = file(doc)
        try:
            found = counts._day_columns(path, record) if path else {}
        except (counts.documents.CannotRead, counts.documents.NotThere, ValueError, KeyError, IndexError):
            continue
        for column, (seen, first) in found.items():
            if not counts.YEAR_END.search(counts._apart_words(column)):
                continue
            usual = seen.most_common(1)[0][0]
            mine = next((day for day, name in first.items() if day != usual and match._tokens(name) == match._tokens(_place(place))), "")
            month = lambda day: next((months[int(m[1]) - 1] for m in [re.match(r"0?(\d{1,2}?)(\d\d)?$", day)] if m and 1 <= int(m[1]) <= 12), "")
            if mine and month(mine) and month(usual):
                year = str(records.period_year("fiscal_year", max(r["period"] for r in s.figures if r["place"] == place)) or "")
                late = months.index(month(mine)) > months.index(month(usual))      # Filed with years that end in June, a December is the one before.
                return [Point(f"Its year ends in {month(mine)}, and most end in {month(usual)}." + (f" So what the file calls {year} is most likely the year that ended in {month(mine)} {int(year) - 1}. Look it up." if late and year.isdigit() else ""), words=month(mine) + r"|calendar year")]
    return []


# What isn't here

def _out(s, record, book, file) -> list[Point]:
    said, one = [], _subject(s, record)
    about = one["measure"] if one and s.measures[one["measure"]].get("unit") not in records.CANNOT_ADD else ""
    found = (about and counts.gone(record, book, about) or counts.gone(record, book)) if record.many else None
    if found:
        measure, period, gone, adds, amount, share, _ = found
        unit = s.measures[measure].get("unit", "")
        when = _when(period, next((r["period_type"] for r in s.figures if r["period"] == period), ""))
        column = "" if adds else counts._biggest(gone)
        size = lambda r: float(r.amount(measure)) if adds else r.numbers.get(column, 0)
        names = [r for r in sorted(gone, key=lambda r: (-size(r), r.name)) if size(r) > 0 and _sayable(r, _pays(s))]
        show = lambda r: called(r) + counts.beside_ours(record, r) + (f" ({_money(size(r), unit)})" if adds else "")
        if gone and (amount > 0 or not adds):
            text = f"{len(gone):,} name{'s' * (len(gone) != 1)} in the official file {'are' if len(gone) > 1 else 'is'} matched to no place, so {'their numbers aren' if len(gone) > 1 else 'its number isn'}'t here, for {when}" + (f". Together: {_money(amount, unit)}" + (f", {100 * share:.0f}% of the file" if 0.01 <= share < 1 else "") if adds else "")
            said.append(Point(text + (f". The largest: {'; '.join(show(r) for r in names[:4])}." if names else "."), (_number(len(gone)), *((_number(amount, unit), ("percent", 100 * share)) if adds else ()), *(_number(size(r), unit) for r in names[:20] if adds)),
                              # A list of tax rates has codes for shopping districts and other states, and nobody misses those. Which towns it lacks is counted below.
                              (called(names[0]),) if names and not _rates_only(s) else (), "" if names or _rates_only(s) else r"\bmatch",
                              lot=(_number(amount, unit) if adds else _number(len(gone))) + (share,) if share >= (A_LOT if adds else 2 * A_LOT) and not _rates_only(s) else ()))
    silent = tally.Record(copy(s))      # As if nothing were said yet. A point that an author names would be gone otherwise, and its numbers with it.
    silent.s.meta = {**s.meta, OUT: "", "headline": {}}
    for f in counts._beside(silent, book):
        m = re.search(r"has \"([^\"]+)\": (\$[\d.,]+(?: \w+)?) for ([\d,]+) places here in (\S+)\. .*?(?:it\.| )([A-Z][^.]*?) has (\$[\d.,]+(?: \w+)?) there", f.says)
        if m:
            said.append(Point(f"\"{m[1]}\" is a line of its own in the file, and the record doesn't take it: {m[2]} for {m[3]} places in {m[4].replace('FY', '')}, with {m[6]} of it in {m[5]}.", _read(f"{m[2]} {m[3]} {m[6]}"), (m[1],)))
    for f in counts._total(silent, file):
        m = re.search(r"That is (\$[\d.,]+(?: \w+)?) less", f.says)
        if m:
            said.append(Point(f"The publisher's own total for {re.search(r' for (.+?), and the record', f.says)[1].replace('FY', '')} is {m[1]} more than everything here. Does the document say what is in it? The names above may be a part of it.", _read(m[1]), words=r"\btotal\b.*\$|\$.*\btotal\b"))
    return said + _thin(s, record, one["measure"] if one else "") + _nobody_here(s, record)


def _read(text) -> tuple:
    """The numbers in a sentence of our own."""
    return tuple(("usd" if m[1] else "number", float(m[2].replace(",", "")) * headline.SIZES[m[3].lower() if m[3] else None]) for m in headline.NUMBER.finditer(text))


def _thin(s, record, about="") -> list[Point]:
    """Places that have the newest year and not an earlier one that others have."""
    if not record.many:
        return []
    best = None
    for measure in sorted(s.measures, key=lambda m: (m != about, s.measures[m].get("unit") in records.CANNOT_ADD)):      # The headline's own measure, and then one that says who is the largest.
        if best and (best[1] == about or s.measures[measure].get("unit") in records.CANNOT_ADD):
            break
        held, value = defaultdict(set), {}
        for r in s.figures:
            if r["measure"] == measure and not r["category"] and r["place"] != s.place:
                held[r["period"]].add(r["place"])
                value[r["place"], r["period"]] = abs(float(r["value"]))
        if len(held) < 2:
            continue
        newest = max(held)
        size = max(map(len, held.values()))
        for period in held:
            gone = held[newest] - held[period] if period != newest else set().union(*held.values()) - held[newest]
            if len(gone) > max(2, 0.02 * size) and (best is None or len(gone) > best[0]):
                size_of = (lambda p: (registry.place(p).population or 0, p)) if s.measures[measure].get("unit") in records.CANNOT_ADD else (lambda p: (max((v for (q, _), v in value.items() if q == p), default=0), p))
                biggest = max(gone, key=size_of) if len(gone) < 3000 else ""
                best = len(gone), measure, period, biggest, next(r["period_type"] for r in s.figures if r["period"] == period)
    if not best:
        return []
    count, measure, period, biggest, kind = best
    label = str(s.measures[measure].get("label", measure)).strip()
    large = biggest and (registry.place(biggest).population or 0) > 50_000 or count > 0.05 * len(record.places)
    return [Point(f"\"{label}\" has no number in {_when(period, kind)} for {count:,} of the places here" + (f". The {'one with the most people' if s.measures[measure].get('unit') in records.CANNOT_ADD else 'one with the most in other years'} is {_the(_place(biggest))}" if biggest else "") + ".", (_number(count), _number(count - 1)), *(((_place(biggest),) if biggest else (), rf"\b{re.escape(period.replace('FY', ''))}\b") if large else ()))]


def _rates_only(s) -> bool:
    return all(m.get("unit") in records.CANNOT_ADD for m in s.measures.values())


def _nobody_here(s, record) -> list[Point]:
    """Places we know of a kind that is nearly all here."""
    state = s.place.partition("/")[0]
    if not record.many or s.place != state or state not in registry.states():
        return []
    points, rates = [], _rates_only(s)
    for kind in sorted({k for _, k in record.held} - {"state", "", "district"}):
        here = {who for (_, k), by in record.held.items() if k == kind for those in by.values() for who in those}
        none = {"Post-Secondary", "Non-Operating"} - {registry.place(id).function for id in here if registry.place(id)}      # A college isn't missing from a list of school districts.
        known = {p.id: p for p in registry.places(state).values() if p.kind == kind and p.active and p.function not in none}
        gone = sorted((p for id, p in known.items() if id not in here), key=lambda p: (-(p.population or 0), p.id))
        share = len(gone) / len(known) if known else 0
        if gone and (share < 0.2 or rates and share < 0.5):      # With fewer than half of them it is a choice, and "covers" says which.
            names, them = [p.name for p in gone[:3]], f"the {len(known):,} {counts.KINDS[kind]} we know in {registry.place(state).name}"
            large, lot = share > 0.02 or (gone[0].population or 0) > 50_000, ("number", float(len(gone)), share) if rates and share >= 2 * A_LOT else ()
            points.append(Point((f"{len(gone):,} of {them} have no number here. The largest: {_list(names)}." if len(gone) > 3 else f"Of {them}, only {_list(names)} {'have' if len(gone) > 1 else 'has'} no number here.") + " A program can't see why. Look one up in the document before you say.",
                          (_number(len(gone)), _number(len(known)), _number(len(known) - len(gone))), (names[0],) if large else (), lot=lot))
            if not rates:
                break
    return points


# The two sentences

def _claims(text) -> list[tuple]:
    """Each amount of money, and each count of places or names, that a text gives: (its words, kind, digits, size, about, where it ends)"""
    found = []
    for m in headline.NUMBER.finditer(text):
        before, after = text[:m.start()], text[m.end():]
        if LIMIT.search(before) and m[1] and not m[3] or re.match(r" or (?:more|less|fewer)\b", after) or headline.A_NAME.search(before) or re.search(r"[A-Z][\w.]*[ -]$|-$", before) and not m[1] and "," not in m[2] and not OF_THEM.match(after):
            continue
        if m[1] or not m[4] and OF_THEM.match(after) and not re.fullmatch(r"(?:19|20)\d\d", m[2]):
            found.append((m[0].strip(), "usd" if m[1] else "number", m[2].replace(",", ""), headline.SIZES[m[3].lower() if m[3] else None], bool(re.search(r"\b(?:about|around|almost|nearly|roughly|over|more than) $", before, re.I))))
    return found


def _fits(claim, known) -> bool:
    _, kind, digits, size, about = claim
    return any(headline._fair(float(digits) * size, digits, size, f.value, about) for f in known if f.kind == kind)


def _in_covers(point, covers) -> bool:
    """"247 of the 254 counties" in "covers" says that 7 are missing. One number alone, such as "1,080 cities", doesn't say of how many."""
    said = {n for n in point.numbers for c in _claims(covers) if _fits(c, [headline.Fact(*n)])}
    return len(said) > 1


def problems(s, found) -> list[Problem]:
    head, out = s.meta.get("headline") or {}, str(s.meta.get(OUT) or "")
    answers = str(head.get("answers") or "")
    answers, out = ("" if t.startswith("?") else t for t in (answers, out))
    ours = [*found.known, *(headline.Fact(*n) for p in [*found.answer, *found.out] for n in p.numbers)]
    said = []
    for number, hint in found.strangers:
        claim = next((c for c in _claims(answers) if c[0] == number), None)
        if claim and not _fits(claim, ours):
            said.append(Problem("headline", "number", f"\"{number}\" in the headline is in no figure here and in no count. {hint}".strip()))
    covers = str(s.meta.get("covers") or "")
    out_of_it = [p for p in found.out if not _in_covers(p, covers)]
    if found.counted:
        # A number out of the document may well be true. It may stay when the count's own number stands there, too.
        silent = {n[0] for p in out_of_it if p.needed for n in p.numbers if not any(_fits(c, [headline.Fact(*n) for n in p.numbers]) for c in _claims(out))}
        said += [Problem(OUT, "number" if c[1] in silent else "uncounted", f"\"{c[0]}\" in \"leaves_out\" is a number that nobody counted" + (", and the count's own isn't there. Give that one, too, or take yours out." if c[1] in silent else ". Does the document print it?")) for c in _claims(out) if not _fits(c, ours)]
        said += [Problem(OUT, "much", f"\"leaves_out\" doesn't say how much is missing. {p.says}", p) for p in out_of_it if not p.says_how_much(out)]
        silent = [p for p in out_of_it if p.needed and not p.said(f"{out} {answers}") and p not in [x.point for x in said]]
        said += [Problem(OUT, "hides", f"\"{m[0]}\" hides a number. {silent[0].says}", silent[0]) for m in VAGUE.finditer(out) if silent][:1]
    text, told = f"{answers} {out}", [p.point for p in said]
    said += [Problem("headline", "wrong" if p.wrong else "unsaid", f"The headline doesn't say it: {p.says}", p) for p in found.answer if answers and p.needed and not p.said(f"{head.get('asks') or ''} {answers}")]
    said += [Problem(OUT, "unsaid", f"\"leaves_out\" doesn't say it: {p.says}", p) for p in out_of_it if p.needed and not p.said(text) and p not in told]
    return said


def look_over(s, papers, say) -> list[str]:
    """For the checker. A number that nobody counted is refused in a new record. A headline that our own figures speak against waits for a look, and what a neighbor would need is a
    small remark. Returns the headline's numbers that the count stands for."""
    from engine import read
    found, again, why = count(s, papers), f"Run: ./civic words {s.id}", s.proof.get("not_missing")
    why = why if isinstance(why, str) and len(why.split()) > 4 else ""
    docs = [d for d in s.proof.get("documents") or [] if isinstance(d, dict)]
    asked = {str(x.get("doc")) for x in [*online._replays(s.proof), *(t for t in s.proof.get("totals") or [] if isinstance(t, dict))]}      # Those that the count needs.
    unopened = [d for d in papers.docs if not papers.path(d)[0]]
    lenient = not found.counted or bool(asked & set(unopened)) or check.is_published(s.folder)      # What is on the site already was judged by the rules of its day.
    live = any(str(d.get("id")) in asked and not d.get("sha256") for d in docs)      # Its publisher changes the file, so a count can move in an hour. A twentieth of it doesn't.
    for p in problems(s, found):
        if p.kind == "uncounted":
            say("look", "words-uncounted", f'"{p.where}"', p.says, "Say where it comes from, or take it out.", "source.json")
        elif p.kind == "unsaid":
            say("look", "words-unsaid", f'"{p.where}"', p.says, "Would a neighbor get it wrong? Then say it, in your own words.", "source.json")
        elif p.kind == "much" and why:
            say("look", "words-much", f'"{p.where}"', f"{p.says} The author says why that isn't missing: \"{read._clean(why, 300)}\"", "Is that so? Look at the names in the official file.", "source.json")
        else:
            say("look" if lenient or p.kind == "wrong" or live and p.kind != "much" else "fix", "words", f'"{p.where}"', p.says,
                again + (". Never write that something is missing when it isn't. If the file prints it twice, or it is another kind of row, say so in \"not_missing\" in proof.json." if p.kind == "much" else ""), "source.json")
    if unopened:
        say("look", "words-unopened", '"headline"', f"{len(unopened)} of the documents didn't open here, so not everything in the headline and \"leaves_out\" could be counted again.", again, "source.json")
    vouched = [headline.Fact(*n) for p in [*found.answer, *found.out] for n in p.numbers]      # Another place's figure stands for nothing here.
    said = _claims(str((s.meta.get("headline") or {}).get("answers") or ""))
    near = " ".join(p.says for p in found.answer if any(_fits(c, [headline.Fact(*n) for n in p.numbers]) for c in said)).lower()
    return [number for number, _ in found.strangers if any(c[0] == number and _fits(c, vouched) for c in said) or number.lower() == "half" and "half of" in near]
