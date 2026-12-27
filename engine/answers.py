"""Question pages: worked-out answers in which every number comes from a query.

Each page has page.md and data.py with build(db) returning PageData.
Older folders can still supply answer.py with build(db) returning Answer.

Text uses {key} placeholders for figures. The build fails when a placeholder has
no figure, a figure is never used, or prose contains a digit that is not a
placeholder or a declared literal. So a number on the site cannot drift from the
data, and nobody can type one in by hand.

Washington's pages are in places/wa/answers and read build/wa.db. Pages about the
whole country are in places/us/answers and read build/kept/national.db: the directory
of places and the national publications, with no state's or town's own source and no
place cards. So a page about the country changes only when a national record does,
and the build keeps it until then.

A page about the country that has to know where a record of the places' own is loaded
says so in data.py, with LOADED = ("results",). It then finds a table
coverage(place, record, own) with one row for each such place, and is made again
when that list changes. It can read nothing else about states and towns.

A page that needs more of what states and towns added, such as the receipts, says
ALL_RECORDS = True. It reads build/us.db, and is made again in every build.

    python3 -m engine.answers               build every answer
    python3 -m engine.answers <slug>        build one, wherever it is
    python3 -m engine.answers us/<slug>     build the country's, when Washington has one by that name
"""

from __future__ import annotations

import contextlib
import importlib.util
import io
import json
import re
import shutil
import sqlite3
import sys
from collections import defaultdict
from dataclasses import MISSING, asdict, dataclass, field
from functools import partial
from pathlib import Path

from engine.kept import LOADED, NATIONAL
from engine.story import read_story

ROOT = Path(__file__).resolve().parents[1]
ANSWERS = ROOT / "places/wa/answers"
DB = ROOT / "build" / "wa.db"
OUT = ROOT / "build" / "answers"


@dataclass(frozen=True)
class Home:
    """Whose questions these are: one state's, or the country's."""

    id: str
    pages: Path
    db: Path
    out: Path


HOMES = {home.id: home for home in (
    Home("wa", ANSWERS, DB, OUT),
    Home("us", ROOT / "places/us/answers", NATIONAL, OUT / "us"),
)}

TOPICS = {"state", "places", "schools", "taxes", "payments", "people", "safety", "elections"}

# What each chart is for. The site draws them all in one style.
CHARTS = {
    "bars": "Ranked amounts, one bar each",
    "columns": "One amount per period; partial periods are marked",
    "lines": "Up to four series over time",
    "dots": "Every place on one scale, a few of them named",
    "steps": "How one number becomes another, piece by piece",
    "shares": "Parts of one whole",
    "slip": "A property tax receipt, for a page's 'your place' block",
    "pace": "Money over time against prices and population. The house chart",
    "grew": "Which parts grew, ranked, and whether each beat prices",
    "multiples": "Many places on one scale",
    "scatter": "Two measures for every place",
    "map": "Counties shaded by value",
    "versus": "Two places side by side",
    "strands": "Every state over time in quiet lines, a few picked out, and the reader's own",
    "dotmap": "One dot for each place on a map of the country, in one of two colors",
    "tally": "One dot for each thing counted, two counts side by side at the same size",
}
UNITS = {"usd", "usd_per_person", "usd_per_student", "usd_per_1000_av", "percent", "count", "times", "index"}
ONE_PLACE = {"bars", "columns", "lines", "versus", "slip"}  # charts that need only the reader's own place
IN_A_FILE = 400  # places in one file for the "your place" box
FEW = 1000  # places of one kind that a page can name one by one
HEADLINE = 20  # words in heavy type on a page about the country. When everything is heavy, nothing is the answer
PLACE_KINDS = {"city", "county", "school", "town", "district", "state"}


class AnswerError(ValueError):
    pass


@dataclass
class Figure:
    value: float
    unit: str
    period: str          # as a reader would say it: "July 2025 to June 2026"
    source_id: str
    sql: str
    params: tuple = ()
    status: str = "final"
    exact: bool = False  # show every digit instead of "$5.7 billion"


def display(figure: Figure) -> str:
    """The words a reader sees. The site shows this string and never rounds on its own."""
    value, unit = figure.value, figure.unit
    if unit not in UNITS:
        raise AnswerError(f"display() has no words for the unit {unit!r}. Without this it would add a dollar sign.")
    if unit == "percent":
        return f"{value:.1f}%" if figure.exact or abs(value) < 2 else f"{value:.0f}%"
    if unit == "times":
        return f"{value:.1f} times"
    if unit == "count":
        return f"{value:,.0f}"
    if unit == "index":  # a test score or its change, where a tenth of a point matters
        return f"{value:,.1f}"
    if unit == "usd_per_1000_av":
        return f"${value:,.2f}"
    if value < 0:
        raise AnswerError(f"say 'below zero' in words and pass a positive amount: {figure.sql}")
    if unit == "usd" and not figure.exact:
        if value >= 999_500_000:
            return f"${value / 1e9:,.1f} billion"
        if value >= 1e6:
            return f"${value / 1e6:,.1f} million" if value < 9_950_000 else f"${value / 1e6:,.0f} million"
    return f"${value:,.0f}"


@dataclass
class Point:
    label: str
    value: float
    partial: bool = False
    note: str = ""
    link: str = ""       # a page on this site, such as /wa/spokane
    highlight: bool = False
    size: float | None = None        # dots: sets the area, such as residents
    x: float | None = None           # scatter: where it sits from left to right
    named: bool = False              # name it without coloring it
    second: bool = False             # the other place in a comparison, drawn in ink
    sub: str = ""                    # small words after the label
    more: list[str] = field(default_factory=list)  # extra tooltip lines
    unit: str = ""                   # versus: each row can have its own
    part_of: str = ""                # bars: the total this is a part of. The site adds it up and draws it above its parts


@dataclass
class Series:
    name: str
    points: list[Point]
    place: str = ""      # strands: the id of the state this line is about, such as "oh"


@dataclass
class Chart:
    kind: str
    title: str           # what the chart shows, as a sentence
    unit: str
    series: list[Series]
    source_ids: list[str]
    note: str = ""
    lead: str = ""                   # lines, multiples: the series drawn in blue
    ref: dict | None = None          # {"value", "label"}: a dashed line across the chart
    compare: Series | None = None    # multiples: one line in every panel
    x: dict | None = None            # scatter: {"label", "unit", "log"}
    breaks: list[float] = field(default_factory=list)
    suffix: str = ""
    noun: str = ""
    measure: str = ""
    zero: bool = False
    plus: bool = False
    # pace only. Pass dollars as spent. The site works out the rest.
    prices: Series | None = None
    people: Series | None = None
    incomes: Series | None = None
    keep_up: list[str] = field(default_factory=list)
    people_words: dict | None = None  # {"one": "student", "many": "enrollment"}
    look: str = ""
    result: dict | None = None        # {"title", "unit", "series", "source_ids"}: what the money bought
    verb: str = ""                   # pace: spent, billed, collected or paid
    forecast: dict | None = None     # columns, lines, pace: {"from": first projected label, "note": optional text}
    # shares: {"value", "label", "answer" (optional, drawn in blue)}: amounts to hold the whole against
    marks: list[dict] = field(default_factory=list)
    # Words on the chart, from the @ lines under it in page.md: {"from", "to" (optional), "text"}.
    callouts: list[dict] = field(default_factory=list)
    picked: list[str] = field(default_factory=list)  # strands: the lines the page is about, blue and named
    # dotmap: {"oh": [[latitude, longitude, 0 or 1], ...]}, and what 0 and 1 mean. 0 is the answer, drawn in blue.
    dots: dict[str, list] = field(default_factory=dict)
    sides: list[str] = field(default_factory=list)


