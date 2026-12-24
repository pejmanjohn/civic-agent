"""Why the state's main accounts run short, what covered it until now, and what happens next.

"The main accounts" are the ones in the four-year budget outlook. The spending page uses the same name.
Regular revenue is the forecast council's cash count for them. It includes lottery money. Leftover cash, the
rainy day fund and other transfers are not regular revenue. Years are labeled by the June they end in.
"""

from answers import PageData, AnswerError, Chart, Database, Point, Series, display


ONE = "SELECT value FROM figures WHERE government_id = 'wa' AND measure_id = ? AND category = ? AND period = ?"
SHORT = "SELECT -value FROM figures WHERE government_id = 'wa' AND measure_id = ? AND category = '' AND period = ?"
RATIO = f"100.0 * (({ONE}) / ({ONE}) - 1)"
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
# Everything that is neither cash carried in nor revenue: transfers, the yearly rainy day deposit, corrections to
# earlier years and other accounting adjustments. It is what is left over, so never call it just transfers.
MOVED = """
    SELECT SUM(t.value - o.value - r.value) FROM figures t
    JOIN figures o ON o.government_id = t.government_id AND o.period = t.period AND o.measure_id = 'staff_opening'
    JOIN figures r ON r.government_id = t.government_id AND r.period = t.period AND r.measure_id = 'governor_revenue'
    WHERE t.government_id = 'wa' AND t.measure_id = 'staff_resources' AND t.period BETWEEN ? AND ?
"""
ADDED = """
    SELECT SUM(b.value - a.value) FROM figures a JOIN figures b ON b.government_id = a.government_id
      AND b.measure_id = a.measure_id AND b.category = a.category
    WHERE a.government_id = 'wa' AND a.measure_id = 'outlook_actual_spending' AND a.category IN ({})
      AND a.period = 'FY2021' AND b.period = 'FY2025'
"""
# Bottom to top, as on page 11 of the governor's budget book.
COSTS = {
    "Starting deficit": "Starting deficit",
    "Other agency costs to maintain services": "Other costs to keep services going",
    "Other necessary cost increases": "Other costs the office calls necessary",
    "Caseload changes and mandatory costs": "More people served and costs required by law",
}
AREAS = {
    "Human services": ("Social and Health Services", "Other health and human services"),
    "Public schools": ("Public schools",),
    "Colleges and universities": ("Higher education",),
    "Government operations": ("Government operations",),
    "Everything else": ("Courts", "Legislature", "Natural resources", "Other education", "Special appropriations", "Transportation"),
}



def name(period: str) -> str:
    return period.replace("FY", "")


