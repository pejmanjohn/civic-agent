"""Which governments added the most property tax beyond prices and population, statewide and by county."""

from answers import PageData, AnswerError, Chart, Database, PlaceRow, Places, Point, Series


START, END, FIRST = "2015", "2025", "2002"
# The last starting year from which something other than schools explains the growth.
RECENT = "2022"
SOURCES = ["property_tax", "prices_and_incomes"]
# Every tax in every place and year, as billed and per resident in 2025 dollars. The gap between two years
# of "each_now" is what was added beyond prices and population. Part "all" is the published total.
TAXES = """
    WITH raw AS (
        SELECT f.government_id AS place, f.period AS year, f.value, p.value AS people, c.value AS price,
               CASE f.category
                   WHEN '' THEN 'all'
                   WHEN 'State schools' THEN 'state'
                   WHEN 'Local school districts' THEN 'local'
                   WHEN 'Fire protection' THEN 'fire'
                   WHEN 'Emergency medical services' THEN 'fire'
                   WHEN 'Cities and towns' THEN 'city'
                   WHEN 'County government' THEN 'county'
                   WHEN 'County roads' THEN 'county'
                   WHEN 'Sound Transit' THEN 'transit'
                   ELSE 'other'
               END AS part
        FROM figures f
        JOIN figures p ON p.government_id = f.government_id AND p.measure_id = 'population_april' AND p.category = ''
             AND p.period_type = 'fiscal_year' AND p.period = 'FY' || f.period
        JOIN figures c ON c.government_id = 'wa' AND c.measure_id = 'cpi_us' AND c.category = ''
             AND c.period_type = 'calendar_year' AND c.period = f.period
        WHERE f.measure_id = 'property_tax_billed'
    ), taxes AS (
        SELECT place, year, part, SUM(value) AS billed, people, price,
               SUM(value) / people * (SELECT MAX(price) FROM raw WHERE year = '2025') / price AS each_now
        FROM raw GROUP BY place, year, part
    )
"""
PARTS = {
    "state": "State school levy",
    "local": "Local school levies and bonds",
    "fire": "Fire and ambulance",
    "city": "Cities and towns",
    "county": "County government and roads",
    "transit": "Sound Transit",
    "other": "Parks, hospitals, libraries, ports and other",
}
BY_TYPE = "SELECT 100.0 * SUM(CASE WHEN category LIKE 'School %' OR category = 'Other voted bonds' THEN value END) " \
          "/ SUM(CASE WHEN category = '' THEN value END) FROM figures " \
          "WHERE government_id = 'wa' AND measure_id = 'property_tax_billed_by_type' AND period = ?"
# The types of local school tax the 2017 law did and did not limit, and regular levies with the city increases that
# Seattle began to bill under a separate code in 2025.
KINDS = {
    "enrichment": ("School enrichment levies",),
    "buildings": ("School building, technology and bus levies", "School bonds"),
    "regular": ("Regular local levies", "City levy increases billed separately"),
}
GROWTH = """
    SELECT 100.0 * (b.value - a.value) / a.value FROM figures a
    JOIN figures b ON b.government_id = a.government_id AND b.measure_id = a.measure_id AND b.category = a.category
    WHERE a.government_id = 'wa' AND a.measure_id = ? AND a.category = ? AND a.period = ? AND b.period = ?
"""


