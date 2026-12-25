"""Which school districts have fewer students than ten years ago, where the growth went, and what happened to teaching jobs."""

from engine.answers import Chart, Database, PageData, Places, Point, Series

SOURCE = "us/services-schools"
FIRST, MIDDLE, LAST = "2015-16", "2020-21", "2025-26"
TEN, FIVE = "fall 2015 to fall 2025", "fall 2020 to fall 2025"
SMALLEST = 100   # below this, one family moves the percentage
FEWEST = 5       # a state with fewer districts has no share to speak of

# Every school system: a district of its own, or one that a city, county, town or state runs, which is held under a category.
SYSTEMS = """
    WITH n AS (
        SELECT id, name, kind, state, category, period, measure, value FROM f
        WHERE measure IN ('services-schools/students', 'services-schools/teachers') AND (kind <> 'state' OR category <> '')
    ), every AS (
        SELECT id, name, kind, state, category,
               MAX(CASE WHEN measure LIKE '%students' AND period = '2015-16' THEN value END) AS y2015,
               MAX(CASE WHEN measure LIKE '%students' AND period = '2020-21' THEN value END) AS y2020,
               MAX(CASE WHEN measure LIKE '%students' AND period = '2025-26' THEN value END) AS y2025,
               MAX(CASE WHEN measure LIKE '%teachers' AND period = '2015-16' THEN value END) AS t2015,
               MAX(CASE WHEN measure LIKE '%teachers' AND period = '2020-21' THEN value END) AS t2020,
               MAX(CASE WHEN measure LIKE '%teachers' AND period = '2025-26' THEN value END) AS t2025
        FROM n GROUP BY id, category
    )"""
# California moved its charter schools out of their districts' counts between 2015 and 2020, so its ten-year change is not real.
TEN_YEARS = SYSTEMS + f", d AS (SELECT * FROM every WHERE state <> 'ca' AND y2015 >= {SMALLEST} AND y2025 IS NOT NULL)"
SINCE_2020 = SYSTEMS + f", d AS (SELECT * FROM every WHERE y2020 >= {SMALLEST} AND y2025 IS NOT NULL)"
RANKED = TEN_YEARS + """, g AS (
        SELECT *, y2025 - y2015 AS gain, SUM(y2025 - y2015) OVER (ORDER BY y2025 - y2015 DESC, id, category) AS running,
               SUM(y2025 - y2015) OVER () AS total FROM d WHERE y2025 > y2015
    )"""
# Whole states, which also count the public schools that no district runs.
STATES = """
    WITH s AS (
        SELECT a.id, a.name, a.value AS y2015, b.value AS y2025, t.value AS t2015, u.value AS t2025
        FROM f a JOIN f b ON b.pk = a.pk AND b.measure = a.measure AND b.category = '' AND b.period = '2025-26'
        LEFT JOIN f t ON t.pk = a.pk AND t.measure = 'services-schools/teachers' AND t.category = '' AND t.period = '2015-16'
        LEFT JOIN f u ON u.pk = a.pk AND u.measure = 'services-schools/teachers' AND u.category = '' AND u.period = '2025-26'
        WHERE a.kind = 'state' AND a.id NOT IN ('pr', 'vi', 'gu', 'as', 'mp') AND a.measure = 'services-schools/students' AND a.category = '' AND a.period = '2015-16'
    )"""
BY_STATE = TEN_YEARS + f", b AS (SELECT state, SUM(y2025 < y2015) AS fewer, COUNT(*) AS districts FROM d GROUP BY state HAVING COUNT(*) >= {FEWEST})"
SHRANK = "y2025 < y2015"

CHANGES = [("Lost more than 30%", "y2025 < 0.7 * y2015"),
           ("Lost 10% to 30%", "y2025 >= 0.7 * y2015 AND y2025 < 0.9 * y2015"),
           ("Lost less than 10%", "y2025 >= 0.9 * y2015 AND y2025 < y2015"),
           ("Same, or gained less than 10%", "y2025 >= y2015 AND y2025 < 1.1 * y2015"),
           ("Gained 10% to 30%", "y2025 >= 1.1 * y2015 AND y2025 < 1.3 * y2015"),
           ("Gained more than 30%", "y2025 >= 1.3 * y2015")]
