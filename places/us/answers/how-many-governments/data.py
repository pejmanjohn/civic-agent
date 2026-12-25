"""Every local government in the country, by county, by kind and by what it does, and what special districts spend."""

from engine.answers import Chart, PageData, Places, Point, Series

# The directory of governments has no source record of its own yet. Both come from the Census of Governments.
SOURCE = "us/spending-governments"
LISTED, SPENT = "June 2026", "2022"

LOCAL = "('county','city','town','school','district')"
# The Census Bureau's own list. Washington's rows from its state auditor and Puerto Rico's towns have no Census number.
ON_LIST = f"census_id <> '' AND kind IN {LOCAL}"
# The bureau counts Washington, D.C. as a city. Here it is a state.
COUNTED = f"census_id <> '' AND (kind IN {LOCAL} OR id = 'dc')"

# One row for each county government, counting the county itself. Dormant governments are left out.
COUNTIES = f"""SELECT k.pk, k.id, k.state, k.population AS people, 1 + count(p.pk) AS n, count(CASE WHEN p.kind = 'city' THEN 1 END) AS cities,
  count(CASE WHEN p.kind = 'town' THEN 1 END) AS towns, count(CASE WHEN p.kind = 'school' THEN 1 END) AS schools,
  count(CASE WHEN p.kind = 'district' THEN 1 END) AS districts
  FROM places k LEFT JOIN counties c ON c.county = k.pk
  LEFT JOIN places p ON p.pk = c.place AND p.active = 1 AND p.census_id <> '' AND p.kind IN ('city','town','school','district')
  WHERE k.kind = 'county' AND k.active = 1 AND k.census_id <> '' GROUP BY k.pk"""
STATES = f"""SELECT s.id, s.name, count(*) AS n, 1.0 * s.population / count(*) AS people_each
  FROM places p JOIN places s ON s.id = p.state WHERE p.active = 1 AND p.census_id <> '' AND p.kind IN {LOCAL} AND s.id <> 'dc' GROUP BY s.id"""
IN_COUNTY = """FROM counties c JOIN places k ON k.pk = c.county JOIN places p ON p.pk = c.place
  WHERE k.id = ? AND p.active = 1 AND p.census_id <> '' AND p.kind = 'district'"""
MONEY = "FROM f WHERE measure = 'spending-governments/spending' AND category = '' AND period = 'FY2022' AND kind = '{}'"

HARRIS, FAIRFAX = "tx/harris-county", "va/fairfax-county"

WATER = ("Water Supply Utility", "Sewerage", "Sewerage and Water Supply", "Drainage", "Irrigation", "Flood Control",
         "Natural Resources and Water Supply", "Reclamation")
JOBS = {
    "Water, sewers, drainage and floods": WATER,
    "Fire protection": ("Local Fire Protection", "Fire Protection and Water Supply"),
    "Several jobs at once": ("Other Multi-Function Districts",),
    "Housing and development": ("Housing and Community Development",),
    "Soil conservation": ("Soil and Water Conservation",),
    "Cemeteries": ("Cemeteries",),
    "Libraries": ("Libraries",),
    "Hospitals and health": ("Hospitals", "Health"),
    "Parks": ("Parks and Recreation",),
    "Roads": ("Highways", "Toll Highways"),
}
WORDS = {
    "Local Fire Protection": "fire protection", "Water Supply Utility": "water", "Drainage": "drainage", "Sewerage": "sewers",
    "Sewerage and Water Supply": "water and sewers", "Housing and Community Development": "housing", "Cemeteries": "cemeteries",
    "Soil and Water Conservation": "soil and water conservation", "Libraries": "libraries", "Parks and Recreation": "parks",
    "Highways": "roads", "Irrigation": "irrigation", "Health": "health", "Hospitals": "hospitals", "Flood Control": "flood control",
    "Solid Waste Management": "garbage", "Air Transportation": "airports", "Public Mass Transit Utility": "transit",
}
# New York, Wisconsin and New England call them towns. Everywhere else they are townships.
TOWNS = {"ct", "ma", "me", "nh", "ny", "ri", "vt", "wi"}
BIGGEST = {
    "nc/districts/charlotte-mecklenburg-hospital-authority": ("Charlotte's public hospital system", "North Carolina"),
    "ca/districts/los-angeles-county-metro-transit-authority": ("Los Angeles County's transit agency", "California"),
    "ny/districts/new-york-and-new-jersey-port-authority": ("Port Authority of New York and New Jersey", ""),
    "ca/districts/inland-empire-health-plan": ("Inland Empire Health Plan", "a health plan in California"),
    "ca/districts/san-francisco-bay-area-rapid-transit-district": ("BART, the San Francisco Bay Area's trains", "California"),
}


