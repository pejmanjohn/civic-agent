"""Every school bond and levy vote on file since 2010: who won, who fell short of 60%, and what happened next."""

from engine.answers import AnswerError, Chart, Database, Figure, PageData, Places, PlaceRow, Point, Series


START, SPLIT, END = 2010, 2020, 2026
SPAN, BEFORE, SINCE = f"February {START} to November {END}", f"{START} to {SPLIT - 1}", f"{SPLIT} to {END}"
# Jobs are on file from October 2019, and each vote needs a year on both sides of it.
FIRST_STAFF, LAST_STAFF = 2020, 2024
EAST = ("Adams", "Asotin", "Benton", "Chelan", "Columbia", "Douglas", "Ferry", "Franklin", "Garfield", "Grant", "Kittitas", "Klickitat",
        "Lincoln", "Okanogan", "Pend Oreille", "Spokane", "Stevens", "Walla Walla", "Whitman", "Yakima")
MONTHS = dict(zip(("02", "04", "05", "08", "11"), ("Feb", "Apr", "May", "Aug", "Nov")))

# One row for each vote. Three likely duplicates in the state's file have no yes share, so they drop out here.
# Puyallup's February 2025 bond has no result in the database. The district's own plan says it failed on turnout, so it counts as lost.
VOTES = """
    WITH v AS (
        SELECT f.government_id AS g, f.category AS c, SUBSTR(f.category, 1, 10) AS day, CAST(f.period AS INTEGER) AS y, f.value AS yes,
               COALESCE(p.value, 0) = 100 AS won, r.value AS asked,
               CASE WHEN SUBSTR(f.category, 12) LIKE 'Bond%' THEN 'bond' WHEN SUBSTR(f.category, 12) LIKE 'Capital%' THEN 'building'
                    WHEN SUBSTR(f.category, 12) LIKE 'School vehicle%' THEN 'bus' ELSE 'operating' END AS kind
        FROM figures f
        LEFT JOIN figures p ON p.government_id = f.government_id AND p.measure_id = 'wa/elections-schools/school_ballot_passed' AND p.category = f.category AND p.period = f.period
        LEFT JOIN figures r ON r.government_id = f.government_id AND r.measure_id = 'wa/elections-schools/school_ballot_request' AND r.category = f.category AND r.period = f.period
        WHERE f.measure_id = 'wa/elections-schools/school_ballot_yes')
"""
YEAR_BEFORE = "PRINTF('%d-%02d', y - 1, y % 100)"
YEAR_AFTER = "PRINTF('%d-%02d', y + 1, (y + 2) % 100)"
MEDIAN = "SELECT AVG(x) FROM (SELECT x, ROW_NUMBER() OVER (ORDER BY x) AS spot, COUNT(*) OVER () AS n FROM ({rows})) WHERE spot IN ((n + 1) / 2, (n + 2) / 2)"
# Districts by their first lost bond vote, and the first one they won after it.
AFTER_LOSS = VOTES + f""", lost AS (SELECT g, MIN(day) AS day FROM v WHERE kind = 'bond' AND NOT won AND y <= {SPLIT} GROUP BY g),
    later AS (SELECT l.g, l.day, MIN(CASE WHEN v.won THEN v.day END) AS won_day, COUNT(v.day) AS tries
              FROM lost l LEFT JOIN v ON v.g = l.g AND v.kind = 'bond' AND v.day > l.day GROUP BY l.g)"""
# A run of lost operating levies ends with the next win. Losses with the same number of earlier wins belong to one run.
RUNS = VOTES + """, o AS (SELECT g, day, y, won, SUM(won) OVER (PARTITION BY g ORDER BY day, c) AS wins FROM v WHERE kind = 'operating'),
    run AS (SELECT l.g, l.wins, MIN(l.y) AS y, (SELECT MIN(w.y) FROM o w WHERE w.g = l.g AND w.won AND w.wins > l.wins) AS won_y
            FROM o l WHERE NOT l.won GROUP BY l.g, l.wins)"""
