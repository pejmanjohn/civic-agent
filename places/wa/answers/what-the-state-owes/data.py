"""What the state owes, what it built, whether that is a lot, and what the total leaves out.

"What the state owes" is all debt of the state itself in its annual report: bonds, leases and similar contracts, with bond
premiums. Pensions, retiree health care and claims are promises, not borrowed money, so they are never added to it. The
Treasurer and the Census Bureau each count debt in their own way. Compare those numbers only with each other. Years are
labeled by the June they end in. The limit is certified each December on the debt of the June before, so the figure
labeled FY2026 describes June 2025.
"""

from statistics import median

from engine.answers import PageData, AnswerError, Chart, Database, Point, Series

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
    WHERE measure_id = 'wa/taxes-bonds/debt_bonds_approved' AND category <> '' GROUP BY category ORDER BY value DESC
"""
CAPITAL, ROADS = "Buildings, land and other projects", "Roads, bridges and ferries"
PERS1, TRS1 = "Public employees (PERS) Plan 1", "Teachers (TRS) Plan 1"
SMALL = "Small governments the survey estimated"


def keep_up(start, end):
    return ("wa/about-income-and-inflation/cpi_us", "", end, "wa/about-income-and-inflation/cpi_us", "", start, "wa/about-income-and-inflation/population_april", "", end, "wa/about-income-and-inflation/population_april", "", start)


def build(db: Database) -> PageData:
    report = {"unit": "usd", "source_id": "wa/taxes-debt", "status": "final"}
    detail = {"unit": "usd", "source_id": "wa/taxes-bonds", "status": "final"}
    census = {"unit": "usd", "source_id": "wa/taxes-local-debt", "status": "final"}
    june, year = "June 30, 2026", "July 2025 to June 2026"

    def one(measure, category, period, when, **kind):
        return db.figure(ONE, measure, category, period, **{"period": when, **kind})

    def set_aside(plan, period="FY2026", when=june):
        return db.figure(f"SELECT 100.0 * ({ONE}) / ({ONE})", "wa/taxes-pensions/pension_held", plan, period, "wa/taxes-pensions/pension_promised", plan, period,
                         unit="count", period=when, source_id="wa/taxes-pensions")

    figures = {
        "total": one("wa/taxes-debt/debt_total", "", "FY2026", june, **report),
        "person": one("wa/taxes-debt/debt_per_person", "", "FY2026", june, **report),
        "then": one("wa/taxes-debt/debt_total", "", "FY2008", "June 30, 2008", **report),
        "kept": db.figure(f"SELECT ({ONE}) * {KEEP_UP}", "wa/taxes-debt/debt_total", "", "FY2008", *keep_up("FY2008", "FY2026"),
                          **{**report, "source_id": "wa/about-income-and-inflation", "status": "provisional", "period": "2008 to 2026"}),
        "owed_2025": one("wa/taxes-debt/debt_total", "", "FY2025", "June 30, 2025", **report),
        "leases": one("wa/taxes-debt/debt_total", "Leases", "FY2022", "June 30, 2022", **report),
        # What it was for.
        "capital": one("wa/taxes-bonds/debt_principal_by_use", CAPITAL, "FY2025", "June 30, 2025", **detail),
        "roads": one("wa/taxes-bonds/debt_principal_by_use", ROADS, "FY2025", "June 30, 2025", **detail),
        "rest": db.figure(f"SELECT ({ONE}) - ({ONE}) - ({ONE})", "wa/taxes-debt/debt_total", "", "FY2025", "wa/taxes-bonds/debt_principal_by_use", CAPITAL, "FY2025",
                          "wa/taxes-bonds/debt_principal_by_use", ROADS, "FY2025", unit="usd", source_id="wa/taxes-debt", status="final", period="June 30, 2025"),
        "treasurer": one("wa/taxes-bonds/debt_principal_by_use", "", "FY2025", "June 30, 2025", **detail),
        "premiums": one("wa/taxes-bonds/debt_premiums", "", "FY2026", june, **detail),
        "main": one("wa/spending-state-history/outlook_actual_spending", "", "FY2025", "July 2024 to June 2025", unit="usd", source_id="wa/spending-state-history", status="final"),
        # Other states.
        "wa_state": one("wa/taxes-local-debt/census_state_debt_per_person", "Washington", "FY2024", "2024", **census),
        "middle": db.figure(MIDDLE, "wa/taxes-local-debt/census_state_debt_per_person", period="2024", **census),
        "rank": db.figure(RANK, "wa/taxes-local-debt/census_state_debt_per_person", period="2024", **{**census, "unit": "count"}),
        # Against income, and last year.
        "share_now": one("wa/taxes-debt/debt_income_share", "", "FY2026", june, **{**report, "unit": "percent", "exact": True}),
        "share_then": one("wa/taxes-debt/debt_income_share", "", "FY2008", "June 30, 2008", **{**report, "unit": "percent", "exact": True}),
        "share_peak": one("wa/taxes-debt/debt_income_share", "", "FY2013", "June 30, 2013", **{**report, "unit": "percent", "exact": True}),
        "income": db.figure("SELECT value FROM figures WHERE government_id = 'wa' AND measure_id = 'wa/about-income-and-inflation/personal_income' AND period = ?", "2025",
                            unit="usd", source_id="wa/about-income-and-inflation", status="final", period="2025"),
        "jump": db.figure(f"SELECT ({ONE}) - ({ONE})", "wa/taxes-debt/debt_total", "", "FY2026", "wa/taxes-debt/debt_total", "", "FY2025", **report, period=year),
        "last_round": one("wa/taxes-bonds/debt_new_bonds", "June 2026", "FY2026", "June 2026", **detail),
        "waiting": one("wa/taxes-bonds/debt_approved_not_borrowed", "", "FY2026", june, **detail),
        "paid_off": one("wa/taxes-debt/debt_payments", "Principal", "FY2026", year, **report),
        # What it costs.
        "payments": one("wa/taxes-debt/debt_payments", "", "FY2026", year, **report),
        "interest": one("wa/taxes-debt/debt_payments", "Interest", "FY2026", year, **report),
        "pay_then": one("wa/taxes-debt/debt_payments", "", "FY2008", "July 2007 to June 2008", **report),
        "main_pay": one("wa/spending-state/outlook_agency_spending", "Bond Retirement and Interest", "FY2025", "July 2024 to June 2025",
                        unit="usd", source_id="wa/spending-state", status="final"),
        "main_cents": db.figure(f"SELECT 100.0 * ({ONE}) / ({ONE})", "wa/spending-state/outlook_agency_spending", "Bond Retirement and Interest", "FY2025",
                                "wa/spending-state-history/outlook_actual_spending", "", "FY2025", unit="count", source_id="wa/spending-state", period="July 2024 to June 2025"),
        # The limit.
        "used": one("wa/taxes-debt/debt_used", "", "FY2026", "June 30, 2025", **{**report, "unit": "percent"}),
        "used_peak": one("wa/taxes-debt/debt_used", "", "FY2012", "2012", **{**report, "unit": "percent"}),
        # Other promises.
        "workers": one("wa/taxes-bonds/injured_worker_raises_owed", "", "FY2026", june, **detail),
        "pers1": set_aside(PERS1),
        "trs1": set_aside(TRS1),
        "pers1_last": set_aside(PERS1, "FY2025", "June 30, 2025"),
        "trs1_last": set_aside(TRS1, "FY2025", "June 30, 2025"),
        "retiree": one("wa/taxes-bonds/retiree_health_owed", "", "FY2025", "June 30, 2025", **detail),
        "claims": one("wa/taxes-bonds/legal_claims_owed", "", "FY2026", june, **detail),
        "deficit": db.figure(f"SELECT ({ONE}) - ({ONE})", "wa/spending-state-history/outlook_actual_spending", "", "FY2025", "wa/spending-state-history/outlook_cash_revenue", "", "FY2025",
                             unit="usd", source_id="wa/spending-state-history", status="final", period="July 2024 to June 2025"),
        "go": one("wa/taxes-debt/debt_total", "General obligation bonds", "FY2026", june, **report),
        "guaranteed": one("wa/taxes-bonds/school_bonds_guaranteed", "", "FY2025", "June 30, 2025", **detail),
        # Local governments.
        "local": one("wa/taxes-local-debt/census_local_debt", "Washington", "FY2024", "2024", **census),
        "state_census": one("wa/taxes-local-debt/census_state_debt", "Washington", "FY2024", "2024", **census),
        "seattle": one("wa/taxes-local-debt/census_largest_borrowers", "City of Seattle", "FY2024", "2024", **census),
        "sound": one("wa/taxes-local-debt/census_largest_borrowers", "Sound Transit", "FY2024", "2024", **census),
    }

    owed = {r["period"][2:]: r["value"] for r in db.rows(OVER_TIME, "wa/taxes-debt/debt_total")}
    share = {r["period"][2:]: r["value"] for r in db.rows(OVER_TIME, "wa/taxes-debt/debt_income_share")}
    used = {r["period"][2:]: r["value"] for r in db.rows(OVER_TIME, "wa/taxes-debt/debt_used")}
    paid = {r["period"][2:]: r["value"] for r in db.rows(OVER_TIME, "wa/taxes-debt/debt_payments")}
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
    if db.rows("SELECT category FROM figures WHERE measure_id = 'wa/taxes-bonds/debt_new_bonds' AND category <> '' ORDER BY category") != [
            {"category": c} for c in ("August 2025", "February 2026", "June 2026")]:
        raise AnswerError("the state no longer sold new bonds three times in the year ending June 2026")
    states = db.rows(STATES, "wa/taxes-local-debt/census_state_debt_per_person")
    if len(states) != 50 or abs(median(s["value"] for s in states) - figures["middle"].value) > 0.01 or figures["rank"].value != 16:
        raise AnswerError("Washington's place among the states moved")
    if db.value(RANK, "wa/taxes-local-debt/census_local_debt_per_person") != 5:
        raise AnswerError("local debt per resident is no longer the fifth highest")
    if not 1.9 < figures["local"].value / figures["state_census"].value < 2.2:
        raise AnswerError("local governments no longer owe about twice as much as the state")
    short = db.rows("""
        SELECT h.category FROM figures h JOIN figures p ON p.measure_id = 'wa/taxes-pensions/pension_promised' AND p.category = h.category AND p.period = h.period
        WHERE h.measure_id = 'wa/taxes-pensions/pension_held' AND h.period = 'FY2026' AND h.value < p.value ORDER BY h.category
    """)
    if [r["category"] for r in short] != [PERS1, TRS1]:
        raise AnswerError("the pension plans that are short are no longer the two old ones")
    gap = {year: sum(db.value(ONE, "wa/taxes-pensions/pension_promised", plan, year) - db.value(ONE, "wa/taxes-pensions/pension_held", plan, year) for plan in (PERS1, TRS1)) for year in ("FY2025", "FY2026")}
    paper = db.value(ONE, "wa/taxes-pensions/pension_old_plans_changed", "Less, because assumptions changed", "FY2026") / (gap["FY2025"] - gap["FY2026"])
    if not 1 / 3 < paper < 0.42:
        raise AnswerError("changed assumptions no longer explain a little more than a third of the last year's gain")
    if max(figures[k].value for k in ("workers", "retiree", "claims")) != figures["workers"].value:
        raise AnswerError("the raises for injured workers are no longer the largest promise")

    areas = db.rows(AREAS)
    if sum(round(a["value"]) for a in areas) not in (99, 100, 101) or len(areas) != 5:
        raise AnswerError("the cents of each bond dollar no longer add up to about a dollar")
    kinds = db.rows("SELECT category AS name, value FROM figures WHERE measure_id = 'wa/taxes-local-debt/census_local_debt_by_kind' AND category NOT IN ('', ?) ORDER BY value DESC", SMALL)
    small = db.value(ONE, "wa/taxes-local-debt/census_local_debt_by_kind", SMALL, "FY2024")

    charts = {
        "owed": Chart(
            "columns", "What the state owed at the end of each June", "usd",
            [Series("Owed", [Point(y, v, highlight=y == "2026") for y, v in owed.items()])], ["wa/taxes-debt"], noun="June",
            note="Bonds, leases and similar contracts. Each year's dollars, not adjusted for inflation."),
        "projects": Chart(
            "bars", "What lawmakers approved bonds for, in cents of each dollar", "count",
            [Series("Cents of each dollar", [Point(a["name"], a["value"], highlight=i == 0) for i, a in enumerate(areas)])], ["wa/taxes-bonds"],
            note="Bonds that lawmakers approved in six two-year budgets, from 2015 to 2027. Bonds for roads are separate."),
        "states": Chart(
            "dots", "What each state government owed for each resident in 2024", "usd_per_person",
            [Series("Owed per resident", [Point(s["name"], s["value"], highlight=s["name"] == "Washington",
                                               named=s["name"] in ("Idaho", "Oregon", "Massachusetts", "Texas")) for s in states])],
            ["wa/taxes-local-debt"], noun="State", ref={"value": figures["middle"].value, "label": "The middle state"}, zero=True,
            note="Each circle is one of the 50 states. State governments only. Cities, counties and districts are not included."),
        "share": Chart(
            "lines", "State debt as a share of everything Washington residents earn in a year", "percent",
            [Series("State debt", [Point(y, v, highlight=y in ("2008", "2013", "2026")) for y, v in share.items()])], ["wa/taxes-debt"], noun="June", lead="State debt",
            note="For 2026 the state used residents' income from 2025, the newest it had."),
        "local": Chart(
            "bars", "What local governments in Washington owed in 2024", "usd",
            [Series("Owed", [*(Point(k["name"], k["value"], highlight=i == 0) for i, k in enumerate(kinds)), Point("Smaller governments, a Census Bureau estimate", small)])],
            ["wa/taxes-local-debt"], note="City totals include power and water utilities that a city owns."),
    }
    return PageData(topic="state", figures=figures, charts=charts)