PATHS = [("Fell both times", "y2020 < y2015 AND y2025 < y2020"),
         ("Fell once", "(y2020 < y2015) + (y2025 < y2020) = 1"),
         ("Didn't fall either time", "y2020 >= y2015 AND y2025 >= y2020")]
NAMED = {"West Virginia", "Mississippi", "Ohio", "Texas", "Washington", "North Dakota", "Delaware"}


def share(where: str, among: str = "1 = 1", base: str = TEN_YEARS) -> str:
    return base + f" SELECT 100.0 * SUM({where}) / COUNT(*) FROM d WHERE {among}"


def figures(db: Database):
    def percent(sql, period=TEN, **more):
        return db.figure(sql, unit="percent", period=period, source_id=SOURCE, **more)

    def count(sql, period=TEN, **more):
        return db.figure(sql, unit="count", period=period, source_id=SOURCE, **more)

    def millions(sql, period):
        return db.figure(sql, unit="index", period=period, source_id=SOURCE)

    middle = (TEN_YEARS + ", o AS (SELECT y2025 / y2015 AS v, ROW_NUMBER() OVER (ORDER BY y2025 / y2015) AS n, COUNT(*) OVER () AS size FROM d) "
              "SELECT {} FROM o WHERE n IN ((size + 1) / 2, (size + 2) / 2)")
    both = "t2015 > 0 AND t2025 > 0"
    texas = STATES + " SELECT 1000 * ROUND((y2025 - y2015) / 1000) FROM s WHERE id = 'tx'"
    return {
        "fewer": percent(share(SHRANK)),
        "tenth": percent(share("y2025 < 0.9 * y2015")),
        "districts": count(TEN_YEARS + " SELECT COUNT(*) FROM d"),
        "middle": percent(middle.format("100.0 * (1 - AVG(v))")),
        "school": count(middle.format("10 * ROUND(50 * AVG(v))")),
        "ca_since": percent(share("y2025 < y2020", "state = 'ca'", SINCE_2020), FIVE),
        "la_looks": percent(SYSTEMS + " SELECT 100.0 * (1 - y2025 / y2015) FROM every WHERE id = 'ca/schools/los-angeles'"),
        "la_since": percent(SYSTEMS + " SELECT 100.0 * (1 - y2025 / y2020) FROM every WHERE id = 'ca/schools/los-angeles'", FIVE),
        "us_down": percent(STATES + " SELECT 100.0 * (1 - SUM(y2025) / SUM(y2015)) FROM s", exact=True),
        "us_then": millions(STATES + " SELECT SUM(y2015) / 1e6 FROM s", "fall 2015"),
        "us_now": millions(STATES + " SELECT SUM(y2025) / 1e6 FROM s", "fall 2025"),
        "small": percent(share(SHRANK, "y2015 < 1000")),
        "large": percent(share(SHRANK, "y2015 >= 10000")),
        "states_most": count(BY_STATE + " SELECT SUM(fewer > 0.5 * districts) FROM b"),
        "states_all": count(BY_STATE + " SELECT COUNT(*) FROM b"),
        "wv": count(BY_STATE + " SELECT fewer FROM b WHERE state = 'wv'"),
        "wv_all": count(BY_STATE + " SELECT districts FROM b WHERE state = 'wv'"),
        "nd": count(BY_STATE + " SELECT fewer FROM b WHERE state = 'nd'"),
        "nd_all": count(BY_STATE + " SELECT districts FROM b WHERE state = 'nd'"),
        "few": count(RANKED + " SELECT COUNT(*) FROM g WHERE running - gain < total / 2.0"),
        "tx_up": count(texas),
        "tx_down": count(SYSTEMS + " SELECT 1000 * ROUND(SUM(y2015 - y2025) / 1000) FROM every WHERE state = 'tx' AND y2015 IS NOT NULL AND y2025 IS NOT NULL"),
        "since_2020": percent(share("y2025 < y2020", base=SINCE_2020), FIVE),
        "back": percent(share("y2025 >= y2015", "y2020 < y2015")),
        "students_down": percent(TEN_YEARS + f" SELECT 100.0 * (1 - SUM(y2025) / SUM(y2015)) FROM d WHERE {SHRANK} AND {both}"),
        "teachers_down": percent(TEN_YEARS + f" SELECT 100.0 * (1 - SUM(t2025) / SUM(t2015)) FROM d WHERE {SHRANK} AND {both}"),
        "as_many": percent(share("t2025 >= t2015", f"{SHRANK} AND {both}")),
        "class_then": db.figure(STATES + " SELECT SUM(y2015) / SUM(t2015) FROM s WHERE t2015 > 0 AND t2025 > 0", unit="index", period="fall 2015", source_id=SOURCE),
        "class_now": db.figure(STATES + " SELECT SUM(y2025) / SUM(t2025) FROM s WHERE t2015 > 0 AND t2025 > 0", unit="index", period="fall 2025", source_id=SOURCE),
        "teachers_without": percent(TEN_YEARS + f" SELECT 100.0 * (1 - SUM(t2025) / SUM(t2015)) FROM d WHERE {SHRANK} AND {both} AND state NOT IN ('fl', 'ak', 'la')", exact=True),
        "lost_all": millions(TEN_YEARS + " SELECT SUM(y2015 - y2025) / 1e6 FROM d", TEN),
        "at_300": percent(share(SHRANK, "y2015 >= 300")),
    }


