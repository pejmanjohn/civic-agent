"""The special districts in each county: how many, what they do, what they spent and which spent the most."""

from engine.answers import Chart, PageData, Places, Point, Series

SOURCE, MONEY_SOURCE = "us/about-governments", "us/spending-governments"
LISTED, SPENT = "June 2026", "budget years that ended from July 2021 to June 2022"

# The bureau's own totals for the country and each state. They count the dormant ones.
OFFICIAL = "FROM f WHERE measure = 'about-governments/listed'"
MONEY = "FROM f WHERE measure = 'spending-governments/spending' AND category = '' AND period = 'FY2022' AND kind = 'district'"
TAXED = "FROM f WHERE measure = 'spending-governments/revenue' AND category = 'Property tax' AND period = 'FY2022' AND kind = 'district' AND value > 0"
# Every special district on the Census Bureau's list that is still at work, under the one county the list puts it in.
DISTRICTS = f"""d AS MATERIALIZED (
    SELECT c.county, p.pk, p.id, p.name, p.function, s.value AS spent
    FROM counties c JOIN places p ON p.pk = c.place AND p.active = 1 AND p.census_id <> '' AND p.kind = 'district'
    LEFT JOIN (SELECT pk, value {MONEY}) s ON s.pk = p.pk)"""
# One row for each county government. `n` counts every city, town, school district and special district in it, and the county.
COUNTIES = f"""SELECT k.pk, k.id, k.state, k.population AS people, 1 + count(p.pk) AS n, count(CASE WHEN p.kind = 'district' THEN 1 END) AS districts
  FROM places k LEFT JOIN counties c ON c.county = k.pk
  LEFT JOIN places p ON p.pk = c.place AND p.active = 1 AND p.census_id <> '' AND p.kind IN ('city','town','school','district')
  WHERE k.kind = 'county' AND k.active = 1 AND k.census_id <> '' GROUP BY k.pk"""
IN_COUNTY = """FROM counties c JOIN places k ON k.pk = c.county JOIN places p ON p.pk = c.place
  WHERE k.id = ? AND p.active = 1 AND p.census_id <> '' AND p.kind = 'district'"""

HARRIS, FAIRFAX = "tx/harris-county", "va/fairfax-county"
MANY_JOBS, SOME_JOB = "Other Multi-Function Districts", "Other Single Function Districts"

# What a district is for, in the words that follow "12 are for".
WORDS = {
    "Local Fire Protection": "fire protection", "Water Supply Utility": "water", "Drainage": "drainage", "Sewerage": "sewers",
    "Sewerage and Water Supply": "water and sewers", "Housing and Community Development": "housing", "Cemeteries": "cemeteries",
    "Soil and Water Conservation": "soil and water conservation", "Libraries": "libraries", "Parks and Recreation": "parks",
    "Highways": "roads", "Irrigation": "irrigation", "Health": "health", "Hospitals": "hospitals", "Flood Control": "flood control",
    "Solid Waste Management": "garbage", "Air Transportation": "airports", "Public Mass Transit Utility": "transit",
    "Other Natural Resources": "natural resources", "Natural Resources and Water Supply": "natural resources and water",
    "Industrial Development": "industrial development", "Education": "education", "Electric Power Utility": "electric power",
    "Miscellaneous Commercial Activities": "commercial activities", "Reclamation": "land reclamation",
    "Sea and Inland Port Facilities": "ports", "Gas Supply Utility": "gas", "Public Welfare Institutions": "welfare institutions",
    "Fire Protection and Water Supply": "fire protection and water", "Mortgage Credit": "mortgage credit", "Police Protection": "police",
    "Correctional Institutions": "jails", "Parking Facilities": "parking", "Toll Highways": "toll roads",
    "Other Public Welfare": "public welfare", "Other Corrections": "corrections", MANY_JOBS: "more than one job",
}

