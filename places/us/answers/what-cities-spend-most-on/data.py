"""The biggest bill in each city, from the 2022 count, the newest year every government was asked.

Three groups are left out of the ranking because none is one service: "Other services" (trash, airports, inspections and
costs a city didn't sort), interest, and payments to other governments. 2017 is only used to flag a jump. In 2022 the
Census Bureau began to count payments into a government's own pension funds, so the two years can't be compared.
"""

from engine.answers import Chart, PageData, Places, Point, Series
from engine.facts import lower, when

MONEY, PEOPLE = "us/spending-governments", "us/about-population"
YEAR = "the 2022 count"
SMALLEST = 1000
LOOSE = "'Other services', 'Interest on debt', 'Payments to other governments'"
UTILITIES = "'Water and sewer', 'Electricity and gas'"

WORDS = {
    "Water and sewer": "water and sewers", "Police": "police", "Electricity and gas": "power and gas", "Roads": "roads",
    "Schools": "schools", "Parks and recreation": "parks and recreation", "Libraries": "libraries", "Fire": "fire protection",
    "Health and hospitals": "health and hospitals", "Housing": "housing", "Jails and courts": "jails and courts",
    "Public assistance": "public assistance", "Transit": "transit", "Colleges": "colleges",
}
HALL = "Running the government"
MANY = {"city": "cities", "town": "towns"}
PAY = {"Police", "Schools", "Fire", "Health and hospitals", "Jails and courts", "Colleges"}


# What Las Vegas paid the police department it shares with Clark County, from the city's audited report for the year.
SHARED_POLICE = 151_464_415


def bills(kinds="'city'", year="2022", leave_out=LOOSE):
    """Every service each place paid for, biggest first, where most of the total was reported and not filled in."""
    return f"""
    WITH spent AS (
        SELECT t.pk, t.id, t.kind, t.state, t.value AS total, r.value AS residents
        FROM f t JOIN f r ON r.pk = t.pk AND r.measure = 'about-population/population' AND r.category = '' AND r.period = '{year}'
        WHERE t.measure = 'spending-governments/spending' AND t.category = '' AND t.period = 'FY{year}' AND t.active = 1
          AND t.kind IN ({kinds}) AND t.value > 0 AND r.value >= {SMALLEST}
          AND NOT EXISTS (SELECT 1 FROM f e WHERE e.pk = t.pk AND e.measure = 'spending-governments/estimated_share'
                          AND e.category = 'Spending' AND e.period = 'FY{year}' AND e.value > 50)
    ), paid AS MATERIALIZED (
        SELECT s.pk, s.id, s.kind, s.state, s.total, s.residents, x.category AS service, x.value
        FROM spent s JOIN f x ON x.pk = s.pk AND x.measure = 'spending-governments/spending' AND x.period = 'FY{year}'
        WHERE x.category <> '' AND x.value > 0
    ), bills AS (
        SELECT *, ROW_NUMBER() OVER (PARTITION BY pk ORDER BY value DESC, service) AS place
        FROM paid WHERE service NOT IN ({leave_out})
    )"""


def middle(rows, share=0.5):
    """The value that this share of the rows is at or under."""
    return f"SELECT value FROM ({rows}) ORDER BY value LIMIT 1 OFFSET (SELECT CAST((COUNT(*) - 1) * {share} AS INTEGER) FROM ({rows}))"