def charts(db: Database) -> dict[str, Chart]:
    def parts(kinds, among="1 = 1"):
        row = db.rows(TEN_YEARS + " SELECT " + ", ".join(f"SUM({where}) AS p{i}, 100.0 * SUM({where}) / COUNT(*) AS s{i}" for i, (_, where) in enumerate(kinds))
                      + f" FROM d WHERE {among}")[0]
        return [(name, row[f"p{i}"], row[f"s{i}"]) for i, (name, _) in enumerate(kinds)]

    states = db.rows(BY_STATE + " SELECT s.name, b.fewer, b.districts, 100.0 * b.fewer / b.districts AS share FROM b JOIN places s ON s.id = b.state ORDER BY share")
    gainers = db.rows(RANKED + " SELECT g.name, g.y2015, g.y2025, g.gain, s.name AS state FROM g JOIN places s ON s.id = g.state ORDER BY gain DESC LIMIT 6")
    lost = db.rows(TEN_YEARS + " SELECT 100.0 * (1 - SUM(y2025) / SUM(y2015)) AS students, 100.0 * (1 - SUM(t2025) / SUM(t2015)) AS teachers "
                   f"FROM d WHERE {SHRANK} AND t2015 > 0 AND t2025 > 0")[0]
    return {
        "main": Chart("bars", "How many school districts lost or gained students from fall 2015 to fall 2025", "count",
                      [Series("Districts", [Point(name, n, highlight=i < 3) for i, (name, n, _) in enumerate(parts(CHANGES))])], [SOURCE],
                      noun="Change", note="Blue districts have fewer students. Each district counts once, whatever its size."),
        "states": Chart("dots", "Share of each state's districts with fewer students than ten years ago", "percent",
                        [Series("Have fewer students", [Point(r["name"], r["share"], named=r["name"] in NAMED, more=[f"{r['fewer']:,.0f} of {r['districts']:,} districts"])
                                                        for r in states])], [SOURCE], noun="State", zero=True,
                        note="California is left out because it changed how it counts. Hawaii and D.C. have one district each."),
        "gainers": Chart("bars", "The six districts that gained the most students, fall 2015 to fall 2025", "count",
                         [Series("Students gained", [Point(short(r["name"]) + ", " + r["state"], r["gain"], more=[f"From {r['y2015']:,.0f} to {r['y2025']:,.0f} students"])
                                                     for r in gainers])], [SOURCE], noun="District"),
        "paths": Chart("shares", "Did the district's number of students fall from 2015 to 2020, and from 2020 to 2025?", "percent",
                       [Series("Share of districts", [Point(name, s, highlight=i == 0) for i, (name, _, s) in enumerate(parts(PATHS, "y2020 IS NOT NULL"))])], [SOURCE],
                       noun="Path"),
        "teachers": Chart("bars", "What districts with fewer students lost from fall 2015 to fall 2025", "percent",
                          [Series("Fell by", [Point("Students", lost["students"]), Point("Teaching jobs", lost["teachers"], highlight=True)])], [SOURCE], noun="What"),
    }


