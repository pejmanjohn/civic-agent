"""Why the state's main account runs short, what covered it until now, and what can be done about it.

"The main account" is the group of accounts in the four-year budget outlook, treated as one. The spending page
calls them the main accounts. What the state "collects" is the forecast council's cash count for them, which
includes lottery money. Leftover money, the rainy day fund and other transfers are not collections. Years are
labeled by the June they end in.
"""

from answers import PageData, AnswerError, Chart, Database, Point, Series, display


ONE = "SELECT value FROM figures WHERE government_id = 'wa' AND measure_id = ? AND category = ? AND period = ?"
SHORT = "SELECT -value FROM figures WHERE government_id = 'wa' AND measure_id = ? AND category = '' AND period = ?"
# Regular revenue and spending for each year. The Legislature's own staff join the same two
# spending records in slides 14 and 18 of their December 10, 2026 presentation.
YEARS = """
    SELECT r.period, r.value AS revenue, s.value AS spending FROM figures r
    JOIN figures s ON s.government_id = r.government_id AND s.period = r.period AND s.category = ''
      AND s.period_type = r.period_type
      AND s.measure_id = CASE WHEN r.period < 'FY2026' THEN 'outlook_actual_spending' ELSE 'staff_spending' END
    WHERE r.government_id = 'wa' AND r.category = '' AND r.period_type = 'fiscal_year' AND r.period >= 'FY2014'
      AND r.measure_id = CASE WHEN r.period < 'FY2027' THEN 'outlook_cash_revenue' ELSE 'governor_revenue' END
"""
GAP = f"SELECT SUM(spending - revenue) FROM ({YEARS}) WHERE period BETWEEN ? AND ?"
GROWTH = f"SELECT 100.0 * (b.{{0}} / a.{{0}} - 1) FROM ({YEARS}) a, ({YEARS}) b WHERE a.period = ? AND b.period = ?"
# What prices and population together would have added, in percent.
KEEP_UP = """
    SELECT 100.0 * ((p2.value / p1.value) * (n2.value / n1.value) - 1)
    FROM figures p1, figures p2, figures n1, figures n2
    WHERE p1.government_id = 'wa' AND p2.government_id = 'wa' AND n1.government_id = 'wa' AND n2.government_id = 'wa'
      AND p1.measure_id = 'cpi_us' AND p2.measure_id = 'cpi_us'
      AND n1.measure_id = 'population_april' AND n2.measure_id = 'population_april'
      AND p1.category = '' AND p2.category = '' AND n1.category = '' AND n2.category = ''
      AND p1.period = ? AND n1.period = p1.period AND p2.period = ? AND n2.period = p2.period
"""
# Everything that is neither money carried in nor collections: transfers, the yearly rainy day deposit, corrections to
# earlier years and other accounting adjustments. It is what is left over, so never call it just transfers.
MOVED = """
    SELECT SUM(t.value - o.value - r.value) FROM figures t
    JOIN figures o ON o.government_id = t.government_id AND o.period = t.period AND o.measure_id = 'staff_opening'
    JOIN figures r ON r.government_id = t.government_id AND r.period = t.period AND r.measure_id = 'governor_revenue'
    WHERE t.government_id = 'wa' AND t.measure_id = 'staff_resources' AND t.period BETWEEN ? AND ?
"""
# Money left each June: closed years from earlier outlooks, then the Legislature's budget staff.
LEFT = """
    SELECT period, value FROM figures WHERE government_id = 'wa' AND category = '' AND period_type = 'fiscal_year'
      AND ((measure_id = 'june_balance' AND period <= 'FY2026') OR (measure_id = 'staff_ending' AND period BETWEEN 'FY2027' AND 'FY2028'))
    ORDER BY period
"""
SAVINGS = """
    SELECT period, value FROM figures WHERE government_id = 'wa' AND category = '' AND period_type = 'fiscal_year'
      AND (measure_id = 'budget_stabilization' OR (measure_id = 'staff_rainy_day' AND period BETWEEN 'FY2027' AND 'FY2028'))
    ORDER BY period
"""
DAYS = f"SELECT 365.0 * ({ONE}) / ({ONE})"
ADDED = """
    SELECT SUM(b.value - a.value) FROM figures a JOIN figures b ON b.government_id = a.government_id
      AND b.measure_id = a.measure_id AND b.category = a.category
    WHERE a.government_id = 'wa' AND a.measure_id = 'outlook_actual_spending' AND a.category IN ({})
      AND a.period = 'FY2019' AND b.period = 'FY2025'
"""
# Shares of the increase that people can picture. The first two come from the area totals, the rest from single agencies.
PIECES = [
    ("Public schools", "area", "Public schools"),
    ("Health coverage", "agency", "WA State Health Care Authority"),
    ("Children and families", "agency", "Children, Youth, and Families"),
    ("Long-term care", "agency", "Long-Term Care"),
    ("Colleges and universities", "area", "Higher education"),
    ("Food and cash help", "agency", "Economic Services Administration"),
    ("Developmental disabilities", "agency", "Developmental Disabilities"),
    ("Housing and other grants", "agency", "Department of Commerce"),
    ("Natural resources and parks", "area", "Natural resources"),
    ("Debt payments", "agency", "Bond Retirement and Interest"),
    ("State mental hospitals", "agency", "Mental Health"),
    ("Tax agency, with tax credits", "agency", "Department of Revenue"),
]
CARE = {"Health coverage", "Children and families", "Long-term care", "Food and cash help", "Developmental disabilities", "State mental hospitals"}
# The four parts of the governor's number, in the words of his budget book made plain.
GOVERNOR_COUNTS = {
    "ofm_required": "Changes in how many people use state services, and costs the state has to pay",
    "ofm_needed": "Other cost increases it calls necessary",
    "ofm_agencies": "What agencies need to keep today's services going",
    "ofm_start": "What it says was already missing before those costs",
}
# Shorter names for what districts spend on.
ACTIVITY = {"Teaching": "Teaching and school activities", "Student and teacher support": "Counseling, health and teacher support", "Technology, printing, debt and other": "Technology and other"}
ADMINISTRATION = ("Central administration", "Principals and program supervision")
CARE_ADDED = """
    SELECT SUM(b.value - a.value) FROM figures a JOIN figures b ON b.government_id = a.government_id
      AND b.measure_id = a.measure_id AND b.category = a.category
    WHERE a.government_id = 'wa' AND a.measure_id = 'outlook_agency_spending' AND a.period = 'FY2019' AND b.period = 'FY2025'
      AND a.category IN ('WA State Health Care Authority', 'Children, Youth, and Families', 'Long-Term Care',
                         'Economic Services Administration', 'Developmental Disabilities', 'Mental Health')
"""
SCHOOLS = """
    SELECT SUM(CASE period WHEN '2024-25' THEN value ELSE -value END) FROM figures
    WHERE government_id LIKE 'school:%' AND measure_id = 'school_spending' AND category = ? AND period IN ('2018-19', '2024-25')
"""
DISTRICTS_ON = "SELECT SUM(value) FROM figures WHERE government_id LIKE 'school:%' AND measure_id = 'school_spending' AND category = ? AND period = '2018-19'"
DISTRICTS_TYPE = "SELECT SUM(value) FROM figures WHERE government_id LIKE 'school:%' AND measure_id = 'school_spending_by_type' AND category = '' AND period = '2024-25'"
DISTRICTS_PAY = DISTRICTS_TYPE.replace("category = ''", "(category LIKE 'Salaries of %' OR category = 'Employee benefits')")
STUDENTS = "SELECT SUM(value) FROM figures WHERE measure_id = 'school_enrollment_k12' AND category = '' AND government_id LIKE 'school:%' AND period = ?"
STAFF = "SELECT value FROM figures WHERE government_id = 'wa' AND measure_id = 'school_staff' AND category = ? AND period = ?"
BY_TYPE = "SELECT value FROM figures WHERE government_id = 'wa' AND measure_id = 'state_spending_by_type' AND category = ? AND period = ?"


