"""Reported crime since 1979, from the FBI's estimates, and by place since 2019 from police reports.

Two police counts appear on this page and never share a line. fbi_crime covers the whole period, but
violent crime starts a new line in 2013, when the FBI widened its definition of rape. The city and
county block uses only crime_nibrs, 2019 to 2025. The national victim survey is a third source.

police-spending imports CITIES, so both pages leave out the same cities.
"""

from answers import PageData, Chart, Database, Figure, PlaceRow, Places, Point, Series


THOUSAND, HUNDRED_THOUSAND, MILLION = 1_000, 100_000, 1_000_000
FIRST, WIDER, LAST = "1979", "2013", "2025"  # WIDER: the FBI's broader definition of rape begins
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
             AND n.measure_id = 'crime_nibrs_population' AND n.status = 'final'
        WHERE p.measure_id = 'crime_nibrs' AND p.category = 'Property crime' AND p.status = 'final'
          AND p.period BETWEEN '2019' AND '2025' AND g.kind IN ('city', 'special')
        UNION ALL
        SELECT p.government_id, g.name, 'sheriff', REPLACE(g.name, ' County', ''), CAST(p.period AS INTEGER),
               p.value, v.value, n.value
        FROM figures p JOIN governments g ON g.id = p.government_id
        JOIN figures v ON v.government_id = p.government_id AND v.period = p.period
             AND v.measure_id = p.measure_id AND v.category = 'Violent crime' AND v.status = 'final'
        JOIN figures n ON n.government_id = p.government_id AND n.period = p.period
             AND n.measure_id = 'crime_nibrs_sheriff_population' AND n.status = 'final'
        WHERE p.measure_id = 'crime_nibrs_sheriff' AND p.category = 'Property crime' AND p.status = 'final'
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
                       AND x.measure_id IN ('crime_nibrs', 'crime_nibrs_population') AND x.category IN ('', 'Property crime')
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
                AND p.measure_id = 'population' AND p.category = '' AND p.period = '2025'
                WHERE r.id = runs.id AND r.year = 2025) <= 0.1
    )
"""
COUNTIES = RETURNS + """, counties AS (
        SELECT county, year, SUM(property) AS property, SUM(violent) AS violent, SUM(residents) AS residents,
               COUNT(*) AS agencies, SUM(kind = 'sheriff') AS sheriff
        FROM fixed WHERE county <> '' GROUP BY county, year
    )
