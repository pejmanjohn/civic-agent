"""How high Washington's taxes are: against other states, by who pays them, over time, and against Portland and Boise.

The rankings, the kinds of tax and the example families are all for 2023, the newest year with an official ranking. Two things
use other years, and the page says so beside them: the state's household estimates (2017 to 2019) and the long line, which is
the Department of Revenue's own series and ends in 2022.
"""

from engine.answers import PageData, AnswerError, Chart, Database, Point, Series, display


YEAR = "FY2023"
ONE = "SELECT value FROM figures WHERE government_id = 'wa' AND measure_id = ? AND category = ? AND period = ?"
SHARE = f"SELECT 1000.0 * ({ONE}) / ({ONE})"
SHOWN = ["New Mexico", "New York", "Oregon", "California", "Washington", "Texas", "Idaho", "South Dakota"]
KINDS = {
    "Sales and gross receipts taxes": "Sales tax, and other taxes on what is sold",
    "Property tax": "Property tax",
    "Income taxes": "Income taxes",
    "Other taxes": "Everything else",
}
# Household groups in the state's model of 2017 to 2019. The middle one holds the typical household income of 2017.
LOW, MIDDLE, HIGH = "$17,000 to $30,000", "$58,000 to $74,000", "Over $208,000"
CITIES = ("Seattle", "Portland", "Boise")
# The study has the family renting at $50,000 and owning a home from $75,000 up.
INCOMES = {"$50,000": "rents", "$75,000": "owns its home", "$150,000": "owns its home"}