# Each county's count, the middle count among counties with half to twice as many people (when there are ten or more),
# its three most common jobs, and what the districts with a spending figure spent.
YOURS = f"""WITH {DISTRICTS},
  k AS MATERIALIZED (SELECT k.pk, k.id, k.state, k.population AS people, count(d.pk) AS districts, count(d.spent) AS reported, sum(d.spent) AS spent
    FROM places k LEFT JOIN d ON d.county = k.pk WHERE k.kind = 'county' AND k.active = 1 AND k.census_id <> '' GROUP BY k.pk),
  peers AS (SELECT a.pk, b.districts, row_number() OVER (PARTITION BY a.pk ORDER BY b.districts) AS place, count(*) OVER (PARTITION BY a.pk) AS size
    FROM k a JOIN k b ON b.pk <> a.pk AND b.people BETWEEN a.people / 2.0 AND a.people * 2.0),
  jobs AS (SELECT county, function, count(*) AS many, row_number() OVER (PARTITION BY county ORDER BY count(*) DESC, function) AS place
    FROM d WHERE function <> '{SOME_JOB}' GROUP BY 1, 2),
  big AS (SELECT county, name, spent, row_number() OVER (PARTITION BY county ORDER BY spent DESC, name) AS place FROM d WHERE spent IS NOT NULL)
  SELECT k.id, k.pk, k.state, k.districts, m.districts AS middle, k.reported, k.spent,
    (SELECT count(*) FROM k o WHERE o.state = k.state AND o.districts > k.districts) AS more, (SELECT count(*) FROM k o WHERE o.state = k.state) AS in_state, b.name AS top_name, b.spent AS top,
    b2.name AS second_name, b2.spent AS second, b3.name AS third_name, b3.spent AS third, j1.function AS job1, j1.many AS many1, j2.function AS job2, j2.many AS many2, j3.function AS job3, j3.many AS many3
  FROM k LEFT JOIN peers m ON m.pk = k.pk AND m.size >= 10 AND m.place = (m.size + 1) / 2
  LEFT JOIN jobs j1 ON j1.county = k.pk AND j1.place = 1 LEFT JOIN jobs j2 ON j2.county = k.pk AND j2.place = 2
  LEFT JOIN jobs j3 ON j3.county = k.pk AND j3.place = 3 LEFT JOIN big b ON b.county = k.pk AND b.place = 1
  LEFT JOIN big b2 ON b2.county = k.pk AND b2.place = 2 LEFT JOIN big b3 ON b3.county = k.pk AND b3.place = 3"""
# Each state: the bureau's own count, and the county with the most.
STATES = f"""WITH {DISTRICTS},
  k AS (SELECT k.id, k.state, k.name, k.population, count(d.pk) AS districts FROM places k JOIN d ON d.county = k.pk
    WHERE k.kind = 'county' AND k.active = 1 AND k.census_id <> '' GROUP BY k.pk),
  first AS (SELECT *, row_number() OVER (PARTITION BY state ORDER BY districts DESC, population DESC) AS place FROM k)
  SELECT s.id, s.value AS n, 1.0 * s.reg_pop / s.value AS people_each, first.id AS top_id, first.name AS top_name, first.districts AS top_n
  FROM f AS s LEFT JOIN first ON first.state = s.id AND first.place = 1
  WHERE s.measure = 'about-governments/listed' AND s.category = 'Special districts' AND s.kind = 'state' AND s.id <> 'dc' AND s.value > 0"""


def jobs(r):
    """"12 are for fire protection, 8 are for water and one is for libraries." Only when the commonest job has two or more."""
    found = [(i, r[f"job{i}"], r[f"many{i}"]) for i in (1, 2, 3) if r[f"job{i}"]]
    if not found or found[0][2] < 2 or r["districts"] < 3:
        return ""
    def one(i, job, many):
        verb = ("has" if many == 1 else "have") if job == MANY_JOBS else ("is for" if many == 1 else "are for")
        return ("one" if many == 1 else f"{{many{i}}}") + f" {verb} {WORDS[job]}"
    said = [one(*f) for f in found]
    return " Of them, " + (said[0] if len(said) == 1 else ", ".join(said[:-1]) + " and " + said[-1]) + "."


