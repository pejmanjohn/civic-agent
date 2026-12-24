"""Year-end general fund balance against a year of general fund spending."""

from answers import PageData, AnswerError, Chart, Database, Point, Series


YEAR, BEFORE, PEAK = "2025-26", "2024-25", "2020-21"
MONTHS = 12
DISTRICTS = """
    WITH districts AS (
        SELECT g.id, REPLACE(g.name, ' School District', '') AS name, b.value AS savings, s.value AS spending,
               e.value AS students, 100.0 * b.value / s.value AS share, s.value / ? AS month
        FROM figures b
        JOIN figures s ON s.government_id = b.government_id AND s.period = b.period
             AND s.measure_id = 'school_spending' AND s.category = ''
        JOIN figures e ON e.government_id = b.government_id AND e.period = b.period
             AND e.measure_id = 'school_enrollment' AND e.category = ''
        JOIN governments g ON g.id = b.government_id
        WHERE b.measure_id = 'school_fund_balance' AND b.category = '' AND b.period = ?
          AND g.detail = 'School district'
    )
"""
BELOW_ZERO = {"Vancouver", "Shelton", "Kiona-Benton City"}


def build(db: Database) -> PageData:
    negative = {row["name"] for row in db.rows(DISTRICTS + "SELECT name FROM districts WHERE savings < 0", MONTHS, YEAR)}
    if negative != BELOW_ZERO:
        raise AnswerError(f"districts below zero changed: {negative}")
    if db.value(DISTRICTS + "SELECT COUNT(*) FROM districts WHERE savings < month AND name IN ('Seattle', 'Vancouver')", MONTHS, YEAR) != 2:
        raise AnswerError("Seattle or Vancouver is no longer under a month; rewrite the answer")

    def figure(query, unit, year=YEAR):
        return db.figure(DISTRICTS + query, MONTHS, year, unit=unit, period=f"August 31, 20{year[-2:]}", source_id="school_finance")

    under = "SELECT COUNT(*) FROM districts WHERE savings < month"
    one = "SELECT {} FROM districts WHERE name = '{}'"
    figures = {
        "all": figure("SELECT COUNT(*) FROM districts", "count"),
        "under": figure(under, "count"),
        "taught": figure("SELECT 100.0 * SUM(CASE WHEN savings < month THEN students END) / SUM(students) FROM districts", "percent"),
        "under_before": figure(under, "count", BEFORE),
        "under_peak": figure(under, "count", PEAK),
        "month": db.figure("SELECT 100.0 / ?", MONTHS, unit="percent", period="One month of a year", source_id="school_finance"),
        "vancouver_then": figure(one.format("savings", "Vancouver"), "usd", "2021-22"),
        "vancouver_short": figure(one.format("-savings", "Vancouver"), "usd"),
        "seattle_before": figure(one.format("savings", "Seattle"), "usd", BEFORE),
        "seattle_now": figure(one.format("savings", "Seattle"), "usd"),
        "seattle_days": figure(one.format("365.0 * savings / spending", "Seattle"), "count"),
        "bellevue_now": figure(one.format("savings", "Bellevue"), "usd"),
    }
    if db.value(DISTRICTS + one.format("savings", "Bellevue"), MONTHS, BEFORE) >= 0:
        raise AnswerError("Bellevue was not below zero in the year before")

    lowest = db.rows(DISTRICTS + "SELECT name, share, savings FROM districts ORDER BY share LIMIT 10", MONTHS, YEAR)
    history = []
    for name, only in [("Seattle", "g.id = 'school:17001'"), ("Vancouver", "g.id = 'school:06037'"),
                       ("All school districts", "g.detail = 'School district'")]:
        rows = db.rows(
            "SELECT b.period, 100.0 * SUM(b.value) / SUM(s.value) AS share FROM figures b "
            "JOIN figures s ON s.government_id = b.government_id AND s.period = b.period "
            "AND s.measure_id = 'school_spending' AND s.category = '' JOIN governments g ON g.id = b.government_id "
            f"WHERE b.measure_id = 'school_fund_balance' AND b.category = '' AND {only} GROUP BY b.period ORDER BY b.period")
        history.append(Series(name, [Point(row["period"], row["share"]) for row in rows]))
    charts = {
        "lowest": Chart(
            "bars", "The ten lowest general fund balances, as a share of a year's spending", "percent",
            [Series("Balance on August 31, 2026", [
                Point(row["name"], row["share"], highlight=row["savings"] < 0) for row in lowest])],
            ["school_finance"], note="One month of spending is about {month}. Bars below zero mean the fund ended the year in "
                                            "deficit. They do not mean the district ran out of cash."),
        "history": Chart(
            "lines", "Year-end general fund balance as a share of a year's spending, 2013-14 to 2025-26", "percent",
            history, ["school_finance"]),
    }
    guidance = ("School District Budget Challenges and Financial Insolvency, Office of Superintendent of Public Instruction",
                "https://ospi.k12.wa.us/policy-funding/school-apportionment/guidance-and-tools/"
                "school-district-budget-challenges-and-financial-insolvency")

    return PageData(
        topic="schools",
        figures=figures,
        charts=charts,
    )