def names(functions):
    return "(" + ",".join(f"'{name}'" for name in functions) + ")"


def some(count, column, one, many):
    return f"one {one}" if count == 1 else f"{{{column}}} {many}"


def county_words(r):
    town = "town" if r["id"][:2] in TOWNS else "township"
    kinds = [some(r[column], column, one, many) for column, one, many in (
        ("cities", "city", "cities"), ("towns", town, town + "s"), ("schools", "school district", "school districts"),
        ("districts", "special district", "special districts")) if r[column]]
    if not kinds:
        return "{place} has **one** local government on the Census Bureau's list: the county itself."
    parts = ["the county itself", *kinds]
    text = "{place} has **{n}** local governments: " + ", ".join(parts[:-1]) + " and " + parts[-1] + "."
    if r["middle"] is not None:
        text += " A typical county with about as many people has {middle}."
    if r["job"] in WORDS and r["job_count"] > 2:
        text += f" Among special districts that do one job, the most common is {WORDS[r['job']]}, with {{job_count}}."
    return text


# The middle count among counties with half to twice as many people, when there are ten or more.
YOURS = f"""WITH c AS ({COUNTIES}),
  peers AS (SELECT a.pk, b.n, row_number() OVER (PARTITION BY a.pk ORDER BY b.n) AS place, count(*) OVER (PARTITION BY a.pk) AS size
    FROM c a JOIN c b ON b.pk <> a.pk AND b.people BETWEEN a.people / 2.0 AND a.people * 2.0),
  jobs AS (SELECT c.county, p.function, count(*) AS many, row_number() OVER (PARTITION BY c.county ORDER BY count(*) DESC) AS place,
    lead(count(*)) OVER (PARTITION BY c.county ORDER BY count(*) DESC) AS next
    FROM counties c JOIN places p ON p.pk = c.place WHERE p.active = 1 AND p.census_id <> '' AND p.kind = 'district' AND p.function NOT LIKE 'Other %-Function%' AND p.function NOT LIKE 'Other Single%' GROUP BY 1, 2)
  SELECT c.id, c.n, c.cities, c.towns, c.schools, c.districts, m.n AS middle, j.function AS job, j.many AS job_count
  FROM c LEFT JOIN peers m ON m.pk = c.pk AND m.size >= 10 AND m.place = (m.size + 1) / 2
  LEFT JOIN jobs j ON j.county = c.pk AND j.place = 1 AND j.many > coalesce(j.next, 0)"""


