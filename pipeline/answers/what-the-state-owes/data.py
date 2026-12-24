"""What the state owes, what it built, whether that is a lot, and what the total leaves out.

"What the state owes" is all debt of the state itself in its annual report: bonds, leases and similar contracts, with bond
premiums. Pensions, retiree health care and claims are promises, not borrowed money, so they are never added to it. The
Treasurer and the Census Bureau each count debt in their own way. Compare those numbers only with each other. Years are
labeled by the June they end in. The limit is certified each December on the debt of the June before, so the figure
labeled FY2026 describes June 2025.
"""

from statistics import median

from answers import PageData, AnswerError, Chart, Database, Point, Series

ONE = "SELECT value FROM figures WHERE government_id = 'wa' AND measure_id = ? AND category = ? AND period = ?"
OVER_TIME = "SELECT period, value FROM figures WHERE government_id = 'wa' AND measure_id = ? AND category = '' AND period BETWEEN 'FY2008' AND 'FY2026' ORDER BY period"
# How much inflation and population growth together multiply an amount between two years.
KEEP_UP = f"(({ONE}) / ({ONE})) * (({ONE}) / ({ONE}))"
STATES = "SELECT category AS name, value FROM figures WHERE government_id = 'wa' AND measure_id = ? AND category <> 'District of Columbia' ORDER BY value DESC"
RANK = """
    SELECT COUNT(*) FROM figures a JOIN figures b ON b.measure_id = a.measure_id AND b.period = a.period AND b.value >= a.value
    WHERE a.measure_id = ? AND a.category = 'Washington' AND b.category <> 'District of Columbia'
"""
MIDDLE = """
    SELECT AVG(value) FROM (SELECT value, ROW_NUMBER() OVER (ORDER BY value) AS place, COUNT(*) OVER () AS states FROM figures
    WHERE measure_id = ? AND category <> 'District of Columbia') WHERE place IN ((states + 1) / 2, (states + 2) / 2)
"""
# Cents of every bond dollar. The dollar amounts are approvals, so beside what is still owed they look like a sum that is wrong.
AREAS = """
    SELECT category AS name, 100.0 * SUM(value) / SUM(SUM(value)) OVER () AS value FROM figures
    WHERE measure_id = 'debt_bonds_approved' AND category <> '' GROUP BY category ORDER BY value DESC
"""
CAPITAL, ROADS = "Buildings, land and other projects", "Roads, bridges and ferries"
PERS1, TRS1 = "Public employees (PERS) Plan 1", "Teachers (TRS) Plan 1"
PLANS = {
    "Law enforcement officers and firefighters (LEOFF) Plan 1": "Police and firefighters, old plan",
    "Law enforcement officers and firefighters (LEOFF) Plan 2": "Police and firefighters",
    "Public employees (PERS) Plan 2/3": "Public employees",
    "Public safety employees (PSERS) Plan 2": "Prison and other public safety officers",
    "Teachers (TRS) Plan 2/3": "Teachers",
    PERS1: "Public employees, old plan",
    TRS1: "Teachers, old plan",
}
SMALL = "Small governments the survey estimated"


def keep_up(start, end):
    return ("cpi_us", "", end, "cpi_us", "", start, "population_april", "", end, "population_april", "", start)


