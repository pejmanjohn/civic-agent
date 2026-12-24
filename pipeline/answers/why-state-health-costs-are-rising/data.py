"""Why health and long-term care cost the state's main account more each year.

One pot and one span carry the page: the main account, from the year ending June 2019 to the year ending June 2025, the same as
the deficit page. The count of people, the formula for "more people" and the numbers on federal money are the deficit page's too.

Each comparison stands alone. What more people would have cost, what lawmakers budgeted for raises and programs, and what the
state would have paid at older federal and Medicare rates overlap, and some count other accounts. Never add them up, and never
call the difference unexplained spending.
"""

from answers import PageData, AnswerError, Chart, Database, Point, Series, display


ONE = "SELECT value FROM figures WHERE government_id = 'wa' AND measure_id = ? AND category = ? AND period = ?"
FIRST, LAST = "FY2019", "FY2025"
SPAN, YEAR = "2019 to 2025", "July 2024 to June 2025"
AGENCY, PROGRAM = "outlook_agency_spending", "main_account_programs"
COVERAGE, LONG_TERM, DISABILITY, HOSPITALS = "WA State Health Care Authority", "Long-Term Care", "Developmental Disabilities", "Mental Health"
MEDICAL, TREATMENT, DRUGS = (f"Health Care Authority / {name}" for name in ("Medical Assistance", "Mental Health", "Alcohol And Substance Abuse"))
HEALTH = (COVERAGE, LONG_TERM, DISABILITY, HOSPITALS)
ADULTS = "Low-income adults"


def one(measure: str, category: str = "", period: str = LAST) -> str:
    return f"(SELECT value FROM figures WHERE government_id = 'wa' AND measure_id = '{measure}' AND category = '{category}' AND period = '{period}')"


def closed_count(*measures: str) -> str:
    """People in the year ending June 2025, from the forecast council's closed counts. The deficit page adds them the same way."""
    names = ", ".join(f"'{m}'" for m in measures)
    return f"(SELECT SUM(value) FROM figures WHERE government_id = 'wa' AND category = '' AND period = '{LAST}' AND measure_id IN ({names}))"


def group(kind: str) -> str:
    return f"(SELECT SUM(value) FROM figures WHERE government_id = 'wa' AND measure_id = 'health_added' AND category LIKE '{kind} / %')"


PATIENTS = {  # where the money is, and the people it served in 2019 and 2025
    "medical": ((PROGRAM, MEDICAL), "Apple Health", closed_count("medical_families", "medical_aged_disabled", "medical_low_income_adults")),
    "treatment": ((PROGRAM, TREATMENT), "Mental health treatment", one("care_people", "Mental health treatment")),
    "drugs": ((PROGRAM, DRUGS), "Drug and alcohol treatment", one("care_people", "Drug and alcohol treatment")),
    "long_term": ((AGENCY, LONG_TERM), "Long-term care", closed_count("home_care_clients", "nursing_home_clients")),
    "disability": ((AGENCY, DISABILITY), "Personal care for people with developmental disabilities", one("care_people", "Personal care for people with developmental disabilities")),
    "hospitals": ((AGENCY, HOSPITALS), "State mental hospitals", one("care_people", "State mental hospitals")),
}


def times_people(program: str) -> str:
    """How many times as many people a program served in 2025 as in 2019."""
    _, name, now = PATIENTS[program]
    return f"({now} / {one('care_people', name, FIRST)})"


THEN = "(" + " + ".join(one(AGENCY, name, FIRST) for name in HEALTH) + ")"
NOW = "(" + " + ".join(one(AGENCY, name) for name in HEALTH) + ")"
ADDED = f"({NOW} - {THEN})"
# What the programs cost without the agency's own offices, computers and the insurance marketplace.
CARE_THEN, CARE_NOW = ("(" + " + ".join(one(*PATIENTS[p][0], year) for p in PATIENTS) + ")" for year in (FIRST, LAST))
PEOPLE = "(" + " + ".join(f"{one(*PATIENTS[p][0], FIRST)} * ({times_people(p)} - 1)" for p in PATIENTS) + ")"
# The same extra people at what each one cost in 2025.
PEOPLE_HIGH = "(" + " + ".join(f"{one(*PATIENTS[p][0])} * (1 - 1.0 / {times_people(p)})" for p in PATIENTS) + ")"
RAISES, SERVICES = group("Raises"), group("New or bigger services")
# What the state would have saved in 2025 at 2019's federal share, and what it would have saved at 2019's Medicare rate for drugs.
SHARE = f"({one('medicaid_spending', ADULTS)} * ({one('medicaid_federal', ADULTS, FIRST)} / {one('medicaid_spending', ADULTS, FIRST)} - {one('medicaid_federal', ADULTS)} / {one('medicaid_spending', ADULTS)}))"
DRUG_RATE = f"(12 * {one('medicare_and_medicaid')} * ({one('medicare_drug_bill_rate')} - {one('medicare_drug_bill_rate', '', FIRST)}))"
KEEP_UP = f"({one('cpi_us')} / {one('cpi_us', '', FIRST)} * {one('population_april')} / {one('population_april', '', FIRST)} - 1)"
INSURED = "(SELECT SUM(value) FROM figures WHERE government_id = 'wa' AND measure_id = '{}' AND period = '2025')"


