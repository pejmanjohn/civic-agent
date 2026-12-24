"""General Fund taxes and federal money against the state's own monthly plan, plus the November 2026 forecast."""

from answers import PageData, AnswerError, Chart, Database, Point, Series


ONE = "SELECT value FROM figures WHERE government_id = 'wa' AND measure_id = ? AND category = ? AND period = ?"
GAP = """
    SELECT {sign} * (a.value - e.value) FROM figures a
    JOIN figures e ON e.government_id = a.government_id AND e.category = a.category AND e.period = a.period
         AND e.measure_id = 'general_fund_estimate'
    WHERE a.government_id = 'wa' AND a.measure_id = 'general_fund_actual' AND a.category = ? AND a.period = '2025-27'
"""
OVER, UNDER = GAP.format(sign=1), GAP.format(sign=-1)
PERCENT = """
    SELECT a.period, 100.0 * (a.value / e.value - 1) AS off FROM figures a
    JOIN figures e ON e.government_id = a.government_id AND e.category = a.category AND e.period = a.period
         AND e.measure_id = 'general_fund_estimate'
    WHERE a.government_id = 'wa' AND a.measure_id = 'general_fund_actual' AND a.category = ?
"""


# The state's estimates for seven General Fund taxes over the full two years.
FULL = "SELECT SUM(value) FROM figures WHERE government_id = 'wa' AND measure_id = 'ofm_general_fund_tax_estimate' AND period = '2025-27'"


def build(db: Database) -> PageData:
    now = {"period": "July 2025 to November 2026", "source_id": "state_revenue", "status": "partial"}
    forecast = {"unit": "usd", "source_id": "state_outlook", "status": "provisional"}
    figures = {
        "taxes": db.figure(ONE, "general_fund_actual", "Taxes", "2025-27", unit="usd", **now),
        "over": db.figure(OVER, "Taxes", unit="usd", **now),
        "over_percent": db.figure(f"SELECT off FROM ({PERCENT}) WHERE period = '2025-27'", "Taxes", unit="percent", **now),
        "widest": db.figure(f"SELECT MAX(ABS(off)) FROM ({PERCENT}) WHERE period < '2025-27'", "Taxes", unit="percent",
                            period="July 2003 to June 2025", source_id="state_revenue"),
        "federal": db.figure(UNDER, "Federal revenue", unit="usd", **now),
        "raised": db.figure(ONE, "erfc_change", "", "2025-27", period="July 2025 to June 2027", **forecast),
        "lowered": db.figure("SELECT -value FROM figures WHERE government_id = 'wa' AND measure_id = 'erfc_change' "
                             "AND category = '' AND period = '2027-29'", period="July 2027 to June 2029", **forecast),
        "this_budget": db.figure(ONE, "erfc_revenue", "", "2025-27", period="July 2025 to June 2027", **forecast),
        "next_budget": db.figure(ONE, "erfc_revenue", "", "2027-29", period="July 2027 to June 2029", **forecast),
    }
    taxes, federal = (db.rows(PERCENT + " ORDER BY a.period", name) for name in ("Taxes", "Federal revenue"))
    if len(federal) != 12 or any(row["off"] >= 0 for row in federal):
        raise AnswerError("federal money is no longer below plan in every budget")
    if figures["over"].value <= 0 or any(abs(row["off"]) > 2 for row in taxes):
        raise AnswerError("taxes are behind plan or no longer close to it in every budget")
    if db.value(ONE, "general_fund_estimate", "Taxes", "2025-27") > 0.8 * db.value(FULL):
        raise AnswerError("the estimate may cover more months than the money collected")

    def line(name: str, rows: list[dict]) -> Series:
        return Series(name, [Point(row["period"], row["off"], partial=row["period"] == "2025-27") for row in rows])

    return PageData(
        topic="taxes",
        figures=figures,
        charts={
            "plan": Chart(
                "lines", "How far taxes and federal money landed from plan in each two-year budget", "percent",
                [line("Taxes", taxes), line("Federal money", federal)], ["state_revenue"],
                note="Zero is right on plan. The last point covers July 2025 through November 2026 only."),
        },
    )
