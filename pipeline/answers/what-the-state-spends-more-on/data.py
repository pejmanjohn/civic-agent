"""What grew in state spending since 2014 beyond prices and population, and what it bought.

Two counts of state spending appear, always by the same two names, and never share a line. "Total spending" is
every governmental fund in the state's yearly financial report, federal money included. "The main accounts" are the
Outlook funds in the Legislature's records, the ones lawmakers have to balance. The deficit page uses that name too.
Two sentences use something else and say so: the two-year budget for human services, and the share of growth the main
accounts paid for, which needs both sides from the Legislature's records. Years are labeled by the June they end in.
"""

from answers import PageData, AnswerError, Chart, Database, Point, Series


ONE = "SELECT value FROM figures WHERE government_id = 'wa' AND measure_id = ? AND category = ? AND period = ?"
RATE = f"SELECT 100.0 * (({ONE}) / ({ONE}) - 1)"
ALL, LAWMAKERS, BUDGETED = "governmental_spending", "outlook_actual_spending", "budgeted_spending"
CARE = ("Social and Health Services", "Other health and human services")

# The agencies in the budget area, with what each does. The rest are added together.
AGENCIES = {
    "Washington State Health Care Authority": ("Health Care Authority", "Apple Health and mental health care"),
    "Department of Social and Health Services": ("Social and Health Services", "long-term care, disability services, state hospitals, cash aid"),
    "Department of Children, Youth, and Families": ("Children, Youth, and Families", "child care, early learning, foster care"),
    "Department of Corrections": ("Corrections", "prisons and supervision after release"),
    "Department of Health": ("Health", "public health and licensing"),
}
AREA = "government_id = 'wa' AND category IN ('Department of Social and Health Services', 'Other Human Services') AND period = '2025-27'"

SERVED = [  # measure, label, unit in words, period type, last period
    ("home_care_clients", "Long-term care at home or in the community", "people", "fiscal_year", "FY2026"),
    ("child_care_households", "Help paying for child care", "households, to 2025", "fiscal_year", "FY2025"),
    ("medical_aged_disabled", "Apple Health and similar aid, older and disabled residents", "people", "fiscal_year", "FY2026"),
    ("basic_food_households", "Food assistance", "households", "fiscal_year", "FY2026"),
    ("medical_families", "Apple Health, children and parents", "people", "fiscal_year", "FY2026"),
    ("common_school_fte", "Public school students", "full-time students", "school_year", "2025-26"),
    ("nursing_home_clients", "Nursing home care", "people", "fiscal_year", "FY2026"),
    ("prison_population", "Prisons and work release", "people", "fiscal_year", "FY2026"),
]



def name(period: str) -> str:
    return period.replace("FY", "")


def ratio(measure: str, start: str, end: str) -> str:
    """How many times larger a yearly statewide figure got, as SQL."""
    pick = "(SELECT value FROM figures WHERE government_id = 'wa' AND measure_id = '{}' AND category = '' AND period = '{}')"
    return f"{pick.format(measure, end)} / {pick.format(measure, start)}"


def kept_up(start: str, end: str, prices: str = "cpi_us") -> str:
    return f"({ratio(prices, start, end)}) * ({ratio('population_april', start, end)})"


def beyond(measure: str, categories: tuple, start: str, end: str, prices: str = "cpi_us") -> str:
    """Growth in dollars after taking out what prices and population explain, as SQL."""
    names = ", ".join(f"'{c}'" for c in categories)
    return (f"SELECT SUM(b.value - a.value * {kept_up(start, end, prices)}) FROM figures a "
            "JOIN figures b ON b.government_id = a.government_id AND b.measure_id = a.measure_id AND b.category = a.category "
            f"WHERE a.government_id = 'wa' AND a.measure_id = '{measure}' AND a.category IN ({names}) "
            f"AND a.period = '{start}' AND b.period = '{end}'")