def nearest(sql: str, step: float) -> str:
    """Round an estimate to what it can bear."""
    return f"{step} * ROUND({sql} / {step})"


def build(db: Database) -> PageData:
    def money(sql, period=YEAR, source="state_spending_detail", **kind):
        return db.figure(f"SELECT {sql}", **{"unit": "usd", "period": period, "source_id": source, **kind})

    def cents(sql, of=ADDED, period=SPAN, source="state_spending_detail", **kind):
        return db.figure(f"SELECT 100.0 * {sql} / {of}", unit="count", period=period, source_id=source, **kind)

    def percent(sql, period=SPAN, source="care_costs", **kind):
        return db.figure(f"SELECT 100.0 * ({sql})", **{"unit": "percent", "period": period, "source_id": source, **kind})

    def fact(measure, category="", period=LAST, when=YEAR, **kind):
        return db.figure(ONE, measure, category, period, **{"unit": "usd", "period": when, "source_id": "medicaid_facts", **kind})

    before, federal, ahead = "July 2018 to June 2019", "October 2024 to September 2025", "July 2027 to June 2029"
    estimate = dict(status="provisional")
    each = {year: f"({one(AGENCY, LONG_TERM, year)} / {people})" for year, people in ((FIRST, one("care_people", "Long-term care", FIRST)), (LAST, PATIENTS["long_term"][2]))}
    medical = f"(({one(PROGRAM, MEDICAL)} / {one(PROGRAM, MEDICAL, FIRST)}) / {times_people('medical')} - 1)"
    figures = {
        "then": money(THEN, before),
        "now": money(NOW),
        "added": money(ADDED, SPAN),
        "rose": percent(f"{NOW} / {THEN} - 1", source="state_spending_detail"),
        "keep_up": percent(KEEP_UP, source="prices_and_incomes"),
        "inflation": percent(f"{one('cpi_us')} / {one('cpi_us', '', FIRST)} - 1", source="prices_and_incomes"),
        # More people, or more for each person.
        "people_low": cents(PEOPLE, source="care_costs", **estimate),
        "people_high": cents(PEOPLE_HIGH, source="care_costs", **estimate),
        "ltc_people": percent(f"{times_people('long_term')} - 1", **estimate),
        "ltc_then": money(nearest(each[FIRST], 100.0), before, "care_costs", **estimate),
        "ltc_now": money(nearest(each[LAST], 100.0), YEAR, "care_costs", **estimate),
        "med_people": percent(f"{times_people('medical')} - 1", **estimate),
        "med_each": percent(medical, **estimate),
        # What lawmakers expanded.
        "raises": money(nearest(RAISES, 1e8), YEAR, "health_raises", **estimate),
        "raises_ltc": money(nearest(one("health_added", "Raises / Long-term care"), 1e7), YEAR, "health_raises", **estimate),
        "raises_dd": money(nearest(one("health_added", "Raises / Care for people with developmental disabilities"), 1e7), YEAR, "health_raises", **estimate),
        "services": money(nearest(SERVICES, 5e7), YEAR, "health_raises", **estimate),
        "nursing_then": money(one("nursing_home_day_rate", "", FIRST), before, "care_costs"),
        "nursing_now": money(one("nursing_home_day_rate"), source="care_costs"),
        # Federal money and Medicare.
        "adults_then": cents(one("medicaid_federal", ADULTS, FIRST), one("medicaid_spending", ADULTS, FIRST), before, "care_costs"),
        "adults_now": cents(one("medicaid_federal", ADULTS), one("medicaid_spending", ADULTS), YEAR, "care_costs"),
        "adults_cost": money(SHARE, source="care_costs", **estimate),
        "fed_cents": cents(one("medicaid_federal"), one("medicaid_spending"), YEAR, "care_costs"),
        "bill_then": fact("medicare_drug_bill_rate", "", FIRST, before, **estimate),
        "bill_now": fact("medicare_drug_bill_rate", **estimate),
        "bill_people": db.figure(f"SELECT {nearest(one('medicare_and_medicaid'), 1e3)}", unit="count", period=YEAR, source_id="medicaid_facts", **estimate),
        "bill_more": money(nearest(DRUG_RATE, 1e7), YEAR, "medicaid_facts", **estimate),
        # Medicine.
        "fewer": percent(f"1 - {one('medicaid_prescriptions')} / {one('medicaid_prescriptions', '', FIRST)}", source="medicaid_facts"),
        "drugs_then": fact("medicaid_drugs", "After rebates", FIRST, "October 2018 to September 2019"),
        "drugs_now": fact("medicaid_drugs", "After rebates", when=federal),
        # What people suspect.
        "overpaid": fact("medicaid_overpaid_found"),
        "put_back": fact("savings_put_back", "", "2023-25", "July 2023 to June 2025"),
        "loss": money(f"-{INSURED.format('plan_profit')}", "2025", "health_plans"),
        "earlier_profit": money("(SELECT SUM(value) FROM figures WHERE government_id = 'wa' AND measure_id = 'plan_profit' AND period BETWEEN '2021' AND '2024')", "2021 to 2024", "health_plans"),
        "offices_then": money(f"({THEN} - {CARE_THEN})", before),
        "offices_now": money(f"({NOW} - {CARE_NOW})"),
        "offices_cents": cents(f"(({NOW} - {CARE_NOW}) - ({THEN} - {CARE_THEN}))"),
        "immigrant_cost": money(one("health_programs", "Coverage for some immigrants"), source="health_raises"),
        "immigrant_cents": cents(one("health_programs", "Coverage for some immigrants"), source="health_raises", **estimate),
        "immigrant_people": db.figure(ONE, "care_people", "Apple Health Expansion", LAST, unit="count", period=YEAR, source_id="care_costs", **estimate),
        "children_then": fact("state_paid_children", "", FIRST, before, unit="count"),
        "children_now": fact("state_paid_children", unit="count", **estimate),
        # Other states, and what people got.
        "here_total": percent(f"{one('medicaid_benefits')} / {one('medicaid_benefits', '', FIRST)} - 1", source="medicaid_facts"),
        "here_member": fact("medicaid_per_member", "", "FY2024", "October 2023 to September 2024"),
        "there_member": fact("medicaid_per_member", "All states", "FY2024", "October 2023 to September 2024"),
        "wait_then": fact("jail_wait_days", "", FIRST, "June 2019", unit="count"),
        "wait_now": fact("jail_wait_days", when="June 2025", unit="count"),
        "uninsured_then": fact("uninsured_rate", "", FIRST, "2019", unit="percent", exact=True),
        "uninsured_now": fact("uninsured_rate", "", "FY2023", "2023", unit="percent", exact=True),
        "rated": db.figure("SELECT value FROM figures WHERE measure_id = 'plan_survey' AND category = 'Rated their plan highly' AND period = '2025'", unit="percent", period="2025", source_id="health_plans"),
        "rated_us": db.figure("SELECT value FROM figures WHERE measure_id = 'plan_survey_us' AND category = 'Rated their plan highly' AND period = '2025'", unit="percent", period="2024", source_id="health_plans"),
        # What comes next.
        "ahead_people": percent(f"{one('long_term_care_forecast', '', 'FY2029')} / {PATIENTS['long_term'][2]} - 1", "2025 to 2029", "medicaid_facts", **estimate),
        "must_file": fact("work_rule_people", "Facing checks", "FY2027", "2027", unit="count", **estimate),
        "could_lose": fact("work_rule_people", "Could lose coverage", "FY2027", "2027", unit="count", **estimate),
        "coming": fact("care_federal_loss", "", "2027-29", ahead, source_id="care_costs", **estimate),
        "plan_total": db.figure("SELECT SUM(value) FROM figures WHERE measure_id = 'governor_health_savings'", unit="usd", period=ahead, source_id="medicaid_facts", status="proposed"),
        **{key: fact("governor_health_savings", name, "2027-29", ahead, status="proposed") for key, name in (
            ("plan_immigrants", "Smaller plan for some immigrants"), ("plan_care", "Higher bar for long-term care"),
            ("plan_drugs", "Paying pharmacies at state rates"), ("plan_medicare", "Savings test for help with Medicare"))},
    }

    def value(sql):
        return db.value(f"SELECT {sql}")

    # What the words on the page claim. If a number moves enough to break one, stop and rewrite the words.
    if not 14 < figures["people_low"].value < figures["people_high"].value < 26.5:
        raise AnswerError("more people explains a different part of the increase")
    if not 1.8 * value(SERVICES) < value(RAISES):
        raise AnswerError("raises are no longer clearly the bigger part of what lawmakers added")
    if not 0.4 < value(f"{one('health_added', 'Raises / Long-term care')} / {RAISES}") < 0.5:
        raise AnswerError("long-term care no longer got a bit less than half of the raises")
    if round(value(f"100.0 * {one('medicaid_federal', '', FIRST)} / {one('medicaid_spending', '', FIRST)}")) != round(figures["fed_cents"].value):
        raise AnswerError("the federal share of all Medicaid care is no longer the same in both years")
    if value(f"{one('medicaid_spending', ADULTS)} / {one('medicaid_spending')}") > 0.33:
        raise AnswerError("adults covered since 2014 are no longer less than a third of Medicaid spending")
    if figures["nursing_now"].value / figures["nursing_then"].value - 1 < 2 * figures["inflation"].value / 100:
        raise AnswerError("the nursing home rate no longer rose much faster than inflation")
    if not 1.9 < figures["drugs_now"].value / figures["drugs_then"].value < 2.1:
        raise AnswerError("the cost of drugs after rebates no longer doubled")
    if round(100 * (value(f"{one('medicaid_benefits', 'All states')} / {one('medicaid_benefits', 'All states', FIRST)}") - 1)) != round(figures["here_total"].value):
        raise AnswerError("Medicaid no longer grew as much here as across the country")
    if not all(0.95 < value(f"{one('medicaid_per_member', '', y)} / {one('medicaid_per_member', 'All states', y)}") < 1.05 for y in (FIRST, "FY2024")):
        raise AnswerError("spending for each member is no longer about the same as in other states")
    if round(value(one("savings_put_back", "", "2021-23")) / 1e6) != round(figures["put_back"].value / 1e6):
        raise AnswerError("the money added back is no longer the same in both budgets")
    if figures["loss"].value < 1e8 or not figures["rated"].value < figures["rated_us"].value:
        raise AnswerError("the insurers no longer lost money, or members no longer rate their plans below the national average")

    def short(dollars):
        return f"${dollars / 1e9:.1f} billion" if dollars >= 9.995e8 else f"${dollars / 1e6:.0f} million"

    treatment = [value(f"{one(PROGRAM, TREATMENT, y)} + {one(PROGRAM, DRUGS, y)}") for y in (FIRST, LAST)]
    kinds = {  # the same groups as the chart on the deficit page: medical care takes in the cost of running the agency
        "Medical care": [value(one(AGENCY, COVERAGE, y)) - t for y, t in zip((FIRST, LAST), treatment)], "Mental health and drug treatment": treatment,
        **{label: [value(one(AGENCY, name, y)) for y in (FIRST, LAST)] for label, name in (
            ("Long-term care", LONG_TERM), ("Care for people with developmental disabilities", DISABILITY), ("State mental hospitals", HOSPITALS))}}
    if abs(sum(b - a for a, b in kinds.values()) - figures["added"].value) > 1e6:
        raise AnswerError("the kinds of care do not add up to the increase")
    programs = {r["category"]: r["value"] for r in db.rows("SELECT category, value FROM figures WHERE measure_id = 'health_programs'")}
    if not 0.45 < sum(programs.values()) / value(SERVICES) < 0.55:
        raise AnswerError("the programs in the chart are no longer about half of what new or bigger programs cost")
    if figures["plan_total"].value / 2 / figures["now"].value >= 0.01:
        raise AnswerError("the governor's plan would save more than a cent of each dollar")
    steps = [Point("2019", figures["then"].value, note="Total"), Point("Inflation and more residents", value(f"{THEN} * {KEEP_UP}")),
             Point("Growth beyond that", value(f"{ADDED} - {THEN} * {KEEP_UP}"), highlight=True), Point("2025", figures["now"].value, note="Total")]

    charts = {
        "care": Chart("bars", "How much more the main account spent on each kind of care in 2025 than in 2019", "usd",
                      [Series("More a year", [Point(label, now - then, sub=f"{short(then)} in 2019, {short(now)} in 2025") for label, (then, now) in sorted(kinds.items(), key=lambda k: k[1][0] - k[1][1])])],
                      ["state_spending_detail", "state_agency_detail"], noun="Kind of care", note="These add up to {added}. Not adjusted for inflation. Leaves out federal money."),
        "outrun": Chart("steps", "How yearly spending on health and long-term care grew", "usd", [Series("Main account", steps)],
                        ["state_spending_detail", "prices_and_incomes"], note="Leaves out federal money. Rounded amounts may not add up exactly."),
        "programs": Chart("bars", "What some new or bigger programs were budgeted for a year", "usd",
                          [Series("Budgeted", [Point(label, amount) for label, amount in sorted(programs.items(), key=lambda p: -p[1])])],
                          ["health_raises"], noun="Program", note="These are examples. They make up about half of the {services}. Main account only."),
    }
    return PageData(topic="state", figures=figures, charts=charts)
