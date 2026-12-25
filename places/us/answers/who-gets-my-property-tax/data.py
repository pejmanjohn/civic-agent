"""Where a property tax dollar goes in each town, and who spends the money in each county."""

import json

from engine.answers import AnswerError, Chart, PageData, Places, Point, Series

ALL_RECORDS = True  # the receipts are made from the states' own tables too

TAX, SPENT = "us/taxes-who-gets-it", "us/spending-who-spends-it"
BILLS, YEAR = "bills for 2023 to 2026", "budget years that ended from July 2021 to June 2022"

# Each part of a dollar in every town of the states that print it for towns. In Maryland, North Carolina and Tennessee the
# county or the city pays for the schools out of its own tax, so there is no line for schools to compare. In Colorado and Nevada
# only a city that is its own county is here.
PARTS = """part AS MATERIALIZED (
    SELECT id, name, state, reg_pop AS people, category, 100.0 * value / sum(value) OVER (PARTITION BY id) AS cents
    FROM f WHERE measure IN ('taxes-who-gets-it/levied', 'taxes-who-gets-it/rate') AND kind IN ('city', 'town') AND active = 1
      AND state NOT IN ('co', 'md', 'nc', 'nv', 'tn')),
  town AS (SELECT id, name, state, people, total(CASE WHEN category = 'City or town' THEN cents END) AS hall,
      total(CASE WHEN category = 'Schools' THEN cents END) AS schools, max(cents) AS most FROM part GROUP BY id HAVING people >= 10000 AND total(category = 'City or town') > 0)"""
MIDDLE = "SELECT {0} FROM town ORDER BY {0} LIMIT 1 OFFSET (SELECT count(*) / 2 FROM town)"
# What everybody in a county spent for each resident. Only where the Census Bureau filled in at most a tenth of the money.
COUNTIES = """c AS MATERIALIZED (
    SELECT p.id, p.name, p.state, p.value AS people, b.value AS bodies, sum(s.value) / p.value AS spent,
      total(CASE WHEN s.category IN ('Cities', 'Towns and townships') THEN s.value END) / p.value AS halls,
      total(CASE WHEN s.category = 'Special districts' THEN s.value END) / p.value AS districts,
      total(CASE WHEN s.category = 'Counties' THEN s.value END) / p.value AS county,
      total(CASE WHEN s.category = 'School and college districts' THEN s.value END) / p.value AS schools
    FROM f p JOIN f b ON b.pk = p.pk AND b.measure = 'spending-who-spends-it/bodies'
      JOIN f i ON i.pk = p.pk AND i.measure = 'spending-who-spends-it/filled_in' AND i.value <= 10
      JOIN f s ON s.pk = p.pk AND s.measure = 'spending-who-spends-it/spent'
    WHERE p.kind = 'county' AND p.active = 1 AND p.measure = 'about-population/population' AND p.category = '' AND p.period = '2022' GROUP BY p.id)"""
# Two counties in one state, the larger with at most a quarter more people. `a` has at least so many times the bodies of `b`.
PAIRS = """pair AS (SELECT a.spent AS more, b.spent AS fewer FROM c a JOIN c b ON b.state = a.state AND b.id <> a.id
    AND max(a.people, b.people) <= 1.25 * min(a.people, b.people) AND a.bodies > b.bodies AND a.bodies >= ? * b.bodies)"""
WIN = "SELECT 100.0 * sum(more > fewer) / count(*) FROM pair"
SLIPS = """SELECT p.id, p.kind, j.value AS fact FROM facts t JOIN places p ON p.pk = t.place, json_each(t.json) j
  WHERE json_extract(j.value, '$.id') = 'receipt' AND p.active = 1 AND p.kind <> 'state'"""
# The cents of city hall, or of the first line where there is none, and the largest part of what is left.
MINE = f"""WITH s AS (SELECT id, fact FROM ({SLIPS}) WHERE json_extract(fact, '$.source') = '{TAX}'),
  l AS (SELECT s.id, x.key AS at, json_extract(x.value, '$.cents') AS cents, json_extract(x.value, '$.amount') AS amount, total(json_extract(x.value, '$.hall')) AS hall FROM s, json_each(s.fact, '$.receipt.lines') x GROUP BY 1, 2),
  r AS (SELECT id, cents, amount, hall, row_number() OVER (PARTITION BY id ORDER BY hall DESC, at) AS place FROM l),
  o AS (SELECT id, max(cents) AS other FROM r WHERE place > 1 GROUP BY 1)
  SELECT r.id, r.cents, r.amount, o.other, substr(r.id, -7) = '-county' AS county, r.hall > 0 AS own, coalesce(json_extract(s.fact, '$.receipt.estimate'), 0) AS estimate FROM r JOIN o USING (id) JOIN s USING (id) WHERE r.place = 1"""
