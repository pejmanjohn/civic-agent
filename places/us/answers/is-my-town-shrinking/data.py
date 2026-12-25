"""Which places have more or fewer people than in 2020, by size, by state and by year, and the country's own growth."""

from engine.answers import Chart, Database, PageData, Places, Point, Series

SOURCE = "us/about-population"
TOWN_YEARS = "July 2020 to July 2025"
FIVE = "five years to July 2025"
# States with a single local government have no share to speak of. Hawaii has Honolulu, and D.C. is one city.
FEWEST = 5

POP = ("(SELECT value FROM f WHERE pk = p.pk AND measure = 'about-population/population' AND category = '' "
       "AND period_type = 'calendar_year' AND period = '{}')")
# Every city and town in the 50 states with an estimate for both years. Puerto Rico is apart, because the country's total leaves it out.
TOWNS = f"""
    WITH t AS (
        SELECT p.id, p.kind, p.state, {POP.format(2010)} AS y2010, {POP.format(2020)} AS y2020, {POP.format(2021)} AS y2021,
               {POP.format(2022)} AS y2022, {POP.format(2023)} AS y2023, {POP.format(2024)} AS y2024, {POP.format(2025)} AS y2025
        FROM places p WHERE p.active = 1 AND p.kind IN ('city', 'town') AND p.state <> 'pr'
    ), towns AS (SELECT * FROM t WHERE y2020 > 0 AND y2025 > 0)
"""
COUNTRY = "SELECT value FROM f WHERE id = 'us' AND measure = 'about-population/population' AND period = ?"
GREW = f"SELECT ({COUNTRY}) - ({COUNTRY})"

SIZES = [("Under 1,000 people", 0, 1_000), ("1,000 to 9,999", 1_000, 10_000),
         ("10,000 to 99,999", 10_000, 100_000), ("100,000 or more", 100_000, 10**9)]
# How much a place changed. The first three add up to every place that got smaller.
PARTS = [("Lost more than 5%", "y2025 < 0.95 * y2020"),
         ("Lost 1% to 5%", "y2025 >= 0.95 * y2020 AND y2025 <= 0.99 * y2020"),
         ("Lost less than 1%", "y2025 > 0.99 * y2020 AND y2025 < y2020"),
         ("Stayed the same or gained less than 1%", "y2025 >= y2020 AND y2025 < 1.01 * y2020"),
         ("Gained 1% to 5%", "y2025 >= 1.01 * y2020 AND y2025 <= 1.05 * y2020"),
         ("Gained more than 5%", "y2025 > 1.05 * y2020")]
NAMED = {"West Virginia", "Illinois", "Indiana", "California", "Ohio", "Texas", "Connecticut"}


def share(where: str, among: str = "1 = 1") -> str:
    return TOWNS + f"SELECT 100.0 * SUM({where}) / COUNT(*) FROM towns WHERE {among}"


def middle(change: str, among: str) -> str:
    return TOWNS + (f", o AS (SELECT {change} AS v, ROW_NUMBER() OVER (ORDER BY {change}) AS n, COUNT(*) OVER () AS size FROM towns WHERE {among}) "
                    "SELECT AVG(v) FROM o WHERE n IN ((size + 1) / 2, (size + 2) / 2)")