def build(db: Database) -> PageData:
    span = f"{START} to {END}"

    def tax(query, *params, unit, period=span, exact=False):
        return db.figure(TAXES + query, *params, unit=unit, period=period, source_id="property_tax", exact=exact)

    def each(year, *parts, place="wa"):
        """Dollars per resident at 2025 prices."""
        inside = ", ".join(f"'{part}'" for part in parts)
        return tax(f"SELECT SUM(each_now) FROM taxes WHERE place = ? AND year = ? AND part IN ({inside})",
                   place, year, unit="usd_per_person", period=year)

    def added(*parts, place="wa", sign=1):
        inside = ", ".join(f"'{part}'" for part in parts)
        return tax(f"SELECT {sign} * SUM(CASE year WHEN ? THEN each_now WHEN ? THEN -each_now END) FROM taxes "
                   f"WHERE place = ? AND part IN ({inside})", END, START, place, unit="usd_per_person")

    def moved(start, *parts, sign=1):
        """Change per resident from a later starting year, at 2025 prices."""
        inside = ", ".join(f"'{part}'" for part in parts)
        return tax(f"SELECT {sign} * SUM(CASE year WHEN ? THEN each_now WHEN ? THEN -each_now END) FROM taxes "
                   f"WHERE place = 'wa' AND part IN ({inside})", END, start, unit="usd_per_person", period=f"{start} to {END}")

    def by_type(kind, start, end, sign=""):
        inside = ", ".join(f"'{category}'" for category in KINDS[kind])
        return db.figure(f"SELECT {sign}100.0 * (SUM(CASE period WHEN ? THEN value END) / SUM(CASE period WHEN ? THEN value END) - 1) FROM figures "
                         f"WHERE government_id = 'wa' AND measure_id = 'property_tax_billed_by_type' AND category IN ({inside})", end, start,
                         unit="percent", period=f"{start} to {end}", source_id="property_tax")

    def school_share(start):
        return tax("SELECT 100.0 * SUM(CASE WHEN part IN ('state', 'local') THEN gap END) / SUM(CASE WHEN part = 'all' THEN gap END) "
                   "FROM (SELECT part, SUM(CASE year WHEN ? THEN each_now WHEN ? THEN -each_now END) AS gap FROM taxes "
                   "WHERE place = 'wa' GROUP BY part)", END, start, unit="percent", period=f"{start} to {END}")

    rise = "SELECT 100.0 * (b.billed / a.billed - 1) FROM taxes a JOIN taxes b ON b.place = a.place AND b.part = a.part " \
           "WHERE a.place = ? AND a.part = 'all' AND a.year = ? AND b.year = ?"
    needed = rise.replace("b.billed / a.billed", "(b.people / a.people) * (b.price / a.price)")
    over = "FROM taxes a JOIN taxes b ON b.place = a.place AND b.part = a.part WHERE a.place = 'wa' AND a.year = ? AND b.year = ?"
    keep = "a.billed * (b.people / a.people) * (b.price / a.price)"

    figures = {
        "schools": school_share(START),
        "schools_first": school_share(FIRST),
        "schools_2019": school_share("2019"),
        "all_2019": moved("2019", "all"),
        "local_2019": moved("2019", "local"),
        "schools_fell": moved(RECENT, "state", "local", sign=-1),
        "rest_rose": moved(RECENT, *(part for part in PARTS if part not in ("state", "local"))),
        "fire_recent": moved(RECENT, "fire"),
        "state_recent": moved(RECENT, "state", sign=-1),
        "local_recent": moved(RECENT, "local"),
        "start": tax("SELECT billed FROM taxes WHERE place = 'wa' AND part = 'all' AND year = ?", START, unit="usd", period=START),
        "end": tax("SELECT billed FROM taxes WHERE place = 'wa' AND part = 'all' AND year = ?", END, unit="usd", period=END),
        "keep_up": tax(f"SELECT {keep} {over} AND a.part = 'all'", START, END, unit="usd"),
        "beyond": tax(f"SELECT b.billed - {keep} {over} AND a.part = 'all'", START, END, unit="usd"),
        "beyond_schools": tax(f"SELECT SUM(b.billed - {keep}) {over} AND a.part IN ('state', 'local')", START, END, unit="usd"),
        "state_added": added("state"),
        "local_fell": added("local", sign=-1),
        "all_added": added("all"),
        "state_jump": db.figure(GROWTH, "property_tax_billed", "State schools", "2017", "2018",
                                unit="percent", period="2017 to 2018", source_id="property_tax"),
        "local_drop": by_type("enrichment", "2018", "2019", sign="-"),
        "state_year": db.figure(GROWTH, "property_tax_billed", "State schools", "2024", END,
                                unit="percent", period="2024 to 2025", source_id="property_tax"),
        "regular_year": by_type("regular", "2024", END),
        "both_before": each("2017", "state", "local"),
        "both_now": each(END, "state", "local"),
        "total_2018": each("2018", "all"),
        "total_peak": each("2020", "all"),
        "total_now": each(END, "all"),
        "fire_then": each(START, "fire"),
        "fire_now": each(END, "fire"),
        "fire_first": each(FIRST, "fire"),
        "city_fire_then": each(START, "fire", "city"),
        "city_fire_now": each(END, "fire", "city"),
        "voted": db.figure(BY_TYPE, END, unit="percent", period=END, source_id="property_tax"),
        "value_up": db.figure(GROWTH, "assessed_value", "", START, END, unit="percent", period=span, source_id="property_tax"),
        "tax_up": db.figure(GROWTH, "property_tax_billed", "", START, END, unit="percent", period=span, source_id="property_tax"),
        "rate_then": db.figure("SELECT value FROM figures WHERE government_id = 'wa' AND measure_id = 'property_tax_average_rate' "
                               "AND category = '' AND period = ?", START, unit="usd_per_1000_av", period=START, source_id="property_tax"),
        "rate_now": db.figure("SELECT value FROM figures WHERE government_id = 'wa' AND measure_id = 'property_tax_average_rate' "
                              "AND category = '' AND period = ?", END, unit="usd_per_1000_av", period=END, source_id="property_tax"),
        "led": tax("SELECT COUNT(*) FROM (SELECT part, RANK() OVER (PARTITION BY place ORDER BY gap DESC) AS spot FROM ("
                   "SELECT place, CASE part WHEN 'transit' THEN 'other' ELSE part END AS part, "
                   "SUM(CASE year WHEN ? THEN each_now WHEN ? THEN -each_now END) AS gap FROM taxes "
                   "WHERE place LIKE 'county:%' AND part <> 'all' GROUP BY 1, 2)) WHERE part = 'state' AND spot = 1",
                   END, START, unit="count"),
        "counties": tax("SELECT COUNT(DISTINCT place) FROM taxes WHERE place LIKE 'county:%' AND year = ?", END, unit="count", period=END),
        "school_part": tax("SELECT 100.0 * SUM(CASE WHEN part IN ('state', 'local') THEN billed END) / SUM(CASE WHEN part = 'all' "
                           "THEN billed END) FROM taxes WHERE place = 'wa' AND year = ?", END, unit="percent", period=END),
    }

    gaps = {row["part"]: row["gap"] for row in db.rows(
        TAXES + "SELECT part, SUM(CASE year WHEN ? THEN each_now WHEN ? THEN -each_now END) AS gap FROM taxes "
        "WHERE place = 'wa' GROUP BY part", END, START)}
    total = gaps.pop("all")
    if abs(sum(gaps.values()) - total) > 0.01 or set(gaps) != set(PARTS):
        raise AnswerError("the taxes do not add up to the total billed")
    order = sorted(gaps, key=gaps.get, reverse=True)
    if order[:2] != ["state", "fire"] or order[-1] != "local" or gaps["local"] >= 0:
        raise AnswerError(f"the order of who added most changed: {order}")
    f = {key: figure.value for key, figure in figures.items()}
    if min(school_share(year).value for year in [*map(str, range(2002, 2018)), "2019"]) <= 50:
        raise AnswerError("schools are not more than half of the growth from every starting year; rewrite the section on later years")
    if max(moved(year, "all").value for year in ("2018", "2020", "2021")) > 0:
        raise AnswerError("property tax now beats prices and population from 2018, 2020 or 2021; rewrite how we know")
    if min(moved(year, "state", "local", sign=-1).value for year in (RECENT, "2023")) <= 0 or f["rest_rose"] <= 0:
        raise AnswerError("school taxes no longer fell since 2022; rewrite the section on later years")
    if not (0.98 < f["total_now"] / f["total_2018"] < 1.02 and f["total_peak"] > f["total_now"] and f["both_now"] > f["both_before"]):
        raise AnswerError("the story since 2018 changed; rewrite that section")

    def line(name, *parts):
        inside = ", ".join(f"'{part}'" for part in parts)
        return db.series(name, TAXES + f"SELECT year, SUM(each_now) FROM taxes WHERE place = 'wa' AND part IN ({inside}) "
                         "GROUP BY year ORDER BY year")

    def last_blue(series):
        return Series(series.name, [Point(p.label, p.value, highlight=p is series.points[-1]) for p in series.points])

    in_years = "AND period BETWEEN ? AND ? ORDER BY period"
    recent = {part: moved(RECENT, part).value for part in PARTS}
    lately = sorted(recent, key=recent.get, reverse=True)
    if lately[0] != "fire" or lately[-1] != "state" or recent["local"] <= 0:
        raise AnswerError(f"the order of who added most since {RECENT} changed: {lately}")

    def kind_line(name, *categories):
        inside = ", ".join(f"'{category}'" for category in categories)
        return db.series(name, TAXES + "SELECT f.period, SUM(f.value) / t.people * (SELECT MAX(price) FROM raw WHERE year = '2025') / t.price "
                         "FROM figures f JOIN taxes t ON t.place = f.government_id AND t.year = f.period AND t.part = 'all' WHERE f.government_id = 'wa' "
                         f"AND f.measure_id = 'property_tax_billed_by_type' AND f.category IN ({inside}) GROUP BY f.period ORDER BY f.period")

    charts = {
        "over_time": Chart(
            "pace", "Property tax billed in Washington, against inflation and population growth", "usd",
            [db.series("Property tax", "SELECT period, value FROM figures WHERE government_id = 'wa' AND measure_id = 'property_tax_billed' "
                       f"AND category = '' {in_years}", START, END)], SOURCES,
            prices=db.prices("calendar_year"), verb="billed",
            people=db.series("Population", "SELECT SUBSTR(period, 3), value FROM figures WHERE government_id = 'wa' AND "
                             "measure_id = 'population_april' AND period_type = 'fiscal_year' ORDER BY period")),
        "added": Chart(
            "bars", "Change in each tax per resident from 2015 to 2025, after inflation", "usd_per_person",
            [Series("Added per resident", [Point(PARTS[part], gaps[part], highlight=part in ("state", "local")) for part in order])], SOURCES,
            note="In 2025 dollars. School taxes are blue. Sound Transit began billing property tax in 2017, in King, Pierce and Snohomish counties only.", plus=True),
        "swap": Chart(
            "lines", "School property taxes per resident, in 2025 dollars", "usd_per_person",
            [line("State school levy", "state"), kind_line("Local enrichment levies", *KINDS["enrichment"]),
             kind_line("Local bonds and building levies", *KINDS["buildings"])], SOURCES, lead="State school levy", noun="Year",
            note="The {state_jump} and {local_drop} are changes in total dollars billed, before inflation. Before 2019, enrichment levies were called "
                 "maintenance and operations levies. Building levies include technology and buses."),
        "recent": Chart(
            "bars", "Change in each tax per resident from 2022 to 2025, after inflation", "usd_per_person",
            [Series("Change per resident", [Point(PARTS[part], recent[part], highlight=part in ("state", "local")) for part in lately])], SOURCES,
            note="In 2025 dollars. School taxes are blue.", plus=True),
        "long": Chart(
            "lines", "All property tax billed per resident, in 2025 dollars", "usd_per_person",
            [line("Property tax per resident", "all")], SOURCES, lead="Property tax per resident", noun="Year"),
        "fire": Chart(
            "columns", "Fire and ambulance levies per resident, in 2025 dollars", "usd_per_person",
            [last_blue(line("Fire and ambulance levies", "fire"))], SOURCES, noun="Year",
            note="Adds fire districts, regional fire authorities and separate ambulance levies. Leaves out fire departments that a city "
                 "pays for from its own budget."),
        "limit": limit_chart(db),
    }

    dor = ("Property tax: How the 1% property tax levy limit works, Washington State Department of Revenue",
           "https://dor.wa.gov/forms-publications/publications-subject/tax-topics/property-tax-how-1-property-tax-levy-limit-works")
    funding = ("Funding education, Washington State Department of Revenue",
               "https://dor.wa.gov/forms-publications/publications-subject/tax-topics/funding-education")

    return PageData(
        topic="taxes",
        figures=figures,
        charts=charts,
        places={"who-raised-my-property-tax": counties(db, tax, added, rise, needed)},
    )