def short(name: str) -> str:
    for ending in (" Consolidated Independent School District", " Independent School District", " School District"):
        name = name.removesuffix(ending)
    return name


def my_district(db: Database) -> Places:
    """One line for each place that runs schools, beside the middle district in its state, and one for each state."""
    sql = SYSTEMS + f"""
        , p AS (
            SELECT id, name, kind, state, COUNT(y2025) AS systems,
                   CASE WHEN COUNT(y2015) = COUNT(y2025) AND state <> 'ca' THEN SUM(y2015) END AS old,
                   CASE WHEN COUNT(y2020) = COUNT(y2025) THEN SUM(y2020) END AS five,
                   SUM(y2025) AS now, SUM(t2015) AS t2015, SUM(t2020) AS t2020, SUM(t2025) AS t2025
            FROM every WHERE kind <> 'state' AND y2025 > 0 GROUP BY id
        ), q AS (
            SELECT id, name, kind, state, systems, now, NULLIF(COALESCE(old, five), 0) AS was, old IS NOT NULL AS ten, t2025 AS jobs,
                   CASE WHEN old IS NOT NULL THEN t2015 ELSE t2020 END AS jobs_was FROM p
        ), o AS (
            SELECT state, ten, 100.0 * (now / was - 1) AS pct, ROW_NUMBER() OVER (PARTITION BY state, ten ORDER BY now / was) AS n,
                   COUNT(*) OVER (PARTITION BY state, ten) AS size FROM q WHERE was >= {SMALLEST}
        ), m AS (
            SELECT state, ten, MAX(size) AS districts, AVG(CASE WHEN n IN ((size + 1) / 2, (size + 2) / 2) THEN pct END) AS middle FROM o GROUP BY state, ten
        )
        SELECT q.*, 100.0 * (now / was - 1) AS signed, ABS(100.0 * (now / was - 1)) AS change, ABS(now - was) AS moved,
               now / was AS times, m.districts, m.middle AS middle_signed, ABS(m.middle) AS middle,
               100.0 * (jobs / jobs_was - 1) AS jobs_signed, ABS(100.0 * (jobs / jobs_was - 1)) AS jobs_change, s.name AS state_name
        FROM q JOIN places s ON s.id = q.state LEFT JOIN m ON m.state = q.state AND m.ten = q.ten ORDER BY q.id"""

    def say(r):
        """The question above it already names the place."""
        it = "It has" if r["kind"] == "school" else "Its schools have"
        then = "ten years ago" if r["ten"] else "in fall 2020"
        if r["was"] is None:
            return "We can't say. We have no earlier count to compare with its **{now}** students in fall 2025."
        way = "fewer" if r["signed"] < 0 else "more"
        if r["was"] < SMALLEST or r["now"] < SMALLEST:
            line = f"{it} **{{now}}** students, " + (f"{{moved}} {way} than {then}." if r["moved"] else f"the same as {then}.")
            return line + " With so few, one family can move the number."
        if abs(r["signed"]) < 1:
            line = f"Not really. {it} **{{now}}** students, about as many as {then}."
        elif r["signed"] >= 100:
            line = f"No. {it} **{{times}}** as many students as {then}: {{now}}, up from {{was}}."
        else:
            line = f"{'Yes' if r['signed'] < 0 else 'No'}. {it} **{{change}}** {way} students than {then}: {{now}}, {'down' if r['signed'] < 0 else 'up'} from {{was}}."
        if abs(r["signed"]) > 50:
            return line + " That is far from most districts, and this count doesn't say why."
        if r["now"] >= 300 and r["jobs_change"] is not None and 2 <= r["jobs_change"] <= 50:
            same = (r["jobs_signed"] < 0) == (r["signed"] < 0) and abs(r["signed"]) >= 1
            line += f" {'It' if r['kind'] == 'school' else 'They'} {'also ' if same else ''}{'has' if r['kind'] == 'school' else 'have'} {{jobs_change}} {'fewer' if r['jobs_signed'] < 0 else 'more'} teaching jobs."
        if (r["districts"] or 0) >= 10 and r["middle"] >= 1:
            line += f" The middle district in {r['state_name']} has {{middle}} {'fewer' if r['middle_signed'] < 0 else 'more'} students."
        return line

    spec = {**{k: dict(unit="percent", period=TEN, source_id=SOURCE) for k in ("change", "middle", "jobs_change")},
            "now": dict(unit="count", period="fall 2025", source_id=SOURCE), "was": dict(unit="count", period="fall 2015, or fall 2020", source_id=SOURCE), "moved": dict(unit="count", period=TEN, source_id=SOURCE),
            "times": dict(unit="times", period=TEN, source_id=SOURCE)}
    return Places("Is {place} losing students?", "", "oh/schools/columbus-city", {}, [*db.place_rows(sql, say=say, **spec), *state_lines(db)])