def build(db: Database) -> PageData:
    def one(measure, category="", period=YEAR, *, unit="usd", source="wa/taxes-state-rankings", when="Year ending June 2023", **extra):
        return db.figure(ONE, measure, category, period, unit=unit, period=when, source_id=source, **extra)

    def cents(category):
        """Cents of every tax dollar, 2023."""
        return db.figure(f"SELECT 100.0 * ({ONE}) / ({ONE})", "wa/taxes-state-rankings/state_local_taxes_by_kind", category, YEAR, "wa/taxes-state-rankings/state_local_taxes_by_kind", "", YEAR,
                         unit="count", period="Year ending June 2023", source_id="wa/taxes-state-rankings")

    def state_share(period):
        """The state's own taxes for every $1,000 of income. Local taxes are not in it."""
        return db.figure(SHARE, "wa/spending-state-history/governmental_taxes", "", period, "wa/about-income-and-inflation/personal_income", "", period, unit="usd", period=period.replace("FY", "Year ending June "), source_id="wa/spending-state-history")

    def per_1000(group, measure="wa/taxes-households/household_state_tax_share", period="2017-19", when="2017 to 2019"):
        """These are printed as percents of income. One percent is $10 of every $1,000."""
        return db.figure(ONE.replace("SELECT value", "SELECT 10.0 * value"), measure, group, period, unit="usd", period=when, source_id="wa/taxes-households")

    def paid(group):
        """One year of a two-year total, to the nearest $100."""
        return db.figure(ONE.replace("SELECT value", "SELECT 100.0 * ROUND(value / 200)"), "wa/taxes-households/household_state_taxes", group, "2017-19", unit="usd",
                         period="A year, 2017 to 2019", source_id="wa/taxes-households")

    def family(city, income, part=""):
        return db.figure(ONE, "wa/taxes-households/city_family_tax" + part, f"{city}, {income}", "2023", unit="usd", period="2023", source_id="wa/taxes-households")

    figures = {
        # Two ways to count.
        "rank": one("wa/taxes-state-rankings/states_tax_rank", "Share of income", unit="count"),
        "rank_person": one("wa/taxes-state-rankings/states_tax_rank", "Per person", unit="count"),
        "rank_sales": one("wa/taxes-state-rankings/states_tax_rank", "Sales taxes per person", unit="count"),
        "rank_income": one("wa/taxes-state-rankings/states_income_rank", "", "2023", unit="count", when="2023"),
        "wa_income": one("wa/taxes-state-rankings/states_tax_per_1000_income", "Washington"),
        "or_income": one("wa/taxes-state-rankings/states_tax_per_1000_income", "Oregon"),
        "wa_person": one("wa/taxes-state-rankings/states_tax_per_person", "Washington"),
        "or_person": one("wa/taxes-state-rankings/states_tax_per_person", "Oregon"),
        "id_income": one("wa/taxes-state-rankings/states_tax_per_1000_income", "Idaho"),
        "id_person": one("wa/taxes-state-rankings/states_tax_per_person", "Idaho"),
        # Who pays.
        "low": per_1000(LOW), "middle": per_1000(MIDDLE), "high": per_1000(HIGH),
        "low_paid": paid(LOW), "middle_paid": paid(MIDDLE), "high_paid": paid(HIGH),
        "both_low": per_1000("$15,000 to $25,000", "wa/taxes-households/household_all_tax_share", "2014", "2014"),
        "both_high": per_1000("Over $140,000", "wa/taxes-households/household_all_tax_share", "2014", "2014"),
        # Which taxes.
        "sales_cents": cents("Sales and gross receipts taxes"),
        "business_cents": db.figure(f"SELECT 100.0 * ({ONE}) / ({ONE})", "wa/spending-state-history/dor_tax_collections", "Business and Occupation", YEAR, "wa/taxes-state-rankings/state_local_taxes_by_kind", "", YEAR,
                                    unit="count", period="Year ending June 2023", source_id="wa/taxes-state-rankings"),
        # The new tax.
        "income_tax": one("wa/budget-outlook/erfc_individual_income_tax", "", "FY2029", source="wa/budget-outlook", when="April to June 2029", status="provisional"),
        "all_taxes": one("wa/spending-state-history/governmental_taxes", "", "FY2026", source="wa/spending-state-history", when="July 2025 to June 2026"),
        # Over time.
        "rank_1991": one("wa/taxes-comparison/tax_rank_per_1000_income", "", "FY1991", unit="count", source="wa/taxes-comparison", when="Year ending June 1991"),
        "rank_2000": one("wa/taxes-comparison/tax_rank_per_1000_income", "", "FY2000", unit="count", source="wa/taxes-comparison", when="Year ending June 2000"),
        "state_2023": state_share("FY2023"), "state_2026": state_share("FY2026"),
        # Across the border.
        "seattle_50": family("Seattle", "$50,000"), "portland_50": family("Portland", "$50,000"), "boise_50": family("Boise", "$50,000"),
        "seattle_75": family("Seattle", "$75,000"), "portland_75": family("Portland", "$75,000"), "boise_75": family("Boise", "$75,000"),
        "portland_tax": family("Portland", "$150,000", "_income"), "boise_tax": family("Boise", "$150,000", "_income"),
    }
    f = {key: figure.value for key, figure in figures.items()}

    # The words on this page depend on these.
    def stop_unless(true, sentence):
        if not true:
            raise AnswerError(f"this is no longer true, so rewrite it: {sentence}")

    stop_unless(20 < f["rank"] < 31, "as a share of income, about the middle of the 50 states")
    stop_unless(f["rank_person"] < 17, "per person, in the top third")
    stop_unless(f["wa_person"] > f["or_person"] and f["wa_income"] < f["or_income"] - 10, "more than Oregon per person, less as a share of income")
    stop_unless(db.value(ONE, "wa/taxes-comparison/tax_rank_per_person", "All sales and gross receipts", "FY2022") == 1, "first for sales taxes per person in 2022")
    stop_unless(db.value(ONE, "wa/taxes-comparison/tax_rank_per_1000_income", "", "FY2022") == f["rank"], "both offices give the same rank")
    local = db.value(ONE, "wa/taxes-comparison/tax_wa_per_1000_income", "Local only", "FY2022") / db.value(ONE, "wa/taxes-comparison/tax_wa_per_1000_income", "", "FY2022")
    stop_unless(1 / 3 < local < 0.4, "more than a third of the money goes to local governments")
    stop_unless(58000 < db.value(ONE, "wa/about-income-and-inflation/acs_median_household_income", "", "2017") < 74000, "the middle group holds the typical household")
    stop_unless(f["state_2026"] < f["state_2023"] - 1, "the state's own taxes take a smaller part of income than in 2023")
    stop_unless(all(family("Seattle", income).value > max(family(c, income).value for c in CITIES[1:]) for income in ("$25,000", "$50,000")), "Seattle cost the most at $25,000 and $50,000")
    stop_unless(all(family("Seattle", income).value < min(family(c, income).value for c in CITIES[1:]) for income in ("$100,000", "$150,000", "$250,000")), "Seattle cost the least from $100,000 up")
    stop_unless(min(family(c, "$150,000").value for c in CITIES[1:]) - family("Seattle", "$150,000").value > 3000, "thousands of dollars lower at $150,000")
    stop_unless(f["id_income"] < f["wa_income"] and f["id_person"] < f["wa_person"], "Idaho was lower both ways")
    at_75 = [family(city, "$75,000").value for city in CITIES]
    stop_unless(max(at_75) - min(at_75) < 1000, "within about $1,000 of each other at $75,000")
    rent = [family(city, "$50,000", "_property").value for city in CITIES]
    stop_unless(rent[0] - max(rent[1:]) > 0.5 * (f["seattle_50"] - max(f["portland_50"], f["boise_50"])), "most of the difference at $50,000 is rent")
    stop_unless(family("Boise", "$75,000").value < family("Seattle", "$75,000").value < family("Portland", "$75,000").value, "Seattle was in between at $75,000")
    grew = lambda measure: db.value(ONE, measure, "", "FY2026") / db.value(ONE, measure, "", "FY2023")
    stop_unless(grew("wa/about-income-and-inflation/personal_income") > grew("wa/spending-state-history/governmental_taxes") + 0.03, "incomes have grown faster than state taxes since 2023")
    sold = sum(db.value(ONE, "wa/spending-state-history/governmental_taxes", kind, "FY2026") for kind in ("Retail sales and use", "Business and occupation"))
    stop_unless(sold > 0.6 * db.value(ONE, "wa/spending-state-history/governmental_taxes", "", "FY2026"), "the sales tax and the business tax still raise most of the state's money")
    without_rent = [family(city, "$50,000").value - family(city, "$50,000", "_property").value for city in CITIES]
    stop_unless(max(without_rent) - min(without_rent) < 600, "without rent, the three cities are within $600 at $50,000")
    stop_unless(family("Seattle", "$150,000", "_income").value == 0 and family("Portland", "$150,000", "_sales").value == 0, "no income tax in Seattle, no sales tax in Portland")

    model = db.rows("SELECT category, value FROM figures WHERE measure_id = 'wa/taxes-households/household_state_tax_share'")
    order = sorted(model, key=lambda row: (row["category"].startswith("Over"), int(row["category"].split()[0 if " to " in row["category"] else -1].strip("$").replace(",", ""))))
    dollars = [paid(row["category"]).value for row in order]
    stop_unless([row["value"] for row in order] == sorted((row["value"] for row in order), reverse=True), "the higher the income, the smaller the part that goes to state taxes")
    stop_unless(dollars == sorted(dollars), "the higher the income, the more dollars paid")
    marked = (LOW, MIDDLE, HIGH)

    amounts = {row["category"]: row["value"] for row in db.rows("SELECT category, value FROM figures WHERE measure_id = 'wa/taxes-state-rankings/states_tax_per_1000_income' AND period = ?", YEAR)}
    places = {state: 1 + sum(other > amount for other in amounts.values()) for state, amount in amounts.items()}
    stop_unless(places[SHOWN[0]] == 1 and places[SHOWN[-1]] == 50, "the chart shows the highest and lowest states")
    states = [Point(state, amounts[state], highlight=state == "Washington", sub=f"number {places[state]}") for state in sorted(SHOWN, key=places.get)]

    kinds = [Point(name, db.value(f"SELECT 100.0 * ({ONE}) / ({ONE})", "wa/taxes-state-rankings/state_local_taxes_by_kind", key, YEAR, "wa/taxes-state-rankings/state_local_taxes_by_kind", "", YEAR),
                   highlight=key.startswith("Sales")) for key, name in KINDS.items()]

    def line(name, measure):
        return Series(name, [Point(row["year"], row["value"], highlight=measure.startswith("wa/taxes-comparison/tax_wa") and row["year"] in ("1991", "2022")) for row in db.rows(
            "SELECT REPLACE(period, 'FY', '') AS year, value FROM figures WHERE government_id = 'wa' AND measure_id = ? AND category = '' ORDER BY period", measure)])

    lines = [line("Washington", "wa/taxes-comparison/tax_wa_per_1000_income"), line("The country as a whole", "wa/taxes-comparison/tax_us_per_1000_income")]
    gap = {a.label: a.value - b.value for a, b in zip(*(s.points for s in lines), strict=True)}
    stop_unless(all(value < 0 for year, value in gap.items() if year >= "2000"), "below the country as a whole in every year since 2000")
    before = [value > 0 for year, value in gap.items() if year < "2000"]
    stop_unless(sum(before) > 0.65 * len(before), "above it in most years before 2000")
    ranks = {row["period"]: row["value"] for row in db.rows("SELECT period, value FROM figures WHERE measure_id = 'wa/taxes-comparison/tax_rank_per_1000_income' AND category = '' AND government_id = 'wa'")}
    stop_unless(min(ranks.values()) == f["rank_1991"], "1991 was the highest rank since 1960")
    stop_unless(ranks["FY1997"] < 12, "most of the drop came in the late 1990s")

    charts = {
        "states": Chart(
            "bars", "State and local taxes for every $1,000 of income, 2023", "usd", [Series("Taxes", states)], ["wa/taxes-state-rankings"], noun="State",
            note="The highest state, the lowest, and six others. Number 1 is the highest of the 50. For fiscal year 2023."),
        "part": Chart(
            "bars", "State taxes for every $1,000 a household makes, by yearly income", "usd",
            [Series("State taxes", [Point(row["category"], 10 * row["value"], highlight=row["category"] in marked) for row in order])], ["wa/taxes-households"],
            note="State estimate for 2017 to 2019. Incomes are from 2017. State taxes only, not local ones. It has no figure for households under $17,000."),
        "paid": Chart(
            "bars", "The same state taxes in dollars a year", "usd",
            [Series("State taxes", [Point(row["category"], amount, highlight=row["category"] in marked) for row, amount in zip(order, dollars)])], ["wa/taxes-households"],
            note="The same estimate, the same households."),
        "kinds": Chart(
            "bars", "Where every $100 of state and local taxes came from, 2023", "usd", [Series("Of every $100", kinds)], ["wa/taxes-state-rankings"],
            note="Everything else includes vehicle licenses. For fiscal year 2023."),
        "move": Chart(
            "bars", "State and local taxes for an example family, 2023", "usd",
            [Series("Taxes in a year", [Point(f"{city}, making {income}", family(city, income).value, highlight=city == "Seattle", sub=home) for income, home in INCOMES.items() for city in CITIES])],
            ["wa/taxes-households"], noun="City and income", note="A made-up family of three with two wage earners. Income, sales, property, gas and car taxes. For renters, part of the rent is counted as property tax."),
        "long": Chart(
            "lines", "State and local taxes for every $1,000 of income, since 1960", "usd", lines, ["wa/taxes-comparison"], lead="Washington", noun="Year ending in June",
            note="From the state Department of Revenue, whose count ends in 2022. The Census Bureau did not collect local taxes in 2001 and 2003."),
    }
    return PageData(topic="taxes", figures=figures, charts=charts)
