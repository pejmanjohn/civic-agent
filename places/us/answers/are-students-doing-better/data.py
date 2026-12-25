"""School spending per student after inflation beside national test scores, for the country, every state and most districts."""

from engine.answers import AnswerError, Chart, PageData, Places, Point, Series

THEN, MID, NOW = "2013-14", "2018-19", "2023-24"  # the school years the Census Bureau tables hold
FIRST, BEFORE, LAST = "2015", "2019", "2024"  # the first test after THEN, the last before the pandemic, the newest
EVERY, PEAK = "2003", "2013"  # the first test every state took, and the high point for three of the four
TESTS = {"Fourth-grade reading": "reading4", "Eighth-grade reading": "reading8", "Fourth-grade math": "math4", "Eighth-grade math": "math8"}
MONEY, SCORES, PEOPLE, PRICES = "us/spending-schools", "us/results-schools", "us/services-schools", "us/about-inflation"
CLASS, SMALLEST, FEWEST = 25, 300, 10  # students in the example class, students in a district we show, districts that make a middle

ONE = "SELECT value FROM f WHERE id = ? AND measure = ? AND category = '' AND period = ?"
CPI = "(SELECT value FROM f WHERE id = 'us' AND measure = 'about-inflation/cpi_us' AND category = '' AND period_type = 'school_year' AND period = '{}')"
RISE = f"({CPI.format(NOW)} / {CPI.format(THEN)})"  # what a dollar of THEN has to be to buy the same in NOW
SPENT = "SELECT max(CASE WHEN period = '{}' THEN value END) FROM f WHERE id = 'us' AND measure = 'spending-schools/{}' AND category = ''"
SPENT_THEN, SPENT_NOW = (f"({SPENT.format(period, 'current')})" for period in (THEN, NOW))

# One row for each state and D.C.: spending, its change after inflation, and the change in points on each test.
# A change is clear when it is larger than the two margins of error taken together, with 5% to spare. The test's own check
# is that much stricter, because a state's margin is itself an estimate. For fourth-grade reading both give the same 51 answers.
MOVED = ", ".join(
    f"max(CASE WHEN measure = 'results-schools/{t}' AND period = '{b}' THEN value END) - max(CASE WHEN measure = 'results-schools/{t}' AND period = '{a}' THEN value END) AS {t}{name}"
    for t in TESTS.values() for a, b, name in ((FIRST, LAST, ""), (BEFORE, LAST, "_after"), (PEAK, LAST, "_peak")))
MARGIN = ", ".join(
    f"1.05 * 1.05 * sum(CASE WHEN measure = 'results-schools/{t}_margin' AND period IN ('{FIRST}', '{LAST}') THEN value * value END) AS {t}_margin" for t in TESTS.values())
STATES = f"""
    WITH s AS (
        SELECT id, name, {MOVED}, {MARGIN},
               max(CASE WHEN measure = 'spending-schools/current' AND period = '{NOW}' THEN value END) AS spent,
               100.0 * (max(CASE WHEN measure = 'spending-schools/current' AND period = '{NOW}' THEN value END)
                        / max(CASE WHEN measure = 'spending-schools/current' AND period = '{THEN}' THEN value END) / {RISE} - 1) AS grew
        FROM f WHERE kind = 'state' AND category = '' AND (measure LIKE 'results-schools/%' OR measure = 'spending-schools/current')
        GROUP BY id HAVING count(CASE WHEN measure = 'results-schools/reading4' THEN 1 END) > 0
    )
"""

