"""Which taxes make up the extra property tax billed since 2015, who approved them, and what a typical homeowner paid."""

from engine.answers import PageData, AnswerError, Chart, Database, PlaceRow, Places, Point, Series


START, END = "2015", "2025"
# The state's school tax went back under the 1% limit this year.
RECENT = "2022"
SOURCES = ["wa/taxes-property"]
# Every tax in every place and year, as billed. Part "all" is the published total.
TAXES = """
    WITH taxes AS (
        SELECT government_id AS place, period AS year, SUM(value) AS billed,
               CASE category
                   WHEN '' THEN 'all'
                   WHEN 'State schools' THEN 'state'
                   WHEN 'Local school districts' THEN 'local'
                   WHEN 'Fire protection' THEN 'fire'
                   WHEN 'Emergency medical services' THEN 'fire'
                   WHEN 'Cities and towns' THEN 'city'
                   WHEN 'County government' THEN 'county'
                   WHEN 'County roads' THEN 'county'
                   ELSE 'other'
               END AS part
        FROM figures WHERE measure_id = 'wa/taxes-property/property_tax_billed' GROUP BY 1, 2, 4
    )
"""
PARTS = {
    "state": "The state's school tax",
    "local": "Local school taxes",
    "fire": "Fire and ambulance",
    "county": "County government and roads",
    "city": "Cities and towns",
    "other": "Everything else",
}
NOT_VOTED = ("State school tax", "Other local levies")
ENRICHMENT = "School enrichment levies"
VALUE = "SELECT value FROM figures WHERE government_id = 'wa' AND measure_id = ? AND category = ? AND period = ?"
GROWTH = """
    SELECT 100.0 * (b.value / a.value - 1) FROM figures a
    JOIN figures b ON b.government_id = a.government_id AND b.measure_id = a.measure_id AND b.category = a.category
    WHERE a.government_id = 'wa' AND a.measure_id = ? AND a.category = ? AND a.period = ? AND b.period = ?
"""
# How much a tax would have grown if it had only kept up with inflation and the number of residents.
NEEDED = """
    SELECT 100.0 * (p.value / q.value * c.value / d.value - 1) FROM figures p
    JOIN figures q ON q.government_id = p.government_id AND q.measure_id = p.measure_id AND q.category = '' AND q.period = 'FY' || ?
    JOIN figures c ON c.government_id = 'wa' AND c.measure_id = 'wa/about-income-and-inflation/cpi_us' AND c.category = '' AND c.period_type = 'calendar_year' AND c.period = ?
    JOIN figures d ON d.government_id = 'wa' AND d.measure_id = 'wa/about-income-and-inflation/cpi_us' AND d.category = '' AND d.period_type = 'calendar_year' AND d.period = ?
    WHERE p.government_id = ? AND p.measure_id = 'wa/about-income-and-inflation/population_april' AND p.category = '' AND p.period = 'FY' || ?
"""


def among(parts) -> str:
    return ", ".join(f"'{part}'" for part in parts)


def cents_sql(parts) -> str:
    """Cents of every extra dollar billed in a place. Takes the end year, the start year and the place."""
    change = "CASE year WHEN ? THEN billed WHEN ? THEN -billed END"
    return (TAXES + f"SELECT 100.0 * SUM(CASE WHEN part IN ({among(parts)}) THEN gap END) / SUM(CASE WHEN part = 'all' THEN gap END) "
            f"FROM (SELECT part, SUM({change}) AS gap FROM taxes WHERE place = ? GROUP BY part)")


def voted_sql() -> str:
    """The same for taxes that voters approved. Takes the end year, the start year and the place."""
    change = "CASE period WHEN ? THEN value WHEN ? THEN -value END"
    return (f"SELECT 100.0 * SUM(CASE WHEN category NOT IN ('', {among(NOT_VOTED)}) THEN gap END) / SUM(CASE WHEN category = '' THEN gap END) "
            f"FROM (SELECT category, SUM({change}) AS gap FROM figures WHERE government_id = ? AND measure_id = 'wa/taxes-property-votes/property_tax_by_approval' GROUP BY category)")


