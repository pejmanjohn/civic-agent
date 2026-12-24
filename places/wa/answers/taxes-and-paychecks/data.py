"""State taxes against paychecks: all the pay in the state, the typical household, and what is taken out of pay.

The page starts at 2019 throughout. Household and county figures end in 2025. State taxes and total pay run one year further,
to the year ending June 2026, because that is when the 2025 tax increases reached the books. Total pay is wages and salaries.
Income is wider and is used only for the share. Who pays, and other states, are on are-taxes-high-in-washington.
"""

from engine.answers import PageData, AnswerError, Chart, Database, PlaceRow, Places, Point, Series, display


START, END = "2019", "2025"
FY_START, FY_BEFORE, FY_END = "FY2019", "FY2025", "FY2026"

PRICE = """(SELECT value FROM figures WHERE government_id = 'wa' AND measure_id = 'wa/about-income-and-inflation/cpi_us' AND category = ''
             AND period_type = '{kind}' AND period = {period})"""
# One calendar-year measure for one place, in 2025 dollars. Property tax is per resident.
REAL = f"""
    WITH amounts AS (
        SELECT f.government_id AS place, f.measure_id AS measure, f.period AS year,
               f.value / CASE f.measure_id WHEN 'wa/taxes-property/property_tax_billed' THEN (
                   SELECT p.value FROM figures p WHERE p.government_id = f.government_id AND p.measure_id = 'wa/about-income-and-inflation/population_april'
                   AND p.category = '' AND p.period_type = 'fiscal_year' AND p.period = 'FY' || f.period) ELSE 1 END
               * {PRICE.format(kind='calendar_year', period="'2025'")} / {PRICE.format(kind='calendar_year', period='f.period')} AS real
        FROM figures f WHERE f.category = '' AND f.period_type IN ('calendar_year', 'tax_year') AND f.period >= '2002'
             AND f.measure_id IN ('wa/taxes-property/property_tax_billed', 'wa/about-pay/average_annual_pay', 'wa/about-income-and-inflation/acs_median_household_income', 'wa/about-income-and-inflation/personal_income_per_capita',
                                  'wa/about-income-and-inflation/median_household_income')
    )
"""
# Household income is the Census Bureau's one-year survey everywhere on this page, except where the page says it is the state's model.
TAX, PAY, HOME, INCOME, MODEL = ("wa/taxes-property/property_tax_billed", "wa/about-pay/average_annual_pay", "wa/about-income-and-inflation/acs_median_household_income", "wa/about-income-and-inflation/personal_income_per_capita",
                                 "wa/about-income-and-inflation/median_household_income")
STATE_TAX, TOTAL_PAY = "wa/spending-state-history/governmental_taxes", "wa/about-wages/total_pay"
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
        JOIN figures p ON p.government_id = 'wa' AND p.measure_id = 'wa/about-income-and-inflation/cpi_us' AND p.category = '' AND p.period_type = 'calendar_year' AND p.period = a.period
        JOIN figures q ON q.government_id = 'wa' AND q.measure_id = 'wa/about-income-and-inflation/cpi_us' AND q.category = '' AND q.period_type = 'calendar_year' AND q.period = b.period
        WHERE a.government_id = 'wa' AND a.measure_id = 'wa/about-income-and-inflation/acs_median_household_income' AND a.period = ? AND b.period = ?
    )
    SELECT 100.0 * (now - was + ? * sqrt(was_margin * was_margin + now_margin * now_margin)) / was FROM v
