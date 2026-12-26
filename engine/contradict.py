"""Pairs of official numbers that have to fit together, such as what a place spent on police and what it paid its police.

registry/pairs.json lists them: the two sides, the test, what a failed one marks and the sentence a reader gets. `hold` tests one
place against one row, wherever its numbers come from. The national database runs it over every place, and ./civic check over a
contributor's numbers beside the national ones. A new pair is a new row.

A row marks with one of two kinds of note. A number with "contradicts" is told, with that sentence, to somebody who asks for it.
It never opens a page, stands beside another place, ranks, or counts in the middle of places of similar size. One with "context"
only has the sentence beside it. A row that says "ask" marks nothing, and only ./civic check asks the contributor about it.

A side can also be the states' own tables, by record: `held_by`. Those aren't in the national database, so they are read from places/.
"""
import json
import re
from collections import defaultdict, namedtuple
from functools import lru_cache

from . import facts, national, registry, source

TABLE = registry.FOLDER / "pairs.json"
MARK = "contradicts"
ASK = "ask"
SPENT, JOBS = "us/spending-governments/spending", "us/services-government-jobs/"
SIDES = ("one", "other")
FEW = 8


def survey_around(year, ends):
    """The last year of the five-year survey that has this year in its middle."""
    end = str(int(year[:4]) + 2)
    return end if end in ends else ""


def year_of(period):
    """The year that a period ends in: 2024 for "FY2024", "2024" and "2023-24"."""
    first = int(re.search(r"\d{4}", period)[0])
    return first + 1 if re.fullmatch(r"\d{4}-\d\d", period) and int(period[5:]) == (first + 1) % 100 else first


def closest_year(period, others, apart=1):
    near = min(others, key=lambda p: (abs(year_of(p) - year_of(period)), p), default="")
    return near if near and abs(year_of(near) - year_of(period)) <= apart else ""


CENSUS_YEAR, CLOSEST = "the Census Bureau's year", "the closest year"


def filed_under(rule, period, number):
    """The Bureau's 2022 holds every government's year that ended from July 2021 to June 2022, so a town's 2021 is in it. Its manual says so in chapter 3."""
    if rule["when"] != CENSUS_YEAR:
        return period
    end = number.through or (f"{period}-12" if len(period) == 4 else f"{year_of(period)}-06")
    return str(int(end[:4]) + (end[5:7] > "06"))


# Which period of the other number a period of the one is held against.
WHEN = {
    "the same period": lambda period, others: period if period in others else "",
    "the closest March": national.closest_march,
    "the five years around it": survey_around,
    "the same year": lambda period, others: closest_year(period, others, 0),
    CLOSEST: closest_year,
    CENSUS_YEAR: lambda period, others: closest_year(period, others, 2),
}

Number = namedtuple("Number", "value through line measure category by", defaults=("", None, "", "", ""))
Doubt = namedtuple("Doubt", "number place category period says refused")
Mark = namedtuple("Mark", "place measure category period kind note")


@lru_cache(maxsize=1)
def table():
    return tuple(json.loads(TABLE.read_text(encoding="utf-8")))


def _of_states(rule):
    return "held_by" in rule["one"]


def told():
    """The rows that mark a number for readers. The others only ask a contributor."""
    return [rule for rule in table() if rule["mark"] != ASK]


def of_states():
    """The states' own records that a mark on a national number is made from. A build that keeps its national tables has to make them again when one of these changes."""
    named = {m for rule in told() for m in (*rule["one"].get("held_by", ()), *((rule["total"]["bill"],) if "total" in rule else ()))}
    return sorted({m.rsplit("/", 1)[0] for m in named})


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
        return {"usd": _money, "percent": "{:.1f}%".format}.get(self.rule["unit"], facts.count)

    def words(self):
        rule, one, other = self.rule, self.one.value, self.other.value
        shown = self.shown
        year = re.search(r"\d{4}", self.period)[0]
        end = self.other.through or f"{year}-12-31"
        when = in_words if _of_states(rule) else spoken
        said = dict(one=shown(one), other=shown(other), what=facts.BIG.get(self.category, self.category.lower()),
                    one_when=when(self.period, self.one.through), other_when=when(self.other_period, self.other.through),
                    by=self.one.by, other_end=f"{facts.MONTHS[int(end[5:7]) - 1]} {end[:4]}", year=year, share=share(one / other) if other else "", source=rule["source"])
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
            note = "measure" in self.rule[side] and self.says(side)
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