@dataclass
class PlaceRow:
    id: str              # "spokane", "king-county" or "17001". For the country the whole address: "or/eugene", or "or" for a state
    kind: str
    name: str
    figures: dict[str, Figure]
    sub: str = ""
    county: str = ""
    link: str = ""
    value: float | None = None
    size: float | None = None
    x: float | None = None
    values: list[float | None] = field(default_factory=list)
    bars: list[Point] = field(default_factory=list)
    beside: list[Point] = field(default_factory=list)  # versus: what to set each of the bars against, with the same labels
    at: list[float] = field(default_factory=list)  # latitude and longitude, for a page with a map of dots
    say: str = ""        # leave empty to use the block's sentence
    names: dict[str, str] = field(default_factory=dict)  # names from the registry that fill {braces} in say, such as a district's


@dataclass
class Places:
    """The reader picks a place and the sentence and chart rewrite themselves."""

    question: str        # with {place} in it
    sentence: str        # with {figure} names that every row defines; put the key one in **bold**
    start: str
    chart: dict          # as PlaceBlock.chart in site/src/lib/place.ts
    rows: list[PlaceRow]
    # {"oh": "oh/franklin-county"}: the place a reader in that state sees, named as an example, until they pick their own.
    examples: dict[str, str] = field(default_factory=dict)


@dataclass
class Outside:
    """A statement our data cannot prove, with the page that supports it."""

    claim: str
    title: str
    url: str
    section: str = ""    # the short name of the section it supports, from a ### line in the list


@dataclass
class Answer:
    slug: str
    topic: str
    question: str        # the words a resident would use
    answer: str          # one or two sentences with the number in them
    figures: dict[str, Figure]
    # {"text"}, {"chart"}, {"place"} or {"heading"}. A text can have "notes": [{"at": how many characters
    # into the text it belongs, "text"}], shown beside it. A heading with an "answer" is a small
    # question and answer of its own. Optional: "key" (the blue figure), "contents" (short name) and
    # "part" (names a group of sections, starting here). {"steps"} is a numbered list and {"quiz"} holds
    # multiple-choice questions.
    body: list[dict]
    charts: dict[str, Chart]
    leaves_out: list[str]
    outside: list[Outside] = field(default_factory=list)
    literals: list[str] = field(default_factory=list)
    ask_next: list[str] = field(default_factory=list)
    related: list[str] = field(default_factory=list)
    places: dict[str, Places] = field(default_factory=dict)
    how_we_know: list[str] = field(default_factory=list)
    not_found: list[str] = field(default_factory=list)
    written: list[str] = field(default_factory=list)  # one day, such as "December 27, 2026". It stands at the top of the page
    story: dict = field(default_factory=dict)  # slides, from story.md. See story.py


# us.db keeps one number for each place, measure and period, and no names beside them. `f` puts the names back.
# `measure` is the measure without "us/", such as 'spending-schools/current'. A total has category ''.
# Governments that no longer exist are in it too. Say `active = 1` to count places.
NATIONAL_VIEW = """
CREATE TEMP TABLE national_measures AS SELECT substr(id, 4) AS name, pk FROM main.measures WHERE id LIKE 'us/%';
CREATE UNIQUE INDEX temp.national_names ON national_measures(name, pk);
CREATE TEMP VIEW f AS
  SELECT p.pk, p.id, p.name, p.kind, p.state, p.active, p.population AS reg_pop, m.name AS measure, c.category,
         t.period_type, t.period, o.value, e.status, e.through
  FROM observations o JOIN places p ON p.pk = o.place JOIN national_measures m ON m.pk = o.measure
  JOIN categories c ON c.pk = o.category JOIN periods t ON t.pk = o.period JOIN editions e ON e.pk = o.edition;
"""


def both(counties: list[str]) -> str:
    """"Lane County", or "Greene and Montgomery counties" for a place in two."""
    if len(counties) < 2:
        return "".join(counties)
    if not all(name.endswith(" County") for name in counties):
        return " and ".join(counties[:2])
    names = [name[:-len(" County")] for name in counties]
    return f"{', '.join(names[:-1])} and {names[-1]} counties" if len(names) < 4 else f"{', '.join(names[:2])} and {len(names) - 2} more counties"