# Jobs and spending in the school year before each vote and the one after it.
AROUND = VOTES + f""", tally AS (SELECT g, y, SUM(won) AS wins, COUNT(*) AS n FROM v WHERE kind = 'operating' AND y BETWEEN {FIRST_STAFF} AND {LAST_STAFF} GROUP BY g, y),
    around AS (
        SELECT t.g, t.y, t.wins, t.n, 100.0 * (s1.value / s0.value - 1) AS jobs,
               100.0 * ((d1.value / d0.value) / (c1.value / c0.value) - 1) AS per_student
        FROM tally t
        JOIN figures s0 ON s0.government_id = t.g AND s0.measure_id = 'wa/spending-schools/school_staff' AND s0.category = '' AND s0.period = {YEAR_BEFORE}
        JOIN figures s1 ON s1.government_id = t.g AND s1.measure_id = 'wa/spending-schools/school_staff' AND s1.category = '' AND s1.period = {YEAR_AFTER}
        JOIN figures d0 ON d0.government_id = t.g AND d0.measure_id = 'wa/spending-schools/school_spending_per_student' AND d0.category = '' AND d0.period = {YEAR_BEFORE}
        JOIN figures d1 ON d1.government_id = t.g AND d1.measure_id = 'wa/spending-schools/school_spending_per_student' AND d1.category = '' AND d1.period = {YEAR_AFTER}
        JOIN figures c0 ON c0.government_id = 'wa' AND c0.measure_id = 'wa/about-income-and-inflation/cpi_us' AND c0.category = '' AND c0.period_type = 'school_year' AND c0.period = {YEAR_BEFORE}
        JOIN figures c1 ON c1.government_id = 'wa' AND c1.measure_id = 'wa/about-income-and-inflation/cpi_us' AND c1.category = '' AND c1.period_type = 'school_year' AND c1.period = {YEAR_AFTER})"""
# Students in the school year before the vote.
SIZED = VOTES + f", sized AS (SELECT v.*, n.value AS students FROM v JOIN figures n ON n.government_id = v.g AND n.measure_id = 'wa/spending-schools/school_enrollment_k12' AND n.category = '' AND n.period = {YEAR_BEFORE})"
# Half of all districts have less taxable property per student than the other half. Votes in 2026 use 2025 property values.
WEALTH = VOTES + f""", half AS (
        SELECT a.government_id AS g, a.period AS year, NTILE(2) OVER (PARTITION BY a.period ORDER BY a.value / n.value) AS half
        FROM figures a JOIN figures n ON n.government_id = a.government_id AND n.measure_id = 'wa/spending-schools/school_enrollment_k12' AND n.category = '' AND n.value > 0
             AND n.period = PRINTF('%d-%02d', CAST(a.period AS INTEGER) - 1, CAST(a.period AS INTEGER) % 100)
        WHERE a.measure_id = 'wa/taxes-property/assessed_value' AND a.category = '' AND a.government_id LIKE 'wa/schools/%')"""
BANDS = [("Under 40%", 0, 40), ("40 to 45%", 40, 45), ("45 to 50%", 45, 50), ("50 to 55%", 50, 55), ("55 to 60%", 55, 60),
         ("60 to 65%", 60, 65), ("65 to 70%", 65, 70), ("Over 70%", 70, 101)]
SHORT = ("50 to 55%", "55 to 60%")
SIZES = [("Under 1,000 students", 0, 1000), ("1,000 to 4,999", 1000, 5000), ("5,000 to 9,999", 5000, 10000), ("10,000 or more", 10000, 10**9)]
MONEY = {"Bond sales": "Borrowed with bonds", "Local taxes, fees and interest": "Local taxes, fees and interest earned", "State": "The state",
         "Property sales, transfers and other": "Property sales and other", "Federal": "Federal"}
LINK = {"source_id": "wa/elections-schools"}


