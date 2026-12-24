"""One dollar in and one dollar out of the revised 2025-27 operating budget, and what the other big numbers count."""

from engine.answers import PageData, AnswerError, Chart, Database, Point, Series


ONE = "SELECT value FROM figures WHERE government_id = 'wa' AND measure_id = ? AND category = ? AND period = '2025-27'"
AT = "SELECT value FROM figures WHERE government_id = 'wa' AND measure_id = ? AND category = '' AND period = ?"
CENTS = f"SELECT 100.0 * ({ONE}) / ({ONE})"
SALES = """
    SELECT SUM(value) FROM figures WHERE government_id = 'wa' AND measure_id = 'wa/budget-funding/main_account_tax_forecast'
    AND category IN ('Sales tax', 'Use tax') AND period = '2025-27'
"""
FEDERAL = """
    SELECT SUM(value) FROM figures WHERE government_id = 'wa' AND measure_id = 'wa/budget-funding/operating_by_source'
    AND category IN ('Federal money for Medicaid', 'Other federal money') AND period = '2025-27'
"""
# How far taxes and federal money landed from the state's own month-by-month plan.
OFF = """
    SELECT a.period, a.value - e.value AS gap, 100.0 * (a.value / e.value - 1) AS off FROM figures a
    JOIN figures e ON e.government_id = a.government_id AND e.category = a.category AND e.period = a.period
         AND e.measure_id = 'wa/budget-revenue/general_fund_estimate'
    WHERE a.government_id = 'wa' AND a.measure_id = 'wa/budget-revenue/general_fund_actual' AND a.category = ?
"""
# Six accounts were folded into the General Fund in 2009, so earlier shares are not comparable.
SHARE = """
    SELECT 100.0 * p.value / t.value AS share FROM figures p
    JOIN figures t ON t.government_id = p.government_id AND t.measure_id = p.measure_id AND t.period = p.period AND t.category = ''
    WHERE p.government_id = 'wa' AND p.measure_id = 'wa/budget-revenue/general_fund_actual' AND p.status = 'final'
      AND p.category = 'Federal revenue' AND p.period >= '2009-11'
"""

HCA, SCHOOLS, DSHS = "Washington State Health Care Authority", "Public Schools", "Department of Social and Health Services"
DCYF, PRISONS, DEBT = "Department of Children, Youth, and Families", "Department of Corrections", "Bond Retirement and Interest"
HEALTH, CARE = "Health coverage and treatment", "Long-term care and other help"
CHILDREN, COLLEGES, REST = "Children and families", "Colleges and universities", "Everything else"
# An agency and an area cover the same money. Each piece comes from one of the two and none overlap.
PIECES = [
    (HEALTH, "agency", (HCA,)), ("Public schools", "area", (SCHOOLS,)), (CARE, "area", (DSHS,)),
    (COLLEGES, "area", ("Higher Education",)), (CHILDREN, "agency", (DCYF,)), ("Nature, farms and parks", "area", ("Natural Resources",)),
    ("Prisons", "agency", (PRISONS,)), ("Debt payments", "agency", (DEBT,)), ("Courts and lawmakers", "area", ("Judicial", "Legislative")),
]


def whole_cents(points: list[Point]) -> list[Point]:
    """Round to whole cents, and stop if the cents no longer make a dollar."""
    rounded = [Point(p.label, round(p.value), highlight=p.highlight) for p in points]
    if sum(p.value for p in rounded) != 100 or min(p.value for p in rounded) < 1:
        raise AnswerError(f"the cents add up to {sum(p.value for p in rounded)}; group the pieces another way")
    return rounded


