"""Enrollment, staff and spending since enrollment peaked in 2019-20."""

from answers import PageData, AnswerError, Chart, Database, Point, Series


START, END = "2019-20", "2025-26"
VALUE = """
    SELECT value FROM figures
    WHERE government_id = 'wa' AND measure_id = ? AND category = ? AND period = ?
"""
CHANGE = """
    SELECT {sign} * (b.value - a.value){scale} FROM figures a
    JOIN figures b ON b.government_id = a.government_id AND b.measure_id = a.measure_id AND b.category = a.category
    WHERE a.government_id = 'wa' AND a.measure_id = ? AND a.category = ? AND a.period = ? AND b.period = ?
"""
SUPPORT = "Other professional staff, including counselors and nurses"
AIDES = "Support staff, including aides, drivers and cooks"
# What the money bought, with a shorter label for the chart.
TYPES = {
    "Salaries of teachers, principals and other certificated staff": "Salaries: teachers, principals and others in certificated jobs",
    "Salaries of aides, drivers, office and other classified staff": "Salaries: aides, drivers, office and other staff",
    "Employee benefits": "Employee benefits",
    "Purchased services": "Purchased services",
    "Supplies and materials": "Supplies and materials",
    "Travel": "Travel",
    "Equipment and other capital outlay": "Equipment",
}
PAY = "SUM(CASE WHEN category LIKE 'Salaries of %' OR category = 'Employee benefits' THEN {} END)"


def build(db: Database) -> PageData:
    common = {"source_id": "school_finance"}
    span = f"{START} to {END}"

    def change(measure, category="", *, unit, sign=1, start=START, end=END):
        sql = CHANGE.format(sign=sign, scale=" * 100.0 / a.value" if unit == "percent" else "")
        return db.figure(sql, measure, category, start, end, unit=unit, period=f"{start} to {end}", **common)

    peak = db.rows("SELECT period FROM figures WHERE government_id = 'wa' AND measure_id = 'school_enrollment_k12' "
                   "AND category = '' ORDER BY value DESC LIMIT 1")[0]["period"]
    jumps = db.rows(
        "SELECT b.period FROM figures a JOIN figures b ON b.government_id = a.government_id AND b.measure_id = a.measure_id "
        "AND b.category = a.category AND CAST(SUBSTR(b.period, 1, 4) AS INTEGER) = CAST(SUBSTR(a.period, 1, 4) AS INTEGER) + 1 "
        "WHERE a.government_id = 'wa' AND a.measure_id = 'school_spending' AND a.category = '' ORDER BY b.value / a.value DESC LIMIT 1")
    if peak != START or jumps[0]["period"] != "2018-19":
        raise AnswerError("the enrollment peak or the largest yearly jump moved; rewrite the answer")

    if db.value(VALUE, "school_enrollment", "", END) >= db.value(VALUE, "school_enrollment", "", START):
        raise AnswerError("the wider student count no longer fell; rewrite the per-student text")

    figures = {
        "pay_share": db.figure(
            f"SELECT 100.0 * {PAY.format('added')} / SUM(CASE WHEN category = '' THEN added END) FROM ("
            "SELECT a.category, b.value - a.value AS added FROM figures a JOIN figures b ON b.government_id = a.government_id "
            "AND b.measure_id = a.measure_id AND b.category = a.category WHERE a.government_id = 'wa' "
            "AND a.measure_id = 'school_spending_by_type' AND a.period = ? AND b.period = ?)", START, END, unit="percent", period=span, **common),
        "pay_now": db.figure(
            f"SELECT 100.0 * {PAY.format('value')} / SUM(CASE WHEN category = '' THEN value END) FROM figures "
            "WHERE government_id = 'wa' AND measure_id = 'school_spending_by_type' AND period = ?", END, unit="percent", period=END, **common),
        "services_added": change("school_spending_by_type", "Purchased services", unit="usd"),
        "spending_up": change("school_spending", unit="percent"),
        "spending_added": change("school_spending", unit="usd"),
        "spending_now": db.figure(VALUE, "school_spending", "", END, unit="usd", period=END, **common),
        "staff_up": change("school_staff", unit="percent"),
        "students_down": change("school_enrollment_k12", unit="percent", sign=-1),
        "students_lost": change("school_enrollment_k12", unit="count", sign=-1),
        "teachers_lost": change("school_staff", "Teachers", unit="count", sign=-1),
        "aides_added": change("school_staff", AIDES, unit="count"),
        "support_added": change("school_staff", SUPPORT, unit="count"),
        "per_student_up": change("school_spending_per_student", unit="percent"),
        "state_before": db.figure(VALUE, "school_revenue_per_student", "State", START, unit="usd_per_student", period=START, **common),
        "state_now": db.figure(VALUE, "school_revenue_per_student", "State", END, unit="usd_per_student", period=END, **common),
        "jump": change("school_spending", unit="percent", start="2017-18", end="2018-19"),
        "jump_state": change("school_revenue", "State", unit="percent", start="2017-18", end="2018-19"),
    }

    lines = []
    for name, measure in [("Spending", "school_spending"), ("Staff", "school_staff"), ("Students", "school_enrollment_k12")]:
        rows = db.rows(
            "SELECT b.period, 100.0 * (b.value - a.value) / a.value AS change FROM figures a "
            "JOIN figures b ON b.government_id = a.government_id AND b.measure_id = a.measure_id AND b.category = a.category "
            "WHERE a.government_id = 'wa' AND a.measure_id = ? AND a.category = '' AND a.period = ? "
            "AND b.period BETWEEN a.period AND ? AND b.status = 'final' ORDER BY b.period", measure, START, END)
        lines.append(Series(name, [Point(row["period"], row["change"]) for row in rows]))

    totals = {period: db.value(VALUE, "school_spending", "", period) for period in (START, END)}
    pieces = db.rows(
        "SELECT a.category, b.value - a.value AS added FROM figures a "
        "JOIN figures b ON b.government_id = a.government_id AND b.measure_id = a.measure_id AND b.category = a.category "
        "WHERE a.government_id = 'wa' AND a.measure_id = 'school_spending_by_type' AND a.category <> '' "
        "AND a.period = ? AND b.period = ? ORDER BY added DESC", START, END)
    if abs(totals[START] + sum(row["added"] for row in pieces) - totals[END]) > 10:
        raise AnswerError("types of spending do not add up to the change in total spending")
    if [row["category"] for row in pieces if row["category"] not in TYPES] or pieces[3]["category"] != "Employee benefits":
        raise AnswerError("the types of spending or their order changed; rewrite the section on where the money went")

    charts = {
        "change": Chart("lines", "Percent change since 2019-20 in school spending, staff and K-12 students", "percent",
                        lines, ["school_finance"],
                        note="The starting year was not a normal one. School buildings closed in March 2020, and the state projected "
                             "enrollment from April on."),
        "types": Chart(
            "steps", "How yearly spending grew from 2019-20 to 2025-26, by what it paid for", "usd",
            [Series("General fund spending", [
                Point(START, totals[START], note="Total", highlight=True),
                *(Point(TYPES[row["category"]], row["added"]) for row in pieces),
                Point(END, totals[END], note="Total", highlight=True),
            ])],
            ["school_finance"]),
    }

    return PageData(
        topic="schools",
        figures=figures,
        charts=charts,
    )