"""
ONE = "SELECT value FROM figures WHERE government_id = 'wa' AND measure_id = ? AND category = ? AND period_type = ? AND period = ?"
# Dollars of tax for every $1,000 of residents' income.
SHARE = "SELECT 1000.0 * t.value / i.value FROM figures t JOIN figures i ON i.government_id = t.government_id AND i.period = t.period " \
        "AND i.measure_id = 'wa/about-income-and-inflation/personal_income' AND i.category = '' WHERE t.government_id = 'wa' AND t.category = ? AND t.measure_id = ? " \
        "AND i.period_type = ? AND t.period = ?"
GROWTH = "SELECT 100.0 * (b.value / a.value - 1) FROM figures a JOIN figures b ON b.government_id = a.government_id AND " \
         "b.measure_id = a.measure_id AND b.category = a.category AND b.period_type = a.period_type WHERE a.government_id = 'wa' " \
         "AND a.measure_id = ? AND a.category = ? AND a.period_type = ? AND a.period = ? AND b.period = ?"
# State taxes per resident after inflation, in a year ending in June.
EACH = "SELECT t.value / p.value / c.value FROM figures t JOIN figures p ON p.government_id = 'wa' AND p.measure_id = 'wa/about-income-and-inflation/population_april' AND p.category = '' " \
       "AND p.period = t.period JOIN figures c ON c.government_id = 'wa' AND c.measure_id = 'wa/about-income-and-inflation/cpi_us' AND c.category = '' AND c.period = t.period " \
       "WHERE t.government_id = 'wa' AND t.measure_id = 'wa/spending-state-history/governmental_taxes' AND t.category = '' AND t.period = ?"
# What the typical household needed in 2025 to match 2019, less what it had in 2019. Rounded to $100, because the survey is an estimate.
KEEP_UP = f"SELECT 100.0 * ROUND(a.value * ({PRICE.format(kind='calendar_year', period=repr(END))} / {PRICE.format(kind='calendar_year', period=repr(START))} - 1) / 100) " \
          f"FROM figures a WHERE a.government_id = 'wa' AND a.measure_id = '{HOME}' AND a.period = '{START}'"
RAISE = f"SELECT 100.0 * ROUND((b.value - a.value) / 100) FROM figures a JOIN figures b ON b.government_id = a.government_id AND b.measure_id = a.measure_id " \
        f"WHERE a.government_id = 'wa' AND a.measure_id = '{HOME}' AND a.period = '{START}' AND b.period = '{END}'"
# The most that can be taken out of pay for both programs, for some amount of pay.
PREMIUM = "SELECT ? / 100.0 * (r.value * w.value / 100.0 + c.value) FROM figures r JOIN figures w ON w.measure_id = 'wa/taxes-paychecks/paid_leave_worker_part' AND w.period = r.period " \
          "JOIN figures c ON c.measure_id = 'wa/taxes-paychecks/wa_cares_rate' AND c.period = r.period WHERE r.measure_id = 'wa/taxes-paychecks/paid_leave_rate' AND r.period = ?"
LEAVE = "SELECT 10.0 * r.value * w.value / 100.0 FROM figures r JOIN figures w ON w.measure_id = 'wa/taxes-paychecks/paid_leave_worker_part' AND w.period = r.period " \
        "WHERE r.measure_id = 'wa/taxes-paychecks/paid_leave_rate' AND r.period = ?"
# Property tax per resident against average pay in each county. Three points, because revised population estimates move small counties.
AHEAD = REAL + "SELECT place FROM (SELECT place, MAX(CASE measure WHEN 'wa/taxes-property/property_tax_billed' THEN ratio END) AS tax, " \
               "MAX(CASE measure WHEN 'wa/about-pay/average_annual_pay' THEN ratio END) AS pay FROM (SELECT a.place, a.measure, b.real / a.real AS ratio " \
               "FROM amounts a JOIN amounts b ON b.place = a.place AND b.measure = a.measure WHERE a.place LIKE 'wa/%-county' " \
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


def build(db: Database) -> PageData:
    def change(measure, start, end, *, source, sign="", place="wa"):
        return db.figure(REAL + CHANGE.format(sign=sign), place, measure, start, end, unit="percent", period=f"{start} to {end}", source_id=source)

    def share(period, measure="wa/spending-state-history/governmental_taxes", kind="fiscal_year", source="wa/spending-state-history", category=""):
        return db.figure(SHARE, category, measure, kind, period, unit="usd", period=period.replace("FY", "Year ending June "), source_id=source)

    def one(measure, category, kind, period, *, unit, source, when="", **extra):
        return db.figure(ONE, measure, category, kind, period, unit=unit, period=when or period, source_id=source, **extra)

    def growth(measure, category, kind, start, end, *, source, **extra):
        return db.figure(GROWTH, measure, category, kind, start, end, unit="percent", period=f"{start} to {end}".replace("FY", ""), source_id=source, **extra)

    def survey(start, end, margin):
        """The low (-1) or high (1) end of the real change in household income, at the survey's 90 percent confidence."""
        return db.figure(SURVEY, start, end, margin, unit="percent", period=f"{start} to {end}", source_id="wa/about-income-and-inflation", exact=True)

    def each(end, status):
        return db.figure(f"SELECT 100.0 * (({EACH}) / ({EACH}) - 1)", end, FY_START, unit="percent", period=f"2019 to {end[2:]}", source_id="wa/spending-state-history", status=status)

    def premium(pay, year):
        return db.figure(PREMIUM, pay, year, unit="usd", period=year, source_id="wa/taxes-paychecks")

    def home_premium(year):
        return db.figure(f"SELECT ({ONE}) * ({PREMIUM})", HOME, "", "calendar_year", year, 1, year, unit="usd", period=year, source_id="wa/taxes-paychecks")

    def cents(sql, *params, year):
        """Premiums for every $1,000 of pay, in dollars and cents."""
        return db.figure(sql, *params, unit="usd_per_1000_av", period=year, source_id="wa/taxes-paychecks")

    def cost(name):
        return growth("wa/about-seattle-inflation/seattle_costs", name, "calendar_year", START, END, source="wa/about-seattle-inflation")

    def added(category):
        return db.figure(f"SELECT ({ONE}) - ({ONE})", "wa/spending-state-history/governmental_taxes", category, "fiscal_year", FY_END, "wa/spending-state-history/governmental_taxes", category, "fiscal_year", FY_BEFORE,
                         unit="usd", period="2025 to 2026", source_id="wa/spending-state-history")

    def laws(year):
        """What forecasters expected from the three largest tax laws of 2025, when they passed."""
        return db.figure("SELECT SUM(value) FROM figures WHERE government_id = 'wa' AND measure_id = 'wa/taxes-law-estimates/tax_law_estimate' AND period = ?", year,
                         unit="usd", period=year.replace("FY", "Year ending June "), source_id="wa/taxes-law-estimates", status="provisional")

    def ahead(start):
        return {row["place"].removeprefix("wa/").removesuffix("-county").replace("-", " ").title() for row in db.rows(AHEAD, start, END)}

    figures = {
        # The answer.
        "share_now": share(FY_END),
        "year_up": growth("wa/spending-state-history/governmental_taxes", "", "fiscal_year", FY_BEFORE, FY_END, source="wa/spending-state-history"),
        "pay_year_up": growth(TOTAL_PAY, "", "fiscal_year", FY_BEFORE, FY_END, source="wa/about-wages"),
        "taxes_up": growth(STATE_TAX, "", "fiscal_year", FY_START, FY_END, source="wa/spending-state-history"),
        "taxes_up_before": growth(STATE_TAX, "", "fiscal_year", FY_START, FY_BEFORE, source="wa/spending-state-history"),
        "all_pay_up": growth(TOTAL_PAY, "", "fiscal_year", FY_START, FY_END, source="wa/about-wages"),
        "taxes": one("wa/spending-state-history/governmental_taxes", "", "fiscal_year", FY_END, unit="usd", source="wa/spending-state-history", when="July 2025 to June 2026"),
        "income": one("wa/about-income-and-inflation/personal_income", "", "fiscal_year", FY_END, unit="usd", source="wa/about-income-and-inflation", when="July 2025 to June 2026"),
        # The raise.
        "home_then": one(HOME, "", "calendar_year", START, unit="usd", source="wa/about-income-and-inflation"),
        "home_now": one(HOME, "", "calendar_year", END, unit="usd", source="wa/about-income-and-inflation"),
        "raise": db.figure(RAISE, unit="usd", period="2019 to 2025", source_id="wa/about-income-and-inflation"),
        "raise_inflation": db.figure(KEEP_UP, unit="usd", period="2019 to 2025", source_id="wa/about-income-and-inflation"),
        "raise_left": db.figure(f"SELECT ({RAISE}) - ({KEEP_UP})", unit="usd", period="2019 to 2025", source_id="wa/about-income-and-inflation"),
        "home_raise": growth(HOME, "", "calendar_year", START, END, source="wa/about-income-and-inflation"),
        "inflation": growth("wa/about-income-and-inflation/cpi_us", "", "calendar_year", START, END, source="wa/about-income-and-inflation"),
        "seattle": growth("wa/about-income-and-inflation/cpi_seattle", "", "calendar_year", START, END, source="wa/about-income-and-inflation"),
        # The typical household against taxes, after inflation.
        "home_up": change(HOME, START, END, source="wa/about-income-and-inflation"),
        "home_low": survey(START, END, -1),
        "home_high": survey(START, END, 1),
        "model_behind": change(MODEL, START, END, source="wa/about-income-and-inflation", sign="-"),
        "state_up": each(FY_BEFORE, "final"),
        # Out of the paycheck.
        "premium_then": premium(1000, START),
        "premium_now": premium(1000, END),
        "premium_26": premium(1000, "2026"),
        # What the typical household would pay if all of its income were wages.
        "premium_home_then": home_premium(START),
        "premium_home": home_premium(END),
        "leave_then": cents(LEAVE, START, year=START),
        "leave_now": cents(LEAVE, END, year=END),
        "cares": cents(ONE.replace("SELECT value", "SELECT 10.0 * value"), "wa/taxes-paychecks/wa_cares_rate", "", "calendar_year", END, year=END),
        # Last year's jump.
        "jump": added(""),
        "laws_first": laws("FY2026"),
        "laws_next": laws("FY2027"),
        "ahead": db.figure(AHEAD.replace("SELECT place FROM (SELECT place, MAX", "SELECT COUNT(*) FROM (SELECT place, MAX"), START, END,
                           unit="count", period="2019 to 2025", source_id="wa/taxes-property"),
        "counties": db.figure("SELECT COUNT(*) FROM governments WHERE kind = 'county'", unit="count", period=END, source_id="wa/taxes-property"),
    }
    f = {key: figure.value for key, figure in figures.items()}
    say = {key: display(figure) for key, figure in figures.items()}

    # The words on this page depend on these.
    def stop_unless(true, sentence):
        if not true:
            raise AnswerError(f"this is no longer true, so rewrite it: {sentence}")

    stop_unless(display(share(FY_START)) == say["share_now"], "the state takes the same part of income as in 2019")
    stop_unless(f["year_up"] > 2 * f["pay_year_up"], "state taxes grew clearly faster than total pay in the past year")
    stop_unless(abs(f["taxes_up"] - f["all_pay_up"]) < 4, "state taxes and total pay have grown about the same since 2019")
    since_2014 = [growth(measure, "", "fiscal_year", "FY2014", FY_END, source="wa/spending-state-history").value for measure in (STATE_TAX, TOTAL_PAY)]
    stop_unless(abs(since_2014[0] - since_2014[1]) < 5, "starting in 2014 gives about the same answer")
    since_2008 = [growth(measure, "", "fiscal_year", "FY2008", FY_END, source="wa/spending-state-history").value for measure in (STATE_TAX, TOTAL_PAY)]
    stop_unless(since_2008[1] > since_2008[0] + 15, "since 2008 pay has clearly grown more than taxes")
    stop_unless(f["home_low"] < f["state_up"] < f["home_high"], "state taxes per resident are within the survey's margin of the typical household's gain")
    stop_unless(f["model_behind"] > 0, "the state's own model puts the typical household behind inflation")
    stop_unless(f["laws_first"] < f["jump"] / 3, "the three laws were expected to bring in less than a third of the jump")
    stop_unless(each(FY_END, "provisional").value < f["taxes_up"] / 3, "most of the growth in taxes only kept up with inflation and population")
    # Both sides in 2025 dollars.
    more = f["premium_home"] - f["premium_home_then"] * (1 + f["inflation"] / 100)
    stop_unless(1 / 3 < more / f["raise_left"] < 0.4, "the two programs used up more than a third of what was left of the raise")
    stop_unless(say["seattle"] == say["home_raise"], "inflation near Seattle was as big as the typical raise")
    stop_unless(abs(f["leave_now"] + f["cares"] - f["premium_now"]) < 0.001, "the two premiums add up")
    stop_unless(change(TAX, "2018", END, source="wa/taxes-property").value < 1, "property tax has not outgrown inflation since 2018")
    stop_unless(ahead(START) == NAMED and ahead("2015") & NAMED == NAMED_2015, "the counties named on the page")

    def by_kind(value):
        """The five largest taxes, then the rest in one bar."""
        points = [Point(name, value(category)) for category, name in KINDS.items()]
        rest = value("") - sum(p.value for p in points)
        return sorted(points, key=lambda p: -p.value) + [Point("All other state taxes", rest)]

    jumps = by_kind(lambda category: added(category).value)
    stop_unless(jumps[-1].value < min(p.value for p in jumps[:3]), "sales, business and investment taxes brought in most of the jump")
    stop_unless([p.label for p in jumps[:3]] == ["Sales tax", KINDS["Business and occupation"], KINDS["Excise taxes"]], "the three taxes that grew most in 2026")
    for point in jumps[:3]:
        point.highlight = True

    costs = {row["category"]: cost(row["category"]).value for row in db.rows("SELECT DISTINCT category FROM figures WHERE measure_id = 'wa/about-seattle-inflation/seattle_costs' AND category <> ''")}
    stop_unless(all(costs[name] > max(f["home_raise"], f["seattle"]) for name in ("Eating out", "Gasoline", "Housing")), "eating out, gasoline and housing rose more than the typical raise")

    def since(name, measure):
        """Growth since 2019, one point a year. The first year is zero."""
        rows = db.rows("SELECT REPLACE(period, 'FY', '') AS year, 100.0 * (value / (SELECT value FROM figures WHERE government_id = 'wa' AND measure_id = ? AND category = '' "
                       "AND period = ?) - 1) AS up FROM figures WHERE government_id = 'wa' AND measure_id = ? AND category = '' AND period_type = 'fiscal_year' AND period >= ? "
                       "ORDER BY period", measure, FY_START, measure, FY_START)
        return Series(name, [Point(row["year"], row["up"], highlight=row["year"] == "2026") for row in rows])

    race = [since("State taxes", STATE_TAX), since("Total pay", TOTAL_PAY)]
    ahead_in = {tax.label for tax, pay in zip(race[0].points, race[1].points) if tax.value > pay.value}
    stop_unless(ahead_in == {"2021", "2022", "2023"}, "taxes were ahead of pay from 2021 to 2023 only")

    charts = {
        # The front page draws this chart by this name.
        "share": Chart(
            "lines", "Growth since 2019: state taxes and total pay", "percent", race, ["wa/spending-state-history", "wa/about-wages"], lead="State taxes", plus=True, noun="Year ending in June",
            note="Not adjusted for inflation. Total pay is all wages and salaries paid at jobs in Washington. Local taxes are not included. Years end in June."),
        "raise": Chart(
            "shares", "The typical household's {raise} raise, 2019 to 2025", "usd",
            [Series("Amount", [Point("What it took to keep up with inflation", f["raise_inflation"]), Point("What was left, before taxes", f["raise_left"], highlight=True)])],
            ["wa/about-income-and-inflation"], note="Yearly income in 2025 compared with 2019."),
        "jump": Chart(
            "bars", "Where the extra {jump} came from, 2025 to 2026", "usd", [Series("More than the year before", jumps)], ["wa/spending-state-history"], plus=True,
            note="Years end in June. Not adjusted for inflation."),
    }
    return PageData(topic="taxes", figures=figures, charts=charts, places={"taxes-and-paychecks": counties(db, change)})


