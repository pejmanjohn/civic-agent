"""City traffic cameras: what they bring in, who is paid, whether drivers slow down, and what is known about crashes.

Cameras here are fixed city cameras, and tickets are the ones they sent in 2025, both by the state's first report on them. The money
reports used here also cover 2025 and are not final. They do not list camera money by itself, so the chart of cities counts traffic
and parking fines of every kind. Fewer tickets at a camera shows fewer drivers caught there. It never stands for slower driving or
fewer crashes. The page does not say what any city was after.
"""

from engine.answers import AnswerError, Chart, Database, Figure, PageData, PlaceRow, Places, Point, Series

YEAR, FIRST = "2025", "2013"
SMALLEST = 2_500
TICKET_LINES = ("Traffic infractions", "Parking and red-light cameras", "Criminal traffic fines")
PARK, KENMORE, MUKILTEO, SEATTLE, LYNNWOOD = ("wa/" + c for c in ("lake-forest-park", "kenmore", "mukilteo", "seattle", "lynnwood"))
NEW_PARK = "Two cameras that run day and night"

ONE = "(SELECT value FROM figures WHERE government_id = '{2}' AND measure_id = '{0}' AND category = '{3}' AND period = '{1}')"
# Money from tickets of every kind and everything a city or county took in, for places that reported both.
MONEY = f"""
    WITH money AS (
        SELECT g.id, g.name, g.kind, REPLACE(f.period, 'FY', '') AS year,
               SUM(f.value * (f.measure_id = 'wa/spending-local-accounts/local_fines')) AS tickets, SUM(f.value * (f.measure_id = 'wa/spending-cities-and-counties/sao_revenue')) AS taken_in
        FROM figures f JOIN governments g ON g.id = f.government_id
        WHERE g.kind IN ('city', 'county') AND ((f.measure_id = 'wa/spending-local-accounts/local_fines' AND f.category IN {TICKET_LINES}) OR (f.measure_id = 'wa/spending-cities-and-counties/sao_revenue' AND f.category <> ''))
        GROUP BY g.id, year
    )
"""
CITIES = MONEY + f"""
    SELECT g.id, g.name, g.county, n.value AS residents, c.value AS cameras, t.value AS sent,
           CASE WHEN m.taken_in > 0 THEN 100 * m.tickets / m.taken_in END AS cents
    FROM governments g JOIN figures n ON n.government_id = g.id AND n.measure_id = 'wa/about-population/population' AND n.category = '' AND n.period = '{YEAR}'
    LEFT JOIN figures c ON c.government_id = g.id AND c.measure_id = 'wa/services-traffic-cameras/traffic_cameras' AND c.category = '' AND c.period = '{YEAR}'
    LEFT JOIN figures t ON t.government_id = g.id AND t.measure_id = 'wa/services-traffic-cameras/camera_tickets' AND t.category = '' AND t.period = '{YEAR}'
    LEFT JOIN money m ON m.id = g.id AND m.year = '{YEAR}'
    WHERE g.kind = 'city' AND n.value >= ? ORDER BY g.name
"""


def one(measure: str, year: str = YEAR, place: str = "wa", category: str = "") -> str:
    return ONE.format(measure, year, place, category)