def county_words(r):
    if not r["districts"]:
        return "{place} has **no** special districts on the Census Bureau's list. The county, its cities and its school districts do the work."
    typical = " A typical county with about as many people has {middle}." if r["middle"] is not None else ""
    if r["districts"] == 1:
        money = " It spent {spent} in one budget year." if r["reported"] else ""
        return "{place} has **one** special district on the Census Bureau's list" + (": {top_name}." if r["reported"] else ".") + money + typical
    text = "{place} has **{districts}** special districts. Each has its own board and its own budget, apart from the county and its cities." + jobs(r)
    if r["state"] not in ("la", "ak") and r["in_state"] >= 5:  # Louisiana has parishes and Alaska has boroughs
        text += " No county in the state has more." if not r["more"] else " In the state, {more} of {in_state} counties have more."
    if r["reported"] == r["districts"]:
        text += " Together they spent {spent} in one budget year."
    elif r["reported"] > 1:
        text += " For {reported} of them we have spending on file: {spent} in one budget year."
    elif r["reported"] == 1:
        text += " Only one has spending on file: {top_name}, at {top}."
    return text + typical


def state_words(r):
    most = f" {r['top_name']} has the most, with {{top_n}}." if r["top_n"] and r["top_n"] > 1 else ""
    return "{place} has **{n}** special districts, one for every {people_each} people." + most