def build(db: Database) -> PageData:
    def votes(select, *params, sql=VOTES, unit="count", period=SPAN, exact=False, **source):
        return db.figure(sql + select, *params, unit=unit, period=period, exact=exact, **(source or LINK))

    def passed(kinds, first=START, last=END):
        test = "kind = 'bond'" if kinds == "bond" else "kind <> 'bond'"
        return votes(f"SELECT 100.0 * SUM(won) / COUNT(*) FROM v WHERE {test} AND y BETWEEN ? AND ?", first, last, unit="percent", period=f"{first} to {last}")

    def sized(low, high):
        return votes("SELECT 100.0 * SUM(won) / COUNT(*) FROM sized WHERE kind = 'bond' AND students >= ? AND students < ?", low, high, sql=SIZED, unit="percent")

    def side(east):
        marks = ", ".join("?" for _ in EAST)
        return votes(f"SELECT 100.0 * SUM(won) / COUNT(*) FROM v JOIN governments d ON d.id = v.g WHERE v.kind = 'bond' AND d.county {'' if east else 'NOT'} IN ({marks})",
                     *EAST, unit="percent")

    def wealth(half):
        return votes("SELECT 100.0 * SUM(won) / COUNT(*) FROM v JOIN half h ON h.g = v.g AND h.year = CAST(MIN(v.y, 2025) AS TEXT) WHERE kind = 'bond' AND half = ?",
                     half, sql=WEALTH, unit="percent")

    def fell(district, year):
        return votes("SELECT -jobs FROM around WHERE g = ? AND y = ?", district, year, sql=AROUND, unit="percent", period="2023-24 to 2025-26", source_id="wa/spending-schools")

    def grew(measure, first, last, source_id):
        return db.figure("SELECT 100.0 * (b.value / a.value - 1) FROM figures a JOIN figures b ON b.government_id = a.government_id AND b.measure_id = a.measure_id "
                         "AND b.category = a.category AND b.period_type = a.period_type WHERE a.government_id = 'wa' AND a.measure_id = ? AND a.category = '' "
                         "AND a.period_type = 'calendar_year' AND a.period = ? AND b.period = ?", measure, first, last, unit="percent", period=f"{first} to {last}", source_id=source_id)

    def money(measure, category, period):
        return db.figure("SELECT value FROM figures WHERE government_id = 'wa' AND measure_id = ? AND category = ? AND period = ?", measure, category, period,
                         unit="usd", period=period, source_id="wa/budget-school-construction")

    def billed(category):
        return db.figure("SELECT SUM(value) FROM figures WHERE measure_id = 'wa/taxes-property/property_tax_own_levy' AND government_id LIKE 'wa/schools/%' AND category = ? AND period = '2025'",
                         category, unit="usd", period="2025", source_id="wa/taxes-property")

    staff = f"{FIRST_STAFF} to {LAST_STAFF}"

    figures = {
        # The rule, and what it does.
        "bond_rule": votes("SELECT MAX(value) FROM figures WHERE measure_id = 'wa/elections-schools/school_ballot_threshold' AND category LIKE '___________Bond%'", unit="percent"),
        "votes": votes("SELECT COUNT(*) FROM v WHERE kind = 'bond'"),
        "short": votes("SELECT COUNT(*) FROM v WHERE kind = 'bond' AND yes > 50 AND yes < 60"),
        "bonds_won": votes("SELECT SUM(won) FROM v WHERE kind = 'bond'"),
        "turnout": votes("SELECT COUNT(*) FROM v WHERE kind = 'bond' AND yes >= 60 AND NOT won"),
        "lost_majority": votes("SELECT COUNT(*) FROM v WHERE kind = 'bond' AND yes > 50 AND NOT won"),
        "majority": votes("SELECT COUNT(*) FROM v WHERE kind = 'bond' AND yes > 50"),
        "at_55": votes("SELECT COUNT(*) FROM v WHERE kind = 'bond' AND yes >= 55 AND yes < 60"),
        "term": votes("SELECT 5 * ROUND(AVG(CAST(SUBSTR(c, INSTR(c, '(') + 1, 2) AS INTEGER)) / 5) FROM v WHERE kind = 'bond' AND c LIKE '%(%y%'"),
        "home_bond": db.figure("SELECT 500 * AVG(x) FROM (" + "SELECT value AS x, ROW_NUMBER() OVER (ORDER BY value) AS spot, COUNT(*) OVER () AS n FROM figures "
                               "WHERE measure_id = 'wa/taxes-property/property_tax_own_rate' AND government_id LIKE 'wa/schools/%' AND category = 'Bonds' AND period = '2025' AND value > 0"
                               ") WHERE spot IN ((n + 1) / 2, (n + 2) / 2)", unit="usd", period="2025", source_id="wa/taxes-property"),
        "bond_bill": billed("Bonds"), "levy_bill": billed("Enrichment levy"), "building_bill": billed("Building, technology and bus levy"),
        # How often each one wins.
        "bond_before": passed("bond", START, SPLIT - 1), "bond_since": passed("bond", SPLIT, END),
        "levy_before": passed("levy", START, SPLIT - 1), "levy_since": passed("levy", SPLIT, END),
        "levies_won": votes("SELECT SUM(won) FROM v WHERE kind <> 'bond'"),
        "levies_under": votes("SELECT COUNT(*) FROM v WHERE kind <> 'bond' AND won AND yes < 60"),
        "ask_before": votes(MEDIAN.format(rows=f"SELECT asked AS x FROM v WHERE kind = 'bond' AND y < {SPLIT}"), unit="usd", period=BEFORE),
        "ask_since": votes(MEDIAN.format(rows=f"SELECT asked AS x FROM v WHERE kind = 'bond' AND y >= {SPLIT}"), unit="usd", period=SINCE),
        # Who loses more often.
        "large": sized(10000, 10**9), "small": sized(0, 10000), "east": side(True), "west": side(False), "less_property": wealth(1), "more_property": wealth(2),
        "never": votes("SELECT COUNT(*) FROM (SELECT g FROM v GROUP BY g HAVING SUM(kind = 'bond') = 0)"),
        "districts": votes("SELECT COUNT(DISTINCT g) FROM v"),
        # After a bond loses.
        "losers": votes("SELECT COUNT(*) FROM later", sql=AFTER_LOSS), "won_later": votes("SELECT COUNT(won_day) FROM later", sql=AFTER_LOSS),
        "wait": votes(MEDIAN.format(rows="SELECT (JULIANDAY(won_day) - JULIANDAY(day)) / 365.25 AS x FROM later WHERE won_day IS NOT NULL"), sql=AFTER_LOSS),
        "build_price": grew("wa/spending-school-construction/school_construction_price", "2010", "2025", "wa/spending-school-construction"),
        "inflation": grew("wa/about-income-and-inflation/cpi_us", "2010", "2025", "wa/about-income-and-inflation"),
        # After a levy loses.
        "local_share": db.figure("SELECT 100.0 * SUM(CASE WHEN category = 'Local property taxes and other local taxes' THEN value END) / SUM(CASE WHEN category = '' THEN value END) "
                                 "FROM figures WHERE government_id = 'wa' AND measure_id = 'wa/spending-schools/school_revenue' AND period = '2025-26'", unit="count", period="2025-26", source_id="wa/spending-schools"),
        "cases": votes("SELECT COUNT(*) FROM around WHERE wins = 0", sql=AROUND, period=staff),
        "cases_less": votes("SELECT SUM(per_student < 0) FROM around WHERE wins = 0", sql=AROUND, period=staff, source_id="wa/spending-schools"),
        "cut_jobs": votes("SELECT COUNT(*) FROM around WHERE wins = 0 AND jobs < 0", sql=AROUND, period=staff, source_id="wa/spending-schools"),
        "added_jobs": votes("SELECT COUNT(*) FROM around WHERE wins = 0 AND jobs > 0", sql=AROUND, period=staff, source_id="wa/spending-schools"),
        "won_spent_less": votes("SELECT 100.0 * SUM(per_student < 0) / COUNT(*) FROM around WHERE wins = n", sql=AROUND, unit="percent", period=staff, source_id="wa/spending-schools"),
        "moses_lake": fell("wa/schools/moses-lake", 2024), "yelm": fell("wa/schools/yelm", 2024),
        "runs": votes("SELECT COUNT(*) FROM run", sql=RUNS),
        "runs_same_year": votes("SELECT COUNT(*) FROM run WHERE won_y = y", sql=RUNS),
        # Who pays for buildings.
        "state_cents": db.figure("SELECT 100.0 * SUM(CASE WHEN category = 'State' THEN value END) / SUM(CASE WHEN category = '' THEN value END) FROM figures "
                                 "WHERE government_id = 'wa' AND measure_id = 'wa/budget-school-construction/school_building_money'", unit="count", period="2011-12 to 2025-26", source_id="wa/budget-school-construction"),
        "tax_then": money("wa/budget-school-construction/school_building_taxes", "", "2011-12"), "tax_now": money("wa/budget-school-construction/school_building_taxes", "", "2024-25"),
        "sales_then": money("wa/budget-school-construction/school_building_money", "Bond sales", "2011-12"), "sales_now": money("wa/budget-school-construction/school_building_money", "Bond sales", "2024-25"),
    }

    f = {name: figure.value for name, figure in figures.items()}
    outvoted = db.value(VOTES + "SELECT COUNT(*) FROM v WHERE kind = 'bond' AND yes <= 50")
    if f["bonds_won"] + f["short"] + outvoted + f["turnout"] != f["votes"] or f["turnout"] != 3:
        raise AnswerError("the four kinds of result no longer add up to every bond vote")
    mislabeled = db.value(VOTES + "SELECT COUNT(*) FROM v JOIN figures o ON o.government_id = g AND o.category = c AND o.measure_id = 'wa/elections-schools/school_ballot_ospi_passed' "
                          "WHERE v.kind = 'bond' AND NOT won AND o.value = 100")
    if mislabeled != 5:
        raise AnswerError(f"the state's file now lists {mislabeled:.0f} failed bonds as passed; the page says five")
    clear = db.rows(VOTES + "SELECT d.name, v.y FROM v JOIN governments d ON d.id = v.g WHERE v.kind = 'bond' AND yes >= 60 AND NOT won ORDER BY y, day")
    if [(r["name"].removesuffix(" School District"), r["y"]) for r in clear] != [("Renton", 2019), ("Puyallup", 2025), ("Puyallup", 2025)]:
        raise AnswerError(f"other bonds cleared 60% and lost: {clear}")
    if f["bond_since"] > f["bond_before"] - 10 or f["levy_since"] > f["levy_before"] - 4:
        raise AnswerError("bonds or levies are no longer losing more often since 2020")
    if f["large"] < f["small"] + 10 or abs(f["east"] - f["west"]) > 4 or abs(f["less_property"] - f["more_property"]) > 6:
        raise AnswerError("results by size, side of the state or property changed; rewrite that section")
    if not 0.5 < f["won_later"] / f["losers"] < 0.65 or not 3.5 <= f["wait"] < 4.5:
        raise AnswerError("the record after a lost bond changed")
    if db.value(RUNS + "SELECT COUNT(*) FROM (SELECT l.g, l.wins FROM o l WHERE NOT l.won GROUP BY l.g, l.wins HAVING COUNT(*) = 1)") < 0.6 * f["runs"]:
        raise AnswerError("most losing streaks are no longer one vote long")
    if 100 * f["cases_less"] / f["cases"] < 1.5 * f["won_spent_less"]:
        raise AnswerError("spending no longer falls clearly more often after a lost levy; rewrite that section")
    if f["runs"] - db.value(RUNS + "SELECT COUNT(won_y) FROM run") != 1 or f["runs_same_year"] / f["runs"] < 0.6 or f["build_price"] < f["inflation"] + 15:
        raise AnswerError("levy runs or building prices changed")
    if db.value("SELECT MAX(value) FROM figures WHERE government_id = 'wa' AND measure_id = 'wa/spending-schools/school_revenue' AND category = 'Federal'") != db.value(
            "SELECT value FROM figures WHERE government_id = 'wa' AND measure_id = 'wa/spending-schools/school_revenue' AND category = 'Federal' AND period = '2021-22'"):
        raise AnswerError("federal money for schools no longer peaked in 2021-22")
    worst = db.rows(AROUND + "SELECT g FROM around WHERE wins = 0 ORDER BY jobs LIMIT 2")
    if [r["g"] for r in worst] != ["wa/schools/moses-lake", "wa/schools/yelm"]:
        raise AnswerError("Moses Lake and Yelm no longer had the steepest drops")
    won = {(r["g"], r["day"]) for r in db.rows(VOTES + "SELECT g, day FROM v WHERE kind = 'operating' AND won")}
    if ("wa/schools/moses-lake", "2025-02-11") not in won or ("wa/schools/yelm", "2026-11-03") not in won:
        raise AnswerError("Moses Lake or Yelm did not win the levy the page says it won")
    if not (f["tax_then"] < f["sales_then"] / 2 and f["tax_now"] > f["sales_now"]):
        raise AnswerError("building levies no longer bring in more than bonds, or did not start far below them")

    counts = [Point(name, db.value(VOTES + "SELECT COUNT(*) FROM v WHERE kind = 'bond' AND yes " + (">" if low == 50 else ">=") + " ? AND yes " + ("<=" if high == 50 else "<") + " ?",
                                   low, high), highlight=name in SHORT) for name, low, high in BANDS]
    if sum(p.value for p in counts) != f["votes"] or sum(p.value for p in counts if p.highlight) != f["short"]:
        raise AnswerError("the bands do not cover every bond vote once")

    def by_year(name, test):
        return db.series(name, VOTES + f"SELECT y, 100.0 * SUM(won) / COUNT(*) FROM v WHERE {test} GROUP BY y ORDER BY y")

    after = [Point("Won a later vote", f["won_later"], highlight=True),
             Point("Tried again, no win yet", db.value(AFTER_LOSS + "SELECT COUNT(*) FROM later WHERE won_day IS NULL AND tries > 0")),
             Point("Never asked again", db.value(AFTER_LOSS + "SELECT COUNT(*) FROM later WHERE tries = 0"))]
    paid = {r["category"]: r["value"] for r in db.rows(
        "SELECT category, SUM(value) AS value FROM figures WHERE government_id = 'wa' AND measure_id = 'wa/budget-school-construction/school_building_money' AND category <> '' GROUP BY category")}
    if set(paid) != set(MONEY) or abs(
            sum(paid.values()) - db.value("SELECT SUM(value) FROM figures WHERE measure_id = 'wa/budget-school-construction/school_building_money' AND category = ''")) > 100:
        raise AnswerError("the sources of building money do not add up to the total")

    elections = ["wa/elections-schools"]
    charts = {
        "votes": Chart("columns", f"School bond votes in Washington since {START}, by the share of voters who said yes", "count", [Series("Bond votes", counts)], elections,
                       noun="Yes votes", note="If a district asked more than once, each time is counted. Enough people also have to vote, and three bonds that reached 60% failed that test."),
        "passed": Chart("lines", "Share of school bonds and levies that passed each year", "percent",
                        [by_year("Bonds", "kind = 'bond'"), by_year("Levies", "kind <> 'bond'")], elections, lead="Bonds", noun="Year",
                        note="Levies of every kind are counted. There were no bond votes in 2021. Some years had only a few, so single years jump around."),
        "size": Chart("bars", f"Share of bond votes that passed since {START}, by size of the school district", "percent",
                      [Series("Passed", [Point(name, sized(low, high).value, highlight=low == 10000) for name, low, high in SIZES])], elections + ["wa/spending-schools"],
                      note="Students in the school year before the vote."),
        "after": Chart("shares", f"What happened by November {END} to the districts that lost a bond vote from {START} to {SPLIT}", "count", [Series("Districts", after)], elections),
        "money": Chart("shares", "Money for school buildings in Washington, 2011-12 to 2025-26", "usd",
                       [Series("Money", sorted((Point(MONEY[c], v, highlight=c == "State") for c, v in paid.items()), key=lambda p: -p.value))], ["wa/budget-school-construction"],
                       note="Not adjusted for inflation. Districts pay bonds back later with local property tax. Those payments are not shown, so nothing is counted twice. This money also pays for land and technology."),
    }
    return PageData("schools", figures, charts, {"school-votes": districts(db)})


