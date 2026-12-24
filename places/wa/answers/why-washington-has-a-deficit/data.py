"""Why the state's main account runs short, what covered it until now, and what can be done about it.

"The main account" is the group of accounts in the four-year budget outlook, treated as one. The spending page
calls them the main accounts. What the state "collects" is the forecast council's cash count for them, which
includes lottery money. Leftover money, the rainy day fund and other transfers are not collections. Years are
labeled by the June they end in.
"""

from engine.answers import PageData, AnswerError, Chart, Database, Point, Series, display


ONE = "SELECT value FROM figures WHERE government_id = 'wa' AND measure_id = ? AND category = ? AND period = ?"
SHORT = "SELECT -value FROM figures WHERE government_id = 'wa' AND measure_id = ? AND category = '' AND period = ?"
# Regular revenue and spending for each year. The Legislature's own staff join the same two
# spending records in slides 14 and 18 of their December 10, 2026 presentation.
YEARS = """
    SELECT r.period, r.value AS revenue, s.value AS spending FROM figures r
    JOIN figures s ON s.government_id = r.government_id AND s.period = r.period AND s.category = ''
      AND s.period_type = r.period_type
      AND s.measure_id = CASE WHEN r.period < 'FY2026' THEN 'wa/spending-state-history/outlook_actual_spending' ELSE 'wa/budget-outlook/staff_spending' END
    WHERE r.government_id = 'wa' AND r.category = '' AND r.period_type = 'fiscal_year' AND r.period >= 'FY2014'
      AND r.measure_id = CASE WHEN r.period < 'FY2027' THEN 'wa/spending-state-history/outlook_cash_revenue' ELSE 'wa/budget-outlook/governor_revenue' END
"""
IN, OUT = (f"SELECT {column} FROM ({YEARS}) WHERE period = ?" for column in ("revenue", "spending"))
GAP = f"SELECT SUM(spending - revenue) FROM ({YEARS}) WHERE period BETWEEN ? AND ?"
GROWTH = f"SELECT 100.0 * (b.{{0}} / a.{{0}} - 1) FROM ({YEARS}) a, ({YEARS}) b WHERE a.period = ? AND b.period = ?"
# What prices and population together would have added, in percent.
KEEP_UP = """
    SELECT 100.0 * ((p2.value / p1.value) * (n2.value / n1.value) - 1)
    FROM figures p1, figures p2, figures n1, figures n2
    WHERE p1.government_id = 'wa' AND p2.government_id = 'wa' AND n1.government_id = 'wa' AND n2.government_id = 'wa'
      AND p1.measure_id = 'wa/about-income-and-inflation/cpi_us' AND p2.measure_id = 'wa/about-income-and-inflation/cpi_us'
      AND n1.measure_id = 'wa/about-income-and-inflation/population_april' AND n2.measure_id = 'wa/about-income-and-inflation/population_april'
      AND p1.category = '' AND p2.category = '' AND n1.category = '' AND n2.category = ''
      AND p1.period = ? AND n1.period = p1.period AND p2.period = ? AND n2.period = p2.period
"""
# Everything that is neither money carried in nor collections: transfers, the yearly rainy day deposit, corrections to
# earlier years and other accounting adjustments. It is what is left over, so never call it just transfers.
MOVED = """
    SELECT SUM(t.value - o.value - r.value) FROM figures t
    JOIN figures o ON o.government_id = t.government_id AND o.period = t.period AND o.measure_id = 'wa/budget-outlook/staff_opening'
    JOIN figures r ON r.government_id = t.government_id AND r.period = t.period AND r.measure_id = 'wa/budget-outlook/governor_revenue'
    WHERE t.government_id = 'wa' AND t.measure_id = 'wa/budget-outlook/staff_resources' AND t.period BETWEEN ? AND ?
"""
# Money left each June: closed years from earlier outlooks, then the Legislature's budget staff.
LEFT = """
    SELECT period, value FROM figures WHERE government_id = 'wa' AND category = '' AND period_type = 'fiscal_year'
      AND ((measure_id = 'wa/budget-outlook/june_balance' AND period <= 'FY2026') OR (measure_id = 'wa/budget-outlook/staff_ending' AND period BETWEEN 'FY2027' AND 'FY2028'))
    ORDER BY period
"""
SAVINGS = """
    SELECT period, value FROM figures WHERE government_id = 'wa' AND category = '' AND period_type = 'fiscal_year'
      AND (measure_id = 'wa/spending-state-history/budget_stabilization' OR (measure_id = 'wa/budget-outlook/staff_rainy_day' AND period BETWEEN 'FY2027' AND 'FY2028'))
    ORDER BY period
"""
DAYS = f"SELECT 365.0 * ({ONE}) / ({ONE})"
ADDED = """
    SELECT SUM(b.value - a.value) FROM figures a JOIN figures b ON b.government_id = a.government_id
      AND b.measure_id = a.measure_id AND b.category = a.category
    WHERE a.government_id = 'wa' AND a.measure_id = 'wa/spending-state-history/outlook_actual_spending' AND a.category IN ({})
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
    "ofm_start": "Already missing, by its count",
}
ADMINISTRATION = ("Central administration", "Principals and program supervision")
CARE_ADDED = """
    SELECT SUM(b.value - a.value) FROM figures a JOIN figures b ON b.government_id = a.government_id
      AND b.measure_id = a.measure_id AND b.category = a.category
    WHERE a.government_id = 'wa' AND a.measure_id = 'wa/spending-state/outlook_agency_spending' AND a.period = 'FY2019' AND b.period = 'FY2025'
      AND a.category IN ('WA State Health Care Authority', 'Children, Youth, and Families', 'Long-Term Care',
                         'Economic Services Administration', 'Developmental Disabilities', 'Mental Health')
