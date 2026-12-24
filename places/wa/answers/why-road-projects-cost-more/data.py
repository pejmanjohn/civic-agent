"""Why the big road projects of 2015 cost more now, what happened to the smaller ones, and what waits as a result.

A project's amount is the total lawmakers print for it in their yearly list, with every year of the project added
together. It moves when lawmakers agree to pay more, which can be a year or two after the estimate moved. The first
amounts come from the June 2015 law (road_2015_package) and the later ones from the yearly lists. The number in
brackets at the end of a category is the official project number, which stays the same when a title changes.
"""

from engine.answers import PageData, AnswerError, Chart, Database, Point, Series

LIST = "wa/budget-road-projects/road_project_list"
FIRST, NOW, INFLATION = "2015", "2026", "2025"
# Four of the six largest highway projects in the 2015 law. They are not typical, and the page says so. I-405 is left
# out because its title went from Renton to Lynnwood to Renton to Bellevue in 2017. I-5 at Lewis-McChord rose far less
# and is named beside the count of every project.
BIG = {
    "gateway": ("SR 167 and SR 509", "M00600R"),
    "sr520": ("SR 520 in Seattle", "M00400R"),
    "spokane": ("North Spokane Corridor", "M00800R"),
    "i90": ("I-90 to Easton", "M00500R"),
}
I405, JBLM, MARVIN = "M00900R", "M00100R", "L1100110"
AMOUNT = """
    SELECT value FROM figures WHERE government_id = 'wa' AND category LIKE '%(' || ? || ')' AND period = ?
      AND measure_id = CASE WHEN period = '2015' THEN 'wa/budget-road-projects/road_2015_package' ELSE 'wa/budget-road-projects/road_project_list' END
"""
HISTORY = """
    SELECT period, value FROM figures WHERE government_id = 'wa' AND category LIKE '%(' || ? || ')'
      AND (measure_id = 'wa/budget-road-projects/road_2015_package' OR (measure_id = 'wa/budget-road-projects/road_project_list' AND period > '2015')) ORDER BY period
"""
PINS = " OR ".join(f"category LIKE '%({pin})'" for _, pin in BIG.values())
TOTAL = f"""
    SELECT SUM(value) FROM figures WHERE government_id = 'wa' AND ({PINS}) AND period = ?
      AND measure_id = CASE WHEN period = '2015' THEN 'wa/budget-road-projects/road_2015_package' ELSE 'wa/budget-road-projects/road_project_list' END
"""
UP = "SELECT 100.0 * (b.value / a.value - 1) FROM figures a, figures b WHERE a.government_id = 'wa' AND b.government_id = 'wa' " \
     "AND a.measure_id = ? AND b.measure_id = a.measure_id AND a.category = '' AND b.category = '' " \
     "AND a.period_type = 'calendar_year' AND b.period_type = 'calendar_year' AND a.period = ? AND b.period = ?"
# Every project in the 2015 law that a later list shows, with its first amount and its last one.
FOLLOWED = """
    SELECT a.category, a.value AS first, b.value AS last FROM figures a
    JOIN figures b ON b.government_id = a.government_id AND b.category = a.category AND b.measure_id = 'wa/budget-road-projects/road_project_list'
    WHERE a.government_id = 'wa' AND a.measure_id = 'wa/budget-road-projects/road_2015_package' AND b.period > '2015'
      AND b.period = (SELECT MAX(period) FROM figures c WHERE c.government_id = 'wa' AND c.measure_id = 'wa/budget-road-projects/road_project_list' AND c.category = a.category)
"""
HIGHER, LOWER = "last > 1.1 * first", "last < 0.9 * first"
ONE = "SELECT value FROM figures WHERE government_id = 'wa' AND measure_id = ? AND category = ? AND period = ?"
BRIDGE, CULVERTS, PORTAGE = "Interstate Bridge", "Culverts under the court order", "SR 520 Portage Bay Bridge, main contract"


