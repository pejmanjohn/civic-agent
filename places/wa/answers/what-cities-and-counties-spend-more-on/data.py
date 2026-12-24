"""What cities, counties and fire districts spend more on than in 2015, why, and where the money came from.

One unit runs through the page: dollars for each resident, after inflation. Readers could not follow shares of plain dollars next to
growth after inflation, because a tax can add plain dollars and still shrink. Everything compares 2015 with 2024.

"Places" are the cities and counties that filed a report for both years. Seattle and King County are left out of them, because both
changed how they label costs, and get figures from their own audited reports instead. Running costs leave out utilities, construction,
debt payments and money moved between a government's own funds. A few numbers from official documents are typed on the page and cited there.
"""

from engine.answers import AnswerError, Chart, Database, Figure, PageData, PlaceRow, Places, Point, Series

FIRST, LAST = "2015", "2024"
SPAN = f"{FIRST} to {LAST}"
SEATTLE, KING = "wa/seattle", "wa/king-county"
PURPOSE, AUDITED, FILINGS = "wa/spending-local-services", "wa/spending-seattle-and-king-county", "wa/spending-cities-and-counties"
POLICE, FIRE, LAW = "Police and sheriff", "Fire and ambulance", "Courts, jail and lawyers"
OFFICES, STREETS, PARKS = "Offices and administration", "Streets and roads", "Parks, recreation, libraries and culture"
HELP, PLANNING, HEALTH = "Homelessness, housing and social services", "Planning, permits and economic development", "Public health and mental health"
DISPATCH, SMALL = "911 dispatch", ("Inspections and disaster response", "Conservation and environment", "Airports, transit and everything else")
PURPOSES = {POLICE, FIRE, LAW, OFFICES, STREETS, PARKS, HELP, PLANNING, HEALTH, DISPATCH, *SMALL}
BUILDING, REST = "Construction and large purchases", "Everything else"
UTILITIES = ("Water", "Sewer and reclaimed water", "Garbage and recycling", "Storm drainage", "Electric or gas utility",
             "Combined utilities", "Irrigation and reclamation", "Cable and internet")
TAXES = ("Property tax", "Sales and use tax", "Business and occupation tax", "Utility taxes", "Real estate excise tax", "Other taxes")
BILL = {
    "Schools": ("State schools", "Local school districts"),
    "Fire and ambulance": ("Fire protection", "Emergency medical services"),
    "Sound Transit": ("Sound Transit",),
    "Park districts": ("Parks",),
    "Counties": ("County government", "County roads"),
    "Cities": ("Cities and towns",),
    "Hospital, library, port and other districts": ("Hospital districts", "Libraries", "Ports", "Flood control", "Other districts"),
}
MONEY = {
    "Sales tax": ("Sales and use tax",),
    "Federal money": ("Federal grants and awards",),
    "State money": ("State grants and contributions", "Shared state revenue"),
    "Taxes on businesses and utility bills": ("Business and occupation tax", "Utility taxes"),
    "Other taxes and money from other governments": ("Real estate excise tax", "Other taxes", "Local and tribal awards and payments"),
    "Property tax": ("Property tax",),
    "Fees, fines and rent": ("Other charges for services and goods", "Licenses and permits", "Fines and penalties", "Rents and leases"),
}
INTEREST = "Interest on savings"

