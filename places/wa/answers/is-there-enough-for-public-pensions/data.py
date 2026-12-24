"""Whether public pension plans hold enough, who is paid, who pays, and what the laws of 2025 and 2026 change.

"Set aside" is a plan's investments on June 30 divided by the cost today of the pensions already earned, from the
retirement department's annual report. The State Actuary spreads gains and losses over several years, so its shares for
the same day differ. Never mix the two. Every plan covers workers of cities, counties and schools as well as the state,
so no total here is the state's own bill. One plan can't use another's money, so a total can hide a plan that is short.
"""

from engine.answers import PageData, AnswerError, Chart, Database, Point, Series

ONE = "SELECT value FROM figures WHERE government_id = 'wa' AND measure_id = ? AND category = ? AND period = ?"
SHARE = f"SELECT 100.0 * ({ONE}) / ({ONE})"
SHARES = """
    SELECT h.category AS plan, h.period, 100.0 * h.value / p.value AS cents FROM figures h
    JOIN figures p ON p.measure_id = ? AND p.category = h.category AND p.period = h.period
    WHERE h.measure_id = 'wa/taxes-pensions/pension_held' AND h.category <> ''
"""
PERS1, TRS1 = "Public employees (PERS) Plan 1", "Teachers (TRS) Plan 1"
LEOFF1 = "Law enforcement officers and firefighters (LEOFF) Plan 1"
# The same names as on the page about state debt.
PLANS = {
    LEOFF1: "Police and firefighters, old plan",
    "Law enforcement officers and firefighters (LEOFF) Plan 2": "Police and firefighters",
    "Public employees (PERS) Plan 2/3": "Public employees",
    "Public safety employees (PSERS) Plan 2": "Prison and other public safety officers",
    "Teachers (TRS) Plan 2/3": "Teachers",
    "School employees (SERS) Plan 2/3": "School staff other than teachers",
    "State Patrol (WSPRS) Plan 1/2": "State troopers",
    PERS1: "Public employees, old plan",
    TRS1: "Teachers, old plan",
}
SIZES = ["$1,000 or less", "$1,001 to $2,000", "$2,001 to $3,000", "$3,001 to $4,000", "Over $4,000"]
CAREERS = ["5 to 10 years", "11 to 15 years", "16 to 20 years", "21 to 25 years", "26 to 30 years", "31 years or more"]
JUNE, YEAR, LAST = "June 30, 2026", "July 2025 to June 2026", "June 30, 2025"
STATE, COMPARED = "wa/taxes-pensions", "wa/taxes-city-pensions"