def build(db: Database) -> PageData:
    lists = {"unit": "usd", "source_id": "wa/budget-road-projects"}

    def amount(pin, year):
        return db.figure(AMOUNT, pin, year, period=year, **lists)

    def program(pin, year):
        return db.figure("SELECT value FROM figures WHERE government_id = 'wa' AND measure_id = 'wa/budget-road-projects/road_program_list' AND category LIKE '%(' || ? || ')' AND period = ?",
                         pin, year, period=year, **lists)

    def one(measure, category, period, when="", unit="usd", source="wa/results-road-projects", **more):
        return db.figure(ONE, measure, category, period, unit=unit, period=when or period, source_id=source, **more)

    def added(pin, start, end):
        return db.figure(f"SELECT ({AMOUNT}) - ({AMOUNT})", pin, end, pin, start, unit="usd", period=f"{start} to {end}", source_id="wa/budget-road-projects")

    def count(where):
        return db.figure(f"SELECT COUNT(*) FROM ({FOLLOWED}) WHERE {where}", unit="count", period="2015 to 2026", source_id="wa/budget-road-projects")

    figures = {
        "then": db.figure(TOTAL, FIRST, period="2015", **lists),
        "now": db.figure(TOTAL, NOW, period="2026", **lists),
        "added": db.figure(f"SELECT ({TOTAL}) - ({TOTAL})", NOW, FIRST, unit="usd", period="2015 to 2026", source_id="wa/budget-road-projects"),
        "up": db.figure(f"SELECT 100.0 * (({TOTAL}) / ({TOTAL}) - 1)", NOW, FIRST, unit="percent", period="2015 to 2026", source_id="wa/budget-road-projects"),
        "cost_up": db.figure(UP, "wa/results-road-projects/highway_cost_index", FIRST, INFLATION, unit="percent", period="2015 to 2025", source_id="wa/results-road-projects"),
        "inflation": db.figure(UP, "wa/about-income-and-inflation/cpi_us", FIRST, INFLATION, unit="percent", period="2015 to 2025", source_id="wa/about-income-and-inflation"),
        **{f"{key}_then": amount(pin, FIRST) for key, (_, pin) in BIG.items()},
        **{f"{key}_now": amount(pin, NOW) for key, (_, pin) in BIG.items()},
        "i90_last": added("M00500R", "2024", "2025"),
        "sr520_bids": added("M00400R", "2023", "2024"),
        "i405_then": amount(I405, FIRST),
        "i405_now": amount(I405, NOW),
        "marvin_then": amount(MARVIN, FIRST),
        "marvin_now": amount(MARVIN, "2025"),
        "bridge_then": one("wa/results-road-projects/project_estimate", BRIDGE, "2022"),
        "bridge_now": one("wa/results-road-projects/project_estimate", BRIDGE, "2026"),
        "bridge_then_low": one("wa/results-road-projects/project_estimate_low", BRIDGE, "2022"),
        "bridge_then_high": one("wa/results-road-projects/project_estimate_high", BRIDGE, "2022"),
        "bridge_low": one("wa/results-road-projects/project_estimate_low", BRIDGE, "2026"),
        "bridge_high": one("wa/results-road-projects/project_estimate_high", BRIDGE, "2026"),
        "bridge_money": one("wa/results-road-projects/bridge_money", "", "2026", "October 2026"),
        "guess": one("wa/results-road-projects/project_estimate", PORTAGE, "2022"),
        "bid_over": db.figure(f"SELECT ({ONE}) - ({ONE})", "wa/results-road-projects/winning_bid", PORTAGE, "2023", "wa/results-road-projects/project_estimate", PORTAGE, "2022",
                              unit="usd", period="2022 to 2023", source_id="wa/results-road-projects"),
        "large_over": one("wa/results-road-projects/bids_over_estimate", "Design-build contracts, 2023 and 2024", "2024", "2023 and 2024", unit="percent"),
        "standard_over": one("wa/results-road-projects/bids_over_estimate", "Standard contracts, 2024", "2024", unit="percent"),
        "culverts_then": one("wa/results-road-projects/project_estimate", CULVERTS, "2012"),
        "culverts_mid": one("wa/results-road-projects/project_estimate", CULVERTS, "2018"),
        "culverts_low": one("wa/results-road-projects/project_estimate_low", CULVERTS, "2023"),
        "culverts_high": one("wa/results-road-projects/project_estimate_high", CULVERTS, "2023"),
        "culverts_listed": program("0BI4001", NOW),
        "habitat": one("wa/results-road-projects/habitat_open", "", "2025", "June 2025", unit="percent"),
        "followed": count("1 = 1"),
        "higher": count(HIGHER),
        "close": count(f"NOT ({HIGHER}) AND NOT ({LOWER})"),
        "not_higher": count(f"NOT ({HIGHER})"),
        "finished": one("wa/results-road-projects/finished_projects", "", "2021", "2003 to June 2021", unit="count"),
        "on_budget": one("wa/results-road-projects/finished_on_budget", "", "2021", "2003 to June 2021", unit="percent"),
        "ramp_then": amount("L1000110", FIRST),
        "ramp_cost": db.figure("SELECT value FROM figures WHERE government_id = 'wa' AND measure_id = 'wa/budget-road-projects/wsdot_completion' "
                               "AND category LIKE '%(L1000110)'", period="April 2024", **lists),
        "ferries_then": program("L2021073", "2023"),
        "ferries_now": program("L2021073", "2025"),
        "gas_tax": db.figure(f"SELECT 100.0 * ({ONE})", "wa/results-road-projects/gas_tax", "", "2025", unit="count", period="July 2025", source_id="wa/results-road-projects"),
        "taxes": one("wa/results-road-projects/transportation_tax_package", "", "2025", "2025 to 2031"),
        "drop": one("wa/results-road-projects/transportation_revenue_drop", "", "2026", "November 2026"),
        "debt": db.figure(f"SELECT 100.0 * ({ONE}) / ({ONE})", "wa/results-road-projects/governor_transportation", "Payments on debt", "2027-29", "wa/results-road-projects/governor_transportation", "", "2027-29",
                          unit="count", period="July 2027 to June 2029", source_id="wa/results-road-projects", status="proposed"),
        "put_off": one("wa/results-road-projects/governor_transportation", "Projects put off", "2027-29", "July 2027 to June 2029", status="proposed"),
        "i90_waits": one("wa/results-road-projects/governor_no_date", "I-90 to Easton", "2027-29", "After June 2043", status="proposed"),
        "sr18_waits": one("wa/results-road-projects/governor_no_date", "SR 18 widening", "2027-29", "After June 2043", status="proposed"),
    }
    v = {key: figure.value for key, figure in figures.items()}
    lower = count(LOWER).value

    # Stop the build when a sentence on the page would stop being true.
    growth = {key: v[f"{key}_now"] / v[f"{key}_then"] - 1 for key in BIG}
    history = {key: dict((p.label, p.value) for p in db.series("", HISTORY, pin).points) for key, (_, pin) in BIG.items()}
    for problem, true in {
        "construction costs rose more than twice as fast as inflation": v["cost_up"] > 2 * v["inflation"],
        "the four rose more than inflation and less than construction costs": v["inflation"] < v["up"] < v["cost_up"],
        "each of the four beat inflation": min(growth.values()) * 100 > v["inflation"],
        "I-90 nearly doubled, and grew the most": 0.9 < growth["i90"] < 1 and growth["i90"] == max(growth.values()),
        "all four are in every list from 2015 on": all(len(years) == 12 for years in history.values()),
        "nothing moved more than 5% before 2022": all(abs(years["2021"] / years["2015"] - 1) < 0.05 for years in history.values()),
        "all four rose between 2021 and 2023": all(years["2023"] > 1.15 * years["2021"] for years in history.values()),
        "only SR 520 rose much in 2024": [k for k, y in history.items() if y["2024"] > 1.05 * y["2023"]] == ["sr520"],
        "I-90 and Spokane rose by a fifth or more in 2025": all(history[k]["2025"] > 1.2 * history[k]["2024"] for k in ("i90", "spokane")),
        "2026 barely differs from 2025": all(abs(y["2026"] - y["2025"]) < 2e6 for y in history.values()),
        "I-5 at Lewis-McChord stayed within 10%": 0.9 < amount(JBLM, NOW).value / amount(JBLM, FIRST).value <= 1.1,
        "the Marvin Road interchange came in lower": v["marvin_now"] < 0.8 * v["marvin_then"],
        "the bridge has less than half of its money": v["bridge_money"] < v["bridge_now"] / 2,
        "more than a third of I-90 has no date": 1 / 3 < v["i90_waits"] / v["i90_now"] < 0.4,
        "groups add up": v["higher"] + v["close"] + lower == v["followed"],
        "about half rose more than 10%": 0.45 < v["higher"] / v["followed"] < 0.55,
        "the interchange counts as on budget at 14% over its first amount": 1.13 < v["ramp_cost"] / v["ramp_then"] < 1.15,
        "money for new ferries went up": v["ferries_now"] > 1.2 * v["ferries_then"],
        "projects put off are about two cents of the dollar": 0.015 < v["put_off"] / db.value(ONE, "wa/results-road-projects/governor_transportation", "", "2027-29") < 0.025,
    }.items():
        if not true:
            raise AnswerError(f"no longer true: {problem}")

    def since(measure):
        return ("SELECT f.period, 100.0 * (f.value / b.value - 1) FROM figures f JOIN figures b ON b.government_id = f.government_id AND b.measure_id = f.measure_id "
                f"AND b.category = f.category AND b.period_type = f.period_type AND b.period = '2015' WHERE f.government_id = 'wa' AND f.measure_id = '{measure}' "
                "AND f.category = '' AND f.period_type = 'calendar_year' AND f.period BETWEEN '2015' AND '2025' ORDER BY f.period")

    money = {p.label: p.value for p in db.series("", "SELECT category, value FROM figures WHERE government_id = 'wa' AND measure_id = 'wa/results-road-projects/bridge_money' AND category != ''").points}
    federal = [name for name in money if "ederal" in name]
    states = ["Oregon", "Washington", "Earlier money from both states"]
    if len(federal) != 3 or set(money) != {*federal, *states, "Tolls"}:
        raise AnswerError("the bridge has a new source of money")

    totals = {str(year): db.value(TOTAL, str(year)) for year in range(2015, 2026)}
    four = Series("The four projects", [Point(year, 100 * (total / totals[FIRST] - 1)) for year, total in totals.items()])

    charts = {
        "projects": Chart(
            kind="lines", title="What lawmakers planned to spend on four projects, each year", unit="usd", lead="I-90 to Easton",
            series=[Series(name, db.series(name, HISTORY, pin).points) for name, pin in BIG.values()],
            source_ids=["wa/budget-road-projects"], note="From the list lawmakers update each year. These are the amounts as listed. The next chart compares them with inflation."),
        "costs": Chart(
            kind="lines", title="Percent change since 2015", unit="percent", lead="The four projects", plus=True,
            series=[db.series("Highway construction costs", since("wa/results-road-projects/highway_cost_index")), four, db.series("Everyday inflation", since("wa/about-income-and-inflation/cpi_us"))],
            source_ids=["wa/results-road-projects", "wa/budget-road-projects", "wa/about-income-and-inflation"],
            note="Construction costs and inflation are for the whole country."),
        "bridge": Chart(
            kind="bars", title="The Interstate Bridge, then and now", unit="usd",
            series=[Series("Cost", [
                Point("Likely cost, estimated in 2022", v["bridge_then"]),
                Point("Likely cost, estimated in 2026", v["bridge_now"], highlight=True),
                Point("Money lined up by October 2026", v["bridge_money"]),
            ])], source_ids=["wa/results-road-projects"], note="Both states together, with future inflation included."),
        "all": Chart(
            kind="shares", title="All {followed} projects we could follow, first amount against the latest", unit="count",
            series=[Series("Projects", [
                Point("More than 10% higher", v["higher"], highlight=True),
                Point("Within 10%", v["close"]),
                Point("More than 10% lower", lower),
            ])], source_ids=["wa/budget-road-projects"], note="Not adjusted for inflation. The latest amount is from the last list that shows the project."),
        "money": Chart(
            kind="bars", title="Money lined up for the Interstate Bridge", unit="usd",
            series=[Series("Money", [
                Point("Federal government", sum(money[name] for name in federal)),
                Point("Tolls", money["Tolls"], highlight=True),
                Point("Oregon", money["Oregon"]),
                Point("Washington", money["Washington"]),
                Point("Earlier money from both states", money["Earlier money from both states"]),
            ])], source_ids=["wa/results-road-projects"], note="October 2026. The federal part includes regular federal road money that Washington chose to use here. Tolls are what planners expect to raise."),
    }
    return PageData(topic="state", figures=figures, charts=charts)
