"""The largest recipient in the state checkbook, with both spellings of its name counted once."""

from answers import PageData, AnswerError, Chart, Database, Point, Series


MOLINA = "Molina Healthcare of Washington"
PLANS = (
    MOLINA, "Community Health Plan of Washington", "Coordinated Care of Washington",
    "UnitedHealthcare of Washington", "Wellpoint Washington",
)
# state_payments_vendor groups reviewed name variants. Shares divide by the published yearly total.
VENDOR = "SELECT value FROM figures WHERE measure_id = 'state_payments_vendor' AND category = ? AND period = ?"
SHARE = """
    SELECT 100.0 * SUM(v.value) / (
        SELECT value FROM figures WHERE measure_id = 'state_payments_total' AND category = '' AND period = 'FY2026')
    FROM figures v
    WHERE v.measure_id = 'state_payments_vendor' AND v.period = 'FY2026' AND v.category IN ({})
"""


def build(db: Database) -> PageData:
    year = {"period": "July 2025 to June 2026", "source_id": "state_payments"}
    marks = ", ".join("?" * len(PLANS))
    figures = {
        "molina": db.figure(VENDOR, MOLINA, "FY2026", unit="usd", **year),
        "share": db.figure(SHARE.format("?"), MOLINA, unit="percent", **year),
        "plans": db.figure(
            f"SELECT SUM(value) FROM figures WHERE measure_id = 'state_payments_vendor' "
            f"AND period = 'FY2026' AND category IN ({marks})", *PLANS, unit="usd", **year),
        "plans_share": db.figure(SHARE.format(marks), *PLANS, unit="percent", **year),
        "first_year": db.figure(VENDOR, MOLINA, "FY2014", unit="usd",
                                period="July 2013 to June 2014", source_id="state_payments"),
    }

    # The text says Molina led every full year. Stop the build if that ever changes.
    leaders = db.rows("""
        SELECT period, category, MAX(value) FROM figures
        WHERE measure_id = 'state_payments_vendor' AND status = 'final' GROUP BY period
    """)
    if len(leaders) != 13 or {row["category"] for row in leaders} != {MOLINA}:
        raise AnswerError("Molina no longer leads every full year")

    top = db.rows("""
        SELECT category, value FROM figures
        WHERE measure_id = 'state_payments_vendor' AND period = 'FY2026' ORDER BY value DESC LIMIT 10
    """)
    return PageData(
        topic="payments",
        figures=figures,
        charts={
            "top": Chart(
                "bars", "The ten largest recipients, July 2025 to June 2026", "usd",
                [Series("Payments", [
                    Point(row["category"], row["value"], highlight=row["category"] == MOLINA) for row in top
                ])],
                ["state_payments"],
                note="The King County bar counts only payments listed under that name. King County "
                     "Finance, for example, is listed separately.",
            ),
        },
    )
