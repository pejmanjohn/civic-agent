"""Who the state pays the most, how much of it they keep, and why yearly payments grew from FY2014 to FY2026."""

from engine.answers import PageData, AnswerError, Chart, Database, Figure, Point, Series


MOLINA = "Molina Healthcare of Washington"
PLANS = (
    MOLINA, "Community Health Plan of Washington", "Coordinated Care of Washington",
    "UnitedHealthcare of Washington", "Wellpoint Washington",
)
CARE_COMPANY = "Consumer Direct Care Network Washington"
CONSULTANT = "Public Consulting Group"
CLARK, CLARK_GROUP, SKANSKA = "Clark Construction LLC", "Clark Construction Group", "Skanska USA Civil West, California District"
# The checkbook's own spellings of the five insurers. Coordinated Care Corporation was paid only in the early years.
# Counting it in FY2014 gives the smaller increase.
PLAN_NAMES = """(
    'MOLINA HEALTHCARE OF WASHINGTON', 'MOLINA HEALTHCARE OF WA INC',
    'COMMUNITY HEALTH PLAN OF WASHING', 'COMMUNITY HEALTH PLAN OF WASH',
    'UNITED HEALTH CARE OF WASHINGTON', 'UNITEDHEALTHCARE OF WASHINGTON',
    'COORDINATED CARE OF WASHINGTON I', 'COORDINATED CARE OF WA INC', 'COORDINATED CARE CORPORATION',
    'AMERIGROUP WASHINGTON INC', 'WELLPOINT WASHINGTON INC')"""
NEW = "('CONSUMER DIRECT CARE NETWORK WAS', 'CONSUMER DIRECT CARE NETWORK WA')"
OLD = "('PUBLIC PARTNERSHIPS LLC')"
FIGURE = "SELECT value FROM figures WHERE government_id = 'wa' AND measure_id = ? AND category = ? AND period = ?"
GROUPED = "SELECT SUM(value) FROM figures WHERE measure_id = 'wa/payments/state_payments_vendor' AND period = 'FY2026' AND category IN ({})"
TOTAL = "SELECT value FROM figures WHERE measure_id = 'wa/payments/state_payments_total' AND category = '' AND period = '{}'"
CHANGE = """
    SELECT SUM(CASE fiscal_year WHEN 2026 THEN amount ELSE -amount END)
    FROM payments WHERE fiscal_year IN (2014, 2026)
"""
PROVIDERS = " AND subcategory = 'Direct Payments to Providers'"
CARE = "Grants, Benefits & Client Services"
PAID = "SELECT SUM(amount) FROM payments WHERE vendor IN {} AND fiscal_year = ?"
SUM = "SELECT SUM(value) FROM figures WHERE measure_id = ? AND period = ?"
# The text says "about", so the count is rounded here: 4 for tens of thousands, 5 for hundreds of thousands.
ROUNDED = "SELECT ROUND(SUM(value) / 1e{0}) * 1e{0} FROM figures WHERE measure_id = ? AND period = ?"
# What inflation and population growth would have added to the FY2014 total.
KEEP_UP = """
    SELECT t.value * (p2.value / p1.value * n2.value / n1.value - 1)
    FROM figures t, figures p1, figures p2, figures n1, figures n2
    WHERE t.measure_id = 'wa/payments/state_payments_total' AND t.category = '' AND t.period = 'FY2014'
      AND p1.measure_id = 'wa/about-income-and-inflation/cpi_us' AND p1.category = '' AND p1.period = 'FY2014'
      AND p2.measure_id = 'wa/about-income-and-inflation/cpi_us' AND p2.category = '' AND p2.period = 'FY2026'
      AND n1.government_id = 'wa' AND n1.measure_id = 'wa/about-population/population' AND n1.category = '' AND n1.period = '2014'
      AND n2.government_id = 'wa' AND n2.measure_id = 'wa/about-population/population' AND n2.category = '' AND n2.period = '2026'
"""


