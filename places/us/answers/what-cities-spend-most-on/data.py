"""The biggest bill in each city, from the 2022 count, the newest year every government was asked.

Three groups are left out of the ranking because none is one service: "Other services" (trash, airports, inspections and
costs a city didn't sort), interest, and payments to other governments. 2017 is only used to flag a jump. In 2022 the
Census Bureau began to count payments into a government's own pension funds, so the two years can't be compared.
"""

from engine.answers import Chart, PageData, Places, Point, Series
from engine.facts import lower, unsaid, when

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


# Spending that the Census Bureau's own count of pay contradicts. It still says that a place paid for the service, and nobody is
# compared by it. See engine/contradict.py.
APART = """EXISTS (SELECT 1 FROM notes n JOIN measures m ON m.pk = n.measure WHERE m.id = 'us/spending-governments/spending'
            AND n.kind = 'contradicts' AND n.place = s.pk AND n.category = x.category AND n.period = x.period)"""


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
        SELECT s.pk, s.id, s.kind, s.state, s.total, s.residents, x.category AS service, x.value, {APART} AS apart
        FROM spent s JOIN f x ON x.pk = s.pk AND x.measure = 'spending-governments/spending' AND x.period = 'FY{year}'
        WHERE x.category <> '' AND x.value > 0
    ), bills AS (
        SELECT *, ROW_NUMBER() OVER (PARTITION BY pk ORDER BY value DESC, service) AS place
        FROM paid WHERE service NOT IN ({leave_out})
    )"""


def middle(rows, share=0.5):
    """The value that this share of the rows is at or under."""
    return f"SELECT value FROM ({rows}) ORDER BY value LIMIT 1 OFFSET (SELECT CAST((COUNT(*) - 1) * {share} AS INTEGER) FROM ({rows}))"


# Each service a place pays for, for each resident, beside the same service in the 100 places of its kind just larger and the
# 100 just smaller that pay for it too, all within half to twice its size. "Typical" is the middle one, when there are ten or more.
FEWEST = 10
EACH = bills("'city', 'town', 'county'").replace("WITH", "WITH RECURSIVE", 1) + f""",
    steps(step) AS (SELECT -100 UNION ALL SELECT step + 1 FROM steps WHERE step < 100),
    each AS MATERIALIZED (
        SELECT pk, id, kind, service, residents, total, value, value / residents AS each, place, apart,
               ROW_NUMBER() OVER (PARTITION BY kind, service ORDER BY residents, pk) AS line
        FROM bills
    ), near AS (
        SELECT a.pk, a.service, b.each, ROW_NUMBER() OVER (PARTITION BY a.pk, a.service ORDER BY b.each) AS n, COUNT(*) OVER (PARTITION BY a.pk, a.service) AS peers
        FROM each a JOIN steps JOIN each b ON b.kind = a.kind AND b.service = a.service AND b.line = a.line + steps.step
        WHERE (a.place <= 5 OR a.service = 'Police') AND NOT a.apart AND NOT b.apart AND steps.step <> 0 AND b.residents BETWEEN a.residents / 2 AND a.residents * 2
    ), peer AS MATERIALIZED (SELECT pk, service, each FROM near WHERE n = (peers + 1) / 2 AND peers >= {FEWEST})"""
# The five biggest bills of each place.
FIVE = EACH + " SELECT e.id, e.service, e.each, peer.each AS typical FROM each e LEFT JOIN peer ON peer.pk = e.pk AND peer.service = e.service WHERE e.place <= 5 ORDER BY e.id, e.place"
PLACES = EACH + f""",
    police AS (SELECT e.pk, e.each, e.apart, peer.each AS peer FROM each e LEFT JOIN peer ON peer.pk = e.pk AND peer.service = 'Police' WHERE e.service = 'Police' AND e.kind <> 'county')
    SELECT one.id, one.kind, one.service, one.value AS top, one.each AS top_each, mine.each AS top_typical, 100 * one.value / one.total AS share,
           police.each AS police, police.peer AS peer, one.apart, police.apart AS police_apart,
           CASE one.id WHEN 'nv/las-vegas' THEN police.each * one.residents + {SHARED_POLICE} END AS shared,
           CASE one.id WHEN 'nv/las-vegas' THEN police.each + {SHARED_POLICE} / one.residents END AS shared_each,
           two.each AS second, three.each AS third, four.each AS fourth, five.each AS fifth,
           two.service AS second_service, three.service AS third_service, four.service AS fourth_service, five.service AS fifth_service,
           p2.each AS second_typical, p3.each AS third_typical, p4.each AS fourth_typical, p5.each AS fifth_typical,
           (one.each > mine.each) + (two.each > p2.each) + (three.each > p3.each) + (four.each > p4.each) + (five.each > p5.each) AS above,
           away.value AS away, unsorted.value AS unsorted,
           (SELECT value FROM f WHERE f.pk = one.pk AND measure = 'spending-governments/spending' AND period = 'FY2017'
            AND category = '{HALL}') AS hall_2017,
           (SELECT through FROM f WHERE f.pk = one.pk AND measure = 'spending-governments/spending' AND period = 'FY2022'
            AND category = '') AS closed
    FROM each one LEFT JOIN peer mine ON mine.pk = one.pk AND mine.service = one.service
    LEFT JOIN each two ON two.pk = one.pk AND two.place = 2 LEFT JOIN each three ON three.pk = one.pk AND three.place = 3
    LEFT JOIN each four ON four.pk = one.pk AND four.place = 4 LEFT JOIN each five ON five.pk = one.pk AND five.place = 5
    LEFT JOIN peer p2 ON p2.pk = one.pk AND p2.service = two.service LEFT JOIN peer p3 ON p3.pk = one.pk AND p3.service = three.service
    LEFT JOIN peer p4 ON p4.pk = one.pk AND p4.service = four.service LEFT JOIN peer p5 ON p5.pk = one.pk AND p5.service = five.service
    LEFT JOIN police ON police.pk = one.pk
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