def build(db: Database) -> PageData:
    source = {"source_id": "state_history"}
    mixed = {"source_id": "state_history", "status": "provisional"}  # uses 2026 prices
    first, last = "FY2014", "FY2026"

    def rate(measure, category, start, end, **extra):
        return db.figure(RATE, measure, category, end, measure, category, start,
                         **{"unit": "percent", "period": f"{name(start)} to {name(end)}", **source, **extra})

    def extra_dollars(measure, categories, start, end):
        return db.figure(beyond(measure, categories, start, end), unit="usd", period=f"{name(start)} to {name(end)}", **mixed)

    def extra_share(measure, categories, start, end):
        return db.figure(f"SELECT 100.0 * ({beyond(measure, categories, start, end)}) / ({beyond(measure, ('',), start, end)})",
                         unit="percent", period=f"{name(start)} to {name(end)}", **mixed)

    def income_share(period):
        return db.figure(f"SELECT 100.0 * ({ONE}) / ({ONE})", ALL, "", period, "personal_income", "", period,
                         unit="percent", exact=True, period=f"year ending June {name(period)}", **source)

    def jobs_rate(period):
        return db.figure(f"SELECT 10000.0 * ({ONE}) / ({ONE})", "state_fte", "", period, "population_april", "", period,
                         unit="count", period=f"year ending June {name(period)}", **source)

    drop = f"(({ONE}) - ({ONE}))"
    budget = {"source_id": "state_operating_budget", "period": "July 2025 to June 2027"}
    figures = {
        "spent": db.figure(ONE, ALL, "", last, unit="usd", period="July 2025 to June 2026", **source),
        "rose": rate(ALL, "", first, last),
        "extra": extra_dollars(ALL, ("",), first, last),
        "extra_seattle": db.figure(beyond(ALL, ("",), first, last, "cpi_seattle"), unit="usd", period="2014 to 2026", **mixed),
        "care_share": extra_share(ALL, ("Human services",), first, last),
        "care_extra": extra_dollars(ALL, ("Human services",), first, last),
        "care_extra_2015": extra_dollars(ALL, ("Human services",), "FY2015", last),
        "school_extra": extra_dollars(ALL, ("Education",), first, last),
        "general_rose": rate(ALL, "General government", first, last),
        "general_then": db.figure(ONE, ALL, "General government", first, unit="usd", period="year ending June 2014", **source),
        "general_now": db.figure(ONE, ALL, "General government", last, unit="usd", period="year ending June 2026", **source),
        "income_then": income_share(first),
        "income_now": income_share(last),
        "income_peak": income_share("FY2010"),
        "federal": db.figure(f"SELECT 100.0 * ({ONE}) / ({ONE})", "governmental_revenue", "Federal grants", last, "governmental_revenue", "", last,
                             unit="percent", period="year ending June 2026", **source),
        "authority": db.figure(ONE, "operating_total_revised_agency", "Washington State Health Care Authority", "2025-27", unit="usd", **budget),
        "authority_share": db.figure(f"SELECT 100.0 * ({ONE}) / (SELECT SUM(value) FROM figures WHERE measure_id = 'operating_total_revised' AND {AREA})",
                                     "operating_total_revised_agency", "Washington State Health Care Authority", "2025-27", unit="percent", **budget),
        "state_paid": db.figure(f"SELECT 100.0 * (SELECT SUM(value) FROM figures WHERE measure_id = 'operating_outlook_revised' AND {AREA}) "
                                f"/ (SELECT SUM(value) FROM figures WHERE measure_id = 'operating_total_revised' AND {AREA})", unit="percent", **budget),
        "children_rose": rate("operating_total_revised_agency", "Department of Children, Youth, and Families", "2019-21", "2025-27", **budget),
        "insurance": db.figure(ONE, "operating_dcyf_liability_premium", "", "2025-27", unit="usd", **budget),
        "budget_rose": rate("operating_total_revised", "", "2019-21", "2025-27", **budget),
        "dshs_rose": rate(LAWMAKERS, CARE[0], first, "FY2025"),
        "others_rose": rate(LAWMAKERS, CARE[1], first, "FY2025"),
        "law_rose": rate(LAWMAKERS, "", first, "FY2025"),
        "all_rose_2025": rate(ALL, "", first, "FY2025"),
        "law_care": extra_share(LAWMAKERS, CARE, first, "FY2025"),
        "law_school": extra_share(LAWMAKERS, ("Public schools",), first, "FY2025"),
        "law_care_2019": extra_share(LAWMAKERS, CARE, "FY2019", "FY2025"),
        "from_state": db.figure(f"SELECT 100.0 * ({beyond(LAWMAKERS, CARE, first, 'FY2025')}) / ({beyond(BUDGETED, CARE, first, 'FY2025')})",
                                unit="percent", period="2014 to 2025", **source),
        "state_levy": db.figure(f"SELECT ({ONE}) - ({ONE})", "property_tax_billed", "State schools", "2018", "property_tax_billed", "State schools", "2017",
                                unit="usd", period="2017 to 2018", source_id="property_tax"),
        "local_levy": db.figure(f"SELECT ({ONE}) - ({ONE})", "property_tax_billed_by_type", "School enrichment levies", "2018",
                                "property_tax_billed_by_type", "School enrichment levies", "2019", unit="usd", period="2018 to 2019", source_id="property_tax"),
        "home_care": rate("home_care_clients", "", "FY2020", last),
        "students": db.figure(f"SELECT -100.0 * (({ONE}) / ({ONE}) - 1)", "common_school_fte", "", "2025-26", "common_school_fte", "", "2019-20",
                              unit="percent", exact=True, period="2019-20 to 2025-26", **source),
        "people": rate("population_april", "", "FY2020", last, source_id="prices_and_incomes"),
        "care_rose_2020": rate(ALL, "Human services", "FY2020", last),
        "prices_2020": rate("cpi_us", "", "FY2020", last, source_id="prices_and_incomes", status="provisional"),
        "adults_2020": db.figure(ONE, "medical_low_income_adults", "", "FY2020", unit="count", period="year ending June 2020", **source),
        "adults_2023": db.figure(ONE, "medical_low_income_adults", "", "FY2023", unit="count", period="year ending June 2023", **source),
        "adults_2024": db.figure(ONE, "medical_low_income_adults", "", "FY2024", unit="count", period="year ending June 2024", **source),
        "jobs": db.figure(ONE, "state_fte", "", last, unit="count", period="July 2025 to June 2026", **source),
        "jobs_rose": rate("state_fte", "", "FY2022", "FY2025"),
        "jobs_fell": db.figure(f"SELECT 100.0 * {drop} / ({ONE})", "state_fte", "", "FY2025", "state_fte", "", last, "state_fte", "", "FY2025",
                               unit="percent", exact=True, period="2025 to 2026", **source),
        "colleges": db.figure(f"SELECT 100.0 * {drop} / {drop}", "state_fte", "Education", "FY2025", "state_fte", "Education", last,
                              "state_fte", "", "FY2025", "state_fte", "", last, unit="percent", period="2025 to 2026", **source),
        "rate_2008": jobs_rate("FY2008"), "rate_2014": jobs_rate(first), "rate_2022": jobs_rate("FY2022"),
        "rate_2025": jobs_rate("FY2025"), "rate_2026": jobs_rate(last),
        "last_year": rate(ALL, "", "FY2025", last, exact=True),
        "last_keep": db.figure(f"SELECT 100.0 * ({kept_up('FY2025', last)} - 1)", unit="percent", exact=True, period="2025 to 2026",
                               source_id="prices_and_incomes", status="provisional"),
    }

    # The words lean on these facts, so stop if one changes.
    areas = [r["category"] for r in db.rows("SELECT DISTINCT category FROM figures WHERE measure_id = ? AND category <> ''", ALL)]
    shares = {}
    for year in range(2008, 2025):
        parts = {a: db.value(beyond(ALL, (a,), f"FY{year}", last)) for a in areas}
        if max(parts, key=parts.get) != "Human services":
            raise AnswerError(f"human services is not the largest part from {year}")
        shares[year] = 100 * parts["Human services"] / db.value(beyond(ALL, ("",), f"FY{year}", last))
    if min(shares, key=shares.get) != 2014 and min(shares.values()) < figures["care_share"].value - 0.5:
        raise AnswerError("another starting year gives human services a smaller share")
    seattle = {a: db.value(beyond(ALL, (a,), first, last, "cpi_seattle")) for a in areas}
    if max(seattle, key=seattle.get) != "Human services":
        raise AnswerError("human services is not the largest part with Seattle prices")
    if db.value(beyond(LAWMAKERS, ("Public schools",), "FY2019", "FY2025")) >= 0:
        raise AnswerError("school spending beat prices and population since 2019; rewrite that section")
    grew = {}
    for category in AGENCIES:
        before, now = (db.value(ONE, "operating_total_revised_agency", category, period) for period in ("2019-21", "2025-27"))
        insured = figures["insurance"].value if category.startswith("Department of Children") else 0
        grew[category] = (now - insured) / before
        if insured and not 0.23 < insured / (now - before) < 0.27:
            raise AnswerError("the insurance payment is no longer about a quarter of the increase")
    if not max(grew, key=grew.get).startswith("Department of Children"):
        raise AnswerError("another agency grew faster than Children, Youth, and Families without the insurance payment")
    peak = db.rows("SELECT s.period FROM figures s JOIN figures i ON i.government_id = s.government_id AND i.period = s.period AND i.measure_id = 'personal_income' "
                   "WHERE s.government_id = 'wa' AND s.measure_id = ? AND s.category = '' ORDER BY s.value / i.value DESC LIMIT 1", ALL)
    if peak[0]["period"] != "FY2010":
        raise AnswerError("the year with the highest share of income moved")

    def yearly(label, measure, start=first, end=last, category=""):
        series = db.series(label, "SELECT period, value FROM figures WHERE government_id = 'wa' AND measure_id = ? AND category = ? "
                           "AND period_type = 'fiscal_year' AND period BETWEEN ? AND ? ORDER BY period", measure, category, start, end)
        return Series(label, [Point(name(p.label), p.value) for p in series.points])

    def pace(title, label, measure, end, note, sources):
        return Chart("pace", title, "usd", [yearly(label, measure, end=end)], sources, note=note,
                     prices=yearly("Prices", "cpi_us", end=end), people=yearly("People", "population_april", end=end))

    start_total, end_total = db.value(ONE, ALL, "", first), db.value(ONE, ALL, "", last)
    prices = start_total * (db.value(f"SELECT {ratio('cpi_us', first, last)}") - 1)
    people = start_total * (db.value(f"SELECT {kept_up(first, last)}") - 1) - prices
    named = {"Human services": "Human services, beyond inflation and population growth", "Education": "Education, beyond inflation and population growth", "General government": "General government, beyond inflation and population growth"}
    steps = [Point("2014", start_total, note="Total"), Point("Inflation", prices), Point("More people", people),
             *(Point(label, db.value(beyond(ALL, (area,), first, last)), highlight=area == "Human services") for area, label in named.items()),
             Point("Everything else, beyond that", db.value(beyond(ALL, tuple(a for a in areas if a not in named), first, last))),
             Point("2026", end_total, note="Total")]
    if abs(sum(p.value for p in steps[:-1]) - end_total) > 3e6:
        raise AnswerError("the parts do not add up to the change in spending")

    def agency(category, period):
        return db.value(ONE, "operating_total_revised_agency", category, period)

    inside = [Point(label, agency(category, "2025-27"), highlight=label == "Health Care Authority", sub=does) for category, (label, does) in AGENCIES.items()]
    whole = db.value(f"SELECT SUM(value) FROM figures WHERE measure_id = 'operating_total_revised' AND {AREA}")
    inside.append(Point("Everything else", whole - sum(p.value for p in inside), sub="workers' compensation, job services, veterans"))
    if inside[-1].value > inside[3].value:
        raise AnswerError("the agencies left out are too large to lump together")

    served = []
    for measure, label, words, kind, end in SERVED:
        start = "FY2020" if kind == "fiscal_year" else "2019-20"
        before, now = db.value(ONE, measure, "", start), db.value(ONE, measure, "", end)
        served.append(Point(label, 100 * (now / before - 1), sub=f"{before:,.0f} to {now:,.0f} {words}", highlight=measure == "home_care_clients"))
    served.sort(key=lambda p: -p.value)

    def since(label, measure, start="FY2008"):
        points = yearly(label, measure, start=start).points
        return Series(label, [Point(p.label, 100 * (p.value / points[0].value - 1)) for p in points])

    def wave(label, categories):
        return Series(label, [Point(str(y), db.value(beyond(LAWMAKERS, categories, first, f"FY{y}"))) for y in range(2014, 2026)])

    income = db.series("Share of income", "SELECT s.period, 100.0 * s.value / i.value FROM figures s JOIN figures i ON i.government_id = s.government_id "
                       "AND i.period = s.period AND i.measure_id = 'personal_income' WHERE s.government_id = 'wa' AND s.measure_id = ? AND s.category = '' ORDER BY s.period", ALL)
    charts = {
        "all": pace("Total state spending, federal money included", "Total spending", ALL, last,
                    "Years end in June. Leaves out programs that support themselves, such as unemployment insurance and the lottery. "
                    "The 2026 comparison is provisional because October 2025 prices were never published.",
                    ["state_history", "prices_and_incomes"]),
        # The unit is "count" with a percent sign because percent labels are rounded to whole numbers, and 11.6 and 11.9 would both
        # read 12%. Columns, because the label at the end of a line is always rounded.
        "income": Chart("columns", "Total state spending as a percentage of all residents' income", "count",
                        [Series("Share of income", [Point(name(p.label), p.value, highlight=p.label in (first, last)) for p in income.points])],
                        ["state_history", "prices_and_incomes"], noun="Year ending in June", suffix="%",
                        note="Income is before taxes. It counts wages, business income, investments and benefits, but not capital gains."),
        "parts": Chart("steps", "How yearly total spending grew from 2014 to 2026", "usd", [Series("Total spending", steps)],
                       ["state_history", "prices_and_incomes"],
                       note="\"Beyond that\" means growth beyond what inflation and population growth would explain. Education includes public colleges."),
        "inside": Chart("bars", "The two-year budget for human services, July 2025 to June 2027", "usd", [Series("Budget", inside)],
                        ["state_operating_budget"], noun="Agency",
                        note="This is a budget, not money already spent. It includes federal money."),
        "lawmakers": pace("Spending from the main accounts", "Spending from the main accounts", LAWMAKERS, "FY2025",
                          "Years end in June. Leaves out federal money. 2025 is the last year with final records by area.", ["state_history", "prices_and_incomes"]),
        "waves": Chart("lines", "Growth in the main accounts since 2014, beyond inflation and population growth", "usd",
                       [wave("Human services", CARE), wave("K-12 schools", ("Public schools",))], ["state_history", "prices_and_incomes"],
                       lead="Human services", noun="Year ending in June"),
        "served": Chart("bars", "How enrollment and caseloads changed from 2020 to 2026", "percent", [Series("Change", served)], ["state_history"],
                        plus=True, noun="Service", note="Yearly averages. Some programs count people and others count households. Child care ends in 2025, the last year with a final count."),
        "jobs": Chart("lines", "Percent change since 2008 in paid state work and in population", "percent",
                      [since("Paid state work", "state_fte"), since("Population", "population_april")], ["state_history", "prices_and_incomes"],
                      lead="Paid state work", plus=True, noun="Year ending in June",
                      note="Work is counted as full-time jobs, so two half-time jobs count as one. Local school staff are not included."),
    }

    return PageData(
        topic="state",
        figures=figures,
        charts=charts,
    )