def build(db: Database) -> PageData:
    def marks(names):
        return ", ".join("?" * len(names))

    def paid(sql, *params, unit="usd", period="July 2025 to June 2026", source="wa/payments", **more) -> Figure:
        return db.figure(sql, *params, unit=unit, period=period, source_id=source, **more)

    def plans(sql, *params, period="January to December 2025", unit="usd", **more) -> Figure:
        return db.figure(sql, *params, unit=unit, period=period, source_id="wa/spending-health-plans", **more)

    def care(sql, *params, unit="usd", **more) -> Figure:
        return db.figure(sql, *params, unit=unit, period="July 2025 to June 2026", source_id="wa/spending-home-care", **more)

    share = f"SELECT 100.0 * ({GROUPED}) / ({TOTAL.format('FY2026')})"
    of_premiums = "SELECT 100.0 * (SELECT SUM(value) FROM figures WHERE measure_id = 'wa/spending-health-plans/plan_claims' AND period = ?) / (SELECT SUM(value) FROM figures WHERE measure_id = 'wa/spending-health-plans/plan_wa_premiums' AND period = ?)"
    figures = {
        "molina": paid(FIGURE, "wa/payments/state_payments_vendor", MOLINA, "FY2026"),
        "share": paid(share.format("?"), MOLINA, unit="percent"),
        "plans": paid(GROUPED.format(marks(PLANS)), *PLANS),
        "plans_cents": paid(share.format(marks(PLANS)), *PLANS, unit="count"),
        "total": paid(TOTAL.format("FY2026")),
        "total_then": paid(TOTAL.format("FY2014"), period="July 2013 to June 2014"),
        "increase": paid(f"SELECT ({TOTAL.format('FY2026')}) - ({TOTAL.format('FY2014')})", period="FY2014 to FY2026"),
        "explained": paid(KEEP_UP, period="FY2014 to FY2026", source="wa/about-income-and-inflation", status="provisional"),
        "inflation": paid("SELECT 100.0 * (b.value / a.value - 1) FROM figures a, figures b WHERE a.measure_id = 'wa/about-income-and-inflation/cpi_us' AND b.measure_id = 'wa/about-income-and-inflation/cpi_us' "
                          "AND a.category = '' AND b.category = '' AND a.period = 'FY2014' AND b.period = 'FY2026'",
                          unit="percent", period="FY2014 to FY2026", source="wa/about-income-and-inflation", status="provisional"),
        "providers_more": paid(CHANGE + PROVIDERS, period="FY2014 to FY2026"),
        "plans_more": paid(CHANGE + f" AND vendor IN {PLAN_NAMES}", period="FY2014 to FY2026"),
        "plans_then": paid(PAID.format(PLAN_NAMES), 2014, period="July 2013 to June 2014"),
        "plans_keep_up": paid(f"SELECT ({PAID.format(PLAN_NAMES)}) * (SELECT b.value / a.value FROM figures a, figures b WHERE a.measure_id = 'wa/about-income-and-inflation/cpi_us' AND b.measure_id = 'wa/about-income-and-inflation/cpi_us' "
                              f"AND a.category = '' AND b.category = '' AND a.period = 'FY2014' AND b.period = 'FY2026') * ({SUM}) / ({SUM})",
                              2014, "wa/spending-health-plans/plan_members", "2026", "wa/spending-health-plans/plan_members", "2014", status="provisional"),
        "people_up": db.figure("SELECT 100.0 * (b.value / a.value - 1) FROM figures a, figures b WHERE a.government_id = 'wa' AND b.government_id = 'wa' AND a.measure_id = 'wa/about-population/population' "
                               "AND b.measure_id = 'wa/about-population/population' AND a.category = '' AND b.category = '' AND a.period = '2014' AND b.period = '2026'",
                               unit="percent", period="April 2014 to April 2026", source_id="wa/about-population"),
        "state_cents": db.figure("SELECT 100.0 * a.value / b.value FROM figures a, figures b WHERE a.measure_id = 'wa/budget-operating/operating_outlook_revised_agency' AND b.measure_id = 'wa/budget-operating/operating_total_revised_agency' "
                                 "AND a.category = 'Washington State Health Care Authority' AND b.category = a.category AND a.period = '2025-27' AND b.period = '2025-27'",
                                 unit="count", period="July 2025 to June 2027", source_id="wa/budget-operating"),
        # What the insurers kept
        "molina_loss": plans("SELECT -value FROM figures WHERE measure_id = 'wa/spending-health-plans/plan_profit' AND category = 'Molina Healthcare' AND period = '2025'"),
        "molina_profit": plans(FIGURE, "wa/spending-health-plans/plan_profit", "Molina Healthcare", "2024", period="January to December 2024"),
        "claims_cents": plans(of_premiums, "2025", "2025", unit="count"),
        "claims_before": plans(of_premiums, "2021", "2021", unit="count", period="January to December 2021"),
        "other_cents": plans("SELECT 100 - ROUND((" + of_premiums + "))", "2025", "2025", unit="count"),
        "loss": plans("SELECT -SUM(value) FROM figures WHERE measure_id = 'wa/spending-health-plans/plan_profit' AND period = '2025'"),
        "four_years": plans("SELECT SUM(value) FROM figures WHERE measure_id = 'wa/spending-health-plans/plan_profit' AND period < '2025'", period="2021 to 2024"),
        "minimum": plans(FIGURE, "wa/spending-health-plans/plan_minimum", "", "2024", unit="count", period="2024"),
        "five_years": plans("SELECT SUM(value) FROM figures WHERE measure_id = 'wa/spending-health-plans/plan_profit'", period="2021 to 2025"),
        "members_then": plans(ROUNDED.format(4), "wa/spending-health-plans/plan_members", "2014", unit="count", period="January 2014"),
        "members_now": plans(ROUNDED.format(5), "wa/spending-health-plans/plan_members", "2026", unit="count", period="January 2026"),
        "members_up": plans(f"SELECT 100.0 * (({SUM}) / ({SUM}) - 1)", "wa/spending-health-plans/plan_members", "2026", "wa/spending-health-plans/plan_members", "2014", unit="percent", period="January 2014 to January 2026"),
        "hospital_money": plans(FIGURE, "wa/spending-health-plans/plan_hospital_money", "", "2025"),
        "care_low": plans("SELECT MIN(value) FROM figures WHERE measure_id = 'wa/spending-health-plans/plan_care_share'", unit="count", period="January to December 2024"),
        "care_high": plans("SELECT MAX(value) FROM figures WHERE measure_id = 'wa/spending-health-plans/plan_care_share'", unit="count", period="January to December 2024"),
        "rated": plans(FIGURE, "wa/spending-health-plans/plan_survey", "Rated their plan highly", "2025", unit="percent", period="2025"),
        "rated_us": plans(FIGURE, "wa/spending-health-plans/plan_survey_us", "Rated their plan highly", "2025", unit="percent", period="2024"),
        "needed": plans(FIGURE, "wa/spending-health-plans/plan_survey", "Usually or always got the care they needed", "2025", unit="percent", period="2025"),
        "needed_us": plans(FIGURE, "wa/spending-health-plans/plan_survey_us", "Usually or always got the care they needed", "2025", unit="percent", period="2024"),
        # Home care
        "caregivers": paid(FIGURE, "wa/payments/state_payments_vendor", CARE_COMPANY, "FY2026"),
        "care_cents": care("SELECT 100.0 * a.value / (a.value + b.value) FROM figures a, figures b WHERE a.measure_id = 'wa/spending-home-care/home_care_labor_rate' "
                           "AND b.measure_id = 'wa/spending-home-care/home_care_admin_rate' AND a.period = 'FY2026' AND b.period = 'FY2026'", unit="count"),
        "hour": care("SELECT SUM(value) FROM figures WHERE measure_id IN ('wa/spending-home-care/home_care_labor_rate', 'wa/spending-home-care/home_care_admin_rate') AND period = 'FY2026'"),
        "wage_low": care(FIGURE, "wa/spending-home-care/home_care_wage", "Lowest", "FY2026"),
        "wage_high": care(FIGURE, "wa/spending-home-care/home_care_wage", "Highest", "FY2026"),
        "home_month": care(FIGURE, "wa/spending-home-care/long_term_care_month", "Individual providers", "FY2026", status="provisional"),
        "nursing_month": care(FIGURE, "wa/spending-home-care/long_term_care_month", "Nursing homes", "FY2026", status="provisional"),
        "old_company": paid(PAID.format(OLD), 2021, period="July 2020 to June 2021"),
        "others_fell": paid("SELECT SUM(CASE fiscal_year WHEN 2016 THEN amount ELSE -amount END) FROM payments WHERE agency_code = '300' "
                            "AND subcategory = 'Direct Payments to Providers' AND vendor <> 'PUBLIC PARTNERSHIPS LLC' AND fiscal_year IN (2016, 2017)",
                            period="FY2016 to FY2017"),
        "payroll_2017": paid(PAID.format(OLD), 2017, period="July 2016 to June 2017"),
        # The rest of the top ten
        "consultant": paid(FIGURE, "wa/payments/state_payments_vendor", CONSULTANT, "FY2026"),
        "consultant_health": paid("SELECT SUM(amount) FROM payments WHERE vendor = 'PUBLIC CONSULTING GROUP INC' AND agency_code = '107' AND fiscal_year = 2026"),
        "first_deal": db.figure(FIGURE, "wa/payments-contracts/payment_agent_contract", "First agreement", "2017", unit="usd", period="May 2017", source_id="wa/payments-contracts"),
        "added_deal": db.figure(FIGURE, "wa/payments-contracts/payment_agent_contract", "Added for payments and costs", "2017", unit="usd", period="August 2017", source_id="wa/payments-contracts"),
        "clark": paid(FIGURE, "wa/payments/state_payments_vendor", CLARK, "FY2026"),
        "clark_hospital": paid(FIGURE, "wa/payments/state_payments_vendor", CLARK_GROUP, "FY2026"),
        "skanska": paid(FIGURE, "wa/payments/state_payments_vendor", SKANSKA, "FY2026"),
        "children": paid(FIGURE, "wa/payments/state_payments_agency", "Children, Youth, and Families", "FY2026"),
    }
    figure = {k: f.value for k, f in figures.items()}

    # Stop the build when a sentence would stop being true.
    leaders = db.rows("""
        SELECT period, category, MAX(value) FROM figures
        WHERE measure_id = 'wa/payments/state_payments_vendor' AND status = 'final' GROUP BY period
    """)
    top = db.rows("""
        SELECT category, value FROM figures
        WHERE measure_id = 'wa/payments/state_payments_vendor' AND period = 'FY2026' ORDER BY value DESC LIMIT 10
    """)
    names = [row["category"] for row in top]
    profits = {r["period"]: r["v"] for r in db.rows("SELECT period, SUM(value) v FROM figures WHERE measure_id = 'wa/spending-health-plans/plan_profit' GROUP BY period ORDER BY period")}
    premiums = db.value("SELECT SUM(value) FROM figures WHERE measure_id = 'wa/spending-health-plans/plan_premiums'")
    lost = db.value("SELECT COUNT(*) FROM figures WHERE measure_id = 'wa/spending-health-plans/plan_profit' AND period = '2025' AND value < 0")
    molina_members = db.value("SELECT 1.0 * SUM(CASE category WHEN 'Molina Healthcare' THEN value END) / SUM(value) FROM figures WHERE measure_id = 'wa/spending-health-plans/plan_members' AND period = '2026'")
    grouped = {name: db.value(FIGURE, "wa/payments/state_payments_vendor", name, "FY2026") for name in (CARE_COMPANY, *PLANS)}
    truths = {
        "Molina led every full year": len(leaders) == 13 and {row["category"] for row in leaders} == {MOLINA},
        "the insurers and the home care company are the six largest": set(names[:6]) == {*PLANS, CARE_COMPANY},
        "the rest of the top ten is King County, the consultant and builders": set(names[6:]) == {"King County", CONSULTANT, CLARK, SKANSKA},
        "the five made less every year and lost money only in 2025": list(profits.values()) == sorted(profits.values(), reverse=True) and [y for y, v in profits.items() if v < 0] == ["2025"],
        "four of the five lost money in 2025": lost == 4,
        "profit over five years was under 1 cent of each premium dollar": 0 < figure["five_years"] / premiums < 0.01,
        "Molina has close to half the members": 0.45 < molina_members < 0.5,
        "every insurer was above the state's minimum": figure["care_low"] > figure["minimum"],
        "the raw spellings match the grouped names": abs(sum(grouped[p] for p in PLANS) - db.value(PAID.format(PLAN_NAMES), 2026)) < 1
                                                     and abs(grouped[CARE_COMPANY] - db.value(PAID.format(NEW), 2026)) < 1,
        "inflation and population explain well under half": figure["explained"] < 0.45 * figure["increase"],
        "in 2024 Molina made money and two others lost it": figure["molina_profit"] > 0 and db.value("SELECT COUNT(*) FROM figures WHERE measure_id = 'wa/spending-health-plans/plan_profit' AND period = '2024' AND value < 0") == 2 and profits["2024"] < 10e6,
        "care took most of the increase": 0.6 < figure["providers_more"] / figure["increase"] < 0.8,
        "Commerce is nearly half of the increase in other grants": 0.44 < db.value(CHANGE + " AND category = ? AND subcategory <> 'Direct Payments to Providers' AND agency LIKE '%Commerce%'", CARE)
                                                                   / db.value(CHANGE + " AND category = ? AND subcategory <> 'Direct Payments to Providers'", CARE) < 0.5,
        "the plans grew much faster than the population": figure["members_up"] > 3 * figure["people_up"],
        "nursing homes cost more than twice as much a month": figure["nursing_month"] > 2 * figure["home_month"],
        "the builders were paid for highways and one hospital": db.value("SELECT SUM(amount) FROM payments WHERE fiscal_year = 2026 AND agency_code = '405' AND vendor IN ('CLARK CONSTRUCTION LLC', 'SKANSKA USA CIVIL WEST CA DIST')") > 0.99 * (figure["clark"] + figure["skanska"])
                                                                and db.value("SELECT SUM(amount) FROM payments WHERE fiscal_year = 2026 AND agency_code = '300' AND vendor = 'CLARK CONSTRUCTION GROUP LLC'") > 0.99 * figure["clark_hospital"],
        "nearly all of the consultant's money is from the health agency": figure["consultant_health"] > 0.98 * figure["consultant"],
    }
    broken = [text for text, holds in truths.items() if not holds]
    if broken:
        raise AnswerError("no longer true: " + "; ".join(broken))

    both = db.value(CHANGE + f" AND vendor IN {PLAN_NAMES}" + PROVIDERS)
    payroll = db.value(CHANGE + f" AND (vendor IN {NEW} OR vendor IN {OLD})" + PROVIDERS)
    steps = [
        ("Year ending June 2014", figure["total_then"]),
        ("More to the five Apple Health insurers", both),
        ("More to home care payroll companies", payroll),
        ("More to other care providers", db.value(CHANGE + PROVIDERS) - both - payroll),
        ("More for other grants, such as for housing",
         db.value(CHANGE + " AND category = ? AND subcategory <> 'Direct Payments to Providers'", CARE)),
        ("More for goods and services", db.value(CHANGE + " AND category = 'Goods and Services'")),
        ("More for construction, land and equipment", db.value(CHANGE + " AND category = 'Capital Outlays'")),
        ("More for everything else", db.value(CHANGE + " AND category NOT IN (?, 'Goods and Services', 'Capital Outlays')", CARE)),
        ("Year ending June 2026", figure["total"]),
    ]
    if abs(sum(value for _, value in steps[:-1]) - steps[-1][1]) > 1:
        raise AnswerError("the steps do not add up to the FY2026 total")

    def line(spellings: str, end: int = 2026) -> list[Point]:
        rows = db.rows(f"SELECT fiscal_year, SUM(amount) AS amount FROM payments WHERE vendor IN {spellings} "
                       f"AND fiscal_year BETWEEN 2016 AND {end} GROUP BY fiscal_year ORDER BY fiscal_year")
        return [Point(str(row["fiscal_year"]), row["amount"]) for row in rows]

    each = db.rows("SELECT category, value FROM figures WHERE measure_id = 'wa/spending-health-plans/plan_profit' AND period = '2025' ORDER BY value DESC")
    spent = {r["category"]: r["cents"] for r in db.rows(
        "SELECT c.category, 100.0 * c.value / p.value cents FROM figures c JOIN figures p ON p.category = c.category AND p.period = c.period "
        "WHERE c.measure_id = 'wa/spending-health-plans/plan_claims' AND p.measure_id = 'wa/spending-health-plans/plan_wa_premiums' AND c.period = '2025'")}
    return PageData(
        topic="payments",
        figures=figures,
        charts={
            "top": Chart(
                "bars", "The ten largest recipients, July 2025 to June 2026", "usd",
                [Series("Payments", [
                    Point(row["category"], row["value"], highlight=row["category"] == MOLINA,
                          sub="health insurer" if row["category"] in PLANS else "") for row in top
                ])],
                ["wa/payments"],
                note="Names are as the state lists them. We added up different spellings of the same name.",
            ),
            "profit": Chart(
                "columns", "Profit or loss of the five insurers together, each year", "usd",
                [Series("Profit or loss", [Point(y, v, highlight=y == "2025") for y, v in profits.items()])],
                ["wa/spending-health-plans"],
                note="After taxes. January to December of each year. It includes other insurance these companies sell.",
            ),
            "each": Chart(
                "bars", "Profit or loss of each insurer in 2025", "usd",
                [Series("Profit or loss", [
                    Point(r["category"], r["value"], highlight=r["category"] == "Molina Healthcare",
                          sub=f"{spent[r['category']]:.0f} cents of each dollar went to care") for r in each
                ])],
                ["wa/spending-health-plans"],
            ),
            "switch": Chart(
                "lines", "One home care company replaced another", "usd",
                [Series("Public Partnerships", line(OLD, 2023)), Series("Consumer Direct Care Network", line(NEW))],
                ["wa/payments"], lead="Consumer Direct Care Network",
                noun="Year ending in June", note="Not adjusted for inflation. Years end in June.",
            ),
            "steps": Chart(
                "steps", "How yearly payments grew from {total_then} to {total}, and who got the increase", "usd",
                [Series("Payments", [Point(label, value, highlight="five" in label, note="Total" if label.startswith("Year") else "") for label, value in steps])],
                ["wa/payments"],
                note="Each middle bar is how much more was paid in the last year than in the first, not the whole amount. Nearly half of the increase in other grants is from the Commerce Department, which pays for things like housing. Not adjusted for inflation.",
            ),
        },
    )
