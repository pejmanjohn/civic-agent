"""Home care payroll moved between companies, so both are shown together."""

from answers import PageData, AnswerError, Chart, Database, Point, Series


NEW = "('CONSUMER DIRECT CARE NETWORK WAS', 'CONSUMER DIRECT CARE NETWORK WA')"
OLD = "('PUBLIC PARTNERSHIPS LLC')"
PAID = "SELECT SUM(amount) FROM payments WHERE vendor IN {} AND fiscal_year = ?"
BOTH = f"SELECT SUM(amount) FROM payments WHERE (vendor IN {NEW} OR vendor IN {OLD}) AND fiscal_year = ?"


def build(db: Database) -> PageData:
    def figure(sql: str, year: int):
        return db.figure(sql, year, unit="usd", period=f"July {year - 1} to June {year}", source_id="state_payments")

    figures = {
        "now": figure(PAID.format(NEW), 2026),
        "old_only": figure(PAID.format(OLD), 2021),
        "switch": figure(BOTH, 2022),
        "after": figure(BOTH, 2023),
    }
    grouped = db.value("""
        SELECT value FROM figures WHERE measure_id = 'state_payments_vendor'
          AND category = 'Consumer Direct Care Network Washington' AND period = 'FY2026'
    """)
    if abs(grouped - figures["now"].value) > 1:
        raise AnswerError("the two spellings do not match the grouped vendor figure")

    def line(names: str) -> list[Point]:
        rows = db.rows(f"""
            SELECT fiscal_year, SUM(amount) AS amount FROM payments
            WHERE vendor IN {names} AND fiscal_year <= 2026 GROUP BY fiscal_year ORDER BY fiscal_year
        """)
        return [Point(f"FY{row['fiscal_year']}", row["amount"]) for row in rows]

    return PageData(
        topic="payments",
        figures=figures,
        charts={
            "switch": Chart(
                "lines", "One home care payroll company replaced another", "usd",
                [Series("Public Partnerships", line(OLD)), Series("Consumer Direct Care Network", line(NEW))],
                ["state_payments"],
                note="Not adjusted for inflation. A fiscal year runs from July to June.",
            ),
        },
    )
