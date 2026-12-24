"""State and local taxes against three kinds of paycheck: all income, average pay and the typical household."""

from answers import PageData, AnswerError, Chart, Database, PlaceRow, Places, Point, Series


START, END, FIRST = "2019", "2025", "2002"
FY_FIRST, FY_START, FY_BEFORE, FY_END = "FY2008", "FY2019", "FY2025", "FY2026"
# Household income is one Census series on the whole page, the one-year American Community Survey, which has a margin of error
# for every year and no figure for 2020. The Census small-area estimates and the state's own series are different programs.
# Never put two of them in one comparison.
SURVEY_FIRST = "2005"
RANKED = "FY2022"

PRICE = """(SELECT value FROM figures WHERE government_id = 'wa' AND measure_id = 'cpi_us' AND category = ''
             AND period_type = '{kind}' AND period = {period})"""
# One calendar-year measure for one place, in 2025 dollars. Property tax is per resident.
REAL = f"""
    WITH amounts AS (
        SELECT f.government_id AS place, f.measure_id AS measure, f.period AS year,
               f.value / CASE f.measure_id WHEN 'property_tax_billed' THEN (
                   SELECT p.value FROM figures p WHERE p.government_id = f.government_id AND p.measure_id = 'population_april'
                   AND p.category = '' AND p.period_type = 'fiscal_year' AND p.period = 'FY' || f.period) ELSE 1 END
               * {PRICE.format(kind='calendar_year', period="'2025'")} / {PRICE.format(kind='calendar_year', period='f.period')} AS real
        FROM figures f WHERE f.category = '' AND f.period_type IN ('calendar_year', 'tax_year') AND f.period >= '2002'
             AND f.measure_id IN ('property_tax_billed', 'average_annual_pay', 'acs_median_household_income', 'median_hourly_wage',
                                  'personal_income_per_capita')
    )
"""
TAX, PAY, HOME, WAGE, INCOME = ("property_tax_billed", "average_annual_pay", "acs_median_household_income", "median_hourly_wage",
                                "personal_income_per_capita")
CHANGE = "SELECT {sign}100.0 * (b.real / a.real - 1) FROM amounts a JOIN amounts b ON b.place = a.place AND b.measure = a.measure " \
         "WHERE a.place = ? AND a.measure = ? AND a.year = ? AND b.year = ?"
# Real change in household income between two survey years, moved by some part of the margin of error of that change. The margin
# is the Census Bureau's rule for two independent surveys: the square root of the two margins squared and added.
SURVEY = """
    WITH v AS (
        SELECT a.value * q.value / p.value AS was, b.value AS now, ma.value * q.value / p.value AS was_margin, mb.value AS now_margin
        FROM figures a JOIN figures b ON b.government_id = a.government_id AND b.measure_id = a.measure_id
        JOIN figures ma ON ma.government_id = a.government_id AND ma.measure_id = a.measure_id || '_moe' AND ma.period = a.period
        JOIN figures mb ON mb.government_id = a.government_id AND mb.measure_id = a.measure_id || '_moe' AND mb.period = b.period
        JOIN figures p ON p.government_id = 'wa' AND p.measure_id = 'cpi_us' AND p.category = '' AND p.period_type = 'calendar_year' AND p.period = a.period
        JOIN figures q ON q.government_id = 'wa' AND q.measure_id = 'cpi_us' AND q.category = '' AND q.period_type = 'calendar_year' AND q.period = b.period
        WHERE a.government_id = 'wa' AND a.measure_id = 'acs_median_household_income' AND a.period = ? AND b.period = ?
    )
    SELECT 100.0 * (now - was + ? * sqrt(was_margin * was_margin + now_margin * now_margin)) / was FROM v
"""
# Dollars of tax for every $1,000 of residents' income, the unit the comparison with other states uses.
SHARE = "SELECT 1000.0 * t.value / i.value FROM figures t JOIN figures i ON i.government_id = t.government_id AND i.period = t.period " \
        "AND i.measure_id = 'personal_income' AND i.category = '' WHERE t.government_id = 'wa' AND t.category = '' AND t.measure_id = ? " \
        "AND i.period_type = ? AND t.period = ?"