BASE = f"""
    WITH prices AS (
        SELECT period, value FROM figures WHERE government_id = 'wa' AND measure_id = 'wa/about-income-and-inflation/cpi_us' AND category = '' AND period_type = 'calendar_year'
    ), today AS (
        SELECT period, (SELECT value FROM prices WHERE period = '{LAST}') / value AS rate FROM prices
    ), people AS (
        SELECT government_id AS id, period, value FROM figures WHERE measure_id = 'wa/about-population/population' AND category = ''
    ), places AS (
        SELECT a.government_id AS id, g.kind FROM figures a JOIN figures b USING (government_id, measure_id, category) JOIN governments g ON g.id = a.government_id
        WHERE a.measure_id = 'wa/spending-local-services/local_running_costs' AND a.category = '' AND a.period = '{FIRST}' AND b.period = '{LAST}' AND a.government_id NOT IN ('{SEATTLE}', '{KING}')
    ), residents AS (
        SELECT p.kind, n.period, SUM(n.value) AS value FROM places p JOIN people n USING (id) WHERE n.period IN ('{FIRST}', '{LAST}') GROUP BY p.kind, n.period
    ), running AS (
        SELECT p.id, p.kind, f.category AS purpose, f.period, f.value FROM places p JOIN figures f ON f.government_id = p.id
        WHERE f.measure_id = 'wa/spending-local-services/local_running_costs' AND f.category <> ''
    ), building AS (
        SELECT p.id, p.kind, f.category AS purpose, f.period, f.value FROM places p JOIN figures f ON f.government_id = p.id
        WHERE f.measure_id = 'wa/spending-local-services/local_construction' AND f.category <> ''
    ), office_parts AS (
        SELECT p.id, p.kind, f.category AS purpose, f.period, f.value FROM places p JOIN figures f ON f.government_id = p.id
        WHERE f.measure_id = 'wa/spending-local-services/local_office_costs' AND f.category <> ''
    ), spent AS (
        SELECT * FROM running UNION ALL SELECT id, kind, '{BUILDING}', period, value FROM building
    ), offices AS (
        SELECT id, kind, SUM(value * (purpose = '{OFFICES}' AND period = '{LAST}')) / SUM(value * (purpose = '{OFFICES}' AND period = '{FIRST}')) AS office,
               SUM(value * (purpose <> '{OFFICES}' AND period = '{LAST}')) / SUM(value * (purpose <> '{OFFICES}' AND period = '{FIRST}')) AS other
        FROM running GROUP BY id, kind HAVING SUM(value * (purpose = '{OFFICES}' AND period = '{FIRST}')) > 0
    ), mine AS (
        SELECT r.id, r.kind, SUM(r.value / n.value * (r.period = '{LAST}')) AS now, SUM(r.value / n.value * t.rate * (r.period = '{FIRST}')) AS then_
        FROM running r JOIN people n USING (id, period) JOIN today t USING (period) WHERE r.period IN ('{FIRST}', '{LAST}') GROUP BY r.id, r.kind
    ), yearly AS (
        SELECT s.kind, s.period, COUNT(DISTINCT s.id) AS filed, SUM(s.value) / (SELECT SUM(n.value) FROM people n JOIN places p USING (id) WHERE p.kind = s.kind AND n.period = s.period
               AND EXISTS (SELECT 1 FROM running x WHERE x.id = n.id AND x.period = n.period)) * t.rate AS each
        FROM spent s JOIN today t USING (period) GROUP BY s.kind, s.period
    ), safety AS (
        SELECT f.period, SUM(f.value * (f.category = '{FIRE}')) AS fire, SUM(f.value * (f.category = '{POLICE}')) AS police FROM figures f WHERE f.measure_id = 'wa/spending-local-services/local_running_costs' GROUP BY f.period
    ), districts AS (
        SELECT REPLACE(f.period, 'FY', '') AS period, SUM(f.value) AS value FROM figures f JOIN governments g ON g.id = f.government_id
        WHERE f.measure_id = 'wa/spending-cities-and-counties/sao_spending' AND f.category = '' AND g.detail = 'Fire Protection District' GROUP BY 1
    ), crews AS (
        SELECT s.period, (s.fire + d.value) / n.value * t.rate AS fire, s.police / n.value * t.rate AS police
        FROM safety s JOIN districts d USING (period) JOIN people n ON n.id = 'wa' AND n.period = s.period JOIN today t ON t.period = s.period
    )
"""


def one(measure: str, category: str, period: str, place: str = "wa") -> str:
    return f"(SELECT value FROM figures WHERE government_id = '{place}' AND measure_id = '{measure}' AND category = '{category}' AND period = '{period}')"


def rate(year: str) -> str:
    return f"(SELECT rate FROM today WHERE period = '{year}')"


def head(kind: str, year: str) -> str:
    return f"(SELECT value FROM residents WHERE kind = '{kind}' AND period = '{year}')"


def each(kind: str, year: str, purpose: str = "", table: str = "spent") -> str:
    """Dollars for each resident, in 2024 dollars."""
    where = f"AND purpose = '{purpose}'" if purpose else ""
    return f"(COALESCE((SELECT SUM(value) FROM {table} WHERE kind = '{kind}' AND period = '{year}' {where}), 0) / {head(kind, year)} * {rate(year)})"


def more(kind: str, purpose: str = "", table: str = "spent") -> str:
    return f"({each(kind, LAST, purpose, table)} - {each(kind, FIRST, purpose, table)})"


def filed(names, year: str, kind: str) -> str:
    """Money taken in for each resident, in 2024 dollars."""
    return (f"(SELECT COALESCE(SUM(f.value), 0) FROM places p JOIN figures f ON f.government_id = p.id WHERE f.measure_id = 'wa/spending-cities-and-counties/sao_revenue' AND p.kind = '{kind}' AND f.period = '{year}' "
            f"AND f.category IN ({', '.join(repr(n) for n in names)})) / {head(kind, year)} * {rate(year)}")


def brought(names) -> str:
    """The change for somebody who lives in a city: the city's part plus the county's part."""
    return "(" + " + ".join(f"({filed(names, LAST, kind)}) - ({filed(names, FIRST, kind)})" for kind in ("city", "county")) + ")"


def saved(year: str, kind: str) -> str:
    return (f"(SELECT SUM(f.value) FROM places p JOIN figures f ON f.government_id = p.id WHERE f.measure_id = 'wa/spending-local-services/local_interest_by_fund' AND f.category = 'Other funds' "
            f"AND p.kind = '{kind}' AND f.period = '{year}') / {head(kind, year)} * {rate(year)}")


def alone(measure: str, category: str, place: str = "wa", start: str = FIRST) -> str:
    """The change for each resident of one place, or of the state, in 2024 dollars."""
    at = lambda year: f"{one(measure, category, year, place)} / {one('wa/about-population/population', '', year, place)} * {rate(year)}"
    return f"({at(LAST)} - {at(start)})"