def result(vote: dict) -> str:
    """The chart rounds, so a bond that lost with 59.99% would read as 60%. Say the exact share when rounding hides a loss."""
    if vote["won"]:
        return "Passed"
    needed = 60 if vote["kind"] == "bond" else 50
    if vote["kind"] == "bond" and vote["yes"] >= needed:
        return "Failed because too few people voted"
    return f"Failed with {vote['yes']:.2f}%" if round(vote["yes"]) >= needed else "Failed"


def districts(db: Database) -> Places:
    """Every district's own record. The chart shows its last eight votes."""
    mine: dict[str, list] = {}
    for r in db.rows(VOTES + "SELECT v.*, d.name, d.county FROM v JOIN governments d ON d.id = v.g ORDER BY v.g, v.day, v.c"):
        mine.setdefault(r["g"], []).append(r)
    tally = VOTES + "SELECT COUNT(*) FROM v WHERE g = ? AND won >= ? AND "
    kinds = {"bond": "Bond", "building": "Building or technology levy", "bus": "Bus levy", "operating": "Levy to run schools"}
    # A tax rate is dollars for each $1,000 of assessed value, so a $500,000 home pays 500 times the rate. A tax that is not on file is left out.
    home = "SELECT 500 * SUM(value) FROM figures WHERE government_id = ? AND measure_id = 'wa/taxes-property/property_tax_own_rate' AND period = '2025' AND category <> '' AND category "
    on_file = {(r["g"], r["bond"]) for r in db.rows("SELECT DISTINCT government_id AS g, category = 'Bonds' AS bond FROM figures WHERE measure_id = 'wa/taxes-property/property_tax_own_rate' "
                                                    "AND period = '2025' AND category <> '' AND value > 0")}
    rows = []
    for g, votes in mine.items():
        code, county = g.rsplit("/", 1)[-1], votes[0]["county"]
        figures, says = {}, []
        for word, one, test in (("levies", "levy", "kind <> 'bond'"), ("bonds", "bond", "kind = 'bond'")):
            asked, won = (db.figure(tally + test, g, least, unit="count", period=SPAN, **LINK) for least in (0, 1))
            if asked.value:
                figures |= {word: asked, word + "_won": won}
                says.append(f"**{{{word}_won}} of {{{word}}}** {word if asked.value > 1 else one}")
        say = "Voters here passed " + " and ".join(says) + f" since {START}."
        if "bonds" not in figures:
            say += " The district has not asked for a bond."
        taxes = []
        for key, bond, words in (("home_bonds", 1, "for bonds"), ("home_levies", 0, "for levies")):
            if (g, bond) in on_file:
                figures[key] = db.figure(home + ("= 'Bonds'" if bond else "<> 'Bonds'"), g, unit="usd", period="2025", source_id="wa/taxes-property")
                taxes.append(f"{{{key}}} {words}")
        if taxes:
            say += " In 2025 the tax on a $500,000 home here was " + " and ".join(taxes) + "."
        bars = [Point(f"{MONTHS[v['day'][5:7]]} {v['day'][:4]}: {kinds[v['kind']]}", v["yes"], highlight=not v["won"], sub=result(v),
                      more=[f"Asked for ${v['asked']:,.0f}"]) for v in reversed(votes[-8:])]
        rows.append(PlaceRow(id=code, kind="school", name=votes[0]["name"], sub=f"{county} County", county=county.split(", ")[0].lower().replace(" ", "-") + "-county",
                             link=f"/wa/schools/{code}", figures=figures, bars=bars, say=say))
    return Places(
        question="How did voters in {place} decide?", start="moses-lake", rows=rows, sentence=f"Voters here passed **{{levies_won}} of {{levies}}** levies since {START}.",
        chart={"kind": "bars", "unit": "percent", "source_ids": ["wa/elections-schools", "wa/taxes-property"], "noun": "Vote", "series_name": "Voted yes",
               "title": "Share who voted yes in {place}, newest vote first", "ref": {"value": 60, "label": "A bond needs 60%"},
               "note": "Failed votes are blue. A levy needs more than half. Shows up to eight of the latest votes."})
