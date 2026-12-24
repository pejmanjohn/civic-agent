"""What Washington's larger cities spend for each resident, why they differ, and which ones are short of savings.

Everything compares 2024. The savings charts start in 2019 to show the year before the pandemic. Spending leaves out the
eight utility lines, as the city pages and the Compare tool do. A city pays for fire crews when it reports at least $50
for each resident. No larger city reports between $37 and $94, so the exact line does not matter.
"""

from engine.answers import AnswerError, Chart, Database, Figure, PageData, PlaceRow, Places, Point, Series


YEAR = "2024"
LARGER = 10_000
RECOMMENDED = 60  # days, State Auditor's guide, pages 4 and 7
DEBT_LIMIT = 12   # percent of revenue, same guide, page 6
OWN_FIRE = 50     # dollars for each resident
QUARTER = 22      # cities in the highest and lowest quarters
HOME = 400        # thousands of dollars, for the example tax bill
FIRE, POLICE, HALL = "Fire and emergency medical services", "Police and sheriff", "General government"
UTILITIES = ("Storm drainage", "Cable and internet", "Electric or gas utility", "Water", "Sewer and reclaimed water",
             "Garbage and recycling", "Combined utilities", "Irrigation and reclamation")
WORDS = {FIRE: "Fire and ambulance crews", POLICE: "Police", HALL: "City hall offices", "Courts and jail": "Courts and jail",
         "Planning and economic development": "Planning and building permits", "Airports and ports": "Its airport",
         "Transit and other transportation": "Buses and other transportation"}

BILL_WORDS = {("spokane", "The city"): "the city, with fire crews and libraries", ("tukwila", "The city"): "the city, with fire crews", ("tukwila", "Pool district"): "swimming pool district"}

# One row for each city or town with a 2024 spending total and nothing marked as a likely mistake.
CITIES = f"""
    WITH people AS (
        SELECT government_id AS id, value AS residents FROM figures WHERE measure_id = 'wa/about-population/population' AND category = '' AND period = '{YEAR}'
    ), lines AS (
        SELECT f.government_id AS id, f.category, f.value, f.value / p.residents AS each FROM figures f JOIN people p ON p.id = f.government_id
        WHERE f.measure_id = 'wa/spending-cities-and-counties/sao_spending' AND f.period = '{YEAR}'
    ), money AS (
        SELECT f.government_id AS id, f.category, f.value / p.residents AS each FROM figures f JOIN people p ON p.id = f.government_id
        WHERE f.measure_id = 'wa/spending-cities-and-counties/sao_revenue' AND f.period = '{YEAR}'
    ), saved AS (
        SELECT government_id AS id, period, ROUND(value * 3.65) AS days FROM figures f WHERE measure_id = 'wa/spending-cities-and-counties/sao_general_coverage' AND category = ''
          AND NOT EXISTS (SELECT 1 FROM notes n WHERE n.government_id = f.government_id AND n.period = f.period
                          AND n.measure_id = f.measure_id AND n.kind = 'likely_error')
    ), every AS (
        SELECT g.id, g.name, g.county, p.residents, t.each AS with_utilities,
               t.each - COALESCE((SELECT SUM(each) FROM lines u WHERE u.id = g.id AND u.category IN {UTILITIES}), 0) AS each,
               COALESCE((SELECT each FROM lines u WHERE u.id = g.id AND u.category = '{FIRE}'), 0) >= {OWN_FIRE} AS fire,
               100 * w.value / p.residents AS workers, s.days
        FROM governments g JOIN people p ON p.id = g.id JOIN lines t ON t.id = g.id AND t.category = ''
        JOIN figures w ON w.government_id = g.id AND w.measure_id = 'wa/about-city-workers/city_workers' AND w.period = '{YEAR}'
        LEFT JOIN saved s ON s.id = g.id AND s.period = '{YEAR}'
        WHERE g.kind = 'city' AND NOT EXISTS (
            SELECT 1 FROM notes n WHERE n.government_id = g.id AND n.period = '{YEAR}' AND n.kind = 'likely_error'
              AND n.measure_id IN ('wa/about-population/population', 'wa/spending-cities-and-counties/sao_spending'))
    ), larger AS (
        SELECT *, ROW_NUMBER() OVER (ORDER BY each DESC) AS place, COUNT(*) OVER () AS many,
               ROW_NUMBER() OVER (ORDER BY workers) AS w_place, ROW_NUMBER() OVER (ORDER BY days) AS d_place
        FROM every WHERE residents >= {LARGER}
    ), middle AS (
        SELECT (SELECT AVG(each) FROM larger WHERE place IN ((many + 1) / 2, (many + 2) / 2)) AS each,
               (SELECT AVG(workers) FROM larger WHERE w_place IN ((many + 1) / 2, (many + 2) / 2)) AS workers,
               (SELECT AVG(days) FROM larger WHERE d_place IN ((many + 1) / 2, (many + 2) / 2)) AS days
    ), kinds AS (
        SELECT *, workers > (SELECT workers FROM middle) AS busy FROM larger
    ), grouped AS (
        SELECT *, ROW_NUMBER() OVER (PARTITION BY fire, busy ORDER BY each) AS n, COUNT(*) OVER (PARTITION BY fire, busy) AS size FROM kinds
    ), ends AS (
        SELECT category, SUM(value * top) / {QUARTER} AS top, SUM(value * low) / {QUARTER} AS low FROM (
            SELECT l.category, l.each AS value, c.place <= {QUARTER} AS top, c.place > c.many - {QUARTER} AS low
            FROM lines l JOIN larger c ON c.id = l.id WHERE l.category NOT IN {UTILITIES} AND l.category <> '')
        GROUP BY category
    ), pooled AS (
        SELECT l.category, SUM(l.value) AS value FROM lines l JOIN larger c ON c.id = l.id
        WHERE l.category NOT IN {UTILITIES} AND l.category <> '' AND l.id <> 'wa/seattle' GROUP BY l.category
    )
"""