class Database:
    def __init__(self, home: str | Home = "wa"):
        home = HOMES[home] if isinstance(home, str) else home
        self.home = home.id
        self.conn = sqlite3.connect(f"file:{home.db}?mode=ro", uri=True)
        self.conn.row_factory = sqlite3.Row
        # A page about every city sorts millions of rows. In memory that takes two thirds of the time.
        self.conn.executescript("PRAGMA temp_store=MEMORY; PRAGMA cache_size=-400000; PRAGMA mmap_size=3000000000;")
        self.national = home.db == NATIONAL
        if self.home == "us":
            self.conn.executescript(NATIONAL_VIEW)
        if self.national:
            self.conn.set_authorizer(self._national_only)

    given: set = frozenset()

    def _national_only(self, action, table, column, database, inside):
        """national.db holds only national sources. Asked what a state or a town has loaded, it would say that nothing is.
        So these tables can't be read, except the one that `loaded` puts in front of the database's own."""
        hidden = action == sqlite3.SQLITE_READ and table in ("coverage", "links", "cards") and (database == "main" or table not in self.given)
        return sqlite3.SQLITE_DENY if hidden else sqlite3.SQLITE_OK

    def loaded(self, records) -> None:
        """Give a page about the country the one table about states' and towns' own records: where each of these is loaded."""
        if self.national and records:
            self.given = {"coverage"}
            held = json.loads(LOADED.read_text(encoding="utf-8"))
            self.conn.execute("CREATE TEMP TABLE coverage (place INTEGER, record TEXT, own TEXT, PRIMARY KEY (place, record)) WITHOUT ROWID")
            self.conn.executemany("INSERT INTO coverage SELECT pk,?,'loaded' FROM places WHERE id=?",
                                  ((record, place) for record in records for place in held.get(record, ())))

    def rows(self, sql: str, *params) -> list[dict]:
        return [dict(row) for row in self.conn.execute(sql, params)]

    def value(self, sql: str, *params) -> float:
        rows = self.conn.execute(sql, params).fetchall()
        if len(rows) != 1 or len(rows[0]) != 1 or rows[0][0] is None:
            raise AnswerError(f"expected exactly one value from: {sql} {params}")
        return float(rows[0][0])

    def figure(self, sql: str, *params, unit: str, period: str, source_id: str, status: str = "final", exact: bool = False) -> Figure:
        if re.search(r"(^|\s)--", sql):
            raise AnswerError("write SQL comments as /* */. Queries are kept on one line, where -- would hide the rest")
        return Figure(self.value(sql, *params), unit, period, source_id, " ".join(sql.split()), params, status, exact)


    def place_rows(self, sql: str, *params, say=None, **figures) -> list[PlaceRow]:
        """Rows for a "your place" block on a page about the country, one for each place the query returns.

        The query returns `id` and one column for each figure. Say what each figure is by its name:
        now=dict(unit="count", period="July 2025", source_id="us/about-population").
        Other columns, such as a sign, are only passed to say(row), which picks the sentence for that place.
        Names, kinds and counties come from the registry. A state's row is the line readers there see first.
        """
        known = {r["id"]: r for r in self.rows("SELECT id, name, kind, county FROM places WHERE active = 1")}
        text, found = " ".join(sql.split()), []
        for r in self.rows(sql, *params):
            place = known.get(r["id"])
            if not place:
                raise AnswerError(f"there is no active place called {r['id']!r}")
            counties = [known[c]["name"] for c in place["county"].split("|") if c in known and c != r["id"]]
            values = {k: Figure(float(r[k]), sql=text, params=params, **spec) for k, spec in figures.items() if r[k] is not None}
            found.append(PlaceRow(r["id"], place["kind"], place["name"], values, sub=both(counties),
                                  link="/" + r["id"], say=say(r) if say else ""))
        return found

    def series(self, name: str, sql: str, *params) -> Series:
        """A chart series from a query that returns (label, value) or (label, value, partial)."""
        rows = self.conn.execute(sql, params).fetchall()
        return Series(name, [Point(str(r[0]), float(r[1]), partial=bool(r[2]) if len(r) > 2 else False) for r in rows])

    def prices(self, period_type: str) -> Series:
        """National consumer prices, for pace charts. See engine/prices.py for the method."""
        if self.home == "us":
            return self.series("Prices", "SELECT period, value FROM f WHERE id = 'us' AND measure = 'about-inflation/cpi_us' "
                               "AND category = '' AND period_type = ? ORDER BY period", period_type)
        return self.series(
            "Prices", "SELECT period, value FROM figures WHERE government_id = 'wa' AND measure_id = 'wa/about-income-and-inflation/cpi_us' "
            "AND category = '' AND period_type = ? ORDER BY period", period_type)


PLACEHOLDER = re.compile(r"\{([a-z0-9_]+)\}")


def check(answer: Answer, source_ids: set[str]) -> None:
    errors = []
    prose = [answer.answer, *answer.leaves_out, *(b["text"] for b in answer.body if "text" in b)]
    prose += [b[part] for b in answer.body for part in ("heading", "answer", "contents", "part") if part in b]
    prose += [text for b in answer.body for text in b.get("steps", ())]
    prose += [text for b in answer.body for q in b.get("quiz", ()) for text in (q["question"], *q["choices"], q["why"])]
    prose += [text for chart in answer.charts.values() for text in (chart.title, chart.note)]
    prose += [p.part_of for chart in answer.charts.values() for s in chart.series for p in s.points if p.part_of]
    prose += [chart.ref["label"] for chart in answer.charts.values() if chart.ref]
    errors += [f"chart {key}: the site does not fill in {{figures}} in a ref label"
               for key, chart in answer.charts.items() if chart.ref and PLACEHOLDER.search(chart.ref["label"])]
    prose += [chart.result["title"] for chart in answer.charts.values() if chart.result]
    prose += [c.forecast["note"] for c in answer.charts.values()
              if isinstance(c.forecast, dict) and isinstance(c.forecast.get("note"), str)]
    prose += [*answer.how_we_know, *answer.not_found]
    prose += [note["text"] for b in answer.body for note in b.get("notes", ())]
    prose += [words["text"] for chart in answer.charts.values() for words in chart.callouts]
    prose += [mark["label"] for chart in answer.charts.values() for mark in chart.marks]
    prose += story_prose(answer.story)
    used = {key for text in prose for key in PLACEHOLDER.findall(text)}
    errors += [f"no figure for {{{key}}}" for key in sorted(used - set(answer.figures))]
    errors += [f"figure {key} is never used" for key in sorted(set(answer.figures) - used)]
    for text in [*prose, answer.question]:
        bare = PLACEHOLDER.sub("", text)
        for literal in sorted(answer.literals, key=len, reverse=True):
            bare = bare.replace(literal, "")
        if re.search(r"\d", bare):
            errors.append(f"number typed by hand in: {text[:110]!r}")
        if "\u2014" in text:
            errors.append(f"long dash in: {text[:110]!r}")
    if not PLACEHOLDER.search(answer.answer):
        errors.append("the answer has no figure in it")
    for key, chart in answer.story.get("charts", {}).items():
        if key in answer.charts or chart.unit not in UNITS or not chart.source_ids or set(chart.source_ids) - source_ids:
            errors.append(f"story chart {key}: give it a name of its own, a unit and a source")
        if key not in {slide.get("chart") for slide in answer.story["slides"]}:
            errors.append(f"story chart {key} is never used")
    if answer.topic not in TOPICS:
        errors.append(f"unknown topic {answer.topic}")
    for key, figure in answer.figures.items():
        if figure.unit not in UNITS or figure.source_id not in source_ids:
            errors.append(f"figure {key}: bad unit or source")
    for key, chart in answer.charts.items():
        if chart.kind not in CHARTS or chart.unit not in UNITS or set(chart.source_ids) - source_ids:
            errors.append(f"chart {key}: bad kind, unit or source")
        if not chart.series or not all(series.points for series in chart.series):
            errors.append(f"chart {key}: no data")
        if chart.verb != "" and (chart.kind != "pace" or chart.verb not in ("spent", "billed", "collected", "paid")):
            errors.append(f"chart {key}: use spent, billed, collected or paid only on a pace chart")
        if chart.callouts:
            errors += [f"chart {key}: {problem}" for problem in callout_problems(chart)]
        errors += [f"chart {key}: {problem}" for problem in [*part_problems(chart), *strand_problems(chart), *dot_problems(chart)]]
        if chart.marks and (chart.kind != "shares" or any(
                not 0 < mark["value"] <= sum(p.value for p in chart.series[0].points) for mark in chart.marks)):
            errors.append(f"chart {key}: marks need a shares chart and amounts inside the whole")
        if chart.forecast is not None:
            errors += [f"chart {key}: {problem}" for problem in forecast_problems(chart)]
        if chart.kind == "pace" and chart.series:
            errors += [f"chart {key}: {problem}" for problem in pace_problems(chart)]
        if chart.kind == "scatter" and (not chart.x or any(p.x is None for s in chart.series for p in s.points)):
            errors.append(f"chart {key}: a scatter needs x on the chart and on every point")
        if chart.result and (chart.result["unit"] not in UNITS or set(chart.result["source_ids"]) - source_ids):
            errors.append(f"chart {key}: bad unit or source in its result")
    shown = {b["chart"] for b in answer.body if "chart" in b}
    if shown != set(answer.charts):
        errors.append(f"charts shown {sorted(shown)} differ from charts defined {sorted(answer.charts)}")
    names = {b.get("contents", b["heading"]) for b in answer.body if "heading" in b}
    errors += [f"source {o.title!r}: there is no section called {o.section!r}" for o in answer.outside
               if o.section and o.section not in names]
    placed = {b["place"] for b in answer.body if "place" in b}
    if placed != set(answer.places):
        errors.append(f"place blocks shown {sorted(placed)} differ from those defined {sorted(answer.places)}")
    for key, block in answer.places.items():
        errors += [f"places {key}: {problem}" for problem in place_problems(block, answer.literals, source_ids)]
    for block in answer.body:
        if "answer" in block and not PLACEHOLDER.search(block["answer"]):
            errors.append(f"section {block['heading']!r}: its answer has no figure in it")
        if block.get("key") and "{" + block["key"] + "}" not in block.get("answer", ""):
            errors.append(f"section {block['heading']!r}: key {block['key']} is not in its answer")
    if answer.written and (len(answer.written) > 1 or not DAY.fullmatch(answer.written[0])):
        errors.append('under "When we wrote this" put one day, such as December 27, 2026')
    if not answer.leaves_out:
        errors.append("say what the answer leaves out")
    if errors:
        raise AnswerError(f"{answer.slug}:\n  " + "\n  ".join(errors))


