"""What cities and counties spend on police and sheriffs, why it rose, and what the money went to.

The page compares 2015 with 2024 throughout. Only the question about cuts after 2020 starts in 2019. A city that hires
the sheriff reports the cost, and so does the county. Seattle paid several years of raises at once in 2018 and in 2024,
so the page shows the state with and without it. Officer pay comes from a Census survey taken in March 2015 and March
2024, before Seattle's 2024 raise.
"""

from engine.answers import PageData, AnswerError, Chart, Database, Figure, PlaceRow, Places, Point, Series


POLICE = "Police and sheriff"
UTILITIES = ("Water", "Sewer and reclaimed water", "Garbage and recycling", "Storm drainage", "Electric or gas utility",
             "Combined utilities", "Irrigation and reclamation", "Cable and internet")
OF_NOTE, SMALLEST = 5_000, 2_500
BUYS = 10  # Below this percent for salaries and benefits, a city is buying its policing from someone else.
FIRST, LAST = "2015", "2024"
SEATTLE = "wa/seattle"
# The one-time payment for 2021 to 2023 raises, from the city's memo on the 2024 contract.
LATE_RAISES = 57_106_000

# Yearly spending by service in cities and counties.
LOCAL = f"""
    WITH spent AS (
        SELECT f.government_id AS id, g.kind, REPLACE(f.period, 'FY', '') AS period, f.value, f.category
        FROM figures f JOIN governments g ON g.id = f.government_id
        WHERE f.measure_id = 'wa/spending-cities-and-counties/sao_spending' AND g.kind IN ('city', 'county') AND f.category <> ''
    ), prices AS (
        SELECT period, value FROM figures WHERE government_id = 'wa' AND measure_id = 'wa/about-income-and-inflation/cpi_us' AND period_type = 'calendar_year'
    ), people AS (
        SELECT government_id AS id, period, value FROM figures WHERE measure_id = 'wa/about-population/population' AND category = ''
    ), officers AS (
        SELECT f.government_id AS id, f.period, f.value FROM figures f JOIN governments g ON g.id = f.government_id
        WHERE f.measure_id = 'wa/results-crime/police_officers' AND g.kind IN ('city', 'county')
    ), types AS (
        SELECT government_id AS id, period, category AS type, value FROM figures WHERE measure_id = 'wa/spending-local-accounts/local_police_spending' AND category <> ''
    ), untold AS (  /* Places whose parts are not all shown, because one of them would be the pay of one person. */
        SELECT t.id FROM types t JOIN figures w ON w.government_id = t.id AND w.period = t.period AND w.measure_id = 'wa/spending-local-accounts/local_police_spending' AND w.category = ''
        WHERE t.period IN ('{FIRST}', '{LAST}') GROUP BY t.id, t.period HAVING ABS(SUM(t.value) - MAX(w.value)) > 1
    ), activity AS (
        SELECT government_id AS id, period, category AS type, value FROM figures WHERE measure_id = 'wa/spending-police/local_police_activity' AND government_id <> '{SEATTLE}'
    ), police AS (
        SELECT s.period, SUM(s.value) AS everywhere, SUM(s.value * (s.id = '{SEATTLE}')) AS seattle, SUM(s.value * (s.id <> '{SEATTLE}')) AS rest
        FROM spent s WHERE s.category = '{POLICE}' AND s.period BETWEEN '{FIRST}' AND '{LAST}' GROUP BY s.period
    ), residents AS (
        SELECT period, SUM(value * (id = 'wa')) AS everywhere, SUM(value * (id = '{SEATTLE}')) AS seattle,
               SUM(value * (id = 'wa')) - SUM(value * (id = '{SEATTLE}')) AS rest
        FROM people WHERE id IN ('wa', '{SEATTLE}') GROUP BY period
    )
"""
# Cities outside Seattle, everything but utilities.
CITY_BUDGETS = LOCAL + f""", budgets AS (
        SELECT * FROM spent WHERE kind = 'city' AND id <> '{SEATTLE}' AND category NOT IN {UTILITIES}
    )
"""
# Cities that reported police spending every year, in 2024 dollars for each resident.
STEADY = LOCAL + f""", steady AS (
        SELECT s.id, s.period, s.value, s.value / n.value * (SELECT value FROM prices WHERE period = '{LAST}') / p.value AS rate
        FROM spent s JOIN people n USING (id, period) JOIN prices p USING (period)
        WHERE s.kind = 'city' AND s.category = '{POLICE}' AND s.period BETWEEN '{FIRST}' AND '{LAST}'
          AND (SELECT value FROM people z WHERE z.id = s.id AND z.period = '{LAST}') >= {OF_NOTE}
          AND (SELECT COUNT(*) FROM spent z WHERE z.id = s.id AND z.category = '{POLICE}' AND z.period BETWEEN '{FIRST}' AND '{LAST}') = 10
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
                          AND x.measure_id IN ('wa/about-population/population', 'wa/spending-cities-and-counties/sao_spending') AND x.category IN ('', s.category))
    ), ranked AS (
        SELECT *, RANK() OVER (ORDER BY rate) - 1 AS below, COUNT(*) OVER () AS many, ROW_NUMBER() OVER (ORDER BY rate) AS place FROM rates
    )
"""
# One Census figure for a state or the country.
CENSUS = "(SELECT value FROM figures WHERE government_id = 'wa' AND measure_id = '{}' AND category = '{}' AND period = '{}')"


