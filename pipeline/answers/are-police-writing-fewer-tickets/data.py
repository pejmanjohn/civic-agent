"""Traffic tickets from officers and from cameras: how many, why the number moved, and where the money goes.

The page compares 2015 with 2025. King County District Court left the state's court reports in 2020. Its own reports fill in
every year but 2023 and 2024, which are marked as incomplete and never compared. Camera tickets are filed as parking tickets,
so they are not in the officers' numbers. Money uses 2024, because the 2025 reports are not final. Deaths are shown on their
own, and the page never says that fewer tickets caused them.
"""

from answers import AnswerError, Chart, Database, Figure, PageData, PlaceRow, Places, Point, Series

FIRST, LAST, LOW = "2015", "2025", "2022"
MONEY_YEAR = "2024"
SMALLEST = 2_500
FEW = 50  # Below this many tickets in 2015, a change is not worth giving.
JOBS = 683
TICKET_LINES = ("Traffic infractions", "Parking and red-light cameras", "Criminal traffic fines")
CITY, STATE = "City police", "Troopers, sheriffs and other state and county officers"

ONE = "(SELECT value FROM figures WHERE government_id = '{2}' AND measure_id = '{0}' AND category = '{3}' AND period = '{1}')"
# Ticket money and everything a city or county took in, for places that reported both.
MONEY = f"""
    WITH money AS (
        SELECT g.id, g.name, g.kind, REPLACE(f.period, 'FY', '') AS year,
               SUM(f.value * (f.measure_id = 'local_fines')) AS tickets, SUM(f.value * (f.measure_id = 'sao_revenue')) AS taken_in
        FROM figures f JOIN governments g ON g.id = f.government_id
        WHERE g.kind IN ('city', 'county') AND ((f.measure_id = 'local_fines' AND f.category IN {TICKET_LINES}) OR (f.measure_id = 'sao_revenue' AND f.category <> ''))
        GROUP BY g.id, year
    )
"""
CITIES = f"""
    SELECT g.id, g.name, g.county, n.value AS residents, a.value AS before, b.value AS now, c.value AS cameras
    FROM governments g JOIN figures n ON n.government_id = g.id AND n.measure_id = 'population' AND n.category = '' AND n.period = '{LAST}'
    LEFT JOIN figures a ON a.government_id = g.id AND a.measure_id = 'city_tickets_filed' AND a.period = '{FIRST}'
    LEFT JOIN figures b ON b.government_id = g.id AND b.measure_id = 'city_tickets_filed' AND b.period = '{LAST}'
    LEFT JOIN figures c ON c.government_id = g.id AND c.measure_id = 'camera_tickets' AND c.category = '' AND c.period = '{LAST}'
    WHERE g.kind = 'city' AND n.value >= ? AND (b.value > 0 OR c.value > 0) ORDER BY g.name
"""


def one(measure: str, year: str, place: str = "wa", category: str = "") -> str:
    return ONE.format(measure, year, place, category)


