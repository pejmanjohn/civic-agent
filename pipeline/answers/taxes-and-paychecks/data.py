"""State taxes against paychecks: all income, the typical household, what is taken out of pay, and who pays how much.

The page starts at 2019 throughout. Household and pay figures end in 2025. State taxes run one year further, to the year
ending June 2026, because that is when the 2025 tax increases reached the books.
"""

from answers import PageData, AnswerError, Chart, Database, PlaceRow, Places, Point, Series, display


START, END = "2019", "2025"
FY_START, FY_BEFORE, FY_END = "FY2019", "FY2025", "FY2026"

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
             AND f.measure_id IN ('property_tax_billed', 'average_annual_pay', 'acs_median_household_income', 'personal_income_per_capita',
                                  'median_household_income')
    )
"""
# Household income is the Census Bureau's one-year survey everywhere on this page, except where the page says it is the state's model.
TAX, PAY, HOME, INCOME, MODEL = ("property_tax_billed", "average_annual_pay", "acs_median_household_income", "personal_income_per_capita",
                                 "median_household_income")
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
ONE = "SELECT value FROM figures WHERE government_id = 'wa' AND measure_id = ? AND category = ? AND period_type = ? AND period = ?"
# Dollars of tax for every $1,000 of residents' income.
SHARE = "SELECT 1000.0 * t.value / i.value FROM figures t JOIN figures i ON i.government_id = t.government_id AND i.period = t.period " \
        "AND i.measure_id = 'personal_income' AND i.category = '' WHERE t.government_id = 'wa' AND t.category = ? AND t.measure_id = ? " \
        "AND i.period_type = ? AND t.period = ?"
GROWTH = "SELECT 100.0 * (b.value / a.value - 1) FROM figures a JOIN figures b ON b.government_id = a.government_id AND " \
         "b.measure_id = a.measure_id AND b.category = a.category AND b.period_type = a.period_type WHERE a.government_id = 'wa' " \
         "AND a.measure_id = ? AND a.category = ? AND a.period_type = ? AND a.period = ? AND b.period = ?"
# State taxes per resident after inflation, in a year ending in June.
EACH = "SELECT t.value / p.value / c.value FROM figures t JOIN figures p ON p.government_id = 'wa' AND p.measure_id = 'population_april' AND p.category = '' " \
       "AND p.period = t.period JOIN figures c ON c.government_id = 'wa' AND c.measure_id = 'cpi_us' AND c.category = '' AND c.period = t.period " \
       "WHERE t.government_id = 'wa' AND t.measure_id = 'governmental_taxes' AND t.category = '' AND t.period = ?"
# What the typical household needed in 2025 to match 2019, less what it had in 2019. Rounded to $100, because the survey is an estimate.
KEEP_UP = f"SELECT 100.0 * ROUND(a.value * ({PRICE.format(kind='calendar_year', period=repr(END))} / {PRICE.format(kind='calendar_year', period=repr(START))} - 1) / 100) " \
          f"FROM figures a WHERE a.government_id = 'wa' AND a.measure_id = '{HOME}' AND a.period = '{START}'"
RAISE = f"SELECT 100.0 * ROUND((b.value - a.value) / 100) FROM figures a JOIN figures b ON b.government_id = a.government_id AND b.measure_id = a.measure_id " \
        f"WHERE a.government_id = 'wa' AND a.measure_id = '{HOME}' AND a.period = '{START}' AND b.period = '{END}'"
# The most that can be taken out of pay for both programs, for some amount of pay.
PREMIUM = "SELECT ? / 100.0 * (r.value * w.value / 100.0 + c.value) FROM figures r JOIN figures w ON w.measure_id = 'paid_leave_worker_part' AND w.period = r.period " \
          "JOIN figures c ON c.measure_id = 'wa_cares_rate' AND c.period = r.period WHERE r.measure_id = 'paid_leave_rate' AND r.period = ?"
LEAVE = "SELECT 10.0 * r.value * w.value / 100.0 FROM figures r JOIN figures w ON w.measure_id = 'paid_leave_worker_part' AND w.period = r.period " \
        "WHERE r.measure_id = 'paid_leave_rate' AND r.period = ?"
# Property tax per resident against average pay in each county. Three points, because revised population estimates move small counties.
AHEAD = REAL + "SELECT place FROM (SELECT place, MAX(CASE measure WHEN 'property_tax_billed' THEN ratio END) AS tax, " \
               "MAX(CASE measure WHEN 'average_annual_pay' THEN ratio END) AS pay FROM (SELECT a.place, a.measure, b.real / a.real AS ratio " \
               "FROM amounts a JOIN amounts b ON b.place = a.place AND b.measure = a.measure WHERE a.place LIKE 'county:%' " \
               "AND a.year = ? AND b.year = ?) GROUP BY place) WHERE tax > pay + 0.03"
NAMED = {"Asotin", "Benton", "Clallam", "Clark", "Ferry", "Franklin", "Kittitas", "Lewis",
         "Pend Oreille", "Skagit", "Spokane", "Thurston", "Wahkiakum", "Walla Walla", "Yakima"}
NAMED_2015 = {"Clallam", "Kittitas", "Lewis", "Pend Oreille"}   # still ahead when the count starts in 2015
KINDS = {
    "Retail sales and use": "Sales tax",
    "Business and occupation": "Tax businesses pay on their sales",
    "Property tax": "State property tax, for schools",
    "Excise taxes": "Taxes on selling property, investments and more",
    "Motor vehicle and fuel": "Gas tax and other vehicle taxes",
}
# Household groups in the state's model of 2017 to 2019. The middle one holds the typical household income of 2017.
LOW, MIDDLE, HIGH = "$17,000 to $30,000", "$58,000 to $74,000", "Over $208,000"


def build(db: Database) -> PageData:
    def change(measure, start, end, *, source, sign="", place="wa"):
        return db.figure(REAL + CHANGE.format(sign=sign), place, measure, start, end, unit="percent", period=f"{start} to {end}", source_id=source)

    def share(period, measure="governmental_taxes", kind="fiscal_year", source="state_history", category=""):
        return db.figure(SHARE, category, measure, kind, period, unit="usd", period=period.replace("FY", "Year ending June "), source_id=source)

    def one(measure, category, kind, period, *, unit, source, when="", **extra):
        return db.figure(ONE, measure, category, kind, period, unit=unit, period=when or period, source_id=source, **extra)

    def growth(measure, category, kind, start, end, *, source, **extra):
        return db.figure(GROWTH, measure, category, kind, start, end, unit="percent", period=f"{start} to {end}".replace("FY", ""), source_id=source, **extra)

    def survey(start, end, margin):
        """The low (-1) or high (1) end of the real change in household income, at the survey's 90 percent confidence."""
        return db.figure(SURVEY, start, end, margin, unit="percent", period=f"{start} to {end}", source_id="prices_and_incomes", exact=True)

    def each(end, status):
        return db.figure(f"SELECT 100.0 * (({EACH}) / ({EACH}) - 1)", end, FY_START, unit="percent", period=f"2019 to {end[2:]}", source_id="state_history", status=status)

    def premium(pay, year):
        return db.figure(PREMIUM, pay, year, unit="usd", period=year, source_id="paycheck_premiums")

    def per_1000(group, measure="household_state_tax_share", kind="biennium", period="2017-19"):
        """These are printed as percents of income. One percent is $10 of every $1,000."""
        return db.figure(ONE.replace("SELECT value", "SELECT 10.0 * value"), measure, group, kind, period, unit="usd",
                         period="2017 to 2019" if kind == "biennium" else period, source_id="household_taxes")

    def paid(group):
        """One year of a two-year total, to the nearest $100."""
        return db.figure(ONE.replace("SELECT value", "SELECT 100.0 * ROUND(value / 200)"), "household_state_taxes", group, "biennium", "2017-19", unit="usd",
                         period="A year, 2017 to 2019", source_id="household_taxes")

    def home_premium(year):
        return db.figure(f"SELECT ({ONE}) * ({PREMIUM})", HOME, "", "calendar_year", year, 1, year, unit="usd", period=year, source_id="paycheck_premiums")

    def cents(sql, *params, year):
        """Premiums for every $1,000 of pay, in dollars and cents."""
        return db.figure(sql, *params, unit="usd_per_1000_av", period=year, source_id="paycheck_premiums")

    def cost(name):
        return growth("seattle_costs", name, "calendar_year", START, END, source="seattle_costs")

    def added(category):
        return db.figure(f"SELECT ({ONE}) - ({ONE})", "governmental_taxes", category, "fiscal_year", FY_END, "governmental_taxes", category, "fiscal_year", FY_BEFORE,
                         unit="usd", period="2025 to 2026", source_id="state_history")

    def laws(year):
        """What forecasters expected from the three largest tax laws of 2025, when they passed."""
        return db.figure("SELECT SUM(value) FROM figures WHERE government_id = 'wa' AND measure_id = 'tax_law_estimate' AND period = ?", year,
                         unit="usd", period=year.replace("FY", "Year ending June "), source_id="tax_law_estimates", status="provisional")

    def compared(measure, unit):
        return one(measure, "", "fiscal_year", "FY2022", unit=unit, source="tax_comparison", when="Year ending June 2022")

    def ahead(start):
        return {row["place"].removeprefix("county:").replace("-", " ").title() for row in db.rows(AHEAD, start, END)}

    all_income = change(INCOME, START, END, source="prices_and_incomes").value
    figures = {
        # The answer.
        "share_start": share(FY_START),
        "share_high": share("FY2022"),
        "share_before": share(FY_BEFORE),
        "share_now": share(FY_END),
        "year_up": growth("governmental_taxes", "", "fiscal_year", FY_BEFORE, FY_END, source="state_history"),
        "income_year_up": growth("personal_income", "", "fiscal_year", FY_BEFORE, FY_END, source="prices_and_incomes"),
        "taxes": one("governmental_taxes", "", "fiscal_year", FY_END, unit="usd", source="state_history", when="July 2025 to June 2026"),
        "income": one("personal_income", "", "fiscal_year", FY_END, unit="usd", source="prices_and_incomes", when="July 2025 to June 2026"),
        # The raise.
        "home_2017": one(HOME, "", "calendar_year", "2017", unit="usd", source="prices_and_incomes"),
        "home_then": one(HOME, "", "calendar_year", START, unit="usd", source="prices_and_incomes"),
        "home_now": one(HOME, "", "calendar_year", END, unit="usd", source="prices_and_incomes"),
        "raise": db.figure(RAISE, unit="usd", period="2019 to 2025", source_id="prices_and_incomes"),
        "raise_inflation": db.figure(KEEP_UP, unit="usd", period="2019 to 2025", source_id="prices_and_incomes"),
        "raise_left": db.figure(f"SELECT ({RAISE}) - ({KEEP_UP})", unit="usd", period="2019 to 2025", source_id="prices_and_incomes"),
        "home_raise": growth(HOME, "", "calendar_year", START, END, source="prices_and_incomes"),
        "inflation": growth("cpi_us", "", "calendar_year", START, END, source="prices_and_incomes"),
        "inflation_before": growth("cpi_us", "", "calendar_year", "2013", START, source="prices_and_incomes"),
        "seattle": growth("cpi_seattle", "", "calendar_year", START, END, source="prices_and_incomes"),
        # The typical household against taxes, after inflation.
        "home_up": change(HOME, START, END, source="prices_and_incomes"),
        "home_low": survey(START, END, -1),
        "home_high": survey(START, END, 1),
        "model_behind": change(MODEL, START, END, source="prices_and_incomes", sign="-"),
        "state_up": each(FY_BEFORE, "final"),
        "state_up_26": each(FY_END, "provisional"),
        "pay_up": change(PAY, START, END, source="average_pay"),
        # Out of the paycheck.
        "premium_then": premium(1000, START),
        "premium_now": premium(1000, END),
        "premium_26": premium(1000, "2026"),
        "premium_sum": cents(PREMIUM, 1000, END, year=END),
        # What the typical household would pay if all of its income were wages.
        "premium_home_then": home_premium(START),
        "premium_home": home_premium(END),
        "leave_then": cents(LEAVE, START, year=START),
        "leave_now": cents(LEAVE, END, year=END),
        "cares": cents(ONE.replace("SELECT value", "SELECT 10.0 * value"), "wa_cares_rate", "", "calendar_year", END, year=END),
        # Who pays.
        "low": per_1000(LOW),
        "middle": per_1000(MIDDLE),
        "high": per_1000(HIGH),
        "low_paid": paid(LOW),
        "high_paid": paid(HIGH),
        "both_low": per_1000("$15,000 to $25,000", "household_all_tax_share", "calendar_year", "2014"),
        "both_high": per_1000("Over $140,000", "household_all_tax_share", "calendar_year", "2014"),
        "city_low": per_1000("$25,000", "seattle_family_tax_share", "calendar_year", "2023"),
        "city_high": per_1000("$150,000", "seattle_family_tax_share", "calendar_year", "2023"),
        # Which taxes.
        "sales_part": share(FY_END, category="Retail sales and use"),
        "business_part": share(FY_END, category="Business and occupation"),
        "property_local": db.figure(f"SELECT 100.0 * (1 - ({ONE}) / ({ONE}))", TAX, "State schools", "tax_year", END, TAX, "", "tax_year", END,
                                    unit="count", period=END, source_id="property_tax"),
        "everything": compared("tax_wa_per_1000_income", "usd"),
        "everything_us": compared("tax_us_per_1000_income", "usd"),
        # Last year's jump, and the new income tax.
        "jump": added(""),
        "keep_pace": db.figure(f"SELECT ({ONE}) * (({ONE}) / ({ONE}) - 1)", "governmental_taxes", "", "fiscal_year", FY_BEFORE, "personal_income", "", "fiscal_year", FY_END,
                               "personal_income", "", "fiscal_year", FY_BEFORE, unit="usd", period="2025 to 2026", source_id="state_history"),
        "laws_first": laws("FY2026"),
        "unexplained": db.figure(f"SELECT 1e8 * ROUND((({ONE}) - ({ONE}) * ({ONE}) / ({ONE}) - (SELECT SUM(value) FROM figures WHERE measure_id = 'tax_law_estimate' AND period = ?)) / 1e8)",
                                 "governmental_taxes", "", "fiscal_year", FY_END, "governmental_taxes", "", "fiscal_year", FY_BEFORE, "personal_income", "", "fiscal_year", FY_END,
                                 "personal_income", "", "fiscal_year", FY_BEFORE, FY_END, unit="usd", period="2025 to 2026", source_id="state_history", status="provisional"),
        "laws_next": laws("FY2027"),
        "income_tax": one("erfc_individual_income_tax", "", "fiscal_year", "FY2029", unit="usd", source="state_outlook", when="April to June 2029", status="provisional"),
        "with_income_tax": db.figure(f"SELECT 1000.0 * (({ONE}) + ({ONE}) - ({ONE}) - ({ONE})) / ({ONE})", "governmental_taxes", "", "fiscal_year", FY_END,
                                     "erfc_individual_income_tax", "", "fiscal_year", "FY2029", "dor_tax_relief", "", "fiscal_year", "FY2030",
                                     "dor_working_families_credit", "", "fiscal_year", "FY2030", "personal_income", "", "fiscal_year", FY_END, unit="usd",
                                     period="Year ending June 2026, with the new law's forecasts added",
                                     source_id="state_outlook", status="provisional"),
        # Other starting years, other states, other counties.
        "share_2008": share("FY2008"),
        "share_2014": share("FY2014"),
        "rank": compared("tax_rank_per_1000_income", "count"),
        "ahead": db.figure(AHEAD.replace("SELECT place FROM (SELECT place, MAX", "SELECT COUNT(*) FROM (SELECT place, MAX"), START, END,
                           unit="count", period="2019 to 2025", source_id="property_tax"),
        "spokane_tax": change(TAX, START, END, source="property_tax", place="county:spokane"),
        "spokane_pay": change(PAY, START, END, source="average_pay", place="county:spokane"),
        "counties": db.figure("SELECT COUNT(*) FROM governments WHERE kind = 'county'", unit="count", period=END, source_id="property_tax"),
    }
    f = {key: figure.value for key, figure in figures.items()}
    say = {key: display(figure) for key, figure in figures.items()}

    # The words on this page depend on these.
    def stop_unless(true, sentence):
        if not true:
            raise AnswerError(f"this is no longer true, so rewrite it: {sentence}")

    stop_unless(say["share_start"] == say["share_now"], "the state takes the same part of income as in 2019")
    stop_unless(f["year_up"] > 1.5 * f["income_year_up"], "state taxes grew clearly faster than income in the past year")
    stop_unless(f["share_before"] < f["share_start"] - 2, "the state took a smaller part in 2025 than in 2019")
    stop_unless(0 < f["home_low"] < f["home_up"] < f["state_up"] < all_income < f["pay_up"],
                "the typical household gained least, then state taxes per person, then all income and average pay")
    # Both sides in 2025 dollars.
    more = f["premium_home"] - f["premium_home_then"] * (1 + f["inflation"] / 100)
    stop_unless(1 / 3 < more / f["raise_left"] < 0.4, "the two programs used up more than a third of what was left of the raise")
    stop_unless(1.9 < f["laws_next"] / f["laws_first"] < 2.4, "the 2025 laws bring in about twice as much in their second year")
    stop_unless(f["home_high"] > f["state_up"], "state taxes per resident are within the survey's margin of the typical household's gain")
    stop_unless(say["seattle"] == say["home_raise"], "inflation near Seattle was as big as the typical raise")
    stop_unless(f["inflation_before"] < f["inflation"] / 2, "inflation was less than half as high in the six years before 2019")
    stop_unless(abs(f["leave_now"] + f["cares"] - f["premium_now"]) < 0.001, "the two premiums add up")
    stop_unless(say["share_high"] == display(share("FY2023")), "the share peaked in 2022 and 2023")
    stop_unless(change(TAX, "2018", END, source="property_tax").value < 1, "property tax has not outgrown inflation since 2018")
    model = db.rows("SELECT category, value FROM figures WHERE measure_id = 'household_state_tax_share'")
    order = sorted(model, key=lambda row: (row["category"].startswith("Over"), int(row["category"].split()[-3 if " to " in row["category"] else -1].strip("$").replace(",", ""))))
    stop_unless([row["value"] for row in order] == sorted((row["value"] for row in order), reverse=True), "the higher the income, the smaller the part that goes to state taxes")
    stop_unless(f["keep_pace"] + f["laws_first"] < 0.9 * f["jump"], "income growth and the new laws together do not explain all of last year's jump")
    stop_unless(f["laws_first"] > 0.4 * (f["jump"] - f["keep_pace"]), "the new laws are a large part of why taxes grew faster than income")
    stop_unless(58000 < db.value(ONE, HOME, "", "calendar_year", "2017") < 74000, "the middle group holds the typical household")
    stop_unless(ahead(START) == NAMED and ahead("2015") & NAMED == NAMED_2015, "the counties named on the page")
    stop_unless(f["share_2014"] < f["share_now"] - 2 < f["share_2008"] - 4, "the starting year changes the answer")

    def by_kind(value):
        """The five largest taxes, then the rest in one bar."""
        points = [Point(name, value(category)) for category, name in KINDS.items()]
        rest = value("") - sum(p.value for p in points)
        return sorted(points, key=lambda p: -p.value) + [Point("All other state taxes", rest)]

    kinds = by_kind(lambda category: share(FY_END, category=category).value)
    jumps = by_kind(lambda category: added(category).value)
    stop_unless(jumps[-1].value < min(p.value for p in jumps[:3]), "sales, business and investment taxes brought in most of the jump")
    stop_unless([p.label for p in jumps[:3]] == ["Sales tax", KINDS["Business and occupation"], KINDS["Excise taxes"]], "the three taxes that grew most in 2026")
    kinds[0].highlight = True
    for point in jumps[:3]:
        point.highlight = True

    costs = sorted((Point(row["category"], cost(row["category"]).value) for row in db.rows(
        "SELECT DISTINCT category FROM figures WHERE measure_id = 'seattle_costs' AND category <> ''")), key=lambda p: -p.value)
    for point in costs:
        point.highlight = point.value > f["home_raise"]
    stop_unless([p.label for p in costs[:3]] == ["Eating out", "Gasoline", "Housing"], "eating out, gasoline and housing rose most")

    def shares(first):
        rows = db.rows("SELECT REPLACE(t.period, 'FY', '') AS year, 1000.0 * t.value / i.value AS share FROM figures t JOIN figures i ON i.government_id = t.government_id "
                       "AND i.period = t.period AND i.period_type = 'fiscal_year' AND i.measure_id = 'personal_income' AND i.category = '' "
                       "WHERE t.government_id = 'wa' AND t.measure_id = 'governmental_taxes' AND t.category = '' AND t.period >= ? ORDER BY t.period", first)
        return {row["year"]: row["share"] for row in rows}

    recent, long = shares(FY_START), shares("FY2008")
    stop_unless(min(recent, key=recent.get) == "2025" and max(recent, key=recent.get) == "2022", "the part the state takes was highest in 2022 and lowest in 2025")

    charts = {
        "share": Chart(
            "columns", "State taxes for every $1,000 of income in Washington", "usd",
            [Series("State taxes", [Point(year, value, highlight=year == "2026") for year, value in recent.items()])],
            ["state_history", "prices_and_incomes"], noun="Year ending in June",
            note="All state taxes, divided by the income of everyone who lives here. Local taxes are not included. Years end in June, so 2026 runs from July 2025 to June 2026."),
        "raise": Chart(
            "shares", "The typical household's {raise} raise, 2019 to 2025", "usd",
            [Series("Amount", [Point("What it took to keep up with inflation", f["raise_inflation"]), Point("What was left, before taxes", f["raise_left"], highlight=True)])],
            ["prices_and_incomes"], note="Yearly income in 2025 compared with 2019."),
        "costs": Chart(
            "bars", "How much everyday costs rose in the Seattle area, 2019 to 2025", "percent", [Series("Change", costs)], ["seattle_costs"],
            ref={"value": f["home_raise"], "label": "typical household's raise"},
            note="Seattle is the only part of Washington that the Bureau of Labor Statistics measures. Housing is rent, and what owners would pay to rent their home."),
        "since": Chart(
            "bars", "Growth from 2019 to 2025, after inflation", "percent",
            [Series("Change", [Point("All income in the state, per person", all_income), Point("State taxes, per person", f["state_up"]),
                               Point("The typical household's income", f["home_up"], highlight=True)])],
            ["prices_and_incomes", "state_history"], plus=True, note="State taxes are for years ending in June."),
        "burden": Chart(
            "bars", "State taxes for every $1,000 a household makes, by yearly income", "usd",
            [Series("State taxes", [Point(row["category"], 10 * row["value"], highlight=row["category"] in (LOW, MIDDLE, HIGH)) for row in order])], ["household_taxes"],
            note="State estimate for 2017 to 2019, by 2017 income. State taxes only. It has no figure for households under $17,000."),
        "kinds": Chart(
            "bars", "Where the {share_now} comes from, year ending June 2026", "usd", [Series("Of every $1,000 of income", kinds)], ["state_history", "prices_and_incomes"],
            note="Other taxes include those on insurance, utilities, estates, tobacco and alcohol."),
        "jump": Chart(
            "bars", "Where the extra {jump} came from, 2025 to 2026", "usd", [Series("More than the year before", jumps)], ["state_history"], plus=True,
            note="Years end in June. Not adjusted for inflation."),
        "long": Chart(
            "lines", "State taxes for every $1,000 of income, since 2008", "usd",
            [Series("State taxes", [Point(year, value, highlight=year in ("2008", "2014", "2019", "2026")) for year, value in long.items()])],
            ["state_history", "prices_and_incomes"], lead="State taxes", noun="Year ending in June"),
    }
    return PageData(topic="taxes", figures=figures, charts=charts, places={"taxes-and-paychecks": counties(db, change)})