SIGNS = CITIES + f""", signs AS (
        SELECT c.id, c.days, a.days > b.days AND b.days > d.days AND d.days > c.days AS falling,
               (SELECT value FROM figures f WHERE f.government_id = c.id AND f.measure_id = 'wa/spending-cities-and-counties/sao_margin' AND f.category = '' AND f.period = '{YEAR}') AS margin,
               (SELECT value FROM figures f WHERE f.government_id = c.id AND f.measure_id = 'wa/spending-cities-and-counties/sao_debt_load' AND f.category = '' AND f.period = '{YEAR}') AS debt
        FROM larger c LEFT JOIN saved a ON a.id = c.id AND a.period = '2021' LEFT JOIN saved b ON b.id = c.id AND b.period = '2022'
        LEFT JOIN saved d ON d.id = c.id AND d.period = '2023'
    )
"""


def build(db: Database) -> PageData:
    figures: dict[str, Figure] = {}

    def add(key: str, sql: str, unit: str, *params, source: str = "wa/spending-cities-and-counties", period: str = YEAR, exact: bool = False) -> float:
        figures[key] = db.figure(CITIES + sql, *params, unit=unit, period=period, source_id=source, exact=exact)
        return figures[key].value

    def must(true: bool, words: str) -> None:
        if not true:
            raise AnswerError(f"no longer true: {words}")

    city = {r["id"].rsplit("/", 1)[-1]: r for r in db.rows(CITIES + "SELECT * FROM kinds")}
    ranked = sorted(city.values(), key=lambda r: r["place"])
    line = lambda c, *kinds: sum(r["each"] for r in db.rows(CITIES + f"SELECT * FROM lines WHERE id = 'wa/{c}' AND category IN ({','.join('?' * len(kinds))})", *kinds))

    # The yardstick.
    add("typical", "SELECT each FROM middle", "usd_per_person")
    add("cities", "SELECT COUNT(*) FROM larger", "count")
    figures["cities_all"] = db.figure(f"SELECT COUNT(*) FROM figures f JOIN governments g ON g.id = f.government_id WHERE g.kind = 'city' AND f.measure_id = 'wa/about-population/population' "
                                      f"AND f.category = '' AND f.period = '{YEAR}' AND f.value >= {LARGER}", unit="count", period=YEAR, source_id="wa/about-population")
    must(figures["cities_all"].value - figures["cities"].value == 2, "two larger cities have no spending total")
    must(all(r["fire"] or r["busy"] for r in ranked[:QUARTER]), "every one of the biggest spenders pays for fire crews or has many workers")
    add("lowest", "SELECT each FROM larger WHERE place = many", "usd_per_person")
    for key, name in (("seattle", "seattle"), ("spokane", "spokane"), ("valley", "spokane-valley")):
        add(key, f"SELECT each FROM larger WHERE id = 'wa/{name}'", "usd_per_person")
    must(ranked[0]["name"] == "Seattle" and ranked[-1]["name"] == "University Place", "Seattle spends the most and University Place the least")

    # What goes with high spending.
    add("own_fire", "SELECT SUM(fire) FROM larger", "count")
    must(figures["own_fire"].value * 2 == figures["cities"].value, "exactly half pay for fire service")
    add("typical_workers", "SELECT workers FROM middle", "count", source="wa/about-city-workers")
    add("tukwila_workers", "SELECT workers FROM larger WHERE id = 'wa/tukwila'", "count", source="wa/about-city-workers")
    figures["quarter"] = db.figure(f"SELECT {QUARTER}", unit="count", period=YEAR, source_id="wa/spending-cities-and-counties")
    top, bottom = ranked[:QUARTER], ranked[-QUARTER:]
    must(all(r["fire"] or r["busy"] for r in top), "every top spender has at least one of the two")
    must(not any(r["fire"] and r["busy"] for r in bottom), "no low spender has both")
    group = "SELECT AVG(each) FROM grouped WHERE fire = {} AND busy = {} AND n IN ((size + 1) / 2, (size + 2) / 2)"
    add("both", group.format(1, 1), "usd_per_person")
    add("neither", group.format(0, 0), "usd_per_person")
    add("both_low", "SELECT MIN(each) FROM grouped WHERE fire AND busy", "usd_per_person")
    must(min((r for r in ranked if r["fire"] and r["busy"]), key=lambda r: r["each"])["name"] == "Mukilteo", "Mukilteo spends the least of the cities with both")
    social = "('Housing and community services', 'Homeless services', 'Other social services', 'Health and hospitals')"
    add("seattle_social", f"SELECT SUM(each) FROM lines WHERE id = 'wa/seattle' AND category IN {social}", "usd_per_person")
    add("typical_social", f"""SELECT AVG(v) FROM (SELECT v, ROW_NUMBER() OVER (ORDER BY v) AS n, COUNT(*) OVER () AS many FROM (
        SELECT c.id, COALESCE((SELECT SUM(each) FROM lines l WHERE l.id = c.id AND l.category IN {social}), 0) AS v FROM larger c))
        WHERE n IN ((many + 1) / 2, (many + 2) / 2)""", "usd_per_person")

    alike = sorted(r["each"] for r in ranked if r["fire"] and r["busy"] and r["name"] not in ("Seattle", "Tukwila"))
    must(alike[-1] > 2 * alike[0], "among cities with both, some spend more than twice as much as others, even without Seattle and Tukwila")

    # Two pairs, and Bellevue beside Kirkland.
    gap = city["tukwila"]["each"] - city["burien"]["each"]
    add("gap", "SELECT (SELECT each FROM larger WHERE id = 'wa/tukwila') - (SELECT each FROM larger WHERE id = 'wa/burien')", "usd_per_person")
    must(4 < city["tukwila"]["each"] / city["burien"]["each"] < 5, "Tukwila spends more than four times as much as Burien")
    must(0.48 < (line("tukwila", FIRE, POLICE) - line("burien", FIRE, POLICE)) / gap < 0.54, "fire and police are about half of the gap")
    add("tukwila_people", "SELECT residents FROM larger WHERE id = 'wa/tukwila'", "count", source="wa/about-population")
    income = lambda c, *kinds: "(SELECT SUM(each) FROM money WHERE id = 'wa/{}' AND category IN ({}))".format(c, ", ".join(f"'{k}'" for k in kinds))
    SALES, BUSINESS = "Sales and use tax", "Business and occupation tax"
    add("tukwila_sales", "SELECT " + income("tukwila", SALES), "usd_per_person")
    add("burien_sales", "SELECT " + income("burien", SALES), "usd_per_person")
    rate = lambda c: f"SELECT value FROM figures WHERE government_id = 'wa/{c}' AND measure_id = 'wa/taxes-property/property_tax_own_rate' AND category = '' AND period = '{YEAR}'"
    must(round(db.value(rate("kirkland")), 2) == round(db.value(rate("bellevue")), 2), "Bellevue and Kirkland charge the same rate")
    must(city["bellevue"]["fire"] and city["kirkland"]["fire"], "Bellevue and Kirkland both pay for fire crews")
    must(city["bellevue"]["workers"] > city["kirkland"]["workers"], "Bellevue has more workers for its size than Kirkland")
    for c in ("bellevue", "kirkland"):
        add(f"{c}_trade", "SELECT " + income(c, SALES, BUSINESS), "usd_per_person")
    must(city["bellevue"]["each"] > city["kirkland"]["each"], "Bellevue spends more than Kirkland")
    # The same home in four cities.
    bill = f"SELECT SUM(value) * {HOME} FROM figures WHERE government_id = 'wa/{{}}' AND measure_id = 'wa/taxes-city-services/city_service_tax_rate' AND period = '{YEAR}'"
    for key, c in (("spokane_bill", "spokane"), ("valley_bill", "spokane-valley"), ("tukwila_bill", "tukwila"), ("burien_bill", "burien")):
        add(key, bill.format(c), "usd", source="wa/taxes-city-services")
    add("valley_city", bill.format("spokane-valley") + " AND category = 'The city'", "usd", source="wa/taxes-city-services")
    must(figures["valley_bill"].value > figures["spokane_bill"].value, "the tax bill is higher in Spokane Valley")
    must(abs(figures["tukwila_bill"].value / figures["burien_bill"].value - 1) < 0.05, "Tukwila and Burien bills are close")
    add("spokane_utility", "SELECT " + income("spokane", "Utility taxes"), "usd_per_person")
    add("valley_utility", "SELECT " + income("spokane-valley", "Utility taxes"), "usd_per_person")
    own = lambda who, year: f"(SELECT value FROM figures WHERE government_id = 'wa/tukwila' AND measure_id = 'wa/taxes-city-services/city_service_tax_rate' AND category = '{who}' AND period = '{year}')"
    add("city_cut", f"SELECT {HOME} * ({own('The city', '2024')} - {own('The city', '2025')})", "usd", source="wa/taxes-city-services", period="2025")
    add("fire_added", f"SELECT {HOME} * {own('Fire district', '2025')}", "usd", source="wa/taxes-city-services", period="2025")
    must(figures["fire_added"].value > figures["city_cut"].value, "the new fire tax is more than the city's cut")

    # Where the money goes. Dollars out of every $100, for the larger cities outside Seattle.
    share = "SELECT 100 * SUM(value * (category = ?)) / SUM(value) FROM pooled"
    for key, kind in (("police", POLICE), ("fire", FIRE), ("hall", HALL)):
        add(key, share, "usd", kind)
    add("quarter_gap", "SELECT SUM(top - low) FROM ends", "usd_per_person")
    for key, kind in (("fire_gap", FIRE), ("hall_gap", HALL)):
        add(key, "SELECT top - low FROM ends WHERE category = ?", "usd_per_person", kind)
    must(figures["fire_gap"].value == max(r["top"] - r["low"] for r in db.rows(CITIES + "SELECT * FROM ends")), "fire crews are the biggest single part of the gap")
    slices = db.rows(CITIES + "SELECT 100 * SUM(top * (category = ?)) / SUM(top) AS top, 100 * SUM(low * (category = ?)) / SUM(low) AS low FROM ends", HALL, HALL)[0]
    must(abs(slices["top"] - slices["low"]) < 2, "city hall is about the same slice at the top and the bottom")
    halls = {r["id"]: r["each"] for r in db.rows(CITIES + "SELECT l.id, l.each FROM lines l JOIN larger USING (id) WHERE l.category = ?", HALL)}
    must(max(halls, key=halls.get) == "wa/seattle", "Seattle spends the most on city hall offices")
    add("seattle_hall", "SELECT each FROM lines WHERE id = 'wa/seattle' AND category = ?", "usd_per_person", HALL)
    add("typical_hall", """SELECT AVG(each) FROM (SELECT l.each, ROW_NUMBER() OVER (ORDER BY l.each) AS n, COUNT(*) OVER () AS many
        FROM lines l JOIN larger USING (id) WHERE l.category = ?) WHERE n IN ((many + 1) / 2, (many + 2) / 2)""", "usd_per_person", HALL)

    # Savings.
    low = db.rows(CITIES + "SELECT * FROM larger WHERE days < ? ORDER BY days", RECOMMENDED)
    must([r["name"] for r in low] == ["Sunnyside", "Airway Heights", "Grandview", "Pullman", "Des Moines", "Spokane", "Edmonds"], "the seven cities with little saved")
    figures["recommended"] = db.figure(f"SELECT {RECOMMENDED}", unit="count", period=YEAR, source_id="wa/spending-cities-and-counties")
    add("short", f"SELECT COUNT(*) FROM larger WHERE days < {RECOMMENDED}", "count")
    add("typical_days", "SELECT days FROM middle", "count")
    add("top_short", f"SELECT COUNT(*) FROM larger WHERE days < {RECOMMENDED} AND place <= {QUARTER}", "count")
    add("low_short", f"SELECT COUNT(*) FROM larger WHERE days < {RECOMMENDED} AND place > many - {QUARTER}", "count")
    must(figures["top_short"].value == figures["low_short"].value == 1, "one city short of savings at each end")
    names = tuple(r["id"] for r in low)
    add("least_2021", f"SELECT MIN(days) FROM saved WHERE period = '2021' AND id IN {names}", "count", period="2021")
    add("still_short", f"SELECT COUNT(*) FROM saved WHERE period = '2025' AND days < {RECOMMENDED} AND id IN {names}", "count", period="2025")
    must(db.value(CITIES + f"SELECT COUNT(*) FROM saved WHERE period = '2025' AND id IN {names}") == figures["still_short"].value == 6, "six of the seven filed for 2025, all under 60")
    add("edmonds_2025", "SELECT days FROM saved WHERE period = '2025' AND id = 'wa/edmonds'", "count", period="2025")
    for r in low:
        add(r["name"].lower().replace(" ", "_") + "_days", f"SELECT days FROM larger WHERE id = '{r['id']}'", "count")
    spokane = {r["period"]: r["days"] for r in db.rows(CITIES + "SELECT * FROM saved WHERE id = 'wa/spokane'")}
    must(0.45 < spokane["2022"] / spokane["2021"] < 0.55, "Spokane's savings covered about half as many days after 2022")
    # Signs of trouble, by the Auditor's own measures. Overspending and debt leave out utilities and building projects.
    signs = {r["id"].rsplit("/", 1)[-1]: r for r in db.rows(SIGNS + "SELECT * FROM signs")}
    must(all(None not in (r["margin"], r["debt"], r["days"], r["falling"]) for r in signs.values()), "every larger city has all four measures")
    flagged = lambda test: sorted(k for k, r in signs.items() if test(r))
    must(flagged(lambda r: r["margin"] < 0) == ["lynden", "mountlake-terrace", "sunnyside"], "the three cities that spent more than came in")
    must(flagged(lambda r: r["debt"] > DEBT_LIMIT) == ["lynden", "mount-vernon", "ridgefield"], "the three cities with big debt payments")
    figures["falling"] = db.figure(SIGNS + "SELECT SUM(falling) FROM signs", unit="count", period="2021 to 2024", source_id="wa/spending-cities-and-counties")
    figures["clean"] = db.figure(SIGNS + f"SELECT COUNT(*) FROM signs WHERE NOT falling AND days >= {RECOMMENDED} AND margin >= 0 AND debt <= {DEBT_LIMIT}", unit="count", period=YEAR, source_id="wa/spending-cities-and-counties")
    figures["debt_limit"] = db.figure(f"SELECT {DEBT_LIMIT}", unit="percent", period=YEAR, source_id="wa/spending-cities-and-counties")
    add("lynden_days", "SELECT days FROM larger WHERE id = 'wa/lynden'", "count")
    figures["lynden_debt"] = db.figure(SIGNS + "SELECT debt FROM signs WHERE id = 'wa/lynden'", unit="percent", period=YEAR, source_id="wa/spending-cities-and-counties")
    must(figures["lynden_days"].value >= RECOMMENDED, "Lynden is above the recommended level")
    must(db.value("SELECT MAX(value) FROM figures WHERE government_id = 'wa/lynden' AND measure_id = 'wa/spending-cities-and-counties/sao_margin' AND period IN ('2023', '2024')") < 0, "Lynden spent more than it took in two years running")
    add("cle_elum", "SELECT days FROM saved WHERE id = 'wa/cle-elum' AND period = '2023'", "count", period="2023")

    return PageData(topic="places", figures=figures, charts=charts(db, city, ranked, low, figures, line), places={"my-city": places(db)})