# Police for each resident beside the 100 places just larger and the 100 just smaller, all within half to twice the size.
PLACES = bills("'city', 'town', 'county'").replace("WITH", "WITH RECURSIVE", 1) + f""",
    steps(step) AS (SELECT -100 UNION ALL SELECT step + 1 FROM steps WHERE step < 100),
    police AS MATERIALIZED (
        SELECT pk, kind, residents, value / residents AS each,
               ROW_NUMBER() OVER (PARTITION BY kind ORDER BY residents, pk) AS line
        FROM paid WHERE service = 'Police' AND kind <> 'county'
    ), near AS (
        SELECT a.pk, b.each, ROW_NUMBER() OVER (PARTITION BY a.pk ORDER BY b.each) AS n, COUNT(*) OVER (PARTITION BY a.pk) AS peers
        FROM police a JOIN steps JOIN police b ON b.kind = a.kind AND b.line = a.line + steps.step
        WHERE steps.step <> 0 AND b.residents BETWEEN a.residents / 2 AND a.residents * 2
    ), peer AS (SELECT pk, each FROM near WHERE n = (peers + 1) / 2 AND peers >= 30)
    SELECT one.id, one.kind, one.service, two.service AS next_service, one.value AS top, 100 * one.value / one.total AS share,
           two.value AS next, police.each AS police, peer.each AS peer,
           CASE one.id WHEN 'nv/las-vegas' THEN police.each * one.residents + {SHARED_POLICE} END AS shared,
           CASE one.id WHEN 'nv/las-vegas' THEN police.each + {SHARED_POLICE} / one.residents END AS shared_each,
           away.value AS away, unsorted.value AS unsorted,
           (SELECT value FROM f WHERE f.pk = one.pk AND measure = 'spending-governments/spending' AND period = 'FY2017'
            AND category = '{HALL}') AS hall_2017,
           (SELECT through FROM f WHERE f.pk = one.pk AND measure = 'spending-governments/spending' AND period = 'FY2022'
            AND category = '') AS closed
    FROM bills one LEFT JOIN bills two ON two.pk = one.pk AND two.place = 2
    LEFT JOIN police ON police.pk = one.pk LEFT JOIN peer ON peer.pk = one.pk
    LEFT JOIN paid away ON away.pk = one.pk AND away.service = 'Payments to other governments'
    LEFT JOIN paid unsorted ON unsorted.pk = one.pk AND unsorted.service = 'Other services'
    WHERE one.place = 1"""

STATES = bills() + """,
    counted AS (
        SELECT state, service, COUNT(*) AS n, SUM(COUNT(*)) OVER (PARTITION BY state) AS cities,
               ROW_NUMBER() OVER (PARTITION BY state ORDER BY COUNT(*) DESC, service) AS place
        FROM bills WHERE place = 1 GROUP BY state, service
    )
    SELECT one.state AS id, one.service, two.service AS next_service, one.n, one.cities, two.n AS next_n,
           100.0 * one.n / one.cities AS share, 100.0 * two.n / two.cities AS next_share
    FROM counted one LEFT JOIN counted two ON two.state = one.state AND two.place = 2 WHERE one.place = 1"""


def name(service, kind="city"):
    return f"running the {kind}" if service == HALL else WORDS[service]


def say_place(row):
    kind = row["kind"]
    if row["shared"]:
        return (f"{{place}} spent the most on **police** {lower(when(row['closed']))}: {{shared}}, or {{shared_each}} for each resident. "
                "Most of that went to a department it shares with the county, so the count doesn't list it as police. Roads came next, at {top}.")
    words = [f"{when(row['closed'])}, {{place}} spent the most on **{name(row['service'], kind)}**: {{top}}, or {{share}} of its spending."]
    half = f" Half of {MANY[kind]} its size spent more than {{peer}}." if row["peer"] else ""
    if kind == "county":
        if row["next_service"]:
            words.append(f"Next came {name(row['next_service'], kind)}, at {{next}}.")
    elif not row["police"]:
        words.append("It reported no police bill, so another government may do the policing.")
    elif row["peer"] and row["police"] < row["peer"] / 4:
        words.append(f"It spent only {{police}} a year on police for each resident, so another government may do the policing.{half}")
    else:
        words.append(f"Police cost {{police}} a year for each resident.{half}")
    if (row["away"] or 0) >= row["top"] / 2:
        words.append("It also paid {away} to other governments. We can't tell you yet what that bought, and it could change the answer.")
    elif row["service"] == HALL and row["top"] > 2 * (row["hall_2017"] or 0):
        words.append("The {top} may include pension payments for all its workers, so something else could really come first. We can't tell you yet.")
    elif (row["unsorted"] or 0) > row["top"]:
        words.append(f"Another {{unsorted}} is in a group called \"other.\" We can't tell you yet what that bought.")
    elif row["police"] and row["peer"] and row["police"] > 4 * row["peer"]:
        words.append("We can't tell you yet why its police bill is so far from the others.")
    elif row["service"] in ("Water and sewer", "Electricity and gas"):
        words.append("We can't tell you yet how much of the {top} its customers covered in their bills.")
    elif row["service"] in PAY:
        words.append("We can't tell you yet how much of the {top} went to salaries and benefits.")
    else:
        words.append("We can't tell you yet if the {top} was one big project or an ordinary year.")
    return " ".join(words)