def name(period: str) -> str:
    return period.replace("FY", "")


def build(db: Database) -> PageData:
    outlook = {"unit": "usd", "source_id": "state_outlook", "status": "provisional"}
    june = {**outlook, "period": "June 30, 2028"}
    closed = {"unit": "usd", "source_id": "state_history", "status": "final"}

    def total(measure, period, when, **extra):
        return db.figure(ONE, measure, "", period, **{**outlook, "period": when, **extra})

    def growth(column, start, end, **extra):
        return db.figure(GROWTH.format(column), start, end, **{**closed, "unit": "percent", "period": f"{name(start)} to {name(end)}", **extra})

    def balance(year, **extra):
        return db.figure(ONE, "june_balance", "", f"FY{year}", **{**outlook, "status": "final", "period": f"June 30, {year}", **extra})

    def moved(category):
        return db.figure(ONE, "moved_into_main_accounts", category, "2025-27", **{**outlook, "period": "July 2025 to June 2027"})

    def governor_cost(category):
        return db.figure(ONE, "ofm_shortfall_costs", category, "FY2028", **june)

    def added_jobs(category):
        return db.figure(f"SELECT ({STAFF}) - ({STAFF})", category, "2025-26", category, "2019-20", **jobs)

    def staff_share(category, period):
        return db.figure(f"SELECT 100.0 * ({STAFF}) / ({STAFF})", category, period, "", period, **{**jobs, "unit": "percent", "period": period})

    def plan_part(*categories):
        marks = ", ".join("?" * len(categories))
        return db.figure("SELECT SUM(value) FROM figures WHERE government_id = 'wa' AND measure_id = 'ofm_shortfall_actions' "
                         f"AND period = 'FY2028' AND category IN ({marks})", *categories, **{**june, "status": "proposed"})

    state = {**closed, "unit": "percent"}
    detail = {"unit": "percent", "source_id": "state_spending_detail", "status": "final", "period": "2017-19 to 2023-25"}
    district = {"unit": "percent", "source_id": "school_finance", "status": "final", "period": "2018-19 to 2024-25"}
    pay = {"unit": "percent", "source_id": "teacher_pay", "status": "final", "period": "2018-19 to 2024-25"}
    jobs = {"unit": "count", "source_id": "school_finance", "status": "final", "period": "2019-20 to 2025-26"}

    def more(measure, start, end, **kind):
        return db.figure(f"SELECT 100.0 * (({ONE}) / ({ONE}) - 1)", measure, "", end, measure, "", start, **kind)

    everything = ADDED.format("''")
    figures = {
        # The site reads "staff" and "year_spending" for the bar at the top of the page.
        "staff": db.figure(SHORT, "staff_ending", "FY2028", **june),
        "peak": balance(2022),
        "days_peak": db.figure(DAYS, "june_balance", "", "FY2022", "outlook_actual_spending", "", "FY2022",
                               unit="count", period="June 30, 2022", source_id="state_outlook"),
        "cushion_left": total("staff_ending", "FY2027", "June 30, 2027"),
        "days_left": db.figure(DAYS, "staff_ending", "", "FY2027", "staff_spending", "", "FY2027",
                               unit="count", period="June 30, 2027", source_id="state_outlook", status="provisional"),
        "schools": db.figure(f"SELECT 100.0 * ({ONE}) / ({ONE})", "outlook_actual_spending", "Public schools", "FY2025",
                             "outlook_actual_spending", "", "FY2025", **{**closed, "unit": "percent", "period": "July 2024 to June 2025"}),
        # The pandemic and what followed.
        "surge": growth("revenue", "FY2020", "FY2022"),
        "widest": db.figure(GAP, "FY2025", "FY2025", **{**closed, "period": "July 2024 to June 2025"}),
        "property_drop": db.figure(f"SELECT 100.0 * (1 - ({ONE}) / ({ONE}))", "dor_tax_collections", "Real Estate Excise", "FY2024",
                                   "dor_tax_collections", "Real Estate Excise", "FY2022", **{**closed, "unit": "percent", "period": "2022 to 2024"}),
        "care_share": db.figure(f"SELECT 100.0 * ({CARE_ADDED}) / ({everything})", unit="percent", period="2019 to 2025", source_id="state_spending_detail"),
        "schools_share": db.figure(f"SELECT 100.0 * ({ADDED.format(chr(39) + 'Public schools' + chr(39))}) / ({everything})", unit="percent", period="2019 to 2025", source_id="state_history"),
        "colleges_share": db.figure(f"SELECT 100.0 * ({ADDED.format(chr(39) + 'Higher education' + chr(39))}) / ({everything})", unit="percent", period="2019 to 2025", source_id="state_history"),
        # Schools and their staff.
        "schools_up": db.figure(f"SELECT 100.0 * (({ONE}) / ({ONE}) - 1)", "outlook_actual_spending", "Public schools", "FY2025",
                                "outlook_actual_spending", "Public schools", "FY2019", **{**state, "period": "2019 to 2025"}),
        "prices_up": more("cpi_us", "FY2019", "FY2025", unit="percent", source_id="prices_and_incomes", status="final", period="2019 to 2025"),
        "students_down": db.figure(f"SELECT 100.0 * (1 - ({STUDENTS}) / ({STUDENTS}))", "2024-25", "2018-19", **district),
        "schools_2019": db.figure(f"SELECT 100.0 * ({ONE}) / ({ONE})", "outlook_actual_spending", "Public schools", "FY2019",
                                  "outlook_actual_spending", "", "FY2019", **{**state, "period": "July 2018 to June 2019"}),
        "pay_level": db.figure(f"SELECT 100.0 * ({DISTRICTS_PAY}) / ({DISTRICTS_TYPE})", unit="percent", source_id="school_finance", status="final", period="2024-25"),
        "sped_share": db.figure(f"SELECT 100.0 * (({ONE}) - ({ONE})) / (({ONE}) - ({ONE}))",
                                *[p for m, c in (("outlook_agency_spending", "Special Education"), ("outlook_actual_spending", "Public schools"))
                                  for y in ("FY2025", "FY2019") for p in (m, c, y)], **{**state, "source_id": "state_spending_detail", "period": "2019 to 2025"}),
        "sped_students": more("special_education_students", "2019-20", "2024-25", **{**state, "period": "2019-20 to 2024-25"}),
        "jump_2019": db.figure(f"SELECT 100.0 * (({ONE}) / ({ONE}) - 1)", "outlook_actual_spending", "Public schools", "FY2019",
                               "outlook_actual_spending", "Public schools", "FY2018", **{**state, "period": "2018 to 2019"}),
        "teachers_lost": db.figure(f"SELECT ({STAFF}) - ({STAFF})", "Teachers", "2019-20", "Teachers", "2025-26", **jobs),
        "specialists_added": added_jobs("Other professional staff, including counselors and nurses"),
        "support_added": added_jobs("Support staff, including aides, drivers and cooks"),
        # Cents of every extra dollar. A percent here read like the size of a raise.
        "admin_share": db.figure(f"SELECT 100.0 * (({SCHOOLS}) + ({SCHOOLS})) / ({SCHOOLS})", *ADMINISTRATION, "", **{**district, "unit": "count"}),
        "teaching_share": db.figure(f"SELECT 100.0 * ({SCHOOLS}) / ({SCHOOLS})", "Teaching", "", **{**district, "unit": "count"}),
        "teaching_before": db.figure(f"SELECT 100.0 * ({DISTRICTS_ON}) / ({DISTRICTS_ON})", "Teaching", "", **{**district, "period": "2018-19"}),
        "teachers_lost_share": db.figure(f"SELECT 100.0 * (1 - ({STAFF}) / ({STAFF}))", "Teachers", "2025-26", "Teachers", "2019-20", **{**jobs, "unit": "percent"}),
        # Teacher pay.
        "pay_up": more("teacher_pay", "2018-19", "2024-25", **pay),
        "pay_inflation": more("cpi_us", "2018-19", "2024-25", **{**pay, "source_id": "prices_and_incomes"}),
        "pay_then": db.figure(ONE, "teacher_pay", "", "2017-18", **{**pay, "unit": "usd", "period": "2017-18"}),
        "pay_now": db.figure(ONE, "teacher_pay", "", "2024-25", **{**pay, "unit": "usd", "period": "2024-25"}),
        "benefits_up": more("teacher_benefits", "2017-18", "2024-25", **{**pay, "period": "2017-18 to 2024-25"}),
        "pay_jump": more("teacher_pay", "2017-18", "2018-19", **{**pay, "period": "2017-18 to 2018-19"}),
        "pay_long": more("teacher_pay", "2017-18", "2024-25", **{**pay, "period": "2017-18 to 2024-25"}),
        "inflation_long": more("cpi_us", "2017-18", "2024-25", **{**pay, "source_id": "prices_and_incomes", "period": "2017-18 to 2024-25"}),
        "admins": staff_share("Principals and administrators", "2019-20"),
        # State government.
        "jobs_up": more("state_fte", "FY2019", "FY2025", **{**state, "period": "2019 to 2025"}),
        "people_up": more("population_april", "FY2019", "FY2025", unit="percent", source_id="prices_and_incomes", status="final", period="2019 to 2025"),
        "jobs_down": db.figure(f"SELECT 100.0 * (1 - ({ONE}) / ({ONE}))", "state_fte", "", "FY2026", "state_fte", "", "FY2025", **{**state, "period": "2025 to 2026"}),
        "contracts_then": db.figure(BY_TYPE, "Professional contracts", "2017-19", **{**detail, "unit": "usd", "period": "2017-19"}),
        "contracts_now": db.figure(BY_TYPE, "Professional contracts", "2023-25", **{**detail, "unit": "usd", "period": "2023-25"}),
        "jobs_where": db.figure(f"SELECT 100.0 * (({ONE}) - ({ONE}) + ({ONE}) - ({ONE})) / (({ONE}) - ({ONE}))",
                                *[p for c in ("Education", "Human services", "") for y in ("FY2025", "FY2019") for p in ("state_fte", c, y)],
                                **{**state, "period": "2019 to 2025"}),
        "spent_2019": total("outlook_actual_spending", "FY2019", "July 2018 to June 2019", **closed),
        "spent_2025": total("outlook_actual_spending", "FY2025", "July 2024 to June 2025", **closed),
        "spending_up": growth("spending", "FY2019", "FY2025"),
        "revenue_up": growth("revenue", "FY2019", "FY2025"),
        "keep_up": db.figure(KEEP_UP, "FY2019", "FY2025", unit="percent", period="2019 to 2025", source_id="prices_and_incomes"),
        "spending_up_26": growth("spending", "FY2019", "FY2026", status="provisional"),
        "revenue_up_26": growth("revenue", "FY2019", "FY2026", status="provisional"),
        "keep_up_26": db.figure(KEEP_UP, "FY2019", "FY2026", unit="percent", period="2019 to 2026", source_id="prices_and_incomes", status="provisional"),
        # From June 2025 to June 2028.
        "left_2026": balance(2026, status="provisional"),
        "year_spending": total("staff_spending", "FY2028", "July 2027 to June 2028"),
        "share": db.figure(f"SELECT 100.0 * ({SHORT}) / ({ONE})", "staff_ending", "FY2028", "staff_spending", "", "FY2028",
                           **{**june, "unit": "percent", "period": "July 2027 to June 2028"}),
        "ofm": total("ofm_shortfall", "FY2028", "June 30, 2028"),
        "ofm_parts": db.figure("SELECT SUM(value) FROM figures WHERE government_id = 'wa' AND measure_id = 'ofm_shortfall_costs' AND period = ?", "FY2028", **june),
        "ofm_required": governor_cost("Caseload changes and mandatory costs"),
        "ofm_needed": governor_cost("Other necessary cost increases"),
        "ofm_agencies": governor_cost("Other agency costs to maintain services"),
        "ofm_start": governor_cost("Starting deficit"),
        # What can be done.
        "rainy_now": total("budget_stabilization", "FY2026", "June 30, 2026", **closed),
        "still_short": db.figure(SHORT, "staff_reserves", "FY2028", **june),
        "tax": total("erfc_individual_income_tax", "FY2029", "April to June 2029"),
        "without": db.figure(f"SELECT ({ONE}) - ({ONE})", "erfc_individual_income_tax", "", "FY2029", "staff_ending", "", "FY2029",
                             **{**outlook, "period": "June 30, 2029"}),
        "cuts": plan_part("Spending reductions"),
        "plan_total": total("ofm_shortfall_covered", "FY2028", "June 30, 2028", status="proposed"),
        "other_money": plan_part("Other funds", "Revenue and resources"),
        "pauses": plan_part("Temporary pauses, cuts and delays"),
        "efficiencies": plan_part("Efficiencies and adjustments"),
        # In the notes at the end.
        "from_rainy": moved("From the rainy day fund"),
        "from_other": moved("From other state accounts"),
        "low": db.figure(GAP, "FY2028", "FY2028", **{**outlook, "period": "July 2027 to June 2028"}),
        "deposit": db.figure(MOVED.replace("SUM(", "-SUM(", 1), "FY2028", "FY2028", **{**outlook, "period": "July 2027 to June 2028"}),
        "set_aside": db.figure(f"SELECT ({ONE}) - ({ONE})", "rescue_plan_reserve", "", "FY2023", "rescue_plan_reserve", "", "FY2022",
                               **{**outlook, "status": "final", "period": "July 2022 to June 2023"}),
        "increase": db.figure(everything, unit="usd", period="2019 to 2025", source_id="state_history"),
        "reserve": total("rescue_plan_reserve", "FY2023", "June 30, 2023", status="final"),
        "april": db.figure(SHORT, "outlook_ending", "FY2028", **june),
        "relief": total("dor_tax_relief", "FY2029", "July 2028 to June 2029"),
        "credit": total("dor_working_families_credit", "FY2029", "July 2028 to June 2029"),
    }

    years = db.rows(YEARS + " ORDER BY r.period")
    gaps = {name(y["period"]): y["revenue"] - y["spending"] for y in years}
    # The words lean on these facts, so stop if one changes.
    if any(gaps[str(y)] < 0 for y in (2019, 2021, 2022, 2023)) or any(gaps[str(y)] > 0 for y in range(2024, 2029)):
        raise AnswerError("the years with a gap changed; rewrite the first answer and what follows the pandemic")
    if gaps["2025"] != min(gaps.values()):
        raise AnswerError("the widest gap moved to another year")
    if (display(figures["ofm"]), display(figures["staff"])) != ("$4.0 billion", "$1.5 billion"):
        raise AnswerError("the two estimates changed; rewrite the question about them")
    recover = db.value(ONE, "staff_ending", "", "FY2029")
    if not 0 < recover < 2e8:
        raise AnswerError("staff no longer show the account just above zero in June 2029; rewrite the tax section")
    if not 0 < figures["still_short"].value < 1e8:
        raise AnswerError("the rainy day fund is no longer nearly the size of the shortfall")
    ratio = [db.value(GAP, f"FY{y}", f"FY{y}") / db.value(ONE, "outlook_actual_spending", "", f"FY{y}") for y in range(2014, 2020)]
    if max(map(abs, ratio)) > 0.06:
        raise AnswerError("spending and collections were not about even before the pandemic")
    left = {name(r["period"]): r["value"] for r in db.rows(LEFT)}
    if max(left, key=left.get) != "2022" or min(left, key=left.get) != "2028":
        raise AnswerError("the highest or lowest June balance moved to another year")
    falls = db.rows("""SELECT b.period FROM figures a JOIN figures b ON b.government_id = a.government_id AND b.measure_id = a.measure_id
        AND CAST(SUBSTR(b.period, 3) AS INTEGER) = CAST(SUBSTR(a.period, 3) AS INTEGER) + 1
        WHERE a.government_id = 'wa' AND a.measure_id = 'outlook_cash_revenue' AND b.value < a.value ORDER BY b.period""")
    if [row["period"] for row in falls][-2:] != ["FY2010", "FY2024"]:
        raise AnswerError("the last years in which collections fell changed")

    def since(column, start):
        return db.value(GROWTH.format(column), f"FY{start}", "FY2026")

    for start in range(2014, 2026):
        if since("spending", start) <= db.value(KEEP_UP, f"FY{start}", "FY2026"):
            raise AnswerError(f"spending no longer beat prices and population from {start}")
        if start <= 2023 and since("spending", start) <= since("revenue", start):
            raise AnswerError(f"spending no longer grew more than collections from {start}")

    if db.value(ONE, "dor_tax_collections", "Retail Sales", "FY2024") > 1.01 * db.value(ONE, "dor_tax_collections", "Retail Sales", "FY2023"):
        raise AnswerError("sales tax grew in 2024; rewrite why the money slowed down")

    if abs(figures["cushion_left"].value - figures["low"].value - figures["deposit"].value + figures["staff"].value) > 2e6:
        raise AnswerError("the year that ends in June 2028 does not add up")

    covered = (left["2023"] - left["2026"]) / db.value(GAP, "FY2024", "FY2026")
    if not 0.45 < covered < 0.55:
        raise AnswerError("leftover money no longer covered about half of the deficits since 2024")
    increase = figures["increase"].value

    def piece(level, category):
        measure = "outlook_actual_spending" if level == "area" else "outlook_agency_spending"
        return db.value(f"SELECT ({ONE}) - ({ONE})", measure, category, "FY2025", measure, category, "FY2019")

    def ranked(points):
        """Largest first. The parts of a total stay together, where the total ranks."""
        points = list(points)
        rank = {p.label: sum(q.value for q in points if q.part_of == p.part_of) if p.part_of else p.value for p in points}
        return sorted(points, key=lambda p: (-rank[p.label], p.part_of, -p.value))

    pieces = ranked(Point(label, 100 * piece(level, category) / increase, highlight=label in CARE,
                          part_of="Care and other help for people" if label in CARE else "") for label, level, category in PIECES)
    if abs(sum(p.value for p in pieces if p.highlight) - figures["care_share"].value) > 0.01:
        raise AnswerError("the blue bars do not add up to the share for care")
    if display(figures["admins"]) != display(staff_share("Principals and administrators", "2025-26")):
        raise AnswerError("administrators are no longer the same share of school staff")
    rest = 100 - sum(p.value for p in pieces)
    if not 0 < rest < 10:
        raise AnswerError("the pieces no longer cover most of the increase")
    pieces.append(Point("Everything else", rest))
    if figures["schools_up"].value - figures["prices_up"].value > 8:
        raise AnswerError("school spending rose much faster than prices; rewrite why")
    if 100 * (1 - db.value(STUDENTS, "2025-26") / db.value(STUDENTS, "2019-20")) < figures["teachers_lost_share"].value + 1:
        raise AnswerError("students no longer fell by clearly more than teaching jobs")
    if not 0 < figures["pay_up"].value - figures["pay_inflation"].value < 8:
        raise AnswerError("teacher pay no longer rose a little faster than inflation")
    if figures["sped_students"].value > 6:
        raise AnswerError("students in special education grew faster; rewrite why it costs more")
    activities = [r["category"] for r in db.rows("SELECT DISTINCT category FROM figures WHERE measure_id = 'school_spending' AND category <> ''")]
    districts = ranked(Point(ACTIVITY.get(c, c), 100 * db.value(SCHOOLS, c) / db.value(SCHOOLS, ""), highlight=c in ADMINISTRATION,
                             part_of="Administration" if c in ADMINISTRATION else "") for c in activities)
    if abs(sum(p.value for p in districts) - 100) > 0.1:
        raise AnswerError("the activities do not add up to the increase in school spending")

    recent = [y for y in years if "FY2019" <= y["period"] <= "FY2026"]

    plan = db.value("SELECT SUM(value) FROM figures WHERE government_id = 'wa' AND measure_id = 'ofm_shortfall_actions' AND period = 'FY2028'")
    if abs(plan - figures["plan_total"].value) > 6e7 or abs(plan - figures["ofm"].value - db.value(ONE, "governor_ending", "", "FY2028")) > 5e7:
        raise AnswerError("the governor's plan does not cover his shortfall and what it leaves over")

    charts = {
        "left": Chart(
            "columns", "Money left in the state's main account each June", "usd",
            [Series("Left in the main account", [Point(y, value, highlight=y == "2028") for y, value in left.items()])],
            ["state_outlook"], noun="June", forecast={"from": "2027"},
            note="2027 and 2028 are projections by lawmakers' budget staff if nothing changes. The charts over time on this page show each year's dollars. They are not adjusted for inflation."),
        "gap": Chart(
            "columns", "The surplus or deficit each year: what the state collected minus what it spent", "usd",
            [Series("Collected minus spent", [Point(name(y["period"]), y["revenue"] - y["spending"], highlight=y["period"] == "FY2025") for y in recent])],
            ["state_history", "state_outlook"], noun="Year ending in June",
            note="Money that lawmakers moved between accounts is not shown. In 2023 they moved some out, so the main account fell that year even though the state collected more than it spent."),
        "grew": Chart(
            "bars", "Where the {increase} increase in yearly spending went, 2019 to 2025", "percent",
            [Series("Share of the increase", pieces)], ["state_history", "state_spending_detail"],
            note="Children and families is mostly child care and foster care. Everything else includes public health, prisons, courts, elections and lawmakers' own offices. "
                 "Main account only, years ending in June."),
        "counts": Chart(
            "bars", "How far short the main account would be on June 30, 2028", "usd",
            [Series("Shortfall", [Point("Lawmakers' budget staff", figures["staff"].value, highlight=True), *(
                Point(label, figures[key].value, part_of="The governor's office") for key, label in GOVERNOR_COUNTS.items())])],
            ["state_outlook"], note="We can't tell which of the governor's costs are already in the staff number."),
        "plan": Chart(
            "shares", "Where the money in the governor's plan would come from by June 2028", "usd",
            [Series("Amount", [Point("Cutting programs and services", figures["cuts"].value), Point("Other savings and changes", figures["efficiencies"].value),
                               Point("Other sources", figures["other_money"].value), Point("Temporary cuts, pauses and delays", figures["pauses"].value)])],
            ["state_outlook"], marks=[{"value": figures["ofm"].value, "label": "the governor's number", "answer": True}]),
        "schools": Chart(
            "bars", "Change from 2019 to 2025", "percent",
            [Series("Change", [Point("State spending on schools", figures["schools_up"].value, highlight=True), Point("Inflation", figures["prices_up"].value),
                               Point("Students, kindergarten to grade 12", -figures["students_down"].value)])],
            ["state_history", "prices_and_incomes", "school_finance"], plus=True, note="Spending from the main account and US inflation, years ending in June."),
        "districts": Chart(
            "bars", "Where school districts' extra spending went, 2018-19 to 2024-25", "percent",
            [Series("Share of the increase", districts)], ["school_finance"],
            note="School activities include sports. Payments to other districts are counted with teaching. Construction is not included."),
        "teachers": Chart(
            "lines", "Average pay for a full-time teacher", "usd",
            [db.series("Average pay", "SELECT period, value FROM figures WHERE government_id = 'wa' AND measure_id = 'teacher_pay' AND period <= '2024-25' ORDER BY period"),
             db.series("If it had kept up with inflation", f"SELECT c.period, c.value / ({ONE}) * ({ONE}) FROM figures c WHERE c.government_id = 'wa' "
                       "AND c.measure_id = 'cpi_us' AND c.period_type = 'school_year' AND c.period BETWEEN '2017-18' AND '2024-25' ORDER BY c.period",
                       "cpi_us", "", "2017-18", "teacher_pay", "", "2017-18")],
            ["teacher_pay", "prices_and_incomes"], noun="School year", note="Classroom teachers in public schools, with extra contracts and without benefits. The second line is 2017-18 pay raised by US inflation."),
        "growth": Chart(
            "bars", "Percent change from 2019 to 2025", "percent",
            [Series("Change", [
                Point("What the state spends", figures["spending_up"].value, highlight=True),
                Point("What the state collects", figures["revenue_up"].value),
                Point("Inflation and population growth together", figures["keep_up"].value)])],
            ["state_history", "state_outlook", "prices_and_incomes"], plus=True, note="We worked this out from official records of spending, taxes, inflation and population."),
        "rainy": Chart(
            "columns", "What is in the rainy day fund each June", "usd",
            [Series("Rainy day fund", [Point(name(r["period"]), r["value"], highlight=r["period"] == "FY2026") for r in db.rows(SAVINGS)])],
            ["state_history", "state_outlook"], noun="June", forecast={"from": "2027"},
            ref={"value": figures["staff"].value, "label": "the shortfall"},
            note="This is the savings account, not the main account. 2027 and 2028 are projections by lawmakers' budget staff."),
    }

    return PageData(topic="state", figures=figures, charts=charts)