def build(db: Database) -> PageData:
    span = f"{START} to {END}"

    def cents(*parts, start=START, place="wa"):
        return db.figure(cents_sql(parts), END, start, place, unit="count", period=f"{start} to {END}", source_id="wa/taxes-property")

    def voted(start=START, place="wa"):
        return db.figure(voted_sql(), END, start, place, unit="count", period=f"{start} to {END}", source_id="wa/taxes-property-votes")

    def room(cause):
        """Cents of every extra dollar that the growth limit let other local levies add."""
        return db.figure(
            "SELECT 100.0 * (SELECT SUM(value) FROM figures WHERE government_id = 'wa' AND measure_id = 'wa/taxes-property-votes/property_tax_growth_room' AND category = ? AND period > ?) "
            f"/ (({VALUE}) - ({VALUE}))", cause, START, "wa/taxes-property/property_tax_billed", "", END, "wa/taxes-property/property_tax_billed", "", START,
            unit="count", period=span, source_id="wa/taxes-property-votes")

    def billed(year, *parts):
        return db.figure(TAXES + f"SELECT SUM(billed) FROM taxes WHERE place = 'wa' AND year = ? AND part IN ({among(parts)})", year,
                         unit="usd", period=year, source_id="wa/taxes-property")

    def rose(*parts, start=START, end=END):
        return db.figure(TAXES + "SELECT 100.0 * (SUM(CASE year WHEN ? THEN billed END) / SUM(CASE year WHEN ? THEN billed END) - 1) FROM taxes "
                         f"WHERE place = 'wa' AND part IN ({among(parts)})", end, start, unit="percent", period=f"{start} to {end}", source_id="wa/taxes-property")

    def amount(measure, year, category="", unit="usd", source_id="wa/taxes-homeowners", exact=False):
        return db.figure(VALUE, measure, category, year, unit=unit, period=year.removeprefix("FY"), source_id=source_id, exact=exact)

    def of_property(use, year):
        return db.figure(f"SELECT 100.0 * ({VALUE}) / ({VALUE})", "wa/taxes-property-votes/real_property_value", use, year, "wa/taxes-property-votes/real_property_value", "", year,
                         unit="percent", period=year, source_id="wa/taxes-property-votes")

    def lifted(year):
        """The part of fire and ambulance taxes that voters let grow faster than 1%."""
        return db.figure(TAXES + f"SELECT 100.0 * ({VALUE}) / SUM(billed) FROM taxes WHERE place = 'wa' AND part = 'fire' AND year = ?",
                         "wa/taxes-property-votes/fire_tax_above_limit", "", year, year, unit="percent", period=year, source_id="wa/taxes-property-votes")

    figures = {
        "schools": cents("state", "local"),
        "state": cents("state"),
        "bill_then": amount("wa/taxes-homeowners/homeowner_tax", START),
        "bill_now": amount("wa/taxes-homeowners/homeowner_tax", END),
        "bill_keep": db.figure(f"SELECT ({VALUE}) * ({VALUE}) / ({VALUE})", "wa/taxes-homeowners/homeowner_tax", "", START, "wa/about-income-and-inflation/cpi_us", "", END, "wa/about-income-and-inflation/cpi_us", "", START,
                               unit="usd", period=END, source_id="wa/about-income-and-inflation"),
        "voters": voted(),
        # Home values and the 1% limit.
        "value_up": db.figure(GROWTH, "wa/taxes-property/assessed_value", "", START, END, unit="percent", period=span, source_id="wa/taxes-property"),
        "tax_up": rose("all"),
        "rate_then": amount("wa/taxes-property/property_tax_average_rate", START, unit="usd_per_1000_av", source_id="wa/taxes-property"),
        "rate_now": amount("wa/taxes-property/property_tax_average_rate", END, unit="usd_per_1000_av", source_id="wa/taxes-property"),
        "houses_then": of_property("Houses", START),
        "houses_now": of_property("Houses", END),
        "yearly": db.figure(f"SELECT 100.0 * (POWER(({VALUE}) / ({VALUE}), 1.0 / 10) - 1)", "wa/taxes-property/property_tax_billed", "", END, "wa/taxes-property/property_tax_billed", "", START,
                            unit="percent", period=span, source_id="wa/taxes-property"),
        "state_2017": billed("2017", "state"),
        "state_2021": billed("2021", "state"),
        "state_since": rose("state", start=RECENT),
        "inflation_since": db.figure(GROWTH, "wa/about-income-and-inflation/cpi_us", "", RECENT, END, unit="percent", period=f"{RECENT} to {END}", source_id="wa/about-income-and-inflation"),
        # Who raised it.
        "start": billed(START, "all"),
        "end": billed(END, "all"),
        "needed": db.figure(NEEDED, START, END, START, "wa", END, unit="percent", period=span, source_id="wa/about-income-and-inflation"),
        "keep_up": db.figure(f"SELECT ({VALUE}) * (1 + ({NEEDED}) / 100)", "wa/taxes-property/property_tax_billed", "", START, START, END, START, "wa", END,
                             unit="usd", period=END, source_id="wa/about-income-and-inflation"),
        "schools_beyond": db.figure(
            TAXES + f"SELECT 100.0 * SUM(CASE WHEN part IN ('state', 'local') THEN gap END) / SUM(CASE WHEN part = 'all' THEN gap END) FROM ("
            f"SELECT part, SUM(CASE year WHEN ? THEN billed WHEN ? THEN -billed * (1 + ({NEEDED}) / 100) END) AS gap FROM taxes WHERE place = 'wa' GROUP BY part)",
            END, START, START, END, START, "wa", END, unit="percent", period=span, source_id="wa/taxes-property"),
        "state_up": rose("state"),
        "fire_up": rose("fire"),
        "local_up": rose("local"),
        "state_jump": rose("state", start="2017", end="2018"),
        "both_2017": billed("2017", "state", "local"),
        "both_now": billed(END, "state", "local"),
        "unknown": db.figure(voted_sql().replace(f"category NOT IN ('', {among(NOT_VOTED)})", "category = 'Other local levies'"), END, START, "wa",
                             unit="count", period=span, source_id="wa/taxes-property-votes"),
        "one": room("The yearly 1%"),
        "building": room("New construction"),
        "lift_now": lifted(END),
        "local_recent": cents("local", start=RECENT),
        "state_recent": cents("state", start=RECENT),
        "fire_recent": cents("fire", start=RECENT),
        "city_recent": cents("city", start=RECENT),
        # Your own bill.
        "led": db.figure(TAXES + "SELECT COUNT(*) FROM (SELECT part, RANK() OVER (PARTITION BY place ORDER BY gap DESC) AS spot FROM ("
                         "SELECT place, part, SUM(CASE year WHEN ? THEN billed WHEN ? THEN -billed END) AS gap FROM taxes "
                         "WHERE place LIKE 'wa/%-county' AND part <> 'all' GROUP BY 1, 2)) WHERE part = 'state' AND spot = 1", END, START,
                         unit="count", period=span, source_id="wa/taxes-property"),
        "counties": db.figure(TAXES + "SELECT COUNT(DISTINCT place) FROM taxes WHERE place LIKE 'wa/%-county' AND year = ?", END,
                              unit="count", period=END, source_id="wa/taxes-property"),
        "bill_year": db.figure(f"SELECT ({VALUE}) - ({VALUE})", "wa/taxes-homeowners/homeowner_tax", "", END, "wa/taxes-homeowners/homeowner_tax", "", "2024", unit="usd", period=f"2024 to {END}", source_id="wa/taxes-homeowners"),
        "relief_households": amount("wa/taxes-property-votes/senior_relief_households", END, unit="count", source_id="wa/taxes-property-votes"),
        "relief_each": db.figure(f"SELECT ({VALUE}) / ({VALUE})", "wa/taxes-property-votes/senior_relief_saved", "", END, "wa/taxes-property-votes/senior_relief_households", "", END,
                                 unit="usd", period=END, source_id="wa/taxes-property-votes"),
        "rank": amount("wa/taxes-comparison/tax_rank_per_1000_income", "FY2022", "Property", unit="count", source_id="wa/taxes-comparison"),
        "more_than_us": db.figure(f"SELECT ({VALUE}) - ({VALUE})", "wa/taxes-homeowners/homeowner_tax", "", END, "wa/taxes-homeowners/homeowner_tax_us", "", END, unit="usd", period=END, source_id="wa/taxes-homeowners"),
        "per_wa": amount("wa/taxes-comparison/tax_wa_per_1000_income", "FY2022", "Property", source_id="wa/taxes-comparison"),
        "per_us": amount("wa/taxes-comparison/tax_us_per_1000_income", "FY2022", "Property", source_id="wa/taxes-comparison"),
    }
    f = {key: figure.value for key, figure in figures.items()}

    # ---- stop the build when a sentence on the page would stop being true

    def gap(part, start=START, place="wa"):
        return db.value(TAXES + "SELECT COALESCE(SUM(CASE year WHEN ? THEN billed WHEN ? THEN -billed END), 0) FROM taxes WHERE place = ? AND part = ?",
                        END, start, place, part)

    gaps = {part: gap(part) for part in PARTS}
    recent = {part: gap(part, RECENT) for part in PARTS}
    if abs(sum(gaps.values()) - gap("all")) > 1:
        raise AnswerError("the taxes do not add up to the total billed")
    if max(gaps, key=gaps.get) != "state" or f["schools"] < 51 or f["state_up"] <= 100:
        raise AnswerError("the state's school tax no longer added the most, or has not doubled")
    if min(recent["local"], recent["fire"], recent["city"]) <= recent["state"] or f["state_since"] >= f["inflation_since"]:
        raise AnswerError("the state added more than local taxes since 2022; rewrite that section and the words on the main chart")
    if not (f["local_up"] < f["needed"] < f["local_up"] + 10 and f["state_up"] > f["fire_up"] > f["needed"] < rose("city", "fire").value):
        raise AnswerError("which taxes beat inflation and population growth changed")
    if f["schools_beyond"] < 51 or gaps["state"] - f["needed"] / 100 * db.value(VALUE, "wa/taxes-property/property_tax_billed", "State schools", START) < f["schools_beyond"] / 100 * (f["end"] - f["keep_up"]):
        raise AnswerError("the note on growth beyond inflation is no longer true")
    if round(f["voters"]) + round(f["state"]) + round(f["unknown"]) != 100:
        raise AnswerError("the cents by who approved them no longer add up as printed")
    if lifted(START).value > 3 or f["lift_now"] < 25:
        raise AnswerError("voters' part in how fast fire taxes may grow changed")
    if f["one"] + f["building"] >= f["unknown"]:
        raise AnswerError("the 1% and new buildings are more than the levies they are part of")
    if not (round(f["rank"]) == 27 and f["per_wa"] < f["per_us"] and f["more_than_us"] > 0):
        raise AnswerError("the comparison with other states changed")
    local = [db.value(TAXES + "SELECT billed FROM taxes WHERE place = 'wa' AND part = 'local' AND year = ?", year) for year in ("2018", "2019", END)]
    if not local[1] < local[0] < local[2]:
        raise AnswerError("local school taxes no longer fell in 2019 and grew back")
    shops = [of_property("Stores, offices and other commercial property", year).value for year in (START, END)]
    if not (f["houses_now"] > f["houses_then"] + 1 and shops[1] < shops[0]):
        raise AnswerError("houses are no longer a larger part of property value")

    # ---- charts

    order = ["state", "local", *sorted((p for p in PARTS if p not in ("state", "local", "other")), key=gaps.get, reverse=True), "other"]
    total = gap("all")
    voted_gaps = {r["category"]: r["gap"] for r in db.rows(
        "SELECT category, SUM(CASE period WHEN ? THEN value WHEN ? THEN -value END) AS gap FROM figures WHERE government_id = 'wa' "
        "AND measure_id = 'wa/taxes-property-votes/property_tax_by_approval' AND category <> '' GROUP BY category", END, START)}
    if abs(sum(voted_gaps.values()) - total) > 1:
        raise AnswerError("the two ways to split the extra tax have different totals")
    names = {"Local school levies and bonds": "Local school taxes", "Other increases voters approved, billed on their own line": "Cities, counties and small districts",
             "Ambulance levies": "Ambulance taxes", "Sound Transit": "Sound Transit", "Bonds of other local governments": "Repaying loans for local projects"}
    if set(voted_gaps) != set(names) | set(NOT_VOTED):
        raise AnswerError(f"the kinds of approval changed: {set(voted_gaps)}")

    def line(name, *parts):
        return db.series(name, TAXES + f"SELECT year, SUM(billed) FROM taxes WHERE place = 'wa' AND part IN ({among(parts)}) AND year BETWEEN ? AND ? "
                         "GROUP BY year ORDER BY year", START, END)

    charts = {
        "bill": Chart(
            "lines", "Yearly property tax on the typical Washington home", "usd",
            [db.series("What the typical homeowner paid", "SELECT period, value FROM figures WHERE government_id = 'wa' AND measure_id = 'wa/taxes-homeowners/homeowner_tax' ORDER BY period"),
             db.series("If it had kept up with inflation", f"SELECT period, value / ({VALUE}) * ({VALUE}) FROM figures WHERE government_id = 'wa' "
                       "AND measure_id = 'wa/about-income-and-inflation/cpi_us' AND category = '' AND period_type = 'calendar_year' AND period BETWEEN ? AND ? ORDER BY period",
                       "wa/about-income-and-inflation/cpi_us", "", START, "wa/taxes-homeowners/homeowner_tax", "", START, START, END)],
            ["wa/taxes-homeowners", "wa/about-income-and-inflation"], lead="What the typical homeowner paid", noun="Year",
            note="Homes that their owners live in. The Census Bureau has no figure for 2020. The second line is the 2015 bill raised by US inflation."),
        "added": Chart(
            "bars", "Where each extra dollar of property tax went, 2015 to 2025, in cents", "count",
            [Series("Cents of each extra dollar", [Point(PARTS[part], 100 * gaps[part] / total, highlight=part in ("state", "local"),
                                                         part_of="Schools" if part in ("state", "local") else "") for part in order])], SOURCES,
            note="School taxes are blue. Everything else is mostly parks, hospitals, libraries and Sound Transit, the train and bus agency in the Seattle area."),
        "swap": Chart(
            "lines", "School property taxes billed each year", "usd",
            [line("The state's school tax", "state"), line("Local school taxes", "local")], SOURCES, lead="The state's school tax", noun="Year",
            note="Not adjusted for inflation."),
        "approved": Chart(
            "bars", "Who approved each extra dollar of property tax, 2015 to 2025, in cents", "count",
            [Series("Cents of each extra dollar", [
                *(Point(names[c], 100 * voted_gaps[c] / total, highlight=True, part_of="Voters approved") for c in sorted(names, key=voted_gaps.get, reverse=True)),
                Point("State lawmakers set", 100 * voted_gaps["State school tax"] / total),
                Point("The records don't say", 100 * voted_gaps["Other local levies"] / total)])], ["wa/taxes-property-votes"],
            note="Taxes voters approved are blue."),
    }

    return PageData(topic="taxes", figures=figures, charts=charts, places={"who-raised-my-property-tax": counties(db, cents, voted)})


