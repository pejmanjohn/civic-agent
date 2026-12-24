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
AREAS = {
    "Human services": ("Social and Health Services", "Other health and human services"),
    "Public schools": ("Public schools",),
    "Colleges and universities": ("Higher education",),
    "Everything else": ("Government operations", "Courts", "Legislature", "Natural resources", "Other education", "Special appropriations", "Transportation"),
}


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

    def plan_part(*categories):
        marks = ", ".join("?" * len(categories))
        return db.figure("SELECT SUM(value) FROM figures WHERE government_id = 'wa' AND measure_id = 'ofm_shortfall_actions' "
                         f"AND period = 'FY2028' AND category IN ({marks})", *categories, **{**june, "status": "proposed"})

    human = ", ".join(f"'{c}'" for c in AREAS["Human services"])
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
        "human_share": db.figure(f"SELECT 100.0 * ({ADDED.format(human)}) / ({everything})", unit="percent", period="2019 to 2025", source_id="state_history"),
        "schools_share": db.figure(f"SELECT 100.0 * ({ADDED.format(chr(39) + 'Public schools' + chr(39))}) / ({everything})", unit="percent", period="2019 to 2025", source_id="state_history"),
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

    start, end = (db.value(ONE, "outlook_actual_spending", "", f"FY{y}") for y in (2019, 2025))
    pieces = [Point(label, db.value(ADDED.format(", ".join(f"'{c}'" for c in parts)))) for label, parts in AREAS.items()]
    if abs(start + sum(p.value for p in pieces) - end) > 10 or min(p.value for p in pieces) < 0:
        raise AnswerError("the areas do not add up to the change in spending")
    if [p.label for p in sorted(pieces, key=lambda p: -p.value)][:2] != ["Human services", "Public schools"]:
        raise AnswerError("the areas that grew most changed")

    recent = [y for y in years if "FY2019" <= y["period"] <= "FY2026"]

    plan = db.value("SELECT SUM(value) FROM figures WHERE government_id = 'wa' AND measure_id = 'ofm_shortfall_actions' AND period = 'FY2028'")
    if abs(plan - figures["plan_total"].value) > 6e7 or abs(plan - figures["ofm"].value - db.value(ONE, "governor_ending", "", "FY2028")) > 5e7:
        raise AnswerError("the governor's plan does not cover his shortfall and what it leaves over")

    charts = {
        "left": Chart(
            "columns", "Money left in the state's main account each June", "usd",
            [Series("Left in the main account", [Point(y, value, highlight=y == "2028") for y, value in left.items()])],
            ["state_outlook"], noun="June", forecast={"from": "2027"},
            note="2027 and 2028 are projections by lawmakers' budget staff if nothing changes. The state's savings, in the rainy day fund, are separate and not counted."),
        "gap": Chart(
            "columns", "How much more or less the state collected than it spent each year", "usd",
            [Series("Collected minus spent", [Point(name(y["period"]), y["revenue"] - y["spending"], highlight=y["period"] == "FY2025") for y in recent])],
            ["state_history", "state_outlook"], noun="Year ending in June",
            note="Above zero, the state collected more than it spent. Below zero, it spent more. Money that lawmakers moved between accounts is not shown. In 2023 they moved some out, so the main account fell that year even though the state collected more than it spent."),
        "grew": Chart(
            "bars", "Where the {increase} increase in yearly spending went, 2019 to 2025", "percent",
            [Series("Share of the increase", [Point(p.label, 100 * p.value / (end - start), highlight=p.label == "Human services") for p in pieces])],
            ["state_history"], note="Spending from the main account in the year ending June 2025, the latest one broken down this way, minus the year ending June 2019."),
        "growth": Chart(
            "bars", "Percent change from 2019 to 2025", "percent",
            [Series("Change", [
                Point("What the state spends", figures["spending_up"].value, highlight=True),
                Point("What the state collects", figures["revenue_up"].value),
                Point("Prices and population together", figures["keep_up"].value)])],
            ["state_history", "state_outlook", "prices_and_incomes"], plus=True, note="We worked this out from official records of spending, taxes, prices and population."),
        "rainy": Chart(
            "columns", "What is in the rainy day fund each June", "usd",
            [Series("Rainy day fund", [Point(name(r["period"]), r["value"], highlight=r["period"] == "FY2026") for r in db.rows(SAVINGS)])],
            ["state_history", "state_outlook"], noun="June", forecast={"from": "2027"},
            note="This is the savings account, not the main account. 2027 and 2028 are projections by lawmakers' budget staff."),
    }

    return PageData(topic="state", figures=figures, charts=charts)