def story_prose(story: dict) -> list[str]:
    slides = story.get("slides", ())
    words = [slide.get(name, "") for slide in slides for name in ("head", "text", "label", "rest", "note", "line", "key")]
    words += [row["words"] for slide in slides for row in slide.get("rows", ())]
    named = [slide.get(name) for slide in slides for name in ("figure", "of")]
    named += [row.get("figure") for slide in slides for row in slide.get("rows", ())]
    return [story.get("source", ""), story.get("teaser", ""), *words, *("{" + key + "}" for key in named if key)]


def bare_digits(text: str, literals: list[str]) -> bool:
    text = PLACEHOLDER.sub("", text)
    for literal in sorted(literals, key=len, reverse=True):
        text = text.replace(literal, "")
    return bool(re.search(r"\d", text))


def chart_periods(chart: Chart) -> list[str]:
    """Every label once, with years in order even when one line has gaps, as the site draws them."""
    periods = list(dict.fromkeys(p.label for series in chart.series for p in series.points))
    if all(re.fullmatch(r"(?:FY|[A-Z][a-z]+ )?\d{4}(?:-\d{2})?", label) for label in periods):
        periods.sort(key=lambda label: int(re.search(r"\d{4}", label)[0]))
    return periods


def part_problems(chart: Chart) -> list[str]:
    """A total is only right when all of its parts are there, side by side, and none is below zero."""
    points = [p for series in chart.series for p in series.points]
    names = [p.part_of for p in points]
    if not any(names):
        return []
    if chart.kind != "bars":
        return ["part_of needs bars"]
    problems = []
    for total in dict.fromkeys(filter(None, names)):
        first, count = names.index(total), names.count(total)
        if count < 2 or names[first:first + count] != [total] * count:
            problems.append(f"the parts of {total!r} must follow each other, and there must be two or more")
        if total in {p.label for p in points} or any(p.value < 0 for p in points if p.part_of == total):
            problems.append(f"{total!r} needs a name of its own and parts above zero")
    return problems


CALLOUT_KINDS = {"columns", "lines", "bars", "shares"}


def callout_problems(chart: Chart) -> list[str]:
    if chart.kind not in CALLOUT_KINDS:
        return ["words on a chart need " + ", ".join(sorted(CALLOUT_KINDS))]
    problems, periods, last = [], chart_periods(chart), -1
    for words in chart.callouts:
        start, end = words.get("from"), words.get("to", words.get("from"))
        if start not in periods or end not in periods or not words.get("text", "").strip():
            problems.append(f"words at {start!r} need a label from the chart and some text")
            continue
        first, final = periods.index(start), periods.index(end)
        if chart.kind in ("bars", "shares"):
            if "to" in words:
                problems.append(f"words at {start!r} can name only one bar")
        elif final < first or first <= last:
            problems.append(f"words at {start!r} overlap the ones before them or run backward")
        last = final if chart.kind in ("columns", "lines") else last
    if len({words.get("from") for words in chart.callouts}) != len(chart.callouts):
        problems.append("use each label for words only once")
    return problems


def strand_problems(chart: Chart) -> list[str]:
    if chart.kind != "strands":
        return ["only strands have picked lines"] if chart.picked else []
    names, periods = [s.name for s in chart.series], [[p.label for p in s.points] for s in chart.series]
    problems = [f"there is no line called {name!r} to pick out" for name in chart.picked if name not in names]
    if not 1 <= len(chart.picked) <= 3:
        problems.append("pick out one to three lines. With more, none of them stands out")
    if len(set(names)) < len(names) or any(p != periods[0] for p in periods) or len(periods[0]) < 2:
        problems.append("every line needs a name of its own and the same periods")
    if len({s.place for s in chart.series if s.place}) < len(chart.series):
        problems.append('give each line the id of its state, such as place="oh", so a reader can find their own')
    return problems


def dot_problems(chart: Chart) -> list[str]:
    if chart.kind == "tally":
        whole = all(p.value >= 0 and p.value == int(p.value) for s in chart.series for p in s.points)
        same = len({tuple(p.label for p in s.points) for s in chart.series}) == 1
        return [] if len(chart.series) == 2 and whole and same else ["a tally has two counts of whole things, in the same parts"]
    if chart.kind != "dotmap":
        return ["only a dotmap has dots and sides"] if chart.dots or chart.sides else []
    problems = [] if len(chart.sides) == 2 else ["say what the two colors mean, the blue one first"]
    if any(len(d) != 3 or not -90 <= d[0] <= 90 or not -180 <= d[1] <= 180 or d[2] not in (0, 1) for dots in chart.dots.values() for d in dots):
        problems.append("a dot is a latitude, a longitude and 0 or 1")
    # The number people read for a state has to be the one they see on the map.
    shares = {p.link.strip("/"): p.value for s in chart.series for p in s.points}
    if set(shares) != set(chart.dots):
        problems.append(f"the states with dots and the states with a share differ: {sorted(set(shares) ^ set(chart.dots))}")
    for state in sorted(set(shares) & set(chart.dots)):
        drawn = 100 * sum(d[2] == 0 for d in chart.dots[state]) / len(chart.dots[state])
        if abs(drawn - shares[state]) > 0.5:
            problems.append(f"{state}: {drawn:.1f}% of its dots are blue, but it says {shares[state]:.1f}%")
    return problems