def build(db: Database) -> PageData:
    budget = {"period": "July 2025 to June 2027", "source_id": "wa/budget-operating"}
    sources = {**budget, "source_id": "wa/budget-funding"}
    expected = {"period": "July 2025 to June 2027", "source_id": "wa/budget-funding", "status": "provisional", "unit": "usd"}
    since = {"period": "July 2009 to June 2025", "source_id": "wa/budget-revenue", "unit": "percent"}
    so_far = {"period": "July 2025 to November 2026", "source_id": "wa/budget-revenue", "status": "partial"}

    def tax(name: str) -> float:
        return db.value(ONE, "wa/budget-funding/main_account_tax_forecast", name)

    figures = {
        "total": db.figure(ONE, "wa/budget-operating/operating_total_revised", "", unit="usd", **budget),
        "general": db.figure(ONE, "wa/budget-operating/operating_outlook_revised", "", unit="usd", **budget),
        "federal_cents": db.figure(f"SELECT 100.0 * ({FEDERAL}) / ({ONE})", "wa/budget-operating/operating_total_revised", "", unit="count", **sources),
        "federal": db.figure(FEDERAL, unit="usd", **sources),
        "medicaid": db.figure(ONE, "wa/budget-funding/operating_by_source", "Federal money for Medicaid", unit="usd", **sources),
        "federal_loss": db.figure(AT, "wa/budget-funding/governor_federal_loss", "2027-29", unit="usd", period="July 2027 to June 2029",
                                  source_id="wa/budget-funding", status="provisional"),
        "sales": db.figure(SALES, **expected),
        "health_cents": db.figure(CENTS, "wa/budget-operating/operating_total_revised_agency", HCA, "wa/budget-operating/operating_total_revised", "", unit="count", **budget),
        "school_cents": db.figure(CENTS, "wa/budget-operating/operating_total_revised", SCHOOLS, "wa/budget-operating/operating_total_revised", "", unit="count", **budget),
        "schools_general": db.figure(ONE, "wa/budget-operating/operating_outlook_revised", SCHOOLS, unit="usd", **budget),
        "over": db.figure(f"SELECT gap FROM ({OFF}) WHERE period = '2025-27'", "Taxes", unit="usd", **so_far),
        "over_percent": db.figure(f"SELECT off FROM ({OFF}) WHERE period = '2025-27'", "Taxes", unit="percent", **so_far),
        "federal_behind": db.figure(f"SELECT -gap FROM ({OFF}) WHERE period = '2025-27'", "Federal revenue", unit="usd", **so_far),
        "widest": db.figure(f"SELECT MAX(ABS(off)) FROM ({OFF}) WHERE period < '2025-27'", "Taxes", unit="percent",
                            period="July 2003 to June 2025", source_id="wa/budget-revenue"),
        "low": db.figure(f"SELECT MIN(share) FROM ({SHARE})", **since),
        "high": db.figure(f"SELECT MAX(share) FROM ({SHARE})", **since),
        "roads": db.figure(ONE, "wa/budget-transportation/transportation_budget", "", unit="usd", **{**budget, "source_id": "wa/budget-transportation"}),
        "building": db.figure(ONE, "wa/budget-capital/capital_new", "", unit="usd", **{**budget, "source_id": "wa/budget-capital"}),
        "unfinished": db.figure(ONE, "wa/budget-capital/capital_reappropriated", "", unit="usd", **{**budget, "source_id": "wa/budget-capital"}),
        "short": db.figure("SELECT -value FROM figures WHERE government_id = 'wa' AND measure_id = ? AND category = '' AND period = ?",
                           "wa/budget-outlook/staff_ending", "FY2028", unit="usd", period="June 30, 2028", source_id="wa/budget-outlook", status="provisional"),
        "ofm": db.figure(AT, "wa/budget-outlook/ofm_shortfall", "FY2028", unit="usd", period="June 30, 2028", source_id="wa/budget-outlook", status="provisional"),
        "main_year": db.figure(AT, "wa/budget-outlook/staff_spending", "FY2026", unit="usd", period="July 2025 to June 2026", source_id="wa/budget-outlook", status="provisional"),
        "rainy": db.figure(AT, "wa/spending-state-history/budget_stabilization", "FY2026", unit="usd", period="June 30, 2026", source_id="wa/spending-state-history"),
        "year_all": db.figure(AT, "wa/spending-state-history/governmental_spending", "FY2026", unit="usd", period="July 2025 to June 2026", source_id="wa/spending-state-history"),
        "year_before": db.figure(AT, "wa/spending-state-history/governmental_spending", "FY2025", unit="usd", period="July 2024 to June 2025", source_id="wa/spending-state-history"),
        "next_main": db.figure(AT, "wa/budget-operating/operating_outlook_proposed", "2027-29", unit="usd", period="July 2027 to June 2029",
                               source_id="wa/budget-operating", status="proposed"),
        "next_total": db.figure(AT, "wa/budget-operating/operating_total_proposed", "2027-29", unit="usd", period="July 2027 to June 2029",
                                source_id="wa/budget-operating", status="proposed"),
    }
    total, general = figures["total"].value, figures["general"].value

    # Where each dollar comes from.
    if db.value(ONE, "wa/budget-funding/operating_by_source", "") != total or db.value(ONE, "wa/budget-funding/operating_by_source", "State main account") != general:
        raise AnswerError("the two sources disagree about the size of the budget")
    surcharges = db.value(ONE, "wa/budget-outlook/erfc_revenue", "Workforce Education Investment Account")  # Extra business tax on some large companies.
    known = [("Sales and use tax", figures["sales"].value), ("Business tax", tax("Business and occupation tax") + surcharges), ("State property tax", tax("State property tax"))]
    colleges = db.value(ONE, "wa/budget-funding/operating_by_source", "Colleges' own money")
    known.append(("Rest of the main account", general - sum(value for _, value in known)))
    comes = [Point(label, 100 * value / total, highlight=True) for label, value in known]
    comes += [Point("Federal government", 100 * figures["federal"].value / total), Point("Colleges' own money", 100 * colleges / total)]
    comes.append(Point(REST, 100 - sum(p.value for p in comes)))
    comes = whole_cents(comes)
    from_main = sum(p.value for p in comes if p.highlight)
    if from_main != round(100 * general / total):
        raise AnswerError("the cents from the main account do not match its share of the budget")

    # Where it goes, counting all the money and then only the main account.
    def pieces(fund: str) -> list[tuple[str, float]]:
        view = {"area": f"wa/budget-operating/operating_{fund}_revised", "agency": f"wa/budget-operating/operating_{fund}_revised_agency"}
        found = [(label, sum(db.value(ONE, view[kind], name) for name in names)) for label, kind, names in PIECES]
        return [*found, (REST, db.value(ONE, view["area"], "") - sum(value for _, value in found))]

    everything, main = pieces("total"), dict(pieces("outlook"))
    small = ("Nature, farms and parks", "Courts and lawmakers")
    main[REST] += sum(main.pop(name) for name in small)
    main_order = sorted((name for name in main if name != REST), key=lambda name: -main[name])
    if [name for name, _ in everything[:2]] != [HEALTH, "Public schools"] or everything[0][1] < everything[1][1]:
        raise AnswerError("the two largest pieces changed; rewrite the answer")
    if main_order[0] != "Public schools" or not 0.45 < (everything[0][1] + everything[1][1]) / total < 0.5:
        raise AnswerError("'nearly half' or 'schools are the largest part of the main account' is no longer true")
    if not 0.49 < general / total < 0.53:
        raise AnswerError("the main account is no longer about half")
    if known[0][1] != max(value for _, value in known):
        raise AnswerError("the sales tax no longer brings in the most")

    # Federal money: Medicaid first, in its two parts, then the rest by who uses it.
    def aid_for(agency: str, measure: str = "wa/budget-funding/operating_federal_by_agency") -> float:
        return db.value(ONE, measure, agency)

    medicaid = figures["medicaid"].value
    coverage = aid_for(HCA, "wa/budget-funding/operating_medicaid_by_agency")
    federal = [Point("Health coverage", coverage, highlight=True, part_of="Medicaid"),
               Point("Long-term care and other care", medicaid - coverage, highlight=True, part_of="Medicaid"),
               Point("Other health programs", aid_for(HCA) - coverage),
               Point("Public schools", aid_for(SCHOOLS)),
               Point("Cash help and other aid", aid_for(DSHS) - aid_for(DSHS, "wa/budget-funding/operating_medicaid_by_agency")),
               Point("Child care, foster care and other help for children", aid_for(DCYF) - aid_for(DCYF, "wa/budget-funding/operating_medicaid_by_agency"))]
    federal.append(Point(REST, figures["federal"].value - sum(p.value for p in federal)))
    if medicaid < 0.7 * figures["federal"].value or aid_for(DSHS, "wa/budget-funding/operating_medicaid_by_agency") < 0.95 * (medicaid - coverage):
        raise AnswerError("Medicaid is no longer most of the federal money, or no longer mostly these two things")
    cuts = sum(db.value("SELECT value FROM figures WHERE government_id = 'wa' AND measure_id = 'wa/budget-outlook/ofm_shortfall_actions' AND category = ?", name)
               for name in ("Spending reductions", "Efficiencies and adjustments", "Temporary pauses, cuts and delays"))
    covered = db.value(AT, "wa/budget-outlook/ofm_shortfall_covered", "FY2028")
    if cuts < covered / 2 or covered < figures["short"].value:
        raise AnswerError("the governor's plan is no longer mostly cuts and delays, or no longer covers the shortfall")

    taxes, aid = (db.rows(OFF + " ORDER BY a.period", name) for name in ("Taxes", "Federal revenue"))
    if figures["over"].value <= 0 or any(abs(row["off"]) > 2 for row in taxes):
        raise AnswerError("taxes are behind plan or no longer close to it in every budget")
    if len(aid) != 12 or any(row["off"] >= 0 for row in aid):
        raise AnswerError("federal money is no longer below plan in every budget")
    # The state's plan for the full two years is far bigger, so the two amounts cover the same months.
    if db.value(ONE, "wa/budget-revenue/general_fund_estimate", "Taxes") > 0.8 * tax(""):
        raise AnswerError("the estimate may cover more months than the money collected")

    # What is inside the whole budget. The site adds the parts up and draws the total above them.
    whole = "The whole day-to-day budget"
    sizes = [Point("Main account", general, highlight=True, part_of=whole), Point("Federal government", figures["federal"].value, part_of=whole),
             Point("Colleges' own money", colleges, part_of=whole)]
    sizes.append(Point(REST, total - sum(p.value for p in sizes), part_of=whole))
    if figures["main_year"].value <= db.value(AT, "wa/spending-state-history/outlook_cash_revenue", "FY2026"):
        raise AnswerError("the main account no longer spends more than the state collects for it")
    if not 1 < figures["next_main"].value / general < 1.05 or not 1 < figures["next_total"].value / total < 1.05:
        raise AnswerError("the governor's budget is no longer a little more than this one")
    if not 0.45 < figures["main_year"].value / general < 0.55:
        raise AnswerError("one year of the main account is no longer about half of two")
    if not all(80e9 < figures[key].value < 90e9 for key in ("year_before", "year_all")):
        raise AnswerError("a year of all state spending is no longer in the 80s")

    return PageData(
        topic="state",
        figures=figures,
        charts={
            "comes": Chart("shares", "Where each dollar of the {total} comes from, in cents", "count", [Series("Cents of each dollar", comes)],
                           ["wa/budget-funding", "wa/budget-operating"], suffix="¢", noun="Source",
                           marks=[{"value": from_main, "label": "is in the main account", "answer": True}]),
            "goes": Chart("shares", "Where each dollar of the {total} goes, in cents", "count",
                          [Series("Cents of each dollar", whole_cents([Point(name, 100 * value / total, highlight=i < 2) for i, (name, value) in enumerate(everything)]))],
                          ["wa/budget-operating"], suffix="¢", noun="Part"),
            "sizes": Chart("bars", "What is inside the two-year budget", "usd", [Series("Amount", sizes)],
                           ["wa/budget-operating", "wa/budget-funding"], noun="Part"),
            "federal": Chart("bars", "What the {federal} in federal money is for, over two years", "usd", [Series("Federal money", federal)],
                             ["wa/budget-funding"], noun="Use"),
            "main": Chart("bars", "What the main account's {general} pays for, over two years", "usd",
                          [Series("Main account money", [Point(name, main[name], highlight=not i) for i, name in enumerate([*main_order, REST])])],
                          ["wa/budget-operating"], noun="Part"),
        },
    )