NAMED = {"nj/orange-city-township": "Orange, New Jersey", "nj/trenton": "Trenton, New Jersey", "nj/newark": "Newark, New Jersey", "mn/minneapolis": "Minneapolis, Minnesota",
         "wi/milwaukee": "Milwaukee, Wisconsin", "il/chicago": "Chicago, Illinois", "ny/rochester": "Rochester, New York", "il/naperville": "Naperville, Illinois",
         "ny/hempstead-town": "Town of Hempstead, New York", "ny/clifton-park-town": "Town of Clifton Park, New York"}


def build(db):
    towns = lambda sql, unit="count": db.figure(f"WITH {PARTS} {sql}", unit=unit, period=BILLS, source_id=TAX)
    county = lambda sql, *params, unit="count": db.figure(f"WITH {COUNTIES} {sql}", *params, unit=unit, period=YEAR, source_id=SPENT, status="estimated")
    pairs = lambda sql, times, unit="count": county(f", {PAIRS} {sql}".replace(") , pair", "), pair"), times, unit=unit)
    one = lambda id: f"SELECT hall FROM town WHERE id = '{id}'"
    figures = {
        "hall": towns(MIDDLE.format("hall")), "schools": towns(MIDDLE.format("schools")), "towns": towns("SELECT count(*) FROM town"),
        "schools_first": towns("SELECT 100.0 * sum(schools = most) / count(*) FROM town", "percent"),
        "hall_first": towns("SELECT 100.0 * sum(hall = most) / count(*) FROM town", "percent"),
        "low": towns("SELECT 100.0 * sum(hall < 10) / count(*) FROM town", "percent"), "half": towns("SELECT sum(hall >= 50) FROM town"), "none": towns("SELECT count(*) FROM part WHERE category = 'City or town' AND cents = 0 AND people >= 10000"),
        "orange": towns(one("nj/orange-city-township")), "clifton": towns(one("ny/clifton-park-town")),
        "counties": county("SELECT count(*) FROM c"), "districts_more": county("SELECT count(*) FROM c WHERE halls > 0 AND districts > halls"),
        "king_districts": county("SELECT districts FROM c WHERE id = 'wa/king-county'", unit="usd_per_person"), "king_halls": county("SELECT halls FROM c WHERE id = 'wa/king-county'", unit="usd_per_person"),
        "pairs": pairs("SELECT count(*) FROM pair", 1), "win": pairs(WIN, 1), "win_half": pairs(WIN, 1.5), "win_twice": pairs(WIN, 2),
        "printed": db.figure(f"SELECT count(*) FROM ({SLIPS})", unit="count", period="December 2026", source_id=TAX),
        "dearer": pairs("SELECT 100.0 * (more / fewer - 1) FROM pair ORDER BY more / fewer LIMIT 1 OFFSET (SELECT count(*) / 2 FROM pair)", 1.5, "percent"),
    }
    # The page says these in words.
    if not (figures["schools_first"].value > 75 and 52 < figures["win"].value < figures["win_half"].value < figures["win_twice"].value < 75):
        raise AnswerError("Schools no longer come first in most towns, or counties with more bodies no longer spend a little more. Read the page again.")

    first = db.rows(f"WITH {PARTS} SELECT CASE WHEN schools = most THEN 'Schools' WHEN hall = most THEN 'City or town hall' ELSE 'The county' END AS who, count(*) AS n FROM town GROUP BY 1 ORDER BY 2 DESC")
    ends = {r["id"]: r["hall"] for r in db.rows(f"WITH {PARTS} SELECT id, hall FROM town")}
    king = db.rows(f"WITH {COUNTIES} SELECT * FROM c WHERE id = 'wa/king-county'")[0]
    won = round(figures["win"].value)
    charts = {
        "first": Chart("bars", "Who gets the largest part of the property tax, in towns with 10,000 people or more", "count",
                       [Series("Towns", [Point(r["who"], r["n"], highlight=r["who"].startswith("City")) for r in first])], [TAX], noun="Largest part",
                       note="Towns in Illinois, Minnesota, New Jersey, New Mexico, New York, South Dakota and Wisconsin."),
        "ends": Chart("bars", "What city hall got of every property tax dollar, in cents", "count",
                      [Series("Cents", [Point(name, round(ends[id]), highlight=id == "il/naperville") for id, name in sorted(NAMED.items(), key=lambda x: -ends[x[0]])])], [TAX], noun="Town",
                      note="Bills for 2025. In Minnesota and New York they are for 2026."),
        "king": Chart("bars", "King County, Washington: dollars spent for each resident in one budget year", "usd_per_person",
                      sorted_series([("Special districts", king["districts"], False), ("City halls", king["halls"], True), ("School and college districts", king["schools"], False), ("The county itself", king["county"], False)]),
                      [SPENT], noun="Who spent it", note="It counts everything they spent, not only taxes. Bus fares, water bills and state and federal aid are in it."),
        "pairs": Chart("shares", "Of 100 pairs of similar counties, which one spent more for each resident?", "count",
                       [Series("Pairs", [Point("The one with more bodies", won, highlight=True), Point("The one with fewer", 100 - won)])], [SPENT], noun="Who spent more",
                       note="Budget years that ended from July 2021 to June 2022."),
    }

    facts = {r["id"]: json.loads(r["fact"]) for r in db.rows(SLIPS)}
    receipts = {id: f["receipt"] for id, f in facts.items() if f["source"] == TAX}
    cent = dict(unit="count", period=BILLS, source_id=TAX)
    rows = db.place_rows(MINE, say=say, cents=cent, other=cent)
    for row in rows:
        r = receipts[row.id]
        row.names = {"who": in_a_sentence(quoted(r)["name"]), "next": in_a_sentence(beside(r)["name"])}
        row.bars = [Point(l["name"], l["amount"], sub=l["who"], size=l["cents"], highlight=bool(l.get("hall")), note=r["each"] if i == 0 else "") for i, l in enumerate(r["lines"])]
    chart = {"kind": "slip", "unit": "usd", "title": "{place}", "source_ids": [TAX], "note": "A town divides its average or typical bill. A county divides $100."}
    places = {"my-receipt": Places("Where does property tax go in {place}?", "", "il/naperville", chart, rows, examples=largest(db, {row.id for row in rows}))}
    return PageData("taxes", figures, charts, places)