def monthly(who: str, place: str, year: str) -> str:
    pay, workers = {"officers": ("wa/spending-police-pay/local_officer_pay_march", "wa/spending-police-pay/local_officers_by_state"), "everyone": ("wa/spending-police-pay/local_worker_pay_march", "wa/spending-police-pay/local_workers")}[who]
    return f"({CENSUS.format(pay, place, year)} / {CENSUS.format(workers, place, year)})"


def build(db: Database) -> PageData:
    span = f"{FIRST} to {LAST}"
    price = f"((SELECT value FROM prices WHERE period = '{LAST}') / (SELECT value FROM prices WHERE period = '{FIRST}'))"
    at = lambda column, year, table="police": f"(SELECT {column} FROM {table} WHERE period = '{year}')"
    grew = lambda column, start=FIRST, end=LAST: f"SELECT 100 * ({at(column, end)} / {at(column, start)} - 1)"
    needed = lambda column: f"{price} * {at(column, LAST, 'residents')} / {at(column, FIRST, 'residents')}"
    extra = f"({at('everywhere', LAST)} - {at('everywhere', FIRST)})"
    rise = lambda source: f"((SELECT SUM(value) FROM {source} AND period = '{LAST}' AND id NOT IN (SELECT id FROM untold)) - (SELECT SUM(value) FROM {source} AND period = '{FIRST}' AND id NOT IN (SELECT id FROM untold)))"
    cents = lambda *kinds: LOCAL + f"SELECT 100 * {rise(f'types WHERE type IN {kinds + (str(),)}')} / {rise(f'spent WHERE category = {POLICE!r}')}"
    duty = lambda kind, year: f"(SELECT SUM(value) FROM activity WHERE type = '{kind}' AND period = '{year}')"
    # Vancouver and Kitsap County moved most of their police costs into administration in 2024.
    office = lambda year: ("SELECT 100 * SUM(a.value * (a.type = 'Administration')) / (SELECT SUM(value) FROM spent WHERE category = '" + POLICE + f"' AND period = '{year}' "
                           f"AND id NOT IN ('{SEATTLE}', 'wa/vancouver', 'wa/kitsap-county')) FROM activity a WHERE a.period = '{year}' AND a.id NOT IN ('wa/vancouver', 'wa/kitsap-county')")
    staff = lambda year, where="1 = 1": f"(SELECT SUM(value) FROM officers WHERE period = '{year}' AND {where})"
    in_seattle, elsewhere = f"id = '{SEATTLE}'", f"id <> '{SEATTLE}'"
    received = lambda year: f"(SELECT SUM(value) FROM figures WHERE measure_id = 'wa/spending-police/local_police_for_others' AND period = '{year}')"
    large = f"(SELECT SUM(value) FROM figures WHERE measure_id = 'wa/spending-police/local_police_large_purchases' AND period = '{LAST}')"
    rate = lambda place: f"SELECT 10000 * {CENSUS.format('wa/spending-police-pay/police_officers_by_state', place, LAST)} / {CENSUS.format('wa/spending-police-pay/census_population', place, LAST)}"
    hundreds = lambda sql: f"SELECT 100 * ROUND({sql} / 100)"
    per_resident = lambda year: f"({at('everywhere', year)} / {at('everywhere', year, 'residents')} / (SELECT value FROM prices WHERE period = '{year}'))"
    crime = "SELECT ? * 100 * ({0} / {0} - 1)".format(
        "(SELECT o.value / n.value FROM figures o JOIN figures n USING (government_id, period) WHERE o.measure_id = ? "
        "AND n.measure_id = 'wa/results-federal-crime-counts/fbi_wa_population' AND period = ?)")
    middle_of = CITIES + "SELECT AVG(rate) FROM (SELECT rate, ROW_NUMBER() OVER (ORDER BY rate) AS n, COUNT(*) OVER () AS many FROM rates " \
                f"WHERE (payroll < {BUYS}) = ?) WHERE n IN ((many + 1) / 2, (many + 2) / 2)"
    wage = f"SELECT 100 * (b.value / a.value - 1) FROM figures a JOIN figures b USING (government_id, measure_id, category) " \
           f"WHERE government_id = 'wa' AND measure_id = ? AND category = '' AND a.period = '{FIRST}' AND b.period = '{LAST}'"
    fell = STEADY + "SELECT COUNT(*) FROM steady a JOIN steady b USING (id) WHERE a.period = '2019' AND b.period = ? AND b.{0} < a.{0}"
    fell_by = f"SELECT 100 * (1 - (SELECT value FROM spent WHERE id = ? AND category = '{POLICE}' AND period = '2021') / (SELECT value FROM spent WHERE id = ? AND category = '{POLICE}' AND period = '2019'))"

    figures = {}
    for key, unit, period, source, (sql, *params) in [
        ("total", "usd", LAST, "wa/spending-cities-and-counties", (LOCAL + "SELECT " + at("everywhere", LAST),)),
        ("each", "usd_per_person", LAST, "wa/spending-cities-and-counties", (LOCAL + f"SELECT {at('everywhere', LAST)} / {at('everywhere', LAST, 'residents')}",)),
        ("rose", "percent", span, "wa/spending-cities-and-counties", (LOCAL + grew("everywhere"),)),
        ("needed", "percent", span, "wa/about-income-and-inflation", (LOCAL + f"SELECT 100 * ({needed('everywhere')} - 1)",)),
        ("over", "usd", LAST, "wa/spending-cities-and-counties", (LOCAL + f"SELECT {at('everywhere', LAST)} - {at('everywhere', FIRST)} * {needed('everywhere')}",)),
        ("missing", "count", LAST, "wa/spending-cities-and-counties",
         ("SELECT COUNT(*) FROM governments g WHERE kind IN ('city', 'county') AND NOT EXISTS (SELECT 1 FROM figures f WHERE f.government_id = g.id "
          "AND f.measure_id = 'wa/spending-cities-and-counties/sao_spending' AND f.period = ?)", LAST)),
        # Officers.
        ("officers", "count", LAST, "wa/results-crime", (LOCAL + "SELECT " + staff(LAST),)),
        ("officers_rose", "percent", span, "wa/results-crime", (LOCAL + f"SELECT 100 * ({staff(LAST)} / {staff(FIRST)} - 1)",)),
        ("people_rose", "percent", span, "wa/about-population", (LOCAL + f"SELECT 100 * ({at('everywhere', LAST, 'residents')} / {at('everywhere', FIRST, 'residents')} - 1)",)),
        ("seattle_lost", "count", "2019 to 2024", "wa/results-crime", (LOCAL + f"SELECT {staff('2019', in_seattle)} - {staff(LAST, in_seattle)}",)),
        ("rest_gained", "count", "2019 to 2024", "wa/results-crime", (LOCAL + f"SELECT {staff(LAST, elsewhere)} - {staff('2019', elsewhere)}",)),
        ("local_rate", "count", LAST, "wa/results-crime", (LOCAL + f"SELECT 10000 * {staff(LAST)} / {at('everywhere', LAST, 'residents')}",)),
        ("state_rate", "count", LAST, "wa/spending-police-pay", (rate("Washington"),)),
        ("us_rate", "count", LAST, "wa/spending-police-pay", (rate("United States"),)),
        # Where the money went. Cents of every extra dollar, because a percent here reads like the size of a raise.
        ("untold", "count", span, "wa/spending-local-accounts", (LOCAL + "SELECT COUNT(DISTINCT id) FROM untold",)),
        ("people_cents", "count", span, "wa/spending-local-accounts", (cents("Salaries", "Benefits"),)),
        ("pay_cents", "count", span, "wa/spending-local-accounts", (cents("Salaries"),)),
        ("benefit_cents", "count", span, "wa/spending-local-accounts", (cents("Benefits"),)),
        ("services_cents", "count", span, "wa/spending-local-accounts", (cents("Services"),)),
        ("supplies_cents", "count", span, "wa/spending-local-accounts", (cents("Supplies"),)),
        ("for_others", "usd", LAST, "wa/spending-police", ("SELECT " + received(LAST),)),
        ("since_2017", "percent", "2017 to 2024", "wa/spending-cities-and-counties", (LOCAL + grew("everywhere", "2017"),)),
        ("since_2017_once", "percent", "2017 to 2024", "wa/spending-police",
         (LOCAL + f"SELECT 100 * (({at('everywhere', LAST)} - {received(LAST)}) / ({at('everywhere', '2017')} - {received('2017')}) - 1)",)),
        ("large", "usd", LAST, "wa/spending-police", ("SELECT " + large,)),
        # Pay.
        ("officer_pay_rose", "percent", "March 2015 to March 2024", "wa/spending-police-pay", (f"SELECT 100 * ({monthly('officers', 'Washington', LAST)} / {monthly('officers', 'Washington', FIRST)} - 1)",)),
        ("officer_pay_now", "usd", "March 2024", "wa/spending-police-pay", (hundreds(monthly("officers", "Washington", LAST)),)),
        ("officer_pay_then", "usd", "March 2015", "wa/spending-police-pay", (hundreds(monthly("officers", "Washington", FIRST)),)),
        ("officer_premium", "percent", "March 2024", "wa/spending-police-pay", (f"SELECT 100 * ({monthly('officers', 'Washington', LAST)} / {monthly('officers', 'United States', LAST)} - 1)",)),
        ("worker_premium", "percent", "March 2024", "wa/spending-police-pay", (f"SELECT 100 * ({monthly('everyone', 'Washington', LAST)} / {monthly('everyone', 'United States', LAST)} - 1)",)),
        ("inflation", "percent", span, "wa/about-income-and-inflation", (LOCAL + f"SELECT 100 * ({price} - 1)",)),
        ("typical_wage", "percent", span, "wa/about-pay", (wage, "wa/about-pay/median_hourly_wage")),
        # Seattle.
        ("seattle_rose", "percent", span, "wa/spending-cities-and-counties", (LOCAL + grew("seattle"),)),
        ("seattle_people", "percent", LAST, "wa/about-population", (LOCAL + f"SELECT 100 * {at('seattle', LAST, 'residents')} / {at('everywhere', LAST, 'residents')}",)),
        ("seattle_part", "percent", span, "wa/spending-cities-and-counties", (LOCAL + f"SELECT 100 * ({at('seattle', LAST)} - {at('seattle', FIRST)}) / {extra}",)),
        ("seattle_services", "usd", span, "wa/spending-local-accounts", (LOCAL + f"SELECT (SELECT value FROM types WHERE {in_seattle} AND type = 'Services' AND period = '{LAST}') "
                                                                   f"- (SELECT value FROM types WHERE {in_seattle} AND type = 'Services' AND period = '{FIRST}')",)),
        ("rest_rose", "percent", span, "wa/spending-cities-and-counties", (LOCAL + grew("rest"),)),
        ("rest_needed", "percent", span, "wa/about-income-and-inflation", (LOCAL + f"SELECT 100 * ({needed('rest')} - 1)",)),
        ("seattle_then", "count", FIRST, "wa/results-crime", (LOCAL + "SELECT " + staff(FIRST, in_seattle),)),
        ("seattle_now", "count", LAST, "wa/results-crime", (LOCAL + "SELECT " + staff(LAST, in_seattle),)),
        ("rose_without_late", "percent", span, "wa/spending-cities-and-counties", (LOCAL + f"SELECT 100 * (({at('everywhere', LAST)} - {LATE_RAISES}) / {at('everywhere', FIRST)} - 1)",)),
        # Administration, outside Seattle.
        ("admin_now", "percent", LAST, "wa/spending-police", (LOCAL + office(LAST),)),
        ("admin_all", "percent", LAST, "wa/spending-police", (LOCAL + f"SELECT 100 * {duty('Administration', LAST)} / {at('rest', LAST)}",)),
        # Cuts after 2020.
        ("steady", "count", span, "wa/spending-cities-and-counties", (STEADY + "SELECT COUNT(DISTINCT id) FROM steady",)),
        ("size", "count", LAST, "wa/about-population", ("SELECT ?", OF_NOTE)),
        ("fewer_2021", "count", "2019 to 2021", "wa/spending-cities-and-counties", (fell.format("value"), "2021")),
        ("behind_2024", "count", "2019 to 2024", "wa/spending-cities-and-counties", (fell.format("rate"), LAST)),
        ("tacoma_fell", "percent", "2019 to 2021", "wa/spending-cities-and-counties", (LOCAL + fell_by, "wa/tacoma", "wa/tacoma")),
        ("lynnwood_fell", "percent", "2019 to 2021", "wa/spending-cities-and-counties", (LOCAL + fell_by, "wa/lynnwood", "wa/lynnwood")),
        # Is it too much?
        ("share", "percent", LAST, "wa/spending-cities-and-counties", (CITY_BUDGETS + "SELECT 100 * SUM(value * (category = ?)) / SUM(value) FROM budgets WHERE period = ?", POLICE, LAST)),
        ("real", "percent", span, "wa/spending-cities-and-counties", (LOCAL + f"SELECT 100 * ({per_resident(LAST)} / {per_resident(FIRST)} - 1)",)),
        ("real_then", "usd_per_person", FIRST, "wa/spending-cities-and-counties", (LOCAL + f"SELECT {per_resident(FIRST)} * (SELECT value FROM prices WHERE period = '{LAST}')",)),
        ("violent", "percent", span, "wa/results-federal-crime-counts", (crime, 1, "wa/results-federal-crime-counts/fbi_wa_violent_crime", LAST, "wa/results-federal-crime-counts/fbi_wa_violent_crime", FIRST)),
        ("property", "percent", span, "wa/results-federal-crime-counts", (crime, -1, "wa/results-federal-crime-counts/fbi_wa_property_crime", LAST, "wa/results-federal-crime-counts/fbi_wa_property_crime", FIRST)),
        # My city.
        ("smallest", "count", LAST, "wa/about-population", ("SELECT ?", SMALLEST)),
        ("typical", "usd_per_person", LAST, "wa/spending-cities-and-counties", (CITIES + "SELECT AVG(rate) FROM ranked WHERE place IN ((many + 1) / 2, (many + 2) / 2)", SMALLEST)),
        ("listed", "count", LAST, "wa/spending-cities-and-counties", (CITIES + "SELECT COUNT(*) FROM rates", SMALLEST)),
        ("buyers", "count", LAST, "wa/spending-local-accounts", (CITIES + f"SELECT COUNT(*) FROM rates WHERE payroll < {BUYS}", SMALLEST)),
        ("buyers_middle", "usd_per_person", LAST, "wa/spending-cities-and-counties", (middle_of, SMALLEST, 1)),
        ("own_middle", "usd_per_person", LAST, "wa/spending-cities-and-counties", (middle_of, SMALLEST, 0)),
        ("tukwila", "usd_per_person", LAST, "wa/spending-cities-and-counties", (CITIES + "SELECT rate FROM rates WHERE id = 'wa/tukwila'", SMALLEST)),
    ]:
        figures[key] = db.figure(sql, *params, unit=unit, period=period, source_id=source)
    value = {key: figure.value for key, figure in figures.items()}

    def stop_unless(true, words):
        if not true:
            raise AnswerError(words)

    # The words below rest on these.
    explained = 100 * value["needed"] / value["rose"]
    stop_unless(70 < explained < 77, "inflation and population growth no longer explain about three-quarters of the rise")
    yearly = {r["period"]: r for r in db.rows(LOCAL + "SELECT * FROM police ORDER BY period")}
    down = lambda column: [y for y in list(yearly)[1:] if yearly[y][column] < yearly[str(int(y) - 1)][column]]
    stop_unless(down("everywhere") == ["2021"] and down("rest") == [], "2021 is no longer the only dip, or no longer Seattle's alone")
    stop_unless(yearly["2022"]["seattle"] > yearly["2019"]["seattle"], "Seattle did not pass its 2019 spending in 2022")
    rates = {r["period"]: r["rate"] for r in db.rows(LOCAL + "SELECT o.period, 10000 * SUM(o.value) / n.value AS rate FROM officers o JOIN figures n ON n.government_id = 'wa' "
                                                     "AND n.measure_id = 'wa/about-income-and-inflation/population_april' AND n.period = 'FY' || o.period WHERE o.period <= ? GROUP BY o.period ORDER BY o.period", LAST)}
    stop_unless(set(sorted(rates, key=rates.get)[:4]) == {"2021", "2022", "2023", "2024"} and min(rates) == "1980",
                "2021 to 2024 are no longer the lowest rates since 1980")
    states = lambda sql: [r["category"] for r in db.rows(sql)]
    for year in (FIRST, LAST):
        fewest = states("SELECT o.category FROM figures o JOIN figures n USING (government_id, category, period) WHERE o.measure_id = 'wa/spending-police-pay/police_officers_by_state' "
                        f"AND n.measure_id = 'wa/spending-police-pay/census_population' AND period = '{year}' ORDER BY o.value / n.value LIMIT 1")
        paid = states("SELECT p.category FROM figures p JOIN figures n USING (government_id, category, period) WHERE p.measure_id = 'wa/spending-police-pay/local_officer_pay_march' "
                      f"AND n.measure_id = 'wa/spending-police-pay/local_officers_by_state' AND period = '{year}' AND n.value > 0 ORDER BY p.value / n.value DESC LIMIT 3")
        stop_unless(fewest == ["Washington"] and paid[2] == "Washington", f"Washington's rank changed in {year}: {fewest}, {paid}")
    compare = {(who, m): db.value(f"SELECT o.value / n.value FROM figures o JOIN figures n USING (government_id, period) WHERE o.measure_id = 'wa/results-federal-crime-counts/fbi_{who}_{m}_crime' "
                                  f"AND n.measure_id = 'wa/results-federal-crime-counts/fbi_{who}_population' AND period = '{LAST}'") for who in ("wa", "us") for m in ("violent", "property")}
    stop_unless(compare["wa", "violent"] < compare["us", "violent"] and compare["wa", "property"] > compare["us", "property"], "Washington's crime rates changed places with the country's")
    stop_unless(5 < value["officer_pay_rose"] - value["inflation"] < 12 and value["officer_pay_rose"] < value["typical_wage"], "officer pay no longer sits between inflation and the typical wage")
    stop_unless(abs(value["admin_now"] - db.value(LOCAL + office(FIRST))) < 0.5, "administration no longer takes about the same share as in 2015")
    stop_unless(value["rest_rose"] > value["rest_needed"], "outside Seattle, spending no longer beat inflation and population growth")
    stop_unless(value["worker_premium"] > value["officer_premium"], "officers' pay is now further above the nation's than other local workers' pay")
    stop_unless(value["seattle_lost"] > 0 and value["rest_gained"] > 0, "Seattle no longer lost officers while the rest of the state gained")
    stop_unless(abs(value["since_2017"] - value["since_2017_once"]) < 1.5, "counting shared policing once now changes how fast spending grew")
    stop_unless([r["id"] for r in db.rows(STEADY + "SELECT a.id FROM steady a JOIN steady b USING (id) WHERE a.period = '2019' AND b.period = ? AND b.value < a.value", LAST)] == ["wa/sultan"],
                "Sultan is no longer the only city below 2019")
    then = db.value(CITY_BUDGETS + "SELECT 100 * SUM(value * (category = ?)) / SUM(value) FROM budgets WHERE period = ?", POLICE, FIRST)
    stop_unless(round(then) == round(value["share"]), "police now take a different share of city spending than in 2015")
    both = db.rows(CITY_BUDGETS + "SELECT period, 100 * SUM(value * (category = ?)) / SUM(value) AS share FROM budgets WHERE period IN (?, ?) AND id IN (SELECT id FROM budgets "
                   "WHERE period = ? INTERSECT SELECT id FROM budgets WHERE period = ?) GROUP BY period", POLICE, FIRST, LAST, FIRST, LAST)
    stop_unless(len({round(x["share"]) for x in both}) == 1, "the share changed among cities that reported in both years")
    top = db.rows(CITIES + "SELECT id FROM rates ORDER BY rate DESC LIMIT 1", 10_000)
    stop_unless(top[0]["id"] == "wa/tukwila", "Tukwila no longer spends the most for each resident")
    # Whole cents, so the chart matches the words beside it.
    whole = {k: round(value[k]) for k in ("pay_cents", "benefit_cents", "services_cents", "supplies_cents")}
    stop_unless(sum(whole.values()) == 100 and whole["pay_cents"] + whole["benefit_cents"] == round(value["people_cents"]), "the whole cents do not add up to a dollar")

    real = {y: db.value(LOCAL + f"SELECT {per_resident(y)} * (SELECT value FROM prices WHERE period = '{LAST}')") for y in yearly}
    stop_unless([y for y in ("2020", "2021", "2022", "2023", LAST) if real[y] < real["2019"]] == ["2021", "2022", "2023"], "2021 to 2023 are no longer the years below 2019 after inflation")
    stop_unless(real[LAST] - LATE_RAISES / db.value(LOCAL + "SELECT " + at("everywhere", LAST, "residents")) > real["2019"], "only Seattle's late raises lift 2024 above 2019")
    changes = lambda name, column: Series(name, [Point(y, 100 * (r[column] / yearly[FIRST][column] - 1)) for y, r in yearly.items()])
    keep_up = db.rows(LOCAL + f"SELECT p.period, {at('everywhere', FIRST)} * p.value / (SELECT value FROM prices WHERE period = '{FIRST}') * n.everywhere / {at('everywhere', FIRST, 'residents')} AS value "
                      f"FROM prices p JOIN residents n USING (period) WHERE p.period BETWEEN '{FIRST}' AND '{LAST}' ORDER BY p.period")
    services = [POLICE, "General government", "Fire and emergency medical services", "Streets and roads", "Planning and economic development", "Parks"]
    labels = {"Fire and emergency medical services": "Fire and ambulance", "General government": "City hall offices"}
    people = "Pay and benefits"

    charts = {
        "over_time": Chart("lines", "City and county spending on police and sheriffs", "usd",
                           [Series("What was spent", [Point(y, r["everywhere"]) for y, r in yearly.items()]),
                            Series("Inflation and population growth", [Point(r["period"], r["value"]) for r in keep_up])],
                           ["wa/spending-cities-and-counties", "wa/about-income-and-inflation", "wa/about-population"], lead="What was spent", noun="Year",
                           note="The second line is 2015 spending, raised by US inflation and the growth in Washington's population. In 2024 spending was {over} above it."),
        "officers": Chart("lines", "City and county officers for every 10,000 residents", "count", [Series("Officers", [Point(y, r) for y, r in rates.items()])],
                          ["wa/results-crime", "wa/about-income-and-inflation"], noun="Year",
                          note="Full-time officers in city police and sheriff's departments. State, tribal and campus officers are not counted."),
        "extra": Chart("bars", "Where each extra dollar of police spending went, 2015 to 2024", "count",
                       [Series("Cents", [Point("Salaries", whole["pay_cents"], highlight=True, part_of=people), Point("Benefits", whole["benefit_cents"], highlight=True, part_of=people),
                                         Point("Services", whole["services_cents"]), Point("Supplies", whole["supplies_cents"])])],
                       ["wa/spending-local-accounts"], suffix="\u00a2", note="Cities and counties, police and sheriff spending."),
        "pay": Chart("bars", "How much pay and inflation rose, 2015 to 2024", "percent",
                     [Series("Change", [Point("Typical worker's hourly pay, Washington", value["typical_wage"]), Point("Average pay, local police officers", value["officer_pay_rose"], highlight=True),
                                        Point("Inflation", value["inflation"])])], ["wa/spending-police-pay", "wa/about-pay", "wa/about-income-and-inflation"], plus=True,
                     note="Officers work full time for city and county departments. Their pay is from a survey taken each March. It includes overtime but not benefits. The typical worker is the one in the middle, among jobs of at least 30 hours a week."),
        "seattle": Chart("lines", "Change in police spending since 2015", "percent",
                         [changes("Seattle", "seattle"), changes("Everywhere else", "rest")], ["wa/spending-cities-and-counties"], lead="Seattle", plus=True, noun="Year",
                         note="As spent, not adjusted for inflation."),
        "per_resident": Chart("columns", "Police spending for each resident of Washington, after inflation", "usd_per_person",
                              [Series("Police spending", [Point(y, v, highlight=y == LAST) for y, v in real.items()])],
                              ["wa/spending-cities-and-counties", "wa/about-population", "wa/about-income-and-inflation"], noun="Year", note="City police and county sheriffs. Every year is in 2024 dollars, to take out inflation."),
        "city_money": Chart("bars", "Where city money went in 2024, outside Seattle", "usd",
                            [Series("Spending", [Point(labels.get(r["category"], r["category"]), r["value"], highlight=r["category"] == POLICE) for r in db.rows(
                                CITY_BUDGETS + f"SELECT category, SUM(value) AS value FROM budgets WHERE period = ? AND category IN ({', '.join('?' * len(services))}) GROUP BY category ORDER BY 2 DESC", LAST, *services)])],
                            ["wa/spending-cities-and-counties"], note="Cities only, so police cost less here than in the statewide total. The chart leaves out utilities such as water and power. City hall offices include the council, finance and legal staff."),
    }

    return PageData(topic="places", figures=figures, charts=charts, places={"police-near-me": places(db)})