def say_place(row, charted):
    """The biggest bill for each resident, then what a typical place its size spent. A place with nothing near its size
    has no chart, so its sentence names the next bills too."""
    kind = row["kind"]
    if row["shared"]:
        return (f"{{place}} spent the most on **police** {lower(when(row['closed']))}: {{shared_each}} for each resident, or {{shared}} in all. "
                "Most of that went to a department it shares with the county, so the count doesn't list it as police. Roads came next, at {top_each}.")
    if row["service"] in unsaid(kind):      # From engine/ruler.py, which holds this file against the states' own lists.
        return (f"We can't say what {{place}} spends the most on. The largest number in the 2022 count is for {name(row['service'], kind)}, {{top}}, and that one is wrong too often. "
                f"Where a state counts the same money, it was off by a quarter or more for 1 {kind} in {4 if kind == 'town' else 10}.")
    words = [f"{when(row['closed'])}, {{place}} spent the most on **{name(row['service'], kind)}**: {{top_each}} for each resident, or {{top}} in all."]
    if row["apart"]:
        words.append("The Census Bureau's own count of pay doesn't fit that number, so we don't compare it.")
    if row["top_typical"]:
        near = abs(row["top_each"] / row["top_typical"] - 1) < 0.02
        words.append(("That is about the same as" if near else "That is less than" if row["top_typical"] > row["top_each"] else "That is more than") + f" a typical {kind} its size, which spent {{top_typical}}.")
    if charted and row["fifth_typical"]:
        # The bill furthest from typical, up or down, when it is not the biggest one and is at least half again as much or a third less.
        gaps = [(max(row[n] / row[f"{n}_typical"], row[f"{n}_typical"] / row[n]), n) for n in ("second", "third", "fourth", "fifth")]
        far, n = max(gaps)
        count = ["None of its five biggest bills was", "One of its five biggest bills was", "Two of its five biggest bills were", "Three of its five biggest bills were",
                 "Four of its five biggest bills were", "All five of its biggest bills were"][int(row["above"])]
        words.append(f"{count} bigger than in a typical {kind} its size.")
        if far >= 1.5:
            words.append(f"The widest gap is in {name(row[f'{n}_service'], kind)}: {{{n}}} for each resident, against {{{n}_typical}}.")
    if not charted:
        rest = [f"{name(row[f'{n}_service'], kind)} ({{{n}}})" for n in ("second", "third", "fourth", "fifth") if row[f"{n}_service"]]
        if rest:
            words.append("Next came " + (rest[0] if len(rest) == 1 else ", ".join(rest[:-1]) + " and " + rest[-1]) + ".")
        if not row["top_typical"] and not row["apart"]:
            words.append(f"Too few {MANY.get(kind, 'counties')} are near its size to say what is typical.")
    if kind != "county" and not row["police"]:
        words.append("It reported no police bill, so somebody else may do the policing.")
    elif kind != "county" and row["peer"] and row["police"] < row["peer"] / 4:
        words.append("It spent only {police} a year on police for each resident, so somebody else may do the policing.")
    if (row["away"] or 0) >= row["top"] / 2:
        words.append("It also paid {away} to other governments. We can't tell you yet what that bought, and it could change the answer.")
    elif row["service"] == HALL and row["top"] > 2 * (row["hall_2017"] or 0):
        words.append("The {top} may include pension payments for all its workers, so something else could really come first. We can't tell you yet.")
    elif (row["unsorted"] or 0) > row["top"]:
        words.append(f"Another {{unsorted}} is in a group called \"other.\" We can't tell you yet what that bought.")
    elif row["police"] and row["peer"] and row["police"] > 4 * row["peer"]:
        words.append("We can't tell you yet why its police bill is so far from the others.")
    elif row["service"] in ("Water and sewer", "Electricity and gas"):
        words.append(f"We can't tell you yet how much of the {{top}} for {name(row['service'], kind)} its customers covered in their bills.")
    elif row["service"] in PAY:
        words.append(f"We can't tell you yet how much of the {{top}} for {name(row['service'], kind)} went to salaries and benefits.")
    else:
        words.append(f"We can't tell you yet if the {{top}} for {name(row['service'], kind)} was one big project or an ordinary year.")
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
        return bills() + middle(f"SELECT value / residents AS value FROM paid WHERE service = '{service}' AND NOT apart", share)

    def pay_for(service):
        return bills() + f" SELECT 100.0 * COUNT(*) / (SELECT COUNT(*) FROM spent) FROM paid WHERE service = '{service}'"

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
        "police_each": money(each("Police"), "usd_per_person"),
        "police_low": money(each("Police", 0.1), "usd_per_person"),
        "police_high": money(each("Police", 0.9), "usd_per_person"),
        "vegas": money(vegas.format(" / r.value"), "usd_per_person"),
        "vegas_full": money(vegas.format(f" / r.value + {SHARED_POLICE} / r.value"), "usd_per_person"),
        "police_apart": money(bills() + " SELECT 100.0 * SUM(apart) / COUNT(*) FROM paid WHERE service = 'Police'", "percent"),
        "no_police": money(bills() + " SELECT 100.0 - 100.0 * COUNT(*) / (SELECT COUNT(*) FROM spent) FROM paid WHERE service = 'Police'", "percent"),
        "schools": money(pay_for("Schools"), "percent"),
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
            FROM paid WHERE service = 'Police' AND NOT apart
        ), lined AS (SELECT *, ROW_NUMBER() OVER (PARTITION BY size ORDER BY each) AS n, COUNT(*) OVER (PARTITION BY size) AS cities, MIN(residents) OVER (PARTITION BY size) AS smallest FROM sized)
        SELECT size, each FROM lined WHERE n = (cities + 1) / 2 ORDER BY smallest""")
    pays = {r["service"]: r["pct"] for r in db.rows(bills() + " SELECT service, 100.0 * COUNT(*) / (SELECT COUNT(*) FROM spent) AS pct FROM paid GROUP BY service")}
    jobs = [HALL, "Police", "Roads", "Parks and recreation", "Libraries", "Water and sewer", "Fire", "Health and hospitals", "Electricity and gas", "Transit", "Schools"]
    charts = {
        "first": Chart("shares", "Share of cities where each bill is the biggest", "percent",
                       [Series("Share of cities", ranked(LOOSE, 5, "Water and sewer", "Something else"))], [MONEY, PEOPLE],
                       note="Cities of 1,000 people or more in the 2022 count."),
        "sizes": Chart("bars", "Police spending for each resident in a typical city, by size of city", "usd_per_person",
                       [Series("A typical city", [Point(r["size"], r["each"]) for r in sizes])], [MONEY, PEOPLE],
                       note="The 2022 count. Leaves out cities that reported no police bill, or one that the bureau's count of pay contradicts.", ref={"value": figures["police_each"].value, "label": "Typical, all sizes"}),
        "jobs": Chart("bars", "Share of cities that spend anything on each service", "percent",
                      [Series("Share of cities", [Point("City hall" if job == HALL else name(job).capitalize(), pays[job], highlight=job == "Schools")
                                                  for job in jobs])], [MONEY, PEOPLE], note="Cities of 1,000 people or more in the 2022 count."),
    }

    def spec(unit, *names):
        return {n: dict(unit=unit, period=YEAR, source_id=MONEY) for n in names}

    # A place gets the chart when every one of its five biggest bills has a typical amount to stand beside.
    five: dict[str, list[dict]] = {}
    for r in db.rows(FIVE):
        five.setdefault(r["id"], []).append(r)
    # Las Vegas is left without one: its biggest bill, the shared police department, isn't among the bills the count lists.
    charted = {id for id, mine in five.items() if all(r["typical"] is not None for r in mine)} - {"nv/las-vegas"}
    label = lambda r, kind: ("Running the " + kind) if r["service"] == HALL else name(r["service"]).capitalize()
    cities = db.place_rows(PLACES, say=lambda r: say_place(r, r["id"] in charted), **spec("usd", "top", "away", "unsorted", "shared"), **spec("percent", "share"),
                           **spec("usd_per_person", "top_each", "top_typical", "second", "third", "fourth", "fifth", "police", "peer", "shared_each",
                                  "second_typical", "third_typical", "fourth_typical", "fifth_typical"))
    for row in cities:
        if row.id in charted:
            row.bars = [Point(label(r, row.kind), r["each"]) for r in five[row.id]]
            row.beside = [Point(label(r, row.kind), r["typical"]) for r in five[row.id]]
    states = db.place_rows(STATES, say=say_state, **spec("percent", "share", "next_share"), **spec("count", "n", "cities"))
    # Until a reader picks their own, the box shows the biggest city in their state that has the chart.
    biggest = db.rows("SELECT id, state FROM places WHERE active = 1 AND kind = 'city' ORDER BY population DESC")
    examples = {}
    for r in biggest:
        if r["id"] in charted:
            examples.setdefault(r["state"], r["id"])
    chart = {"kind": "versus", "unit": "usd_per_person", "noun": "Bill", "beside_name": "Typical for its size", "source_ids": [MONEY, PEOPLE],
             "title": "The five biggest bills in {place}, for each resident",
             "note": "Each place's budget year that ended between July 2021 and June 2022. Typical is the middle one among the places nearest its size that pay for the same thing. Trash, airports and other costs that aren't one service are left out."}
    places = {"biggest-bill": Places("What does {place} spend the most on?", "", "oh/columbus", chart, [*cities, *states], examples=examples)}
    return PageData("places", figures, charts, places)