def build(db: Database) -> PageData:
    filed = lambda year: one("tickets_filed", year)
    fell = lambda new, old: f"SELECT 100 * (1 - {new} / {old})"
    officer = lambda who, year: one("tickets_filed_by_officer", year, category=who)
    rate = lambda group: f"SELECT 1000 * {one('trooper_tickets_by_group', LAST, category=group)} / {one('residents_15_up', LAST, category=group)}"
    other_kinds = lambda year: f"({one('safety_tickets', year)} - {one('speeding_tickets', year)})"
    inflation = lambda year: f"(SELECT value FROM figures WHERE government_id = 'wa' AND measure_id = 'cpi_us' AND category = '' AND period_type = 'calendar_year' AND period = '{year}')"
    tickets_in = lambda year: f"(SELECT SUM(tickets) FROM money WHERE year = '{year}')"
    leaning = lambda city: MONEY + f"SELECT 100 * tickets / taken_in FROM money WHERE id = '{city}' AND year = '{MONEY_YEAR}'"
    local = lambda year: f"(SELECT SUM(f.value) FROM figures f JOIN governments g ON g.id = f.government_id WHERE f.measure_id = 'police_officers' AND g.kind IN ('city', 'county') AND f.period = '{year}')"
    span = f"{FIRST} to {LAST}"

    figures = {}
    for key, unit, period, source, sql in [
        ("now", "count", LAST, "court_tickets", "SELECT " + filed(LAST)),
        ("then", "count", FIRST, "court_tickets", "SELECT " + filed(FIRST)),
        ("down", "percent", span, "court_tickets", fell(filed(LAST), filed(FIRST))),
        ("low", "count", LOW, "court_tickets", "SELECT " + filed(LOW)),
        ("back", "percent", f"{LOW} to {LAST}", "court_tickets", f"SELECT 100 * ({filed(LAST)} / {filed(LOW)} - 1)"),
        ("king_court", "count", LAST, "court_tickets", "SELECT " + one("tickets_filed", LAST, category="King County District Court")),
        ("contract", "count", LAST, "court_tickets", "SELECT 13"),
        ("king_part", "percent", "2015 to 2019", "traffic_safety", f"SELECT 100 * ({one('traffic_infractions', FIRST, 'county:king')} - {one('traffic_infractions', '2019', 'county:king')}) / ({filed(FIRST)} - {filed('2019')})"),
        ("in_2010", "count", "2010", "traffic_safety", "SELECT " + one("traffic_infractions", "2010")),
        # What they are for.
        ("speeding", "count", "2024", "state_patrol_traffic", "SELECT " + one("speeding_tickets", "2024")),
        ("speeding_down", "percent", "2019 to 2024", "state_patrol_traffic", fell(one("speeding_tickets", "2024"), one("speeding_tickets", "2019"))),
        ("speeding_share", "percent", "2024", "state_patrol_traffic", f"SELECT 100 * {one('speeding_tickets', '2024')} / {one('safety_tickets', '2024')}"),
        ("others_down", "percent", "2019 to 2024", "state_patrol_traffic", fell(other_kinds("2024"), other_kinds("2019"))),
        # Who writes them.
        ("trooper_low", "count", LOW, "state_patrol_traffic", "SELECT " + one("trooper_tickets", LOW)),
        ("trooper_2024", "count", "2024", "state_patrol_traffic", "SELECT " + one("trooper_tickets", "2024")),
        ("city_down", "percent", span, "court_tickets", fell(officer(CITY, LAST), officer(CITY, FIRST))),
        ("state_down", "percent", span, "court_tickets", fell(officer(STATE, LAST), officer(STATE, FIRST))),
        # Why.
        ("stops_low", "count", LOW, "state_patrol_traffic", "SELECT " + one("trooper_contacts", LOW)),
        ("stops_down", "percent", "2019 to 2022", "state_patrol_traffic", fell(one("trooper_contacts", LOW), one("trooper_contacts", "2019"))),
        ("empty_low", "count", "October 2022", "state_patrol_traffic", f"SELECT {JOBS} - {one('trooper_jobs_filled', LOW)}"),
        ("empty_2020", "count", "October 2020", "state_patrol_traffic", f"SELECT {JOBS} - {one('trooper_jobs_filled', '2020')}"),
        ("empty_now", "count", "July to September 2026", "state_patrol_traffic", f"SELECT {JOBS} - {one('trooper_jobs_filled', '2026')}"),
        ("seattle_then", "count", FIRST, "court_tickets", "SELECT " + one("city_tickets_filed", FIRST, "city:seattle")),
        ("seattle_now", "count", LAST, "court_tickets", "SELECT " + one("city_tickets_filed", LAST, "city:seattle")),
        ("local_then", "count", FIRST, "crime", "SELECT " + local(FIRST)),
        ("local_low", "count", LOW, "crime", "SELECT " + local(LOW)),
        ("city_back", "percent", f"{LOW} to {LAST}", "court_tickets", f"SELECT 100 * ({officer(CITY, LAST)} / {officer(CITY, LOW)} - 1)"),
        # Cameras.
        ("cameras", "count", LAST, "traffic_cameras", "SELECT " + one("camera_tickets", LAST)),
        ("in_use", "count", "December 31, 2025", "traffic_cameras", "SELECT " + one("traffic_cameras", LAST)),
        ("new_cameras", "count", LAST, "traffic_cameras", "SELECT " + one("traffic_cameras", LAST, category="New in 2025")),
        ("camera_cities", "count", LAST, "traffic_cameras", "SELECT COUNT(*) FROM figures WHERE measure_id = 'camera_program_start'"),
        ("newer_cities", "count", "2019 to 2025", "traffic_cameras", "SELECT COUNT(*) FROM figures WHERE measure_id = 'camera_program_start' AND value >= 2019"),
        ("seattle_cameras", "count", LAST, "traffic_cameras", "SELECT " + one("traffic_cameras", LAST, "city:seattle")),
        ("park_sent", "count", LAST, "traffic_cameras", "SELECT " + one("camera_tickets", LAST, "city:lake-forest-park")),
        ("park_people", "count", LAST, "ofm_population", "SELECT " + one("population", LAST, "city:lake-forest-park")),
        ("park_speed", "count", LAST, "traffic_cameras", "SELECT " + one("camera_tickets", LAST, "city:lake-forest-park", "Speed cameras")),
        ("sixteen", "count", LAST, "traffic_cameras", "SELECT 16"),
        ("camera_in", "usd", LAST, "traffic_cameras", "SELECT " + one("camera_money", LAST, category="Collected")),
        ("camera_cost", "usd", LAST, "traffic_cameras", "SELECT " + one("camera_money", LAST, category="Cost")),
        # Money.
        ("ticket_money", "usd", MONEY_YEAR, "local_account_detail", MONEY + "SELECT " + tickets_in(MONEY_YEAR)),
        ("ticket_share", "percent", MONEY_YEAR, "sao_filings", MONEY + f"SELECT 100 * SUM(tickets) / SUM(taken_in) FROM money WHERE year = '{MONEY_YEAR}'"),
        ("money_down", "percent", "2015 to 2024", "prices_and_incomes",
         MONEY + f"SELECT 100 * (1 - {tickets_in(MONEY_YEAR)} / {tickets_in(FIRST)} * {inflation(FIRST)} / {inflation(MONEY_YEAR)})"),
        ("park_cents", "count", MONEY_YEAR, "sao_filings", leaning("city:lake-forest-park")),
        ("fife_cents", "count", MONEY_YEAR, "sao_filings", leaning("city:fife")),
        # Who gets them.
        ("black", "count", LAST, "state_patrol_traffic", rate("Black")),
        ("white", "count", LAST, "state_patrol_traffic", rate("White")),
        ("other_group", "count", LAST, "state_patrol_traffic", "SELECT " + one("trooper_tickets_by_group", LAST, category="Other")),
        # Cities.
        ("compared", "count", span, "court_tickets", f"SELECT COUNT(*) FROM ({CITIES.replace('?', str(SMALLEST))}) WHERE before >= {FEW} AND now > 0"),
        ("fewer", "count", span, "court_tickets", f"SELECT COUNT(*) FROM ({CITIES.replace('?', str(SMALLEST))}) WHERE before >= {FEW} AND now > 0 AND now < before"),
        ("smallest", "count", LAST, "ofm_population", f"SELECT {SMALLEST}"),
        # Deaths.
        ("deaths_then", "count", FIRST, "traffic_safety", "SELECT " + one("traffic_deaths", FIRST)),
        ("deaths_top", "count", "2023", "traffic_safety", "SELECT " + one("traffic_deaths", "2023")),
        ("deaths_now", "count", LAST, "traffic_safety", "SELECT " + one("traffic_deaths", LAST)),
    ]:
        figures[key] = db.figure(sql, unit=unit, period=period, source_id=source)
    value = {key: figure.value for key, figure in figures.items()}

    def stop_unless(true, words):
        if not true:
            raise AnswerError(words)

    # The words below rest on these.
    years = {r["period"]: r for r in db.rows("SELECT period, value, status FROM figures WHERE measure_id = 'tickets_filed' AND category = '' ORDER BY period")}
    whole = {y: r["value"] for y, r in years.items() if r["status"] == "final"}
    stop_unless(set(years) - set(whole) == {"2023", "2024"}, "a different set of years is missing King County District Court")
    stop_unless(min(whole, key=whole.get) == LOW and whole["2019"] > whole["2020"] > whole["2021"] > whole[LOW], "2020 to 2022 is no longer one long fall to the lowest year")
    stop_unless(0.47 < value["low"] / value["then"] < 0.52, "2022 is no longer about half of 2015")
    stop_unless(value["cameras"] > value["now"], "cameras no longer send out more tickets than officers write")
    stop_unless(value["trooper_low"] / value["low"] > 0.33, "troopers no longer write a big part of the tickets")
    stop_unless(0.98 < value["local_low"] / value["local_then"] < 1.03, "cities and counties no longer had about as many officers in 2022 as in 2015")
    stop_unless(value["king_part"] > 50, "King County is no longer more than half of the fall from 2015 to 2019")
    stop_unless(3 < value["speeding_share"] / (100 - value["speeding_share"]) < 3.3, "speeding is no longer about three times the other three kinds")
    stop_unless(value["ticket_share"] < 0.5, "ticket money is no longer less than half a cent of every dollar")
    stop_unless(1.9 < value["black"] / value["white"] < 2.2, "the rate for Black drivers is no longer about twice the rate for white drivers")
    top = db.rows(MONEY + f"SELECT id, name, 100 * tickets / taken_in AS cents FROM money WHERE year = '{MONEY_YEAR}' AND kind = 'city' AND taken_in > 0 ORDER BY cents DESC LIMIT 10")
    with_cameras = {r["id"] for r in db.rows("SELECT government_id AS id FROM figures WHERE measure_id = 'camera_program_start'")}
    stop_unless({r["id"] for r in top} <= with_cameras and top[0]["id"] == "city:lake-forest-park", "the ten cities that lean most on ticket money no longer all have cameras")
    sent = db.rows("SELECT g.id, g.name, f.value, n.value AS residents FROM figures f JOIN governments g ON g.id = f.government_id JOIN figures n ON n.government_id = g.id AND n.measure_id = 'population' "
                   f"AND n.category = '' AND n.period = '{LAST}' WHERE f.measure_id = 'camera_tickets' AND f.category = '' AND g.kind = 'city' ORDER BY f.value DESC")
    stop_unless(sent[0]["id"] == "city:seattle" and max(sent, key=lambda r: r["value"] / r["residents"])["id"] == "city:lake-forest-park", "Seattle or Lake Forest Park no longer leads")
    # If a court began to file camera tickets as traffic tickets, a camera city's officers would seem to write a flood of them.
    mixed = db.rows(CITIES, 0)
    stop_unless(not [r["id"] for r in mixed if r["cameras"] and r["now"] and r["now"] > 0.6 * r["cameras"] and r["before"] and r["now"] > 3 * r["before"]], "a city's camera tickets may be in its traffic count")

    kinds = [("Running a red light", "Red-light cameras"), ("Speeding in a school zone", "School zone cameras"), ("Other speeding", "Speed cameras"),
             ("Driving in a bus lane or blocking an intersection", "Bus lane and intersection cameras")]
    of_cameras = {label: db.value("SELECT " + one("camera_tickets", LAST, category=name)) for label, name in kinds}
    stop_unless(sum(of_cameras.values()) == value["cameras"], "camera tickets do not add up by kind")
    groups = sorted(((g, db.value(rate(g))) for g in ("White", "Black", "Native", "Asian", "Pacific Islander", "Hispanic")), key=lambda x: -x[1])

    charts = {
        "tickets": Chart("columns", "Traffic tickets that officers filed in court", "count",
                         [Series("Tickets", [Point(y, r["value"], partial=r["status"] == "partial", highlight=y == LAST, note="so is 2024. Some courts are missing." if y == "2023" else "") for y, r in years.items()])], ["court_tickets"], noun="Year",
                         note="City police, sheriffs and state troopers. Leaves out warnings, parking, crimes and camera tickets."),
        "sent": Chart("bars", "Where drivers' tickets came from in 2025", "count",
                      [Series("Tickets", [Point("From officers", value["now"])] + [Point(label, n, highlight=True, part_of="From cameras") for label, n in of_cameras.items()])],
                      ["traffic_cameras", "court_tickets"], note="Officers are city police, sheriffs and state troopers. Cameras are the ones cities run."),
        "camera_cities": Chart("bars", "Cities whose cameras sent the most tickets in 2025", "count",
                               [Series("Camera tickets", [Point(r["name"], r["value"], highlight=r["id"] == "city:lake-forest-park", link="/places/" + r["id"].split(":")[1]) for r in sent[:10]])],
                               ["traffic_cameras"]),
        "lean": Chart("bars", "Cents of every dollar a city took in that came from tickets, 2024", "count",
                      [Series("Cents", [Point(r["name"], round(r["cents"], 1), highlight=r["id"] == "city:lake-forest-park", link="/places/" + r["id"].split(":")[1]) for r in top])],
                      ["local_account_detail", "sao_filings"], suffix="\u00a2", note="The ten highest cities. Tickets from officers, cameras and parking. What a city took in is everything, including taxes, grants and utility bills."),
        "groups": Chart("bars", "Tickets and arrests by state troopers in 2025, for every 1,000 residents of each group", "count",
                        [Series("Tickets", [Point(g, n, highlight=g == "Black") for g, n in groups])], ["state_patrol_traffic"],
                        note="Residents age 15 and up. The patrol's records don't separate tickets from arrests. Another {other_group}, for people the trooper listed as Other, aren't shown."),
    }
    return PageData(topic="places", figures=figures, charts=charts, places={"tickets-near-me": places(db)})


