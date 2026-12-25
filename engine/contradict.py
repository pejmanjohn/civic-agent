"""Pairs of official numbers that have to fit together, such as what a place spent on police and what it paid its police.

registry/pairs.json lists them: the two sides, the test, what a failed one marks and the sentence a reader gets. `hold` tests one
place against one row, wherever its numbers come from. The national database runs it over every place, and ./civic check over a
contributor's numbers beside the national ones. A new pair is a new row.

A row marks with one of two kinds of note. A number with "contradicts" is told, with that sentence, to somebody who asks for it.
It never opens a page, stands beside another place, ranks, or counts in the middle of places of similar size. One with "context"
only has the sentence beside it.
"""
import json
import re
from collections import defaultdict, namedtuple
from functools import lru_cache

from . import facts, national, registry

TABLE = registry.FOLDER / "pairs.json"
MARK = "contradicts"
SPENT, JOBS = "us/spending-governments/spending", "us/services-government-jobs/"
SIDES = ("one", "other")


def survey_around(year, ends):
    """The last year of the five-year survey that has this year in its middle."""
    end = str(int(year[:4]) + 2)
    return end if end in ends else ""


# Which period of the other number a period of the one is held against.
WHEN = {
    "the same period": lambda period, others: period if period in others else "",
    "the closest March": national.closest_march,
    "the five years around it": survey_around,
}

Number = namedtuple("Number", "value through line measure", defaults=("", None, ""))
Mark = namedtuple("Mark", "place measure category period kind note")


@lru_cache(maxsize=1)
def table():
    return tuple(json.loads(TABLE.read_text(encoding="utf-8")))


def fits(rule, one, other, third=None, before=None):
    """Can both be true? `third` is what the row names beside the two, such as the survey's own margin, and `before` is the other number in the count before."""
    if one >= rule.get("at_least", 0) * other and ("at_most" not in rule or one <= rule["at_most"] * other):
        return True
    if "beyond" in rule:
        return third is None or abs(one - other) <= third
    new = rule.get("unless_new")
    return bool(new) and (before is None or before < new["under"] * other and (third is None or other <= new["at_most"] * third))


def _third(rule):
    """The measure of a third number that a row's test needs, if it does."""
    return rule.get("beyond") or rule.get("unless_new")


class Pair(namedtuple("Pair", "rule place category period other_period one other third before")):
    """Two numbers of one place that don't fit."""

    def says(self, side):
        """What stands beside one of the two, or nothing when the row doesn't mark that side."""
        text = self.rule[side].get("says")
        return text and text.format(**self.words())

    def page(self, who, service=""):
        """Both numbers in a page's own words, for somebody who hasn't seen either."""
        return self.rule["page"].format(**self.words(), who=who, service=service)

    @property
    def shown(self):
        return _money if self.rule["unit"] == "usd" else facts.count

    def words(self):
        rule, one, other = self.rule, self.one.value, self.other.value
        shown = self.shown
        year = re.search(r"\d{4}", self.period)[0]
        end = self.other.through or f"{year}-12-31"
        said = dict(one=shown(one), other=shown(other), what=facts.BIG.get(self.category, self.category.lower()),
                    one_when=spoken(self.period, self.one.through), other_when=spoken(self.other_period, self.other.through),
                    other_end=f"{facts.MONTHS[int(end[5:7]) - 1]} {end[:4]}", year=year, share=share(one / other) if other else "", source=rule["source"])
        if rule["when"] == "the closest March":
            said["other_a_year"] = shown(other * national.MARCHES_IN_A_YEAR)
        if "beyond" in rule:
            said.update(margin=shown(self.third), survey_start=int(self.other_period) - 4, survey_end=self.other_period)
        if self.before is not None:
            said["before"] = shown(self.before)
        return said

    def marks(self):
        """A note for each number that this pair marks. The other measures of the same people, such as the number of workers, get theirs too."""
        for side, category, period in (("one", self.rule["one"]["category"], self.period), ("other", self.rule["other"]["category"], self.other_period)):
            note = self.says(side)
            for measure in (self.rule[side]["measure"], *self.rule[side].get("also", ())) if note else ():
                yield Mark(self.place, measure, self.category if category == "*" else category, period, self.rule["mark"], note)


def _money(v):
    """The Bureau subtracts some corrections, so 18 of these numbers are below zero, such as Modesto's buses in 2022."""
    return ("minus " if v < 0 else "") + facts.money(v)


def spoken(period, through):
    """"March 2025", "in the year ending June 2024" or "2024"."""
    if re.fullmatch(r"\d{4}-\d\d", period):
        return f"{facts.MONTHS[int(period[5:]) - 1]} {period[:4]}"
    if period.startswith("FY"):
        return facts.lower(facts.when(through)) if through else f"in fiscal {period[2:]}"
    return period


def share(times):
    """Before the thing it is a share of: "45% of", "43 times"."""
    if times >= 1.5:
        return f"{times:,.0f} times" if times >= 9.95 else f"{times:.1f} times".replace(".0 ", " ")
    return "less than 0.01% of" if times < 0.0001 else f"{100 * times:.2f}% of" if times < 0.001 else f"{facts.percent(100 * times)} of"


def hold(rule, place, ones, others, thirds=None):
    """Every pair of one place that doesn't fit. Each side is {(category, period): Number}, and thirds are {period: number}."""
    periods = defaultdict(set)
    for category, period in others:
        periods[category].add(period)
    every, near = rule["one"]["category"] == "*", WHEN[rule["when"]]
    for (category, period), one in ones.items():
        their = category if every else rule["other"]["category"]
        if every and not category or not every and category != rule["one"]["category"] or their not in periods:
            continue
        when = near(period, periods[their])
        other = when and others[their, when]
        if not other or any(n.value < rule[side].get("least", n.value) for side, n in (("one", one), ("other", other))):
            continue
        third = (thirds or {}).get(when)
        earlier = max((p for p in periods[their] if p < when), default="") if "unless_new" in rule else ""
        before = others[their, earlier].value if earlier else None
        if not fits(rule, one.value, other.value, third, before):
            yield Pair(rule, place, category, period, when, one, other, third, before)