def in_words(period, through):
    """"in 2024", "in the year ending June 2024" or "in the 2023-24 school year"."""
    if re.fullmatch(r"\d{4}-\d\d", period):
        return f"in the {period} school year"
    return facts.lower(facts.when(through)) if through else f"in {period.removeprefix('FY')}"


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
        under = filed_under(rule, period, one)
        when = near(under, periods[their])
        other = when and others[their, when]
        # Some national tables have only each fifth year. Only the closest of our years is held against it, because a levy can double in two.
        if when and rule["when"] in (CENSUS_YEAR, CLOSEST) and near(when, {filed_under(rule, p, n) for (c, p), n in ones.items() if c == category}) != under:
            continue
        if not other or year_of(when) < rule.get("since", 0) or any(n.value < rule[side].get("least", n.value) for side, n in (("one", one), ("other", other))):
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
        if "held_by" in side:
            pks = {name: pk for pk, name in self.db.execute("SELECT pk,id FROM places")}
            yield from sorted((pks[name], held) for name, held in _states(json.dumps(side)).items() if name in pks and place in (None, pks[name]))
            return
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
    for rule in rules or told():
        out = {pk for name in rule.get("leave_out", ()) for pk, in db.execute("SELECT pk FROM places WHERE id=?", (name,))}
        thirds = {pk: {period: n.value for (_, period), n in held.items()} for pk, held in numbers.of(_third(rule), place)} if _third(rule) else {}
        others = numbers.of(rule["other"], place)
        at, their = next(others, (None, None))
        if at is None:
            continue
        for pk, ones in numbers.of(rule["one"], place):
            while at is not None and at < pk:
                at, their = next(others, (None, None))
            if at == pk and pk not in out:
                yield from hold(rule, pk, ones, their, thirds.get(pk))


def totals(db, rules=None):
    """A mark for each total that a doubted part of it makes wrong, for the rows with "total". What the total would be is the Bureau's total,
    minus its number for the part, plus the other office's. A total that is `off` times too high or too low is one that nobody should quote."""
    numbers = _Numbers(db)
    for rule in (r for r in rules or told() if "total" in r):
        total = rule["total"]
        held = dict(numbers.of(total))
        bills = {pk: [n.value for n in of.values()] for pk, of in numbers.of({"held_by": {total["bill"]: ""}, "category": ""})}
        out = {pk for pk, state in db.execute("SELECT pk,state FROM places") if state in total["not_in"]}
        for pair in find(db, [rule]):
            whole = held.get(pair.place, {}).get((total["category"], pair.other_period))
            if pair.place in out or not whole:
                continue
            right = whole.value - pair.other.value + pair.one.value
            if right > 0 and right / total["off"] < whole.value < right * total["off"]:
                continue
            others_in_it = any(0.75 <= pair.other.value / bill <= 1.25 for bill in bills.get(pair.place, ()) if bill)
            says = total["says_bill" if others_in_it and pair.other.value > pair.one.value else "says"].format(**pair.words())
            yield Mark(pair.place, total["measure"], total["category"], pair.other_period, rule["mark"], says)


def against(source_id, measures, values, fetch=False):
    """The numbers of a contributor's folder that don't fit an official one for the same place, or another one of its own.
    `values` is what check.py keeps: {(place, measure, category, period type, period): (value, line, status, through, doc)}."""
    for rule in table():
        mine = {}
        for side in SIDES:
            theirs = {name: _category(rule[side], source_id, name, m) for name, m in measures.items() if f"{source_id}/{name}" not in rule.get("leave_out", ())}
            mine[side] = defaultdict(dict)
            for (place, name, category, kind, period), (value, line, status, through, _) in values.items() if set(theirs.values()) - {None} else ():
                if theirs.get(name) in ("*", category) and _is_number(value) and not (_of_states(rule) and (not kind.endswith("_year") or status == "partial")):
                    mine[side][place][category if theirs[name] == "*" else rule[side]["category"], period] = Number(float(value), through, line, name, category)
        places = {place for side in SIDES if rule[side].get("says") for place in mine[side]} - set(rule.get("leave_out", ()))
        if not places:
            continue
        held = {side: _national(rule[side], places, fetch) if "measure" in rule[side] else {} if mine[side] else _states(json.dumps(rule[side])) for side in SIDES}
        thirds = _national(_third(rule), places, fetch) if _third(rule) else {}
        found = [(side, pair) for place in sorted(places) for side, pair in _unfit(rule, place, mine, held, thirds)]
        both = sum(1 for place in places if all(mine[side].get(place) or held[side].get(place) for side in SIDES))
        # When most places don't fit, the measure counts something else, and that is one question and not a thousand.
        most = _of_states(rule) and both >= FEW and len({pair.place for _, pair in found}) > both / 2
        for side, pair in found[:1] if most else found:
            number = getattr(pair, side)
            so = f" It is the same for most of the {both:,} places here, so this measure may count something else than its name says." if most else ""
            yield Doubt(number, pair.place, number.category, pair.period if side == "one" else pair.other_period, f"{pair.shown(number.value)}. {pair.says(side)}{so}", rule.get("refuse", False))


