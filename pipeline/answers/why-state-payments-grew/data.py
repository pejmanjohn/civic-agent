"""What grew in the state checkbook from FY2014 to FY2026, and what only changed names."""

from answers import PageData, AnswerError, Chart, Database, Point, Series


FIGURE = "SELECT value FROM figures WHERE government_id = 'wa' AND measure_id = ? AND category = ? AND period = ?"
CHANGE = """
    SELECT SUM(CASE fiscal_year WHEN 2026 THEN amount ELSE -amount END)
    FROM payments WHERE fiscal_year IN (2014, 2026)
"""
PROVIDERS = " AND subcategory = 'Direct Payments to Providers'"
CARE = "Grants, Benefits & Client Services"
# The agencies that handle health care, social services and children's programs. Early Learning (357)
# became part of the children's department (307), so leaving it out would overstate the growth.
CARE_AGENCIES = " AND agency_code IN ('107', '300', '307', '357')"
# The five plans under every name used today.
PLANS = """ AND vendor IN (
    'MOLINA HEALTHCARE OF WASHINGTON', 'MOLINA HEALTHCARE OF WA INC',
    'COMMUNITY HEALTH PLAN OF WASHING', 'COMMUNITY HEALTH PLAN OF WASH',
    'UNITED HEALTH CARE OF WASHINGTON', 'UNITEDHEALTHCARE OF WASHINGTON',
    'COORDINATED CARE OF WASHINGTON I', 'COORDINATED CARE OF WA INC',
    'AMERIGROUP WASHINGTON INC', 'WELLPOINT WASHINGTON INC')"""
# This separate name was paid only in the early years. Counting it in FY2014 gives the lower figure.
PLANS_LOW = PLANS.replace("INC')", "INC', 'COORDINATED CARE CORPORATION')")
# What the department paid all providers except the payroll company.
OTHER_DSHS = """
    SELECT SUM(amount) FROM payments
    WHERE agency_code = '300' AND subcategory = 'Direct Payments to Providers'
      AND vendor <> 'PUBLIC PARTNERSHIPS LLC' AND fiscal_year = ?
"""


def build(db: Database) -> PageData:
    span = {"period": "FY2014 to FY2026", "source_id": "state_payments"}
    start = {"period": "July 2013 to June 2014", "source_id": "state_payments"}
    end = {"period": "July 2025 to June 2026", "source_id": "state_payments"}
    figures = {
        "before": db.figure(FIGURE, "state_payments_total", "", "FY2014", unit="usd", **start),
        "after": db.figure(FIGURE, "state_payments_total", "", "FY2026", unit="usd", **end),
        "care": db.figure(CHANGE + PROVIDERS, unit="usd", **span),
        "care_share": db.figure(f"SELECT 100.0 * ({CHANGE + PROVIDERS}) / ({CHANGE})", unit="percent", **span),
        "plans": db.figure(CHANGE + PLANS_LOW, unit="usd", **span),
        "plans_high": db.figure(CHANGE + PLANS, unit="usd", **span),
        "residents": db.figure(
            """SELECT 100.0 * (MAX(CASE period WHEN '2026' THEN value END)
                             / MAX(CASE period WHEN '2014' THEN value END) - 1)
               FROM figures WHERE government_id = 'wa' AND measure_id = 'population' AND category = ''""",
            unit="percent", period="April 2014 to April 2026", source_id="ofm_population"),
        "consumer_direct": db.figure(
            FIGURE, "state_payments_vendor", "Consumer Direct Care Network Washington", "FY2026", unit="usd", **end),
        "children": db.figure(
            FIGURE, "state_payments_agency", "Children, Youth, and Families", "FY2026", unit="usd", **end),
        "payroll": db.figure(FIGURE, "state_payments_vendor", "Public Partnerships", "FY2017", unit="usd",
                             period="July 2016 to June 2017", source_id="state_payments"),
        "others_fell": db.figure(f"SELECT ({OTHER_DSHS}) - ({OTHER_DSHS})", 2016, 2017, unit="usd",
                                 period="FY2016 to FY2017", source_id="state_payments"),
    }
    if figures["after"].value <= 2 * figures["before"].value:
        raise AnswerError("payments have not more than doubled")
    if not db.value(OTHER_DSHS, 2015) < db.value(OTHER_DSHS, 2017) < db.value(OTHER_DSHS, 2016):
        raise AnswerError("the department's other provider payments no longer dipped but stayed above FY2015")
    if db.value(CHANGE + PROVIDERS + CARE_AGENCIES) < 0.95 * figures["care"].value:
        raise AnswerError("other kinds of agencies now explain part of the growth in provider payments")

    steps = [
        ("FY2014", figures["before"].value),
        ("Health insurers, home care companies and other service providers", figures["care"].value),
        ("Other grants, benefits and services",
         db.value(CHANGE + " AND category = ? AND subcategory <> 'Direct Payments to Providers'", CARE)),
        ("Goods and services", db.value(CHANGE + " AND category = 'Goods and Services'")),
        ("Construction, land and equipment", db.value(CHANGE + " AND category = 'Capital Outlays'")),
        ("Everything else", db.value(
            CHANGE + " AND category NOT IN (?, 'Goods and Services', 'Capital Outlays')", CARE)),
        ("FY2026", figures["after"].value),
    ]
    if abs(sum(value for _, value in steps[:-1]) - steps[-1][1]) > 1:
        raise AnswerError("the steps do not add up to the FY2026 total")

    return PageData(
        topic="payments",
        figures=figures,
        charts={
            "steps": Chart(
                "steps", "How yearly payments went from {before} to {after}", "usd",
                [Series("Payments", [Point(label, value) for label, value in steps])],
                ["state_payments"],
                note="Not adjusted for inflation. A fiscal year runs from July to June.",
            ),
        },
    )