def forecast_problems(chart: Chart) -> list[str]:
    mark = chart.forecast
    if chart.kind not in ("columns", "lines", "pace"):
        return ["a forecast needs columns, lines or pace"]
    if (not isinstance(mark, dict) or set(mark) - {"from", "note"} or not isinstance(mark.get("from"), str)
            or not mark["from"].strip() or not isinstance(mark.get("note", ""), str)):
        return ['give the forecast a "from" label and an optional "note", both in words']
    if "{" in mark.get("note", "") or "}" in mark.get("note", ""):
        return ["the site does not fill in {figures} in a forecast note"]
    points = [p for series in chart.series for p in series.points]
    periods = chart_periods(chart)
    if mark["from"] not in periods:
        return [f'the forecast starts at {mark["from"]!r}, which is missing from the chart']
    projected = set(periods[periods.index(mark["from"]):])
    return [f"{p.label} cannot be both a forecast and partial" for p in points if p.partial and p.label in projected]


def pace_problems(chart: Chart) -> list[str]:
    problems = []
    if not (chart.prices or chart.incomes):
        problems.append("a pace chart needs prices or incomes")
    known = [p.label for p in chart.series[0].points]
    if len(known) < 4:
        problems.append("a pace chart needs at least four periods")
    for series in filter(None, (chart.prices, chart.people, chart.incomes)):
        labels = {p.label for p in series.points}
        if known[0] not in labels:
            problems.append(f"{series.name} has no value for the first period, {known[0]}")
        if not labels & set(known[-2:]):
            problems.append(f"{series.name} stops before the last two periods")
    return problems


def place_problems(block: Places, literals: list[str], source_ids: set[str]) -> list[str]:
    problems = []
    if "{place}" not in block.question:
        problems.append("the question needs {place}")
    if bare_digits(block.question + block.sentence, literals):
        problems.append("a number is typed by hand in the question or sentence")
    needed = set(PLACEHOLDER.findall(block.sentence)) - {"place"}
    ids = [row.id for row in block.rows]
    if len(ids) != len(set(ids)) or block.start not in ids:
        problems.append("place ids must be unique and include the starting place")
    for row in block.rows:
        if row.kind not in PLACE_KINDS:
            problems.append(f"{row.id}: unknown kind {row.kind}")
        missing = (set(PLACEHOLDER.findall(row.say)) if row.say else needed) - {"place"} - set(row.figures) - set(row.names)
        if missing or (row.say and bare_digits(row.say, literals)):
            problems.append(f"{row.id}: missing figures {sorted(missing)} or a number typed by hand")
        if any(f.unit not in UNITS or f.source_id not in source_ids for f in row.figures.values()):
            problems.append(f"{row.id}: bad unit or source")
    kinds = {row.id: row.kind for row in block.rows}
    for state, example in block.examples.items():
        if kinds.get(example) in (None, "state") or example.partition("/")[0] != state:
            problems.append(f"the example for {state} must be a place in that state that has a row: {example}")
    return problems[:8]


def place_say(block: Places, row: PlaceRow) -> str:
    words = {"place": row.name, **row.names, **{k: display(f) for k, f in row.figures.items()}}
    return PLACEHOLDER.sub(lambda match: words[match.group(1)], row.say or block.sentence)


def by_state(block: dict) -> dict[str, dict]:
    """Small files of a few hundred places each, so a reader downloads only the one with their own. A state has one or
    more, in the order of the addresses, and `held` in the page has the first address in each. Takes a finished block
    and leaves the states' own lines and the starting place in it."""
    states: dict[str, list[dict]] = {}
    for row in block["rows"]:
        if row["kind"] != "state":
            slim = {k: v for k, v in row.items() if k != "link"}  # its address is its id
            for points in ("bars", "beside"):
                if row.get(points):
                    slim[points] = [{k: round(v, 4) if isinstance(v, float) else v for k, v in bar.items() if not unset(v)} for bar in row[points]]
            states.setdefault(row["id"].partition("/")[0], []).append(slim)
    block["states"] = {row["id"]: {"name": row["name"], "say": row["say"]} for row in block["rows"] if row["kind"] == "state"}
    files, block["held"], kinds = {}, {}, defaultdict(list)
    for state, rows in sorted(states.items()):
        rows.sort(key=lambda row: row["id"])
        parts = [rows[i:i + IN_A_FILE] for i in range(0, len(rows), IN_A_FILE)]
        block["held"][state] = [part[0]["id"] for part in parts]
        files.update((f"{state}-{i}", {"rows": part}) for i, part in enumerate(parts))
        for row in rows:
            kinds[row["kind"]].append(row["id"])
    block["kinds"] = sorted(kinds)
    # Few cities run their own schools. The search has to know which, or it offers Houston and then has nothing to say.
    block["few"] = {kind: sorted(ids) for kind, ids in sorted(kinds.items()) if len(ids) < FEW}
    block["rows"] = [row for row in block["rows"] if row["id"] == block["start"]]
    return files


def place_block(key: str, block: Places) -> dict:
    """The finished file the site loads. Every sentence is filled in here."""
    rows = []
    for row in block.rows:
        held = {name: getattr(row, name) for name in PlaceRow.__dataclass_fields__ if name not in ("figures", "say", "names")}
        held["bars"], held["beside"] = [asdict(point) for point in row.bars], [asdict(point) for point in row.beside]
        rows.append({**prune(held), "say": place_say(block, row)})
    return {"id": key, "question": block.question, "start": block.start, "chart": block.chart, "rows": rows,
            **({"examples": block.examples} if block.examples else {})}


OPTIONAL = {
    name for cls in (Point, Series, Chart, PlaceRow) for name, spec in cls.__dataclass_fields__.items()
    if spec.default is not MISSING or spec.default_factory is not MISSING
} - {"partial", "note", "link", "highlight"}


def encode(data) -> str:
    return json.dumps(data, ensure_ascii=False, separators=(",", ":"))


def unset(value) -> bool:
    """A real zero is a value, so compare by identity. In Python, 0.0 == False."""
    return value is None or value is False or value == "" or value == [] or value == {}


def prune(value):
    """Leave out optional fields nobody set, so the site sees only what matters."""
    if isinstance(value, dict):
        return {k: prune(v) for k, v in value.items() if not (k in OPTIONAL and unset(v))}
    if isinstance(value, list):
        return [prune(v) for v in value]
    return value


def render(text: str, answer: Answer) -> str:
    return PLACEHOLDER.sub(lambda match: display(answer.figures[match.group(1)]), text)


@dataclass
class PageData:
    topic: str
    figures: dict[str, Figure]
    charts: dict[str, Chart]
    places: dict[str, Places] = field(default_factory=dict)
    story_charts: dict[str, Chart] = field(default_factory=dict)  # drawn only on the slides of story.md


LISTS = {
    "When we wrote this": "written",
    "How we know": "how_we_know",
    "What we couldn't find": "not_found",
    "What this leaves out": "leaves_out",
    "Sources": "outside",
    "Ask next": "ask_next",
    "Related pages": "related",
    "Dates and other fixed labels": "literals",
}
DAY = re.compile(r"(?:January|February|March|April|May|June|July|August|September|October|November|December) \d{1,2}, 20\d\d")
SECTION_FIELDS = {"Contents: ": "contents", "Part: ": "part", "Key: ": "key", "> ": "answer"}