def state_lines(db: Database):
    sql = SYSTEMS + f"""
        , w AS (
            SELECT a.id, a.value AS was, b.value AS now FROM f a JOIN f b ON b.pk = a.pk AND b.measure = a.measure AND b.category = '' AND b.period = '{LAST}'
            WHERE a.kind = 'state' AND a.measure = 'services-schools/students' AND a.category = '' AND a.period = '{FIRST}'
        ), e AS (
            SELECT state, SUM(CASE WHEN state = 'ca' THEN y2025 < y2020 ELSE y2025 < y2015 END) AS fewer, COUNT(*) AS districts FROM every
            WHERE y2025 IS NOT NULL AND CASE WHEN state = 'ca' THEN y2020 ELSE y2015 END >= {SMALLEST} GROUP BY state
        )
        SELECT w.id, s.name, e.fewer, e.districts, w.now, 100.0 * (w.now / w.was - 1) AS signed, ABS(100.0 * (w.now / w.was - 1)) AS change
        FROM w JOIN places s ON s.id = w.id LEFT JOIN e ON e.state = w.id ORDER BY w.id"""

    def say(r):
        change = "about as many as" if abs(r["signed"]) < 1 else f"{{change}} {'fewer' if r['signed'] < 0 else 'more'} than"
        name = {"dc": "Washington, D.C.,", "vi": "the U.S. Virgin Islands"}.get(r["id"], r["name"])
        if (r["districts"] or 0) < FEWEST:
            return f"Public schools in {name} have **{{now}}** students, {change} ten years ago."
        since = "in fall 2020" if r["id"] == "ca" else "ten years ago"
        return (f"In {name}, **{{fewer}}** of {{districts}} school districts have fewer students than {since}. "
                f"All of its public schools together have {change.replace(' than', ' students than').replace('many as', 'many students as')} ten years ago.")

    return db.place_rows(sql, say=say, fewer=dict(unit="count", period=TEN, source_id=SOURCE), districts=dict(unit="count", period="fall 2025", source_id=SOURCE),
                         now=dict(unit="count", period="fall 2025", source_id=SOURCE), change=dict(unit="percent", period=TEN, source_id=SOURCE))


def build(db: Database) -> PageData:
    db.conn.execute("PRAGMA cache_size = -200000")  # every figure reads the same rows, so keep them in memory
    return PageData("schools", figures(db), charts(db), {"my-district": my_district(db)})