def build(db: Database) -> PageData:
    outlook = {"unit": "usd", "source_id": "state_outlook", "status": "provisional"}
    june = {**outlook, "period": "June 30, 2028"}
    history = {"unit": "percent", "source_id": "state_history", "status": "provisional"}

    def total(measure, period, when, **extra):
        return db.figure(ONE, measure, "", period, **{**outlook, "period": when, **extra})

    def growth(column, start, end="FY2026", **extra):
        return db.figure(GROWTH.format(column), start, end, **{**history, "period": f"{name(start)} to {name(end)}", **extra})

    human = ", ".join(f"'{c}'" for c in AREAS["Human services"])
    everything = ADDED.format("''")
    figures = {
        # What has happened, then what staff expect. The site reads "low", "high" and "year_spending".
        "latest": db.figure(GAP, "FY2026", "FY2026", **{**outlook, "period": "July 2025 to June 2026"}),
        "low": db.figure(GAP, "FY2028", "FY2028", **{**outlook, "period": "July 2027 to June 2028"}),
        "high": db.figure(GAP, "FY2027", "FY2027", **{**outlook, "period": "July 2026 to June 2027"}),
        "widest": db.figure(GAP, "FY2025", "FY2025", **{**outlook, "source_id": "state_history", "status": "final", "period": "July 2024 to June 2025"}),
        "cushion": total("staff_opening", "FY2026", "June 30, 2025"),
        "cushion_left": total("staff_ending", "FY2027", "June 30, 2027"),
        "staff": db.figure(SHORT, "staff_ending", "FY2028", **june),
        "share": db.figure(f"SELECT 100.0 * ({SHORT}) / ({ONE})", "staff_ending", "FY2028", "staff_spending", "", "FY2028",
                           **{**june, "unit": "percent", "period": "July 2027 to June 2028"}),
        "year_spending": total("staff_spending", "FY2028", "July 2027 to June 2028"),
        "spending_up": growth("spending", "FY2014"),
        "revenue_up": growth("revenue", "FY2014"),
        "keep_up": db.figure(KEEP_UP, "FY2014", "FY2026", unit="percent", period="2014 to 2026", source_id="prices_and_incomes", status="provisional"),
        "spending_up_16": growth("spending", "FY2016"),
        "spending_up_21": growth("spending", "FY2021"),
        "revenue_up_21": growth("revenue", "FY2021"),
        "keep_up_21": db.figure(KEEP_UP, "FY2021", "FY2026", unit="percent", period="2021 to 2026", source_id="prices_and_incomes", status="provisional"),
        "surge": growth("revenue", "FY2020", "FY2022", status="final"),
        "dip": db.figure(f"SELECT 100.0 * (1 - ({ONE}) / ({ONE}))", "outlook_cash_revenue", "", "FY2024", "outlook_cash_revenue", "", "FY2023",
                         **{**history, "status": "final", "period": "2023 to 2024"}),
        "flat": db.figure(f"SELECT {RATIO}", "governor_revenue", "", "FY2028", "governor_revenue", "", "FY2027", **{**june, "unit": "percent", "period": "2027 to 2028"}),
        "added": db.figure(everything, unit="usd", period="2021 to 2025", source_id="state_history"),
        "added_revenue": db.figure(f"SELECT ({ONE}) - ({ONE})", "outlook_cash_revenue", "", "FY2025", "outlook_cash_revenue", "", "FY2021",
                                   unit="usd", period="2021 to 2025", source_id="state_history"),
        "human_share": db.figure(f"SELECT 100.0 * ({ADDED.format(human)}) / ({everything})", unit="percent", period="2021 to 2025", source_id="state_history"),
        "ofm": total("ofm_shortfall", "FY2028", "June 30, 2028"),
        "parts": db.figure("SELECT SUM(value) FROM figures WHERE government_id = 'wa' AND measure_id = 'ofm_shortfall_costs' AND period = 'FY2028'", **june),
        "difference": db.figure(f"SELECT ({ONE}) - ({SHORT})", "ofm_shortfall", "", "FY2028", "staff_ending", "FY2028", **june),
        "rainy": total("staff_rainy_day", "FY2028", "June 30, 2028"),
        "still_short": db.figure(SHORT, "staff_reserves", "FY2028", **june),
        "days_2020": db.figure(f"SELECT 365.0 * ({ONE}) / ({ONE})", "budget_stabilization", "", "FY2020", "outlook_actual_spending", "", "FY2020",
                               unit="count", period="June 30, 2020", source_id="state_history"),
        "days_2026": db.figure(f"SELECT 365.0 * ({ONE}) / ({ONE})", "budget_stabilization", "", "FY2026", "staff_spending", "", "FY2026",
                               unit="count", period="June 30, 2026", source_id="state_history"),
        "jump": db.figure(f"SELECT ({ONE}) - ({ONE})", "governor_revenue", "", "FY2029", "governor_revenue", "", "FY2028",
                          **{**outlook, "period": "July 2028 to June 2029"}),
        "tax": total("erfc_individual_income_tax", "FY2029", "April to June 2029"),
        "tax_share": db.figure(f"SELECT 100.0 * ({ONE}) / (({ONE}) - ({ONE}))", "erfc_individual_income_tax", "", "FY2029", "governor_revenue", "", "FY2029",
                               "governor_revenue", "", "FY2028", **{**outlook, "unit": "percent", "period": "July 2028 to June 2029"}),
        "without": db.figure(f"SELECT ({ONE}) - ({ONE})", "erfc_individual_income_tax", "", "FY2029", "staff_ending", "", "FY2029",
                             **{**outlook, "period": "June 30, 2029"}),
        # From the March fiscal note, before the November forecast. Shown beside the loss and never subtracted from it.
        "relief": total("dor_tax_relief", "FY2029", "July 2028 to June 2029"),
        "credit": total("dor_working_families_credit", "FY2029", "July 2028 to June 2029"),
        "recover": total("staff_ending", "FY2029", "June 30, 2029"),
        "staff_2031": total("staff_ending", "FY2031", "June 30, 2031"),
        "governor_2028": total("governor_ending", "FY2028", "June 30, 2028", status="proposed"),
        "governor_2031": total("governor_ending", "FY2031", "June 30, 2031", status="proposed"),
        "cuts": db.figure(ONE, "ofm_shortfall_actions", "Spending reductions", "FY2028", **{**june, "status": "proposed"}),
        "april": db.figure(SHORT, "outlook_ending", "FY2028", **june),
    }

    years = db.rows(YEARS + " ORDER BY r.period")
    balance = {name(y["period"]): y["revenue"] - y["spending"] for y in years}
    # The words lean on these facts, so stop if one changes.
    if [y for y in balance if y < "2024" and balance[y] < 0] != ["2020"] or any(balance[str(y)] > 0 for y in range(2024, 2029)):
        raise AnswerError("the years with a gap changed; rewrite the first section")
    if balance["2025"] != min(balance.values()):
        raise AnswerError("the widest gap moved to another year")
    if (display(figures["ofm"]), display(figures["staff"])) != ("$4.0 billion", "$1.5 billion"):
        raise AnswerError("the two estimates changed; rewrite the question about them")
    if figures["spending_up_16"].value < 100:
        raise AnswerError("spending did not double in a decade")
    if figures["recover"].value <= 0:
        raise AnswerError("staff no longer show money left at the end of the two-year budget; rewrite what the law requires")
    falls = db.rows("""SELECT b.period FROM figures a JOIN figures b ON b.government_id = a.government_id AND b.measure_id = a.measure_id
        AND CAST(SUBSTR(b.period, 3) AS INTEGER) = CAST(SUBSTR(a.period, 3) AS INTEGER) + 1
        WHERE a.government_id = 'wa' AND a.measure_id = 'outlook_cash_revenue' AND b.value < a.value ORDER BY b.period""")
    if [row["period"] for row in falls][-2:] != ["FY2010", "FY2024"]:
        raise AnswerError("the last years in which revenue fell changed")
    behind = {column: [start for start in range(2014, 2026) if db.value(GROWTH.format(column), f"FY{start}", "FY2026")
                       <= db.value(KEEP_UP, f"FY{start}", "FY2026")] for column in ("spending", "revenue")}
    if behind != {"spending": [], "revenue": [2022]}:
        raise AnswerError(f"the starting years that trail prices and population changed: {behind}")

    moved, moved_2028 = db.value(MOVED, "FY2026", "FY2027"), db.value(MOVED, "FY2028", "FY2028")
    walk = [
        Point("Left over in June 2025", figures["cushion"].value),
        Point("Transfers and other adjustments, two years", moved),
        Point("Spent beyond regular revenue, two years", -db.value(GAP, "FY2026", "FY2027")),
        Point("Transfers and other adjustments, 2028", moved_2028),
        Point("Spent beyond regular revenue, 2028", -figures["low"].value),
        Point("Left in June 2028", -figures["staff"].value),
    ]
    if abs(sum(p.value for p in walk[:-1]) - walk[-1].value) > 5e6:
        raise AnswerError("the walk from June 2025 to June 2028 does not add up")

    start, end = (db.value(ONE, "outlook_actual_spending", "", f"FY{y}") for y in (2021, 2025))
    pieces = [Point(label, db.value(ADDED.format(", ".join(f"'{c}'" for c in parts)))) for label, parts in AREAS.items()]
    if abs(start + sum(p.value for p in pieces) - end) > 10:
        raise AnswerError("the areas do not add up to the change in spending")
    costs = [Point(label, db.value(ONE, "ofm_shortfall_costs", category, "FY2028")) for category, label in COSTS.items()]
    if abs(sum(p.value for p in costs) - figures["parts"].value) > 1:
        raise AnswerError("the governor's office published different parts")

    def since(column):
        return [Point(name(y["period"]), 100 * (y[column] / years[0][column] - 1)) for y in years if y["period"] <= "FY2026"]

    def left(measure):
        return [Point(f"June {name(r['period'])}", r["value"]) for r in db.rows(
            "SELECT period, value FROM figures WHERE government_id = 'wa' AND measure_id = ? AND period_type = 'fiscal_year' ORDER BY period", measure)]

    charts = {
        "gap": Chart(
            "columns", "Regular revenue minus spending in the state's main accounts, each year", "usd",
            [Series("Revenue minus spending", [Point(y, value, highlight="2024" <= y <= "2026") for y, value in balance.items() if y <= "2028"])],
            ["state_history", "state_outlook"], noun="Year ending in June", forecast={"from": "2027"},
            note="Years end in June. Below zero, spending was higher than regular revenue. 2027 and 2028 are full-year projections by legislative "
                 "staff that assume no new raises, programs or taxes."),
        "walk": Chart(
            "steps", "How {cushion} left over in June 2025 is expected to become a {staff} gap by June 2028", "usd",
            [Series("Money left", walk)], ["state_outlook"],
            note="Legislative staff's figures from December 2026. The first of the three years is over and the other two are projections. Adjustments include "
                 "money moved between accounts, the yearly deposit to the rainy day fund and accounting corrections. Amounts are rounded."),
        "growth": Chart(
            "lines", "Percent change since 2014 in spending, regular revenue, and prices and population together", "percent",
            [Series("Spending", since("spending")), Series("Regular revenue", since("revenue")),
             Series("Prices and population", [Point(name(y["period"]), db.value(KEEP_UP, "FY2014", y["period"])) for y in years if y["period"] <= "FY2026"])],
            ["state_history", "state_outlook", "prices_and_incomes"], lead="Spending", plus=True, noun="Year ending in June",
            note="These are the state's main accounts. Federal money is not included."),
        "grew": Chart(
            "steps", "Where the extra {added} a year went, 2021 to 2025", "usd",
            [Series("Spending", [Point("2021", start, note="Total"), *(Point(p.label, p.value, highlight=p.label == "Human services") for p in pieces),
                                 Point("2025", end, note="Total")])], ["state_history"]),
        "parts": Chart(
            "steps", "The four parts of the governor's estimate", "usd",
            [Series("Part of the gap", [*costs, Point("All four parts", figures["parts"].value)])], ["state_outlook"],
            note="The parts are rounded and add up to {parts}. The office gives the whole as about {ofm}."),
        "rainy": Chart(
            "columns", "The rainy day fund at the end of each June", "usd",
            [Series("Rainy day fund", [Point(name(p.label), p.value, highlight=p.label == "FY2026") for p in db.series(
                "", "SELECT period, value FROM figures WHERE government_id = 'wa' AND measure_id = 'budget_stabilization' ORDER BY period").points])],
            ["state_history"], noun="June"),
        "ahead": Chart(
            "lines", "Money left in the main accounts each June", "usd",
            [Series("Governor's plan", left("governor_ending")), Series("Staff: nothing new added", left("staff_ending"))],
            ["state_outlook"], lead="Governor's plan", forecast={"from": "June 2027"},
            note="Every point after June 2026 is a projection. Neither line includes the rainy day fund."),
    }

    return PageData(
        topic="state",
        figures=figures,
        charts=charts,
    )