def read_callout(line: str, chart: Chart) -> dict | None:
    """"2021 to 2022: Prices jumped." The label has to be one the chart has, so nobody can type a year it lacks."""
    labels = sorted(chart_periods(chart), key=len, reverse=True)
    start = next((label for label in labels if line.startswith((label + ": ", label + " to "))), None)
    if start is None:
        return None
    rest = line[len(start):]
    if rest.startswith(": "):
        return {"from": start, "text": rest[2:].strip()}
    end = next((label for label in labels if rest.startswith(f" to {label}: ")), None)
    return {"from": start, "to": end, "text": rest[len(end) + 6:].strip()} if end else None


def split_marks(line: str) -> tuple[str, list[int]]:
    """Take the ^ marks out of a paragraph and say where they were."""
    pieces = line.split("^")
    spots = [len("".join(pieces[:i])) for i in range(1, len(pieces))]
    return "".join(pieces), spots


def read_page(path: Path, data: PageData) -> Answer:
    """Read a small Markdown vocabulary. Body and end lists are separated by a rule."""
    lines = path.read_text(encoding="utf-8").splitlines()

    def fail(line, reason):
        raise AnswerError(f"{path}:{line}: {reason}")

    if not lines or not lines[0].startswith("# ") or not lines[0][2:].strip():
        fail(1, "Start with # followed by the question.")
    values = {field: [] for field in LISTS.values()}
    prose = [(1, lines[0][2:].strip())]
    body = []
    answer = ""
    section = None
    quiz = None
    lists = False
    current = None
    seen = set()
    source_section = ""
    source_sections = []
    positions = {"chart": data.charts, "place": data.places}
    shown = {kind: set() for kind in positions}
    marks = {}   # where the notes of a paragraph go, until its notes are read
    marked = []
    for number, raw in enumerate(lines[1:], 2):
        line = raw.strip()
        if not line:
            continue
        if line == "---" and not lists:
            if quiz:
                fail(number, "The last question needs a line starting with = to explain the answer.")
            lists = True
            continue
        if lists:
            if line.startswith("## "):
                title = line[3:]
                if title not in LISTS or title in seen:
                    fail(number, "Use each list heading once. Choose from " + ", ".join(LISTS) + ".")
                seen.add(title)
                current = LISTS[title]
                continue
            if line.startswith("### ") and current == "outside":
                source_section = line[4:].strip()
                source_sections.append((number, source_section))
                continue
            if not current or not line.startswith("- ") or not line[2:].strip():
                fail(number, "Use a ## list heading and start each item with - followed by a space.")
            item = line[2:].strip()
            if current == "outside":
                link = re.fullmatch(r"\[(.+?)\]\((https?://[^\s]+)\) (.+)", item)
                if not link:
                    fail(number, "Write a source as - [Title](https://example.org/report) What it shows.")
                title, url, claim = link.groups()
                item = Outside(claim, title, url, source_section)
            elif current in {"how_we_know", "not_found", "leaves_out"}:
                prose.append((number, item))
            values[current].append(item)
            continue
        if not answer:
            if not PLACEHOLDER.search(line):
                fail(number, "Put the short answer here and include a {figure} from data.py.")
            answer = line
            prose.append((number, line))
            continue
        if line.startswith("## ") and line[3:].strip():
            if quiz:
                fail(number, "The last question needs a line starting with = to explain the answer.")
            section = {"heading": line[3:].strip()}
            body.append(section)
            prose.append((number, section["heading"]))
            continue
        prefix = next((p for p in SECTION_FIELDS if line.startswith(p)), None)
        if prefix:
            field = SECTION_FIELDS[prefix]
            if section is None or field in section:
                fail(number, f"Put {prefix.strip()} once below a ## section heading.")
            section[field] = line[len(prefix):].strip()
            if field == "answer" and "^" in section[field]:
                fail(number, "A section answer can't carry a side note. Put the ^ on a sentence below it.")
            if field == "answer" and not PLACEHOLDER.search(section[field]):
                fail(number, "Include a {figure} in this section answer.")
            if field == "key":
                if section[field] not in data.figures:
                    fail(number, "After Key: give a figure name from data.py without braces.")
            else:
                prose.append((number, section[field]))
            if "key" in section and "answer" in section and "{" + section["key"] + "}" not in section["answer"]:
                fail(number, "Use the Key figure in this section answer or change the key.")
            continue
        section = None
        if line.startswith("@ "):
            chart = data.charts.get(body[-1].get("chart")) if body else None
            if not chart:
                fail(number, "Put words for a chart, starting with @, right under its [chart: name] line.")
            words = read_callout(line[2:], chart)
            if not words:
                fail(number, "Write @ followed by a label from the chart, a colon and the words, such as @ 2022: Prices jumped. "
                     "For a run of years write @ 2021 to 2022: and the words.")
            chart.callouts = [*chart.callouts, words]
            problems = callout_problems(chart)
            if problems:
                fail(number, problems[0][0].upper() + problems[0][1:] + ".")
            prose.append((number, words["text"]))
            continue
        if line.startswith("^ ") and line[2:].strip():
            if not body or "text" not in body[-1]:
                fail(number, "Put a note, starting with ^, right under the paragraph it explains.")
            spots, notes = marks.get(id(body[-1]), []), body[-1].setdefault("notes", [])
            if spots and len(notes) >= len(spots):
                fail(number, "This paragraph has more notes than places marked with ^.")
            if not spots and notes:
                fail(number, "Mark the place of each note in the paragraph with ^ when it has more than one.")
            notes.append({"at": spots[len(notes)] if spots else len(body[-1]["text"]), "text": line[2:].strip()})
            prose.append((number, notes[-1]["text"]))
            continue
        if line.startswith("? ") and line[2:].strip():
            quiz = {"question": line[2:].strip(), "choices": [], "right": None, "why": ""}
            if body and "quiz" in body[-1]:
                body[-1]["quiz"].append(quiz)
            else:
                body.append({"quiz": [quiz]})
            prose.append((number, quiz["question"]))
            continue
        if quiz and line.startswith(("- ", "* ", "= ")):
            words = line[2:].strip()
            if line.startswith("= "):
                if len(quiz["choices"]) < 2 or quiz["right"] is None:
                    fail(number, "Before the explanation, give at least two choices and mark the right one with *.")
                quiz["why"] = words
                quiz = None
            else:
                if line.startswith("* "):
                    if quiz["right"] is not None:
                        fail(number, "Mark only one choice with *.")
                    quiz["right"] = len(quiz["choices"])
                quiz["choices"].append(words)
            prose.append((number, words))
            continue
        step = re.fullmatch(r"\d+\. (.+)", line)
        if step and not quiz:
            if body and "steps" in body[-1]:
                body[-1]["steps"].append(step.group(1))
            else:
                body.append({"steps": [step.group(1)]})
            prose.append((number, step.group(1)))
            continue
        if quiz:
            fail(number, "Finish the question first. Give choices starting with - or *, then a line starting with = to explain.")
        if line.startswith("["):
            marker = re.fullmatch(r"\[(chart|place): ([a-zA-Z0-9_-]+)\]", line)
            if not marker:
                fail(number, "Write [chart: name] or [place: name] on a line of its own.")
            kind, key = marker.groups()
            if key not in positions[kind] or key in shown[kind]:
                fail(number, f"Use each {kind} once. The names in data.py are {', '.join(positions[kind]) or 'none'}.")
            shown[kind].add(key)
            body.append({kind: key})
        elif line.startswith(("#", ">", "- ", "Key:", "Contents:", "@", "^")):
            fail(number, "Check the heading or section marker. Put --- before the end lists.")
        else:
            text, spots = split_marks(line)
            prose.append((number, text))
            body.append({"text": text})
            if spots:
                marks[id(body[-1])] = spots
                marked.append((number, body[-1], len(spots)))
    if not answer:
        fail(1, "Add a short answer with a {figure} after the question.")
    if not values["leaves_out"]:
        fail(len(lines), "Add --- and a ## What this leaves out list with at least one item.")
    for number, block, places in marked:
        if len(block.get("notes", ())) != places:
            fail(number, "Each ^ in a paragraph needs its own note below it, on a line starting with ^.")
    story = {}
    slides = path.parents[2] / "stories" / path.parent.name / "story.md"
    if slides.exists():

        def stop(line, reason):
            raise AnswerError(f"{slides}:{line}: {reason}")

        story, words = read_story(slides, data.figures, {**data.charts, **data.story_charts}, stop)
        story["charts"] = data.story_charts
        for number, text in words:
            if bare_digits(text, values["literals"]):
                stop(number, "Replace the typed number with a {figure}. List dates in page.md.")
            if "—" in text:
                stop(number, "Replace the long dash with a comma or start a new sentence.")
            unknown = set(PLACEHOLDER.findall(text)) - set(data.figures)
            if unknown:
                stop(number, f"There is no figure called {sorted(unknown)[0]} in data.py.")
    names = {b.get("contents", b["heading"]) for b in body if "heading" in b}
    for number, name in source_sections:
        if name not in names:
            fail(number, "Use the short name of a section, from its Contents: line, or its whole heading.")
    for kind in positions:
        missing = positions[kind].keys() - shown[kind]
        if missing:
            fail(len(lines), f"Before --- add [{kind}: {sorted(missing)[0]}] on its own line.")
    for number, text in prose:
        for key in PLACEHOLDER.findall(text):
            if number == 1 or key not in data.figures:
                fail(number, f"Check {{{key}}}. Use figure names from data.py only in the answer or body.")
        if re.search("[{}]", PLACEHOLDER.sub("", text)):
            fail(number, "Check the braces around each figure, for example {total}.")
        if bare_digits(text, values["literals"]):
            fail(number, "Replace the typed number with a {figure}. List dates under Dates and other fixed labels.")
        if "—" in text:
            fail(number, "Replace the long dash with a comma or start a new sentence.")
    for block in body:
        if "key" in block and "answer" not in block:
            number = next(n for n, line in enumerate(lines, 1) if line.strip() == "Key: " + block["key"])
            fail(number, "Add a section answer starting with > and include the key figure.")
    return Answer(path.parent.name, data.topic, prose[0][1], answer, data.figures, body,
                  data.charts, places=data.places, story=story, **values)