"""
SCHOOLS = """
    SELECT SUM(CASE period WHEN '2025-26' THEN value ELSE -value END) FROM figures
    WHERE government_id = 'wa' AND measure_id = 'wa/spending-schools/school_spending' AND category = ? AND period IN ('2017-18', '2025-26')
"""
AGENCY, PROGRAM = "wa/spending-state/outlook_agency_spending", "wa/spending-agencies/main_account_programs"
COVERAGE, LONG_TERM, DISABILITY, HOSPITALS = "WA State Health Care Authority", "Long-Term Care", "Developmental Disabilities", "Mental Health"
MEDICAL, TREATMENT, DRUGS = (f"Health Care Authority / {name}" for name in ("Medical Assistance", "Mental Health", "Alcohol And Substance Abuse"))
EARLY = "Children, Youth, and Families / Early Learning"


def spent(measure: str, category: str, period: str) -> str:
    return f"(SELECT value FROM figures WHERE government_id = 'wa' AND measure_id = '{measure}' AND category = '{category}' AND period = '{period}')"


def closed_count(*measures: str) -> str:
    """People in the year ending June 2025, from the forecast council's closed counts."""
    names = ", ".join(f"'{m}'" for m in measures)
    return f"(SELECT SUM(value) FROM figures WHERE government_id = 'wa' AND category = '' AND period = 'FY2025' AND measure_id IN ({names}))"


# Health and long-term care: where the money is, and how many people it served in 2019 and 2025. Some counts cover only part of a
# program: outpatients for mental health, personal care for disability services, the main hospitals for state mental hospitals.
# Running the health agency has no count, so its growth is never put down to more people.
PATIENTS = {
    "medical": ((PROGRAM, MEDICAL), "Apple Health", closed_count("wa/spending-state-history/medical_families", "wa/spending-state-history/medical_aged_disabled", "wa/spending-state-history/medical_low_income_adults")),
    "treatment": ((PROGRAM, TREATMENT), "Mental health treatment", ""),
    "drugs": ((PROGRAM, DRUGS), "Drug and alcohol treatment", ""),
    "long_term": ((AGENCY, LONG_TERM), "Long-term care", closed_count("wa/spending-state-history/home_care_clients", "wa/spending-state-history/nursing_home_clients")),
    "disability": ((AGENCY, DISABILITY), "Personal care for people with developmental disabilities", ""),
    "hospitals": ((AGENCY, HOSPITALS), "State mental hospitals", ""),
}


def served(program: str, period: str) -> str:
    _, name, closed = PATIENTS[program]
    return closed if closed and period == "FY2025" else spent("wa/spending-care/care_people", name, period)


HEALTH = (COVERAGE, LONG_TERM, DISABILITY, HOSPITALS)
HEALTH_THEN = "(" + " + ".join(spent(AGENCY, name, "FY2019") for name in HEALTH) + ")"
HEALTH_ADDED = "(" + " + ".join(f"{spent(AGENCY, name, 'FY2025')} - {spent(AGENCY, name, 'FY2019')}" for name in HEALTH) + ")"
# What the extra people cost if each one cost what people did on average in 2019, and then in 2025. The page gives both.
MORE_PEOPLE = "(" + " + ".join(f"{spent(*PATIENTS[p][0], 'FY2019')} * ({served(p, 'FY2025')} / {served(p, 'FY2019')} - 1)" for p in PATIENTS) + ")"
MORE_PEOPLE_NOW = "(" + " + ".join(f"{spent(*PATIENTS[p][0], 'FY2025')} * (1 - {served(p, 'FY2019')} / {served(p, 'FY2025')})" for p in PATIENTS) + ")"
INFLATION = f"({spent('wa/about-income-and-inflation/cpi_us', '', 'FY2025')} / {spent('wa/about-income-and-inflation/cpi_us', '', 'FY2019')} - 1)"
MORE_INFLATION = f"(({HEALTH_THEN} + {MORE_PEOPLE}) * {INFLATION})"
FEDERAL_CENTS = "SELECT 100.0 * f.value / t.value FROM figures f JOIN figures t ON t.government_id = f.government_id AND t.category = f.category AND t.period = f.period " \
    "WHERE f.government_id = 'wa' AND f.measure_id = 'wa/spending-care/medicaid_federal' AND t.measure_id = 'wa/spending-care/medicaid_spending' AND f.category = ? AND f.period = ?"
BY_TYPE = "SELECT value FROM figures WHERE government_id = 'wa' AND measure_id = 'wa/spending-state/state_spending_by_type' AND category = ? AND period = ?"


def name(period: str) -> str:
    return period.replace("FY", "")


