"""Settlements and judgments the state paid, then the money agencies put into the fund that pays them.

The two are the same money at different steps. Never add them or draw them on one chart.
The site reads the figure and the chart named "fund", so keep both names.
"""

from answers import PageData, AnswerError, Chart, Database, Point, Series


PAID = "SELECT value FROM figures WHERE government_id = 'wa' AND measure_id = ? AND category = ? AND period = ?"
FUND = "SELECT SUM(amount) FROM payments WHERE vendor = 'DES RISK MGMT SELF INSUR CLAIM' AND fiscal_year = ?"
CHILDREN = " AND agency_code = '307'"
DEPARTMENT = "Children, Youth, and Families"


def build(db: Database) -> PageData:
    paid = {"period": "July 2025 to June 2026", "source_id": "state_lawsuit_payouts"}
    now = {"period": "July to November 2026", "source_id": "state_payments", "status": "partial"}
    figures = {
        "payouts": db.figure(PAID, "lawsuit_payouts", "", "FY2026", unit="usd", **paid),
        "before": db.figure(
            "SELECT MAX(value) FROM figures WHERE measure_id = 'lawsuit_payouts' AND category = '' AND period <= ?", "FY2022",
            unit="usd", period="July 2018 to June 2019", source_id="state_lawsuit_payouts"),
        "children": db.figure(
            f"SELECT 100.0 * ({PAID}) / ({PAID})", "lawsuit_payouts", DEPARTMENT, "FY2026", "lawsuit_payouts", "", "FY2026",
            unit="percent", **paid),
        "growth": db.figure(
            f"SELECT 100.0 * (({PAID}) - ({PAID})) / (({PAID}) - ({PAID}))",
            "lawsuit_payouts", DEPARTMENT, "FY2026", "lawsuit_payouts", DEPARTMENT, "FY2022",
            "lawsuit_payouts", "", "FY2026", "lawsuit_payouts", "", "FY2022",
            unit="percent", period="FY2022 to FY2026", source_id="state_lawsuit_payouts"),
        "defense": db.figure(PAID, "lawsuit_defense_costs", "", "FY2026", unit="usd", **paid),
        "outside": db.figure(PAID, "lawsuit_defense_costs", "Outside lawyers", "FY2026", unit="usd", **paid),
        "paid_in": db.figure(FUND, 2026, unit="usd", period="July 2025 to June 2026", source_id="state_payments"),
        "fund": db.figure(FUND, 2027, unit="usd", **now),
        "share": db.figure(f"SELECT 100.0 * ({FUND + CHILDREN}) / ({FUND})", 2027, 2027, unit="percent", **now),
        "entries": db.figure(FUND.replace("SUM(amount)", "SUM(payments)") + CHILDREN, 2027, unit="count", **now),
    }
    # The budget put the larger share in FY2026. Stop if that year's records ever show it.
    if db.value(FUND + CHILDREN, 2026) > 200e6:
        raise AnswerError("the FY2026 catch-up money now appears in FY2026")

    years = db.rows("""
        SELECT period, value FROM figures
        WHERE government_id = 'wa' AND measure_id = 'lawsuit_payouts' AND category = '' ORDER BY period
    """)
    # What the words below claim.
    value = {row["period"]: row["value"] for row in years}
    if value["FY2019"] != figures["before"].value or max(value, key=value.get) != "FY2026":
        raise AnswerError("the highest year has changed")
    if min(v for year, v in value.items() if year > "FY2022") <= figures["before"].value:
        raise AnswerError("a year since FY2022 is below the earlier high")
    if figures["paid_in"].value * 2 >= figures["payouts"].value:
        raise AnswerError("payments into the fund are no longer less than half of payouts")

    agencies = db.rows("""
        SELECT category, value FROM figures
        WHERE government_id = 'wa' AND measure_id = 'lawsuit_payouts' AND category != '' AND period = 'FY2026'
        ORDER BY category = 'All other agencies', value DESC
    """)
    rows = db.rows("""
        SELECT fiscal_year, SUM(amount) AS amount FROM payments
        WHERE vendor = 'DES RISK MGMT SELF INSUR CLAIM' GROUP BY fiscal_year ORDER BY fiscal_year
    """)
    return PageData(
        topic="payments",
        figures=figures,
        charts={
            "payouts": Chart(
                "columns", "What the state paid in settlements and court judgments each fiscal year", "usd",
                [Series("Settlements and judgments", [
                    Point(row["period"], row["value"], highlight=row["period"] == "FY2026") for row in years])],
                ["state_lawsuit_payouts"],
                note="Leaves out the University of Washington. Refunds from insurers are not subtracted. "
                     "Not adjusted for inflation.",
            ),
            "agencies": Chart(
                "shares", "Which agencies the FY2026 payouts were about", "usd",
                [Series("Settlements and judgments", [
                    Point(row["category"], row["value"], highlight=row["category"] == DEPARTMENT) for row in agencies])],
                ["state_lawsuit_payouts"],
            ),
            "fund": Chart(
                "columns", "What agencies paid into the state's self-insurance account each fiscal year", "usd",
                [Series("Payments into the account", [
                    Point(f"FY{row['fiscal_year']}", row["amount"], partial=row["fiscal_year"] == 2027,
                          note="July through November only" if row["fiscal_year"] == 2027 else "")
                    for row in rows
                ])],
                ["state_payments"],
                note="This is money going into the fund, not payouts. Not adjusted for inflation. FY2027 covers July "
                     "through November only. Do not project it to a full year.",
            ),
        },
    )