"""
SMALLEST = 2_500
COVERED = 0.9
KEEP_COUNTS_UNDER = 100


def build(db: Database) -> PageData:
    def rate(offense, year, per):
        return ("SELECT " + RATE, per, "fbi_wa_population", f"fbi_wa_{offense}", year)

    def change(offense, start, end, per=THOUSAND, sign=1, place="wa"):
        """Growth in the rate, in percent. sign=-1 turns a fall into a positive number."""
        n, o = f"fbi_{place}_population", f"fbi_{place}_{offense}"
        return (f"SELECT ? * 100 * ({RATE} / {RATE} - 1)", sign, per, n, o, end, per, n, o, start)

    def gap(offense, sign):
        return (f"SELECT ? * 100 * ({RATE} / {RATE} - 1)", sign, THOUSAND, "fbi_wa_population", f"fbi_wa_{offense}", LAST,
                THOUSAND, "fbi_us_population", f"fbi_us_{offense}", LAST)

    one = "SELECT value FROM figures WHERE government_id = 'wa' AND measure_id = ? AND category = ? AND period = ?"
    per_crime = "SELECT n.value / o.value FROM figures n JOIN figures o USING (government_id, period) " \
                "WHERE n.measure_id = 'fbi_wa_population' AND o.measure_id = 'fbi_wa_property_crime' AND period = ?"
    # 365 days of 24 hours of 60 minutes, divided by the count.
    minutes = "SELECT 365 * 24 * 60 / value FROM figures WHERE measure_id = 'fbi_wa_motor_vehicle_theft' AND period = ?"
    survey_fall = "SELECT 100 * (1 - b.value / a.value) FROM figures a JOIN figures b USING (government_id, measure_id, category) " \
                  "WHERE a.measure_id = ? AND category = 'Property crime' AND a.period = ? AND b.period = ?"
    theft_share = f"SELECT 100 * ({RATE} - {RATE}) / ({RATE} - {RATE})"
    theft_params = [p for offense in ("larceny", "property_crime") for place in ("wa", "us")
                    for p in (THOUSAND, f"fbi_{place}_population", f"fbi_{place}_{offense}", LAST)]

    figures = {}
    for key, unit, period, source, (sql, *params) in [
        ("property", "count", LAST, "fbi_crime", rate("property_crime", LAST, THOUSAND)),
        ("years", "count", "1979 to 2025", "fbi_crime",
         ("SELECT COUNT(DISTINCT period) FROM figures WHERE measure_id = 'fbi_wa_property_crime'",)),
        ("one_in_1988", "count", "1988", "fbi_crime", (per_crime, "1988")),
        ("one_in_2025", "count", LAST, "fbi_crime", (per_crime, LAST)),
        ("violent", "count", LAST, "fbi_crime", rate("violent_crime", LAST, HUNDRED_THOUSAND)),
        ("violent_from_peak", "percent", "1992 to 2025", "fbi_crime", change("violent_crime", "1992", LAST, sign=-1)),
        ("violent_rise", "percent", "2019 to 2022", "fbi_crime", change("violent_crime", "2019", "2022")),
        ("property_rise", "percent", "2019 to 2022", "fbi_crime", change("property_crime", "2019", "2022")),
        ("violent_fall", "percent", "2022 to 2025", "fbi_crime", change("violent_crime", "2022", LAST, sign=-1)),
        ("property_fall", "percent", "2022 to 2025", "fbi_crime", change("property_crime", "2022", LAST, sign=-1)),
        ("assault_since", "percent", "2019 to 2025", "fbi_crime", change("aggravated_assault", "2019", LAST)),
        ("murder_since", "percent", "2019 to 2025", "fbi_crime", change("homicide", "2019", LAST)),
        ("stolen_2023", "count", "2023", "fbi_crime", (one, "fbi_wa_motor_vehicle_theft", "", "2023")),
        ("stolen_2025", "count", LAST, "fbi_crime", (one, "fbi_wa_motor_vehicle_theft", "", LAST)),
        ("minutes_2023", "count", "2023", "fbi_crime", (minutes, "2023")),
        ("minutes_2025", "count", LAST, "fbi_crime", (minutes, LAST)),
        ("stolen_fall", "percent", "2023 to 2025", "fbi_crime", change("motor_vehicle_theft", "2023", LAST, sign=-1)),
        ("stolen_fall_us", "percent", "2023 to 2025", "fbi_crime", change("motor_vehicle_theft", "2023", LAST, sign=-1, place="us")),
        ("murders_2025", "count", LAST, "fbi_crime", (one, "fbi_wa_homicide", "", LAST)),
        ("murders_2022", "count", "2022", "fbi_crime", (one, "fbi_wa_homicide", "", "2022")),
        ("more_property", "percent", LAST, "fbi_crime", gap("property_crime", 1)),
        ("less_violent", "percent", LAST, "fbi_crime", gap("violent_crime", -1)),
        ("us_property_dip", "percent", "2019 to 2022", "fbi_crime", change("property_crime", "2019", "2022", sign=-1, place="us")),
        ("theft_share", "percent", LAST, "fbi_crime", (theft_share, *theft_params)),
        ("heard_1993", "percent", "1993", "crime_survey", (one, "ncvs_us_reported", "Property crime", "1993")),
        ("heard_2008", "percent", "2008", "crime_survey", (one, "ncvs_us_reported", "Property crime", "2008")),
        ("heard", "percent", "2024", "crime_survey", (one, "ncvs_us_reported", "Property crime", "2024")),
        ("heard_violent", "percent", "2024", "crime_survey", (one, "ncvs_us_reported", "Violent crime", "2024")),
        ("heard_car", "percent", "2024", "crime_survey", (one, "ncvs_us_reported", "Motor vehicle theft", "2024")),
        ("survey_fall", "percent", "1993 to 2024", "crime_survey", (survey_fall, "ncvs_us_property_rate", "1993", "2024")),
        ("survey_2025", "percent", "2024 to 2025", "crime_survey", (survey_fall, "ncvs_us_property_rate_redesign", "2024", LAST)),
        ("violent_fbi", "count", LAST, "fbi_crime", (one, "fbi_wa_violent_crime", "", LAST)),
        ("violent_state", "count", LAST, "crime", (one, "crime_nibrs", "Violent crime", LAST)),
        ("old_2011", "count", "2011", "crime", (one, "crime_srs", "Property crime", "2011")),
        ("old_2018", "count", "2018", "crime", (one, "crime_srs", "Property crime", "2018")),
    ]:
        figures[key] = db.figure(sql, *params, unit=unit, period=period, source_id=source)

    def yearly(name, place, offense, per, start=FIRST, end=LAST, skip=""):
        return db.series(name, "SELECT o.period, o.value * ? / n.value FROM figures o JOIN figures n USING (government_id, period) "
                         "WHERE o.measure_id = ? AND n.measure_id = ? AND period BETWEEN ? AND ? AND period <> ? ORDER BY period",
                         per, f"fbi_{place}_{offense}", f"fbi_{place}_population", start, end, skip)

    def since_2019(name, offense):
        points = yearly(name, "wa", offense, THOUSAND, WIDER).points
        base = next(p.value for p in points if p.label == "2019")
        return Series(name, [Point(p.label, 100 * (p.value / base - 1)) for p in points])

    fbi = ["fbi_crime"]
    no_2021 = "The FBI says its 2021 national estimate cannot be compared with other years, so that year is blank."

    def survey(name, share):
        """Property crimes per 1,000 US households: all of them, or the share that police heard about."""
        return db.series(name, f"SELECT r.period, r.value * {share} FROM figures r JOIN figures s USING (government_id, category, period) "
                         "WHERE r.measure_id = 'ncvs_us_property_rate' AND s.measure_id = 'ncvs_us_reported' AND category = 'Property crime' "
                         "AND NOT EXISTS (SELECT 1 FROM notes n WHERE n.measure_id = r.measure_id AND n.category = r.category "
                         "AND n.period = r.period AND n.kind = 'series_break') ORDER BY period")

    charts = {
        "property": Chart("lines", "Property crimes reported for every 1,000 residents of Washington", "count",
                          [yearly("Property crimes", "wa", "property_crime", THOUSAND)], fbi, noun="Year",
                          note="Property crime means burglary, car theft and other theft."),
        "violent": Chart("lines", "Violent crimes reported for every 100,000 residents of Washington", "count",
                         [yearly("Old definition", "wa", "violent_crime", HUNDRED_THOUSAND, end=str(int(WIDER) - 1)),
                          yearly("New definition", "wa", "violent_crime", HUNDRED_THOUSAND, WIDER)], fbi, lead="New definition", noun="Year",
                         note="In 2013 the FBI began to count rape more broadly, so the two lines do not join."),
        "since_2019": Chart("lines", "Reported crime per resident, compared with 2019", "percent",
                            [since_2019("Violent crime", "violent_crime"), since_2019("Property crime", "property_crime")],
                            fbi, lead="Violent crime", plus=True, noun="Year"),
        "stolen": Chart("lines", "Car thefts and attempted thefts recorded by police in Washington", "count",
                        [db.series("Car thefts, including attempts", "SELECT period, value FROM figures WHERE measure_id = "
                                   "'fbi_wa_motor_vehicle_theft' ORDER BY period")], fbi, noun="Year"),
        "murder": Chart("lines", "Murders for every million residents of Washington", "count",
                        [yearly("Murders", "wa", "homicide", MILLION)], fbi, noun="Year"),
        "us_property": Chart("lines", "Property crimes reported for every 1,000 residents", "count",
                             [yearly("Washington", "wa", "property_crime", THOUSAND),
                              yearly("United States", "us", "property_crime", THOUSAND, skip="2021")],
                             fbi, lead="Washington", noun="Year", note=no_2021),
        "us_violent": Chart("lines", "Violent crimes reported for every 100,000 residents since 2013", "count",
                            [yearly("Washington", "wa", "violent_crime", HUNDRED_THOUSAND, WIDER),
                             yearly("United States", "us", "violent_crime", HUNDRED_THOUSAND, WIDER, skip="2021")],
                            fbi, lead="Washington", noun="Year", note=no_2021),
        "survey": Chart("lines", "Property crimes for every 1,000 US households, from a national survey", "count",
                        [survey("Police heard about it", "s.value / 100"), survey("All, reported or not", "1")],
                        ["crime_survey"], lead="Police heard about it", noun="Year",
                        note="The government says 2006 cannot be compared with other years, so it is blank."),
        "old_way": Chart("columns", "Not a real drop: property crimes still counted the old way", "count",
                         [Series("Property crimes", [Point(r["period"], r["value"], partial=r["status"] == "partial",
                                                           note="many police had moved to the new system" if r["status"] == "partial" else "")
                                                     for r in db.rows("SELECT period, value, status FROM figures WHERE government_id = 'wa' "
                                                                      "AND measure_id = 'crime_srs' AND category = 'Property crime' "
                                                                      "AND period >= '2005' ORDER BY period")])],
                         ["crime"], noun="Year"),
    }

    for point in charts["stolen"].series[0].points:
        point.highlight = point.label == "2023"

    near_me, counted = places(db)
    figures.update(counted)
    figures["smallest"] = db.figure("SELECT ?", SMALLEST, unit="count", period="2025", source_id="crime")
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
    figure = lambda value, unit, period, sql, *params: Figure(value, unit, period, "crime", " ".join(sql.split()), params)
    link = lambda gid: "/places/" + (gid.split(":")[1] if gid.startswith("city:") else gid.split(":")[1] + "-county")
    rows = []

    def row(gid, kind, name, sub, county, data, sql, param, lead=""):
        start, end = data[0], data[-1]
        now, then = end["property"] / end["residents"], start["property"] / start["residents"]
        moved = 100 * (now / then - 1)
        period = f"{start['year']} to {end['year']}"
        own = {"now": figure(1000 * now, "count", "2025", sql, param), "moved": figure(abs(moved), "percent", period, sql, param)}
        say = f"{lead}Reported property crime is **{'down' if moved < 0 else 'up'} {{moved}}** for each resident since {start['year']}, " \
              f"to {{now}} for every 1,000 people in 2025. "
        if abs(moved) < 1:
            say = f"{lead}Reported property crime is **about where it was** in {start['year']}, at {{now}} for every 1,000 people in 2025. "
            del own["moved"]
        if min(start["violent"], end["violent"]) >= KEEP_COUNTS_UNDER:
            violent = 100 * (end["violent"] / end["residents"] / (start["violent"] / start["residents"]) - 1)
            if abs(violent) < 3:
                say += "Violent crime is about where it was."
            else:
                own["violent"] = figure(abs(violent), "percent", period, sql, param)
                say += f"Violent crime is {'down' if violent < 0 else 'up'} {{violent}}."
        else:
            own["v0"] = figure(start["violent"], "count", str(start["year"]), sql, param)
            own["v1"] = figure(end["violent"], "count", "2025", sql, param)
            say += f"Police recorded {{v1}} violent crimes in 2025 and {{v0}} in {start['year']}."
            if max(start["violent"], end["violent"]) < KEEP_COUNTS_UNDER / 2:
                say += " Numbers that small jump around."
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
    moves = [row(gid, "city", data[0]["name"], county_words(data[0]["county"]), slug(data[0]["county"]), data, sql, SMALLEST)
             for gid, data in by_city.items()]

    sql = COUNTIES + "SELECT c.*, g.id, g.name, n.value AS everyone FROM counties c JOIN governments g ON g.name = c.county || ' County' " \
        "AND g.kind = 'county' JOIN figures n ON n.government_id = g.id AND n.measure_id = 'population' AND n.category = '' " \
        "AND n.period = '2025' WHERE c.sheriff = 1 ORDER BY g.name, c.year"
    by_county: dict[str, list[dict]] = {}
    for r in db.rows(sql):
        by_county.setdefault(r["id"], []).append(r)
    for gid, data in by_county.items():
        if len(data) == len(years) and data[-1]["residents"] >= COVERED * data[-1]["everyone"]:
            row(gid, "county", data[0]["name"], "Sheriff and city police together", gid.split(":")[1] + "-county", data, sql, None)

    counts = CITIES + "SELECT {} FROM cities c JOIN runs a ON a.id = c.id AND a.year = c.start JOIN runs b ON b.id = c.id AND b.year = 2025"
    down = counts.format("SUM(b.property / b.residents < a.property / a.residents)")
    everyone = counts.format("COUNT(*)")
    share = RETURNS + "SELECT 100 * SUM(residents) / (SELECT value FROM figures WHERE government_id = 'wa' AND measure_id = " \
        "'population' AND period = '2025') FROM fixed WHERE year = 2025"
    counted = {
        "cities_down": db.figure(down, SMALLEST, unit="count", period="2019 to 2025", source_id="crime"),
        "cities_all": db.figure(everyone, SMALLEST, unit="count", period="2019 to 2025", source_id="crime"),
    }
    assert counted["cities_all"].value == len(moves) and counted["cities_down"].value == sum(m < 0 for m in moves)
    covered = db.value(share)
    def block(kind, question, start, note):
        return Places(
            question=question, sentence="", start=start, rows=[r for r in rows if r.kind == kind],
            chart={
                "kind": "lines", "unit": "count", "noun": "Year", "title": "Property crimes reported for every 1,000 residents of {place}",
                "source_ids": ["crime"], "periods": years, "note": note,
                "others": [{"name": "Washington", "values": [round(s["rate"], 1) for s in state]}],
            })

    statewide = f"Washington's line covers the {state[-1]['agencies']} police agencies that reported every month since 2019. They serve " \
                f"{covered:.0f}% of residents. This is the newer police count, so it differs a little from the FBI's."
    return {
        "crime-near-me": block("city", "Is crime going up in {place}?", "spokane",
                               statewide + " Cities with big stores have more visitors than residents, so their rates look high."),
        "crime-in-my-county": block("county", "And in {place} as a whole?", "spokane-county",
                                    "The sheriff and city police together, and some campus and tribal police. These are the same agencies in every year, and "
                                    "they covered at least nine in ten county residents in 2025. Departments that cross county lines may be missing."),
    }, counted