def counties(db: Database, cents, voted) -> Places:
    """One row for each county: how much the total grew, which tax added the most and what voters approved."""
    names = {"state": "The state's school tax", "fire": "Fire and ambulance taxes", "local": "Local school taxes", "city": "City taxes",
             "county": "County taxes", "other": "Smaller districts"}
    rise = TAXES + "SELECT {sign}100.0 * (SUM(CASE year WHEN ? THEN billed END) / SUM(CASE year WHEN ? THEN billed END) - 1) FROM taxes WHERE place = ? AND part = 'all'"
    transit = {r["government_id"] for r in db.rows("SELECT DISTINCT government_id FROM figures WHERE measure_id = 'wa/taxes-property/property_tax_billed' AND category = 'Sound Transit'")}
    led: dict[str, list[str]] = {}
    rows = []
    for county in db.rows("SELECT id, name FROM governments WHERE kind = 'county' ORDER BY name"):
        place, name = county["id"], county["id"].removeprefix("wa/")
        gaps = {part: 0.0 for part in PARTS}
        for row in db.rows(TAXES + "SELECT part, SUM(CASE year WHEN ? THEN billed WHEN ? THEN -billed END) AS gap FROM taxes WHERE place = ? AND part <> 'all' GROUP BY part", END, START, place):
            gaps[row["part"]] = row["gap"] or 0  # a tax billed only in the years between
        order = sorted(gaps, key=gaps.get, reverse=True)
        top, up = order[0], db.value(rise.format(sign=""), END, START, place)
        needed = db.figure(NEEDED, START, END, START, place, END, unit="percent", period=f"{START} to {END}", source_id="wa/about-income-and-inflation")
        figures = {"rise": db.figure(rise.format(sign="" if up >= 0 else "-"), END, START, place, unit="percent", period=f"{START} to {END}", source_id="wa/taxes-property"),
                   "needed": needed}
        if up < 0:
            say = "All property tax billed here fell **{rise}** from 2015 to 2025. Inflation and population growth alone would have raised it {needed}."
        else:
            led.setdefault(top, []).append(county["name"].removesuffix(" County"))
            figures["top"] = cents(top, place=place)
            say = ("All property tax billed here rose **{rise}** from 2015 to 2025. Inflation and population growth alone would have raised it {needed}. "
                   f"{names[top]} added the most, {{top}} cents of every extra dollar.")
            by_vote = voted(place=place)
            if by_vote.value >= 1:
                figures["by_vote"] = by_vote
                say += " Taxes that voters approved took about {by_vote} cents."
        rows.append(PlaceRow(id=name, kind="county", name=county["name"], county=name, link="/wa/" + name, figures=figures, say=say,
                             bars=[Point("Sound Transit and everything else" if part == "other" and place in transit else PARTS[part], gaps[part], highlight=part == top and up >= 0) for part in order]))
    if (led.get("local"), led.get("county"), sum(map(len, led.values()))) != (["Benton", "Franklin", "Thurston"], ["Columbia"], 38):
        raise AnswerError(f"which tax added the most changed in some counties: { {k: v for k, v in led.items() if k != 'state'} }")
    return Places(
        question="What changed in {place}?", start="king-county", rows=rows,
        sentence="All property tax billed here rose **{rise}** from 2015 to 2025.",
        chart={"kind": "bars", "unit": "usd", "plus": True, "source_ids": SOURCES, "noun": "Tax", "series_name": "Change in what was billed",
               "title": "How much more each tax billed in {place} in 2025 than in 2015",
               "note": "Not adjusted for inflation. Everything else includes hospitals, parks, libraries and ports."})