def _unfit(rule, place, mine, held, thirds):
    """The pairs of one place that don't fit, each with the side that is the contributor's."""
    ones, others = ({**held[side].get(place, {}), **mine[side].get(place, {})} for side in SIDES)
    for pair in hold(rule, place, ones, others, {period: n.value for (_, period), n in thirds.get(place, {}).items()}):
        side = next((side for side in SIDES if getattr(pair, side).line is not None and pair.says(side)), None)
        if side:
            yield side, pair


def _category(side, source_id, name, measure):
    """The category under which a contributor's measure holds this side of a row, or None when it doesn't. `held_by` names measures we
    have. A new one says so with same_as. `like` takes one that says nothing, by the words that describe it."""
    held, said, like = side.get("held_by", {}), measure.get("same_as"), side.get("like")
    if f"{source_id}/{name}" in held:
        return held[f"{source_id}/{name}"]
    meant = f"{source_id}/{name}" == side.get("measure") or (said == side.get("same_as") if said else bool(like) and all({**measure, "name": name}.get(k) == v for k, v in like.items()))
    return side["category"] if meant else None


def _is_number(value):
    return re.fullmatch(r"-?\d+(\.\d+)?", value) is not None


@lru_cache(maxsize=None)
def _states(side):
    """What the states' own tables say for a side with `held_by`: {place: {(category, period): Number}}. The first record that has a year of a place tells it."""
    side, held = json.loads(side), defaultdict(dict)
    for measure, category in side["held_by"].items():
        where, name = measure.rsplit("/", 1)
        folder = source.PLACES / where
        if not (folder / "source.json").is_file():
            continue
        meta = source.read(folder, figures=False).meta
        for row in source.rows(folder, meta):
            if row["measure"] == name and row["category"] == category and row["period_type"].endswith("_year") and row["status"] != "partial":
                held[row["place"]].setdefault((side["category"], row["period"]), Number(float(row["value"]), row.get("through", ""), None, name, category, meta["publisher"]))
    return dict(held)


def _national(side, places, fetch):
    """The official numbers for one side of a row. With `share`, only the part of each that belongs to one of the governments on a bill."""
    held, parts = defaultdict(dict), defaultdict(dict)
    if "share" in side:
        for row in national.of_places(side["share"]["measure"], places, fetch):
            parts[row["place"], row["period"]][row["category"]] = float(row["value"])
    for row in national.of_places(side["measure"], places, fetch):
        if side["category"] in ("*", row["category"]):
            times = 1
            if "share" in side:
                part = parts[row["place"], row["period"]]
                if not part.get("") or side["share"]["category"] not in part:
                    continue
                times = part[side["share"]["category"]] / part[""]
            held[row["place"]][row["category"], row["period"]] = Number(float(row["value"]) * times, row.get("through", ""))
    return held


def write(db):
    """The notes for every marked number. Runs when every national record is in the database, so a new year gets its marks by itself."""
    ids = dict(db.execute("SELECT id,pk FROM measures"))
    for rule in told():
        marks = [*(m for pair in find(db, [rule]) for m in pair.marks()), *totals(db, [rule])]
        db.executemany("""INSERT INTO notes SELECT ?1,?2,?3,?4,?5,?6 WHERE EXISTS (SELECT 1 FROM observations o JOIN periods d ON d.pk=o.period JOIN categories c ON c.pk=o.category
            WHERE o.place=?1 AND o.measure=?2 AND c.category=?3 AND d.period=?4)""", [m._replace(measure=ids.get(m.measure)) for m in marks])
        print(f"{len(marks):,} notes on numbers that don't fit: {rule['id']}", flush=True)