def build(db: Database) -> PageData:
    eight = lambda year: one("wa/seattle/services/first_school_camera_tickets", year, SEATTLE)
    cents = lambda city, year=YEAR: MONEY + f"SELECT 100 * tickets / taken_in FROM money WHERE id = '{city}' AND year = '{year}'"
    share = lambda year: MONEY + f"SELECT 100 * SUM(tickets) / SUM(taken_in) FROM money WHERE year = '{year}'"
    test = lambda n: "SELECT " + one("wa/services-city-cameras/red_light_test", "2007", SEATTLE, n)
    # The state calls these a rough estimate, so they are shown to the nearest thousand dollars.
    rough = lambda n: f"1000 * ROUND({one('wa/services-traffic-cameras/camera_money', category=n)} / 1000)"
    review = lambda n: one("wa/services-traffic-cameras/camera_reviews", YEAR, category=n)
    month = lambda n: one("wa/seattle/services/first_school_camera_tickets_month", "2021", SEATTLE, n)
    said, state, filed = "wa/services-city-cameras", "wa/services-traffic-cameras", "wa/spending-cities-and-counties"

    figures = {}
    for key, unit, period, source, sql in [
        # The average camera.
        ("collected", "usd", YEAR, state, "SELECT " + rough("Collected")),
        ("cost", "usd", YEAR, state, "SELECT " + rough("Cost")),
        ("left", "usd", YEAR, state, f"SELECT {rough('Collected')} - {rough('Cost')}"),
        ("measured", "count", YEAR, state, "SELECT 228"),
        ("sixteen", "count", YEAR, state, "SELECT 16"),
        # How many.
        ("in_use", "count", "December 31, 2025", state, "SELECT " + one("wa/services-traffic-cameras/traffic_cameras")),
        ("cameras", "count", YEAR, state, "SELECT " + one("wa/services-traffic-cameras/camera_tickets")),
        ("camera_cities", "count", YEAR, state, "SELECT COUNT(*) FROM figures WHERE measure_id = 'wa/services-traffic-cameras/camera_program_start'"),
        # The state's survey for 2019 leaves out Edgewood, whose own page shows tickets that year.
        ("cities_2019", "count", "2019", said, f"SELECT {one('wa/services-city-cameras/cities_using_cameras', '2019')} + ({one('wa/services-city-cameras/camera_city_tickets', '2019', 'wa/edgewood')} > 0)"),
        ("eight_down", "percent", "2013 to 2025", "wa/seattle/services", f"SELECT 100 * (1 - {eight(YEAR)} / {eight(FIRST)})"),
        # If you got one.
        ("cap", "usd", "2026", said, "SELECT " + one("wa/services-city-cameras/camera_fine_cap", "2026")),
        ("cap_school", "usd", "2026", said, "SELECT " + one("wa/services-city-cameras/camera_fine_cap", "2026", category="School zones")),
        ("turned", "count", YEAR, state, f"SELECT 1 / (1 - ({review('Tickets sent')} + {review('Warnings sent')}) / {review('Sent to cities to check')})"),
        # Where the money goes.
        ("pasco", "count", YEAR, said, "SELECT " + one("wa/services-city-cameras/camera_cost_share", YEAR, "wa/pasco")),
        ("seattle_cost", "count", YEAR, said, "SELECT " + one("wa/services-city-cameras/camera_cost_share", YEAR, SEATTLE)),
        # Who counts on it.
        ("park_cents", "count", YEAR, filed, cents(PARK)),
        ("park_before", "count", "2024", filed, cents(PARK, "2024")),
        ("ken_now", "count", YEAR, filed, cents(KENMORE)),
        ("ken_before", "count", "2024", filed, cents(KENMORE, "2024")),
        ("park_plan", "usd", "2025 and 2026", said, "SELECT " + one("wa/services-city-cameras/camera_budget", "2025-26", PARK, NEW_PARK)),
        ("park_speed", "count", YEAR, state, "SELECT " + one("wa/services-traffic-cameras/camera_tickets", YEAR, PARK, "Speed cameras")),
        ("smallest", "count", YEAR, "wa/about-population", f"SELECT {SMALLEST}"),
        # The company.
        ("lyn_fee", "usd", "2026", said, "SELECT " + one("wa/services-city-cameras/camera_fee_month", "2026", LYNNWOOD)),
        ("lyn_extra", "usd", "2026", said, "SELECT " + one("wa/services-city-cameras/camera_fee_ticket", "2026", LYNNWOOD, "Over 800 tickets in a month")),
        ("sign_days", "count", "2026", said, "SELECT " + one("wa/services-city-cameras/camera_sign_days", "2026")),
        # Speed.
        ("ken_drop", "percent", "late 2024", said, "SELECT " + one("wa/services-city-cameras/camera_speeding_drop", "2024", KENMORE)),
        ("april_back", "count", "April 2021", "wa/seattle/services", "SELECT " + month("April")),
        ("april_usual", "count", "April, 2018 and 2019", "wa/seattle/services", "SELECT " + month("April, usual")),
        ("seattle_same", "percent", "2023", said, "SELECT " + one("wa/services-city-cameras/camera_one_ticket_share", "2023", SEATTLE, "Same location")),
        ("seattle_other", "percent", "2023", said, "SELECT " + one("wa/services-city-cameras/camera_one_ticket_share", "2023", SEATTLE)),
        # Crashes.
        ("hurt_before", "count", "2002 to 2006", said, test("People hurt, with cameras, before")),
        ("hurt_after", "count", "July 2006 to July 2007", said, test("People hurt, with cameras, after")),
        ("other_before", "count", "2002 to 2006", said, test("People hurt, no cameras, before")),
        ("other_after", "count", "July 2006 to July 2007", said, test("People hurt, no cameras, after")),
        # Who gets them.
        ("muk_local", "percent", YEAR, said, "SELECT " + one("wa/services-city-cameras/camera_tickets_local_share", YEAR, MUKILTEO)),
        ("both_local", "percent", YEAR, said, "SELECT " + one("wa/services-city-cameras/camera_tickets_local_share", YEAR, "wa/bothell")),
        # The state's own.
        ("wz", "count", "January to October 2026", said, "SELECT " + one("wa/services-city-cameras/work_zone_tickets", "2026")),
        ("wz_free", "count", "January to October 2026", said, "SELECT " + one("wa/services-city-cameras/work_zone_tickets", "2026", category="No fine")),
    ]:
        figures[key] = db.figure(sql, unit=unit, period=period, source_id=source, status="provisional" if source == filed and period == YEAR else "final")
    value = {key: figure.value for key, figure in figures.items()}

    def stop_unless(true, words):
        if not true:
            raise AnswerError(words)

    # The words on the page rest on these.
    years = {r["period"]: r["value"] for r in db.rows("SELECT period, value FROM figures WHERE government_id = ? AND measure_id = 'wa/seattle/services/first_school_camera_tickets' AND category = '' ORDER BY period", SEATTLE)}
    off = {"2020", "2021"}
    stop_unless(list(years) == [str(y) for y in range(2013, 2026)], "a year of the Seattle cameras is missing")
    stop_unless(years["2013"] > years["2014"] > years["2015"] > years["2016"] and years["2016"] < 0.4 * years["2013"], "tickets no longer fell by more than half in the first three years")
    stop_unless(years["2021"] > years["2022"] > years["2023"] > years["2024"] > years["2025"], "tickets no longer fell every year after the cameras came back on")
    stop_unless(min(years[y] for y in years if y not in off) == years[YEAR], "2025 is no longer the lowest full year")
    exact = db.value(f"SELECT {one('wa/services-traffic-cameras/camera_money', category='Collected')} - {one('wa/services-traffic-cameras/camera_money', category='Cost')}")
    stop_unless(value["cost"] < value["collected"] and abs(exact - value["left"]) < 500, "the rounded amounts no longer match what the average camera had left")
    stop_unless(abs(db.value(test("Crashes, with cameras, after")) - db.value(test("Crashes, with cameras, before"))) < 1, "crashes at Seattle's first camera intersections did more than barely change")
    stop_unless(max(db.value(share("2024")), db.value(share(YEAR))) < 0.5, "tickets are no longer less than half a cent of every dollar")
    stop_unless(2.7 < value["april_back"] / value["april_usual"] < 3, "April 2021 is no longer almost three times the usual")
    stop_unless(value["park_speed"] / 2 > 5 * value["cameras"] / value["in_use"], "Lake Forest Park's two cameras no longer send many times what a typical camera does")
    stop_unless(db.value("SELECT " + one("wa/services-city-cameras/camera_budget_later", "2027-28", PARK, NEW_PARK)) == db.value("SELECT " + one("wa/services-city-cameras/camera_budget_later", "2029-30", PARK, NEW_PARK)) == value["park_plan"], "Lake Forest Park no longer expects the same amount through 2030")
    stop_unless(12 * value["lyn_fee"] < 0.7 * value["cost"] and 48_000 < 12 * value["lyn_fee"] < 51_000, "Lynnwood's price is no longer about $50,000 a year for each camera")

    places = db.rows(CITIES, SMALLEST)
    top = sorted((r for r in places if r["cents"]), key=lambda r: -r["cents"])[:10]
    stop_unless(top[0]["id"] == PARK and top[1]["id"] == KENMORE and [r["name"] for r in top if not r["cameras"]] == ["Fircrest"], "the ten cities that lean most on tickets have changed")
    sent = db.rows("SELECT g.id, g.name, f.value FROM figures f JOIN governments g ON g.id = f.government_id WHERE f.measure_id = 'wa/services-traffic-cameras/camera_tickets' AND f.category = '' AND g.kind = 'city' ORDER BY f.value DESC LIMIT 10")
    stop_unless(sent[0]["id"] == SEATTLE and {PARK, KENMORE} <= {r["id"] for r in sent[:6]}, "the cities that sent the most camera tickets have changed")

    red, school = (db.value(f"SELECT SUM(value) FROM figures WHERE government_id = 'wa' AND measure_id = 'wa/services-traffic-cameras/cameras_by_place' AND category LIKE '{kind}%'") for kind in ("Red lights", "School zones"))
    stop_unless(red > value["in_use"] / 2 and school > 0.8 * (value["in_use"] - red), "more than half of the cameras no longer watch red lights, with most of the rest in school zones")

    charts = {
        "eight": Chart("columns", "Tickets from the first eight school zone cameras in Seattle", "count",
                       [Series("Tickets", [Point(y, n, partial=y in off, highlight=y == YEAR, note="so is 2021. The cameras were off for part of both years." if y == "2020" else "") for y, n in years.items()])],
                       ["wa/seattle/services"], noun="Year", note="The same eight cameras every year, at four schools."),
        "dollar": Chart("steps", "The average traffic camera in 2025, by the state's estimate", "usd",
                        [Series("Dollars", [Point("Fines collected", value["collected"]), Point("Cost to run it", -value["cost"]), Point("Left for the city", value["left"], highlight=True)])], [state],
                        note="Averages for {measured} cameras in the {sixteen} cities that ran all of their cameras all year and reported every cost."),
        "lean": Chart("bars", "Cents of every dollar a city took in that came from traffic and parking fines, 2025", "count",
                      [Series("Cents", [Point(r["name"], round(r["cents"], 1), highlight=r["id"] == PARK, link="/wa/" + r["id"].rsplit("/", 1)[-1]) for r in top])],
                      ["wa/spending-local-accounts", filed], suffix="\u00a2",
                      note="The ten highest cities with at least {smallest} people, from reports that aren't final yet. Counts fines from cameras, police and parking, including criminal ones such as for drunk driving. What a city took in is everything, including taxes, grants and utility bills."),
        "camera_cities": Chart("bars", "Cities whose cameras sent the most tickets in 2025", "count",
                               [Series("Camera tickets", [Point(r["name"], r["value"], highlight=r["id"] == SEATTLE, link="/wa/" + r["id"].rsplit("/", 1)[-1]) for r in sent])], [state]),
    }
    return PageData(topic="places", figures=figures, charts=charts, places={"cameras-near-me": near_me(places, db.value(share(YEAR)))})