def asks(home: Home) -> list[str]:
    """The records that this home's pages ask about, where they are loaded."""
    return sorted({record for folder in folders(home.pages) if (folder / "data.py").is_file() for record in getattr(load(folder), "LOADED", ())})


def all_records(folder: Path) -> bool:
    """Does this page say that it reads what states and towns added? Then it is made from us.db, and nothing of it is kept."""
    return (folder / "data.py").is_file() and bool(getattr(load(folder), "ALL_RECORDS", False))


def folders(root: Path):
    """Every folder that holds a page, finished or not."""
    return sorted({path.parent for name in ("answer.py", "page.md", "data.py") for path in root.glob("*/" + name)})


def load(folder: Path):
    """Other pages can also import shared calculations from this module."""
    page = folder / "page.md"
    source = folder / "data.py"
    if (folder / "answer.py").exists():
        if page.exists() or source.exists():
            raise AnswerError(f"{page}:1: Keep either page.md with data.py or the old answer.py.")
        source = folder / "answer.py"
    elif not page.exists() or not source.exists():
        raise AnswerError(f"{page}:1: This page needs both page.md and data.py in the same folder.")
    spec = importlib.util.spec_from_file_location(f"answer_{folder.name}", source)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    if page.exists():
        calculate = module.build

        def build(db):
            db.loaded(getattr(module, "LOADED", ()))
            data = calculate(db)
            if not isinstance(data, PageData):
                raise AnswerError(f"{source}:1: build(db) must return PageData.")
            return read_page(page, data)

        module.build = build
    return module


def build_answer(folder: Path, db: Database) -> Answer:
    source = folder / ("data.py" if (folder / "data.py").exists() else "answer.py")
    try:
        return load(folder).build(db)
    except SyntaxError as error:
        raise AnswerError(f"{source}:{error.lineno}: Check the Python syntax. {error.msg}") from error
    except (sqlite3.Error, AttributeError, KeyError, TypeError, ValueError, NameError) as error:
        if isinstance(error, AnswerError) and str(error).startswith(str(folder)):
            raise
        trace = error.__traceback__
        line = 1
        while trace:
            if trace.tb_frame.f_code.co_filename == str(source):
                line = trace.tb_lineno
            trace = trace.tb_next
        if "prohibited" in str(error) or "not authorized" in str(error):
            error = 'a page about the country reads national records only. To ask where a record is loaded, write LOADED = ("results",) at the top, and read the table coverage(place, record, own)'
        raise AnswerError(f"{source}:{line}: Check this calculation. {error}") from error


def page_json(answer: Answer, home: str = "wa") -> tuple[str, dict[str, dict]]:
    """The page, and for the country one file of places for each state."""
    blocks, answer.places = answer.places, {}
    page = asdict(answer)
    answer.places = blocks
    page["charts"] = prune(page["charts"])
    if page["story"]:
        page["story"]["charts"] = prune(page["story"]["charts"])
    page["places"] = {key: place_block(key, block) for key, block in answer.places.items()}
    dots = {key: chart.pop("dots") for key, chart in page["charts"].items() if "dots" in chart}
    states = {"dots": dots} if dots else {}  # 35,000 points draw one picture while the site is built. The page doesn't hold them
    if home == "us":  # the site keys every page by its slug, and Washington has some of the same names
        page["slug"] = "us/" + answer.slug
        page["related"] = [name[3:] if name.startswith("wa/") else name if "/" in name else "us/" + name for name in answer.related]
        for block in page["places"].values():
            block["id"] = page["slug"]
            states |= by_state(block)
    for name in ("places", "how_we_know", "not_found", "written", "story"):
        if not page[name]:
            del page[name]
    for source in page["outside"]:
        if not source["section"]:
            del source["section"]
    for key, figure in answer.figures.items():
        page["figures"][key]["display"] = display(figure)
    return json.dumps(page, indent=1, ensure_ascii=False) + "\n", states