def build(db: Database) -> PageData:
    report = {"unit": "usd", "source_id": "state_debt", "status": "final"}
    detail = {"unit": "usd", "source_id": "state_debt_detail", "status": "final"}
    census = {"unit": "usd", "source_id": "census_debt", "status": "final"}
    june, year = "June 30, 2026", "July 2025 to June 2026"

    def one(measure, category, period, when, **kind):
        return db.figure(ONE, measure, category, period, **{"period": when, **kind})

    figures = {
        "total": one("debt_total", "", "FY2026", june, **report),
        "person": one("debt_per_person", "", "FY2026", june, **report),
        "then": one("debt_total", "", "FY2008", "June 30, 2008", **report),
        "kept": db.figure(f"SELECT ({ONE}) * {KEEP_UP}", "debt_total", "", "FY2008", *keep_up("FY2008", "FY2026"),
                          **{**report, "source_id": "prices_and_incomes", "status": "provisional", "period": "2008 to 2026"}),
        "owed_2025": one("debt_total", "", "FY2025", "June 30, 2025", **report),
        "leases": one("debt_total", "Leases", "FY2022", "June 30, 2022", **report),
        # What it was for.
        "capital": one("debt_principal_by_use", CAPITAL, "FY2025", "June 30, 2025", **detail),
        "roads": one("debt_principal_by_use", ROADS, "FY2025", "June 30, 2025", **detail),
        "rest": db.figure(f"SELECT ({ONE}) - ({ONE}) - ({ONE})", "debt_total", "", "FY2025", "debt_principal_by_use", CAPITAL, "FY2025",
                          "debt_principal_by_use", ROADS, "FY2025", unit="usd", source_id="state_debt", status="final", period="June 30, 2025"),
        "treasurer": one("debt_principal_by_use", "", "FY2025", "June 30, 2025", **detail),
        "premiums": one("debt_premiums", "", "FY2026", june, **detail),
        "main": one("outlook_actual_spending", "", "FY2025", "July 2024 to June 2025", unit="usd", source_id="state_history", status="final"),
        # Other states.
        "wa_state": one("census_state_debt_per_person", "Washington", "FY2024", "2024", **census),
        "middle": db.figure(MIDDLE, "census_state_debt_per_person", period="2024", **census),
        "rank": db.figure(RANK, "census_state_debt_per_person", period="2024", **{**census, "unit": "count"}),
        # Against income, and last year.
        "share_now": one("debt_income_share", "", "FY2026", june, **{**report, "unit": "percent", "exact": True}),
        "share_then": one("debt_income_share", "", "FY2008", "June 30, 2008", **{**report, "unit": "percent", "exact": True}),
        "share_peak": one("debt_income_share", "", "FY2013", "June 30, 2013", **{**report, "unit": "percent", "exact": True}),
        "income": db.figure("SELECT value FROM figures WHERE government_id = 'wa' AND measure_id = 'personal_income' AND period = ?", "2025",
                            unit="usd", source_id="prices_and_incomes", status="final", period="2025"),
        "jump": db.figure(f"SELECT ({ONE}) - ({ONE})", "debt_total", "", "FY2026", "debt_total", "", "FY2025", **report, period=year),
        "last_round": one("debt_new_bonds", "June 2026", "FY2026", "June 2026", **detail),
        "waiting": one("debt_approved_not_borrowed", "", "FY2026", june, **detail),
        "paid_off": one("debt_payments", "Principal", "FY2026", year, **report),
        # What it costs.
        "payments": one("debt_payments", "", "FY2026", year, **report),
        "interest": one("debt_payments", "Interest", "FY2026", year, **report),
        "pay_then": one("debt_payments", "", "FY2008", "July 2007 to June 2008", **report),
        "main_pay": one("outlook_agency_spending", "Bond Retirement and Interest", "FY2025", "July 2024 to June 2025",
                        unit="usd", source_id="state_spending_detail", status="final"),
        "main_cents": db.figure(f"SELECT 100.0 * ({ONE}) / ({ONE})", "outlook_agency_spending", "Bond Retirement and Interest", "FY2025",
                                "outlook_actual_spending", "", "FY2025", unit="count", source_id="state_spending_detail", period="July 2024 to June 2025"),
        # The limit.
        "used": one("debt_used", "", "FY2026", "June 30, 2025", **{**report, "unit": "percent"}),
        "used_peak": one("debt_used", "", "FY2012", "2012", **{**report, "unit": "percent"}),
        # Other promises.
        "workers": one("injured_worker_raises_owed", "", "FY2026", june, **detail),
        "pers1": one("debt_pension", PERS1, "FY2025", "June 30, 2025", **{**report, "unit": "count"}),
        "trs1": one("debt_pension", TRS1, "FY2025", "June 30, 2025", **{**report, "unit": "count"}),
        "retiree": one("retiree_health_owed", "", "FY2025", "June 30, 2025", **detail),
        "claims": one("legal_claims_owed", "", "FY2026", june, **detail),
        "deficit": db.figure(f"SELECT ({ONE}) - ({ONE})", "outlook_actual_spending", "", "FY2025", "outlook_cash_revenue", "", "FY2025",
                             unit="usd", source_id="state_history", status="final", period="July 2024 to June 2025"),
        "go": one("debt_total", "General obligation bonds", "FY2026", june, **report),
        "guaranteed": one("school_bonds_guaranteed", "", "FY2025", "June 30, 2025", **detail),
        # Local governments.
        "local": one("census_local_debt", "Washington", "FY2024", "2024", **census),
        "state_census": one("census_state_debt", "Washington", "FY2024", "2024", **census),
        "seattle": one("census_largest_borrowers", "City of Seattle", "FY2024", "2024", **census),
        "sound": one("census_largest_borrowers", "Sound Transit", "FY2024", "2024", **census),
    }

    owed = {r["period"][2:]: r["value"] for r in db.rows(OVER_TIME, "debt_total")}
    share = {r["period"][2:]: r["value"] for r in db.rows(OVER_TIME, "debt_income_share")}
    used = {r["period"][2:]: r["value"] for r in db.rows(OVER_TIME, "debt_used")}
    paid = {r["period"][2:]: r["value"] for r in db.rows(OVER_TIME, "debt_payments")}
    years = [str(y) for y in range(2008, 2027)]

    def grew(series, start, end):
        return series[end] / series[start] / db.value(f"SELECT {KEEP_UP}", *keep_up(f"FY{start}", f"FY{end}"))

    # The words lean on these facts, so stop if one changes.
    if list(owed) != years or list(share) != years:
        raise AnswerError("a year is missing from the debt records")
    if not grew(owed, "2008", "2012") > 1.2 or any(grew(owed, str(y), "2025") >= 1 for y in range(2012, 2022)):
        raise AnswerError("debt no longer pulled ahead by 2012 and then lagged inflation and population until 2025")
    rises = {b: owed[b] - owed[a] for a, b in zip(years, years[1:])}
    if max(rises, key=rises.get) != "2026":
        raise AnswerError("2026 is no longer the largest yearly rise")
    if not 0.45 < figures["last_round"].value / figures["jump"].value < 0.55:
        raise AnswerError("without the June round, the jump would no longer be about half as big")
    if share["2013"] != max(share.values()) or not 0 < share["2008"] - share["2026"] < 0.6:
        raise AnswerError("against income, debt was not at its highest in 2013 or is no longer a little lower than in 2008")
    if max(used, key=used.get) != "2012" or not 60 < used["2026"] < 70:
        raise AnswerError("the share of the limit in use moved")
    if not 1.9 < paid["2026"] / paid["2008"] < 2.3 or not 1 < grew(paid, "2008", "2026") < 1.2:
        raise AnswerError("payments no longer about doubled, or inflation and population no longer explain most of it")
    if not 0.44 < figures["interest"].value / figures["payments"].value < 0.5:
        raise AnswerError("interest is no longer nearly half of the payments")
    if abs(figures["paid_off"].value + figures["interest"].value - figures["payments"].value) > 1:
        raise AnswerError("principal and interest do not add up to the payments")
    if db.rows("SELECT category FROM figures WHERE measure_id = 'debt_new_bonds' AND category <> '' ORDER BY category") != [
            {"category": c} for c in ("August 2025", "February 2026", "June 2026")]:
        raise AnswerError("the state no longer sold new bonds three times in the year ending June 2026")
    states = db.rows(STATES, "census_state_debt_per_person")
    if len(states) != 50 or abs(median(s["value"] for s in states) - figures["middle"].value) > 0.01 or figures["rank"].value != 16:
        raise AnswerError("Washington's place among the states moved")
    if db.value(RANK, "census_local_debt_per_person") != 5:
        raise AnswerError("local debt per resident is no longer the fifth highest")
    if not 1.9 < figures["local"].value / figures["state_census"].value < 2.2:
        raise AnswerError("local governments no longer owe about twice as much as the state")
    pensions = {r["category"]: r["value"] for r in db.rows(
        "SELECT category, value FROM figures WHERE measure_id = 'debt_pension' AND period = 'FY2025' ORDER BY value DESC")}
    if set(pensions) != set(PLANS) or {plan for plan, value in pensions.items() if value < 100} != {PERS1, TRS1}:
        raise AnswerError("the plans with less than they promised are no longer the two old ones")
    if max(figures[k].value for k in ("workers", "retiree", "claims")) != figures["workers"].value:
        raise AnswerError("the raises for injured workers are no longer the largest promise")

    areas = db.rows(AREAS)
    if sum(round(a["value"]) for a in areas) not in (99, 100, 101) or len(areas) != 5:
        raise AnswerError("the cents of each bond dollar no longer add up to about a dollar")
    kinds = db.rows("SELECT category AS name, value FROM figures WHERE measure_id = 'census_local_debt_by_kind' AND category NOT IN ('', ?) ORDER BY value DESC", SMALL)
    small = db.value(ONE, "census_local_debt_by_kind", SMALL, "FY2024")

    charts = {
        "owed": Chart(
            "columns", "What the state owed at the end of each June", "usd",
            [Series("Owed", [Point(y, v, highlight=y == "2026") for y, v in owed.items()])], ["state_debt"], noun="June",
            note="Bonds, leases and similar contracts. Each year's dollars, not adjusted for inflation."),
        "projects": Chart(
            "bars", "What lawmakers approved bonds for, in cents of each dollar", "count",
            [Series("Cents of each dollar", [Point(a["name"], a["value"], highlight=i == 0) for i, a in enumerate(areas)])], ["state_debt_detail"],
            note="Bonds that lawmakers approved in six two-year budgets, from 2015 to 2027. Bonds for roads are separate."),
        "states": Chart(
            "dots", "What each state government owed for each resident in 2024", "usd_per_person",
            [Series("Owed per resident", [Point(s["name"], s["value"], highlight=s["name"] == "Washington",
                                               named=s["name"] in ("Idaho", "Oregon", "Massachusetts", "Texas")) for s in states])],
            ["census_debt"], noun="State", ref={"value": figures["middle"].value, "label": "The middle state"}, zero=True,
            note="Each circle is one of the 50 states. State governments only. Cities, counties and districts are not included."),
        "share": Chart(
            "lines", "State debt as a share of everything Washington residents earn in a year", "percent",
            [Series("State debt", [Point(y, v, highlight=y in ("2008", "2013", "2026")) for y, v in share.items()])], ["state_debt"], noun="June", lead="State debt",
            note="For 2026 the state used residents' income from 2025, the newest it had."),
        "pensions": Chart(
            "bars", "Cents already set aside for every dollar promised, June 2025", "count",
            [Series("Set aside", [Point(PLANS[plan], value, highlight=value < 100) for plan, value in pensions.items()])], ["state_debt"],
            ref={"value": 100, "label": "a full dollar"},
            note="Each plan also covers workers of school districts, cities or counties."),
        "local": Chart(
            "bars", "What local governments in Washington owed in 2024", "usd",
            [Series("Owed", [*(Point(k["name"], k["value"], highlight=i == 0) for i, k in enumerate(kinds)), Point("Smaller governments, a Census Bureau estimate", small)])],
            ["census_debt"], note="City totals include power and water utilities that a city owns."),
    }
    return PageData(topic="state", figures=figures, charts=charts)
