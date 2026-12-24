"""Reported crime since 1979, from the FBI's estimates, and by place since 2019 from police reports.

Drug crimes, vandalism, fraud, arson and simple assault are not in the FBI's estimates. They come from crime_other and
crime_nibrs, and use the same steady agencies as the statewide line in the city block.

The page has two spans. The property and car theft charts go back to 1979, to show whether today is high or low.
Everything else runs from 2019, the last year before the jump, to 2025.

Two police counts appear on this page and never share a line: fbi_crime for the state, and crime_nibrs for cities
and counties. Violent crime before 2013 used a narrower definition of rape, so the words compare it only with a peak.
Death certificates and the national victim survey check the police counts.

"""

from engine.answers import AnswerError, PageData, Chart, Database, Figure, PlaceRow, Places, Point, Series


THOUSAND, HUNDRED_THOUSAND, MILLION = 1_000, 100_000, 1_000_000
FIRST, BEFORE, LAST = "1979", "2019", "2025"  # BEFORE: the last year before the jump
RATE = """(SELECT o.value * ? / n.value FROM figures o JOIN figures n ON n.government_id = o.government_id
    AND n.period = o.period AND n.measure_id = ? WHERE o.government_id = 'wa' AND o.measure_id = ? AND o.period = ?)"""

# Every police agency whose return covers 12 months, with the residents it serves.
RETURNS = """
    WITH returns AS (
        SELECT p.government_id AS id, g.name, g.kind, g.county, CAST(p.period AS INTEGER) AS year,
               p.value AS property, v.value AS violent, COALESCE(n.value, 0) AS residents
        FROM figures p JOIN governments g ON g.id = p.government_id
        JOIN figures v ON v.government_id = p.government_id AND v.period = p.period
             AND v.measure_id = p.measure_id AND v.category = 'Violent crime' AND v.status = 'final'
        LEFT JOIN figures n ON n.government_id = p.government_id AND n.period = p.period
             AND n.measure_id = 'wa/results-crime/crime_nibrs_population' AND n.status = 'final'
        WHERE p.measure_id = 'wa/results-crime/crime_nibrs' AND p.category = 'Property crime' AND p.status = 'final'
          AND p.period BETWEEN '2019' AND '2025' AND g.kind IN ('city', 'special')
        UNION ALL
        SELECT p.government_id, g.name, 'sheriff', REPLACE(g.name, ' County', ''), CAST(p.period AS INTEGER),
               p.value, v.value, n.value
        FROM figures p JOIN governments g ON g.id = p.government_id
        JOIN figures v ON v.government_id = p.government_id AND v.period = p.period
             AND v.measure_id = p.measure_id AND v.category = 'Violent crime' AND v.status = 'final'
        JOIN figures n ON n.government_id = p.government_id AND n.period = p.period
             AND n.measure_id = 'wa/results-crime/crime_nibrs_sheriff_population' AND n.status = 'final'
        WHERE p.measure_id = 'wa/results-crime/crime_nibrs_sheriff' AND p.category = 'Property crime' AND p.status = 'final'
          AND p.period BETWEEN '2019' AND '2025'
    ), steady AS (
        SELECT id, kind FROM returns GROUP BY id, kind HAVING COUNT(*) = 7
    ), fixed AS (
        SELECT returns.* FROM returns JOIN steady USING (id, kind)
    )
"""
# A city can start later than 2019 when an early return was short, but its years never have a gap.
CITIES = RETURNS + """, city_years AS (
        SELECT r.*, 2025 - year - (COUNT(*) OVER (PARTITION BY r.id ORDER BY year DESC) - 1) AS gap,
               EXISTS (SELECT 1 FROM notes x WHERE x.government_id = r.id AND x.period = CAST(r.year AS TEXT)
                       AND x.measure_id IN ('wa/results-crime/crime_nibrs', 'wa/results-crime/crime_nibrs_population') AND x.category IN ('', 'Property crime')
                       AND (x.kind = 'likely_error' OR x.note LIKE '%changed more than 10%%')) AS moved
        FROM returns r WHERE kind = 'city' AND residents > 0
    ), runs AS (
        SELECT * FROM city_years c WHERE gap = 0
          AND year >= COALESCE((SELECT MAX(year) FROM city_years m WHERE m.id = c.id AND m.moved AND m.gap = 0), 2019)
    ), cities AS (
        SELECT id, name, MIN(year) AS start FROM runs GROUP BY id
        HAVING MAX(year) = 2025 AND MIN(year) <= 2021
           AND (SELECT residents FROM runs r WHERE r.id = runs.id AND r.year = 2025) >= ?
           /* The police and the city must cover nearly the same people. */
           AND (SELECT ABS(r.residents / p.value - 1) FROM runs r JOIN figures p ON p.government_id = r.id
                AND p.measure_id = 'wa/about-population/population' AND p.category = '' AND p.period = '2025'
                WHERE r.id = runs.id AND r.year = 2025) <= 0.1
    )
"""
COUNTIES = RETURNS + """, counties AS (
        SELECT county, year, SUM(property) AS property, SUM(violent) AS violent, SUM(residents) AS residents,
               COUNT(*) AS agencies, SUM(kind = 'sheriff') AS sheriff
        FROM fixed WHERE county <> '' GROUP BY county, year
    )
"""
# Offenses for every 1,000 residents, from the agencies whose returns are complete in all seven years.
OTHER = RETURNS + """, rates AS (
        SELECT CAST(r.year AS TEXT) AS period, SUM(o.value) * 1000.0 / SUM(r.residents) AS rate, COUNT(*) AS agencies FROM fixed r
        JOIN figures o ON o.government_id = r.id AND o.period = CAST(r.year AS TEXT) AND o.category = ? AND o.status = 'final'
             AND o.measure_id = ? || CASE r.kind WHEN 'sheriff' THEN '_sheriff' ELSE '' END
        GROUP BY r.year
    )
"""
OTHERS = {"Vandalism": "wa/results-other-offenses/crime_other", "Drug crimes": "wa/results-other-offenses/crime_other", "Fraud": "wa/results-other-offenses/crime_other", "Arson": "wa/results-crime/crime_nibrs", "Simple assault": "wa/results-other-offenses/crime_other"}
# The same count for one place, without one agency, or from the agencies that also reported every month since 2016.
SEATTLE = OTHER.replace("FROM fixed r", "FROM (SELECT * FROM fixed WHERE id = 'wa/seattle') r")
NO_KING_SHERIFF = OTHER.replace("FROM fixed r", "FROM (SELECT * FROM fixed WHERE NOT (id = 'wa/king-county' AND kind = 'sheriff')) r")
SINCE_2016 = OTHER.replace("BETWEEN '2019' AND '2025'", "BETWEEN '2016' AND '2025'").replace("COUNT(*) = 7", "COUNT(*) = 10")
SMALLEST = 2_500
# How much each state's rate grew from 2019 to 2022, as a multiple.
STATES = """WITH grew AS (
        SELECT a.category AS state, (b.value / q.value) / (a.value / p.value) AS times FROM figures a
        JOIN figures b ON b.measure_id = a.measure_id AND b.category = a.category AND b.period = '2022'
        JOIN figures p ON p.measure_id = 'wa/results-crime-by-state/fbi_state_population' AND p.category = a.category AND p.period = a.period
        JOIN figures q ON q.measure_id = p.measure_id AND q.category = a.category AND q.period = b.period
        WHERE a.period = '2019' AND a.measure_id = ?)
"""
# The King County Sheriff polices some cities under contract. They sent the rest of their 2025 numbers after the yearly
# report was printed. For Shoreline the FBI now has over a quarter more property crimes than the report. So those
# cities stop at 2024 here, and no count of cities includes them.
ON_TIME = CITIES + """, on_time AS (
        SELECT * FROM cities c WHERE NOT EXISTS (SELECT 1 FROM notes x WHERE x.government_id = c.id AND x.period = '2025'
            AND x.measure_id = 'wa/results-crime/crime_nibrs' AND x.category = 'Property crime' AND x.note LIKE '%submitted updates after publication%'))
"""
# Cities where violent crime can be compared: full reports since 2019 and enough of it in both years.
VIOLENT = ON_TIME + """, both AS (
        SELECT c.id, c.name, a.violent AS v0, b.violent AS v1, (b.violent / b.residents) / (a.violent / a.residents) AS times
        FROM on_time c JOIN runs a ON a.id = c.id AND a.year = c.start JOIN runs b ON b.id = c.id AND b.year = 2025
        WHERE c.start = 2019 AND MIN(a.violent, b.violent) >= 100)
"""
# The largest cities whose police have sent the FBI every month so far this year.
THIS_YEAR = "SELECT 100 * (1 - SUM(value * (period = '2026')) / SUM(value * (period = '2025'))) FROM figures WHERE measure_id = ?"
COVERED = 0.9
# People found outside or in cars on one January night. King County changed how it counts in 2022.
OUTSIDE = "SELECT w.value - k.value FROM figures w JOIN figures k USING (measure_id, category, period) WHERE w.government_id = 'wa' " \
          "AND k.government_id = 'wa/king-county' AND w.measure_id = 'wa/results-homelessness/homeless_pit' AND w.category = 'Unsheltered' AND w.period = ?"