def billed(*names) -> str:
    """The change in property tax billed for each resident of the state, in 2024 dollars."""
    at = lambda year: (f"(SELECT SUM(value) FROM figures WHERE government_id = 'wa' AND measure_id = 'wa/taxes-property/property_tax_billed' AND period = '{year}' "
                       f"AND category IN ({', '.join(repr(n) for n in names)})) / {one('wa/about-population/population', '', year)} * {rate(year)}")
    return f"(COALESCE({at(LAST)}, 0) - COALESCE({at(FIRST)}, 0))"


def build(db: Database) -> PageData:
    interest = "(" + " + ".join(f"({saved(LAST, kind)}) - ({saved(FIRST, kind)})" for kind in ("city", "county")) + ")"
    aid = lambda year, kind: f"(SELECT SUM(f.value) FROM places p JOIN figures f ON f.government_id = p.id WHERE f.measure_id = 'wa/spending-local-services/local_pandemic_aid' AND p.kind = '{kind}' AND f.period = '{year}')"
    # A city whose own fire spending all but ended while it kept filing.
    ended = (f"SELECT {{}} FROM running a WHERE a.kind = 'city' AND a.purpose = '{FIRE}' AND a.period = '{FIRST}' AND a.value > 500000 "
             f"AND COALESCE((SELECT value FROM running b WHERE b.id = a.id AND b.purpose = a.purpose AND b.period = '{LAST}'), 0) < 0.35 * a.value")
    crew = lambda who: f"((SELECT {who} FROM crews WHERE period = '{LAST}') - (SELECT {who} FROM crews WHERE period = '{FIRST}'))"
    middle = lambda kind: (f"SELECT AVG(now) FROM (SELECT now, ROW_NUMBER() OVER (ORDER BY now) AS n, COUNT(*) OVER () AS many FROM mine WHERE kind = '{kind}') "
                           "WHERE n IN ((many + 1) / 2, (many + 2) / 2)")
    share = lambda kind: f"SELECT 100 * SUM(value * (purpose = '{OFFICES}')) / SUM(value) FROM running WHERE period = '{LAST}' AND kind = '{kind}'"
    dollars, FIREMEN = "usd_per_person", "wa/services-fire"
    deputies = "Police officers and sheriff''s deputies"

    figures = {}
    for key, unit, period, source, sql in [
        # The whole picture.
        ("cities", "count", SPAN, PURPOSE, "SELECT COUNT(*) FROM places WHERE kind = 'city'"),
        ("counties", "count", SPAN, PURPOSE, "SELECT COUNT(*) FROM places WHERE kind = 'county'"),
        ("city_now", dollars, LAST, PURPOSE, "SELECT " + each("city", LAST)),
        ("city_was", dollars, FIRST, PURPOSE, "SELECT " + each("city", FIRST)),
        ("city_more", dollars, SPAN, PURPOSE, "SELECT " + more("city")),
        ("county_now", dollars, LAST, PURPOSE, "SELECT " + each("county", LAST)),
        ("county_was", dollars, FIRST, PURPOSE, "SELECT " + each("county", FIRST)),
        ("county_more", dollars, SPAN, PURPOSE, "SELECT " + more("county")),
        # Cities.
        ("city_built", dollars, SPAN, PURPOSE, "SELECT " + more("city", BUILDING)),
        ("city_police", dollars, SPAN, PURPOSE, "SELECT " + more("city", POLICE)),
        ("city_offices", dollars, SPAN, PURPOSE, "SELECT " + more("city", OFFICES)),
        ("streets_then", dollars, FIRST, PURPOSE, "SELECT " + each("city", FIRST, STREETS, "building")),
        ("streets_now", dollars, LAST, PURPOSE, "SELECT " + each("city", LAST, STREETS, "building")),
        # Counties.
        ("help", dollars, SPAN, PURPOSE, "SELECT " + more("county", HELP)),
        ("help_then", dollars, FIRST, PURPOSE, "SELECT " + each("county", FIRST, HELP)),
        ("help_now", dollars, LAST, PURPOSE, "SELECT " + each("county", LAST, HELP)),
        ("county_offices", dollars, SPAN, PURPOSE, "SELECT " + more("county", OFFICES)),
        ("passed_on", dollars, SPAN, PURPOSE, "SELECT " + more("county", "Money passed on to others", "office_parts")),
        ("law", dollars, SPAN, PURPOSE, "SELECT " + more("county", LAW)),
        ("health_less", dollars, SPAN, PURPOSE, "SELECT -" + more("county", HEALTH)),
        ("spokane_before", "usd", "2018", PURPOSE, "SELECT " + one("wa/spending-local-services/local_running_costs", HEALTH, "2018", "wa/spokane-county")),
        ("spokane_after", "usd", "2019", PURPOSE, "SELECT " + one("wa/spending-local-services/local_running_costs", HEALTH, "2019", "wa/spokane-county")),
        # Fire districts, and fire against police everywhere.
        ("district_people", dollars, SPAN, PURPOSE, f"SELECT {alone('wa/spending-local-services/fire_district_costs', 'Pay')} + {alone('wa/spending-local-services/fire_district_costs', 'Benefits')}"),
        ("ended", "count", SPAN, PURPOSE, ended.format("COUNT(*)")),
        ("fire", dollars, SPAN, FILINGS, "SELECT " + crew("fire")),
        ("police", dollars, SPAN, FILINGS, "SELECT " + crew("police")),
        ("ff_up", "percent", "June 2015 to June 2023", FIREMEN, f"SELECT 100 * ({one('wa/services-fire/police_fire_pension_members', 'Firefighters', '2023')} / {one('wa/services-fire/police_fire_pension_members', 'Firefighters', FIRST)} - 1)"),
        ("ff_then", "count", "June 2015", FIREMEN, "SELECT " + one("wa/services-fire/police_fire_pension_members", "Firefighters", FIRST)),
        ("ff_now", "count", "June 2023", FIREMEN, "SELECT " + one("wa/services-fire/police_fire_pension_members", "Firefighters", "2023")),
        ("officers_more", "count", "June 2015 to June 2023", FIREMEN, f"SELECT {one('wa/services-fire/police_fire_pension_members', deputies, '2023')} - {one('wa/services-fire/police_fire_pension_members', deputies, FIRST)}"),
        ("people_up", "percent", "2015 to 2023", "wa/about-population", f"SELECT 100 * ({one('wa/about-population/population', '', '2023')} / {one('wa/about-population/population', '', FIRST)} - 1)"),
        ("medical", "percent", LAST, FIREMEN, f"SELECT 100 * {one('wa/services-fire/fire_calls', 'Rescue and medical', LAST)} / {one('wa/services-fire/fire_calls', '', LAST)}"),
        ("pay_up", "percent", SPAN, FIREMEN, f"SELECT 100 * ({one('wa/services-fire/police_fire_pension_pay', '', LAST)} / {one('wa/services-fire/police_fire_pension_pay', '', FIRST)} / {rate(FIRST)} - 1)"),
        # Offices.
        ("office_cities", "count", SPAN, PURPOSE, "SELECT COUNT(*) FROM offices WHERE kind = 'city' AND office > other"),
        ("office_counties", "count", SPAN, PURPOSE, "SELECT COUNT(*) FROM offices WHERE kind = 'county' AND office > other"),
        ("office_share", "percent", LAST, PURPOSE, share("city")),
        # Seattle and King County.
        ("seattle", dollars, SPAN, AUDITED, "SELECT " + alone("wa/spending-seattle-and-king-county/audited_spending_by_function", "", SEATTLE)),
        ("king", dollars, SPAN, AUDITED, "SELECT " + alone("wa/spending-seattle-and-king-county/audited_spending_by_function", "", KING)),
        ("seattle_later", dollars, "2016 to 2024", AUDITED, "SELECT " + alone("wa/spending-seattle-and-king-county/audited_spending_by_function", "", SEATTLE, "2016")),
        ("king_later", dollars, "2016 to 2024", AUDITED, "SELECT " + alone("wa/spending-seattle-and-king-county/audited_spending_by_function", "", KING, "2016")),
        ("seattle_housing", dollars, SPAN, AUDITED, "SELECT " + alone("wa/spending-seattle-and-king-county/audited_spending_by_function", "Economic environment", SEATTLE)),
        ("seattle_safety", dollars, SPAN, AUDITED, "SELECT " + alone("wa/spending-seattle-and-king-county/audited_spending_by_function", "Public safety", SEATTLE)),
        ("king_health", dollars, SPAN, AUDITED, "SELECT " + alone("wa/spending-seattle-and-king-county/audited_spending_by_function", "Health and human services", KING)),
        # Where the money came from.
        ("sales", dollars, SPAN, FILINGS, "SELECT " + brought(MONEY["Sales tax"])),
        ("interest", dollars, SPAN, PURPOSE, "SELECT " + interest),
        ("property_less", dollars, SPAN, FILINGS, "SELECT -" + brought(MONEY["Property tax"])),
        ("federal", dollars, SPAN, FILINGS, "SELECT " + brought(MONEY["Federal money"])),
        ("aid", dollars, LAST, PURPOSE, "SELECT " + " + ".join(f"{aid(LAST, kind)} / {head(kind, LAST)}" for kind in ("city", "county"))),
        ("bill", dollars, SPAN, "wa/taxes-property", "SELECT " + billed("")),
        ("bill_schools", dollars, SPAN, "wa/taxes-property", "SELECT " + billed(*BILL["Schools"])),
        ("bill_fire", dollars, SPAN, "wa/taxes-property", "SELECT " + billed(*BILL["Fire and ambulance"])),
        ("bill_local", dollars, SPAN, "wa/taxes-property", "SELECT " + billed(*BILL["Cities"], *BILL["Counties"])),
        # Utilities.
        ("utility", dollars, LAST, FILINGS, f"SELECT SUM(f.value) / {head('city', LAST)} FROM places p JOIN figures f ON f.government_id = p.id WHERE p.kind = 'city' AND f.measure_id = 'wa/spending-cities-and-counties/sao_spending' AND f.period = '{LAST}' AND f.category IN {UTILITIES}"),
        # My place. Seattle and King County join the others there.
        ("listed", "count", SPAN, PURPOSE, "SELECT COUNT(*) + 2 FROM mine"),
        ("shrank", "count", SPAN, PURPOSE, "SELECT COUNT(*) FROM mine WHERE now < then_"),
        ("mid_city", dollars, LAST, PURPOSE, middle("city")),
        ("mid_county", dollars, LAST, PURPOSE, middle("county")),
        # For the notes.
        ("rose", "percent", SPAN, PURPOSE, f"SELECT 100 * (SUM(value * (period = '{LAST}')) / SUM(value * (period = '{FIRST}')) - 1) FROM spent"),
        ("inflation", "percent", SPAN, "wa/about-income-and-inflation", f"SELECT 100 * ({rate(FIRST)} - 1)"),
    ]:
        figures[key] = db.figure(BASE + sql, unit=unit, period=period, source_id=source)
    value = {key: figure.value for key, figure in figures.items()}
    ask = lambda sql: db.value(BASE + "SELECT " + sql)

    def stop_unless(true, words):
        if not true:
            raise AnswerError(words)

    # The charts.
    stop_unless({r["purpose"] for r in db.rows(BASE + "SELECT DISTINCT purpose FROM spent")} == PURPOSES | {BUILDING}, "the purposes changed")
    gains = {kind: {label: ask(more(kind, label)) for label in PURPOSES | {BUILDING}} for kind in ("city", "county")}
    built = {label: ask(more("city", label, "building")) for label in (STREETS, PARKS)}
    parts = [("Parks, libraries and community centers", built[PARKS]), ("Streets", built[STREETS])]
    parts.append(("Other buildings, vehicles and equipment", round(value["city_built"]) - sum(round(v) for _, v in parts)))
    city_names = {POLICE: "Police", OFFICES: "City offices", PARKS: "Running parks, libraries and recreation", STREETS: "Street repair and upkeep"}
    county_names = {POLICE: "Sheriff", OFFICES: "County offices", STREETS: "Road repair and upkeep"}

    def bars(kind, names, blue, rest):
        named = sorted(((label, v) for label, v in gains[kind].items() if label not in rest and not (kind == "city" and label == BUILDING)), key=lambda p: -p[1])
        return [Point(names.get(label, label), round(v), highlight=label in blue) for label, v in named] + [Point(REST, round(sum(gains[kind][label] for label in rest)))]

    city_points = [Point(label, round(v), part_of=BUILDING, highlight=True) for label, v in parts] + bars("city", city_names, {POLICE}, {DISPATCH, HEALTH, *SMALL})
    county_points = bars("county", county_names, {HELP}, {DISPATCH, FIRE, PARKS, *SMALL})
    fire_costs = {label: ask(alone("wa/spending-local-services/fire_district_costs", label)) for label in ("Pay", "Benefits", "Stations, engines and other large purchases", "Services bought from others", "Supplies")}
    fire_points = [Point(label, round(v), highlight=label in ("Pay", "Benefits"), part_of="Pay and benefits" if label in ("Pay", "Benefits") else "") for label, v in fire_costs.items()]
    money = {**{label: ask(brought(names)) for label, names in MONEY.items()}, INTEREST: value["interest"]}
    money_points = [Point(label, round(v), highlight=label == "Sales tax") for label, v in sorted(money.items(), key=lambda p: -p[1])]
    years = db.rows(BASE + "SELECT * FROM yearly ORDER BY period")
    by_year = {kind: {r["period"]: r["each"] for r in years if r["kind"] == kind} for kind in ("city", "county")}
    stop_unless(all(r["filed"] >= 0.98 * value["cities" if r["kind"] == "city" else "counties"] - 1 for r in years), "too many places are missing in one of the years")
    stop_unless(all(abs(by_year[k][y] - value[f"{k}_{n}"]) < 0.01 for k in by_year for y, n in ((FIRST, "was"), (LAST, "now"))), "the yearly chart no longer starts and ends at the totals on the page")
    crews = db.rows(BASE + f"SELECT * FROM crews WHERE period BETWEEN '{FIRST}' AND '{LAST}' ORDER BY period")

    # The words rest on these.
    order = {kind: sorted(gains[kind], key=lambda label: -gains[kind][label]) for kind in gains}
    stop_unless(order["city"][:2] == [BUILDING, POLICE] and set(order["city"][2:4]) == {HELP, PLANNING}, f"the order of the city chart changed: {order['city']}")
    stop_unless(order["county"][:3] == [HELP, OFFICES, BUILDING], f"the order of the county chart changed: {order['county']}")
    stop_unless(0.3 < value["city_built"] / value["city_more"] < 0.38, "construction is no longer about a third of what cities added")
    stop_unless(1.7 < ask(each("city", LAST, HELP)) / ask(each("city", FIRST, HELP)) < 2, "help for people in cities no longer nearly doubled")
    stop_unless(sum(built.values()) > 0.55 * value["city_built"], "city construction is no longer mostly parks and streets")
    stop_unless(0 < value["law"] < 10 and max(PURPOSES, key=lambda label: ask(each("county", LAST, label))) == LAW, "courts and jails are no longer the biggest county cost, or grew more")
    stop_unless(value["streets_now"] / value["streets_then"] < 1.3, "building streets no longer rose far less than the 44% beyond inflation that highway construction did")
    stop_unless(abs(gains["city"][STREETS]) < 6, "street upkeep no longer hardly changed")
    stop_unless(by_year["city"]["2022"] < by_year["city"][FIRST] and by_year["city"]["2023"] < by_year["city"]["2024"] and by_year["city"]["2024"] == max(by_year["city"].values()), f"the years changed: {by_year['city']}")
    stop_unless(by_year["county"]["2020"] == max(v for y, v in by_year["county"].items() if y < "2024") and by_year["county"]["2019"] < 1.02 * by_year["county"][FIRST], f"county years changed: {by_year['county']}")
    aided = {r["period"]: r["value"] for r in db.rows(BASE + f"SELECT period, SUM(value) AS value FROM running WHERE kind = 'county' AND purpose = '{HELP}' GROUP BY period")}
    stop_unless(max(aided, key=aided.get) == "2022" and aided["2019"] < 1.4 * aided[FIRST], "help for people did not peak in 2022, or rose earlier")
    stop_unless([r["period"] for r in crews if r["fire"] > r["police"]] == ["2021", "2022", "2023", "2024"], "fire passed police in other years")
    stop_unless(value["fire"] > 1.5 * value["police"] and gains["city"][FIRE] < gains["city"][POLICE], "fire no longer grew faster than police across the state, or slower inside cities")
    stop_unless(0 <= value["officers_more"] < 100 and value["ff_up"] > 1.8 * value["people_up"] and value["pay_up"] > 3, "hiring or pay no longer match the page")
    stop_unless(value["office_cities"] > 0.55 * value["cities"] and value["office_counties"] > 0.75 * value["counties"], "offices no longer grew faster than services in most places")
    stop_unless(round(db.value(BASE + share("county"))) == round(value["office_share"]), "offices no longer take the same share in cities and counties")
    for place in ("wa/tacoma", "wa/spokane"):
        stop_unless(ask(f"SUM(value * (period = '{LAST}')) - SUM(value * (period = '{FIRST}')) FROM running WHERE id = '{place}' AND purpose = '{OFFICES}'") < 0, f"{place} no longer reports lower office costs")
    stop_unless(max(money, key=money.get) == "Sales tax" and min(money, key=money.get) == "Fees, fines and rent", f"the order of the money chart changed: {money}")
    # City property tax hardly moved, apart from cities that handed their fire service, and part of the tax for it, to a district.
    kept = f"p.kind = 'city' AND p.id NOT IN ({ended.format('a.id')})"
    tax_at = lambda year: (f"(SELECT SUM(f.value) FROM places p JOIN figures f ON f.government_id = p.id WHERE f.measure_id = 'wa/spending-cities-and-counties/sao_revenue' AND f.category = 'Property tax' AND f.period = '{year}' AND {kept}) "
                           f"/ (SELECT SUM(n.value) FROM places p JOIN people n USING (id) WHERE n.period = '{year}' AND {kept}) * {rate(year)}")
    stop_unless(abs(ask(f"{tax_at(LAST)} / ({tax_at(FIRST)}) - 1")) < 0.03, "city property tax changed outside the fire handovers")
    stop_unless(ask(alone("wa/spending-cities-and-counties/sao_revenue", "Property tax", SEATTLE)) > 0 and ask(alone("wa/spending-cities-and-counties/sao_revenue", "Property tax", KING)) > 0, "property tax no longer rose in Seattle and King County")
    charges = ask(f"({filed(['Utility charges'], LAST, 'city')}) / ({filed(['Utility charges'], FIRST, 'city')}) - 1")
    stop_unless(-0.05 < charges < 0, "utility charges no longer rose a little less than inflation")
    for start in (FIRST, "2016"):  # Some lines moved in 2016, so the top one has to hold from both years.
        for place, label in ((SEATTLE, "Economic environment"), (KING, "Health and human services")):
            top = db.rows(BASE + f"SELECT b.category FROM figures a JOIN figures b USING (government_id, measure_id, category) WHERE a.government_id = '{place}' AND a.measure_id = 'wa/spending-seattle-and-king-county/audited_spending_by_function' "
                          f"AND a.category <> '' AND a.period = '{start}' AND b.period = '{LAST}' ORDER BY b.value / {one('wa/about-population/population', '', LAST, place)} - a.value / {one('wa/about-population/population', '', start, place)} * {rate(start)} DESC LIMIT 1")
            stop_unless(top[0]["category"] == label, f"{place} from {start}: {top}")
    grown = {kind: value[f"{kind}_more"] / value[f"{kind}_was"] for kind in ("city", "county")}
    for place, kind, later in ((SEATTLE, "city", "seattle_later"), (KING, "county", "king_later")):
        before = ask(f"{one('wa/spending-seattle-and-king-county/audited_spending_by_function', '', '2016', place)} / {one('wa/about-population/population', '', '2016', place)} * {rate('2016')}")
        stop_unless(value[later] / before > grown[kind], f"{place} no longer grew faster than the rest from 2016 as well")
    treasury = db.value(f"SELECT SUM(value) FROM figures WHERE measure_id = 'wa/spending-local-services/local_pandemic_aid' AND period IN ('{FIRST}', '2019')")
    peak = ask(" + ".join(aid("2022", kind) for kind in ("city", "county")))
    stop_unless(treasury < 1e6 and ask(" + ".join(aid(LAST, kind) for kind in ("city", "county"))) < peak, "the pandemic accounts were not empty before the pandemic, or have not shrunk")
    taxed = {label: ask(billed(*names)) for label, names in BILL.items()}
    stop_unless(abs(sum(taxed.values()) - value["bill"]) < 0.01 and max(taxed, key=taxed.get) == "Schools" and value["bill_local"] < 0.1 * value["bill"], f"the property tax bill changed: {taxed}")
    voted = [db.value(f"SELECT value FROM figures WHERE government_id = 'wa' AND measure_id = 'wa/taxes-property-votes/fire_tax_above_limit' AND period = '{y}'") for y in (FIRST, LAST)]
    stop_unless(voted[1] > 10 * voted[0], "voters no longer let far more fire taxes grow past the limit than in 2015")

    more_words = "for each resident, 2015 to 2024, after inflation"
    ahead = [Point("Cities", 100 * value["office_cities"] / value["cities"], highlight=True), Point("Counties", 100 * value["office_counties"] / value["counties"], highlight=True)]
    chart = lambda title, points, sources, note: Chart("bars", title, dollars, [Series("Change", points)], sources, plus=True, note=note)
    charts = {
        "bill": chart(f"How property tax changed {more_words}", [Point(label, round(v), highlight=label == "Schools") for label, v in sorted(taxed.items(), key=lambda p: -p[1])], ["wa/taxes-property", "wa/about-population", "wa/about-income-and-inflation"],
                      "All property tax billed in the state, with Seattle and King County, divided by everyone who lives here. It includes tax on stores, offices and land, not only homes."),
        "cities": chart(f"What cities added {more_words}", city_points, [PURPOSE, "wa/about-population", "wa/about-income-and-inflation"], "Cities outside Seattle, without utilities. A minus means they spent less."),
        "counties": chart(f"What counties added {more_words}", county_points, [PURPOSE, "wa/about-population", "wa/about-income-and-inflation"], "Counties outside King, without utilities. A minus means they spent less."),
        "districts": chart(f"What fire districts added {more_words}", fire_points, [PURPOSE, "wa/about-population", "wa/about-income-and-inflation"],
                           "All fire districts in the state, divided by everyone who lives in Washington, with or without a fire district."),
        "years": Chart("lines", "City and county spending for each resident, after inflation", dollars,
                       [Series("Cities", [Point(y, v) for y, v in by_year["city"].items()]), Series("Counties", [Point(y, v) for y, v in by_year["county"].items()])],
                       [PURPOSE, "wa/about-population", "wa/about-income-and-inflation"], lead="Cities", noun="Year",
                       note="Every year is adjusted to what a dollar bought in 2024. Outside Seattle and King County, without utilities."),
        "safety": Chart("lines", "Spending on fire and police for each resident, after inflation", dollars,
                        [Series("Fire and ambulance", [Point(r["period"], r["fire"]) for r in crews]), Series("Police and sheriffs", [Point(r["period"], r["police"]) for r in crews])],
                        [FILINGS, PURPOSE, "wa/about-population", "wa/about-income-and-inflation"], lead="Fire and ambulance", noun="Year",
                        note="The whole state, with Seattle and King County. Fire is cities, counties and fire districts, and includes ambulances. Every year is adjusted to what a dollar bought in 2024."),
        "offices": Chart("bars", "Places where office costs grew faster than the rest, 2015 to 2024", "percent", [Series("Share of places", ahead)], [PURPOSE],
                         note="Outside Seattle and King County. The rest is everything else it takes to run a city or county, without construction or utilities."),
        "money": chart(f"Where the money came from {more_words}", money_points, [FILINGS, PURPOSE, "wa/about-population", "wa/about-income-and-inflation"],
                       "For somebody who lives in a city: the city's part and the county's part added together. Outside Seattle and King County, without utility charges and what utility funds earn in interest."),
    }
    return PageData(topic="places", figures=figures, charts=charts, places={"local-spending-near-me": near_me(db, value)})