class _Numbers:
    """The numbers of the national database, place by place."""

    def __init__(self, db):
        self.db = db
        self.measures, self.categories = (dict(db.execute(f"SELECT {x},pk FROM {t}")) for x, t in (("id", "measures"), ("category", "categories")))
        self.names = {pk: name for name, pk in self.categories.items()}
        self.periods, self.ends = (dict(db.execute(f"SELECT pk,{x} FROM {t}")) for x, t in (("period", "periods"), ("through", "editions")))

    def of(self, side, place=None):
        """(place, {(category, period): Number}) for one side of a row, in the order of places. `place` asks for one only."""
        every = side["category"] == "*"
        at, held = None, {}
        for pk, name, period, value, edition in self.db.execute(
                f"""SELECT o.place,o.category,o.period,o.value,o.edition FROM places p CROSS JOIN observations o ON o.place=p.pk AND o.measure=?{"" if every else " AND o.category=?"}
                {"" if place is None else "WHERE p.pk=?"} ORDER BY p.pk""",
                (self.measures.get(side["measure"]), *([] if every else [self.categories.get(side["category"])]), *([] if place is None else [place]))):
            if pk != at:
                if held:
                    yield at, held
                at, held = pk, {}
            held[self.names[name], self.periods[period]] = Number(value, self.ends[edition])
        if held:
            yield at, held


def find(db, rules=None, place=None):
    """Every pair of the national database that doesn't fit, or those of one place. A place is the number the database has for it."""
    numbers = _Numbers(db)
    for rule in rules or table():
        out = {pk for name in rule.get("leave_out", ()) for pk, in db.execute("SELECT pk FROM places WHERE id=?", (name,))}
        thirds = {pk: {period: n.value for (_, period), n in held.items()} for pk, held in numbers.of(_third(rule), place)} if _third(rule) else {}
        others = numbers.of(rule["other"], place)
        at, their = next(others, (None, None))
        for pk, ones in numbers.of(rule["one"], place):
            while at is not None and at < pk:
                at, their = next(others, (None, None))
            if at == pk and pk not in out:
                yield from hold(rule, pk, ones, their, thirds.get(pk))


def against(source_id, measures, values, fetch=False):
    """The numbers of a contributor's folder that don't fit an official one for the same place, as (number, place, category, period, sentence).
    `values` is what check.py keeps: {(place, measure, category, period type, period): (value, line, status, through, doc)}."""
    for rule in table():
        mine = {}
        for side in SIDES:
            theirs = {name for name, m in measures.items() if f"{source_id}/{name}" == rule[side]["measure"] or _means(rule[side], m)}
            mine[side] = defaultdict(dict)
            for (place, name, category, _, period), (value, line, _, through, _) in values.items() if theirs else ():
                if name in theirs and _is_number(value):
                    mine[side][place][category, period] = Number(float(value), through, line, name)
        places = {place for side in SIDES if rule[side].get("says") for place in mine[side]} - set(rule.get("leave_out", ()))
        if not places:
            continue
        held = {side: _national(rule[side], places, fetch) for side in SIDES}
        thirds = _national(_third(rule), places, fetch) if _third(rule) else {}
        for place in sorted(places):
            ones, others = ({**held[side].get(place, {}), **mine[side].get(place, {})} for side in SIDES)
            for pair in hold(rule, place, ones, others, {period: n.value for (_, period), n in thirds.get(place, {}).items()}):
                for side, period in (("one", pair.period), ("other", pair.other_period)):
                    number = getattr(pair, side)
                    if number.line is not None and pair.says(side):
                        yield number, place, pair.category if rule[side]["category"] == "*" else rule[side]["category"], period, f"{pair.shown(number.value)}. {pair.says(side)}"
                        break


def _means(side, measure):
    """Does a contributor's measure mean this side of a row? It says so with same_as. `like` takes one that says nothing: whatever was
    really spent under the Bureau's own word for a purpose."""
    said, like = measure.get("same_as"), side.get("like")
    return said == side.get("same_as") if said else bool(like) and all(measure.get(k) == v for k, v in like.items())


def _is_number(value):
    return re.fullmatch(r"-?\d+(\.\d+)?", value) is not None


def _national(side, places, fetch):
    held = defaultdict(dict)
    for row in national.of_places(side["measure"], places, fetch):
        if side["category"] in ("*", row["category"]):
            held[row["place"]][row["category"], row["period"]] = Number(float(row["value"]), row.get("through", ""))
    return held


def write(db):
    """The notes for every marked number. Runs when every national record is in the database, so a new year gets its marks by itself."""
    ids = dict(db.execute("SELECT id,pk FROM measures"))
    for rule in table():
        marks = [m for pair in find(db, [rule]) for m in pair.marks()]
        db.executemany("""INSERT INTO notes SELECT ?1,?2,?3,?4,?5,?6 WHERE EXISTS (SELECT 1 FROM observations o JOIN periods d ON d.pk=o.period JOIN categories c ON c.pk=o.category
            WHERE o.place=?1 AND o.measure=?2 AND c.category=?3 AND d.period=?4)""", [m._replace(measure=ids.get(m.measure)) for m in marks])
        print(f"{len(marks):,} notes on numbers that don't fit: {rule['id']}", flush=True)