SPECIAL = {
    "wa/tukwila": "Its police also serve shoppers and workers at the Southcenter mall.",
    "wa/snoqualmie": "Its police also covered North Bend that year.",
    "wa/seattle": "The 2024 figure includes a one-time payment for raises owed since 2021.",
}


def places(db: Database) -> Places:
    sql = CITIES + "SELECT * FROM ranked ORDER BY name"
    figure = lambda value, unit: Figure(value, unit, LAST, "wa/spending-cities-and-counties", " ".join(sql.split()), (SMALLEST,))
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
        slug = r["id"].rsplit("/", 1)[-1]
        rows.append(PlaceRow(id=slug, kind="city", name=r["name"], sub=words(r["county"]), county=r["county"].split(", ")[0].lower().replace(" ", "-") + "-county",
                             figures=own, link=f"/wa/{slug}", value=round(r["rate"], 2), size=r["residents"], say=say))
    middle = db.value(CITIES + "SELECT AVG(rate) FROM ranked WHERE place IN ((many + 1) / 2, (many + 2) / 2)", SMALLEST)
    return Places(
        question="What does {place} spend on police?", sentence="", start="spokane",
        chart={
            "kind": "dots", "zero": True, "unit": "usd_per_person", "noun": "City or town", "measure": "Police spending per resident, 2024",
            "series_name": "Police spending per resident", "named": ["seattle", "tacoma", "tukwila"], "title": "Police spending per resident in 2024",
            "source_ids": ["wa/spending-cities-and-counties", "wa/about-population"], "ref": {"value": middle, "label": f"The middle city spends ${middle:,.0f}"},
            "note": f"Each circle is a city or town with at least {SMALLEST:,} people. Bigger circles have more residents.",
        },
        rows=rows,
    )