def say_state(row):
    first, second = name(row["service"]), row["next_service"] and name(row["next_service"])
    if row["cities"] == 1:
        return f"Only one {{place}} city is in this count. Its biggest bill is **{first}**."
    if row["n"] == row["cities"]:
        return f"All {{cities}} {{place}} cities in this count spend the most on **{first}**."
    if row["n"] == row["next_n"]:
        return f"Of the {{cities}} {{place}} cities in this count, {{n}} spend the most on **{first}** and {{n}} on **{second}**."
    if row["cities"] < 20:
        return f"Of the {{cities}} {{place}} cities in this count, {{n}} spend the most on **{first}**."
    then = f" Next is {second}, first in {{next_share}}." if row["next_share"] >= 10 else ""
    return f"In {{share}} of cities in {{place}}, the biggest bill is **{first}**.{then}"


def build(db):
    def money(sql, unit, period=YEAR):
        return db.figure(sql, unit=unit, period=period, source_id=MONEY)

    def first(service, leave_out=LOOSE):
        return money(bills(leave_out=leave_out) + f" SELECT 100.0 * SUM(service = '{service}') / COUNT(*) FROM bills WHERE place = 1", "percent")

    def each(service, share=0.5):
        return bills() + middle(f"SELECT value / residents AS value FROM paid WHERE service = '{service}'", share)

    def pay_for(service):
        return bills() + f" SELECT 100.0 * COUNT(*) / (SELECT COUNT(*) FROM spent) FROM paid WHERE service = '{service}'"

    everything = f"{LOOSE}, {UTILITIES}"
    # Police and fire as one bill, to test whether the way services are grouped decides the answer.
    together = bills() + """, grouped AS (
        SELECT pk, CASE WHEN service IN ('Police', 'Fire') THEN 'Safety' ELSE service END AS service, SUM(value) AS value FROM bills GROUP BY 1, 2
    ), ranked AS (SELECT *, ROW_NUMBER() OVER (PARTITION BY pk ORDER BY value DESC, service) AS place FROM grouped)
    SELECT 100.0 * SUM(service = '{}') / COUNT(*) FROM ranked WHERE place = 1"""
    later = "WITH a AS (" + bills() + " SELECT pk, service FROM bills WHERE place = 1), b AS (" + bills(year="2024") + """ SELECT pk, service FROM bills WHERE place = 1)
    SELECT {} FROM a JOIN b USING (pk)"""
    vegas = """SELECT s.value{} FROM f s JOIN f r ON r.pk = s.pk AND r.measure = 'about-population/population' AND r.category = '' AND r.period = '2022'
        WHERE s.id = 'nv/las-vegas' AND s.measure = 'spending-governments/spending' AND s.period = 'FY2022' AND s.category = 'Police'"""

    figures = {
        "cities": money(bills() + " SELECT COUNT(*) FROM bills WHERE place = 1", "count"),
        "water": first("Water and sewer"),
        "police": first("Police"),
        "share": money(bills() + middle("SELECT 100 * value / total AS value FROM bills WHERE place = 1"), "percent"),
        "big_water": money(bills() + " SELECT 100.0 * SUM(service = 'Water and sewer') / COUNT(*) FROM bills WHERE place = 1 AND residents >= 100000", "percent"),
        "safety": money(together.format("Safety"), "percent"),
        "water_beside_safety": money(together.format("Water and sewer"), "percent"),
        "water_each": money(each("Water and sewer"), "usd_per_person"),
        "water_month": money("SELECT (" + each("Water and sewer") + ") / 12", "usd_per_person"),
        "water_total": money(bills() + " SELECT SUM(value) FROM paid WHERE service = 'Water and sewer'", "usd"),
        "police_rest": first("Police", everything),
        "roads_rest": first("Roads", everything),
        "police_each": money(each("Police"), "usd_per_person"),
        "police_low": money(each("Police", 0.1), "usd_per_person"),
        "police_high": money(each("Police", 0.9), "usd_per_person"),
        "vegas": money(vegas.format(" / r.value"), "usd_per_person"),
        "vegas_full": money(vegas.format(f" / r.value + {SHARED_POLICE} / r.value"), "usd_per_person"),
        "no_police": money(bills() + " SELECT 100.0 - 100.0 * COUNT(*) / (SELECT COUNT(*) FROM spent) FROM paid WHERE service = 'Police'", "percent"),
        "schools": money(pay_for("Schools"), "percent"),
        "massachusetts": money(bills() + " SELECT 100.0 * SUM(service = 'Schools') / COUNT(*) FROM bills WHERE place = 1 AND state = 'ma'", "percent"),
        "moved": money(later.format("100.0 * SUM(a.service <> b.service) / COUNT(*)"), "percent", "2022 to 2024"),
        "checked": money(later.format("COUNT(*)"), "count", "2022 to 2024"),
        "loose_first": money(bills() + """ SELECT 100.0 * SUM((SELECT value FROM paid WHERE pk = b.pk AND service = 'Other services') > b.value) / COUNT(*)
            FROM bills b WHERE place = 1""", "percent"),
        "left_out": money("""SELECT COUNT(*) FROM f t JOIN f r ON r.pk = t.pk AND r.measure = 'about-population/population' AND r.category = '' AND r.period = '2022' AND r.value >= 1000
            JOIN f e ON e.pk = t.pk AND e.measure = 'spending-governments/estimated_share' AND e.category = 'Spending' AND e.period = 'FY2022' AND e.value > 50
            WHERE t.measure = 'spending-governments/spending' AND t.category = '' AND t.period = 'FY2022' AND t.kind = 'city' AND t.active = 1""", "count"),
        "town_roads": money(bills("'town'") + " SELECT 100.0 * SUM(service = 'Roads') / COUNT(*) FROM bills WHERE place = 1", "percent"),
        "county_roads": money(bills("'county'") + " SELECT 100.0 * SUM(service = 'Roads') / COUNT(*) FROM bills WHERE place = 1", "percent"),
    }

    def ranked(leave_out, keep, highlight, rest):
        """The services that come first most often, and everything else as one last part."""
        found = db.rows(bills(leave_out=leave_out) + " SELECT service, 100.0 * COUNT(*) / SUM(COUNT(*)) OVER () AS pct FROM bills WHERE place = 1 GROUP BY service ORDER BY pct DESC")
        points = [Point("City hall" if r["service"] == HALL else name(r["service"]).capitalize(), r["pct"], highlight=r["service"] == highlight) for r in found[:keep]]
        return [*points, Point(rest, sum(r["pct"] for r in found[keep:]))]

    sizes = db.rows(bills() + """, sized AS (
            SELECT value / residents AS each, CASE WHEN residents < 2500 THEN '1,000 to 2,499 people' WHEN residents < 10000 THEN '2,500 to 9,999'
                   WHEN residents < 50000 THEN '10,000 to 49,999' WHEN residents < 250000 THEN '50,000 to 249,999' ELSE '250,000 or more' END AS size, residents
            FROM paid WHERE service = 'Police'
        ), lined AS (SELECT *, ROW_NUMBER() OVER (PARTITION BY size ORDER BY each) AS n, COUNT(*) OVER (PARTITION BY size) AS cities, MIN(residents) OVER (PARTITION BY size) AS smallest FROM sized)
        SELECT size, each FROM lined WHERE n = (cities + 1) / 2 ORDER BY smallest""")
    pays = {r["service"]: r["pct"] for r in db.rows(bills() + " SELECT service, 100.0 * COUNT(*) / (SELECT COUNT(*) FROM spent) AS pct FROM paid GROUP BY service")}
    jobs = [HALL, "Police", "Roads", "Parks and recreation", "Libraries", "Water and sewer", "Fire", "Health and hospitals", "Electricity and gas", "Transit", "Schools"]
    # For each service, the state where it comes first in the largest share of cities, among states with 20 or more.
    leaders = db.rows(bills() + """, counted AS (
            SELECT state, service, 100.0 * COUNT(*) / SUM(COUNT(*)) OVER (PARTITION BY state) AS pct, SUM(COUNT(*)) OVER (PARTITION BY state) AS cities
            FROM bills WHERE place = 1 GROUP BY state, service
        ), best AS (SELECT *, ROW_NUMBER() OVER (PARTITION BY service ORDER BY pct DESC) AS place FROM counted WHERE cities >= 20)
        SELECT p.name, b.service, b.pct FROM best b JOIN places p ON p.id = b.state
        WHERE b.place = 1 AND b.service IN ('Schools', 'Water and sewer', 'Police', 'Electricity and gas') ORDER BY b.pct DESC""")

    charts = {
        "first": Chart("shares", "Share of cities where each bill is the biggest", "percent",
                       [Series("Share of cities", ranked(LOOSE, 5, "Water and sewer", "Something else"))], [MONEY, PEOPLE],
                       note="Cities of 1,000 people or more in the 2022 count."),
        "rest": Chart("bars", "The biggest bill once water, sewers, power and gas are set aside", "percent",
                      [Series("Share of cities", ranked(everything, 6, "Police", "Something else"))], [MONEY, PEOPLE],
                      note="Cities of 1,000 people or more in the 2022 count."),
        "sizes": Chart("bars", "Police spending for each resident in a typical city, by size of city", "usd_per_person",
                       [Series("A typical city", [Point(r["size"], r["each"]) for r in sizes])], [MONEY, PEOPLE],
                       note="The 2022 count. Cities that reported no police bill are left out.", ref={"value": figures["police_each"].value, "label": "Typical, all sizes"}),
        "jobs": Chart("bars", "Share of cities that spend anything on each service", "percent",
                      [Series("Share of cities", [Point("City hall" if job == HALL else name(job).capitalize(), pays[job], highlight=job == "Schools")
                                                  for job in jobs])], [MONEY, PEOPLE], note="Cities of 1,000 people or more in the 2022 count."),
        "states": Chart("bars", "Where each bill comes first most often", "percent",
                        [Series("Share of the state's cities", [Point(r["name"], r["pct"], sub=name(r["service"]), highlight=r["service"] == "Schools") for r in leaders])], [MONEY, PEOPLE],
                        note="For each service, the state where it is the biggest bill in the largest share of cities. Only states with at least twenty cities in this count."),
    }

    def spec(unit, *names):
        return {n: dict(unit=unit, period=YEAR, source_id=MONEY) for n in names}

    rows = [
        *db.place_rows(PLACES, say=say_place, **spec("usd", "top", "next", "away", "unsorted", "shared"), **spec("percent", "share"),
                       **spec("usd_per_person", "police", "peer", "shared_each")),
        *db.place_rows(STATES, say=say_state, **spec("percent", "share", "next_share"), **spec("count", "n", "cities")),
    ]
    places = {"biggest-bill": Places("What does {place} spend the most on?", "", "oh/columbus", {}, rows)}
    return PageData("places", figures, charts, places)
