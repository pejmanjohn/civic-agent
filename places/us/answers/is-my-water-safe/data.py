"""What the EPA's record of broken health rules says about the country's water systems, and about the ones that serve a place."""

import re
from dataclasses import replace

from engine.answers import Chart, Database, PageData, Places, Point, Series
from engine.facts import lower

SOURCE = "us/results-drinking-water"
FIVE = "October 2021 to September 2026"
NOW = "September 2026"

# Every system once, for the country, a state or a county.
COUNTS = """
    WITH c AS (
        SELECT id, name, kind, state,
               MAX(CASE WHEN measure = 'results-drinking-water/systems' THEN value END) AS systems,
               MAX(CASE WHEN measure = 'results-drinking-water/systems_violating' THEN value END) AS broke,
               MAX(CASE WHEN measure = 'results-drinking-water/systems_open' THEN value END) AS still,
               MAX(CASE WHEN measure = 'results-drinking-water/systems_unsure' THEN value END) AS unsure
        FROM f WHERE measure IN ('results-drinking-water/systems', 'results-drinking-water/systems_violating', 'results-drinking-water/systems_open',
                                 'results-drinking-water/systems_unsure')
        GROUP BY id
    )"""
# Every system matched to a city or town. `still` is empty when EPA has archived a violation, because it doesn't say whether that was fixed.
SERVED = """
    WITH w AS (
        SELECT id, name, reg_pop, category,
               MAX(CASE WHEN measure = 'results-drinking-water/people_served' THEN value END) AS served,
               MAX(CASE WHEN measure = 'results-drinking-water/health_violations' THEN value END) AS broken,
               MAX(CASE WHEN measure = 'results-drinking-water/still_open' THEN value END) AS still,
               MAX(CASE WHEN measure = 'results-drinking-water/missed_tests' THEN value END) AS missed,
               MAX(CASE WHEN measure = 'results-drinking-water/other_violations' THEN value END) AS other
        FROM f WHERE active = 1 AND kind IN ('city', 'town')
        AND measure IN ('results-drinking-water/people_served', 'results-drinking-water/health_violations', 'results-drinking-water/still_open', 'results-drinking-water/missed_tests',
                        'results-drinking-water/other_violations')
        GROUP BY id, category HAVING served IS NOT NULL
    )
    SELECT id, name, reg_pop, COUNT(*) AS systems, MAX(served) AS served, SUM(broken) AS broken, SUM(broken > 0) AS broke,
           SUM(COALESCE(still, 0)) AS still, SUM(still IS NULL) AS unsaid, SUM(missed) AS missed, SUM(other) AS other
    FROM w GROUP BY id ORDER BY id"""

# The places whose system only the EPA's map gives. What the system did is there where the map has most of a large place in its area.
UNSURE = """
    SELECT id, name, COUNT(DISTINCT CASE WHEN measure = 'results-drinking-water/may_serve' THEN category END) AS systems,
           GROUP_CONCAT(CASE WHEN measure = 'results-drinking-water/may_serve' THEN category END, '; ') AS called,
           MAX(CASE WHEN measure = 'results-drinking-water/may_serve_violations' THEN value END) AS broken,
           MAX(CASE WHEN measure = 'results-drinking-water/may_serve_open' THEN value END) AS still,
           MAX(CASE WHEN measure = 'results-drinking-water/may_serve_missed' THEN value END) AS missed
    FROM (SELECT * FROM f WHERE active = 1 AND kind IN ('city', 'town') AND measure IN ('results-drinking-water/may_serve', 'results-drinking-water/may_serve_violations',
          'results-drinking-water/may_serve_open', 'results-drinking-water/may_serve_missed') ORDER BY id, value DESC)
    WHERE id NOT IN (SELECT id FROM f WHERE measure = 'results-drinking-water/people_served') GROUP BY id ORDER BY id"""