def build(db):
    count = lambda sql, *params: db.figure(sql, *params, unit="count", period=LISTED, source_id=SOURCE)
    money = lambda sql, unit="usd": db.figure(sql, unit=unit, period=SPENT, source_id=SOURCE, status="estimated")
    kind = lambda k: f"SELECT count(*) FROM places WHERE census_id <> '' AND kind = '{k}'"
    districts = MONEY.format("district")

    figures = {
        "harris": count(f"SELECT n FROM ({COUNTIES}) WHERE id = ?", HARRIS),
        "fairfax": count(f"SELECT n FROM ({COUNTIES}) WHERE id = ?", FAIRFAX),
        "harris_utility": count(f"SELECT count(*) {IN_COUNTY} AND (p.name LIKE '%Utility%' OR p.name LIKE '%MUD%' "
                                "OR p.name LIKE '%Water%' OR p.name LIKE '%WCID%')", HARRIS),
        "harris_districts": count(f"SELECT districts FROM ({COUNTIES}) WHERE id = ?", HARRIS),
        "harris_schools": count(f"SELECT schools FROM ({COUNTIES}) WHERE id = ?", HARRIS),
        "typical_county": count(f"WITH c AS ({COUNTIES}) SELECT n FROM c ORDER BY n LIMIT 1 OFFSET (SELECT count(*) / 2 FROM c)"),
        "total": count(f"SELECT count(*) FROM places WHERE {COUNTED}"),
        "districts": count(kind("district")),
        "schools": count(kind("school")),
        "dormant": count(f"SELECT count(*) FROM places WHERE {ON_LIST} AND active = 0"),
        "water": count(f"SELECT count(*) FROM places WHERE census_id <> '' AND kind = 'district' AND function IN {names(WATER)}"),
        "dakota": count(f"SELECT people_each FROM ({STATES}) WHERE id = 'nd'"),
        "dakota_all": count(f"SELECT n FROM ({STATES}) WHERE id = 'nd'"),
        "hawaii": count(f"SELECT people_each FROM ({STATES}) WHERE id = 'hi'"),
        "dakota_towns": count("SELECT count(*) FROM places WHERE census_id <> '' AND kind = 'town' AND state = 'nd' AND active = 1"),
        "town_states": count("SELECT count(DISTINCT state) FROM places WHERE census_id <> '' AND kind = 'town'"),
        "spent": money(f"SELECT sum(value) {districts}"),
        "spent_each": money(f"SELECT sum(value) / (SELECT value FROM f WHERE id = 'us' AND measure = 'about-population/population' "
                            f"AND category = '' AND period = '2022') {districts}", "usd_per_person"),
        "cents": db.figure(f"SELECT 100.0 * sum(value) / (SELECT sum(value) {MONEY.format('city')}) {districts}", unit="count", period=SPENT,
                           source_id=SOURCE, status="estimated"),
        "reported": count(f"SELECT count(*) {districts}"),
        "typical": money(f"SELECT value {districts} ORDER BY value LIMIT 1 OFFSET (SELECT count(*) / 2 {districts})"),
        "large": count(f"SELECT count(*) {districts} AND value >= 100000000"),
        "large_share": money(f"SELECT 100.0 * sum(CASE WHEN value >= 100000000 THEN value END) / sum(value) {districts}", "percent"),
        "filled": money(f"SELECT 100.0 * sum(CASE WHEN status = 'estimated' THEN value END) / sum(value) {districts}", "percent"),
    }

    both = {r["id"]: r for r in db.rows(f"SELECT * FROM ({COUNTIES}) WHERE id IN (?, ?)", HARRIS, FAIRFAX)}
    side = lambda name, r: Series(name, [Point("Special districts", r["districts"], sub="one job, such as water or fire"), Point("Cities and towns", r["cities"] + r["towns"]),
                                         Point("School and college districts", r["schools"]), Point("The county itself", 1)])
    kinds = [("Special districts", "district", True), ("Cities, villages and boroughs", "city", False), ("Townships and towns", "town", False),
             ("School and college districts", "school", False), ("Counties", "county", False)]
    number = lambda k: db.value(f"SELECT count(*) FROM places WHERE census_id <> '' AND (kind = '{k}' OR '{k}' = 'city' AND id = 'dc')")
    job = lambda functions: db.value(f"SELECT count(*) FROM places WHERE census_id <> '' AND kind = 'district' AND function IN {names(functions)}")
    biggest = db.rows(f"SELECT id, value {districts} ORDER BY value DESC LIMIT {len(BIGGEST)}")
    if [r["id"] for r in biggest] != list(BIGGEST):
        raise ValueError("the five special districts that spent the most have changed")

    charts = {
        "two": Chart("tally", "Every local government in two counties, one mark for each", "count",
                     [side("Harris County, Texas", both[HARRIS]), side("Fairfax County, Virginia", both[FAIRFAX])], [SOURCE],
                     note="Every local government that covers any part of the county. You live under a few of them."),
        "kinds": Chart("bars", "Local governments in the United States", "count",
                       [Series("Governments", [Point(label, number(k), highlight=hot) for label, k, hot in kinds])], [SOURCE]),
        "jobs": Chart("bars", "What special districts do", "count",
                      [Series("Special districts", sorted((Point(label, job(f), highlight=f is WATER) for label, f in JOBS.items()), key=lambda p: -p.value))], [SOURCE],
                      note="The ten most common jobs."),
        "biggest": Chart("bars", "The five special districts that spent the most", "usd",
                         [Series("Spent", [Point(BIGGEST[r["id"]][0], r["value"], sub=BIGGEST[r["id"]][1]) for r in biggest])], [SOURCE],
                         note="The Census Bureau estimated part of the health plan's figure."),
    }

    on_list = dict(unit="count", period=LISTED, source_id=SOURCE)
    rows = db.place_rows(YOURS, say=county_words, **{name: on_list for name in ("n", "cities", "towns", "schools", "districts", "middle", "job_count")})
    rows += db.place_rows(STATES, say=lambda r: "{place} has **{n}** local governments, one for every {people_each} people.",
                          n=on_list, people_each=on_list)
    places = {"governments": Places("How many governments does {place} have?", "", HARRIS, {}, rows)}
    return PageData("places", figures, charts, places)