def places(db: Database) -> Places:
    rows = []
    for r in db.rows(CITIES, SMALLEST):
        figure = lambda n, unit="count", source="court_tickets": Figure(n, unit, LAST, source, " ".join(CITIES.split()), (SMALLEST,))
        own, bars = {}, []
        if r["cameras"]:
            own["sent"] = figure(r["cameras"], source="traffic_cameras")
        if r["now"]:
            own["now"] = figure(r["now"])
            say = "**{now}** traffic tickets from its police reached court in 2025"
            if r["before"] and r["before"] >= FEW:
                ratio = r["now"] / r["before"]
                if abs(ratio - 1) < 0.015:
                    say += ", about the same as in 2015."
                elif ratio >= 2:
                    own["ratio"] = figure(ratio, "times")
                    say += ", {ratio} as many as in 2015."
                else:
                    own["moved"] = figure(100 * abs(ratio - 1), "percent")
                    say += f", {{moved}} {'more' if ratio > 1 else 'fewer'} than in 2015."
                bars.append(Point("From police, 2015", r["before"]))
            else:
                say += "."
            bars.append(Point("From police, 2025", r["now"], highlight=True))
            if r["cameras"]:
                say += " Its cameras sent out {sent}."
        else:
            say = "**{sent}** tickets came from its cameras in 2025. We can't count the ones from its police, because King County District Court doesn't publish them by city."
        if r["cameras"]:
            bars.append(Point("From cameras, 2025", r["cameras"], highlight=not r["now"]))
        slug = r["id"].split(":")[1]
        county = r["county"].split(", ")
        rows.append(PlaceRow(id=slug, kind="city", name=r["name"], sub=" and ".join(county) + (" counties" if len(county) > 1 else " County"),
                             county=county[0].lower().replace(" ", "-") + "-county", figures=own, link=f"/places/{slug}", bars=bars, say=say))
    return Places(
        question="How many traffic tickets come from {place}?", sentence="", start="spokane",
        chart={"kind": "bars", "unit": "count", "series_name": "Tickets", "title": "Traffic tickets from {place}", "source_ids": ["court_tickets", "traffic_cameras"],
               "note": "Tickets filed under the city's name. Troopers and deputies also write tickets there, and those aren't counted. A city that pays the sheriff for police is included."},
        rows=rows,
    )