def figures(db: Database):
    def country(value, unit, period=FIVE):
        return db.figure(COUNTS + f" SELECT {value} FROM c WHERE id = 'us'", unit=unit, period=period, source_id=SOURCE)

    return {
        "clean": country("100.0 * (systems - broke) / systems", "percent"),
        "broke": country("100.0 * broke / systems", "percent"),
        "unsure": country("100.0 * unsure / (systems - broke)", "percent"),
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


def rules(titles):
    """What was wrong, from the record's own words. A chemical whose name has numbers in it is called what it is."""
    named = list(dict.fromkeys(re.sub(r".*\d.* above the limit \((.+)\)", r"\1 above the limit", lower(t)) for t in titles))
    if len(named) > 3:
        named = [*named[:2], "other problems"]
    return named[0] if len(named) == 1 else "; ".join(named[:-1]) + "; and " + named[-1]


def say_place(r, broken, kinds):
    return say_rules(r, broken) + (" The EPA also lists " + ("a violation of another kind" if r["other"] == 1 else "{other} violations of " + ("another kind" if len(kinds) == 1 else "other kinds"))
                                   + ": " + "; ".join(lower(k) for k in kinds) + "." if r["other"] else "")


def say_rules(r, broken):
    """One line for a city or town. An entry is not always a separate problem, so a count of entries never stands alone.
    A clean record never stands alone either when a test was missed."""
    one = r["broken"] == 1
    missed = ("It also lists " + ("a violation for a test that wasn't done or reported as required" if r["missed"] == 1 else "{missed} violations for tests that weren't done or reported as required") + "." + NO_RESULT) if r["missed"] else ""
    if r["systems"] > 1:
        start = "Parts of {place} are served by {systems} water systems. "
        if not r["broken"]:
            return start + "The EPA lists **no** broken health rule in five years for any of them. " + (missed or "It lists no missed tests either.")
        line = start + ("**All** of them broke" if r["broke"] == r["systems"] else "**One** of them broke" if r["broke"] == 1 else "**{broke}** of them broke") + " a health rule in five years: "
    elif not r["broken"]:
        return "The EPA lists **no** broken health rule in five years for the system that serves {place}. " + (missed or "It lists no missed tests either.") + " " + size(r)
    elif one:
        line = "The system that serves {place} has **one** broken health rule on the EPA's record in five years: "
    else:
        line = "The system that serves {place} has **{broken}** entries on the EPA's record of broken health rules in five years. One problem can be entered many times. They are for "
    line += rules(broken) + "."
    if r["still"]:
        line += (" It was" if one else " One was" if r["still"] == 1 else " {still} were") + " still open in September 2026."
    elif r["unsaid"]:
        line += " The EPA doesn't say whether " + ("it was" if one else "all of them were") + " fixed. The utility can tell you."
    else:
        line += " The EPA marks " + ("it" if one else "all of them") + " resolved."
    if r["missed"]:
        line += " It also lists " + ("a violation for a test that wasn't" if r["missed"] == 1 else "{missed} violations for tests that weren't") + " done or reported as required."
    return line + (" " + size(r) if r["systems"] == 1 else "")


def size(r):
    people = r["reg_pop"] or 0
    beyond = ", more than live in {place}" if people and r["served"] > 1.5 * people else ", so some homes in {place} may have another one" if r["served"] < 0.6 * people else ""
    return "It serves {served} people" + beyond + "."


BILL = " Your water bill says which system you have."
# "So nobody can be sure" stood here, and one late test frightened people. A missed or late test says nothing about the water, and the EPA's list has no results.
NO_RESULT = " What the tests found isn't in its list."


def called(text):
    """'East Bay MUD (CA0110005); Bay (CA0000001)' is East Bay MUD and Bay."""
    names = [re.sub(r" \(\w+\)$", "", c) for c in text.split("; ")]
    return " and ".join(filter(None, (", ".join(names[:-1]), names[-1])))


def say_unsure(r):
    """What a system did is said about the system, and never about the city, where only a map links the two."""
    if r["broken"] is None:
        return "On the EPA's map, {place} is in the area of " + ("a water system" if r["systems"] == 1 else "water systems") + " called {called}. Nothing else in its record says that, so we list no broken rules here." + BILL
    line = "On the EPA's map, most of {place} is in the area of a water system called {called}. The EPA lists "
    if r["broken"]:
        line += ("**one** broken health rule" if r["broken"] == 1 else "**{broken}** entries for broken health rules") + " there in five years"
        line += "." if r["still"] is None else ", and " + ("it is" if r["broken"] == 1 else "one is" if r["still"] == 1 else "{still} are") + " still open." if r["still"] else ", and " + ("it isn't open anymore." if r["broken"] == 1 else "none is still open.")
    else:
        line += "**no** broken health rule there in five years."
    if r["missed"]:
        line += " It also lists " + ("a violation for a test that wasn't" if r["missed"] == 1 else "{missed} violations for tests that weren't") + " done or reported as required." + (NO_RESULT if not r["broken"] else "")
    return line + BILL


def say_area(r):
    where = "{place}" if r["kind"] == "county" else {"dc": "Washington, D.C.", "vi": "the U.S. Virgin Islands", "mp": "the Northern Mariana Islands"}.get(r["id"], "{place}")
    if r["systems"] == 1:
        late = " It didn't do or report a test as required." if r["unsure"] else ""
        return f"{where} has one water system on the EPA's record, " + ("and it broke a health rule in five years." if r["broke"] else "with **no** broken health rule in five years." + late)
    unsure = "didn't do or report a test as required."
    if not r["broke"]:
        line = f"**None** of the {{systems}} water systems in {where} broke a health rule in five years."
        return line + (f" {'One' if r['unsure'] == 1 else '{unsure}'} of them {unsure}" if r["unsure"] else "")
    line = f"In {where}, **{{broke}}** of {{systems}} water systems broke a health rule in five years, "
    line += ("and none" if not r["still"] else "and one" if r["still"] == 1 else "and {still}") + " still had a case open" + " in September 2026."
    return line + " That counts any that only missed the list of pipes." + (f" {'One more has' if r['unsure'] == 1 else 'Another {unsure} have'} no broken rule, but {unsure}" if r["unsure"] else "")


def mine(db: Database) -> Places:
    count = dict(unit="count", source_id=SOURCE)
    broken = {}
    for r in db.rows("SELECT p.id, e.title FROM entries e JOIN sources s ON s.pk = e.source JOIN places p ON p.pk = e.place WHERE s.id = ? ORDER BY e.until = '' DESC, e.until DESC, e.id", SOURCE):
        broken.setdefault(r["id"], []).append(r["title"])
    kinds = {}      # A count of one kind of violation is for the whole place. A system's own count has its name.
    for r in db.rows("""SELECT id, category FROM f WHERE active = 1 AND kind IN ('city', 'town') AND measure = 'results-drinking-water/other_violations' AND value > 0
                        AND category NOT IN (SELECT category FROM f WHERE measure = 'results-drinking-water/people_served') ORDER BY id, value DESC, category"""):
        kinds.setdefault(r["id"], []).append(r["category"])
    towns = db.place_rows(SERVED, say=lambda r: say_place(r, broken.get(r["id"], []), kinds.get(r["id"], [])), other=dict(period=FIVE, **count), served=dict(period=NOW, **count), systems=dict(period=NOW, **count), missed=dict(period=FIVE, **count),
                          broken=dict(period=FIVE, **count), broke=dict(period=FIVE, **count), still=dict(period=NOW, **count))
    areas = db.place_rows(COUNTS + " SELECT c.* FROM c JOIN places p ON p.id = c.id WHERE p.active = 1 AND c.kind IN ('county', 'state') AND systems > 0 ORDER BY c.id",
                          say=say_area, systems=dict(period=NOW, **count), unsure=dict(period=FIVE, **count), broke=dict(period=FIVE, **count), still=dict(period=NOW, **count))
    unsure = db.place_rows(UNSURE, say=say_unsure, systems=dict(period=NOW, **count), broken=dict(period=FIVE, **count), still=dict(period=NOW, **count), missed=dict(period=FIVE, **count))
    names = {r["id"]: called(r["called"]) for r in db.rows(UNSURE)}
    unsure = [replace(row, names=dict(called=names[row.id])) for row in unsure]
    return Places("What does the record say about water in {place}?", "", "tx/houston", {}, [*towns, *unsure, *areas])


def build(db: Database) -> PageData:
    return PageData("places", figures(db), charts(db), {"my-water": mine(db)})