def counties(db: Database, change) -> Places:
    """Property tax per resident beside pay and income in every county."""
    bars = [("tax", "Property tax per resident", TAX, "property_tax"), ("pay", "Average pay per job", PAY, "average_pay"),
            ("income", "Income per resident", INCOME, "prices_and_incomes")]
    rows = []
    for county in db.rows("SELECT id, name FROM governments WHERE kind = 'county' ORDER BY name"):
        place, figures, points, words = county["id"], {}, [], {}
        for key, label, measure, source in bars:
            figure = change(measure, START, END, source=source, place=place)
            points.append(Point(label, figure.value, highlight=key == "tax"))
            words[key] = "rose" if figure.value >= 0 else "fell"
            figures[key] = figure if figure.value >= 0 else change(measure, START, END, source=source, sign="-", place=place)
        lead = points[0].value - points[1].value
        verdict = "They grew about the same." if abs(lead) <= 3 else "Property tax did." if lead > 0 else "Pay did."
        slug = place.removeprefix("county:") + "-county"
        rows.append(PlaceRow(
            id=slug, kind="county", name=county["name"], county=slug, link=f"/places/{slug}", figures=figures, bars=points,
            say=f"{verdict} After inflation, property tax per resident {words['tax']} **{{tax}}** from 2019 to 2025. Average pay for a job there "
                f"{words['pay']} {{pay}}, and income per resident {words['income']} {{income}}."))
    return Places(
        question="Did pay or property tax grow faster in {place}?", start="king-county", rows=rows,
        sentence="After inflation, property tax per resident rose **{tax}** from 2019 to 2025. Average pay for a job there rose {pay}, and income "
                 "per resident rose {income}.",
        chart={"kind": "bars", "unit": "percent", "plus": True, "noun": "Measure", "series_name": "Change after inflation",
               "source_ids": ["property_tax", "average_pay", "prices_and_incomes"],
               "title": "Change in {place} from 2019 to 2025, after inflation",
               "note": "Income includes benefits and investment income as well as pay."})