# What the state report says about cities that were starting or had stopped.
CHANGING = {"wa/moses-lake": "Its cameras were turned off in July 2025.",
            **{f"wa/{c}": "The state says it was getting ready to start using them." for c in ("redmond", "woodinville", "pacific", "orting")}}


def near_me(places: list[dict], everywhere: float) -> Places:
    highest = max((r for r in places if r["cents"]), key=lambda r: r["cents"])
    rows = []
    for r in places:
        figure = lambda n, source: Figure(n, "count", YEAR, source, " ".join(CITIES.split()), (SMALLEST,))
        own = {}
        if r["cameras"]:
            own["cameras"], own["sent"] = figure(r["cameras"], "wa/services-traffic-cameras"), figure(r["sent"], "wa/services-traffic-cameras")
            say = "Yes. The state counted **{cameras}** at the end of 2025, and they sent out {sent} tickets that year."
        else:
            say = "**The state counted none** at the end of 2025."
        if r["id"] in CHANGING:
            say += " " + CHANGING[r["id"]]
        bars = []
        if r["cents"] is None:
            say += " It isn't in the 2025 money reports we have, so we can't say how much it got from fines."
        else:
            if r["cents"] < 0.95:
                amount = "less than one cent"
            else:
                own["cents"] = figure(r["cents"], "wa/spending-cities-and-counties")
                amount = "about {cents} cent" + ("" if round(r["cents"]) == 1 else "s")
            say += f" Traffic and parking fines of every kind brought in {amount} of every dollar the city took in."
            bars.append(Point(r["name"], round(r["cents"], 1), highlight=True))
        bars.append(Point("All cities and counties", round(everywhere, 1)))
        if r["id"] != highest["id"]:
            bars.append(Point(f"The highest, {highest['name']}", round(highest["cents"], 1)))
        slug, county = r["id"].rsplit("/", 1)[-1], r["county"].split(", ")
        rows.append(PlaceRow(id=slug, kind="city", name=r["name"], sub=" and ".join(county) + (" counties" if len(county) > 1 else " County"),
                             county=county[0].lower().replace(" ", "-") + "-county", figures=own, link=f"/wa/{slug}", bars=bars, say=say))
    return Places(question="Does {place} have traffic cameras?", sentence="", start="spokane",
                  chart={"kind": "bars", "unit": "count", "suffix": "\u00a2", "series_name": "Cents", "title": "Cents of every dollar from traffic and parking fines, 2025",
                         "source_ids": ["wa/services-traffic-cameras", "wa/spending-local-accounts", "wa/spending-cities-and-counties"], "note": "From 2025 reports that aren't final yet. Counts fines from cameras, police and parking, before any costs."}, rows=rows)