KEEP_COUNTS_UNDER = 100


def build(db: Database) -> PageData:
    def rate(offense, year, per):
        return ("SELECT " + RATE, per, "wa/results-federal-crime-counts/fbi_wa_population", f"wa/results-federal-crime-counts/fbi_wa_{offense}", year)

    def change(offense, start, end, per=THOUSAND, sign=1, place="wa"):
        """Growth in the rate, in percent. sign=-1 turns a fall into a positive number."""
        n, o = f"wa/results-federal-crime-counts/fbi_{place}_population", f"wa/results-federal-crime-counts/fbi_{place}_{offense}"
        return (f"SELECT ? * 100 * ({RATE} / {RATE} - 1)", sign, per, n, o, end, per, n, o, start)

    def gap(offense, sign):
        return (f"SELECT ? * 100 * ({RATE} / {RATE} - 1)", sign, THOUSAND, "wa/results-federal-crime-counts/fbi_wa_population", f"wa/results-federal-crime-counts/fbi_wa_{offense}", LAST,
                THOUSAND, "wa/results-federal-crime-counts/fbi_us_population", f"wa/results-federal-crime-counts/fbi_us_{offense}", LAST)

    one = "SELECT value FROM figures WHERE government_id = 'wa' AND measure_id = ? AND category = ? AND period = ?"
    survey_fall = "SELECT 100 * (1 - b.value / a.value) FROM figures a JOIN figures b USING (government_id, measure_id, category) " \
                  "WHERE a.measure_id = ? AND category = 'Property crime' AND a.period = ? AND b.period = ?"
    theft_share = f"SELECT 100 * ({RATE} - {RATE}) / ({RATE} - {RATE})"
    theft_params = [p for offense in ("larceny", "property_crime") for place in ("wa", "us")
                    for p in (THOUSAND, f"wa/results-federal-crime-counts/fbi_{place}_population", f"wa/results-federal-crime-counts/fbi_{place}_{offense}", LAST)]

    def other(offense, start, end, sign=1, who=OTHER):
        return (who + "SELECT ? * 100 * (b.rate / a.rate - 1) FROM rates a, rates b WHERE a.period = ? AND b.period = ?",
                offense, OTHERS[offense], sign, start, end)

    def fewer(offense):
        """How many fewer offenses the steady agencies recorded in the last year than in 2019."""
        return OTHER.replace("SUM(o.value) * 1000.0 / SUM(r.residents)", "SUM(o.value)") + \
            "SELECT a.rate - b.rate FROM rates a, rates b WHERE a.period = '2019' AND b.period = '2025'", offense, OTHERS.get(offense, "wa/results-other-offenses/crime_other")

    figures = {}
    for key, unit, period, source, (sql, *params) in [
        ("property", "count", LAST, "wa/results-federal-crime-counts", rate("property_crime", LAST, THOUSAND)),
        ("years", "count", "1979 to 2025", "wa/results-federal-crime-counts",
         ("SELECT COUNT(DISTINCT period) FROM figures WHERE measure_id = 'wa/results-federal-crime-counts/fbi_wa_property_crime'",)),
        ("violent_below", "percent", "2019 to 2025", "wa/results-federal-crime-counts", change("violent_crime", BEFORE, LAST, sign=-1)),
        ("violent_2024", "percent", "2019 to 2024", "wa/results-federal-crime-counts", change("violent_crime", BEFORE, "2024")),
        ("violent_from_peak", "percent", "1992 to 2025", "wa/results-federal-crime-counts", change("violent_crime", "1992", LAST, sign=-1)),
        ("violent_rise", "percent", "2019 to 2022", "wa/results-federal-crime-counts", change("violent_crime", "2019", "2022")),
        ("property_rise", "percent", "2019 to 2022", "wa/results-federal-crime-counts", change("property_crime", "2019", "2022")),
        ("violent_fall", "percent", "2022 to 2025", "wa/results-federal-crime-counts", change("violent_crime", "2022", LAST, sign=-1)),
        ("property_fall", "percent", "2022 to 2025", "wa/results-federal-crime-counts", change("property_crime", "2022", LAST, sign=-1)),
        ("assault_since", "percent", "2019 to 2025", "wa/results-federal-crime-counts", change("aggravated_assault", "2019", LAST)),
        ("burglary_since", "percent", "2019 to 2025", "wa/results-federal-crime-counts", change("burglary", BEFORE, LAST, sign=-1)),
        ("state_here", "count", LAST, "wa/results-crime", (RETURNS + "SELECT SUM(property) * 1000.0 / SUM(residents) FROM fixed WHERE year = 2025",)),
        ("murder_since", "percent", "2019 to 2025", "wa/results-federal-crime-counts", change("homicide", "2019", LAST)),
        ("stolen_2023", "count", "2023", "wa/results-federal-crime-counts", (one, "wa/results-federal-crime-counts/fbi_wa_motor_vehicle_theft", "", "2023")),
        ("stolen_2025", "count", LAST, "wa/results-federal-crime-counts", (one, "wa/results-federal-crime-counts/fbi_wa_motor_vehicle_theft", "", LAST)),
        ("stolen_2019", "count", BEFORE, "wa/results-federal-crime-counts", (one, "wa/results-federal-crime-counts/fbi_wa_motor_vehicle_theft", "", BEFORE)),
        ("stolen_fall", "percent", "2023 to 2025", "wa/results-federal-crime-counts", change("motor_vehicle_theft", "2023", LAST, sign=-1)),
        ("stolen_fall_us", "percent", "2023 to 2025", "wa/results-federal-crime-counts", change("motor_vehicle_theft", "2023", LAST, sign=-1, place="us")),
        ("murders_2025", "count", LAST, "wa/results-federal-crime-counts", (one, "wa/results-federal-crime-counts/fbi_wa_homicide", "", LAST)),
        ("murders_2019", "count", BEFORE, "wa/results-federal-crime-counts", (one, "wa/results-federal-crime-counts/fbi_wa_homicide", "", BEFORE)),
        ("murders_2022", "count", "2022", "wa/results-federal-crime-counts", (one, "wa/results-federal-crime-counts/fbi_wa_homicide", "", "2022")),
        ("more_property", "percent", LAST, "wa/results-federal-crime-counts", gap("property_crime", 1)),
        ("less_violent", "percent", LAST, "wa/results-federal-crime-counts", gap("violent_crime", -1)),
        ("us_property_dip", "percent", "2019 to 2022", "wa/results-federal-crime-counts", change("property_crime", "2019", "2022", sign=-1, place="us")),
        ("us_police_fall", "percent", "2019 to 2024", "wa/results-federal-crime-counts", change("property_crime", BEFORE, "2024", sign=-1, place="us")),
        ("heard_wa", "percent", "2020 to 2022", "wa/results-state-crime-surveys", (one, "wa/results-state-crime-surveys/ncvs_state_property_reported", "Washington", "2022")),
        ("heard_car", "percent", "2024", "wa/results-crime-survey", (one, "wa/results-crime-survey/ncvs_us_reported", "Motor vehicle theft", "2024")),
        ("survey_2025", "percent", "2024 to 2025", "wa/results-crime-survey", (survey_fall, "wa/results-crime-survey/ncvs_us_property_rate_redesign", "2024", LAST)),
        ("states_murder", "count", "2019 to 2022", "wa/results-crime-by-state", (STATES + "SELECT SUM(times > 1) FROM grew", "wa/results-crime-by-state/fbi_state_homicide")),
        ("states_property", "count", "2019 to 2022", "wa/results-crime-by-state", (STATES + "SELECT SUM(times > 1) FROM grew", "wa/results-crime-by-state/fbi_state_property_crime")),
        ("this_year_property", "percent", "2025 to 2026", "wa/results-recent-crime", (THIS_YEAR, "wa/results-recent-crime/fbi_to_date_property_crime")),
        ("this_year_violent", "percent", "2025 to 2026", "wa/results-recent-crime", (THIS_YEAR, "wa/results-recent-crime/fbi_to_date_violent_crime")),
        ("big_cities", "count", "2019 to 2025", "wa/results-crime", (VIOLENT + "SELECT COUNT(*) FROM both", SMALLEST)),
        ("violent_up", "count", "2019 to 2025", "wa/results-crime", (VIOLENT + "SELECT SUM(times > 1) FROM both", SMALLEST)),
        ("seattle_violent", "percent", "2019 to 2025", "wa/results-crime", (VIOLENT + "SELECT 100 * (times - 1) FROM both WHERE id = 'wa/seattle'", SMALLEST)),
        ("vancouver_violent", "percent", "2019 to 2025", "wa/results-crime", (VIOLENT + "SELECT 100 * (times - 1) FROM both WHERE id = 'wa/vancouver'", SMALLEST)),
        ("od_2019", "count", BEFORE, "wa/results-deaths", (one, "wa/results-deaths/deaths_overdose", "", BEFORE)),
        ("od_2023", "count", "2023", "wa/results-deaths", (one, "wa/results-deaths/deaths_overdose", "", "2023")),
        ("od_latest", "count", "2026", "wa/results-deaths", (one, "wa/results-deaths/deaths_overdose_latest", "", "2026")),
        ("deaths_latest", "count", "2026", "wa/results-deaths", (one, "wa/results-deaths/deaths_homicide_latest", "", "2026")),
        ("outside_2019", "count", BEFORE, "wa/results-homelessness", (OUTSIDE, BEFORE)),
        ("outside_2026", "count", "2026", "wa/results-homelessness", (OUTSIDE, "2026")),
        ("shop_2019", "count", BEFORE, "wa/results-theft", (one, "wa/results-theft/crime_state_theft", "Shoplifting", BEFORE)),
        ("shop_2024", "count", "2024", "wa/results-theft", (one, "wa/results-theft/crime_state_theft", "Shoplifting", "2024")),
        ("shop_2025", "count", LAST, "wa/results-theft", (one, "wa/results-theft/crime_state_theft", "Shoplifting", LAST)),
        ("solved", "percent", LAST, "wa/results-theft", (one, "wa/results-theft/crime_state_solved", "All crimes against property", LAST)),
        ("solved_cars", "percent", LAST, "wa/results-theft", (one, "wa/results-theft/crime_state_solved", "Car theft", LAST)),
        ("violent_fbi", "count", LAST, "wa/results-federal-crime-counts", (one, "wa/results-federal-crime-counts/fbi_wa_violent_crime", "", LAST)),
        ("violent_state", "count", LAST, "wa/results-crime", (one, "wa/results-crime/crime_nibrs", "Violent crime", LAST)),
        ("vandal_rise", "percent", "2019 to 2022", "wa/results-other-offenses", other("Vandalism", "2019", "2022")),
        ("vandal_fall", "percent", "2019 to 2025", "wa/results-other-offenses", other("Vandalism", "2019", LAST, -1)),
        ("drug_low", "percent", "2019 to 2022", "wa/results-other-offenses", other("Drug crimes", "2019", "2022", -1)),
        ("seattle_vandalism", "percent", "2019 to 2025", "wa/results-other-offenses", other("Vandalism", "2019", LAST, who=SEATTLE)),
        ("seattle_drugs", "percent", "2019 to 2025", "wa/results-other-offenses", other("Drug crimes", "2019", LAST, who=SEATTLE)),
        ("seattle_arson", "percent", "2019 to 2025", "wa/results-crime", other("Arson", "2019", LAST, who=SEATTLE)),
        ("steady_2016", "count", "2016 to 2025", "wa/results-other-offenses", (SINCE_2016 + "SELECT MIN(agencies) FROM rates", "Fraud", "wa/results-other-offenses/crime_other")),
        ("steady", "count", "2019 to 2025", "wa/results-other-offenses", (OTHER + "SELECT MIN(agencies) FROM rates", "Vandalism", "wa/results-other-offenses/crime_other")),
        ("steady_share", "percent", LAST, "wa/results-other-offenses", (RETURNS + "SELECT 100 * SUM(residents) / (SELECT value FROM figures WHERE government_id = 'wa' "
                                                          "AND measure_id = 'wa/about-population/population' AND period = '2025') FROM fixed WHERE year = 2025",)),
        ("old_2011", "count", "2011", "wa/results-crime", (one, "wa/results-crime/crime_srs", "Property crime", "2011")),
        ("old_2018", "count", "2018", "wa/results-crime", (one, "wa/results-crime/crime_srs", "Property crime", "2018")),
    ]:
        figures[key] = db.figure(sql, *params, unit=unit, period=period, source_id=source)

    def yearly(name, place, offense, per, start=FIRST, end=LAST, skip=""):
        return db.series(name, "SELECT o.period, o.value * ? / n.value FROM figures o JOIN figures n USING (government_id, period) "
                         "WHERE o.measure_id = ? AND n.measure_id = ? AND period BETWEEN ? AND ? AND period <> ? ORDER BY period",
                         per, f"wa/results-federal-crime-counts/fbi_{place}_{offense}", f"wa/results-federal-crime-counts/fbi_{place}_population", start, end, skip)

    def since_2019(name, offense):
        points = yearly(name, "wa", offense, THOUSAND, BEFORE).points
        return Series(name, [Point(p.label, 100 * (p.value / points[0].value - 1)) for p in points])

    def beside_2019(offense):
        rows = db.rows(OTHER + "SELECT * FROM rates ORDER BY period", offense, OTHERS[offense])
        if [r["period"] for r in rows] != [str(y) for y in range(2019, 2026)] or {r["agencies"] for r in rows} != {figures["steady"].value}:
            raise AnswerError(f"{offense} does not have the same agencies in every year")
        return Series("Minor assault" if offense == "Simple assault" else offense, [Point(r["period"], 100 * (r["rate"] / rows[0]["rate"] - 1)) for r in rows])

    others = {offense: beside_2019(offense) for offense in OTHERS}
    peak = lambda offense: max(others[offense].points, key=lambda p: p.value).label
    # The words lean on these facts, so stop if one changes.
    if any(s.points[-1].value >= 0 for s in others.values()):
        raise AnswerError("one of the other crimes is no longer below 2019; rewrite that section")
    if (peak("Arson"), peak("Vandalism"), peak("Fraud")) != ("2021", "2022", "2020") or others["Fraud"].points[1].value <= 100:
        raise AnswerError("the worst year for vandalism, arson or fraud changed")
    drugs = {p.label: p.value for p in others["Drug crimes"].points}
    for offense, year in (*((o, peak(o)) for o in ("Vandalism", "Fraud", "Arson")), ("Drug crimes", "2022")):
        next(p for p in others[offense].points if p.label == year).highlight = True
    if min(drugs, key=drugs.get) != "2022" or (100 + drugs["2025"]) / (100 + drugs["2022"]) <= 2:
        raise AnswerError("drug crimes no longer hit bottom in 2022 or have not doubled since")

    if any(db.value(*other(o, "2019", LAST, who=SEATTLE)) >= 0 for o in ("Fraud", "Simple assault")):
        raise AnswerError("Seattle no longer has less fraud and simple assault than in 2019")
    if abs(db.value(*other("Arson", "2019", LAST, who=NO_KING_SHERIFF))) > 2:
        raise AnswerError("the drop in arson no longer comes from the King County Sheriff")
    if any(db.value(*other(o, "2016", LAST, who=SINCE_2016)) >= 0 for o in OTHERS):
        raise AnswerError("one of the other crimes is no longer below 2016")
    equipment = db.value(*fewer("Drug equipment")) / db.value(*fewer("Drug crimes"))
    if not 0.65 < equipment < 0.8:
        raise AnswerError(f"drug equipment is now {equipment:.0%} of the drop in drug crimes; rewrite that sentence")

    lately = {name: since_2019(name, offense) for name, offense in (("Violent crime", "violent_crime"), ("Property crime", "property_crime"))}
    if any(max(line.points, key=lambda p: p.value).label != "2022" or line.points[-1].value >= 0 for line in lately.values()):
        raise AnswerError("2022 is no longer the worst year, or crime is no longer below 2019; rewrite the page")
    for measure in ("wa/results-crime-by-state/fbi_state_property_crime", "wa/results-crime-by-state/fbi_state_violent_crime"):
        if db.value(STATES + "SELECT SUM(times > (SELECT times FROM grew WHERE state = 'Washington')) FROM grew", measure) != 1:
            raise AnswerError(f"{measure}: exactly one state no longer had a bigger rise than Washington")
    if db.value(STATES + "SELECT SUM(times > (SELECT times FROM grew WHERE state = 'Washington')) FROM grew", "wa/results-crime-by-state/fbi_state_homicide") != 2:
        raise AnswerError("murder no longer rose more here than in all but two states")
    if any(db.value(*change(o, BEFORE, LAST)) >= 0 for o in ("robbery", "rape")):
        raise AnswerError("robbery and rape are no longer what brings violent crime below 2019")
    rise = lambda offense: db.value(f"SELECT {RATE} - {RATE}", *(p for year in ("2022", BEFORE) for p in (THOUSAND, "wa/results-federal-crime-counts/fbi_wa_population", f"wa/results-federal-crime-counts/fbi_wa_{offense}", year)))
    if not 0.45 < rise("motor_vehicle_theft") / rise("property_crime") < 0.5 or rise("aggravated_assault") / rise("violent_crime") < 0.7:
        raise AnswerError("car theft is no longer nearly half of the rise, or serious assault most of it")
    high = [r["name"] for r in db.rows(VIOLENT + "SELECT name FROM both WHERE times > 1 ORDER BY name", SMALLEST)]
    if high != ["Lynnwood", "Olympia", "Pasco", "Richland", "Seattle", "Vancouver", "Walla Walla"]:
        raise AnswerError(f"the cities with more violent crime than in 2019 are now {high}")
    if not 1.9 < figures["od_latest"].value / figures["od_2019"].value < 2.15:
        raise AnswerError("overdose deaths are no longer about twice what they were in 2019")
    kinds = lambda kind: [db.value(one, "wa/results-theft/crime_state_theft", kind, year) for year in (BEFORE, LAST)]
    (cars, cars_now), (shops, shops_now) = kinds("From cars"), kinds("Shoplifting")
    if not 0.5 < cars_now / cars < 0.6 or not 0.95 < shops_now / shops < 1.05:
        raise AnswerError("thefts from cars no longer fell by almost half, or shoplifting changed")
    if any(abs(db.value(one, "wa/results-theft/crime_state_solved", c, BEFORE) - db.value(one, "wa/results-theft/crime_state_solved", c, LAST)) > 2 for c in ("All crimes against property", "Car theft")):
        raise AnswerError("the share of cases solved is no longer much like 2019")
    if any(abs(db.value(THIS_YEAR + " AND government_id = 'wa/seattle'", f"wa/results-recent-crime/fbi_to_date_{o}")) > 2 for o in ("property_crime", "violent_crime")):
        raise AnswerError("Seattle's numbers for this year now differ from last year's")
    rose = [r["id"] for r in db.rows("SELECT a.government_id AS id FROM figures a JOIN figures b USING (government_id, measure_id, category) WHERE measure_id = "
                                      "'wa/results-recent-crime/fbi_to_date_violent_crime' AND a.period = '2025' AND b.period = '2026' AND b.value > a.value ORDER BY id")]
    if rose != ["wa/federal-way", "wa/spokane-valley"]:
        raise AnswerError(f"violent crime this year is now up in {rose}")
    if abs(db.value(one, "wa/results-state-crime-surveys/ncvs_state_property_reported", "Washington", "2019") - figures["heard_wa"].value) > 2 or db.value(
            "SELECT b.value / a.value FROM figures a JOIN figures b USING (measure_id, category) WHERE a.measure_id = 'wa/results-crime-survey/ncvs_us_property_rate' "
            "AND category = 'Property crime' AND a.period = ? AND b.period = '2024'", BEFORE) < 0.95:
        raise AnswerError("the victim survey no longer says what the page says")
    if db.value("SELECT MAX(value) FROM figures WHERE measure_id = 'wa/results-federal-crime-counts/fbi_wa_motor_vehicle_theft'") != figures["stolen_2023"].value or \
            db.value(*rate("motor_vehicle_theft", "2005", THOUSAND)) <= db.value(*rate("motor_vehicle_theft", "2023", THOUSAND)):
        raise AnswerError("2023 is no longer the most car thefts, or 2005 no longer the higher rate")
    if db.value(*rate("property_crime", "1988", THOUSAND)) <= 3 * figures["property"].value:
        raise AnswerError("the property crime rate in 1988 is no longer more than three times today's")

    if figures["deaths_latest"].value != db.value(one, "wa/results-deaths/deaths_homicide", "", BEFORE):
        raise AnswerError("the latest count of killings from death certificates is no longer the same as in 2019")
    if db.value(theft_share, *theft_params) <= 50:
        raise AnswerError("ordinary theft is no longer most of Washington's extra property crime")
    killings = [db.series("Police", "SELECT period, value FROM figures WHERE measure_id = 'wa/results-federal-crime-counts/fbi_wa_homicide' AND period >= ? ORDER BY period", BEFORE),
                db.series("Death certificates", "SELECT period, value FROM figures WHERE measure_id = 'wa/results-deaths/deaths_homicide' ORDER BY period")]
    if any(max(line.points, key=lambda p: p.value).label != "2022" for line in killings):
        raise AnswerError("police and death certificates no longer agree on the worst year for killings")
    if any(paper.value <= police.value for police, paper in zip(killings[0].points, killings[1].points)):
        raise AnswerError("death certificates no longer count more killings than police in every year")

    fbi = ["wa/results-federal-crime-counts"]
    no_2021 = "The FBI says its 2021 national estimate cannot be compared with other years, so that year is blank."

    charts = {
        "property": Chart("lines", "Property crimes reported for every 1,000 residents of Washington", "count",
                          [yearly("Property crimes", "wa", "property_crime", THOUSAND)], fbi, noun="Year",
                          note="Property crime means burglary, car theft and other theft."),
        "since_2019": Chart("lines", "Reported crime for each resident, compared with 2019", "percent", list(lately.values()),
                            fbi, lead="Violent crime", plus=True, noun="Year"),
        "stolen": Chart("lines", "Car thefts and attempted thefts recorded by police in Washington", "count",
                        [db.series("Car thefts, including attempts", "SELECT period, value FROM figures WHERE measure_id = "
                                   "'wa/results-federal-crime-counts/fbi_wa_motor_vehicle_theft' ORDER BY period")], fbi, noun="Year"),
        "killings": Chart("lines", "People killed in Washington each year, counted two ways", "count", killings, ["wa/results-federal-crime-counts", "wa/results-deaths"],
                          lead="Police", noun="Year", note="Death certificates have been counted by year through 2024. They count residents of Washington, wherever they were killed."),
        "others": Chart("multiples", "Reported crimes for each resident, compared with 2019", "percent", list(others.values()),
                        ["wa/results-other-offenses", "wa/results-crime"], lead="Vandalism", plus=True, noun="Year",
                        note="The laws on drugs changed in 2021 and 2023. Nearly all of the drop in arson comes from the King County Sheriff."),
        "us_property": Chart("lines", "Property crimes reported for every 1,000 residents, 2019 to 2025", "count",
                             [yearly("Washington", "wa", "property_crime", THOUSAND, BEFORE),
                              yearly("United States", "us", "property_crime", THOUSAND, BEFORE, skip="2021")],
                             fbi, lead="Washington", noun="Year", note=no_2021),
    }

    near_me, counted = places(db)
    figures.update(counted)
    figures["smallest"] = db.figure("SELECT ?", SMALLEST, unit="count", period="2025", source_id="wa/results-crime")
    return PageData(
        topic="places",
        figures=figures,
        charts=charts,
        places=near_me,
    )