def build(db: Database) -> PageData:
    def one(measure, category="", period="FY2026", when=JUNE, unit="usd", source=STATE, **extra):
        return db.figure(ONE, measure, category, period, unit=unit, period=when, source_id=source, **extra)

    def cents(plan, period="FY2026", when=JUNE):
        return db.figure(SHARE, "wa/taxes-pensions/pension_held", plan, period, "wa/taxes-pensions/pension_promised", plan, period, unit="count", period=when, source_id=STATE)

    now = {PLANS[r["plan"]]: r["cents"] for r in db.rows(SHARES + " AND h.period = 'FY2026'", "wa/taxes-pensions/pension_promised")}
    lower = {PLANS[r["plan"]]: r["cents"] for r in db.rows(SHARES + " AND h.period = 'FY2026'", "wa/taxes-pensions/pension_promised_if_lower")}
    short_if_lower = {plan: value for plan, value in lower.items() if value < 100}
    pick = f"""SELECT {{}}(100.0 * h.value / p.value) FROM figures h JOIN figures p ON p.measure_id = 'wa/taxes-pensions/pension_promised_if_lower' AND p.category = h.category
        AND p.period = h.period WHERE h.measure_id = 'wa/taxes-pensions/pension_held' AND h.period = 'FY2026' AND h.category <> ?"""

    figures = {
        "pers1": cents(PERS1), "trs1": cents(TRS1), "leoff1": cents(LEOFF1),
        # Who gets one, and how much.
        "paid_people": one("wa/taxes-pensions/pension_people", "Paid a pension", unit="count"),
        "working": one("wa/taxes-pensions/pension_people", "Working", unit="count"),
        "old_workers": one("wa/taxes-pensions/pension_people", "Working, in the old plans for teachers and public employees", unit="count"),
        "average": one("wa/taxes-pensions/pension_average", period="FY2025", when=LAST, exact=True),
        "over": one("wa/taxes-pensions/pension_recipients_by_size", SIZES[-1], "FY2025", LAST, "count"),
        "police": one("wa/taxes-pensions/pension_over_4000_police_fire", "", "FY2025", LAST, "count"),
        # Who pays.
        "from_investments": one("wa/taxes-pensions/pension_income_from_investments", "", "FY2025", "2005 to 2025", "count"),
        "employers": one("wa/taxes-pensions/pension_yearly_money", "Employers", when=YEAR),
        "workers": one("wa/taxes-pensions/pension_yearly_money", "Workers", when=YEAR),
        "state_extra": one("wa/taxes-pensions/pension_yearly_money", "The state's extra share", when=YEAR),
        "paid_out": one("wa/taxes-pensions/pension_yearly_money", "Pensions paid", when=YEAR),
        # The two old plans.
        "gap_1990": one("wa/taxes-pensions/pension_old_plans_gap", "Short in 1990", "FY2009", "June 30, 1990"),
        "pers1_then": cents(PERS1, "FY2017", "June 30, 2017"), "trs1_then": cents(TRS1, "FY2017", "June 30, 2017"),
        "missing": db.figure(f"SELECT ({ONE}) + ({ONE}) - ({ONE}) - ({ONE})", "wa/taxes-pensions/pension_promised", PERS1, "FY2026", "wa/taxes-pensions/pension_promised", TRS1, "FY2026",
                             "wa/taxes-pensions/pension_held", PERS1, "FY2026", "wa/taxes-pensions/pension_held", TRS1, "FY2026", unit="usd", period=JUNE, source_id=STATE),
        "pers1_actuary": one("wa/taxes-pensions/pension_actuary_share", PERS1, "FY2025", LAST, "count"), "trs1_actuary": one("wa/taxes-pensions/pension_actuary_share", TRS1, "FY2025", LAST, "count"),
        "pers1_last": cents(PERS1, "FY2025", LAST), "trs1_last": cents(TRS1, "FY2025", LAST),
        "gap_last": db.figure(f"SELECT ({ONE}) + ({ONE}) - ({ONE}) - ({ONE})", "wa/taxes-pensions/pension_promised", PERS1, "FY2025", "wa/taxes-pensions/pension_promised", TRS1, "FY2025",
                              "wa/taxes-pensions/pension_held", PERS1, "FY2025", "wa/taxes-pensions/pension_held", TRS1, "FY2025", unit="usd", period=LAST, source_id=STATE),
        "paper": one("wa/taxes-pensions/pension_old_plans_changed", "Less, because assumptions changed", when=YEAR),
        # If investments do badly.
        "twenty": one("wa/taxes-pensions/pension_return", "20 years", when="July 2006 to June 2026", unit="percent", exact=True),
        "low_least": db.figure(pick.format("MIN"), LEOFF1, unit="count", period=JUNE, source_id=STATE),
        "low_most": db.figure(pick.format("MAX"), LEOFF1, unit="count", period=JUNE, source_id=STATE),
        "crash": db.figure(f"SELECT -({ONE})", "wa/taxes-pensions/pension_return_yearly", "", "FY2009", unit="percent", period="July 2008 to June 2009", source_id=STATE),
        "boom": one("wa/taxes-pensions/pension_return_yearly", "", "FY2021", "July 2020 to June 2021", "percent"),
        "chance_low": one("wa/taxes-pensions/pension_extra_payments_chance", "Low", "FY2039", "July 2029 to June 2039", "percent"),
        "chance_high": one("wa/taxes-pensions/pension_extra_payments_chance", "High", "FY2039", "July 2029 to June 2039", "percent"),
        # The two laws.
        "saves": one("wa/taxes-pensions/pension_law_2025_savings", "The state's general fund", "2025-27", "July 2025 to June 2027"),
        "moved": one("wa/taxes-pensions/pension_old_police_fire_moved", "Best estimate", "FY2029", "June 30, 2029"),
        "moved_low": one("wa/taxes-pensions/pension_old_police_fire_moved", "If investments earn 5 points less a year", "FY2029", "June 30, 2029"),
        "moved_high": one("wa/taxes-pensions/pension_old_police_fire_moved", "If investments earn 5 points more a year", "FY2029", "June 30, 2029"),
        "old_police_people": one("wa/taxes-pensions/pension_people", "Paid by the old police and firefighter plan", unit="count"),
        "later_cost": one("wa/taxes-pensions/pension_pause_later_cost", "", "FY2040", "July 2025 to June 2040"),
        "risk_before": one("wa/taxes-pensions/pension_old_police_fire_risk", "Without the 2026 law", "FY2045", "2026 to 2045", "percent"),
        "risk_after": one("wa/taxes-pensions/pension_old_police_fire_risk", "With the 2026 law", "FY2045", "2026 to 2045", "percent"),
        "rainy": one("wa/taxes-pensions/pension_surplus_to_rainy_day", "In the governor's plan, December 2026", "FY2029", "June 2029", status="proposed"),
        # Others.
        "private": one("wa/taxes-city-pensions/pension_offered", "Private employers", "2026", "March 2026", "percent", COMPARED),
        "public": one("wa/taxes-city-pensions/pension_offered", "State and local governments", "2026", "March 2026", "percent", COMPARED),
        "seattle": one("wa/taxes-city-pensions/pension_city_share", "Seattle", "2024", "December 31, 2024", "count", COMPARED),
        "spokane": one("wa/taxes-city-pensions/pension_city_share", "Spokane", "2024", "December 31, 2024", "count", COMPARED),
        "tacoma": one("wa/taxes-city-pensions/pension_city_share", "Tacoma", "2024", "December 31, 2024", "count", COMPARED),
    }
    f = {k: v.value for k, v in figures.items()}

    # The words lean on these facts, so stop if one changes.
    if len(now) != 9 or {plan for plan, value in now.items() if value < 100} != {PLANS[PERS1], PLANS[TRS1]}:
        raise AnswerError("seven of the nine plans no longer hold a full dollar, or other plans are short")
    if len(short_if_lower) != 8 or PLANS[LEOFF1] in short_if_lower:
        raise AnswerError("one point less a year no longer leaves eight of the nine plans short")
    if not 1.9 < f["leoff1"] / 100 < 2:
        raise AnswerError("the old police and firefighter plan no longer holds nearly twice what it promised")
    everyone = db.value(ONE, "wa/taxes-pensions/pension_recipients_by_size", "", "FY2025")
    if not 0.16 < f["over"] / everyone < 0.174 or not 0.25 < db.value(ONE, "wa/taxes-pensions/pension_recipients_by_size", SIZES[0], "FY2025") / everyone < 0.3 or not 0.33 < f["police"] / f["over"] < 0.38:
        raise AnswerError("one in six over $4,000, more than a quarter under $1,000, or about a third police and fire is no longer true")
    rates = {(r["category"], r["period"]): r["value"] for r in db.rows("SELECT category, period, value FROM figures WHERE measure_id = 'wa/taxes-pensions/pension_rate_employers'")}
    if any(rates[who, "FY2026"] > 0.5 * rates[who, "FY2021"] for who in ("Public employees", "Teachers")):
        raise AnswerError("what employers pay has no longer fallen by more than half since 2021")
    if not f["employers"] + f["workers"] < f["paid_out"] or db.value(ONE, "wa/taxes-pensions/pension_held", "", "FY2026") <= db.value(ONE, "wa/taxes-pensions/pension_held", "", "FY2025"):
        raise AnswerError("investments no longer covered the difference between payments in and pensions out")
    added = sum(db.value(ONE, "wa/taxes-pensions/pension_old_plans_gap", part, "FY2009") for part in ("Payments too small", "Benefits raised for past work"))
    if not 0.5 * added < f["gap_1990"] + added - db.value(ONE, "wa/taxes-pensions/pension_old_plans_gap", "Short in 2009", "FY2009") < added:
        raise AnswerError("good years for investments no longer made up for most, but not all, of what widened the gap from 1990 to 2009")
    assumed = db.value(ONE, "wa/taxes-pensions/pension_return_assumed", "", "FY2026")
    if assumed != 7.25 or not f["twenty"] > assumed:
        raise AnswerError("the plans no longer count on 7.25% a year, or investments did not beat that over 20 years")
    paid_in = {who: db.value(ONE, "wa/taxes-pensions/pension_old_police_fire_paid_in", who, "FY2000") for who in ("The state", "Employers", "Workers")}
    if not 0.75 < paid_in["The state"] / sum(paid_in.values()) < 0.8:
        raise AnswerError("the state no longer paid about three quarters of the money put into the old police and firefighter plan")

    # On paper only: how much of the last year's improvement came from new assumptions.
    if not 1 / 3 < f["paper"] / (f["gap_last"] - f["missing"]) < 0.42:
        raise AnswerError("new assumptions no longer explain a little more than a third of the last year's improvement")

    over_time = db.rows(SHARES + " ORDER BY h.period", "wa/taxes-pensions/pension_promised")
    earned = db.rows("SELECT period, value FROM figures WHERE measure_id = 'wa/taxes-pensions/pension_return_yearly' AND period >= 'FY2007' ORDER BY period")
    if len(earned) != 20:
        raise AnswerError("a year of returns is missing")

    def line(plan, name):
        return Series(name, [Point(r["period"][2:], r["cents"], highlight=r["period"] in ("FY2017", "FY2026")) for r in over_time if r["plan"] == plan])

    def rate(category, name):
        return Series(name, [Point(p[2:], v, highlight=who == "Public employees" and p in ("FY2021", "FY2026")) for (who, p), v in sorted(rates.items()) if who == category])

    charts = {
        "plans": Chart(
            "bars", "Cents set aside for every dollar of pensions earned so far, June 2026", "count",
            [Series("Set aside", [Point(plan, value, highlight=value < 100) for plan, value in sorted(now.items(), key=lambda p: -p[1])])], [STATE],
            ref={"value": 100, "label": "a full dollar"},
            note="At an assumed return of 7.25% a year. Two tiny plans for judges are left out."),
        "careers": Chart(
            "bars", "First monthly pension of state, city and county workers who retired between July 2024 and June 2025, by years worked", "usd",
            [Series("Monthly pension", [Point(years, db.value(ONE, "wa/taxes-pensions/pension_new_monthly", years, "FY2025"), highlight=years == CAREERS[-1]) for years in CAREERS])], [STATE],
            note="Averages before taxes, for the plan that most state, city and county workers are in."),
        "sizes": Chart(
            "bars", "How many people get a pension of each size, by month, June 2025", "count",
            [Series("People", [Point(size, db.value(ONE, "wa/taxes-pensions/pension_recipients_by_size", size, "FY2025"), highlight=size == SIZES[-1]) for size in SIZES])], [STATE],
            note="All plans but two tiny ones for judges. Includes widows, widowers and other survivors."),
        "rates": Chart(
            "lines", "What employers pay into pensions, as a share of workers' pay", "percent",
            [rate("Teachers", "Teachers"), rate("Public employees", "Public employees")], [STATE], noun="June", lead="Public employees",
            note="Public employees are state, city and county workers. Includes the extra payments for the two old plans, and a small charge that pays the staff who run all the plans."),
        "caught_up": Chart(
            "lines", "Cents set aside for every dollar of pensions earned so far, the two old plans", "count",
            [line(TRS1, "Teachers, old plan"), line(PERS1, "Public employees, old plan")], [STATE], noun="June", lead="Public employees, old plan"),
        "returns": Chart(
            "columns", "What the plans' shared investment fund earned each year", "percent",
            [Series("Earned", [Point(r["period"][2:], r["value"], highlight=r["period"] == "FY2009") for r in earned])], [STATE], noun="Year ending in June",
            ref={"value": assumed, "label": "about what the plans count on"}),
    }
    return PageData(topic="state", figures=figures, charts=charts)
