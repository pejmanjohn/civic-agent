"""What the state's main account pays for now that it didn't in 2019, why, and what came of it.

One pot and one span carry the page: "the main account" (the Outlook funds in the Legislature's records), from the year
ending June 2019 to the year ending June 2025. The deficit page uses the same name, pot and span. Four things cannot be
cut that way, and the page says so where they appear: people served (counted from 2020), state jobs (paid from any
money), spending by type and contracts (all operating money, two-year budgets ending in June 2019 and June 2025), and
one paragraph and one side note that check the answer with federal money and from earlier years.
"""

from engine.answers import PageData, AnswerError, Chart, Database, Point, Series, display


ONE = "SELECT value FROM figures WHERE government_id = 'wa' AND measure_id = ? AND category = ? AND period = ?"
RATE = f"SELECT 100.0 * (({ONE}) / ({ONE}) - 1)"
MAIN, AGENCY, ALL = "wa/spending-state-history/outlook_actual_spending", "wa/spending-state/outlook_agency_spending", "wa/spending-state-history/governmental_spending"
FIRST, LAST = "FY2019", "FY2025"
SPAN = "2019 to 2025"
BEFORE, AFTER = "2017-19", "2023-25"  # the two-year budgets that end in the same two Junes

# The same six agencies that the deficit page adds up as "Care and other help for people".
CARE = {
    "Children, Youth, and Families": "Child care and foster care",
    "WA State Health Care Authority": "Health coverage",
    "Long-Term Care": "Long-term care",
    "Economic Services Administration": "Food and cash help",
    "Developmental Disabilities": "Disability services",
    "Mental Health": "State mental hospitals",
}
GROUP = "Care and other help for people"
OTHERS = [  # label, measure, category
    ("Housing and other grants", AGENCY, "Department of Commerce"),
    ("Natural resources and parks", MAIN, "Natural resources"),
    ("Tax agency, with tax credits", AGENCY, "Department of Revenue"),
    ("Public health", AGENCY, "Department of Health"),
]
EARLY = "Children, Youth, and Families / Early Learning"
UW = "University of Washington"

SERVED = [  # measure, label, unit in words, first and last period
    ("wa/spending-state-history/home_care_clients", "Long-term care at home or in the community", "people", "FY2020", LAST),
    ("wa/spending-state-history/child_care_households", "Help paying for child care", "households", "FY2020", LAST),
    ("wa/spending-state-history/medical_aged_disabled", "Apple Health and similar aid, older and disabled residents", "people", "FY2020", LAST),
    ("wa/spending-state-history/basic_food_households", "Food assistance", "households", "FY2020", LAST),
    ("wa/spending-state-history/medical_families", "Apple Health, children and parents", "people", "FY2020", LAST),
    ("wa/spending-state-history/nursing_home_clients", "Nursing home care", "people", "FY2020", LAST),
]


def name(period: str) -> str:
    return period.replace("FY", "")


def ratio(measure: str, start: str, end: str) -> str:
    """How many times larger a yearly statewide figure got, as SQL."""
    pick = "(SELECT value FROM figures WHERE government_id = 'wa' AND measure_id = '{}' AND category = '' AND period = '{}')"
    return f"{pick.format(measure, end)} / {pick.format(measure, start)}"


def kept_up(start: str = FIRST, end: str = LAST) -> str:
    return f"({ratio('wa/about-income-and-inflation/cpi_us', start, end)}) * ({ratio('wa/about-income-and-inflation/population_april', start, end)})"


def closed_count(*measures: str) -> str:
    """People in the year ending June 2025, from the forecast council's closed counts. The deficit page adds them the same way."""
    names = ", ".join(f"'{m}'" for m in measures)
    return f"(SELECT SUM(value) FROM figures WHERE government_id = 'wa' AND category = '' AND period = '{LAST}' AND measure_id IN ({names}))"