def towns(db: Database):
    count = dict(unit="count", source_id=SOURCE, status="estimated")
    percent = dict(unit="percent", source_id=SOURCE, status="estimated")
    big, small = "y2020 >= 100000", "y2020 < 1000"
    illinois, indiana = "state = 'il'", "state = 'in'"
    return {
        "added": db.figure(f"SELECT (({COUNTRY}) - ({COUNTRY})) / 1e6", "2025", "2020", unit="index", period=TOWN_YEARS, source_id=SOURCE, status="estimated"),
        "fewer": db.figure(share("y2025 < y2020"), period=TOWN_YEARS, **percent),
        "all_towns": db.figure(TOWNS + "SELECT COUNT(*) FROM towns", period="2025", **count),
        "no_dot": db.figure(TOWNS + "SELECT COUNT(*) FROM towns JOIN places p ON p.id = towns.id WHERE p.lat IS NULL", period="2025", **count),
        "two_people": db.figure("SELECT 100.0 * SUM(CASE WHEN id IN ('tx', 'fl') THEN value END) / (" + COUNTRY + ") FROM f "
                                "WHERE kind = 'state' AND measure = 'about-population/population' AND period = '2020'", "2020", period="July 2020", **percent),
        "two_growth": db.figure(f"SELECT 100.0 * SUM(CASE WHEN period = '2025' THEN value ELSE -value END) / (({COUNTRY}) - ({COUNTRY})) FROM f "
                                "WHERE id IN ('tx', 'fl') AND measure = 'about-population/population' AND period IN ('2020', '2025')", "2025", "2020",
                                period=TOWN_YEARS, **percent),
        "middle_loss": db.figure(middle("100.0 * (1 - y2025 / y2020)", "y2025 < y2020"), period=TOWN_YEARS, exact=True, **percent),
        "since_2021": db.figure(share("y2025 < y2021"), period="July 2021 to July 2025", **percent),
        "since_2023": db.figure(share("y2025 < y2023"), period="July 2023 to July 2025", **percent),
        "small": db.figure(share("y2025 < y2020", small), period=TOWN_YEARS, **percent),
        "big": db.figure(share("y2025 < y2020", big), period=TOWN_YEARS, **percent),
        "residents": db.figure(TOWNS + "SELECT 100.0 * SUM(CASE WHEN y2025 < y2020 THEN y2020 END) / SUM(y2020) FROM towns WHERE kind = 'city'",
                               period=TOWN_YEARS, **percent),
        "illinois": db.figure(share("y2025 < y2020", illinois), period=TOWN_YEARS, **percent),
        "indiana": db.figure(share("y2025 < y2020", indiana), period=TOWN_YEARS, **percent),
        "west_virginia": db.figure(share("y2025 < y2020", "state = 'wv'"), period=TOWN_YEARS, **percent),
        "texas": db.figure(share("y2025 < y2020", "state = 'tx'"), period=TOWN_YEARS, **percent),
        "illinois_loss": db.figure("SELECT 100.0 * (1 - b.value / a.value) FROM f a JOIN f b ON b.pk = a.pk AND b.measure = a.measure AND b.period = '2025' "
                                   "WHERE a.id = 'il' AND a.measure = 'about-population/population' AND a.period = '2020'", period=TOWN_YEARS, **percent),
        "big_2021": db.figure(share("y2021 < y2020", big), period="year to July 2021", **percent),
        "big_2024": db.figure(share("y2024 < y2023", big), period="year to July 2024", **percent),
        "new_york_lost": db.figure(TOWNS + "SELECT y2020 - y2022 FROM towns WHERE id = 'ny/new-york'", period="July 2020 to July 2022", **count),
        "new_york_back": db.figure(TOWNS + "SELECT y2024 - y2022 FROM towns WHERE id = 'ny/new-york'", period="July 2022 to July 2024", **count),
        "newest": db.figure(GREW, "2026", "2025", period="year to July 2026", **count),
        "peak": db.figure(f"SELECT (({COUNTRY}) - ({COUNTRY})) / 1e6", "2024", "2023", unit="index", period="year to July 2024", source_id=SOURCE, status="estimated"),
        "states_down": db.figure("SELECT COUNT(*) FROM f a JOIN f b ON b.pk = a.pk AND b.measure = a.measure AND b.period = '2026' WHERE a.kind = 'state' "
                                 "AND a.id NOT IN ('pr', 'dc') AND a.measure = 'about-population/population' AND a.period = '2025' AND b.value < a.value",
                                 period="year to July 2026", **count),
        "puerto_rico": db.figure(f"WITH m AS (SELECT {POP.format(2020)} AS y2020, {POP.format(2025)} AS y2025 FROM places p WHERE p.active = 1 AND p.kind = 'city' AND p.state = 'pr') "
                                 "SELECT SUM(y2025 < y2020) FROM m", period=TOWN_YEARS, **count),
        "puerto_rico_all": db.figure("SELECT COUNT(*) FROM places WHERE active = 1 AND kind = 'city' AND state = 'pr'", period="2025", **count),
    }