def limit_chart(db: Database) -> Chart:
    types = {
        "Regular local levies": "Local regular levies",
        "State school levy": "State school levy",
        "City levy increases billed separately": "City increases voters approved above the limit",
        "School enrichment levies": "Local school levies and bonds, outside the limit",
        "School building, technology and bus levies": "Local school levies and bonds, outside the limit",
        "School bonds": "Local school levies and bonds, outside the limit",
        "Other voted bonds": "Other voter-approved bonds, outside the limit",
        "Other special levies": "Other special levies",
    }
    rows = {row["category"]: row["value"] for row in db.rows(
        "SELECT category, value FROM figures WHERE government_id = 'wa' AND measure_id = 'property_tax_billed_by_type' AND period = ?", END)}
    total = rows.pop("")
    if set(rows) != set(types):
        raise AnswerError("a new type of levy appeared; decide whether the limit covers it")
    shares: dict[str, float] = {}
    for category, value in rows.items():
        shares[types[category]] = shares.get(types[category], 0) + 100 * value / total
    names = list(dict.fromkeys(types.values()))
    return Chart(
        "shares", "Property tax billed in Washington in 2025, by type of levy", "percent",
        [Series("Share of all property tax", [Point(name, shares[name], highlight="outside the limit" in name) for name in names])],
        ["property_tax"],
        note="Local regular levies also include some increases that voters approved. The records do not separate them.")