def build(db):
    # The page says in words that no county has more special districts than Harris County. Stop the build if that changes.
    if db.rows(f"SELECT id FROM ({COUNTIES}) ORDER BY districts DESC LIMIT 1")[0]["id"] != HARRIS:
        raise ValueError("Harris County no longer has the most special districts. See the section 'Which county has the most?'")
    count = lambda sql, *params: db.figure(sql, *params, unit="count", period=LISTED, source_id=SOURCE)
    money = lambda sql, unit="usd": db.figure(sql, unit=unit, period=SPENT, source_id=MONEY_SOURCE, status="estimated")
    official = lambda kind: f"SELECT value {OFFICIAL} AND id = 'us' AND category = '{kind}'"

    figures = {
        "harris": count(f"SELECT n FROM ({COUNTIES}) WHERE id = ?", HARRIS),
        "fairfax": count(f"SELECT n FROM ({COUNTIES}) WHERE id = ?", FAIRFAX),
        "harris_districts": count(f"SELECT districts FROM ({COUNTIES}) WHERE id = ?", HARRIS),
        "fairfax_districts": count(f"SELECT districts FROM ({COUNTIES}) WHERE id = ?", FAIRFAX),
        "harris_utility": count(f"SELECT count(*) {IN_COUNTY} AND (p.name LIKE '%Utility%' OR p.name LIKE '%MUD%' "
                                "OR p.name LIKE '%Water%' OR p.name LIKE '%WCID%')", HARRIS),
        "typical_county": count(f"WITH c AS ({COUNTIES}) SELECT districts FROM c ORDER BY districts LIMIT 1 OFFSET (SELECT count(*) / 2 FROM c)"),
        "total": count(official("")),
        "districts": count(official("Special districts")),
        "dormant": count("SELECT count(*) FROM places WHERE census_id <> '' AND kind = 'district' AND active = 0"),
        "spent": money(f"SELECT sum(value) {MONEY}"),
        "spent_each": money(f"SELECT sum(value) / (SELECT value FROM f WHERE id = 'us' AND measure = 'about-population/population' "
                            f"AND category = '' AND period = '2022') {MONEY}", "usd_per_person"),
        "reported": money(f"SELECT count(*) {MONEY}", "count"),
        "large": money(f"SELECT count(*) {MONEY} AND value >= 100000000", "count"),
        "large_share": money(f"SELECT 100.0 * sum(CASE WHEN value >= 100000000 THEN value END) / sum(value) {MONEY}", "percent"),
        "taxing_share": money(f"SELECT 100.0 * (SELECT count(*) {TAXED}) / count(*) FROM f WHERE measure = 'spending-governments/revenue' AND category = '' "
                              "AND period = 'FY2022' AND kind = 'district'", "percent"),
        "filled": money(f"SELECT sum(value * (SELECT s.value FROM f s WHERE s.pk = f.pk AND s.measure = 'spending-governments/estimated_share' AND s.category = 'Spending' AND s.period = f.period)) / sum(value) {MONEY}", "percent"),
    }

    both = {r["id"]: r for r in db.rows(f"SELECT * FROM ({COUNTIES}) WHERE id IN (?, ?)", HARRIS, FAIRFAX)}
    side = lambda name, r: Series(name, [Point("Special districts", r["districts"], sub="one job, such as water or fire"),
                                         Point("Cities, towns, school districts and the county", r["n"] - r["districts"])])
    by_job = db.rows("SELECT function, count(*) AS n FROM places WHERE census_id <> '' AND kind = 'district' AND active = 1 GROUP BY 1 ORDER BY 2 DESC")
    named = [r for r in by_job if r["function"] not in (MANY_JOBS, SOME_JOB)][:7]
    rest = sum(r["n"] for r in by_job) - sum(r["n"] for r in named) - sum(r["n"] for r in by_job if r["function"] == MANY_JOBS)
    charts = {
        "two": Chart("tally", "Harris County and Fairfax County: one mark for each special district, city, school district and the county itself", "count",
                     [side("Harris County, Texas", both[HARRIS]), side("Fairfax County, Virginia", both[FAIRFAX])], [SOURCE],
                     note="Each one covers part of its county, and some cover all of it. You live in only a few of them."),
        "jobs": Chart("bars", "What the country's special districts are for", "count",
                      [Series("Special districts", [*(Point(WORDS[r["function"]].capitalize(), r["n"]) for r in named),
                                                    Point("More than one job", next(r["n"] for r in by_job if r["function"] == MANY_JOBS)),
                                                    Point("Every other job", rest)])], [SOURCE],
                      note="Districts at work in June 2026. The Census Bureau gives each one a main job."),
    }

    on_list, spent = dict(unit="count", period=LISTED, source_id=SOURCE), dict(unit="usd", period=SPENT, source_id=MONEY_SOURCE, status="estimated")
    found = {r["id"]: r for r in db.rows(YOURS)}
    rows = db.place_rows(YOURS, say=county_words, **{name: on_list for name in ("districts", "middle", "many1", "many2", "many3", "more", "in_state")},
                         reported=dict(on_list, period=SPENT, source_id=MONEY_SOURCE), spent=spent, top=spent, second=spent, third=spent)
    biggest: dict[int, list[Point]] = {}
    for r in db.rows(f"""WITH {DISTRICTS}, big AS (SELECT county, name, function, spent, row_number() OVER (PARTITION BY county ORDER BY spent DESC, name) AS place
                         FROM d WHERE spent IS NOT NULL) SELECT county, name, function, spent FROM big WHERE place <= 8 ORDER BY county, place"""):
        biggest.setdefault(r["county"], []).append(Point(r["name"], r["spent"], sub=WORDS.get(r["function"], ""), highlight=not biggest.get(r["county"])))
    for row in rows:
        row.names = {name: found[row.id][name] or "" for name in ("top_name", "second_name", "third_name")}
        row.bars = biggest.get(found[row.id]["pk"], [])
    states = db.rows(STATES)
    rows += db.place_rows(STATES, say=state_words, n=on_list, people_each=on_list, top_n=on_list)
    chart = {"kind": "bars", "unit": "usd", "noun": "Special district", "series_name": "Spent in one budget year", "source_ids": [MONEY_SOURCE],
             "title": "The special districts in {place} that spent the most",
             "note": "Budget years that ended from July 2021 to June 2022. A district can cover part of the county or all of it. One that serves a whole region or state is listed in just one county."}
    places = {"districts": Places("What are the special districts in {place}?", "", HARRIS, chart, rows,
                                  examples={r["id"]: r["top_id"] for r in states if r["top_id"]})}
    return PageData("places", figures, charts, places)