def charts(db, city, ranked, low, figures, line) -> dict[str, Chart]:
    link = lambda gid: "/wa/" + gid.rsplit("/", 1)[-1]
    group = lambda fire, busy: db.value(CITIES + "SELECT AVG(each) FROM grouped WHERE fire = ? AND busy = ? AND n IN ((size + 1) / 2, (size + 2) / 2)", fire, busy)
    count = lambda fire, busy: sum(r["fire"] == fire and r["busy"] == busy for r in ranked)

    pieces = [("Fire and ambulance crews", (FIRE,)), ("Police", (POLICE,)), ("City hall offices", (HALL,)), ("Streets and roads", ("Streets and roads",)),
              ("Parks and recreation", ("Parks", "Recreation, culture and education")), ("Courts and jail", ("Courts and jail",))]
    steps = [Point(name, line("tukwila", *kinds) - line("burien", *kinds), highlight=name in ("Fire and ambulance crews", "Police")) for name, kinds in pieces]
    rest = city["tukwila"]["each"] - city["burien"]["each"] - sum(p.value for p in steps)

    bills = []
    for c, name in (("spokane", "Spokane"), ("spokane-valley", "Spokane Valley"), ("burien", "Burien"), ("tukwila", "Tukwila")):
        parts = db.rows("SELECT category, value FROM figures WHERE government_id = ? AND measure_id = 'wa/taxes-city-services/city_service_tax_rate' AND period = ? ORDER BY value DESC", f"wa/{c}", YEAR)
        bills += [Point(f"{name}: {BILL_WORDS.get((c, p['category'])) or p['category'][0].lower() + p['category'][1:]}", p["value"] * HOME, part_of=f"All of it in {name}", highlight=name == "Spokane Valley") for p in parts]

    hundred = {r["category"]: r["share"] for r in db.rows(CITIES + "SELECT category, 100 * value / (SELECT SUM(value) FROM pooled) AS share FROM pooled")}
    named = [("Police", (POLICE,)), ("Fire and ambulance crews", (FIRE,)), ("City hall offices", (HALL,)), ("Parks, recreation and libraries", ("Parks", "Recreation, culture and education", "Libraries")),
             ("Streets and roads", ("Streets and roads",)), ("Planning, permits and inspections", ("Planning and economic development", "Inspections and disaster response")),
             ("Housing, homelessness, health and social services", ("Housing and community services", "Homeless services", "Other social services", "Health and hospitals")),
             ("Courts and jail", ("Courts and jail",))]
    split = [Point(name, sum(hundred[k] for k in kinds), highlight=name == "Police") for name, kinds in named]
    split.sort(key=lambda p: -p.value)
    split.append(Point("Everything else", 100 - sum(p.value for p in split), sub="buses, 911 centers, airports, cemeteries and more"))

    years = [str(y) for y in range(2019, 2025)]
    days = {(r["id"], r["period"]): r["days"] for r in db.rows(CITIES + "SELECT s.* FROM saved s JOIN larger USING (id)")}
    middle = []
    for y in years:
        found = sorted(v for (_, period), v in days.items() if period == y)
        middle.append(Point(y, (found[(len(found) - 1) // 2] + found[len(found) // 2]) / 2))

    both = ["wa/spending-cities-and-counties", "wa/about-population"]
    return {
        "range": Chart("dots", "What each city spent for each resident in 2024", "usd_per_person",
                       [Series("Spending per resident", [Point(r["name"], r["each"], link=link(r["id"]), size=r["residents"],
                               named=r["name"] in ("Seattle", "Tukwila", "Bellevue", "Spokane", "Burien", "Spokane Valley")) for r in ranked])], both,
                       ref={"value": figures["typical"].value, "label": "Half spent less than this"}, zero=True, noun="City", measure="Per resident, 2024",
                       note="Each circle is a city with at least 10,000 people. Bigger circles have more residents. Power, water, garbage and other utilities are left out."),
        "groups": Chart("bars", "What the typical city in each group spent for each resident in 2024", "usd_per_person",
                        [Series("Spending per resident", [
                            Point("Pays for fire crews, and has many workers", group(1, 1), highlight=True, sub=f"{count(1, 1)} cities"),
                            Point("Has many workers only", group(0, 1), sub=f"{count(0, 1)} cities"),
                            Point("Pays for fire crews only", group(1, 0), sub=f"{count(1, 0)} cities"),
                            Point("Neither", group(0, 0), sub=f"{count(0, 0)} cities")])], [*both, "wa/about-city-workers"], noun="Group",
                        note="Many workers means more than {typical_workers} people working in the city for every 100 who live there. Half of the cities have more than that."),
        "tukwila": Chart("steps", "How much more Tukwila spent than Burien for each resident in 2024, piece by piece", "usd_per_person",
                         [Series("Spending per resident", [Point("Burien", city["burien"]["each"]), *steps, Point("Everything else", rest), Point("Tukwila", city["tukwila"]["each"])])], both),
        "bills": Chart("bars", "Property tax for city, fire and library services in 2024, on a home the county values at $400,000", "usd", [Series("Property tax", bills)],
                       ["wa/taxes-city-services"], noun="Who gets it",
                       note="A separate local government runs Tukwila's swimming pool. A few neighborhoods have different districts. Schools, the state, the county and others tax the same home too."),
        "hundred": Chart("bars", "Out of every $100 that cities outside Seattle spent in 2024", "usd", [Series("Dollars", split)], ["wa/spending-cities-and-counties"], noun="Service",
                         note="Cities with at least 10,000 people. The amounts are rounded, so they may not add up to exactly $100."),
        "low": Chart("bars", "Days of costs each city's savings could cover at the end of 2024", "count",
                     [Series("Days", [Point(r["name"], r["days"], link=link(r["id"])) for r in low])], ["wa/spending-cities-and-counties"], suffix=" days", noun="City",
                     ref={"value": RECOMMENDED, "label": "The State Auditor recommends at least 60 days"},
                     note="The {short} cities with at least 10,000 people and less than {recommended} days saved in the main account."),
        "fall": Chart("multiples", "Days of costs their savings could cover, 2019 to 2024", "count",
                      [Series(r["name"], [Point(y, days[r["id"], y]) for y in years]) for r in low], ["wa/spending-cities-and-counties"], suffix=" days", noun="End of year",
                      compare=Series("The typical city", middle)),
    }


def places(db: Database) -> Places:
    rows, all_cities = [], db.rows(CITIES + "SELECT e.*, (SELECT each FROM middle) AS typical, (SELECT days FROM saved s WHERE s.id = e.id AND s.period = '2019') AS days_2019 FROM every e ORDER BY name")
    sql = " ".join((CITIES + "SELECT * FROM every").split())
    figure = lambda value, unit, source="wa/spending-cities-and-counties": Figure(value, unit, YEAR, source, sql)
    biggest, signs = {}, {r["id"]: r for r in db.rows(SIGNS + "SELECT * FROM signs")}
    for r in db.rows(CITIES + f"SELECT * FROM lines WHERE category <> '' AND category NOT IN {UTILITIES} ORDER BY each"):
        biggest[r["id"]] = r
    county_words = lambda county: f"{county.replace(', ', ' and ')} counties" if ", " in county else f"{county} County"
    for r in all_cities:
        is_larger, top = r["residents"] >= LARGER, biggest[r["id"]]
        own = {"each": figure(r["each"], "usd_per_person"), "cost": figure(top["each"], "usd_per_person")}
        say = "**{each}** for each resident in 2024"
        if is_larger:
            own["typical"], off = figure(r["typical"], "usd_per_person"), r["each"] / r["typical"] - 1
            say += ", " + ("about the same as" if abs(off) <= 0.05 else "more than" if off > 0 else "less than") + " the typical larger city, at {typical}"
        say += "."
        name = WORDS.get(top["category"], top["category"])
        say += f" Its biggest cost was {name[0].lower() + name[1:]}, at {{cost}}."
        if is_larger:
            say += " Its 2024 budget paid for fire crews." if r["fire"] else " Fire crews are likely paid for by a separate fire district."
        if r["days"] is not None and r["days"] >= 0:
            own["days"] = figure(r["days"], "count")
            say += f" It had {{days}} {'day' if r['days'] == 1 else 'days'} of savings"
            before = r["days_2019"]
            if before is not None and before >= 0 and before != r["days"]:
                own["before"] = figure(before, "count")
                say += f", {'up' if r['days'] > before else 'down'} from {{before}} in 2019"
            say += "."
        elif r["days"] is not None:
            say += " Its main account was below zero at the end of the year."
        if is_larger:
            mark = signs[r["id"]]
            own["recommended"], own["limit"] = figure(RECOMMENDED, "count"), figure(DEBT_LIMIT, "percent")
            seen = [words for true, words in ((r["days"] < RECOMMENDED, "less than {recommended} days of savings"), (mark["falling"], "savings that covered fewer days every year from 2021 to 2024"),
                                              (mark["margin"] < 0, "spending more than came in"), (mark["debt"] > DEBT_LIMIT, "debt payments above {limit} of what came in")) if true]
            say += f" Warning sign{'s' if len(seen) > 1 else ''}: {', and '.join([', '.join(seen[:-1]), seen[-1]] if len(seen) > 1 else seen)}." if seen else " It showed none of the warning signs we checked."
        alike = [c for c in all_cities if c["id"] != r["id"] and (c["residents"] >= LARGER) == is_larger and (not is_larger or c["fire"] == r["fire"])]
        alike.sort(key=lambda c: abs(c["residents"] - r["residents"]))
        shown = sorted([r, *alike[:5]], key=lambda c: -c["each"])
        slug = r["id"].rsplit("/", 1)[-1]
        rows.append(PlaceRow(id=slug, kind="city", name=r["name"], sub=county_words(r["county"]), county=r["county"].split(", ")[0].lower().replace(" ", "-") + "-county",
                             figures=own, link=f"/wa/{slug}", say=say,
                             bars=[Point(c["name"], round(c["each"], 2), highlight=c["id"] == r["id"], link="/wa/" + c["id"].rsplit("/", 1)[-1]) for c in shown]))
    return Places(
        question="What does {place} spend?", sentence="", start="spokane",
        chart={"kind": "bars", "unit": "usd_per_person", "noun": "City or town", "series_name": "Spending per resident",
               "title": "{place} and the cities most like it, spending for each resident in 2024", "source_ids": ["wa/spending-cities-and-counties", "wa/about-population"],
               "note": f"Cities of {LARGER:,} people or more are shown with the closest in size that also pay, or don't pay, for fire crews. Smaller places are shown with the closest in size. In a small town one big bill can swing the number. Power, water, garbage and other utilities are left out."},
        rows=rows,
    )