STATE = "SELECT value FROM figures WHERE government_id = 'wa' AND measure_id = ? AND category = ? AND period_type = 'fiscal_year' AND period = ?"
KINDS = {
    "Retail sales and use": "Sales tax",
    "Business and occupation": "Tax on business receipts",
    "Property tax": "State property tax, for schools",
    "Excise taxes": "Excise taxes, such as on capital gains and home sales",
    "Motor vehicle and fuel": "Gas tax and other vehicle taxes",
    "Insurance premiums": "Tax on insurance premiums",
    "Public utilities": "Tax on utilities",
    "Gift and inheritance": "Estate tax",
    "Liquor, beer, and wine": "Liquor, beer and wine",
    "Cigarette and tobacco": "Cigarettes and tobacco",
    "Other taxes": "Other taxes",
}


def build(db: Database) -> PageData:
    def change(measure, start, end, *, source, sign="", place="wa"):
        return db.figure(REAL + CHANGE.format(sign=sign), place, measure, start, end, unit="percent", period=f"{start} to {end}", source_id=source)

    def share(period, measure="governmental_taxes", kind="fiscal_year", source="state_history"):
        return db.figure(SHARE, measure, kind, period, unit="usd", period=period, source_id=source)

    def compared(measure, category="", *, unit, period=RANKED):
        return db.figure(STATE, measure, category, period, unit=unit, period=period, source_id="tax_comparison")

    shares = db.rows("SELECT t.period, 1000.0 * t.value / i.value AS share FROM figures t JOIN figures i ON i.government_id = t.government_id "
                     "AND i.period = t.period AND i.period_type = 'fiscal_year' AND i.measure_id = 'personal_income' AND i.category = '' "
                     "WHERE t.government_id = 'wa' AND t.measure_id = 'governmental_taxes' AND t.category = '' ORDER BY share")
    low, high = shares[0]["period"], shares[-1]["period"]

    def survey(start, end, margin):
        """The low (-1) or high (1) end of the real change in household income, at the survey's 90 percent confidence."""
        return db.figure(SURVEY, start, end, margin, unit="percent", period=f"{start} to {end}", source_id="prices_and_incomes", exact=True)

    growth = "SELECT 100.0 * (b.value / a.value - 1) FROM figures a JOIN figures b ON b.government_id = a.government_id AND " \
             "b.measure_id = a.measure_id AND b.category = a.category AND b.period_type = a.period_type WHERE a.government_id = 'wa' " \
             "AND a.measure_id = ? AND a.category = ? AND a.period_type = ? AND a.period = ? AND b.period = ?"
    # Three points, because the state's revised population estimates for 2015 move small counties by a point or two.
    beat = REAL + "SELECT COUNT(*) FROM (SELECT place, MAX(CASE measure WHEN 'property_tax_billed' THEN ratio END) AS tax, " \
                  "MAX(CASE measure WHEN 'average_annual_pay' THEN ratio END) AS pay FROM (SELECT a.place, a.measure, b.real / a.real AS ratio " \
                  "FROM amounts a JOIN amounts b ON b.place = a.place AND b.measure = a.measure WHERE a.place LIKE 'county:%' " \
                  "AND a.year = ? AND b.year = ?) GROUP BY place) WHERE tax > pay + 0.03"

    figures = {
        "share_now": share(FY_END),
        "share_low": share(low),
        "share_high": share(high),
        "share_before": share(FY_BEFORE),
        "taxes": db.figure(STATE, "governmental_taxes", "", FY_END, unit="usd", period="July 2025 to June 2026", source_id="state_history"),
        "income": db.figure(STATE, "personal_income", "", FY_END, unit="usd", period="July 2025 to June 2026", source_id="prices_and_incomes"),
        "property_share": share(END, TAX, "calendar_year", "property_tax"),
        "pay_up": change(PAY, START, END, source="average_pay"),
        "home_up": change(HOME, START, END, source="prices_and_incomes"),
        "home_raise": db.figure(growth, HOME, "", "calendar_year", START, END, unit="percent", period="2019 to 2025", source_id="prices_and_incomes"),
        "home_low": survey(START, END, -1),
        "home_high": survey(START, END, 1),
        "home_before": change(HOME, "2015", START, source="prices_and_incomes"),
        "home_2018": change(HOME, "2018", END, source="prices_and_incomes"),
        "home_long": change(HOME, SURVEY_FIRST, END, source="prices_and_incomes"),
        "model_behind": db.figure(REAL.replace("'acs_median_household_income'", "'median_household_income'") + CHANGE.format(sign="-"), "wa",
                                  "median_household_income", START, END, unit="percent", period="2019 to 2025", source_id="prices_and_incomes"),
        **{f"{what}_{year}": db.figure(growth, measure, "", "fiscal_year", f"FY{year}", FY_END, unit="percent", period=f"{year} to 2026",
                                       source_id=source) for year in ("2008", "2014")
           for what, measure, source in (("taxes", "governmental_taxes", "state_history"), ("incomes", "personal_income", "prices_and_incomes"))},
        **{f"state_{year}": db.figure(
            "SELECT 100.0 * (b.each_now / a.each_now - 1) FROM (SELECT t.value / p.value / c.value AS each_now FROM figures t, figures p, figures c "
            "WHERE t.government_id = 'wa' AND t.measure_id = 'governmental_taxes' AND t.category = '' AND t.period = ? AND p.government_id = 'wa' "
            "AND p.measure_id = 'population_april' AND p.category = '' AND p.period = t.period AND c.government_id = 'wa' AND c.measure_id = 'cpi_us' "
            "AND c.category = '' AND c.period = t.period) b, (SELECT t.value / p.value / c.value AS each_now FROM figures t, figures p, figures c "
            "WHERE t.government_id = 'wa' AND t.measure_id = 'governmental_taxes' AND t.category = '' AND t.period = ? AND p.government_id = 'wa' "
            "AND p.measure_id = 'population_april' AND p.category = '' AND p.period = t.period AND c.government_id = 'wa' AND c.measure_id = 'cpi_us' "
            "AND c.category = '' AND c.period = t.period) a", f"FY{year}", FY_START, unit="percent", period=f"2019 to {year}",
            source_id="state_history", status="provisional" if year == "2026" else "final") for year in ("2025", "2026")},
        "pay_2020": change(PAY, START, "2020", source="average_pay"),
        "jobs_lost": db.figure("SELECT a.value - b.value FROM figures a JOIN figures b ON b.government_id = a.government_id AND b.measure_id = "
                               "a.measure_id WHERE a.government_id = 'wa' AND a.measure_id = 'covered_jobs' AND a.period = ? AND b.period = ?",
                               START, "2020", unit="count", period="2019 to 2020", source_id="average_pay"),
        "pay_2021": change(PAY, "2021", END, source="average_pay"),
        "wage_up": change(WAGE, "2015", "2024", source="average_pay"),
        "pay_same": change(PAY, "2015", "2024", source="average_pay"),
        "tax_2019": change(TAX, START, END, source="property_tax"),
        "pay_long": change(PAY, SURVEY_FIRST, END, source="average_pay"),
                "prices": db.figure(growth, "cpi_us", "", "calendar_year", START, END, unit="percent", period="2019 to 2025", source_id="prices_and_incomes"),
        "prices_fy": db.figure(growth, "cpi_us", "", "fiscal_year", FY_START, FY_END, unit="percent", period="2019 to 2026",
                               source_id="prices_and_incomes", status="provisional"),
        "sales_added": db.figure("SELECT b.value - a.value FROM figures a JOIN figures b ON b.government_id = a.government_id AND b.measure_id = "
                                 "a.measure_id AND b.category = a.category WHERE a.government_id = 'wa' AND a.measure_id = 'governmental_taxes' "
                                 "AND a.category = 'Retail sales and use' AND a.period = ? AND b.period = ?", FY_START, FY_END,
                                 unit="usd", period="2019 to 2026", source_id="state_history"),
        "business_up": db.figure(growth, "governmental_taxes", "Business and occupation", "fiscal_year", FY_START, FY_END,
                                 unit="percent", period="2019 to 2026", source_id="state_history"),
        "excise_up": db.figure(growth, "governmental_taxes", "Excise taxes", "fiscal_year", FY_START, FY_END,
                               unit="percent", period="2019 to 2026", source_id="state_history"),
        "year_up": db.figure(growth, "governmental_taxes", "", "fiscal_year", FY_BEFORE, FY_END, unit="percent", period="2025 to 2026",
                             source_id="state_history"),
        "income_year_up": db.figure(growth, "personal_income", "", "fiscal_year", FY_BEFORE, FY_END, unit="percent", period="2025 to 2026",
                                    source_id="prices_and_incomes"),
        "rank_income": compared("tax_rank_per_1000_income", unit="count"),
        "rank_person": compared("tax_rank_per_person", unit="count"),
        "rank_1990": compared("tax_rank_per_1000_income", unit="count", period="FY1990"),
        "wa_1990": compared("tax_wa_per_1000_income", unit="usd", period="FY1990"),
        "us_1990": compared("tax_us_per_1000_income", unit="usd", period="FY1990"),
        "wa_now": compared("tax_wa_per_1000_income", unit="usd"),
        "us_now": compared("tax_us_per_1000_income", unit="usd"),
        **{f"sales_{who}": db.figure(
            "SELECT 100.0 * SUM(CASE WHEN category = 'General sales and gross receipts' THEN value END) / SUM(CASE WHEN category = '' THEN value END) "
            "FROM figures WHERE government_id = 'wa' AND measure_id = ? AND period = ?", f"tax_{who}_per_1000_income", RANKED,
            unit="percent", period=RANKED, source_id="tax_comparison") for who in ("wa", "us")},
        "ahead": db.figure(beat, "2015", END, unit="count", period="2015 to 2025", source_id="property_tax"),
        "counties": db.figure("SELECT COUNT(*) FROM governments WHERE kind = 'county'", unit="count", period=END, source_id="property_tax"),
    }

    # The words on this page depend on these.
    f = {key: figure.value for key, figure in figures.items()}
    now = {row["period"]: row["share"] for row in shares}
    if abs(now[FY_START] - now[FY_END]) > 0.5:
        raise AnswerError("state taxes no longer take the same share of income as in 2019; rewrite the answer")
    if not 0 < f["home_low"] < f["home_up"] < f["home_high"] < min(f["tax_2019"], f["pay_up"]):
        raise AnswerError("household income no longer rose a little, and by less than property tax; rewrite the answer")
    if not 0.75 < f["prices"] / f["home_raise"] < 1:
        raise AnswerError("prices no longer took most of the typical household's raise; rewrite the answer")
    def told_apart(start, end):
        return survey(start, end, -1).value > 0 or survey(start, end, 1).value < 0
    if any(told_apart(*years) for years in ((START, "2021"), (START, "2022"), (START, "2023"), ("2024", END), ("2008", "2015"))):
        raise AnswerError("a change in household income that the page calls too small to tell is now clear; rewrite that sentence")
    if not all(told_apart(*years) for years in ((START, "2024"), ("2015", START), ("2018", END), (SURVEY_FIRST, END))):
        raise AnswerError("a change in household income that the page states as real is within its margin; rewrite that sentence")
    if abs(f["home_long"] - change(TAX, SURVEY_FIRST, END, source="property_tax").value) > 1:
        raise AnswerError("household income and property tax no longer match since 2005; rewrite the section on the starting year")
    if not (f["taxes_2014"] > f["incomes_2014"] + 5 and f["taxes_2008"] < f["incomes_2008"] - 5):
        raise AnswerError("the starting year no longer changes the comparison of taxes with income; rewrite the first section")
    if abs(change(TAX, "2018", END, source="property_tax").value) > 1:
        raise AnswerError("property tax per resident is no longer level with 2018; rewrite the section on the starting year")
    lower = db.value(SHARE.replace("SELECT 1000.0", "SELECT MIN(1000.0").replace("i.value FROM", "i.value) FROM").replace("t.period = ?", "t.period < ?"),
                     TAX, "calendar_year", END)
    if f["property_share"] >= lower:
        raise AnswerError("the property tax share is not the lowest on record; rewrite the first paragraph")
    behind = db.value(REAL + "SELECT COUNT(*) FROM amounts a JOIN amounts b ON b.place = a.place AND b.measure = a.measure AND b.year = ? "
                      "JOIN amounts c ON c.place = a.place AND c.year = a.year AND c.measure = ? JOIN amounts d ON d.place = a.place AND "
                      "d.year = b.year AND d.measure = c.measure WHERE a.place = 'wa' AND a.measure = ? AND a.year < b.year "
                      "AND b.real / a.real <= d.real / c.real", END, TAX, PAY)
    if behind:
        raise AnswerError("average pay no longer beats property tax from every starting year")

    def since(name, measure, base, end=END):
        return db.series(name, REAL + "SELECT b.year, 100.0 * (b.real / a.real - 1) FROM amounts a JOIN amounts b ON b.place = a.place "
                         "AND b.measure = a.measure WHERE a.place = 'wa' AND a.measure = ? AND a.year = ? AND b.year BETWEEN a.year AND ? "
                         "ORDER BY b.year", measure, base, end)

    income = db.series("Typical household income", REAL + "SELECT year, real FROM amounts WHERE place = 'wa' AND measure = ? ORDER BY year", HOME)
    for point in income.points:
        point.highlight = point.label in ("2015", START, END)

    def yearly(name, measure, kind):
        return db.series(name, SHARE.replace("SELECT 1000.0", "SELECT REPLACE(t.period, 'FY', ''), 1000.0").replace("t.period = ?", "t.period >= ?")
                         + " ORDER BY t.period", measure, kind, FY_FIRST if kind == "fiscal_year" else "2008")

    def by_kind(period):
        rows = db.rows("SELECT category, value FROM figures WHERE government_id = 'wa' AND measure_id = 'governmental_taxes' "
                       "AND category <> '' AND period = ?", period)
        if {row["category"] for row in rows} != set(KINDS):
            raise AnswerError("the kinds of state tax changed")
        amounts = {KINDS[row["category"]]: row["value"] for row in rows}
        return Series(period.replace("FY", ""), [Point(name, amounts[name]) for name in KINDS.values()])

    charts = {
        "share": Chart(
            "lines", "Taxes for every $1,000 of Washington residents' income", "usd",
            [yearly("State taxes", "governmental_taxes", "fiscal_year"), yearly("Property tax", TAX, "calendar_year")],
            ["state_history", "property_tax", "prices_and_incomes"], lead="State taxes", noun="Year",
            note="State taxes are for years ending in June. Property tax is for calendar years and was {property_share} in 2025. The state's own property tax is in both lines, "
                 "so do not add them together."),
        "since": Chart(
            "lines", "Change from 2019 to 2025, after inflation", "percent",
            [since("Average pay per job", PAY, START), since("Property tax per resident", TAX, START),
             since("Typical household income", HOME, START)],
            ["average_pay", "property_tax", "prices_and_incomes"], lead="Typical household income", plus=True, noun="Year",
            note="Household income is a survey estimate. Its changes from 2019 to 2021, 2022 and 2023 are within the margin of error. The Census "
                 "Bureau has no standard one-year figure for 2020."),
        "income": Chart(
            "lines", "Income of the typical Washington household, in 2025 dollars", "usd", [income],
            ["prices_and_incomes"], lead="Typical household income", noun="Year",
            note="Before taxes. From the Census Bureau's one-year survey, which has no standard figure for 2020."),
        "long": Chart(
            "lines", "Change since 2005, after inflation", "percent",
            [since("Average pay per job", PAY, SURVEY_FIRST), since("Property tax per resident", TAX, SURVEY_FIRST),
             since("Typical household income", HOME, SURVEY_FIRST)],
            ["average_pay", "property_tax", "prices_and_incomes"], lead="Typical household income", plus=True, noun="Year"),
        "kinds": Chart(
            "grew", "Growth in each state tax from 2019 to 2026", "usd", [by_kind(FY_START), by_kind(FY_END)],
            ["state_history", "prices_and_incomes"], ref={"value": f["prices_fy"], "label": "Price growth"},
            note="Years end in June. Not adjusted for population. Inflation for the last year is provisional."),
        "states": Chart(
            "lines", "State and local taxes for every $1,000 of residents' income", "usd",
            [db.series(name, "SELECT SUBSTR(period, 3), value FROM figures WHERE government_id = 'wa' AND measure_id = ? AND category = '' "
                       "ORDER BY period", measure) for name, measure in (("Washington", "tax_wa_per_1000_income"), ("United States", "tax_us_per_1000_income"))],
            ["tax_comparison"], lead="Washington", noun="Year",
            note="Includes taxes that businesses and visitors pay. The Census Bureau did not collect local figures in 2001 and 2003."),
    }

    acfr = "https://ofm.wa.gov/wp-content/uploads/2026/12/2026_ACFR_State_of_Washington.pdf"
    return PageData(
        topic="taxes",
        figures=figures,
        charts=charts,
        places={"taxes-and-paychecks": counties(db, change)},
    )