MEDICAL_NOW = closed_count("wa/spending-state-history/medical_families", "wa/spending-state-history/medical_aged_disabled", "wa/spending-state-history/medical_low_income_adults")
MEDICAL_THEN = f"(SELECT value FROM figures WHERE government_id = 'wa' AND measure_id = 'wa/spending-care/care_people' AND category = 'Apple Health' AND period = '{FIRST}')"


def beyond(measure: str, *categories: str, start: str = FIRST, end: str = LAST) -> str:
    """Growth in dollars after taking out what inflation and population growth explain, as SQL."""
    names = ", ".join(f"'{c}'" for c in categories)
    return (f"SELECT SUM(b.value - a.value * {kept_up(start, end)}) FROM figures a "
            "JOIN figures b ON b.government_id = a.government_id AND b.measure_id = a.measure_id AND b.category = a.category "
            f"WHERE a.government_id = 'wa' AND a.measure_id = '{measure}' AND a.category IN ({names}) "
            f"AND a.period = '{start}' AND b.period = '{end}'")


def build(db: Database) -> PageData:
    records = {"source_id": "wa/spending-state-history"}
    detail = {"source_id": "wa/spending-state"}
    agencies = {"source_id": "wa/spending-agencies"}
    year = {FIRST: "July 2018 to June 2019", "FY2020": "July 2019 to June 2020", LAST: "July 2024 to June 2025"}

    def spent(measure, category, period, **source):
        return db.figure(ONE, measure, category, period, unit="usd", period=year[period], **source)

    def rate(measure, category="", start=FIRST, end=LAST, **extra):
        return db.figure(RATE, measure, category, end, measure, category, start, **{"unit": "percent", "period": f"{name(start)} to {name(end)}", **extra})

    def cents(measure, categories, total, start, end, when, source):
        """Cents of every added dollar. Shown as a count because a percent reads like a raise."""
        marks = ", ".join("?" * len(categories))
        added = f"SELECT SUM(CASE period WHEN '{end}' THEN value ELSE -value END) FROM figures WHERE government_id = 'wa' AND measure_id = ? AND period IN ('{start}', '{end}')"
        return db.figure(f"SELECT 100.0 * ({added} AND category IN ({marks})) / ({added} AND category = ?)", measure, *categories, measure, total,
                         unit="count", period=when, **source)

    def pair(measure, first, second, period, **source):
        return db.figure(f"SELECT ({ONE}) + ({ONE})", measure, first, period, measure, second, period, unit="usd", period=year[period], **source)

    change = f"SELECT ({ONE}) - ({ONE})"
    types = dict(start=BEFORE, end=AFTER, when="2017-19 to 2023-25", source=detail)
    figures = {
        # The bar at the top of the page reads "extra" and "care_extra".
        "extra": db.figure(beyond(MAIN, ""), unit="usd", period=SPAN, **records),
        "care_extra": db.figure(beyond(AGENCY, *CARE), unit="usd", period=SPAN, **detail),
        "spent_then": spent(MAIN, "", FIRST, **records),
        "spent_now": spent(MAIN, "", LAST, **records),
        "added": db.figure(change, MAIN, "", LAST, MAIN, "", FIRST, unit="usd", period=SPAN, **records),
        "explained": db.figure(f"SELECT ({ONE}) * ({kept_up()} - 1)", MAIN, "", FIRST, unit="usd", period=SPAN, **records),
        "rose": rate(MAIN, **records),
        "keep_up": db.figure(f"SELECT 100.0 * ({kept_up()} - 1)", unit="percent", period=SPAN, source_id="wa/about-income-and-inflation"),
        "inflation": rate("wa/about-income-and-inflation/cpi_us", source_id="wa/about-income-and-inflation"),
        "people": rate("wa/about-income-and-inflation/population_april", source_id="wa/about-income-and-inflation"),
        "income_rose": rate("wa/about-income-and-inflation/personal_income", source_id="wa/about-income-and-inflation"),
        # Children and families.
        "children_then": spent(AGENCY, "Children, Youth, and Families", FIRST, **detail),
        "children_now": spent(AGENCY, "Children, Youth, and Families", LAST, **detail),
        "early_cents": db.figure(f"SELECT 100.0 * (({ONE}) - ({ONE})) / (({ONE}) - ({ONE}))", "wa/spending-agencies/main_account_programs", EARLY, LAST, "wa/spending-agencies/main_account_programs", EARLY, FIRST,
                                 AGENCY, "Children, Youth, and Families", LAST, AGENCY, "Children, Youth, and Families", FIRST, unit="count", period=SPAN, **agencies),
        "early_all_then": spent("wa/spending-agencies/all_funds_programs", EARLY, "FY2020", **agencies),
        "infants": db.figure(ONE, "wa/spending-care/care_budget_items", "Infant and toddler program moved from the schools budget", "2019-21", unit="usd", period="September 2020 to June 2021", source_id="wa/spending-care"),
        "early_all_now": spent("wa/spending-agencies/all_funds_programs", EARLY, LAST, **agencies),
        "insurance": db.figure("SELECT SUM(amount) FROM payments WHERE agency = 'Children, Youth, and Families' AND vendor = 'DES RISK MGMT SELF INSUR CLAIM' AND fiscal_year = 2025",
                               unit="usd", period=year[LAST], source_id="wa/payments"),
        "insurance_added": db.figure(ONE, "wa/budget-operating/operating_dcyf_liability_premium", "", "2025-27", unit="usd", period="July 2025 to June 2027", source_id="wa/budget-operating"),
        # Health, long-term care and the rest.
        "care_two_then": pair(AGENCY, "WA State Health Care Authority", "Long-Term Care", FIRST, **detail),
        "care_two_now": pair(AGENCY, "WA State Health Care Authority", "Long-Term Care", LAST, **detail),
        "health_then": spent(AGENCY, "WA State Health Care Authority", FIRST, **detail),
        "health_now": spent(AGENCY, "WA State Health Care Authority", LAST, **detail),
        "long_then": spent(AGENCY, "Long-Term Care", FIRST, **detail),
        "long_now": spent(AGENCY, "Long-Term Care", LAST, **detail),
        "food_then": spent(AGENCY, "Economic Services Administration", FIRST, **detail),
        "food_now": spent(AGENCY, "Economic Services Administration", LAST, **detail),
        "med_people": db.figure(f"SELECT 100.0 * ({MEDICAL_NOW} / {MEDICAL_THEN} - 1)", unit="percent", period=SPAN, source_id="wa/spending-care", status="provisional"),
        "med_each": db.figure(f"SELECT 100.0 * (({ONE}) / {MEDICAL_NOW} / (({ONE}) / {MEDICAL_THEN}) - 1)", "wa/spending-agencies/main_account_programs", "Health Care Authority / Medical Assistance", LAST,
                              "wa/spending-agencies/main_account_programs", "Health Care Authority / Medical Assistance", FIRST, unit="percent", period=SPAN, source_id="wa/spending-care", status="provisional"),
        "ltc_people": db.figure(f"SELECT 100.0 * ({closed_count('wa/spending-state-history/home_care_clients', 'wa/spending-state-history/nursing_home_clients')} / ({ONE}) - 1)", "wa/spending-care/care_people", "Long-term care", FIRST,
                                unit="percent", period=SPAN, source_id="wa/spending-care", status="provisional"),
        "food_line": db.figure(ONE, "wa/spending-care/care_budget_items", "Added to food and cash help in one line", AFTER, unit="usd", period=year[LAST], source_id="wa/spending-care"),
        # Everything else.
        "commerce_then": spent(AGENCY, "Department of Commerce", FIRST, **detail),
        "commerce_now": spent(AGENCY, "Department of Commerce", LAST, **detail),
        "revenue_then": spent(AGENCY, "Department of Revenue", FIRST, **detail),
        "revenue_now": spent(AGENCY, "Department of Revenue", LAST, **detail),
        "offices_cents": db.figure(f"SELECT 100.0 * (({ONE}) - ({ONE}) + ({ONE}) - ({ONE})) / (({ONE}) - ({ONE}))",
                                   *[p for m, c in ((AGENCY, "Department of Commerce"), (AGENCY, "Department of Revenue"), (MAIN, "Government operations"))
                                     for y in (LAST, FIRST) for p in (m, c, y)], unit="count", period=SPAN, **detail),
        "schools_now": spent(MAIN, "Public schools", LAST, **records),
        "schools_up": rate(MAIN, "Public schools", **records),
        # What it bought. These counts start in 2020.
        "home_care": rate("wa/spending-state-history/home_care_clients", start="FY2020", **records),
        "child_care": rate("wa/spending-state-history/child_care_households", start="FY2020", **records),
        "people_2020": rate("wa/about-income-and-inflation/population_april", start="FY2020", source_id="wa/about-income-and-inflation"),
        # State jobs.
        "jobs_up": rate("wa/spending-state-history/state_fte", **records),
        "jobs_rest": db.figure(f"SELECT 100.0 * ((({ONE}) - ({ONE})) / (({ONE}) - ({ONE})) - 1)",
                               *[p for y in (LAST, FIRST) for c in ("", UW) for p in ("wa/spending-agencies/state_staff_by_agency", c, y)], unit="percent", period=SPAN, **agencies),
        "jobs_down": db.figure(f"SELECT 100.0 * (1 - ({ONE}) / ({ONE}))", "wa/spending-state-history/state_fte", "", "FY2026", "wa/spending-state-history/state_fte", "", LAST, unit="percent", period="2025 to 2026", **records),
        # Every added dollar, by type.
        "grant_cents": cents("wa/spending-state/state_spending_by_type", ["Grants, benefits and services for people"], "", **types),
        "pay_cents": cents("wa/spending-state/state_spending_by_type", ["Pay", "Benefits for employees"], "", **types),
        "contract_cents": cents("wa/spending-state/state_spending_by_type", ["Professional contracts"], "", **types),
        "contracts_then": db.figure(ONE, "wa/spending-state/state_spending_by_type", "Professional contracts", BEFORE, unit="usd", period="July 2017 to June 2019", **detail),
        "contracts_now": db.figure(ONE, "wa/spending-state/state_spending_by_type", "Professional contracts", AFTER, unit="usd", period="July 2023 to June 2025", **detail),
        "uw_then": db.figure(ONE, "wa/spending-agencies/professional_contracts_by_agency", UW, BEFORE, unit="usd", period="July 2017 to June 2019", **agencies),
        "uw_now": db.figure(ONE, "wa/spending-agencies/professional_contracts_by_agency", UW, AFTER, unit="usd", period="July 2023 to June 2025", **agencies),
        # The same question with federal money.
        "all_then": spent(ALL, "", FIRST, **records),
        "all_now": spent(ALL, "", LAST, **records),
        "all_rose": rate(ALL, **records),
    }

    def value(measure, category, period):
        return db.value(ONE, measure, category, period)

    def grew(measure, category, start=FIRST, end=LAST):
        return value(measure, category, end) - value(measure, category, start)

    # The words lean on these facts, so stop if one changes.
    for start in range(2014, 2025):
        parts = {"care": db.value(beyond(AGENCY, *CARE, start=f"FY{start}"))}
        for row in db.rows("SELECT DISTINCT category FROM figures WHERE measure_id = ? AND category NOT IN ('', 'Social and Health Services', 'Other health and human services')", MAIN):
            parts[row["category"]] = db.value(beyond(MAIN, row["category"], start=f"FY{start}"))
        if max(parts, key=parts.get) != "care":
            raise AnswerError(f"care is not the largest part of the growth from {start}")
        if start == 2014 and not 0.9 < parts["Public schools"] / parts["care"] < 1:
            raise AnswerError("from 2014 schools no longer grew almost as much as care")
    federal = [r["category"] for r in db.rows("SELECT DISTINCT category FROM figures WHERE measure_id = ? AND category <> ''", ALL)]
    if max(federal, key=lambda c: db.value(beyond(ALL, c))) != "Human services":
        raise AnswerError("with federal money, human services no longer grew most")
    if display(figures["all_rose"]) != display(figures["rose"]):
        raise AnswerError("spending with and without federal money no longer rose by the same percentage")
    if not figures["inflation"].value < figures["schools_up"].value < figures["keep_up"].value:
        raise AnswerError("school spending is no longer between inflation and inflation with population growth")
    if max((r["category"] for r in db.rows("SELECT category FROM figures WHERE measure_id = ? AND period = ? AND category <> '' ORDER BY value DESC LIMIT 1", MAIN, LAST))) != "Public schools":
        raise AnswerError("schools are no longer the biggest cost")
    if not 2.7 < figures["children_now"].value / figures["children_then"].value < 3.3:
        raise AnswerError("the children's department no longer tripled")
    early = {y: (value("wa/spending-agencies/main_account_programs", EARLY, f"FY{y}"), value("wa/spending-agencies/all_funds_programs", EARLY, f"FY{y}")) for y in range(2019, 2026)}
    if not (early[2022][0] / early[2022][1] < 0.4 and early[2025][0] / early[2025][1] > 0.75):
        raise AnswerError("the main account no longer took over child care from other money after 2022")
    if early[2025][1] / early[2020][1] < 2.4:
        raise AnswerError("child care grew less than the page says")
    if value(AGENCY, "Mental Health", LAST) / value(AGENCY, "Mental Health", FIRST) < 1.7 or value(AGENCY, "Department of Health", LAST) < 3.5 * value(AGENCY, "Department of Health", FIRST):
        raise AnswerError("state hospitals or public health grew less than the page says")
    staff = "wa/spending-agencies/state_staff_by_agency"
    if not 0.31 < grew(staff, UW) / grew(staff, "") < 0.36:
        raise AnswerError("the University of Washington is no longer about a third of the added jobs")
    hospital = grew("wa/spending-agencies/university_staff_by_program", "Hospitals", BEFORE, AFTER) / grew("wa/spending-agencies/university_staff_by_program", "", BEFORE, AFTER)
    if not 0.38 < hospital < 0.46:
        raise AnswerError("hospitals are no longer about four in ten of the jobs the university added")
    if (value("wa/spending-state-history/state_fte", "Education", LAST) - value("wa/spending-state-history/state_fte", "Education", "FY2026")) / (value("wa/spending-state-history/state_fte", "", LAST) - value("wa/spending-state-history/state_fte", "", "FY2026")) < 0.85:
        raise AnswerError("the drop in state jobs in 2026 was no longer nearly all in education")
    contracts = grew("wa/spending-agencies/professional_contracts_by_agency", UW, BEFORE, AFTER) / (figures["contracts_now"].value - figures["contracts_then"].value)
    if not 0.45 < contracts < 0.55:
        raise AnswerError("the university no longer reported about half of the rise in contracts")
    elsewhere = [value("wa/spending-agencies/professional_contracts_by_agency", "", y) - value("wa/spending-agencies/professional_contracts_by_agency", UW, y) for y in (BEFORE, AFTER)]
    if not 2.1 < elsewhere[1] / elsewhere[0] < 2.7:
        raise AnswerError("contracts outside the university no longer more than doubled")
    for y in ("FY2024", LAST):
        if value(MAIN, "", y) <= value("wa/spending-state-history/outlook_cash_revenue", "", y):
            raise AnswerError("the state no longer spent more than it collected every year since 2024")
    if not figures["keep_up"].value < figures["income_rose"].value < figures["rose"].value:
        raise AnswerError("incomes no longer grew by less than main account spending")
    treatment = [sum(value("wa/spending-agencies/main_account_programs", f"Health Care Authority / {c}", y) for c in ("Mental Health", "Alcohol And Substance Abuse")) for y in (FIRST, LAST)]
    if treatment[1] < 2.1 * treatment[0]:
        raise AnswerError("mental health and drug treatment no longer more than doubled")
    covered = {y: sum(value(m, "", f"FY{y}") for m in ("wa/spending-state-history/medical_families", "wa/spending-state-history/medical_aged_disabled")) for y in (2020, 2023, 2025)}
    if not covered[2020] < covered[2025] < covered[2023]:
        raise AnswerError("the number of people on Apple Health no longer jumped and then fell")
    if not 1.9 < figures["jobs_rest"].value / figures["people"].value < 2.4 or not figures["jobs_up"].value > 2 * figures["people"].value:
        raise AnswerError("state jobs no longer grew about twice as fast as the population")
    if not value(AGENCY, "Economic Services Administration", LAST) > 2.5 * value(AGENCY, "Economic Services Administration", FIRST):
        raise AnswerError("food and cash help grew less than the page says")

    care = sorted((Point(label, db.value(beyond(AGENCY, category)), highlight=True, part_of=GROUP) for category, label in CARE.items()), key=lambda p: -p.value)
    others = sorted((Point(label, db.value(beyond(measure, category))) for label, measure, category in OTHERS), key=lambda p: -p.value)
    learning = Point("Schools and colleges", db.value(beyond(MAIN, "Public schools", "Higher education", "Other education")))
    rest = figures["extra"].value - sum(p.value for p in (*care, *others, learning))
    if abs(sum(p.value for p in care) - figures["care_extra"].value) > 1 or not 0 < rest < 4e8 or not 0 < learning.value < 2e8:
        raise AnswerError("the pieces of the extra spending changed; look at the first chart again")

    steps = [Point("2019", figures["spent_then"].value, note="Total"), Point("Inflation and more residents", figures["explained"].value),
             Point(GROUP, figures["care_extra"].value, highlight=True), Point("Everything else", figures["extra"].value - figures["care_extra"].value),
             Point("2025", figures["spent_now"].value, note="Total")]
    if abs(sum(p.value for p in steps[:-1]) - steps[-1].value) > 1:
        raise AnswerError("the steps do not add up to 2025 spending")

    served = []
    for measure, label, words, start, end in SERVED:
        before, now = value(measure, "", start), value(measure, "", end)
        served.append(Point(label, 100 * (now / before - 1), sub=f"{before:,.0f} to {now:,.0f} {words}", highlight=measure in ("wa/spending-state-history/home_care_clients", "wa/spending-state-history/child_care_households")))
    served.sort(key=lambda p: -p.value)

    def jobs(*names):
        return sum(grew(staff, n) for n in names)

    social = ("Mental Health", "Long-Term Care", "Developmental Disabilities", "Economic Services Administration", "Administration/Support Svcs", "Special Commitment Center",
              "Consolidated Field Services", "Vocational Rehabilitation", "Information System Services")
    colleges = ("Community/Technical College System", "Washington State University", "Western Washington University", "Eastern Washington University",
                "Central Washington University", "The Evergreen State College", "Student Achievement Council")
    outdoors = ("Dept of Fish and Wildlife", "Department of Natural Resources", "Department of Ecology", "State Parks and Recreation Comm")
    offices = ("Office of the Attorney General", "Department of Commerce", "Office of Financial Management", "Department of Revenue", "Dept of Enterprise Services")
    roads = ("Department of Transportation", "Washington State Patrol", "Department of Licensing")
    hired = [
        Point(UW, jobs(UW), highlight=True), Point("Other public colleges", jobs(*colleges)), Point("Social and Health Services", jobs(*social), sub="state hospitals, long-term care, food and cash help"),
        Point("State lawyers, budget, housing and tax offices", jobs(*offices)),
        Point("Forests, fish, parks and environment", jobs(*outdoors)), Point("Public health", jobs("Department of Health")),
        Point("Children, Youth, and Families", jobs("Children, Youth, and Families")), Point("Roads, ferries and State Patrol", jobs(*roads)),
    ]
    hired.sort(key=lambda p: -p.value)
    hired.append(Point("Everything else", grew(staff, "") - sum(p.value for p in hired), sub="unemployment and paid leave, prisons, health coverage, courts"))
    if max(social, key=lambda n: grew(staff, n)) != "Mental Health":
        raise AnswerError("state hospitals no longer added the most jobs in Social and Health Services")

    kinds = {"Grants, benefits and services for people": ["Grants, benefits and services for people"], "Pay and benefits for state workers": ["Pay", "Benefits for employees"],
             "Goods and other services": ["Goods and other services"], "Outside experts": ["Professional contracts"], "Debt payments": ["Debt payments"]}
    total = grew("wa/spending-state/state_spending_by_type", "", BEFORE, AFTER)
    dollar = [Point(label, 100 * sum(grew("wa/spending-state/state_spending_by_type", k, BEFORE, AFTER) for k in names) / total,
                    highlight=label.startswith(("Pay", "Outside"))) for label, names in kinds.items()]
    dollar.append(Point("Everything else", 100 - sum(p.value for p in dollar)))
    if not 0 < dollar[-1].value < 3:
        raise AnswerError("the types of spending changed; look at the chart again")

    charts = {
        "reasons": Chart("bars", "Where the main account's extra {extra} went: 2025 spending beyond what inflation and population growth explain since 2019", "usd",
                         [Series("Extra spending", [*care, *others, learning, Point("Everything else", rest)])],
                         ["wa/spending-state", "wa/spending-state-history", "wa/about-income-and-inflation"],
                         note="The blue bars, from child care to state mental hospitals, add up to care and other help for people. Everything else includes prisons, courts and debt payments. Rounded amounts may not add up exactly."),
        "parts": Chart("steps", "How yearly spending from the state's main account grew from 2019 to 2025", "usd", [Series("Main account", steps)],
                       ["wa/spending-state-history", "wa/spending-state", "wa/about-income-and-inflation"],
                       note="Leaves out federal money. Rounded amounts may not add up exactly."),
        "early": Chart("columns", "What the children's department spent on child care and preschool from the main account", "usd",
                       [db.series("Main account", "SELECT SUBSTR(period, 3), value FROM figures WHERE government_id = 'wa' AND measure_id = 'wa/spending-agencies/main_account_programs' "
                                  "AND category = ? AND period BETWEEN ? AND ? ORDER BY period", EARLY, FIRST, LAST)],
                       ["wa/spending-agencies"], noun="Year ending in June", note="Not adjusted for inflation. Leaves out federal money."),
        "served": Chart("bars", "Change from 2020 to 2025 in how many people get care and other help", "percent", [Series("Change", served)], ["wa/spending-state-history"],
                        plus=True, noun="Service", note="Yearly averages, whatever money paid for them. Counts made the same way start in 2020."),
        "jobs": Chart("bars", "Where the added state jobs were, 2019 to 2025", "count", [Series("Jobs added", hired)], ["wa/spending-agencies"], noun="Agency",
                      note="Full-time jobs worked over the year, whatever money pays for them. School district staff are not included."),
        "types": Chart("bars", "Cents of every added dollar of state spending", "count", [Series("Cents", dollar)], ["wa/spending-state"], noun="Type of spending",
                       suffix="¢", note="All day-to-day state spending, federal money included. Compares the two years that ended in June 2019 with the two that ended in June 2025."),
    }
    return PageData(topic="state", figures=figures, charts=charts)
