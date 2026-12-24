"""Statewide spending per student, and the range among districts big enough to compare."""

from answers import PageData, AnswerError, Chart, Database, Point, Series


YEAR = "2025-26"
MINIMUM = 1_000
DISTRICTS = """
    WITH districts AS (
        SELECT g.id, REPLACE(g.name, ' School District', '') AS name, g.detail, p.value AS rate,
               e.value AS students, ? AS minimum
        FROM figures p
        JOIN figures e ON e.government_id = p.government_id AND e.period = p.period
             AND e.measure_id = 'school_enrollment' AND e.category = ''
        JOIN governments g ON g.id = p.government_id
        WHERE p.measure_id = 'school_spending_per_student' AND p.category = ''
          AND p.period = ? AND g.kind = 'school'
    ), large AS (
        SELECT * FROM districts WHERE students >= minimum
    )
"""
STATE = """
    SELECT value FROM figures
    WHERE government_id = 'wa' AND measure_id = ? AND category = ? AND period = ?
"""
SHARE = """
    SELECT 100.0 * part.value / total.value FROM figures part
    JOIN figures total ON total.government_id = part.government_id AND total.period = part.period
         AND total.measure_id = part.measure_id AND total.category = ''
    WHERE part.government_id = 'wa' AND part.measure_id = ? AND part.category = ? AND part.period = ?
"""
NAMED = {"Seattle", "Spokane Public Schools", "Tacoma", "Vancouver", "South Bend"}
ONLINE_HOSTS = {"South Bend", "Goldendale", "Omak", "Quillayute Valley"}


def build(db: Database) -> PageData:
    ranked = db.rows(DISTRICTS + "SELECT * FROM large ORDER BY rate", MINIMUM, YEAR)
    if ranked[0]["name"] != "South Bend" or ranked[-1]["name"] != "Seattle":
        raise AnswerError("the lowest or highest large district changed; rewrite the answer")
    if not ONLINE_HOSTS <= {row["name"] for row in ranked[:5]}:
        raise AnswerError("the five lowest districts changed; rewrite the section on online schools")

    common = {"period": YEAR, "source_id": "school_finance"}
    figures = {
        "statewide": db.figure(STATE, "school_spending_per_student", "", YEAR, unit="usd_per_student", **common),
        "teaching": db.figure(SHARE, "school_spending_per_student", "Teaching", YEAR, unit="percent", **common),
        "state_paid": db.figure(STATE, "school_revenue_per_student", "State", YEAR, unit="usd_per_student", **common),
        "state_share": db.figure(SHARE, "school_revenue_per_student", "State", YEAR, unit="percent", **common),
        "local_paid": db.figure(STATE, "school_revenue_per_student", "Local property taxes and other local taxes", YEAR,
                                unit="usd_per_student", **common),
        "federal_paid": db.figure(STATE, "school_revenue_per_student", "Federal", YEAR, unit="usd_per_student", **common),
        "building": db.figure(
            "SELECT SUM(value) FROM figures WHERE government_id = 'wa' AND measure_id = 'school_spending_all_funds' "
            "AND category IN ('Buildings and major repairs', 'Bond payments', 'School buses') AND period = ?", YEAR, unit="usd", **common),
    }
    for key, query, unit in [
        ("minimum", "SELECT MIN(minimum) FROM large", "count"),
        ("low", "SELECT MIN(rate) FROM large", "usd_per_student"),
        ("high", "SELECT MAX(rate) FROM large", "usd_per_student"),
        ("everyone", "SELECT COUNT(*) FROM districts", "count"),
        ("small", "SELECT COUNT(*) FROM districts WHERE students < minimum", "count"),
        ("small_share", "SELECT 100.0 * SUM(CASE WHEN students < minimum THEN students END) / SUM(students) FROM districts", "percent"),
        ("keller_students", "SELECT students FROM districts WHERE name = 'Keller'", "count"),
        ("keller", "SELECT rate FROM districts WHERE name = 'Keller'", "usd_per_student"),
    ]:
        figures[key] = db.figure(DISTRICTS + query, MINIMUM, YEAR, unit=unit, **common)

    uses = db.rows(
        "SELECT category, value FROM figures WHERE government_id = 'wa' AND measure_id = 'school_spending_per_student' "
        "AND category <> '' AND period = ? ORDER BY value DESC", YEAR)
    charts = {
        "range": Chart(
            "dots", "Spending per student in 2025-26, districts with at least {minimum} students", "usd_per_student",
            [Series("Spending per student", [
                Point(row["name"], row["rate"], highlight=row["name"] in NAMED) for row in ranked
            ])],
            ["school_finance"],
        ),
        "uses": Chart(
            "shares", "What {statewide} per student paid for", "usd_per_student",
            [Series("Spending per student", [Point(row["category"], row["value"]) for row in uses])],
            ["school_finance"],
        ),
    }

    return PageData(
        topic="schools",
        figures=figures,
        charts=charts,
    )