# One row for each district with a figure the Census Bureau did not have to fill in for the year we show. In some states
# cities, towns or counties run the schools. In others, such as California, a county's figure is for special programs only.
# A government with one school system may have it listed by name, and one with several has no single figure.
# The middle is the state's, over districts of the same minimum size. Figures under half or over twice it are left out:
# most are districts that enroll students they do not teach, or the other way round.
DISTRICTS = f"""
    WITH each_system AS (
        SELECT id, name, state, category, count(*) OVER (PARTITION BY id) AS systems,
               max(CASE WHEN measure = 'spending-schools/current' AND period = '{THEN}' AND status <> 'estimated' THEN value END) AS was,
               max(CASE WHEN measure = 'spending-schools/current' AND period = '{MID}' AND status <> 'estimated' THEN value END) AS mid,
               max(CASE WHEN measure = 'spending-schools/current' AND period = '{NOW}' AND status <> 'estimated' THEN value END) AS now,
               max(CASE WHEN measure = 'services-schools/students' AND period = '2025-26' THEN value END) AS students
        FROM f WHERE (kind IN ('school', 'city', 'town') OR (kind = 'county' AND state IN ('ak', 'md', 'nc', 'tn', 'va'))) AND active = 1
               AND measure IN ('spending-schools/current', 'services-schools/students')
        GROUP BY id, category
    ),
    d AS (SELECT * FROM each_system WHERE category = '' OR systems = 1),
    ordered AS (
        SELECT state, {{year}} AS value, row_number() OVER (PARTITION BY state ORDER BY {{year}}) AS n, count(*) OVER (PARTITION BY state) AS held
        FROM d WHERE {{year}} IS NOT NULL AND students >= {SMALLEST}
    ),
    middles AS (SELECT state, avg(value) AS middle, max(held) AS held FROM ordered WHERE n IN ((held + 1) / 2, (held + 2) / 2) GROUP BY state)
    SELECT d.id, d.{{year}} AS spent, m.middle, p.name AS state_name,
           100.0 * abs(d.{{year}} / d.was / ({{after}} / {CPI.format(THEN)}) - 1) AS change, d.{{year}} / d.was < {{after}} / {CPI.format(THEN)} AS less,
           EXISTS (SELECT 1 FROM coverage c JOIN places q ON q.pk = c.place WHERE q.id = d.id AND c.record = 'results' AND c.own = 'loaded') AS results
    FROM d JOIN middles m ON m.state = d.state JOIN places p ON p.id = d.state
    WHERE d.{{year}} IS NOT NULL AND {{only}} AND d.students >= {SMALLEST} AND m.held >= {FEWEST} AND d.{{year}} BETWEEN m.middle / 2 AND m.middle * 2
"""
DISTRICTS_NOW = DISTRICTS.format(year="now", after=CPI.format(NOW), only="1")
DISTRICTS_MID = DISTRICTS.format(year="mid", after=CPI.format(MID), only="d.now IS NULL")


def points(change: float) -> str:
    return "point" if round(abs(change)) == 1 else "points"


def say_state(r: dict) -> str:
    """The headline again, for one state and beside the country. A change that could be chance says so."""
    where, change = "Washington, D.C." if r["id"] == "dc" else "{place}", r["reading4"]
    reading = "hardly moved" if round(abs(change)) == 0 else f"{'fell' if change < 0 else 'rose'} {{reading}} {points(change)}" + ("" if r["reading4_clear"] else ", which could be chance")
    return (f"In ten years, spending per student in {where} {'fell' if r['less'] else 'rose'} {{grew}} after inflation, to **{{spent}}** in 2023-24. "
            f"From 2015 to 2024 fourth-grade reading scores {reading}. Across the country, spending rose {{nation_grew}} and those scores fell {{nation}}.")


def say_district(year: str, years: str, why: str = ""):
    def say(r: dict) -> str:
        change = ""
        if r["change"] is not None and r["change"] <= 75:
            change = ("the same as" if round(r["change"]) == 0 else f"{{change}} {'less' if r['less'] else 'more'} than") + f" {years} years earlier after inflation. "
        return f"Its schools spent **{{spent}}** on each student in {year}" + (f", {change}" if change else ". ") + f"The middle district in {r['state_name']} spent {{middle}}.{why} " + ("Its results are on its own page." if r["results"] else "We don't have its test scores yet.")
    return say