def charts(db: Database) -> dict[str, Chart]:
    parts = db.rows(TOWNS + "SELECT " + ", ".join(f"100.0 * SUM({where}) / COUNT(*) AS p{i}" for i, (_, where) in enumerate(PARTS)) + " FROM towns")[0]
    mapped = db.rows(TOWNS + "SELECT s.name, towns.state, SUM(y2025 < y2020) AS fewer, 100.0 * SUM(y2025 < y2020) / COUNT(*) AS share, COUNT(*) AS n FROM towns "
                     "JOIN places s ON s.id = towns.state GROUP BY towns.state ORDER BY s.name")
    dots = {r["state"]: [] for r in mapped}
    for r in db.rows(TOWNS + "SELECT towns.state, ROUND(p.lat, 2) AS lat, ROUND(p.lon, 2) AS lon, y2025 >= y2020 AS side FROM towns JOIN places p ON p.id = towns.id WHERE p.lat IS NOT NULL ORDER BY p.id"):
        dots[r["state"]].append([r["lat"], r["lon"], r["side"]])
    sizes = [Point(name, db.value(share("y2025 < y2020", f"y2020 >= {low} AND y2020 < {high}")), highlight=i == 3)
             for i, (name, low, high) in enumerate(SIZES)]
    states = db.rows(TOWNS + "SELECT s.name, towns.state, 100.0 * SUM(y2025 < y2020) / COUNT(*) AS share, COUNT(*) AS n FROM towns "
                     f"JOIN places s ON s.id = towns.state GROUP BY towns.state HAVING COUNT(*) >= {FEWEST} ORDER BY share")
    years = [str(y) for y in range(2021, 2026)]

    def by_year(name, among):
        return Series(name, [Point(y, db.value(share(f"y{y} < y{int(y) - 1}", among))) for y in years])

    growth = db.rows("SELECT a.period AS year, a.value - b.value AS added FROM f a JOIN f b ON b.pk = a.pk AND b.measure = a.measure "
                     "AND CAST(b.period AS INT) = CAST(a.period AS INT) - 1 WHERE a.id = 'us' AND a.measure = 'about-population/population' "
                     "AND CAST(a.period AS INT) > 2020 ORDER BY a.period")
    return {
        "main": Chart("dotmap", "Every city and town, and whether it got smaller from 2020 to 2025", "percent",
                      [Series("Got smaller", [Point(r["name"], r["share"], link="/" + r["state"], more=[f"{r['fewer']:,} of {r['n']:,} cities and towns" if r["n"] > 1 else "It counts as one city"]) for r in mapped])], [SOURCE],
                      noun="State", sides=["Got smaller", "Same size or grew"], dots=dots,
                      note="One dot for each place, whatever its size. We have no location for {no_dot} of them, so they aren't on the map."),
        "amounts": Chart("shares", "How much each city and town changed from 2020 to 2025", "percent",
                      [Series("Share of cities and towns", [Point(name, parts[f"p{i}"], highlight=i < 3) for i, (name, _) in enumerate(PARTS)])], [SOURCE],
                      noun="Change", note="The blue parts are the places that got smaller. Each city or town counts once, whatever its size."),
        "sizes": Chart("bars", "Share of places with fewer people in 2025 than in 2020, by size", "percent",
                       [Series("Got smaller", sizes)], [SOURCE], noun="Size in 2020"),
        "states": Chart("dots", "Share of each state's cities and towns that got smaller, 2020 to 2025", "percent",
                        [Series("Got smaller", [Point(r["name"], r["share"], named=r["name"] in NAMED, highlight=r["state"] == "il",
                                                      more=[f"{r['n']:,} cities and towns"]) for r in states])], [SOURCE],
                        noun="State", zero=True, note="Hawaii and D.C. are left out. Each has one local government of this kind or none."),
        "years": Chart("lines", "Share of places that got smaller each year, July to July", "percent",
                       [by_year("Cities of 100,000 or more", "y2020 >= 100000"), by_year("Places under 1,000", "y2020 < 1000")], [SOURCE],
                       lead="Cities of 100,000 or more", noun="Year to July", zero=True,
                       note="A place can get smaller one year and bigger the next, so these don't add up to the share for all five years."),
        "growth": Chart("columns", "People the country added each year, July to July", "count",
                        [Series("People added", [Point(r["year"], r["added"], highlight=r["year"] == "2026") for r in growth])], [SOURCE],
                        noun="Year to July"),
    }