def places(db: Database) -> tuple[dict[str, Places], dict[str, Figure]]:
    """Property crime for each city and county, on the new system only. Cities and counties are separate
    blocks, so picking a city also moves the county block to that city's county."""
    years = [str(y) for y in range(2019, 2026)]
    state = db.rows(RETURNS + "SELECT year, SUM(property) * 1000.0 / SUM(residents) AS rate, SUM(residents) AS residents, "
                    "COUNT(*) AS agencies FROM fixed GROUP BY year ORDER BY year")
    figure = lambda value, unit, period, sql, *params: Figure(value, unit, period, "wa/results-crime", " ".join(sql.split()), params)
    link = lambda gid: "/wa/" + gid.rsplit("/", 1)[-1]
    rows = []

    def row(gid, kind, name, sub, county, data, sql, param, lead=""):
        start, end = data[0], data[-1]
        now, then = end["property"] / end["residents"], start["property"] / start["residents"]
        moved = 100 * (now / then - 1)
        period = f"{start['year']} to {end['year']}"
        last = str(end["year"])
        own = {"now": figure(1000 * now, "count", last, sql, param), "moved": figure(abs(moved), "percent", period, sql, param)}
        say = f"{lead}Reported property crime is **{'down' if moved < 0 else 'up'} {{moved}}** for each resident since {start['year']}, " \
              f"to {{now}} for every 1,000 people in {last}. "
        if abs(moved) < 1:
            say = f"{lead}Reported property crime is **about where it was** in {start['year']}, at {{now}} for every 1,000 people in {last}. "
            del own["moved"]
        if min(start["violent"], end["violent"]) >= KEEP_COUNTS_UNDER:
            violent = 100 * (end["violent"] / end["residents"] / (start["violent"] / start["residents"]) - 1)
            if abs(violent) < 3:
                say += f"Violent crime is about where it was in {start['year']}."
            else:
                own["violent"] = figure(abs(violent), "percent", period, sql, param)
                say += f"Violent crime is {'down' if violent < 0 else 'up'} {{violent}} over the same years."
        else:
            own["v0"] = figure(start["violent"], "count", str(start["year"]), sql, param)
            own["v1"] = figure(end["violent"], "count", last, sql, param)
            say += f"Police recorded {{v1}} violent crimes in {last} and {{v0}} in {start['year']}."
            if max(start["violent"], end["violent"]) < KEEP_COUNTS_UNDER / 2:
                say += " Numbers that small jump around."
        if last != years[-1]:
            say += f" Police there sent some {years[-1]} numbers late, so we stop at {last}."
        by_year = {str(d["year"]): round(1000 * d["property"] / d["residents"], 1) for d in data}
        rows.append(PlaceRow(id=link(gid).split("/")[-1], kind=kind, name=name, sub=sub, county=county, figures=own,
                             link=link(gid), values=[by_year.get(y) for y in years], say=say))
        return moved

    county_words = lambda c: f"{c.replace(', ', ' and ')} counties" if ", " in c else f"{c} County"
    slug = lambda county: county.split(", ")[0].lower().replace(" ", "-") + "-county"
    sql = CITIES + "SELECT r.*, c.start FROM runs r JOIN cities c USING (id) ORDER BY r.name, r.year"
    by_city: dict[str, list[dict]] = {}
    for r in db.rows(sql, SMALLEST):
        by_city.setdefault(r["id"], []).append(r)
    on_time = {r["id"] for r in db.rows(ON_TIME + "SELECT id FROM on_time", SMALLEST)}
    if not 5 <= len(by_city.keys() - on_time) <= 12 or "wa/shoreline" in on_time:
        raise AnswerError(f"the cities with late 2025 numbers are now {sorted(by_city.keys() - on_time)}")
    moves = []
    for gid, data in by_city.items():
        moved = row(gid, "city", data[0]["name"], county_words(data[0]["county"]), slug(data[0]["county"]),
                    data if gid in on_time else data[:-1], sql, SMALLEST)
        moves += [moved] if gid in on_time and data[0]["year"] == 2019 else []

    sql = COUNTIES + "SELECT c.*, g.id, g.name, n.value AS everyone FROM counties c JOIN governments g ON g.name = c.county || ' County' " \
        "AND g.kind = 'county' JOIN figures n ON n.government_id = g.id AND n.measure_id = 'wa/about-population/population' AND n.category = '' " \
        "AND n.period = '2025' WHERE c.sheriff = 1 ORDER BY g.name, c.year"
    by_county: dict[str, list[dict]] = {}
    for r in db.rows(sql):
        by_county.setdefault(r["id"], []).append(r)
    for gid, data in by_county.items():
        if len(data) == len(years) and data[-1]["residents"] >= COVERED * data[-1]["everyone"]:
            # The King County Sheriff sent some 2025 numbers late, so the county stops at 2024 like the cities the sheriff polices.
            row(gid, "county", data[0]["name"], "Sheriff and city police together", gid.rsplit("/", 1)[-1], data[:-1] if gid == "wa/king-county" else data, sql, None)

    counts = ON_TIME + "SELECT {} FROM on_time c JOIN runs a ON a.id = c.id AND a.year = c.start JOIN runs b ON b.id = c.id AND b.year = 2025 WHERE c.start = 2019"
    down = counts.format("SUM(b.property / b.residents < a.property / a.residents)")
    everyone = counts.format("COUNT(*)")
    share = RETURNS + "SELECT 100 * SUM(residents) / (SELECT value FROM figures WHERE government_id = 'wa' AND measure_id = " \
        "'wa/about-population/population' AND period = '2025') FROM fixed WHERE year = 2025"
    counted = {
        "cities_down": db.figure(down, SMALLEST, unit="count", period="2019 to 2025", source_id="wa/results-crime"),
        "cities_all": db.figure(everyone, SMALLEST, unit="count", period="2019 to 2025", source_id="wa/results-crime"),
    }
    assert counted["cities_all"].value == len(moves) and counted["cities_down"].value == sum(m < 0 for m in moves)
    covered = db.value(share)
    def block(kind, question, start, note):
        return Places(
            question=question, sentence="", start=start, rows=[r for r in rows if r.kind == kind],
            chart={
                "kind": "lines", "unit": "count", "noun": "Year", "title": "Property crimes reported for every 1,000 residents of {place}",
                "source_ids": ["wa/results-crime"], "periods": years, "note": note,
                "others": [{"name": "Washington", "values": [round(s["rate"], 1) for s in state]}],
            })

    statewide = f"Washington's line covers the {state[-1]['agencies']} police agencies that reported every month since 2019. They serve {covered:.0f}% of residents."
    return {
        "crime-near-me": block("city", "Is crime going up in {place}?", "spokane",
                               statewide + " A city with big stores looks high, because its visitors can have things stolen there but don't count as residents."),
        "crime-in-my-county": block("county", "And in {place} as a whole?", "spokane-county",
                                    "The sheriff and city police together, and some campus and tribal police. These are the same agencies in every year, and "
                                    "they covered at least nine in ten county residents in 2025. Departments that cross county lines may be missing."),
    }, counted
