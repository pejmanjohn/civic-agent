"""What cities and counties spend on police and sheriffs, from their own yearly filings.

A city that hires the sheriff reports the cost, and so does the county. Seattle changed how it sorted
police costs in 2018 and planned a one-time payment for back pay in 2024. The page says so wherever
either could mislead, and leaves Seattle out of the comparisons it would distort.

Which cities have crime figures good enough to compare is decided once, in is-crime-going-up.
"""

from answers import ANSWERS, PageData, Chart, Database, Figure, PlaceRow, Places, Point, Series, load


POLICE, FIRE, COURTS = "Police and sheriff", "Fire and emergency medical services", "Courts and jail"
UTILITIES = ("Water", "Sewer and reclaimed water", "Garbage and recycling", "Storm drainage", "Electric or gas utility",
             "Combined utilities", "Irrigation and reclamation", "Cable and internet")
OF_NOTE, SMALLEST = 5_000, 2_500
BUYS = 10  # Below this percent for salaries and benefits, a city is buying its policing from someone else.
CRIME = load(ANSWERS / "is-crime-going-up")
FIRST, LAST = "2015", "2024"

# Yearly spending by service: cities, counties and, for fire, the fire districts.
LOCAL = f"""
    WITH spent AS (
        SELECT f.government_id AS id, g.kind, REPLACE(f.period, 'FY', '') AS period, f.value,
               CASE WHEN g.kind = 'special' THEN '{FIRE}' ELSE f.category END AS category
        FROM figures f JOIN governments g ON g.id = f.government_id
        WHERE f.measure_id = 'sao_spending' AND ((g.kind IN ('city', 'county') AND f.category <> '')
              OR (g.detail = 'Fire Protection District' AND f.category = ''))
    ), prices AS (
        SELECT period, value FROM figures WHERE government_id = 'wa' AND measure_id = 'cpi_us' AND period_type = 'calendar_year'
    ), people AS (
        SELECT government_id AS id, period, value FROM figures WHERE measure_id = 'population' AND category = ''
    ), officers AS (
        SELECT f.period, SUM(f.value) AS value FROM figures f JOIN governments g ON g.id = f.government_id
        WHERE f.measure_id = 'police_officers' AND g.kind IN ('city', 'county') GROUP BY f.period
    ), types AS (
        SELECT government_id AS id, period, category AS type, value FROM figures WHERE measure_id = 'local_police_spending' AND category <> ''
    )
"""
# Cities outside Seattle, everything but utilities.
CITY_BUDGETS = LOCAL + f""", budgets AS (
        SELECT * FROM spent WHERE kind = 'city' AND id <> 'city:seattle' AND category NOT IN {UTILITIES}
    )
"""
# Cities that reported police spending every year, in 2024 dollars for each resident, and the middle one each year.
STEADY = LOCAL + f""", steady AS (
        SELECT s.id, s.period, s.value, s.value / n.value * (SELECT value FROM prices WHERE period = '{LAST}') / p.value AS rate
        FROM spent s JOIN people n USING (id, period) JOIN prices p USING (period)
        WHERE s.kind = 'city' AND s.category = '{POLICE}' AND s.period BETWEEN '{FIRST}' AND '{LAST}'
          AND (SELECT value FROM people z WHERE z.id = s.id AND z.period = '{LAST}') >= ?
          AND (SELECT COUNT(*) FROM spent z WHERE z.id = s.id AND z.category = '{POLICE}' AND z.period BETWEEN '{FIRST}' AND '{LAST}') = 10
    ), ranked AS (
        SELECT *, ROW_NUMBER() OVER (PARTITION BY period ORDER BY rate) AS place, COUNT(*) OVER (PARTITION BY period) AS many FROM steady
    ), middle AS (
        SELECT period, AVG(rate) AS rate FROM ranked WHERE place IN ((many + 1) / 2, (many + 2) / 2) GROUP BY period
    )
"""
# One row for each city with a full 2024 filing. A figure that halved or doubled in a year is a filing problem, not a budget.
CITIES = LOCAL + f""", rates AS (
        SELECT s.id, g.name, g.county, n.value AS residents, s.value AS dollars, s.value / n.value AS rate,
               100 * s.value / (SELECT SUM(value) FROM spent z WHERE z.id = s.id AND z.period = s.period AND z.category NOT IN {UTILITIES}) AS share,
               100 * (s.value / n.value / (SELECT value FROM prices WHERE period = '{LAST}')
                      / (then_s.value / then_n.value / (SELECT value FROM prices WHERE period = '{FIRST}')) - 1) AS moved,
               100 * COALESCE((SELECT SUM(value) FROM types t WHERE t.id = s.id AND t.period = s.period AND t.type IN ('Salaries', 'Benefits')), 0) / s.value AS payroll
        FROM spent s JOIN governments g ON g.id = s.id JOIN people n ON n.id = s.id AND n.period = s.period
        LEFT JOIN spent then_s ON then_s.id = s.id AND then_s.period = '{FIRST}' AND then_s.category = s.category
        LEFT JOIN people then_n ON then_n.id = s.id AND then_n.period = '{FIRST}'
        WHERE s.kind = 'city' AND s.period = '{LAST}' AND s.category = '{POLICE}' AND n.value >= ?
          AND s.value / (SELECT value FROM spent b WHERE b.id = s.id AND b.period = '2023' AND b.category = s.category) BETWEEN 0.5 AND 2
          AND NOT EXISTS (SELECT 1 FROM notes x WHERE x.government_id = s.id AND x.period = s.period AND x.kind = 'likely_error'
                          AND x.measure_id IN ('population', 'sao_spending') AND x.category IN ('', s.category))
    ), ranked AS (
        SELECT *, RANK() OVER (ORDER BY rate) - 1 AS below, COUNT(*) OVER () AS many, ROW_NUMBER() OVER (ORDER BY rate) AS place FROM rates
    )
"""
# Police spending and reported crime in the cities the crime page compares from 2019.
PAIRS = LOCAL + "," + CRIME.CITIES.strip().removeprefix("WITH").replace("?", str(CRIME.SMALLEST)) + f""", crime AS (
        SELECT r.id, CAST(r.year AS TEXT) AS period, r.property / r.residents AS rate FROM runs r JOIN cities c USING (id) WHERE c.start = 2019
    ), pairs AS (
        SELECT c.id, g.name, b_n.value AS residents, 100 * (b.rate / a.rate - 1) AS crime,
               100 * (b_s.value / b_n.value / b_p.value / (a_s.value / a_n.value / a_p.value) - 1) AS spending
        FROM cities c JOIN governments g ON g.id = c.id
        JOIN crime a ON a.id = c.id AND a.period = '2019' JOIN crime b ON b.id = c.id AND b.period = '{LAST}'
        JOIN spent a_s ON a_s.id = c.id AND a_s.period = '2019' AND a_s.category = '{POLICE}'
        JOIN spent b_s ON b_s.id = c.id AND b_s.period = '{LAST}' AND b_s.category = '{POLICE}'
        JOIN people a_n ON a_n.id = c.id AND a_n.period = '2019' JOIN people b_n ON b_n.id = c.id AND b_n.period = '{LAST}'
        JOIN prices a_p ON a_p.period = '2019' JOIN prices b_p ON b_p.period = '{LAST}'
        WHERE b_n.value >= 10000
    ), halves AS (
        SELECT *, NTILE(2) OVER (ORDER BY spending DESC) AS half FROM pairs
    ), placed AS (
        SELECT *, ROW_NUMBER() OVER (PARTITION BY half ORDER BY crime) AS place, COUNT(*) OVER (PARTITION BY half) AS many FROM halves
    )
"""