def counties(db: Database, change) -> Places:
    """Property tax per resident beside pay and income in every county."""
    bars = [("tax", "Property tax per resident", TAX, "wa/taxes-property"), ("pay", "Average pay per job", PAY, "wa/about-pay"),
            ("income", "Income per resident", INCOME, "wa/about-income-and-inflation")]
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
        slug = place.removeprefix("wa/")
        rows.append(PlaceRow(
            id=slug, kind="county", name=county["name"], county=slug, link=f"/wa/{slug}", figures=figures, bars=points,
            say=f"{verdict} After inflation, property tax per resident {words['tax']} **{{tax}}** from 2019 to 2025. Average pay for a job there "
                f"{words['pay']} {{pay}}, and income per resident {words['income']} {{income}}."))
    return Places(
        question="Did pay or property tax grow faster in {place}?", start="king-county", rows=rows,
        sentence="After inflation, property tax per resident rose **{tax}** from 2019 to 2025. Average pay for a job there rose {pay}, and income "
                 "per resident rose {income}.",
        chart={"kind": "bars", "unit": "percent", "plus": True, "noun": "Measure", "series_name": "Change after inflation",
               "source_ids": ["wa/taxes-property", "wa/about-pay", "wa/about-income-and-inflation"],
               "title": "Change in {place} from 2019 to 2025, after inflation",
               "note": "Income includes benefits and investment income as well as pay."})