def my_town(db: Database) -> Places:
    """One line for each city, town, county and state, and its change beside the middle place in its state."""
    sql = f"""
        WITH held AS (
            SELECT p.id, p.kind, p.state, {POP.format(2020)} AS was, {POP.format(2025)} AS now
            FROM places p WHERE p.active = 1 AND p.kind IN ('city', 'town', 'county', 'state')
        ), c AS (
            SELECT *, 100.0 * (now / was - 1) AS pct, CASE WHEN kind = 'town' THEN 'city' ELSE kind END AS sort FROM held WHERE was > 0 AND now > 0
        ), o AS (
            SELECT *, ROW_NUMBER() OVER (PARTITION BY state, sort ORDER BY pct) AS n, COUNT(*) OVER (PARTITION BY state, sort) AS size FROM c
        ), s AS (
            SELECT state, sort, MAX(size) AS places, 100.0 * SUM(now < was) / COUNT(*) AS smaller,
                   AVG(CASE WHEN n IN ((size + 1) / 2, (size + 2) / 2) THEN pct END) AS middle FROM o GROUP BY state, sort
        )
        , typical AS (  /* the middle loss and the middle gain in the country, among places that changed */
            SELECT sort, down, AVG(size) AS size FROM (
                SELECT sort, pct < 0 AS down, ABS(pct) AS size, ROW_NUMBER() OVER (PARTITION BY sort, pct < 0 ORDER BY ABS(pct)) AS n,
                       COUNT(*) OVER (PARTITION BY sort, pct < 0) AS z FROM c WHERE pct <> 0 AND state <> 'pr')
            WHERE n IN ((z + 1) / 2, (z + 2) / 2) GROUP BY sort, down
        )
        SELECT c.id, c.kind, c.now, ABS(c.now - c.was) AS change, ABS(c.pct) AS size, c.pct AS signed, c.was,
               s.smaller AS smaller, s.places, s.middle, n.name AS state_name, typical.size AS typical
        FROM c JOIN places n ON n.id = c.state
        LEFT JOIN s ON s.state = c.state AND s.sort = CASE WHEN c.kind = 'state' THEN 'city' ELSE c.sort END
        LEFT JOIN typical ON typical.sort = c.sort AND typical.down = (c.pct < 0)
        ORDER BY c.id"""
    middles = {}

    def say(r):
        fewer, pct = "fewer" if r["signed"] < 0 else "more", abs(r["signed"])
        people = "person" if r["now"] == 1 else "people"
        enough = (r["places"] or 0) >= FEWEST
        kinds = "counties" if r["kind"] == "county" else "cities and towns"
        if r["kind"] == "state":
            whole = "lost" if r["signed"] < 0 else "gained"
            if not enough:
                return f"{{place}} has **{{size}}** {fewer} people than in 2020. It had {{now}} in July 2025."
            return (f"In {{place}}, **{{smaller}}** of {kinds} got smaller from 2020 to 2025. "
                    f"{{place}} as a whole {whole} {{change}} people, or {{size}}.")
        around = f" In {r['state_name']}, {'{smaller} of' if r['smaller'] else 'none of the'} {kinds} got smaller." if enough else ""
        if r["change"] == 0:
            return f"{{place}} has the same number of people as in 2020, **{{now}}**." + around
        if r["was"] < 100:
            return f"{{place}} had **{{now}}** {people} in July 2025, {{change}} {fewer} than in 2020. In a place this small, one family makes a difference." + around
        if pct < 1:
            little = " A change this small says very little." if r["was"] < 10_000 else ""
            return f"{{place}} is about the same size as in 2020, with **{{change}}** {fewer} people." + little + around
        shrank, lost = ("shrank", "lost") if r["signed"] < 0 else ("grew", "gained")
        kind = "counties" if r["kind"] == "county" else "places"
        return (f"{{place}} has **{{size}}** {fewer} people than in 2020, or {{change}}. "
                f"Most {kind} that {shrank} {lost} {'less' if pct > r['typical'] else 'more'}." + around)

    def remember(r):
        middles[r["id"]] = (r["signed"], r["middle"], r["places"] or 0, r["state_name"], r["kind"])
        return say(r)

    rows = db.place_rows(sql, say=remember,
                         now=dict(unit="count", period="July 2025", source_id=SOURCE, status="estimated"),
                         change=dict(unit="count", period=TOWN_YEARS, source_id=SOURCE, status="estimated"),
                         size=dict(unit="percent", period=TOWN_YEARS, source_id=SOURCE, status="estimated", exact=True),
                         smaller=dict(unit="percent", period=TOWN_YEARS, source_id=SOURCE, status="estimated"))
    where = {r["id"]: [r["lat"], r["lon"]] for r in db.rows("SELECT id, ROUND(lat, 2) AS lat, ROUND(lon, 2) AS lon FROM places WHERE lat IS NOT NULL")}
    country = db.value(f"SELECT 100.0 * (({COUNTRY}) / ({COUNTRY}) - 1)", "2025", "2020")
    for row in rows:
        change, among, places, state, kind = middles[row.id]
        row.at, row.value = where.get(row.id, []), change
        row.bars = [Point(row.name, change, highlight=True)]
        if kind != "state" and places >= FEWEST:
            row.bars.append(Point(f"The typical {'county' if kind == 'county' else 'city or town'} in {state}", among))
        row.bars.append(Point("The whole country", country))
    return Places(
        question="Is {place} growing or shrinking?", sentence="", start="il/peoria",
        chart={"kind": "bars", "unit": "percent", "noun": "Place", "series_name": "Change in people", "plus": True,
               "title": "Change in the number of people in {place}, July 2020 to July 2025", "source_ids": [SOURCE],
               "note": "Typical means the one in the middle, when the whole state is lined up from the biggest loss to the biggest gain."},
        rows=rows,
    )