def build(db: Database) -> PageData:
    total = "(SELECT SUM(value) FROM spent WHERE category = ? AND period = ?)"
    grew = LOCAL + f"SELECT 100 * ({total} / {total} - 1)"
    price = f"(SELECT value FROM prices WHERE period = '{LAST}') / (SELECT value FROM prices WHERE period = '{FIRST}')"
    people = f"(SELECT value FROM people WHERE id = 'wa' AND period = '{LAST}') / (SELECT value FROM people WHERE id = 'wa' AND period = '{FIRST}')"
    officer = "(SELECT value FROM officers WHERE period = ?)"
    seattle = "(SELECT value FROM spent WHERE id = 'city:seattle' AND category = ? AND period = ?)"
    middle = STEADY + "SELECT rate FROM middle WHERE period = ?"
    fewer = STEADY + f"SELECT COUNT(*) FROM steady a JOIN steady b USING (id) WHERE a.period = '2019' AND b.period = ? AND b.value < a.value"
    crime = "SELECT ? * 100 * ({0} / {0} - 1)".format(
        "(SELECT o.value / n.value FROM figures o JOIN figures n USING (government_id, period) WHERE o.measure_id = ? "
        "AND n.measure_id = 'fbi_wa_population' AND period = ?)")
    a_person = f"({total} / (SELECT value FROM people WHERE id = 'wa' AND period = ?) / (SELECT value FROM prices WHERE period = ?))"
    real = LOCAL + f"SELECT 100 * ({a_person} / {a_person} - 1)"
    typical = PAIRS + "SELECT -AVG(crime) FROM placed WHERE half = ? AND place IN ((many + 1) / 2, (many + 2) / 2)"
    part = "(SELECT SUM(value) FROM types WHERE type = ? AND period = ?)"
    part_grew, part_rose = LOCAL + f"SELECT {part} - {part}", LOCAL + f"SELECT 100 * ({part} / {part} - 1)"
    # Only governments that reported both salaries and officers in both years, so the two halves of the rate match.
    both = f""", staffed AS (
        SELECT t.id, t.period, t.value AS salaries, f.value AS officers FROM types t JOIN figures f ON f.government_id = t.id AND f.period = t.period
        WHERE t.type = 'Salaries' AND f.measure_id = 'police_officers' AND f.value > 0 AND t.period IN ('{FIRST}', '{LAST}')
    ), matched AS (SELECT * FROM staffed WHERE id IN (SELECT id FROM staffed GROUP BY id HAVING COUNT(*) = 2))
    """
    a_officer = "(SELECT SUM(salaries) / SUM(officers) FROM matched WHERE period = ? AND id <> ?)"
    per_officer = LOCAL + both + f"SELECT 100 * ({a_officer} / {a_officer} - 1)"
    own_growth = people.replace("'wa'", "'city:seattle'")
    middle_of = CITIES + "SELECT AVG(rate) FROM (SELECT rate, ROW_NUMBER() OVER (ORDER BY rate) AS n, COUNT(*) OVER () AS many FROM rates " \
                f"WHERE (payroll < {BUYS}) = ?) WHERE n IN ((many + 1) / 2, (many + 2) / 2)"
    pay = f"SELECT 100 * (b.value / a.value - 1) FROM figures a JOIN figures b USING (government_id, measure_id, category) " \
          f"WHERE government_id = 'wa' AND measure_id = ? AND category = '' AND a.period = '{FIRST}' AND b.period = '{LAST}'"
    span = f"{FIRST} to {LAST}"

    figures = {}
    for key, unit, period, source, (sql, *params) in [
        ("total", "usd", LAST, "sao_filings", (LOCAL + "SELECT " + total, POLICE, LAST)),
        ("each", "usd_per_person", LAST, "sao_filings", (LOCAL + f"SELECT {total} / (SELECT value FROM people WHERE id = 'wa' AND period = ?)", POLICE, LAST, LAST)),
        ("rose", "percent", span, "sao_filings", (grew, POLICE, LAST, POLICE, FIRST)),
        ("needed", "percent", span, "prices_and_incomes", (LOCAL + f"SELECT 100 * ({price} * {people} - 1)",)),
        ("over", "usd", LAST, "sao_filings", (LOCAL + f"SELECT {total} - {total} * {price} * {people}", POLICE, LAST, POLICE, FIRST)),
        ("missing", "count", LAST, "sao_filings",
         ("SELECT COUNT(*) FROM governments g WHERE kind IN ('city', 'county') AND NOT EXISTS (SELECT 1 FROM figures f WHERE f.government_id = g.id "
          "AND f.measure_id = 'sao_spending' AND f.period = ?)", LAST)),
        ("more", "usd", span, "sao_filings", (LOCAL + f"SELECT {total} - {total}", POLICE, LAST, POLICE, FIRST)),
        *((key, "usd", span, "local_account_detail", (part_grew, kind, LAST, kind, FIRST))
          for key, kind in (("pay_part", "Salaries"), ("services_part", "Services"), ("benefits_part", "Benefits"))),
        ("pay_rose", "percent", span, "local_account_detail", (part_rose, "Salaries", LAST, "Salaries", FIRST)),
        ("services_rose", "percent", span, "local_account_detail", (part_rose, "Services", LAST, "Services", FIRST)),
        ("pay_officer", "percent", span, "local_account_detail", (per_officer, LAST, "", FIRST, "")),
        ("pay_officer_rest", "percent", span, "local_account_detail",
         (per_officer, LAST, "city:seattle", FIRST, "city:seattle")),
        ("seattle_2018", "usd", "2017 to 2018", "sao_filings", (LOCAL + f"SELECT {seattle} - {seattle}", POLICE, "2018", POLICE, "2017")),
        ("seattle_pay", "usd", "2023 to 2024", "local_account_detail",
         (LOCAL + "SELECT b.value - a.value FROM types a JOIN types b USING (id, type) WHERE id = 'city:seattle' AND type = 'Salaries' AND a.period = '2023' AND b.period = ?", LAST)),
        ("over_seattle_own", "percent", LAST, "sao_filings",
         (LOCAL + f"SELECT 100 * ({seattle} - {seattle} * {price} * {own_growth}) / ({total} - {total} * {price} * {people})",
          POLICE, LAST, POLICE, FIRST, POLICE, LAST, POLICE, FIRST)),
        ("over_seattle", "percent", LAST, "sao_filings",
         (LOCAL + f"SELECT 100 * ({seattle} - {seattle} * {price} * {people}) / ({total} - {total} * {price} * {people})",
          POLICE, LAST, POLICE, FIRST, POLICE, LAST, POLICE, FIRST)),
        ("share", "percent", LAST, "sao_filings", (CITY_BUDGETS + "SELECT 100 * SUM(value * (category = ?)) / SUM(value) FROM budgets WHERE period = ?", POLICE, LAST)),
        ("share_then", "percent", FIRST, "sao_filings", (CITY_BUDGETS + "SELECT 100 * SUM(value * (category = ?)) / SUM(value) FROM budgets WHERE period = ?", POLICE, FIRST)),
        ("officers", "count", LAST, "crime", (LOCAL + "SELECT " + officer, LAST)),
        ("officers_rose", "percent", span, "crime", (LOCAL + f"SELECT 100 * ({officer} / {officer} - 1)", LAST, FIRST)),
        ("people_rose", "percent", span, "ofm_population", (LOCAL + f"SELECT 100 * ({people} - 1)",)),
        ("middle_wage", "percent", span, "average_pay", (pay, "median_hourly_wage")),
        ("average_pay", "percent", span, "average_pay", (pay, "average_annual_pay")),
        ("steady", "count", span, "sao_filings", (STEADY + "SELECT COUNT(DISTINCT id) FROM steady", OF_NOTE)),
        ("smallest", "count", LAST, "ofm_population", ("SELECT ?", SMALLEST)),
        ("size", "count", LAST, "ofm_population", ("SELECT ?", OF_NOTE)),
        ("fewer_2021", "count", "2019 to 2021", "sao_filings", (fewer, OF_NOTE, "2021")),
        ("fewer_2024", "count", "2019 to 2024", "sao_filings", (fewer, OF_NOTE, LAST)),
        ("middle_2019", "usd_per_person", "2019", "sao_filings", (middle, OF_NOTE, "2019")),
        ("middle_2022", "usd_per_person", "2022", "sao_filings", (middle, OF_NOTE, "2022")),
        ("middle_2024", "usd_per_person", LAST, "sao_filings", (middle, OF_NOTE, LAST)),
        ("fire", "usd", LAST, "sao_filings", (LOCAL + "SELECT " + total, FIRE, LAST)),
        ("fire_rose", "percent", span, "sao_filings", (grew, FIRE, LAST, FIRE, FIRST)),
        ("courts", "usd", LAST, "sao_filings", (LOCAL + "SELECT " + total, COURTS, LAST)),
        ("courts_rose", "percent", span, "sao_filings", (grew, COURTS, LAST, COURTS, FIRST)),
        ("courts_county", "percent", LAST, "sao_filings", (LOCAL + "SELECT 100 * SUM(value * (kind = 'county')) / SUM(value) FROM spent WHERE category = ? AND period = ?", COURTS, LAST)),
        *((key + suffix, "percent", f"{start} to {LAST}", source, query) for suffix, start in (("", "2019"), ("_long", FIRST)) for key, source, query in (
            ("real", "sao_filings", (real, POLICE, LAST, LAST, LAST, POLICE, start, start, start)),
            ("violent", "fbi_crime", (crime, 1, "fbi_wa_violent_crime", LAST, "fbi_wa_violent_crime", start)),
            ("property", "fbi_crime", (crime, -1, "fbi_wa_property_crime", LAST, "fbi_wa_property_crime", start)))),
        ("pairs", "count", "2019 to 2024", "crime", (PAIRS + "SELECT COUNT(*) FROM pairs",)),
        ("raised_most", "percent", "2019 to 2024", "crime", (typical, 1)),
        ("raised_least", "percent", "2019 to 2024", "crime", (typical, 2)),
        ("typical", "usd_per_person", LAST, "sao_filings", (CITIES + "SELECT AVG(rate) FROM ranked WHERE place IN ((many + 1) / 2, (many + 2) / 2)", SMALLEST)),
        ("listed", "count", LAST, "sao_filings", (CITIES + "SELECT COUNT(*) FROM rates", SMALLEST)),
        ("buyers", "count", LAST, "local_account_detail", (CITIES + f"SELECT COUNT(*) FROM rates WHERE payroll < {BUYS}", SMALLEST)),
        ("buyers_middle", "usd_per_person", LAST, "sao_filings", (middle_of, SMALLEST, 1)),
        ("own_middle", "usd_per_person", LAST, "sao_filings", (middle_of, SMALLEST, 0)),
        ("seatac", "usd_per_person", LAST, "sao_filings", (CITIES + "SELECT rate FROM rates WHERE id = 'city:seatac'", SMALLEST)),
        ("tukwila", "usd_per_person", LAST, "sao_filings", (CITIES + "SELECT rate FROM rates WHERE id = 'city:tukwila'", SMALLEST)),
        ("compared", "count", LAST, "sao_filings", (CITIES + "SELECT COUNT(*) FROM rates", 10_000)),
        ("big", "count", LAST, "ofm_population", ("SELECT ?", 10_000)),
    ]:
        figures[key] = db.figure(sql, *params, unit=unit, period=period, source_id=source)

    everyone = db.series("Population", "SELECT period, value FROM figures WHERE government_id = 'wa' AND measure_id = 'population' AND category = '' ORDER BY period")
    by_year = lambda name, category: db.series(name, LOCAL + "SELECT period, SUM(value) FROM spent WHERE category = ? AND period <= ? GROUP BY period ORDER BY period", category, LAST)
    services = ["Police and sheriff", "General government", FIRE, "Streets and roads", "Planning and economic development", "Parks", COURTS]
    named = ", ".join("?" * len(services))
    then, now = (db.series(year, LOCAL + f"SELECT category, SUM(value) FROM spent WHERE period = ? AND category IN ({FIRE!r}, {POLICE!r}, {COURTS!r}, 'Streets and roads', 'Parks') "
                           "GROUP BY category ORDER BY category", year) for year in (FIRST, LAST))
    per_person = db.series("Police spending per resident, after inflation", LOCAL + "SELECT s.period, SUM(s.value) / n.value / p.value FROM spent s JOIN people n ON n.id = 'wa' AND n.period = s.period "
                     "JOIN prices p ON p.period = s.period WHERE s.category = ? AND s.period <= ? GROUP BY s.period ORDER BY s.period", POLICE, LAST)
    crimes = [db.series(name, "SELECT period, o.value / n.value FROM figures o JOIN figures n USING (government_id, period) WHERE o.measure_id = ? "
                        "AND n.measure_id = 'fbi_wa_population' AND period BETWEEN ? AND ? ORDER BY period", measure, FIRST, LAST)
              for name, measure in (("Violent crime per resident", "fbi_wa_violent_crime"), ("Property crime per resident", "fbi_wa_property_crime"))]

    def from_2019(s):
        base = next(p.value for p in s.points if p.label == "2019")
        return Series(s.name, [Point(p.label, 100 * (p.value / base - 1)) for p in s.points])

    # The words below rest on these.
    assert [x["id"] for x in db.rows(STEADY + "SELECT a.id FROM steady a JOIN steady b USING (id) WHERE a.period = '2019' AND b.period = ? AND b.value < a.value", OF_NOTE, LAST)] == ["city:sultan"]
    both = db.rows(CITY_BUDGETS + "SELECT period, 100 * SUM(value * (category = ?)) / SUM(value) AS share FROM budgets WHERE period IN (?, ?) AND id IN (SELECT id FROM budgets "
                   "WHERE period = ? INTERSECT SELECT id FROM budgets WHERE period = ?) GROUP BY period", POLICE, FIRST, LAST, FIRST, LAST)
    assert len({round(x["share"]) for x in both}) == 1
    grown = db.rows(LOCAL + "SELECT b.type, SUM(b.value) - (SELECT SUM(value) FROM types a WHERE a.type = b.type AND a.period = ?) AS more FROM types b WHERE b.period = ? "
                    "GROUP BY b.type ORDER BY more DESC", FIRST, LAST)
    ends = [db.value(LOCAL + "SELECT " + total, POLICE, year) for year in (FIRST, LAST)]
    assert abs(ends[0] + sum(x["more"] for x in grown) - ends[1]) < 100

    top = db.rows(CITIES + "SELECT * FROM rates ORDER BY rate DESC LIMIT 8", 10_000)
    pairs = db.rows(PAIRS + "SELECT * FROM pairs ORDER BY name")
    filings = ["sao_filings"]

    charts = {
        "over_time": Chart("pace", "City and county spending on police and sheriffs", "usd", [by_year("Police spending", POLICE)],
                           ["sao_filings", "prices_and_incomes", "ofm_population"], prices=db.prices("calendar_year"), people=everyone),
        "city_money": Chart("bars", "Where city money went in 2024, outside Seattle", "usd",
                            [Series("Spending", [Point(r["category"], r["value"], highlight=r["category"] == POLICE) for r in db.rows(
                                CITY_BUDGETS + f"SELECT category, SUM(value) AS value FROM budgets WHERE period = ? AND category IN ({named}) GROUP BY category ORDER BY 2 DESC", LAST, *services)])],
                            filings, note="The largest services. General government is city hall: the council, finance, legal and other offices. Utilities such as water and power are left out."),
        "types": Chart("steps", "What the growth in police spending went to, 2015 to 2024", "usd",
                       [Series("Police spending", [Point(FIRST, ends[0]), *(Point(x["type"], x["more"], highlight=x["type"] == "Salaries") for x in grown), Point(LAST, ends[1])])],
                       ["local_account_detail"], note="Services are bought from someone else: the sheriff, another city, a private company or another city department."),
        "officers": Chart("lines", "City and county officers for every 10,000 residents", "count",
                          [db.series("Officers", LOCAL + "SELECT o.period, o.value * 10000 / n.value FROM officers o JOIN figures n ON n.government_id = 'wa' AND n.measure_id = 'population_april' "
                                     "AND n.period = 'FY' || o.period ORDER BY o.period")], ["crime", "prices_and_incomes"], noun="Year",
                          note="Full-time commissioned officers in city police and sheriff's departments. State, tribal and campus officers are not counted."),
        "typical": Chart("columns", "Police spending per resident in the middle city, in 2024 dollars", "usd_per_person",
                         [db.series("Middle city", STEADY + "SELECT period, rate FROM middle ORDER BY period", OF_NOTE)],
                         ["sao_filings", "ofm_population", "prices_and_incomes"], noun="Year",
                         note="Half of the {steady} cities spent more than this and half spent less."),
        "services": Chart("grew", "Growth in local spending from 2015 to 2024", "usd", [then, now], [*filings, "prices_and_incomes"],
                          ref={"value": db.value(LOCAL + f"SELECT 100 * ({price} - 1)"), "label": "Inflation"},
                          note="Cities and counties, plus everything fire districts spent on operations."),
        "with_crime": Chart("multiples", "Compared with 2019", "percent", [from_2019(s) for s in (per_person, *crimes)], [*filings, "fbi_crime", "prices_and_incomes", "ofm_population"],
                            plus=True, noun="Year"),
        "pairs": Chart("scatter", "Police spending and property crime in {pairs} cities, 2019 to 2024", "percent",
                       [Series("Change in property crime per resident", [Point(r["name"], r["crime"], x=r["spending"], link="/places/" + r["id"].split(":")[1],
                                                                              named=r["name"] in ("Seattle", "Spokane", "Tacoma", "Vancouver", "Bellevue")) for r in pairs])],
                       ["crime", *filings, "prices_and_incomes", "ofm_population"], x={"label": "Change in police spending per resident, after inflation", "unit": "percent"}, plus=True, noun="City"),
        "highest": Chart("bars", "Highest police spending per resident in 2024", "usd_per_person",
                         [Series(POLICE, [Point(r["name"], r["rate"], link="/places/" + r["id"].split(":")[1], highlight=r["id"] == "city:tukwila") for r in top])],
                         ["sao_filings", "ofm_population"], note="Cities with at least {big} residents."),
    }

    return PageData(
        topic="places",
        figures=figures,
        charts=charts,
        places={"police-near-me": places(db)},
    )


