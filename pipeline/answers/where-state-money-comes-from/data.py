"""Sources of the General Fund in 2023-25, the last full budget with taxes listed by name.

The data covers one account. It cannot show every dollar the state takes in, so the question is narrowed.
"""

from answers import PageData, AnswerError, Chart, Database, Point, Series


ONE = "SELECT value FROM figures WHERE government_id = 'wa' AND measure_id = ? AND category = ? AND period = '2023-25'"
SHARE = f"SELECT 100.0 * ({ONE}) / ({ONE})"
ALL = ("general_fund_actual", "")
# Fiscal WA calls the use tax the compensating tax.
TAXES = [
    ("Sales tax", "Retail Sales Tax"),
    ("Business and occupation tax", "Business and Occupation Tax"),
    ("State property tax", "Property Tax"),
    ("Tax on real estate sales", "Real Estate Excise Tax"),
    ("Use tax, owed when no sales tax was charged", "Compensating Tax"),
    ("Insurance premium tax", "Insurance Premium Tax"),
]
# Six accounts were folded into the General Fund in 2009, so earlier shares are not comparable.
TREND = """
    SELECT p.period, 100.0 * p.value / t.value AS share FROM figures p
    JOIN figures t ON t.government_id = p.government_id AND t.measure_id = p.measure_id AND t.period = p.period
         AND t.category = ''
    WHERE p.government_id = 'wa' AND p.measure_id = 'general_fund_actual' AND p.status = 'final'
      AND p.category = ? AND p.period >= '2009-11'
"""


def build(db: Database) -> PageData:
    years = {"period": "July 2023 to June 2025", "source_id": "state_revenue"}
    span = {"unit": "percent", "period": "July 2009 to June 2025", "source_id": "state_revenue"}

    def share(measure: str, name: str):
        return db.figure(SHARE, measure, name, *ALL, unit="percent", **years)

    figures = {
        "taxes": share("general_fund_actual", "Taxes"),
        "federal": share("general_fund_actual", "Federal revenue"),
        "sales": db.figure(ONE, "general_fund_tax_actual", "Retail Sales Tax", unit="usd", **years),
        "total": db.figure(ONE, *ALL, unit="usd", **years),
        "sales_share": share("general_fund_tax_actual", "Retail Sales Tax"),
        "business": share("general_fund_tax_actual", "Business and Occupation Tax"),
        "property": share("general_fund_tax_actual", "Property Tax"),
        "federal_amount": db.figure(ONE, "general_fund_actual", "Federal revenue", unit="usd", **years),
        "low": db.figure(f"SELECT MIN(share) FROM ({TREND})", "Federal revenue", **span),
        "high": db.figure(f"SELECT MAX(share) FROM ({TREND})", "Federal revenue", **span),
    }
    total = figures["total"].value
    points = [Point(label, 100 * db.value(ONE, "general_fund_tax_actual", name) / total, highlight=index < 3)
              for index, (label, name) in enumerate(TAXES)]
    if [point.value for point in points] != sorted((point.value for point in points), reverse=True):
        raise AnswerError("the order of the largest taxes changed")
    if abs(sum(point.value for point in points[:3]) - 50) > 1.5:
        raise AnswerError("the three largest taxes are no longer about half")
    points.append(Point("All other taxes", figures["taxes"].value - sum(point.value for point in points)))
    points.append(Point("Federal government", figures["federal"].value, highlight=True))
    points.append(Point("Everything else, such as transfers, private and local money, and fees",
                        100 - figures["taxes"].value - figures["federal"].value))
    if min(point.value for point in points) <= 0:
        raise AnswerError("a share is below zero")

    return PageData(
        topic="taxes",
        figures=figures,
        charts={
            "sources": Chart("shares", "Where the General Fund's {total} came from, July 2023 through June 2025", "percent",
                             [Series("Share of General Fund revenue", points)], ["state_revenue"]),
            "trend": Chart(
                "lines", "Share of the General Fund from taxes and from the federal government", "percent",
                [Series(name, [Point(row["period"], row["share"]) for row in db.rows(TREND + " ORDER BY p.period", category)])
                 for name, category in (("Taxes", "Taxes"), ("Federal government", "Federal revenue"))],
                ["state_revenue"], note="Each point is a full two-year budget."),
        },
    )