def quoted(r):
    return next((l for l in r["lines"] if l.get("hall")), r["lines"][0])


def beside(r):
    """The largest line apart from the quoted one."""
    return max((l for l in r["lines"] if l is not quoted(r)), key=lambda l: l["cents"])


def in_a_sentence(name):
    return name if name.endswith(("County", "Parish")) else name[0].lower() + name[1:]


def say(row):
    some = "nothing" if not row["amount"] else "less than a cent" if not row["cents"] else "{cents} cent" if row["cents"] == 1 else "{cents} cents"
    left = "{next} got {other}." if row["other"] else "Everybody else got less than a cent."
    if row["estimate"]:          # Nobody was sent this bill, so nobody got a part of it.
        verb, more = "gets" if row["own"] else "get", ", and {next} about {other}." if row["other"] else "."
        return "In {place}, {who} " + verb + (" about **" if row["cents"] else " **") + some + ("** of every property tax dollar" if row["amount"] else "** of the property tax") + more
    whole = " That is the whole county. A bill inside one of its cities splits differently." if row["county"] else ""
    return "In {place}, {who} got **" + some + ("** of every property tax dollar, and " if row["amount"] else "** of the property tax, and ") + left + whole


def sorted_series(parts):
    return [Series("Spent for each resident", [Point(name, value, highlight=hall) for name, value, hall in sorted(parts, key=lambda p: -p[1])])]


def largest(db, held):
    """The place a reader in each state sees until they pick their own: its largest town with a receipt, or its largest county."""
    out = {}
    for r in db.rows("SELECT id, state, kind, population FROM places WHERE active = 1 ORDER BY kind = 'county', population DESC"):
        if r["id"] in held:
            out.setdefault(r["state"], r["id"])
    return out