def counties(db: Database, tax, added, rise, needed) -> Places:
    """One row for each county: what each tax added per resident beyond prices."""
    parts = {part: PARTS[part] for part in PARTS if part != "transit"}
    transit = {row["place"] for row in db.rows(TAXES + "SELECT place FROM taxes WHERE part = 'transit' AND year = ?", END)}
    names = {"state": "the state school levy", "fire": "fire and ambulance levies", "local": "local school levies", "city": "city levies",
             "county": "county levies", "other": "smaller districts"}
    rows = []
    for county in db.rows("SELECT id, name FROM governments WHERE kind = 'county' ORDER BY name"):
        gaps = dict.fromkeys(parts, 0.0)
        for row in db.rows(TAXES + "SELECT part, SUM(CASE year WHEN ? THEN each_now WHEN ? THEN -each_now END) AS gap FROM taxes "
                           "WHERE place = ? AND part <> 'all' GROUP BY part", END, START, county["id"]):
            gaps[row["part"] if row["part"] in gaps else "other"] += row["gap"] or 0  # billed only in years between
        order = sorted(gaps, key=gaps.get, reverse=True)
        top = order[0]
        up, enough = db.value(TAXES + rise, county["id"], START, END), db.value(TAXES + needed, county["id"], START, END)
        figures = {
            "rise": tax(rise if up >= 0 else rise.replace("100.0 *", "-100.0 *"), county["id"], START, END, unit="percent"),
            "needed": tax(needed, county["id"], START, END, unit="percent"),
        }
        if gaps[top] >= 0.5:
            figures["top"] = added(*(("other", "transit") if top == "other" else (top,)), place=county["id"])
        largest = f" The largest increase was in {names[top]}, up {{top}} per resident after inflation."
        kept = "Keeping up with inflation and population growth would have meant"
        if up < 0:
            say = f"Property tax billed here fell **{{rise}}** from 2015 to 2025. {kept} a rise of {{needed}}."
        elif up < enough:
            say = f"Property tax billed here rose **{{rise}}** from 2015 to 2025. {kept} more, {{needed}}.{largest}"
        else:
            say = f"Property tax billed here rose **{{rise}}** from 2015 to 2025. {kept} {{needed}}.{largest}"
        rows.append(PlaceRow(
            id=county["id"].removeprefix("county:") + "-county", kind="county", name=county["name"], county=county["id"].removeprefix("county:") + "-county",
            link="/places/" + county["id"].removeprefix("county:") + "-county", figures=figures,
            say=say,
            bars=[Point("Sound Transit, parks, hospitals and other" if part == "other" and county["id"] in transit else parts[part], gaps[part], highlight=part == top and gaps[top] >= 0.5) for part in order]))
    return Places(
        question="What changed in {place}?", start="king-county", rows=rows,
        sentence="Property tax billed here rose **{rise}** from 2015 to 2025.",
        chart={"kind": "bars", "unit": "usd_per_person", "plus": True, "source_ids": SOURCES, "noun": "Tax", "series_name": "Change per resident",
               "title": "Change in each tax per resident in {place} from 2015 to 2025, after inflation",
               "note": "In 2025 dollars. Per resident divides all property tax by the people who live there, so counties with many second homes "
                       "or large businesses look high."})