def build(db: Database) -> PageData:
    outlook = {"unit": "usd", "source_id": "wa/budget-outlook", "status": "provisional"}
    june = {**outlook, "period": "June 30, 2028"}
    closed = {"unit": "usd", "source_id": "wa/spending-state-history", "status": "final"}

    def total(measure, period, when, category="", **extra):
        return db.figure(ONE, measure, category, period, **{**outlook, "period": when, **extra})

    def growth(column, start, end, **extra):
        return db.figure(GROWTH.format(column), start, end, **{**closed, "unit": "percent", "period": f"{name(start)} to {name(end)}", **extra})

    def balance(year, **extra):
        return db.figure(ONE, "wa/budget-outlook/june_balance", "", f"FY{year}", **{**outlook, "status": "final", "period": f"June 30, {year}", **extra})

    def moved(category):
        return db.figure(ONE, "wa/budget-outlook/moved_into_main_accounts", category, "2025-27", **{**outlook, "period": "July 2025 to June 2027"})

    def governor_cost(category):
        return db.figure(ONE, "wa/budget-outlook/ofm_shortfall_costs", category, "FY2028", **june)

    def plan_part(*categories):
        marks = ", ".join("?" * len(categories))
        return db.figure("SELECT SUM(value) FROM figures WHERE government_id = 'wa' AND measure_id = 'wa/budget-outlook/ofm_shortfall_actions' "
                         f"AND period = 'FY2028' AND category IN ({marks})", *categories, **{**june, "status": "proposed"})

    state = {**closed, "unit": "percent"}
    detail = {"unit": "percent", "source_id": "wa/spending-state", "status": "final", "period": "2017-19 to 2023-25"}

    def more(measure, start, end, **kind):
        return db.figure(f"SELECT 100.0 * (({ONE}) / ({ONE}) - 1)", measure, "", end, measure, "", start, **kind)

    def care(sql, period="July 2024 to June 2025", **kind):
        return db.figure(f"SELECT {sql}", **{"unit": "usd", "source_id": "wa/spending-care", "status": "provisional", "period": period, **kind})

    def each(program, period):
        """Main account dollars for each person in a year, to the nearest hundred."""
        years = {"FY2019": "July 2018 to June 2019", "FY2025": "July 2024 to June 2025"}
        return care(f"ROUND({spent(*PATIENTS[program][0], period)} / {served(program, period)} / 100) * 100", years[period])

    def limit(period, when):
        """The most a family of three could earn, to the nearest thousand."""
        return db.figure(f"SELECT ROUND(({ONE}) / 1000) * 1000", "wa/spending-care/child_care_income_limit", "Family of three", period, unit="usd", period=when, source_id="wa/spending-care")

    def item(name, period, when):
        return db.figure(ONE, "wa/spending-care/care_budget_items", name, period, unit="usd", period=when, source_id="wa/spending-care")

    def federal(category, period):
        return db.figure(FEDERAL_CENTS, category, period, unit="count", period=name(period), source_id="wa/spending-care")

    two_years = "July 2023 to June 2025"
    everything = ADDED.format("''")
    figures = {
        # The site reads "staff" and "year_spending" for the bar at the top of the page.
        "staff": db.figure(SHORT, "wa/budget-outlook/staff_ending", "FY2028", **june),
        "peak": balance(2022),
        "days_before": db.figure(DAYS, "wa/budget-outlook/june_balance", "", "FY2019", "wa/spending-state-history/outlook_actual_spending", "", "FY2019",
                                 unit="count", period="June 30, 2019", source_id="wa/budget-outlook"),
        "days_added": db.figure(f"SELECT ({DAYS.removeprefix('SELECT ')}) - ({DAYS.removeprefix('SELECT ')})", "wa/budget-outlook/june_balance", "", "FY2022", "wa/spending-state-history/outlook_actual_spending", "", "FY2022",
                                "wa/budget-outlook/june_balance", "", "FY2019", "wa/spending-state-history/outlook_actual_spending", "", "FY2019", unit="count", period="June 2019 to June 2022", source_id="wa/budget-outlook"),
        "days_peak": db.figure(DAYS, "wa/budget-outlook/june_balance", "", "FY2022", "wa/spending-state-history/outlook_actual_spending", "", "FY2022",
                               unit="count", period="June 30, 2022", source_id="wa/budget-outlook"),
        "cushion_left": total("wa/budget-outlook/staff_ending", "FY2027", "June 30, 2027"),
        "days_left": db.figure(DAYS, "wa/budget-outlook/staff_ending", "", "FY2027", "wa/budget-outlook/staff_spending", "", "FY2027",
                               unit="count", period="June 30, 2027", source_id="wa/budget-outlook", status="provisional"),
        "schools": db.figure(f"SELECT 100.0 * ({ONE}) / ({ONE})", "wa/spending-state-history/outlook_actual_spending", "Public schools", "FY2025",
                             "wa/spending-state-history/outlook_actual_spending", "", "FY2025", **{**closed, "unit": "percent", "period": "July 2024 to June 2025"}),
        # The pandemic and what followed.
        "surge": growth("revenue", "FY2020", "FY2022"),
        "widest": db.figure(GAP, "FY2025", "FY2025", **{**closed, "period": "July 2024 to June 2025"}),
        "property_drop": db.figure(f"SELECT 100.0 * (1 - ({ONE}) / ({ONE}))", "wa/spending-state-history/dor_tax_collections", "Real Estate Excise", "FY2024",
                                   "wa/spending-state-history/dor_tax_collections", "Real Estate Excise", "FY2022", **{**closed, "unit": "percent", "period": "2022 to 2024"}),
        "care_share": db.figure(f"SELECT 100.0 * ({CARE_ADDED}) / ({everything})", unit="percent", period="2019 to 2025", source_id="wa/spending-state"),
        "schools_share": db.figure(f"SELECT 100.0 * ({ADDED.format(chr(39) + 'Public schools' + chr(39))}) / ({everything})", unit="percent", period="2019 to 2025", source_id="wa/spending-state-history"),
        "colleges_share": db.figure(f"SELECT 100.0 * ({ADDED.format(chr(39) + 'Higher education' + chr(39))}) / ({everything})", unit="percent", period="2019 to 2025", source_id="wa/spending-state-history"),
        "schools_up": db.figure(f"SELECT 100.0 * (({ONE}) / ({ONE}) - 1)", "wa/spending-state-history/outlook_actual_spending", "Public schools", "FY2025",
                                "wa/spending-state-history/outlook_actual_spending", "Public schools", "FY2019", **{**state, "period": "2019 to 2025"}),
        "prices_up": more("wa/about-income-and-inflation/cpi_us", "FY2019", "FY2025", unit="percent", source_id="wa/about-income-and-inflation", status="final", period="2019 to 2025"),
        # Cents of every extra dollar. A percent here read like the size of a raise. Same years as the page about schools.
        "admin_cents": db.figure(f"SELECT 100.0 * (({SCHOOLS}) + ({SCHOOLS})) / ({SCHOOLS})", *ADMINISTRATION, "", unit="count",
                                 source_id="wa/spending-schools", status="final", period="2017-18 to 2025-26"),
        # Care.
        "care_added": db.figure(CARE_ADDED, unit="usd", period="2019 to 2025", source_id="wa/spending-state"),
        "health_added": db.figure(f"SELECT {HEALTH_ADDED}", unit="usd", period="2019 to 2025", source_id="wa/spending-state"),
        "people_low": care(f"100.0 * {MORE_PEOPLE} / {HEALTH_ADDED}", "2019 to 2025", unit="count"),
        "people_high": care(f"100.0 * {MORE_PEOPLE_NOW} / {HEALTH_ADDED}", "2019 to 2025", unit="count"),
        "med_people": care(f"100.0 * ({served('medical', 'FY2025')} / {served('medical', 'FY2019')} - 1)", "2019 to 2025", unit="percent"),
        "ltc_people": care(f"100.0 * ({served('long_term', 'FY2025')} / {served('long_term', 'FY2019')} - 1)", "2019 to 2025", unit="percent"),
        "med_each": care(f"100.0 * (({spent(PROGRAM, MEDICAL, 'FY2025')} / {served('medical', 'FY2025')}) / ({spent(PROGRAM, MEDICAL, 'FY2019')} / {served('medical', 'FY2019')}) - 1)", "2019 to 2025", unit="percent"),
        "ltc_then": each("long_term", "FY2019"),
        "ltc_now": each("long_term", "FY2025"),
        "nursing_then": care(spent("wa/spending-care/nursing_home_day_rate", "", "FY2019"), "July 2018 to June 2019", status="final"),
        "nursing_now": care(spent("wa/spending-care/nursing_home_day_rate", "", "FY2025"), status="final"),
        "early_then": total(PROGRAM, "FY2019", "July 2018 to June 2019", **closed, category=EARLY),
        "early_now": total(PROGRAM, "FY2025", "July 2024 to June 2025", **closed, category=EARLY),
        "limit_then": limit("FY2021", "until September 2021"),
        "limit_now": limit("FY2022", "from October 2021"),
        "infants": item("Infant and toddler program moved from the schools budget", "2019-21", "September 2020 to June 2021"),
        "care_pay": item("Higher pay and rates in long-term care", "2023-25", two_years),
        "treatment_pay": item("Mental health and drug treatment rates up 15%", "2023-25", two_years),
        "immigrant_cost": item("Coverage regardless of immigration status", "2023-25", "July 2024 to June 2025"),
        "law_federal": item("Child care law, paid with federal money", "2021-23", "July 2021 to June 2023"),
        "fed_cents": federal("", "FY2025"),
        "adults_then": federal("Low-income adults", "FY2019"),
        "adults_now": federal("Low-income adults", "FY2025"),
        "adults_cost": db.figure(f"SELECT ({ONE}) * (({FEDERAL_CENTS}) - ({FEDERAL_CENTS})) / 100.0", "wa/spending-care/medicaid_spending", "Low-income adults", "FY2025", "Low-income adults", "FY2019",
                                 "Low-income adults", "FY2025", unit="usd", period="July 2024 to June 2025", source_id="wa/spending-care"),
        "coming": db.figure(ONE, "wa/spending-care/care_federal_loss", "", "2027-29", unit="usd", period="July 2027 to June 2029", source_id="wa/spending-care", status="provisional"),
        "food_line": item("Added to food and cash help in one line", "2023-25", "July 2024 to June 2025"),
        # State government.
        "jobs_up": more("wa/spending-state-history/state_fte", "FY2019", "FY2025", **{**state, "period": "2019 to 2025"}),
        "people_up": more("wa/about-income-and-inflation/population_april", "FY2019", "FY2025", unit="percent", source_id="wa/about-income-and-inflation", status="final", period="2019 to 2025"),
        "contracts_then": db.figure(BY_TYPE, "Professional contracts", "2017-19", **{**detail, "unit": "usd", "period": "2017-19"}),
        "contracts_now": db.figure(BY_TYPE, "Professional contracts", "2023-25", **{**detail, "unit": "usd", "period": "2023-25"}),
        "spent_2019": total("wa/spending-state-history/outlook_actual_spending", "FY2019", "July 2018 to June 2019", **closed),
        "spent_2025": total("wa/spending-state-history/outlook_actual_spending", "FY2025", "July 2024 to June 2025", **closed),
        "spending_up": growth("spending", "FY2019", "FY2025"),
        "revenue_up": growth("revenue", "FY2019", "FY2025"),
        "keep_up": db.figure(KEEP_UP, "FY2019", "FY2025", unit="percent", period="2019 to 2025", source_id="wa/about-income-and-inflation"),
        "spending_up_26": growth("spending", "FY2019", "FY2026", status="provisional"),
        "revenue_up_26": growth("revenue", "FY2019", "FY2026", status="provisional"),
        "keep_up_26": db.figure(KEEP_UP, "FY2019", "FY2026", unit="percent", period="2019 to 2026", source_id="wa/about-income-and-inflation", status="provisional"),
        # From June 2025 to June 2028.
        "left_2026": balance(2026, status="provisional"),
        "year_spending": total("wa/budget-outlook/staff_spending", "FY2028", "July 2027 to June 2028"),
        "share": db.figure(f"SELECT 100.0 * ({SHORT}) / ({ONE})", "wa/budget-outlook/staff_ending", "FY2028", "wa/budget-outlook/staff_spending", "", "FY2028",
                           **{**june, "unit": "percent", "period": "July 2027 to June 2028"}),
        "ofm": total("wa/budget-outlook/ofm_shortfall", "FY2028", "June 30, 2028"),
        "ofm_parts": db.figure("SELECT SUM(value) FROM figures WHERE government_id = 'wa' AND measure_id = 'wa/budget-outlook/ofm_shortfall_costs' AND period = ?", "FY2028", **june),
        "ofm_required": governor_cost("Caseload changes and mandatory costs"),
        "ofm_needed": governor_cost("Other necessary cost increases"),
        "ofm_agencies": governor_cost("Other agency costs to maintain services"),
        "ofm_start": governor_cost("Starting deficit"),
        # What can be done.
        "rainy_now": total("wa/spending-state-history/budget_stabilization", "FY2026", "June 30, 2026", **closed),
        "still_short": db.figure(SHORT, "wa/budget-outlook/staff_reserves", "FY2028", **june),
        "tax": total("wa/budget-outlook/erfc_individual_income_tax", "FY2029", "April to June 2029"),
        "without": db.figure(f"SELECT ({ONE}) - ({ONE})", "wa/budget-outlook/erfc_individual_income_tax", "", "FY2029", "wa/budget-outlook/staff_ending", "", "FY2029",
                             **{**outlook, "period": "June 30, 2029"}),
        "cuts": plan_part("Spending reductions"),
        "plan_total": total("wa/budget-outlook/ofm_shortfall_covered", "FY2028", "June 30, 2028", status="proposed"),
        "other_money": plan_part("Other funds", "Revenue and resources"),
        "pauses": plan_part("Temporary pauses, cuts and delays"),
        "efficiencies": plan_part("Efficiencies and adjustments"),
        # In the notes at the end.
        # What the outlook for the 2023 budget expected, and how the year ending June 2025 went past it.
        "plan_left": db.figure(ONE, "wa/budget-outlook/plan_2023_ending", "", "FY2027", **{**outlook, "period": "June 30, 2027"}),
        # Without the growth that the law assumed, the same outlook would have ended below zero.
        "plan_without": db.figure(f"SELECT (SELECT SUM(value) FROM figures WHERE government_id = 'wa' AND measure_id = 'wa/budget-outlook/plan_2023_growth_rule') - ({ONE})", "wa/budget-outlook/plan_2023_ending", "", "FY2027", **{**outlook, "period": "June 30, 2027"}),
        "plan_reserves": db.figure(ONE, "wa/budget-outlook/plan_2023_reserves", "", "FY2027", **{**outlook, "period": "June 30, 2027"}),
        "over_plan": db.figure(f"SELECT ({OUT}) - ({ONE})", "FY2025", "wa/budget-outlook/plan_2023_spending", "", "FY2025", **{**outlook, "period": "July 2024 to June 2025"}),
        "over_taxes": db.figure(f"SELECT ({IN}) - ({ONE})", "FY2025", "wa/budget-outlook/plan_2023_revenue", "", "FY2025", **{**outlook, "period": "July 2024 to June 2025"}),
        "over_same": db.figure(ONE, "wa/budget-outlook/over_plan_2025", "The same services cost more than expected", "FY2025", **{**outlook, "period": "July 2024 to June 2025"}),
        "over_new": db.figure(ONE, "wa/budget-outlook/over_plan_2025", "New decisions by lawmakers", "FY2025", **{**outlook, "period": "July 2024 to June 2025"}),
        "over_unspent": db.figure("SELECT -value FROM figures WHERE government_id = 'wa' AND measure_id = 'wa/budget-outlook/over_plan_2025' AND category = 'More money left unspent' AND period = 'FY2025'", **{**outlook, "period": "July 2024 to June 2025"}),
        "moved_now": db.figure("SELECT SUM(value) FROM figures WHERE government_id = 'wa' AND measure_id = 'wa/budget-outlook/moved_into_main_accounts' AND period = '2025-27'", **{**outlook, "period": "July 2025 to June 2027"}),
        "from_rainy": moved("From the rainy day fund"),
        "from_other": moved("From other state accounts"),
        "low": db.figure(GAP, "FY2028", "FY2028", **{**outlook, "period": "July 2027 to June 2028"}),
        "deposit": db.figure(MOVED.replace("SUM(", "-SUM(", 1), "FY2028", "FY2028", **{**outlook, "period": "July 2027 to June 2028"}),
        "set_aside": db.figure(f"SELECT ({ONE}) - ({ONE})", "wa/budget-outlook/rescue_plan_reserve", "", "FY2023", "wa/budget-outlook/rescue_plan_reserve", "", "FY2022",
                               **{**outlook, "status": "final", "period": "July 2022 to June 2023"}),
        "increase": db.figure(everything, unit="usd", period="2019 to 2025", source_id="wa/spending-state-history"),
        "reserve": total("wa/budget-outlook/rescue_plan_reserve", "FY2023", "June 30, 2023", status="final"),
        "april": db.figure(SHORT, "wa/budget-outlook/outlook_ending", "FY2028", **june),
        "relief": total("wa/budget-outlook/dor_tax_relief", "FY2029", "July 2028 to June 2029"),
        "credit": total("wa/budget-outlook/dor_working_families_credit", "FY2029", "July 2028 to June 2029"),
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
    recover = db.value(ONE, "wa/budget-outlook/staff_ending", "", "FY2029")
    if not 0 < recover < 2e8:
        raise AnswerError("staff no longer show the account just above zero in June 2029; rewrite the tax section")
    if not 0 < figures["still_short"].value < 1e8:
        raise AnswerError("the rainy day fund is no longer nearly the size of the shortfall")
    ratio = [db.value(GAP, f"FY{y}", f"FY{y}") / db.value(ONE, "wa/spending-state-history/outlook_actual_spending", "", f"FY{y}") for y in range(2014, 2020)]
    if max(map(abs, ratio)) > 0.06:
        raise AnswerError("spending and collections were not about even before the pandemic")
    left = {name(r["period"]): r["value"] for r in db.rows(LEFT)}
    if max(left, key=left.get) != "2022" or min(left, key=left.get) != "2028":
        raise AnswerError("the highest or lowest June balance moved to another year")
    falls = db.rows("""SELECT b.period FROM figures a JOIN figures b ON b.government_id = a.government_id AND b.measure_id = a.measure_id
        AND CAST(SUBSTR(b.period, 3) AS INTEGER) = CAST(SUBSTR(a.period, 3) AS INTEGER) + 1
        WHERE a.government_id = 'wa' AND a.measure_id = 'wa/spending-state-history/outlook_cash_revenue' AND b.value < a.value ORDER BY b.period""")
    if [row["period"] for row in falls][-2:] != ["FY2010", "FY2024"]:
        raise AnswerError("the last years in which collections fell changed")

    def since(column, start):
        return db.value(GROWTH.format(column), f"FY{start}", "FY2026")

    for start in range(2014, 2026):
        if since("spending", start) <= db.value(KEEP_UP, f"FY{start}", "FY2026"):
            raise AnswerError(f"spending no longer beat prices and population from {start}")
        if start <= 2023 and since("spending", start) <= since("revenue", start):
            raise AnswerError(f"spending no longer grew more than collections from {start}")

    if db.value(ONE, "wa/spending-state-history/dor_tax_collections", "Retail Sales", "FY2024") > 1.01 * db.value(ONE, "wa/spending-state-history/dor_tax_collections", "Retail Sales", "FY2023"):
        raise AnswerError("sales tax grew in 2024; rewrite why the money slowed down")

    if abs(figures["cushion_left"].value - figures["low"].value - figures["deposit"].value + figures["staff"].value) > 2e6:
        raise AnswerError("the year that ends in June 2028 does not add up")

    covered = (left["2023"] - left["2026"]) / db.value(GAP, "FY2024", "FY2026")
    if not 0.45 < covered < 0.55:
        raise AnswerError("leftover money no longer covered about half of the deficits since 2024")
    where = [db.value(f"SELECT ({ONE}) - ({ONE})", "wa/spending-state-history/state_fte", c, "FY2025", "wa/spending-state-history/state_fte", c, "FY2019") for c in ("Education", "Human services", "")]
    if (where[0] + where[1]) / where[2] < 0.6:
        raise AnswerError("most of the added state jobs are no longer in education and human services")
    increase = figures["increase"].value

    def piece(level, category):
        measure = "wa/spending-state-history/outlook_actual_spending" if level == "area" else "wa/spending-state/outlook_agency_spending"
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
    rest = 100 - sum(p.value for p in pieces)
    if not 0 < rest < 10:
        raise AnswerError("the pieces no longer cover most of the increase")
    pieces.append(Point("Everything else", rest))
    if figures["schools_up"].value - figures["prices_up"].value > 8:
        raise AnswerError("school spending rose much faster than prices; rewrite why")

    # What the section about care says.
    def value(measure, category, period):
        return db.value(ONE, measure, category, period)

    def added(measure, category):
        return value(measure, category, "FY2025") - value(measure, category, "FY2019")

    if figures["health_added"].value < 0.6 * figures["care_added"].value:
        raise AnswerError("health and long-term care are no longer the biggest part of what care added")
    if round(db.value(FEDERAL_CENTS, "", "FY2019")) != round(figures["fed_cents"].value):
        raise AnswerError("the federal part of Medicaid is no longer the same in 2019 and 2025")
    if not (value("wa/spending-care/medicaid_federal", "", "FY2022") / value("wa/spending-care/medicaid_spending", "", "FY2022") > 0.68):
        raise AnswerError("the federal part of Medicaid was not higher in the pandemic")
    if not 14 < figures["people_low"].value < figures["people_high"].value < 26.5:
        raise AnswerError("more people explains a different part of what health and long-term care added")
    for year in range(2020, 2025):  # the two counts of people have to agree where they overlap
        ltc = value("wa/spending-state-history/home_care_clients", "", f"FY{year}") + value("wa/spending-state-history/nursing_home_clients", "", f"FY{year}")
        apple = sum(value(m, "", f"FY{year}") for m in ("wa/spending-state-history/medical_families", "wa/spending-state-history/medical_aged_disabled", "wa/spending-state-history/medical_low_income_adults"))
        if abs(ltc / value("wa/spending-care/care_people", "Long-term care", f"FY{year}") - 1) > 0.01 or abs(apple / value("wa/spending-care/care_people", "Apple Health", f"FY{year}") - 1) > 0.01:
            raise AnswerError(f"the counts of people in {year} no longer agree")
    if not value("wa/spending-care/care_people", "Mental health treatment", "FY2025") > 1.1 * value("wa/spending-care/care_people", "Mental health treatment", "FY2019"):
        raise AnswerError("the number of people in treatment did not grow")
    if figures["nursing_now"].value / figures["nursing_then"].value - 1 < 2 * figures["prices_up"].value / 100:
        raise AnswerError("the nursing home rate no longer rose much faster than inflation")
    office = "Children, Youth, and Families / Program Support"
    if not 0.44 < added(PROGRAM, office) / (added(AGENCY, "Children, Youth, and Families") - added(PROGRAM, EARLY)) < 0.5:
        raise AnswerError("running the department is no longer nearly half of what else the children's department added")
    if value("wa/spending-state-history/nursing_home_clients", "", "FY2025") > 0.2 * value("wa/spending-state-history/home_care_clients", "", "FY2025"):
        raise AnswerError("most people in long-term care may no longer be outside nursing homes")
    medical = added(AGENCY, COVERAGE) - added(PROGRAM, TREATMENT) - added(PROGRAM, DRUGS)
    if not medical < 1.05 * added(PROGRAM, MEDICAL):
        raise AnswerError("running the health coverage agency is no longer a small part of medical care")
    children = "Children, Youth, and Families"
    kinds = ranked([
        Point("Medical care", medical, part_of="Health coverage"),
        Point("Mental health and drug treatment", added(PROGRAM, TREATMENT) + added(PROGRAM, DRUGS), part_of="Health coverage"),
        Point("Long-term care", added(AGENCY, LONG_TERM)),
        Point("Child care and preschool", added(PROGRAM, EARLY), part_of="Children and families"),
        Point("Child welfare, juvenile justice and running the department", added(AGENCY, children) - added(PROGRAM, EARLY), part_of="Children and families"),
        Point("Food and cash help", added(AGENCY, "Economic Services Administration")),
        Point("Developmental disabilities", added(AGENCY, DISABILITY)),
        Point("State mental hospitals", added(AGENCY, HOSPITALS)),
    ])
    if abs(sum(p.value for p in kinds) - db.value(CARE_ADDED)) > 1:
        raise AnswerError("the kinds of care do not add up to what care added")
    more_people, more_inflation = (db.value(f"SELECT {sql}") for sql in (MORE_PEOPLE, MORE_INFLATION))

    recent = [y for y in years if "FY2019" <= y["period"] <= "FY2026"]

    plan = db.value("SELECT SUM(value) FROM figures WHERE government_id = 'wa' AND measure_id = 'wa/budget-outlook/ofm_shortfall_actions' AND period = 'FY2028'")
    if abs(plan - figures["plan_total"].value) > 6e7 or abs(plan - figures["ofm"].value - db.value(ONE, "wa/budget-outlook/governor_ending", "", "FY2028")) > 5e7:
        raise AnswerError("the governor's plan does not cover his shortfall and what it leaves over")

    charts = {
        "left": Chart(
            "columns", "Money left in the state's main account each June", "usd",
            [Series("Left in the main account", [Point(y, value, highlight=y == "2028") for y, value in left.items()])],
            ["wa/budget-outlook"], noun="June", forecast={"from": "2027"},
            note="2027 and 2028 are projections by lawmakers' budget staff if nothing changes. The charts over time on this page show each year's dollars. They are not adjusted for inflation."),
        "gap": Chart(
            "columns", "The surplus or deficit each year: what the state collected minus what it spent", "usd",
            [Series("Collected minus spent", [Point(name(y["period"]), y["revenue"] - y["spending"], highlight=y["period"] == "FY2025") for y in recent])],
            ["wa/spending-state-history", "wa/budget-outlook"], noun="Year ending in June",
            note="Money that lawmakers moved between accounts is not shown. In 2023 they moved some out, so the main account fell that year even though the state collected more than it spent."),
        "grew": Chart(
            "bars", "Where the {increase} increase in yearly spending went, 2019 to 2025", "percent",
            [Series("Share of the increase", pieces)], ["wa/spending-state-history", "wa/spending-state"],
            note="Children and families is mostly child care and foster care. Developmental disabilities are lifelong conditions such as autism or cerebral palsy. Everything else includes public health, prisons, courts, elections and lawmakers' own offices. "
                 "Main account only, years ending in June."),
        "care": Chart(
            "bars", "Where the added {care_added} a year for care went, 2019 to 2025", "usd",
            [Series("Added", kinds)], ["wa/spending-state", "wa/spending-agencies"], noun="Kind of care",
            note="The {health_added} for health and long-term care adds up medical care, mental health and drug treatment, long-term care, developmental disabilities and state mental hospitals. Medical care includes the cost of running the program. Compares the yearly amounts, not adjusted for inflation. Main account only, years ending in June."),
        "why": Chart(
            "shares", "The added {health_added} a year for health and long-term care, in three parts", "usd",
            [Series("Added", [Point("More people, by our low estimate", more_people, highlight=True), Point("Keeping up with inflation", more_inflation),
                              Point("What is left after those estimates", figures["health_added"].value - more_people - more_inflation)])],
            ["wa/spending-care", "wa/spending-state-history", "wa/spending-state", "wa/spending-agencies", "wa/about-income-and-inflation"],
            note="Our own math, main account only. The low estimate is what the extra people would cost at 2019 costs. Then we added {prices_up} for inflation. "
                 "The next paragraph gives some of the reasons."),
        "counts": Chart(
            "bars", "How far short the main account would be on June 30, 2028", "usd",
            [Series("Shortfall", [Point("Lawmakers' budget staff", figures["staff"].value, highlight=True), *(
                Point(label, figures[key].value, part_of="The governor's office") for key, label in GOVERNOR_COUNTS.items())])],
            ["wa/budget-outlook"], note="We can't tell which of the governor's costs are already in the staff number."),
        "plan": Chart(
            "shares", "Where the money in the governor's plan would come from by June 2028", "usd",
            [Series("Amount", [Point("Cutting programs and services", figures["cuts"].value), Point("Other savings and changes", figures["efficiencies"].value),
                               Point("Other sources", figures["other_money"].value), Point("Temporary cuts, pauses and delays", figures["pauses"].value)])],
            ["wa/budget-outlook"], marks=[{"value": figures["ofm"].value, "label": "the governor's number", "answer": True}]),
        "growth": Chart(
            "bars", "Percent change from 2019 to 2025", "percent",
            [Series("Change", [
                Point("What the state spends", figures["spending_up"].value, highlight=True),
                Point("What the state collects", figures["revenue_up"].value),
                Point("Inflation and population growth together", figures["keep_up"].value)])],
            ["wa/spending-state-history", "wa/budget-outlook", "wa/about-income-and-inflation"], plus=True, note="We worked this out from official records of spending, taxes, inflation and population."),
        "rainy": Chart(
            "columns", "What is in the rainy day fund each June", "usd",
            [Series("Rainy day fund", [Point(name(r["period"]), r["value"], highlight=r["period"] == "FY2026") for r in db.rows(SAVINGS)])],
            ["wa/spending-state-history", "wa/budget-outlook"], noun="June", forecast={"from": "2027"},
            ref={"value": figures["staff"].value, "label": "the shortfall"},
            note="This is the savings account, not the main account. 2027 and 2028 are projections by lawmakers' budget staff."),
    }

    care_part = db.value("SELECT SUM(value) FROM figures WHERE government_id = 'wa' AND measure_id = 'wa/budget-outlook/over_plan_2025_services' AND category IN ('Health care', 'Social and health services')")
    if care_part < 0.8 * figures["over_same"].value:
        raise AnswerError("health care and other help no longer explain most of what the same services cost beyond the plan; rewrite the story's eighth slide and its section")
    if not 0.5 < figures["keep_up"].value / figures["spending_up"].value < 0.75:
        raise AnswerError("inflation and population no longer account for a little more than half of the growth in spending; rewrite the story's sixth slide")
    # What came in, then what went out. The story compares two of the years.
    both = Chart("columns", "What the state's main account collected and spent each year", "usd",
                 [Series("Collected", [Point(name(y["period"]), y["revenue"]) for y in recent]), Series("Spent", [Point(name(y["period"]), y["spending"]) for y in recent])],
                 ["wa/spending-state-history", "wa/budget-outlook"], noun="Year ending June")
    # What came in, up to the peak of the pandemic years.
    poured = Chart("columns", "What the state's main account collected each year", "usd",
                   [Series("Collected", [Point(name(y["period"]), y["revenue"]) for y in recent if y["period"] <= "FY2022"])], ["wa/spending-state-history"], noun="Year ending June")
    return PageData(topic="state", figures=figures, charts=charts, story_charts={"both": both, "poured": poured})
