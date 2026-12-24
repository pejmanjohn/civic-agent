"""What the state pays people who say it harmed them, why that jumped after 2022, who pays, and what may come next.

Years are the state's fiscal years, named by the June they end in. Comparisons run from 2022, the last year before the
jump, to 2026. Payouts are money going out to people. Payments by agencies into the account are the same money at an
earlier step, so never add the two or draw them on one chart.
"""

from engine.answers import PageData, AnswerError, Chart, Database, Point, Series


ONE = "SELECT value FROM figures WHERE government_id = 'wa' AND measure_id = ? AND category = ? AND period = ?"
FUND = "SELECT SUM(amount) FROM payments WHERE vendor = 'DES RISK MGMT SELF INSUR CLAIM' AND fiscal_year = ?"
DEPARTMENT = "Children, Youth, and Families"
OLD = "('1950s', '1960s', '1970s', '1980s', '1990s')"
YEAR = "July 2025 to June 2026"
SPAN = "2022 to 2026"


def build(db: Database) -> PageData:
    def one(measure, category="", period="FY2026", source="wa/lawsuits-payouts", unit="usd", when=YEAR, **extra):
        return db.figure(ONE, measure, category, period, unit=unit, period=when, source_id=source, **extra)

    def claims(measure, category="", period="FY2026", unit="count", when=YEAR):
        return one(measure, category, period, "wa/lawsuits-claims", unit, when)

    def ahead(measure, category="", period="FY2026", when="June 30, 2026", **extra):
        return one(measure, category, period, "wa/lawsuits-forecast", "usd", when, **extra)

    def ratio(measure, category, period, below, below_category, below_period, unit="percent", scale=100.0, source="wa/lawsuits-payouts", when=YEAR):
        return db.figure(f"SELECT {scale} * ({ONE}) / ({ONE})", measure, category, period, below, below_category, below_period,
                         unit=unit, period=when, source_id=source)

    def average(period, when):
        return ratio("wa/lawsuits-claims/lawsuit_large_payouts", "", period, "wa/lawsuits-claims/lawsuit_large_incidents", "", period, "usd", 1.0, "wa/lawsuits-claims", when)

    before = "July 2021 to June 2022"
    figures = {
        "payouts": one("wa/lawsuits-payouts/lawsuit_payouts"),
        "then": one("wa/lawsuits-payouts/lawsuit_payouts", period="FY2022", when=before),
        "times": ratio("wa/lawsuits-payouts/lawsuit_payouts", "", "FY2026", "wa/lawsuits-payouts/lawsuit_payouts", "", "FY2022", "times", 1.0, when=SPAN),
        "inflation": db.figure(f"SELECT 100.0 * (({ONE}) / ({ONE}) - 1)", "wa/about-income-and-inflation/cpi_us", "", "FY2026", "wa/about-income-and-inflation/cpi_us", "", "FY2022",
                               unit="percent", period=SPAN, source_id="wa/about-income-and-inflation", status="provisional"),
        # What the claims are about, and when it happened.
        "children": ratio("wa/lawsuits-payouts/lawsuit_payouts", DEPARTMENT, "FY2026", "wa/lawsuits-payouts/lawsuit_payouts", "", "FY2026"),
        "children_then": one("wa/lawsuits-payouts/lawsuit_payouts", DEPARTMENT, "FY2022", when=before),
        "children_now": one("wa/lawsuits-payouts/lawsuit_payouts", DEPARTMENT),
        "big": claims("wa/lawsuits-claims/lawsuit_big_children_count"),
        "sexual": claims("wa/lawsuits-claims/lawsuit_big_children_kind", "Include sexual abuse"),
        "old": db.figure(f"SELECT SUM(value) FROM figures WHERE measure_id = 'wa/lawsuits-claims/lawsuit_big_children_count' AND category IN {OLD}",
                         unit="count", period=YEAR, source_id="wa/lawsuits-claims"),
        "three": claims("wa/lawsuits-claims/lawsuit_big_children_paid", "Three largest", unit="usd"),
        # More cases, or bigger ones?
        "claims_then": claims("wa/lawsuits-claims/lawsuit_claims_children", period="FY2022", when=before),
        "claims_now": claims("wa/lawsuits-claims/lawsuit_claims_children"),
        "all_claims": claims("wa/lawsuits-claims/lawsuit_claims_filed"),
        "cases_then": claims("wa/lawsuits-claims/lawsuit_large_incidents", period="FY2022", when=before),
        "cases_now": claims("wa/lawsuits-claims/lawsuit_large_incidents"),
        "average_then": average("FY2022", before),
        "average_now": average("FY2026", YEAR),
        # Who pays.
        "added": ahead("wa/lawsuits-forecast/lawsuit_money_added", period="2025-27", when="July 2025 to June 2027"),
        "added_main": ahead("wa/lawsuits-forecast/lawsuit_money_added", "The state's main account", "2025-27", "July 2025 to June 2027"),
        "scale": db.figure(f"SELECT 100.0 * (({ONE}) + ({ONE})) / ({ONE})", "wa/lawsuits-payouts/lawsuit_payouts", "", "FY2026", "wa/lawsuits-payouts/lawsuit_defense_costs", "", "FY2026",
                           "wa/budget-outlook/staff_spending", "", "FY2026", unit="percent", period=YEAR, source_id="wa/lawsuits-payouts", status="provisional"),
        "paid_in": db.figure(FUND, 2026, unit="usd", period=YEAR, source_id="wa/payments"),
        "fund": db.figure(FUND, 2027, unit="usd", period="July to November 2026", source_id="wa/payments", status="partial"),
        "defense": one("wa/lawsuits-payouts/lawsuit_defense_costs"),
        "defense_then": one("wa/lawsuits-payouts/lawsuit_defense_costs", period="FY2022", when=before),
        "outside": claims("wa/lawsuits-claims/lawsuit_outside_lawyers", unit="usd"),
        "outside_then": claims("wa/lawsuits-claims/lawsuit_outside_lawyers", period="FY2022", unit="usd", when=before),
        # Other agencies.
        "prisons_then": one("wa/lawsuits-payouts/lawsuit_payouts", "Corrections", "FY2022", when=before),
        "evergreen_before": one("wa/lawsuits-payouts/lawsuit_payouts", "The Evergreen State College", "FY2025", when="July 2024 to June 2025"),
        # What comes next.
        "owed": ahead("wa/lawsuits-forecast/lawsuit_expected_costs"),
        "owed_then": ahead("wa/lawsuits-forecast/lawsuit_expected_costs", period="FY2022", when="June 30, 2022"),
        "largest": claims("wa/lawsuits-claims/lawsuit_largest_payout", unit="usd"),
        "harmed": db.figure("SELECT SUM(value) FROM figures WHERE measure_id = 'wa/results-children-in-care/children_harmed_in_care'", unit="count",
                            period="April 2024 to March 2025", source_id="wa/results-children-in-care"),
        # For every 1,000 children in care for a year, from the official rate for every 100,000 days.
        "harm_year": db.figure(f"SELECT ({ONE}) * 365 / 100", "wa/results-children-in-care/child_harm_rate_in_care", "", "FY2025", unit="count",
                               period="April 2024 to March 2025", source_id="wa/results-children-in-care"),
        "harm_goal": db.figure(f"SELECT ({ONE}) * 365 / 100", "wa/results-children-in-care/child_harm_rate_target", "", "FY2025", unit="count",
                               period="April 2024 to March 2025", source_id="wa/results-children-in-care"),
        "plan": ahead("wa/lawsuits-forecast/lawsuit_plan_savings", period="2027-29", when="July 2027 to June 2029", status="proposed"),
        "plan_later": ahead("wa/lawsuits-forecast/lawsuit_plan_savings", "Pay most of any judgment over $5 million later", "2027-29", "July 2027 to June 2029", status="proposed"),
    }

    years = {r["period"]: r["value"] for r in db.rows(
        "SELECT period, value FROM figures WHERE government_id = 'wa' AND measure_id = 'wa/lawsuits-payouts/lawsuit_payouts' AND category = '' ORDER BY period")}
    # The words lean on these facts, so stop if one changes.
    if max(years, key=years.get) != "FY2026" or min(v for y, v in years.items() if y > "FY2022") <= max(v for y, v in years.items() if y <= "FY2022"):
        raise AnswerError("2026 is no longer the highest year, or a year since 2022 is below an earlier one")
    if figures["paid_in"].value * 2 >= figures["payouts"].value:
        raise AnswerError("payments into the account are no longer less than half of payouts")
    more, bigger = figures["cases_now"].value / figures["cases_then"].value, figures["average_now"].value / figures["average_then"].value
    if not (2.4 < more < 2.7 and 1.7 < bigger < 2):
        raise AnswerError("large cases no longer more than doubled while the average nearly doubled")
    if figures["old"].value * 2 <= figures["big"].value or figures["sexual"].value < 0.85 * figures["big"].value:
        raise AnswerError("most large payouts are no longer about sexual abuse, or about harm before 2000")
    department = figures["children_now"].value
    if (department - figures["children_then"].value) / (figures["payouts"].value - figures["then"].value) < 0.7:
        raise AnswerError("the children's department no longer explains most of the jump")
    child_welfare = db.value(ONE, "wa/lawsuits-claims/lawsuit_payouts_children", "Child welfare", "FY2026")
    if child_welfare < 0.9 * department or child_welfare < 0.6 * figures["payouts"].value:
        raise AnswerError("most of the money is no longer about child welfare")
    if figures["largest"].value > 117e6 or not figures["scale"].value < 2:
        raise AnswerError("the 2026 jury award may be among the payouts now, or payouts are no longer under two cents of every dollar")
    if db.value(FUND + " AND agency_code = '307'", 2027) < 0.95 * figures["fund"].value:
        raise AnswerError("nearly all of the money put in since July no longer came from the children's department")
    care = [db.value(ONE, m, "", "FY2025") for m in ("wa/results-children-in-care/child_harm_rate_in_care", "wa/results-children-in-care/child_harm_rate_target")]
    if [round(rate) for rate in care] != [10, 6]:
        raise AnswerError("the rate of harm in care or its target changed; the note gives both")

    agencies = db.rows("""
        SELECT category, value FROM figures
        WHERE government_id = 'wa' AND measure_id = 'wa/lawsuits-payouts/lawsuit_payouts' AND category != '' AND period = 'FY2026'
        ORDER BY category = 'All other agencies', value DESC
    """)
    plain = {DEPARTMENT: "Children's department", "Corrections": "Prisons", "Transportation": "Roads and ferries"}
    decades = db.rows("SELECT category, value FROM figures WHERE measure_id = 'wa/lawsuits-claims/lawsuit_big_children_count' AND category != '' ORDER BY category")
    filed = db.rows("SELECT period, value FROM figures WHERE measure_id = 'wa/lawsuits-claims/lawsuit_claims_children' AND category = '' AND period >= 'FY2019' ORDER BY period")
    plans = db.rows("SELECT category, value FROM figures WHERE measure_id = 'wa/lawsuits-forecast/lawsuit_plan_savings' AND category != '' ORDER BY value DESC")

    charts = {
        "payouts": Chart(
            "columns", "What the state paid in settlements and court judgments each year", "usd",
            [Series("Settlements and judgments", [Point(y[2:], v, highlight=y == "FY2026") for y, v in years.items()])],
            ["wa/lawsuits-payouts"], noun="Year ending in June",
            note="Leaves out the University of Washington and what it cost to defend the state. Insurers may pay back some of it later, so the final cost could be lower. Not adjusted for inflation."),
        "agencies": Chart(
            "shares", "What the {payouts} paid in 2026 was about", "usd",
            [Series("Settlements and judgments", [
                Point(plain.get(r["category"], r["category"]), r["value"], highlight=r["category"] == DEPARTMENT) for r in agencies])],
            ["wa/lawsuits-payouts"]),
        "decades": Chart(
            "columns", "The {big} largest payouts about the children's department in 2026, by when the harm began", "count",
            [Series("Payouts", [Point(r["category"], r["value"]) for r in decades])],
            ["wa/lawsuits-claims"], noun="Decade the harm began",
            note="Payouts of $1 million or more, by the first date of harm in the state's report."),
        "filed": Chart(
            "columns", "Claims filed each year about the children's department", "count",
            [Series("Claims filed", [Point(r["period"][2:], r["value"], highlight=r["period"] == "FY2026") for r in filed])],
            ["wa/lawsuits-claims"], noun="Year ending in June",
            note="Claims, not payouts. Some are denied or dropped, and many take years to settle."),
        "plan": Chart(
            "bars", "What the governor's office says its proposals would save from July 2027 to June 2029", "usd",
            [Series("Savings", [Point(r["category"], r["value"]) for r in plans])], ["wa/lawsuits-forecast"],
            note="Estimates by the governor's office. Lawmakers have not voted on them."),
    }
    return PageData(topic="payments", figures=figures, charts=charts)