def build(db):
    span, tested = f"{THEN} to {NOW}", f"{FIRST} to {LAST}"
    money, scores = {"source_id": MONEY, "status": "provisional"}, {"source_id": SCORES}

    def states(select, unit="count", period=tested, source=scores):
        return db.figure(f"{STATES} SELECT {select} FROM s", unit=unit, period=period, **source)

    def fall(test, a, b):
        return db.figure(f"SELECT ({ONE}) - ({ONE})", "us", f"results-schools/{test}", a, "us", f"results-schools/{test}", b, unit="count", period=f"{a} to {b}", **scores)

    def share(period):
        parts = " + ".join(f"({SPENT.format(period, part)})" for part in ("federal", "state", "local"))
        return db.figure(f"SELECT 100.0 * ({SPENT.format(period, 'federal')}) / ({parts})", unit="percent", period=period, **money)

    extra = " + ".join(f"({SPENT.format(NOW, part)}) - ({SPENT.format(THEN, part)}) * {RISE}" for part in ("federal", "state", "local"))
    federal = f"({SPENT.format(NOW, 'federal')}) - ({SPENT.format(THEN, 'federal')}) * {RISE}"
    teaching = f"({SPENT.format(NOW, 'instruction')}) - ({SPENT.format(THEN, 'instruction')})"
    # States that reported both counts in both years.
    ratio = """SELECT sum(CASE WHEN measure = 'services-schools/students' THEN value END) / sum(CASE WHEN measure = 'services-schools/teachers' THEN value END)
               FROM f WHERE kind = 'state' AND category = '' AND period = ? AND measure IN ('services-schools/students', 'services-schools/teachers') AND id IN (
                   SELECT id FROM f WHERE kind = 'state' AND category = '' AND measure IN ('services-schools/students', 'services-schools/teachers')
                   AND period IN ('2015-16', '2025-26') AND id IN (SELECT id FROM f WHERE measure = 'results-schools/reading4') GROUP BY id HAVING count(*) = 4)"""
    half = f"{STATES} SELECT avg(-reading4) FROM (SELECT reading4, ntile(2) OVER (ORDER BY grew) AS part FROM s) WHERE part = ?"

    figures = {
        "grew": db.figure(f"SELECT 100.0 * ({SPENT_NOW} / {SPENT_THEN} / {RISE} - 1)", unit="percent", period=span, **money),
        "spent": db.figure(ONE, "us", "spending-schools/current", NOW, unit="usd", period=NOW, **money),
        "beyond": db.figure(f"SELECT {SPENT_NOW} - {SPENT_THEN} * {RISE}", unit="usd", period=span, **money),
        "class_more": db.figure(f"SELECT 1000 * round({CLASS} * ({SPENT_NOW} - {SPENT_THEN} * {RISE}) / 1000)", unit="usd", period=NOW, **money),
        "inflation": db.figure(f"SELECT 100.0 * ({RISE} - 1)", unit="percent", period=span, source_id=PRICES),
        "states": states("count(*)"),
        "reading_fell": states("sum(reading4 < 0)"),
        "reading_unclear": states("sum(reading4 < 0 AND reading4 * reading4 <= reading4_margin)"),
        "reading_fell_peak": states("sum(reading4_peak < 0)", period=f"{PEAK} to {LAST}"),
        "below": db.figure(f"""SELECT count(*) FROM f a JOIN f b ON b.id = a.id AND b.measure = a.measure AND b.category = '' AND b.period = ?
                               JOIN f x ON x.id = a.id AND x.measure = a.measure || '_margin' AND x.category = '' AND x.period = a.period
                               JOIN f y ON y.id = a.id AND y.measure = x.measure AND y.category = '' AND y.period = b.period
                               WHERE a.id = 'us' AND a.category = '' AND a.period = ? AND a.measure IN ('results-schools/reading4', 'results-schools/reading8', 'results-schools/math4', 'results-schools/math8')
                               AND b.value < a.value AND (a.value - b.value) * (a.value - b.value) > x.value * x.value + y.value * y.value""",
                           LAST, EVERY, unit="count", period=f"{EVERY} to {LAST}", **scores),
        "tests": db.figure("SELECT count(DISTINCT measure) FROM f WHERE id = 'us' AND category = '' AND period = ? AND measure IN ('results-schools/reading4', 'results-schools/reading8', 'results-schools/math4', 'results-schools/math8')",
                           LAST, unit="count", period=LAST, **scores),
        "federal_part": db.figure(f"SELECT 100.0 * ({federal}) / ({extra})", unit="percent", period=span, **money),
        "federal_now": share(NOW),
        "teaching": db.figure(f"SELECT 100.0 * ({teaching}) / ({SPENT_NOW} - {SPENT_THEN})", unit="count", period=span, **money),
        "ratio_then": db.figure(ratio, "2015-16", unit="index", period="2015-16", source_id=PEOPLE),
        "ratio_now": db.figure(ratio, "2025-26", unit="index", period="2025-26", source_id=PEOPLE),
        "reading_down": fall("reading4", FIRST, LAST),
        "math_before": fall("math8", PEAK, BEFORE),
        "math_after": fall("math8", BEFORE, LAST),
        "more_half": db.figure(half, 2, unit="index", period=tested, **scores),
        "less_half": db.figure(half, 1, unit="index", period=tested, **scores),
        "ms_up": db.figure(f"{STATES} SELECT reading4 FROM s WHERE id = 'ms'", unit="count", period=tested, **scores),
        "ms_spent": db.figure(ONE, "ms", "spending-schools/current", NOW, unit="usd", period=NOW, **money),
        "ms_under": db.figure(f"{STATES} SELECT sum(spent < (SELECT spent FROM s WHERE id = 'ms')) FROM s", unit="count", period=NOW, **money),
    }

    # Stop if the story in the words no longer matches the data.
    v = {key: figure.value for key, figure in figures.items()}
    rows = db.rows(f"{STATES} SELECT *, reading4 * reading4 > reading4_margin AS reading4_clear, math8 * math8 > math8_margin AS math8_clear, "
                   "math4 * math4 > math4_margin AS math4_clear, reading8 * reading8 > reading8_margin AS reading8_clear FROM s ORDER BY name")
    by = {r["id"]: r for r in rows}
    moved = {(t, a, b): db.value(f"SELECT ({ONE}) - ({ONE})", "us", f"results-schools/{t}", b, "us", f"results-schools/{t}", a)
             for t in TESTS.values() for a, b in ((FIRST, BEFORE), (BEFORE, LAST), (FIRST, LAST), (EVERY, PEAK), (PEAK, BEFORE), (PEAK, LAST), ("2022", LAST))}
    ms, least = by["ms"], sorted(rows, key=lambda r: r["grew"])[:3]
    score = {(i, t): db.value(ONE, i, f"results-schools/{t}", LAST) for i in ("us", "ms") for t in TESTS.values()}
    margin = {(i, t): db.value(ONE, i, f"results-schools/{t}_margin", LAST) for i in ("us", "ms") for t in TESTS.values()}
    checks = {
        "51 states with D.C.": v["states"] == 51,
        "eighth-grade math fell in every state": all(r["math8"] < 0 for r in rows),
        "fourth-grade reading fell everywhere but Hawaii and Mississippi": {r["id"] for r in rows if r["reading4"] >= 0} == {"hi", "ms"},
        "it did from 2013 too": all(r["math8_peak"] < 0 for r in rows),
        "all four rose from 2003 to 2013": all(moved[t, EVERY, PEAK] > 2 for t in TESTS.values()),
        "fourth-grade math is coming back and reading is not": moved["math4", "2022", LAST] > 2 and moved["reading4", "2022", LAST] < -1 and moved["reading8", "2022", LAST] < -1,
        "it did from 2019 too, and reading fell nearly everywhere": all(r["math8_after"] < 0 for r in rows) and sum(r["reading4_after"] < 0 for r in rows) >= 45,
        "Mississippi is the only clear rise in fourth-grade reading": [r["id"] for r in rows if r["reading4"] > 0 and r["reading4_clear"]] == ["ms"],
        "Alaska, Montana and Wyoming did not spend more after inflation": {r["id"] for r in least} == {"ak", "mt", "wy"} and [r["grew"] < 0 for r in rows].count(True) == 3,
        "federal money is about a quarter of the rise": 23 < v["federal_part"] < 27,
        "states and local taxes each beat inflation": all(
            db.value(ONE, "us", f"spending-schools/{part}", NOW) / db.value(ONE, "us", f"spending-schools/{part}", THEN) > 1.4 for part in ("state", "local")),
        "most tests were slipping before 2019": all(-5 < moved[test, PEAK, BEFORE] < -1 for test in ("reading4", "reading8", "math8")),
        "and fell faster after": all(moved[test, BEFORE, LAST] / 5 < moved[test, PEAK, BEFORE] / 6 * 1.4 for test in ("reading4", "reading8", "math8")),
        "all four fell after 2019": all(moved[t, BEFORE, LAST] < -2 for t in TESTS.values()),
        "only fourth-grade math is still above 2003": [test for test in TESTS.values() if moved[test, EVERY, PEAK] + moved[test, PEAK, LAST] > 0] == ["math4"],
        "no clear pattern between money and scores": abs(v["more_half"] - v["less_half"]) < 1,
        "Mississippi rose in both fourth-grade tests and in neither eighth-grade one": ms["reading4_clear"] and ms["math4_clear"] and ms["math4"] > 0 and not ms["reading8_clear"] and not ms["math8_clear"],
        "Mississippi's fourth graders now read better than the country's": (score["ms", "reading4"] - score["us", "reading4"]) ** 2 > margin["ms", "reading4"] ** 2 + margin["us", "reading4"] ** 2,
        "fewer students for each teacher": v["ratio_now"] < v["ratio_then"] - 0.5,
    }
    if not all(checks.values()):
        raise AnswerError(f"the results changed; reread the page before publishing it: {[name for name, ok in checks.items() if not ok]}")

    def sums(part, period):
        return db.value(ONE, "us", f"spending-schools/{part}", period)

    def since(place, test, start=FIRST):
        """Points gained or lost since the first year, for every year the test was given."""
        return db.series("", "SELECT b.period, b.value - a.value FROM f a JOIN f b ON b.id = a.id AND b.measure = a.measure AND b.category = '' "
                         "WHERE a.id = ? AND a.measure = ? AND a.category = '' AND a.period = ? AND b.period >= a.period ORDER BY b.period", place, f"results-schools/{test}", start).points

    def tested_in(state):
        """Every score since the first year. The last one says so when the whole change could be chance."""
        points = db.series("", "SELECT period, value FROM f WHERE id = ? AND measure = 'results-schools/reading4' AND category = '' AND period >= ? ORDER BY period", state["id"], FIRST).points
        points[-1].note = "" if state["reading4_clear"] else "could be chance"
        return points

    was, kept = sums("current", THEN), db.value(f"SELECT {SPENT_THEN} * {RISE}")
    named = {"Mississippi", "Vermont", "Oregon", "California", "New York", "Alaska"}
    charts = {
        "main": Chart("strands", "Fourth-grade reading scores in every state, 2015 to 2024", "index",
                      [Series("Washington, D.C." if r["id"] == "dc" else r["name"], tested_in(r), r["id"]) for r in rows], [SCORES],
                      picked=["Mississippi", "Hawaii"], noun="Test year",
                      note="Each line is a state, and one is Washington, D.C. {reading_fell} of the {states} ended lower than they started. "
                           "The test is scored from 0 to 500, and this shows only the part where the states are."),
        "money": Chart("shares", "What schools spent on each student in 2023-24", "usd",
                       [Series("Spending per student", [Point("What they spent in 2013-14", was), Point("What inflation alone would add", kept - was),
                                                        Point("What schools added beyond that", v["spent"] - kept, highlight=True)])], [MONEY, PRICES],
                       note="Running schools, not new buildings. State, local and federal money together. Rounded, so adding them can be off by a dollar."),
        "sources": Chart("grew", "School money by where it came from, 2013-14 and 2023-24", "usd",
                         [Series(period, [Point(name, sums(part, period)) for name, part in (("Federal", "federal"), ("State", "state"), ("Local", "local"))]) for period in (THEN, NOW)],
                         [MONEY, PRICES], ref={"value": v["inflation"], "label": "Inflation"}, noun="Source",
                         note="All school money, with new buildings. These amounts are for all students together."),
        "long": Chart("lines", "Change in the country's average score since 2003, in points", "index",
                      [Series(name, since("us", test, EVERY)) for name, test in TESTS.items()], [SCORES], lead="Eighth-grade math", plus=True, noun="Test year",
                      note="Public schools. 2003 was the first year every state took all four tests."),
        "states": Chart("scatter", "Change in spending and in fourth-grade reading scores, by state", "index",
                        [Series("Change in reading score", [Point(r["name"], r["reading4"], x=r["grew"], named=r["name"] in named) for r in rows])], [MONEY, SCORES, PRICES],
                        x={"label": "Change in spending per student after inflation", "unit": "percent"}, measure="Change in reading score, in points", plus=True, noun="State",
                        note="Spending from 2013-14 to 2023-24, scores from 2015 to 2024."),
        "mississippi": Chart("lines", "Change in fourth-grade reading scores since 2015, in points", "index",
                             [Series("Mississippi", since("ms", "reading4")), Series("The country", since("us", "reading4"))], [SCORES], lead="Mississippi", plus=True, noun="Test year"),
    }

    spec = {name: dict(unit=unit, period=period, source_id=source, status=status) for name, unit, period, source, status in (
        ("spent", "usd", NOW, MONEY, "provisional"), ("grew", "percent", span, MONEY, "provisional"),
        ("reading", "count", tested, SCORES, "final"), ("nation", "count", tested, SCORES, "final"),
        ("nation_grew", "percent", span, MONEY, "provisional"))}
    district = lambda year: {name: dict(unit=unit, period=year, source_id=MONEY, status="provisional" if year == NOW else "final")
                             for name, unit in (("spent", "usd"), ("middle", "usd"), ("change", "percent"))}
    places = [
        *db.place_rows(f"{STATES} SELECT id, spent, grew < 0 AS less, abs(grew) AS grew, reading4, abs(reading4) AS reading, ? AS nation, ? AS nation_grew, reading4 * reading4 > reading4_margin AS reading4_clear FROM s",
                       figures["reading_down"].value, figures["grew"].value, say=say_state, **spec),
        *db.place_rows(DISTRICTS_NOW, say=say_district(NOW, "ten"), **district(NOW)),
        *db.place_rows(DISTRICTS_MID, say=say_district(MID, "five", " Its newer figure is partly the Census Bureau's own estimate."), **district(MID)),
    ]
    return PageData("schools", figures, charts, {"my-schools": Places("What about {place}?", "", "oh/schools/olentangy", {}, places)})