SHORT = {POLICE: "Police or sheriff", FIRE: FIRE, LAW: LAW, OFFICES: OFFICES, STREETS: "Street and road upkeep", PARKS: "Parks, libraries and culture",
         HELP: HELP, PLANNING: "Planning and permits", HEALTH: HEALTH}
AUDIT = {"Economic environment": "Housing, jobs and community development", "Physical environment": "Environment", "Judicial": "Courts"}


def near_me(db: Database, page: dict) -> Places:
    """What each place spent on each purpose for each resident in 2024, minus 2015 in 2024 dollars."""
    change = (f"SUM({{0}} / n.value * (f.period = '{LAST}')) AS now, SUM({{0}} / n.value * t.rate * (f.period = '{FIRST}')) AS then_")
    filings = BASE + (f"SELECT f.id, g.name, g.kind, g.county, f.purpose, {change.format('f.value')} FROM running f JOIN people n USING (id, period) JOIN today t USING (period) "
                      f"JOIN governments g ON g.id = f.id WHERE f.period IN ('{FIRST}', '{LAST}') GROUP BY f.id, f.purpose")
    reports = BASE + (f"SELECT f.government_id AS id, g.name, g.kind, g.county, f.category AS purpose, {change.format('f.value')} FROM figures f JOIN people n ON n.id = f.government_id AND n.period = f.period "
                      f"JOIN today t ON t.period = f.period JOIN governments g ON g.id = f.government_id WHERE f.measure_id = 'wa/spending-seattle-and-king-county/audited_spending_by_function' AND f.category <> '' "
                      f"AND f.period IN ('{FIRST}', '{LAST}') GROUP BY f.government_id, f.category")
    found: dict[str, dict] = {}
    for sql, source, names in ((filings, PURPOSE, SHORT), (reports, AUDITED, None)):
        for r in db.rows(sql):
            place = found.setdefault(r["id"], {**r, "parts": {}, "source": source, "sql": " ".join(sql.split())})
            label = names.get(r["purpose"], REST) if names else AUDIT.get(r["purpose"], r["purpose"])
            now, then = place["parts"].get(label, (0, 0))
            place["parts"][label] = now + r["now"], then + r["then_"]
    words = lambda county: f"{county.replace(', ', ' and ')} counties" if ", " in county else f"{county} County"
    rows, fewer = [], 0
    for gid, place in sorted(found.items(), key=lambda item: (item[1]["kind"], item[1]["name"])):
        now, then = (sum(p[i] for p in place["parts"].values()) for i in (0, 1))
        fewer += now < then
        figure = lambda v, period=SPAN: Figure(v, "usd_per_person", period, place["source"], place["sql"])
        gains = sorted(((a - b, label) for label, (a, b) in place["parts"].items()), reverse=True)
        own = {"now": figure(now, LAST)}
        say = "**{now}** for each resident in 2024"
        if abs(now - then) >= 1:
            own["moved"] = figure(abs(now - then))
            say += f", {{moved}} {'more' if now > then else 'less'} than in 2015 after inflation."
        else:
            say += ", about the same as in 2015 after inflation."
        top = gains[0][1] if gains[0][0] >= 1 else None
        if top:
            own["top"] = figure(gains[0][0])
            say += f" The biggest increase was {{top}} for {top[0].lower() + top[1:]}{', such as airports, buses, 911 or inspections' if top == REST else ''}."
        fire = place["parts"].get(FIRE, (0, 0))
        if place["kind"] == "city" and gid != SEATTLE and fire[1] > 40 and fire[0] < 0.35 * fire[1]:
            say += " Its own fire spending nearly ended, which usually means a fire district took over."
        if gid in (SEATTLE, KING):
            say += " This comes from its own audited report, which groups costs differently and includes construction, so don't compare it with other places."
        slug = gid.rsplit("/", 1)[-1]
        shown = sorted((Point(label, round(a - b, 2), highlight=label == top) for label, (a, b) in place["parts"].items() if label != REST and max(a, b) >= 5), key=lambda p: -p.value)
        if REST in place["parts"] or not shown:
            a, b = place["parts"].get(REST, (0, 0))
            shown.append(Point(REST, round(a - b, 2), highlight=top == REST))
        rows.append(PlaceRow(id=slug, kind=place["kind"], name=place["name"], sub=words(place["county"]) if place["kind"] == "city" else "",
                             county=place["county"].split(", ")[0].lower().replace(" ", "-") + "-county", figures=own, link=f"/wa/{slug}", bars=shown, say=say))
    if (len(rows), fewer) != (page["listed"], page["shrank"]):
        raise AnswerError(f"the picker has {len(rows)} places and {fewer} that shrank, but the page says {page['listed']} and {page['shrank']}")
    return Places(
        question="What does it cost to run {place}?", sentence="", start="kent",
        chart={"kind": "bars", "unit": "usd_per_person", "plus": True, "noun": "Service", "series_name": "Change for each resident", "source_ids": [PURPOSE, AUDITED, "wa/about-population", "wa/about-income-and-inflation"],
               "title": "What {place} added for each resident, 2015 to 2024, after inflation",
               "note": "Not counting utilities, debt payments or construction, except in Seattle and King County, where construction is a line of its own. "
                       "A big rise beside a big drop often means a place changed how it labels its costs."},
        rows=rows)