def wanted_pages(names) -> dict[str, set[str]]:
    """Which pages of which home. A bare name means every page called that."""
    found = {home: set() for home in HOMES}
    for name in names:
        home, _, slug = name.rpartition("/")
        homes = [home] if home else list(HOMES)
        if home and home not in HOMES:
            sys.exit(f"Write {' or '.join(f'{h}/{slug}' for h in HOMES)}.")
        held = [h for h in homes if (HOMES[h].pages / slug).is_dir()]
        if not held:
            sys.exit(f"Check the folder name. There is no page at " + " or ".join(f"places/{h}/answers/{slug}" for h in homes))
        for h in held:
            found[h].add(slug)
    return found


def tell(answer: Answer) -> None:
    """Print the page the way a reader meets it."""
    for block in answer.places.values():
        for row in [r for r in block.rows if r.id == block.start or r.id == "oh"]:  # a place, and one state's own line
            print(f"     [{row.name}] {place_say(block, row)}")
    for block in answer.body:
        words = " ".join(filter(None, (block.get("heading"), block.get("answer"), block.get("text"))))
        print("     " + render(words or f"[{next(iter(block.items()))}]", answer))
        beside = [*block.get("notes", ()), *(answer.charts[block["chart"]].callouts if "chart" in block else ())]
        for note in beside:
            print("       * " + render(" ".join(filter(None, (note.get("from"), note["text"]))), answer))
    for name in ("how_we_know", "not_found"):
        for text in getattr(answer, name):
            print(f"     {name}: {render(text, answer)}")


def exists(name: str, home: Home) -> bool:
    """Is there a page by this name? "wa/police-spending" is Washington's, whoever links to it. A bare name is the home's own."""
    owner, _, slug = name.rpartition("/")
    pages = home.pages if owner in ("", home.id) else HOMES[owner].pages if owner in HOMES else None
    return bool(pages) and any((pages / slug / file).exists() for file in ("page.md", "answer.py"))


def one_page(home: Home, folder: Path, telling: bool = False):
    """Everything about one page that doesn't depend on another: (slug, the page, its files for each state, the keys of its
    place blocks, what to print), or (None, what went wrong). Pages can be made side by side, each in a process of its own."""
    home_id, said = home.id, io.StringIO()
    db = Database(Home("us", home.pages, DB.with_name("us.db"), home.out) if home_id == "us" and all_records(folder) else home)
    try:
        with contextlib.redirect_stdout(said):
            source_ids = {row["id"] for row in db.rows("SELECT id FROM sources") if home_id != "us" or row["id"].startswith("us/")}
            answer = build_answer(folder, db)
            if answer.slug != folder.name:
                raise AnswerError(f"{folder.name}: slug is {answer.slug}")
            try:
                check(answer, source_ids)
                if home_id == "us":
                    if len(answer.places) > 1:
                        raise AnswerError("a page about the country has one place block, which also holds each state's line")
                    if any(block.chart and block.chart.get("kind") not in ONE_PLACE for block in answer.places.values()):
                        raise AnswerError(f"a chart of one place can be {', '.join(sorted(ONE_PLACE))}. The others need every place in the country at once")
                    if len(render(answer.answer, answer).split()) > HEADLINE:
                        raise AnswerError(f"the answer under the question can have {HEADLINE} words. Say the rest in the next paragraph")
            except AnswerError as error:
                path = folder / ("page.md" if (folder / "page.md").exists() else "answer.py")
                raise AnswerError(f"{path}:1: {error}") from error
            for name in [n for n in answer.related if not exists(n, home)]:
                print(f"     Related pages: there is no page called {name} yet, so nothing links to it.")
                answer.related.remove(name)
            content, states = page_json(answer, home_id)
        first, said = said.getvalue(), io.StringIO()
        with contextlib.redirect_stdout(said):
            print(f"ok   {answer.slug}: {len(answer.figures)} figures, {len(answer.charts)} charts")
            print(f"     {answer.question} {render(answer.answer, answer)}")
            if telling:
                tell(answer)
        return answer.slug, content, {name: encode(held) for name, held in states.items()}, list(answer.places), (first, said.getvalue())
    except (AnswerError, sqlite3.Error) as error:
        return None, said.getvalue(), str(error)
    finally:
        db.conn.close()


def build_home(home: Home, wanted: set[str], side_by_side=map, only=None) -> int:
    """Build this home's pages, or only the wanted ones. Returns how many failed. `side_by_side` is the `map` of a pool of processes.
    `only` is for the build, which makes the pages about the country in two parts: these folders, and nothing else is touched."""
    home.out.mkdir(parents=True, exist_ok=True)
    failed = 0
    place_owner: dict[str, str] = {}
    pages = folders(home.pages)
    chosen = [folder for folder in pages if not wanted or folder.name in wanted] if only is None else only
    for slug, *made in side_by_side(partial(one_page, home, telling=bool(wanted)), chosen):
        if slug is None:
            failed += 1
            print(f"{made[0]}FAIL {made[1]}")
            continue
        content, states, places, (first, last) = made
        print(first, end="")
        used = next((key for key in places if place_owner.setdefault(key, slug) != slug), None)  # each block becomes one file, named by its key
        if used:
            failed += 1
            print(f"FAIL {slug}: place block {used!r} is already used by {place_owner[used]}")
            continue
        (home.out / f"{slug}.json").write_text(content, encoding="utf-8")
        if home.id == "us":
            shutil.rmtree(home.out / slug, ignore_errors=True)
            for name, held in states.items():
                (home.out / slug).mkdir(exist_ok=True)
                (home.out / slug / f"{name}.json").write_text(held, encoding="utf-8")
        print(last, end="")
    if not wanted and not failed and only is None:
        slugs = {folder.name for folder in pages}
        for old in home.out.glob("*.json"):
            if old.stem not in slugs:
                old.unlink()
                shutil.rmtree(old.with_suffix(""), ignore_errors=True)
    return failed


def main(names=None, side_by_side=map) -> None:
    wanted = wanted_pages(names or ())
    failed = 0
    built = False
    for home in HOMES.values():
        if names and not wanted[home.id] or not folders(home.pages):
            continue
        if not home.db.exists():
            print(f"Skipped places/{home.id}/answers. It reads build/{home.db.name}, which ./civic build makes.")
            continue
        built = True
        failed += build_home(home, wanted[home.id], side_by_side)
    if not built:
        sys.exit("Build the data first with ./civic build wa.")
    if failed:
        sys.exit(f"{failed} answers failed")


if __name__ == "__main__":
    from engine import answers
    answers.main(sys.argv[1:])