SPECIAL = {
    "city:tukwila": "Its police also serve shoppers and workers at the Southcenter mall.",
    "city:snoqualmie": "Its police also covered North Bend that year.",
    "city:seattle": "The 2024 figure may include a one-time payment for past raises.",
}


def places(db: Database) -> Places:
    sql = CITIES + "SELECT * FROM ranked ORDER BY name"
    figure = lambda value, unit: Figure(value, unit, LAST, "sao_filings", " ".join(sql.split()), (SMALLEST,))
    words = lambda county: f"{county.replace(', ', ' and ')} counties" if ", " in county else f"{county} County"
    rows = []
    for r in db.rows(sql, SMALLEST):
        own = {"rate": figure(r["rate"], "usd_per_person"), "below": figure(r["below"], "count"), "many": figure(r["many"], "count"),
               "share": figure(r["share"], "percent")}
        say = "**{rate}** for each resident in 2024. That is more than {below} of the {many} cities and towns we compared, and {share} of what it spent apart from utilities."
        # City pages on the site show whatever follows the "After inflation" sentence as a caution, so this goes first.
        if r["payroll"] < BUYS:
            say += " Almost all of it paid for services, not for its own police payroll."
        if r["moved"] is not None and abs(r["moved"]) >= 1:
            own["moved"] = figure(abs(r["moved"]), "percent")
            say += f" After inflation, police spending per resident is {'up' if r['moved'] > 0 else 'down'} {{moved}} since 2015."
        elif r["moved"] is not None:
            say += " After inflation, police spending per resident is about the same as in 2015."
        if r["id"] in SPECIAL:
            say += " " + SPECIAL[r["id"]]
        slug = r["id"].split(":")[1]
        rows.append(PlaceRow(id=slug, kind="city", name=r["name"], sub=words(r["county"]), county=r["county"].split(", ")[0].lower().replace(" ", "-") + "-county",
                             figures=own, link=f"/places/{slug}", value=round(r["rate"], 2), size=r["residents"], say=say))
    middle = db.value(CITIES + "SELECT AVG(rate) FROM ranked WHERE place IN ((many + 1) / 2, (many + 2) / 2)", SMALLEST)
    return Places(
        question="What does {place} spend on police?", sentence="", start="spokane",
        chart={
            "kind": "dots", "zero": True, "unit": "usd_per_person", "noun": "City or town", "measure": "Police spending per resident, 2024",
            "series_name": "Police spending per resident", "named": ["seattle", "tacoma", "tukwila"], "title": "Police spending per resident in 2024",
            "source_ids": ["sao_filings", "ofm_population"], "ref": {"value": middle, "label": f"The middle city spends ${middle:,.0f}"},
            "note": f"Each circle is a city or town with at least {SMALLEST:,} people. Bigger circles have more residents.",
        },
        rows=rows,
    )