def counties(db: Database, change) -> Places:
    """Property tax per resident beside pay and income in every county, ten years apart."""
    bars = [("tax", "Property tax per resident", TAX, "property_tax"), ("pay", "Average pay per job", PAY, "average_pay"),
            ("income", "Income per resident", INCOME, "prices_and_incomes")]
    rows = []
    for county in db.rows("SELECT id, name FROM governments WHERE kind = 'county' ORDER BY name"):
        place, figures, points, words = county["id"], {}, [], {}
        for key, label, measure, source in bars:
            figure = change(measure, "2015", END, source=source, place=place)
            points.append(Point(label, figure.value, highlight=key == "tax"))
            words[key] = "rose" if figure.value >= 0 else "fell"
            figures[key] = figure if figure.value >= 0 else change(measure, "2015", END, source=source, sign="-", place=place)
        lead = points[0].value - points[1].value
        verdict = "They grew about the same." if abs(lead) <= 3 else "Property tax did." if lead > 0 else "Pay did."
        slug = place.removeprefix("county:") + "-county"
        rows.append(PlaceRow(
            id=slug, kind="county", name=county["name"], county=slug, link=f"/places/{slug}", figures=figures, bars=points,
            say=f"{verdict} After inflation, property tax per resident {words['tax']} **{{tax}}** from 2015 to 2025. Average pay for a job there "
                f"{words['pay']} {{pay}}, and income per resident {words['income']} {{income}}."))
    return Places(
        question="Did pay or property tax grow faster in {place}?", start="king-county", rows=rows,
        sentence="After inflation, property tax per resident rose **{tax}** from 2015 to 2025. Average pay for a job there rose {pay}, and income "
                 "per resident rose {income}.",
        chart={"kind": "bars", "unit": "percent", "plus": True, "noun": "Measure", "series_name": "Change after inflation",
               "source_ids": ["property_tax", "average_pay", "prices_and_incomes"],
               "title": "Change in {place} from 2015 to 2025, after inflation",
               "note": "Income includes benefits and investment income as well as pay."})
