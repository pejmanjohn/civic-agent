"""Every local government in the country, by county, by kind and by what it does, and what special districts spend."""

from engine.answers import Chart, PageData, Places, Point, Series

SOURCE, MONEY_SOURCE = "us/about-governments", "us/spending-governments"
LISTED, SPENT = "June 2026", "budget years that ended from July 2021 to June 2022"

LOCAL = "('county','city','town','school','district')"
# The Census Bureau's own list. Washington's rows from its state auditor and Puerto Rico's towns have no Census number.
ON_LIST = f"census_id <> '' AND kind IN {LOCAL}"
# The bureau's own totals for the country and each state. They count the dormant ones, and Washington, D.C. as a city.
OFFICIAL = "FROM f WHERE measure = 'about-governments/listed'"
KIND = {"county": "Counties", "city": "Cities, villages and boroughs", "town": "Towns and townships",
        "school": "School and college districts", "district": "Special districts"}

# One row for each county government, counting the county itself. Dormant governments are left out.
COUNTIES = f"""SELECT k.pk, k.id, k.state, k.population AS people, 1 + count(p.pk) AS n, count(CASE WHEN p.kind = 'city' THEN 1 END) AS cities,
  count(CASE WHEN p.kind = 'town' THEN 1 END) AS towns, count(CASE WHEN p.kind = 'school' THEN 1 END) AS schools,
  count(CASE WHEN p.kind = 'district' THEN 1 END) AS districts
  FROM places k LEFT JOIN counties c ON c.county = k.pk
  LEFT JOIN places p ON p.pk = c.place AND p.active = 1 AND p.census_id <> '' AND p.kind IN ('city','town','school','district')
  WHERE k.kind = 'county' AND k.active = 1 AND k.census_id <> '' GROUP BY k.pk"""
STATES = f"SELECT id, name, value AS n, 1.0 * reg_pop / value AS people_each {OFFICIAL} AND category = '' AND kind = 'state' AND id <> 'dc'"
IN_COUNTY = """FROM counties c JOIN places k ON k.pk = c.county JOIN places p ON p.pk = c.place
  WHERE k.id = ? AND p.active = 1 AND p.census_id <> '' AND p.kind = 'district'"""
MONEY = "FROM f WHERE measure = 'spending-governments/spending' AND category = '' AND period = 'FY2022' AND kind = '{}'"

HARRIS, FAIRFAX = "tx/harris-county", "va/fairfax-county"

WORDS = {
    "Local Fire Protection": "fire protection", "Water Supply Utility": "water", "Drainage": "drainage", "Sewerage": "sewers",
    "Sewerage and Water Supply": "water and sewers", "Housing and Community Development": "housing", "Cemeteries": "cemeteries",
    "Soil and Water Conservation": "soil and water conservation", "Libraries": "libraries", "Parks and Recreation": "parks",
    "Highways": "roads", "Irrigation": "irrigation", "Health": "health", "Hospitals": "hospitals", "Flood Control": "flood control",
    "Solid Waste Management": "garbage", "Air Transportation": "airports", "Public Mass Transit Utility": "transit",
}
# New York, Wisconsin and New England call them towns. Everywhere else they are townships.
TOWNS = {"ct", "ma", "me", "nh", "ny", "ri", "vt", "wi"}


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
    money = lambda sql, unit="usd": db.figure(sql, unit=unit, period=SPENT, source_id=MONEY_SOURCE, status="estimated")
    official = lambda kind, place="us": f"SELECT value {OFFICIAL} AND id = '{place}' AND category = '{KIND.get(kind, '')}'"
    districts = MONEY.format("district")

    figures = {
        "harris": count(f"SELECT n FROM ({COUNTIES}) WHERE id = ?", HARRIS),
        "fairfax": count(f"SELECT n FROM ({COUNTIES}) WHERE id = ?", FAIRFAX),
        "harris_utility": count(f"SELECT count(*) {IN_COUNTY} AND (p.name LIKE '%Utility%' OR p.name LIKE '%MUD%' "
                                "OR p.name LIKE '%Water%' OR p.name LIKE '%WCID%')", HARRIS),
        "harris_districts": count(f"SELECT districts FROM ({COUNTIES}) WHERE id = ?", HARRIS),
        "harris_schools": count(f"SELECT schools FROM ({COUNTIES}) WHERE id = ?", HARRIS),
        "typical_county": count(f"WITH c AS ({COUNTIES}) SELECT n FROM c ORDER BY n LIMIT 1 OFFSET (SELECT count(*) / 2 FROM c)"),
        "total": count(official("")),
        "districts": count(official("district")),
        "dormant": count(f"SELECT count(*) FROM places WHERE {ON_LIST} AND active = 0"),
        "spent": money(f"SELECT sum(value) {districts}"),
        "spent_each": money(f"SELECT sum(value) / (SELECT value FROM f WHERE id = 'us' AND measure = 'about-population/population' "
                            f"AND category = '' AND period = '2022') {districts}", "usd_per_person"),
        "reported": money(f"SELECT count(*) {districts}", "count"),
        "large": money(f"SELECT count(*) {districts} AND value >= 100000000", "count"),
        "large_share": money(f"SELECT 100.0 * sum(CASE WHEN value >= 100000000 THEN value END) / sum(value) {districts}", "percent"),
        "filled": money(f"SELECT 100.0 * sum(CASE WHEN status = 'estimated' THEN value END) / sum(value) {districts}", "percent"),
    }

    both = {r["id"]: r for r in db.rows(f"SELECT * FROM ({COUNTIES}) WHERE id IN (?, ?)", HARRIS, FAIRFAX)}
    side = lambda name, r: Series(name, [Point("Special districts", r["districts"], sub="one job, such as water or fire"), Point("Cities and towns", r["cities"] + r["towns"]),
                                         Point("School and college districts", r["schools"]), Point("The county itself", 1)])
    kinds = [("Special districts", "district", True), ("Cities, villages and boroughs", "city", False), ("Townships and towns", "town", False),
             ("School and college districts", "school", False), ("Counties", "county", False)]
    number = lambda k: db.value(official(k))

    charts = {
        "two": Chart("tally", "All {harris} in Harris County and all {fairfax} in Fairfax County, one mark for each", "count",
                     [side("Harris County, Texas", both[HARRIS]), side("Fairfax County, Virginia", both[FAIRFAX])], [SOURCE],
                     note="Each one covers part of its county, and some cover all of it. You live under a few of them."),
        "kinds": Chart("bars", "Local governments in the United States", "count",
                       [Series("Governments", [Point(label, number(k), highlight=hot) for label, k, hot in kinds])], [SOURCE]),
    }

    on_list = dict(unit="count", period=LISTED, source_id=SOURCE)
    rows = db.place_rows(YOURS, say=county_words, **{name: on_list for name in ("n", "cities", "towns", "schools", "districts", "middle", "job_count")})
    rows += db.place_rows(STATES, say=lambda r: "{place} has **{n}** local governments, one for every {people_each} people.",
                          n=on_list, people_each=on_list)
    places = {"governments": Places("How many governments does {place} have?", "", HARRIS, {}, rows)}
    return PageData("places", figures, charts, places)
