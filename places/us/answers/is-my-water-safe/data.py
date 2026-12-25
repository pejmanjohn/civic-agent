"""What the EPA's record of broken health rules says about the country's water systems, and about the ones that serve a place."""

from engine.answers import Chart, Database, PageData, Places, Point, Series

SOURCE = "us/results-drinking-water"
FIVE = "October 2021 to September 2026"
NOW = "September 2026"

# Every system once, for the country, a state or a county.
COUNTS = """
    WITH c AS (
        SELECT id, name, kind, state,
               MAX(CASE WHEN measure = 'results-drinking-water/systems' THEN value END) AS systems,
               MAX(CASE WHEN measure = 'results-drinking-water/systems_violating' THEN value END) AS broke,
               MAX(CASE WHEN measure = 'results-drinking-water/systems_open' THEN value END) AS still
        FROM f WHERE measure IN ('results-drinking-water/systems', 'results-drinking-water/systems_violating', 'results-drinking-water/systems_open')
        GROUP BY id
    )"""
# Every system matched to a city or town. `still` is empty when EPA has archived a violation, because it doesn't say whether that was fixed.
SERVED = """
    WITH w AS (
        SELECT id, name, reg_pop, category,
               MAX(CASE WHEN measure = 'results-drinking-water/people_served' THEN value END) AS served,
               MAX(CASE WHEN measure = 'results-drinking-water/health_violations' THEN value END) AS broken,
               MAX(CASE WHEN measure = 'results-drinking-water/still_open' THEN value END) AS still
        FROM f WHERE active = 1 AND kind IN ('city', 'town')
        AND measure IN ('results-drinking-water/people_served', 'results-drinking-water/health_violations', 'results-drinking-water/still_open')
        GROUP BY id, category
    )
    SELECT id, name, reg_pop, COUNT(*) AS systems, MAX(served) AS served, SUM(broken) AS broken, SUM(broken > 0) AS broke,
           SUM(COALESCE(still, 0)) AS still, SUM(still IS NULL) AS unsaid
    FROM w GROUP BY id ORDER BY id"""


def figures(db: Database):
    def country(value, unit, period=FIVE):
        return db.figure(COUNTS + f" SELECT {value} FROM c WHERE id = 'us'", unit=unit, period=period, source_id=SOURCE)

    return {
        "clean": country("100.0 * (systems - broke) / systems", "percent"),
        "broke": country("100.0 * broke / systems", "percent"),
        "broke_count": country("broke", "count"),
        "systems": country("systems", "count", NOW),
        "open_count": country("still", "count", NOW),
        "matched": db.figure("SELECT 100.0 * SUM(pk IN (SELECT pk FROM f WHERE measure = 'results-drinking-water/people_served')) / COUNT(*) FROM places "
                             "WHERE active = 1 AND kind = 'city' AND state <> 'pr' AND population >= 10000", unit="percent", period=NOW, source_id=SOURCE),
    }


def charts(db: Database) -> dict[str, Chart]:
    r = db.rows(COUNTS + " SELECT * FROM c WHERE id = 'us'")[0]
    parts = [("No broken health rule", r["systems"] - r["broke"], False), ("Broke one, none still listed as open", r["broke"] - r["still"], True), ("Has one still open", r["still"], True)]
    return {"main": Chart("shares", "Water systems and federal health rules, October 2021 to September 2026", "percent",
                          [Series("Share of water systems", [Point(name, 100 * n / r["systems"], highlight=blue, more=[f"{n:,.0f} systems"]) for name, n, blue in parts])],
                          [SOURCE], noun="Record", note="The blue parts broke at least one rule. Each system counts once, whether it serves a trailer park or a big city.")}


def say_place(r):
    """One line for a city or town. An entry is not always a separate problem, so a count of entries never stands alone."""
    one = r["broken"] == 1
    if r["systems"] > 1:
        start = "Parts of {place} are served by {systems} water systems. "
        if not r["broken"]:
            return start + "The EPA lists **no** broken health rule in five years for any of them."
        line = start + ("**All** of them broke" if r["broke"] == r["systems"] else "**One** of them broke" if r["broke"] == 1 else "**{broke}** of them broke") + " a health rule in five years."
    elif not r["broken"]:
        return "The EPA lists **no** broken health rule in five years for the system that serves {place}. " + size(r)
    elif one:
        line = "The system that serves {place} has **one** broken health rule on the EPA's record in five years."
    else:
        line = "The system that serves {place} has **{broken}** entries on the EPA's record of broken health rules in five years. One problem can be entered many times."
    if r["still"]:
        line += (" It was" if one else " One was" if r["still"] == 1 else " {still} were") + " still open in September 2026. In a little under half of the cities and towns with an open case, it is only a missing list of pipes. We can't show which rule it is here yet, but the utility can tell you."
    elif r["unsaid"]:
        line += " The EPA doesn't say whether " + ("it was" if one else "all of them were") + " fixed. The utility can tell you."
    else:
        line += " The EPA marks " + ("it" if one else "all of them") + " resolved."
    return line + (" " + size(r) if r["systems"] == 1 else "")


def size(r):
    people = r["reg_pop"] or 0
    beyond = ", more than live in {place}" if people and r["served"] > 1.5 * people else ", so some homes in {place} may have another one" if r["served"] < 0.6 * people else ""
    return "It serves {served} people" + beyond + "."


def say_area(r):
    where = "{place}" if r["kind"] == "county" else {"dc": "Washington, D.C.", "vi": "the U.S. Virgin Islands", "mp": "the Northern Mariana Islands"}.get(r["id"], "{place}")
    if r["systems"] == 1:
        return f"{where} has one water system on the EPA's record, " + ("and it broke a health rule in five years." if r["broke"] else "with **no** broken health rule in five years.")
    if not r["broke"]:
        return f"**None** of the {{systems}} water systems in {where} broke a health rule in five years."
    line = f"In {where}, **{{broke}}** of {{systems}} water systems broke a health rule in five years, "
    line += ("and none" if not r["still"] else "and one" if r["still"] == 1 else "and {still}") + " still had a case open" + " in September 2026."
    return line + " That counts any that only missed the list of pipes."


def mine(db: Database) -> Places:
    count = dict(unit="count", source_id=SOURCE)
    towns = db.place_rows(SERVED, say=say_place, served=dict(period=NOW, **count), systems=dict(period=NOW, **count),
                          broken=dict(period=FIVE, **count), broke=dict(period=FIVE, **count), still=dict(period=NOW, **count))
    areas = db.place_rows(COUNTS + " SELECT c.* FROM c JOIN places p ON p.id = c.id WHERE p.active = 1 AND c.kind IN ('county', 'state') AND systems > 0 ORDER BY c.id",
                          say=say_area, systems=dict(period=NOW, **count), broke=dict(period=FIVE, **count), still=dict(period=NOW, **count))
    return Places("What does the record say about water in {place}?", "", "tx/houston", {}, [*towns, *areas])


def build(db: Database) -> PageData:
    return PageData("places", figures(db), charts(db), {"my-water": mine(db)})