def said_in_words(db: Database) -> None:
    """The page says these without a number, so stop the build if one is no longer true."""
    past_half = db.value(share("y2020 < y2010", "y2010 > 0")) > 50
    one_in_ten = round(db.value(share("y2025 < 0.95 * y2020", "y2025 < y2020"))) == 10
    five_states = db.value("SELECT COUNT(*) FROM f a JOIN f b ON b.pk = a.pk AND b.measure = a.measure AND b.period = '2025' WHERE a.kind = 'state' "
                           "AND a.id NOT IN ('pr', 'dc') AND a.measure = 'about-population/population' AND a.period = '2024' AND b.value < a.value") == 5
    texas_first = db.rows("SELECT a.id FROM f a JOIN f b ON b.pk = a.pk AND b.measure = a.measure AND b.period = '2025' WHERE a.kind = 'state' "
                          "AND a.measure = 'about-population/population' AND a.period = '2020' ORDER BY b.value - a.value DESC LIMIT 1")[0]["id"] == "tx"
    growth = db.value(GREW, "2026", "2025") == 536_225 - 28_344  # births less deaths, and moves, as the Census Bureau prints them
    if not (past_half and one_in_ten and five_states and texas_first and growth):
        raise ValueError("a sentence with no number in it is out of date. See said_in_words()")


def build(db: Database) -> PageData:
    said_in_words(db)
    return PageData("people", towns(db), charts(db), {"my-town": my_town(db)})
