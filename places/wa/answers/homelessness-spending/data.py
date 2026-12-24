"""What Washington spends on homelessness, where the money goes, and why the January count has not fallen."""

from engine.answers import PageData, AnswerError, Chart, Database, Figure, PlaceRow, Places, Point, Series


START, END = "FY2019", "FY2026"
YEARS = "year ending June 2026"
WA = "SELECT value FROM figures WHERE government_id = 'wa' AND measure_id = ? AND category = ? AND period = ?"
KING = WA.replace("'wa'", "'wa/king-county'")
CPI = ("(SELECT value FROM figures WHERE government_id = 'wa' AND measure_id = 'wa/about-income-and-inflation/cpi_us' AND category = '' "
       "AND period_type = 'fiscal_year' AND period = {})")
# Reported operations outside King County by category, in dollars of the later year. Parameters: measure, first year, last year.
PARTS = f"""
    SELECT a.category, (a.value - COALESCE(ka.value, 0)) * {CPI.format('b.period')} / {CPI.format('a.period')} AS before,
           b.value - COALESCE(kb.value, 0) AS after
    FROM figures a
    JOIN figures b ON b.government_id = 'wa' AND b.measure_id = a.measure_id AND b.category = a.category
    LEFT JOIN figures ka ON ka.government_id = 'wa/king-county' AND ka.measure_id = a.measure_id AND ka.category = a.category AND ka.period = a.period
    LEFT JOIN figures kb ON kb.government_id = 'wa/king-county' AND kb.measure_id = a.measure_id AND kb.category = a.category AND kb.period = b.period
    WHERE a.government_id = 'wa' AND a.measure_id = ? AND a.period = ? AND b.period = ?
"""
# The state's main homelessness grant. Its column was renamed between the two workbooks.
GRANT_THEN = "Consolidated Homeless Grant (including assistance for TANF households) (non-HEN)"
GRANT_NOW = "Consolidated Homeless Grant (non-HEN)"
LARGEST = "Downtown Emergency Service Center"
FEW = "Few recorded health needs"
REAL = f"SELECT 100.0 * (after / before - 1) FROM ({PARTS}) WHERE category = ''"
# The state less King County, by year, for counts of people. Parameters: measure, category.
OUTSIDE = """
    SELECT w.period, w.value - k.value AS value FROM figures w
    JOIN figures k ON k.government_id = 'wa/king-county' AND k.measure_id = w.measure_id AND k.category = w.category AND k.period = w.period
    WHERE w.government_id = 'wa' AND w.measure_id = ? AND w.category = ?
"""
# Every county except King, for the years when only King skipped its count. Complete only when all 38 are there.
COUNTIES = """
    SELECT period, SUM(value) AS value FROM figures WHERE measure_id = 'wa/results-homelessness/homeless_pit' AND category = '' AND government_id LIKE 'wa/%-county'
    AND government_id <> 'wa/king-county' GROUP BY period HAVING COUNT(*) = 38
"""
# Plain name first, then the name the programs use.
TYPES = {
    "Emergency shelter": ("Shelter", "a bed for now"),
    "Permanent supportive housing": ("Lasting homes with support", "permanent supportive housing"),
    "Rapid rehousing": ("Rent help to get out of homelessness", "rapid rehousing"),
    "Homelessness prevention": ("Help to avoid losing a home", "prevention"),
    "Other permanent housing": ("Other lasting homes", "with less support or none"),
    "Services only": ("Help without a bed", "such as job help or counseling"),
    "Transitional housing": ("Short-term housing", "up to two years"),
    "Street outreach": ("Going out to people who live outside", "street outreach"),
}
# The people who arrive, and the people who leave for a home. Federal years end in September.
FEDERAL = "FY2024"
FLOW = {"wa/results-housing-outcomes/homeless_first_time", "wa/results-housing-outcomes/homeless_left_for_housing", "wa/results-housing-outcomes/homeless_returned", "wa/results-housing-outcomes/homeless_lasting_homes_kept"}


def county_block(db: Database, state_rate: Figure) -> Places:
    counts = {(r["government_id"], r["period"]): r["value"] for r in db.rows(
        "SELECT government_id, period, value FROM figures WHERE measure_id = 'wa/results-homelessness/homeless_pit' AND category = '' AND government_id LIKE 'wa/%-county'")}
    periods = sorted({period for _, period in counts})
    rows = []
    for r in db.rows(
            """SELECT g.id, g.name, p.value AS people, s.value AS spent FROM governments g
               JOIN figures p ON p.government_id = g.id AND p.measure_id = 'wa/about-population/population' AND p.period = '2026'
               LEFT JOIN figures s ON s.government_id = g.id AND s.measure_id = 'wa/spending-homelessness/homeless_operations' AND s.category = '' AND s.period = ?
               WHERE g.kind = 'county' ORDER BY g.name""", END):
        gid, king = r["id"], r["id"] == "wa/king-county"
        first = "2022" if king else "2019"
        now, then = counts[gid, "2026"], counts[gid, first]

        def count(period):
            return Figure(counts[gid, period], "count", f"January {period}", "wa/results-homelessness",
                          "SELECT value FROM figures WHERE government_id = ? AND measure_id = 'wa/results-homelessness/homeless_pit' AND category = '' AND period = ?", (gid, period))
        figures = {"now": count("2026"), "then": count(first)}
        words = (f"**{{now}}** people were {'estimated to be homeless' if king else 'counted as homeless'} on one night in January 2026, "
                 f"{'up from' if now > then else 'down from' if now < then else 'the same as'} {{then}} in {first}.")
        if now >= 20:
            figures["rate"] = Figure(10_000 * now / r["people"], "count", "January 2026", "wa/results-homelessness",
                                     "SELECT 10000.0 * c.value / p.value FROM figures c JOIN figures p ON p.government_id = c.government_id AND p.measure_id = 'wa/about-population/population' "
                                     "AND p.period = c.period WHERE c.government_id = ? AND c.measure_id = 'wa/results-homelessness/homeless_pit' AND c.category = '' AND c.period = '2026'", (gid,))
            figures["state_rate"] = state_rate
            words += " That is {rate} for every 10,000 residents. Across the whole state it is {state_rate}."
        if r["spent"]:
            figures["spent"] = Figure(r["spent"], "usd", YEARS, "wa/spending-homelessness", WA.replace("'wa'", "?"), (gid, "wa/spending-homelessness/homeless_operations", "", END))
            words += " Programs there reported spending {spent} in the year ending June 2026."
        if king:
            words += " We start in 2022 because the method changed that year."
        elif now < 100:
            words += " With so few people counted, a small change can look large."
        slug = gid.rsplit("/", 1)[-1]
        rows.append(PlaceRow(id=slug, kind="county", name=r["name"], figures=figures, county=slug, link=f"/wa/{slug}",
                             values=[counts.get((gid, period)) for period in periods], say=words))
    return Places(
        question="How many people were counted as homeless in {place}?", sentence="**{now}**", start="pierce-county", rows=rows,
        chart={"kind": "columns", "unit": "count", "noun": "January", "title": "People counted as homeless on one January night, {place}", "periods": periods,
               "series_name": "People counted", "source_ids": ["wa/results-homelessness", "wa/spending-homelessness", "wa/about-population"],
               "note": "Some years had no full count. A zero means no one was found, not that no one was homeless. Counties count in different ways, "
                       "so compare a county with its own past before comparing it with another."})


def build(db: Database) -> PageData:
    money, people, results = {"source_id": "wa/spending-homelessness"}, {"source_id": "wa/results-homelessness"}, {"source_id": "wa/services-homelessness"}
    span, federal = "2019 to 2026", "year ending September 2024"

    def spent(measure, category="", period=END, sql=WA, **extra):
        return db.figure(sql, measure, category, period, unit="usd", period=YEARS if period == END else f"year ending June {period[2:]}", **money, **extra)

    def share(measure, *categories):
        return db.figure(f"SELECT 100.0 * ({' + '.join(f'({WA})' for _ in categories)}) / ({WA})", *(x for c in categories for x in (measure, c, END)), measure, "", END,
                         unit="percent", period=YEARS, **money)

    def grew(measure, category="", start="2019"):
        return db.figure(f"WITH o AS ({OUTSIDE}) SELECT 100.0 * (b.value / a.value - 1) FROM o a JOIN o b ON b.period = '2026' WHERE a.period = ?",
                         measure, category, start, unit="percent", period=f"{start} to 2026", **people)

    def outside(period):
        return db.figure(f"WITH o AS ({OUTSIDE}) SELECT value FROM o WHERE period = ?", "wa/results-homelessness/homeless_pit", "", period, unit="count", period=f"January {period}", **people)

    def night(period="2026", sql=WA):
        return db.figure(sql, "wa/results-homelessness/homeless_pit", "", period, unit="count", period=f"January {period}", **people)

    def reported(measure, period, sql=WA):
        return db.figure(sql, measure, "", period, unit="percent", period=f"year ending June {period[2:]}", **money)

    def result(measure, category="", period=FEDERAL, unit="count", words=federal):
        return db.figure(WA, measure, category, period, unit=unit, period=words, source_id="wa/results-housing-outcomes" if measure in FLOW else "wa/services-homelessness")

    def part(top, bottom, period=FEDERAL, words=federal, top_category="", bottom_category=""):
        return db.figure(f"SELECT 100.0 * ({WA}) / ({WA})", top, top_category, period, bottom, bottom_category, period, unit="percent", period=words,
                         source_id="wa/results-housing-outcomes" if top in FLOW else "wa/services-homelessness")

    def beds_up(category):
        return db.figure(f"SELECT 100.0 * (({WA}) / ({WA}) - 1)", "wa/services-homelessness/homeless_beds_outside_king", category, END, "wa/services-homelessness/homeless_beds_outside_king", category, START,
                         unit="percent", period=span, **results)

    def bed_cost(period):
        return db.figure(f"SELECT ({WA}) * {CPI.format('?')} / {CPI.format('?')}", "wa/services-homelessness/homeless_shelter_bed_cost", "", period, END, period, unit="usd",
                         period=f"year ending June {period[2:]}, in 2026 dollars", **results)

    def fell(category):
        """The drop outside King County from 2025 to 2026, in 2026 dollars."""
        return db.figure(f"SELECT before - after FROM ({PARTS}) WHERE category = ?", "wa/spending-homelessness/homeless_funding", "FY2025", END, category, unit="usd",
                         period="2025 to 2026, in 2026 dollars", status="provisional", **money)

    def local(*categories):
        return db.figure(f"SELECT 100.0 * SUM(value) / ({WA}) FROM figures WHERE government_id = 'wa' AND measure_id = 'wa/spending-local-homelessness/local_homeless_costs' AND period = '2024' "
                         f"AND category IN ({', '.join('?' for _ in categories)})", "wa/spending-local-homelessness/local_homeless_costs", "", "2024", *categories,
                         unit="percent", period="2024", source_id="wa/spending-local-homelessness")

    def per_person(measure, category, period, people_measure, people_period, words):
        return db.figure(f"SELECT ({WA}) / ({WA})", measure, category, period, people_measure, "", people_period, unit="usd", period=words, **money)

    def housing(measure, period, unit):
        return db.figure(WA, measure, "", period, unit=unit, period=period, source_id="wa/about-housing")

    def adults(expression, *categories):
        rows = "(SELECT SUM(value) FROM figures WHERE government_id = 'wa' AND measure_id = 'wa/services-homelessness/homeless_single_adults' AND category = ? AND period = '{}')"
        return db.figure(f"SELECT {expression.format(now=rows.format(2023), then=rows.format(2019))}", *categories, unit="count", period="2019 to 2023", **results)

    figures = {
        # The answer.
        "spending_up": db.figure(REAL, "wa/spending-homelessness/homeless_operations", START, END, unit="percent", period=span, status="provisional", **money),
        "real_then": db.figure(f"SELECT before FROM ({PARTS}) WHERE category = ''", "wa/spending-homelessness/homeless_operations", START, END, unit="usd",
                               period="year ending June 2019, in 2026 dollars", status="provisional", **money),
        "real_now": db.figure(f"SELECT after FROM ({PARTS}) WHERE category = ''", "wa/spending-homelessness/homeless_operations", START, END, unit="usd", period=YEARS, **money),
        "count_up": grew("wa/results-homelessness/homeless_pit"), "outside_then": outside("2019"), "outside_now": outside("2026"),
        "reported_then": reported("wa/spending-homelessness/homeless_reporting_outside_king", START), "reported_now": reported("wa/spending-homelessness/homeless_reporting_outside_king", END),
        "king_reported_then": reported("wa/spending-homelessness/homeless_reporting", START, KING), "king_reported_now": reported("wa/spending-homelessness/homeless_reporting", END, KING),
        # Who is homeless.
        "night": night(), "records": db.figure(WA, "wa/results-homelessness/homeless_snapshot", "", "2026", unit="count", period="January 2026", **people),
        "year_any": result("wa/services-homelessness/homeless_over_year", period="FY2025", words="year ending June 2025"),
        "year_new": result("wa/services-homelessness/homeless_over_year", "New", "FY2025", words="year ending June 2025"),
        "records_up": grew("wa/results-homelessness/homeless_snapshot"),
        "residents_up": db.figure(
            "WITH o AS (SELECT w.period, w.value - k.value AS value FROM figures w JOIN figures k ON k.government_id = 'wa/king-county' AND k.measure_id = w.measure_id "
            "AND k.period = w.period WHERE w.government_id = 'wa' AND w.measure_id = 'wa/about-population/population') "
            "SELECT 100.0 * (b.value / a.value - 1) FROM o a JOIN o b ON b.period = '2026' WHERE a.period = '2019'",
            unit="percent", period=span, source_id="wa/about-population"),
        "outside_up": grew("wa/results-homelessness/homeless_pit", "Unsheltered"), "sheltered_up": grew("wa/results-homelessness/homeless_pit", "Sheltered"),
        "king_now": night(sql=KING),
        "king_up": db.figure(f"SELECT 100.0 * (({KING}) / ({KING}) - 1)", "wa/results-homelessness/homeless_pit", "", "2026", "wa/results-homelessness/homeless_pit", "", "2022",
                             unit="percent", period="2022 to 2026", **people),
        "king_spent_then": db.figure(f"SELECT ({KING}) * {CPI.format('?')} / {CPI.format('?')}", "wa/spending-homelessness/homeless_operations", "", START, END, START, unit="usd",
                                     period="year ending June 2019, in 2026 dollars", status="provisional", **money),
        "king_spent_now": spent("wa/spending-homelessness/homeless_operations", sql=KING),
        # Where the money went.
        "state_cents": db.figure(
            f"SELECT 100.0 * SUM(CASE WHEN category = 'State' THEN after - before END) / SUM(CASE WHEN category = '' THEN after - before END) FROM ({PARTS})",
            "wa/spending-homelessness/homeless_funding", START, END, unit="count", period=span, status="provisional", **money),
        "grant_then": db.figure(f"SELECT ({WA}) * {CPI.format('?')} / {CPI.format('?')}", "wa/services-homelessness/homeless_streams_outside_king", GRANT_THEN, START, END, START, unit="usd",
                                period="year ending June 2019, in 2026 dollars", status="provisional", **results),
        "grant_now": db.figure(WA, "wa/services-homelessness/homeless_streams_outside_king", GRANT_NOW, END, unit="usd", period=YEARS, **results),
        "rent_relief": db.figure(WA, "wa/spending-homelessness/homeless_rent_relief", "", "FY2022", unit="usd", period="year ending June 2022", **money),
        "fell": fell(""), "fell_state": fell("State"),
        "total": spent("wa/spending-homelessness/homeless_operations"),
        "state_share": share("wa/spending-homelessness/homeless_funding", "State"), "local_share": share("wa/spending-homelessness/homeless_funding", "Local"), "federal_share": share("wa/spending-homelessness/homeless_funding", "Federal"),
        "shelter_share": share("wa/spending-homelessness/homeless_operations", "Emergency shelter"), "supportive_share": share("wa/spending-homelessness/homeless_operations", "Permanent supportive housing"),
        "shelter_beds_up": beds_up("Emergency shelter"), "supportive_beds_up": beds_up("Permanent supportive housing"),
        "bed_then": bed_cost(START), "bed_now": bed_cost(END),
        "own_staff": local("Pay of their own staff", "Benefits of their own staff"),
        "largest": db.figure(WA, "wa/services-homelessness/homeless_agencies", LARGEST, END, unit="usd", period=YEARS, **results),
        "per_night": per_person("wa/spending-homelessness/homeless_operations", "", END, "wa/results-homelessness/homeless_pit", "2026", YEARS),
        "per_year": per_person("wa/spending-homelessness/homeless_operations", "", "FY2025", "wa/services-homelessness/homeless_over_year", "FY2025", "year ending June 2025"),
        "housed_share": share("wa/spending-homelessness/homeless_operations", "Permanent supportive housing", "Homelessness prevention"),
        "housed_people": db.figure(f"SELECT ({WA}) + ({WA})", "wa/services-homelessness/homeless_people_served", "Permanent supportive housing", END,
                                   "wa/services-homelessness/homeless_people_served", "Homelessness prevention", END, unit="count", period=YEARS, **results),
        "lasting_each": db.figure(f"SELECT ({WA}) / ({WA})", "wa/spending-homelessness/homeless_operations", "Permanent supportive housing", END,
                                  "wa/services-homelessness/homeless_people_served", "Permanent supportive housing", END, unit="usd", period=YEARS, **money),
        "missed": result("wa/services-homelessness/homeless_audited_programs", period="2022", words="2022"),
        "acted": result("wa/services-homelessness/homeless_audited_programs", "Action taken", "2022", words="2022"),
        # Why the count has not fallen.
        "arrived": result("wa/results-housing-outcomes/homeless_first_time"), "arrived_2018": result("wa/results-housing-outcomes/homeless_first_time", period="FY2018", words="year ending September 2018"),
        "left": result("wa/results-housing-outcomes/homeless_left_for_housing"), "left_2019": result("wa/results-housing-outcomes/homeless_left_for_housing", period="FY2019", words="year ending September 2019"), "left_share": part("wa/results-housing-outcomes/homeless_left_for_housing", "wa/results-housing-outcomes/homeless_left_programs"),
        "returned": part("wa/results-housing-outcomes/homeless_returned", "wa/results-housing-outcomes/homeless_housed_earlier"), "kept": part("wa/results-housing-outcomes/homeless_lasting_homes_kept", "wa/results-housing-outcomes/homeless_lasting_homes"),
        "rent_then": housing("wa/about-housing/median_rent", "2019", "usd"), "rent_now": housing("wa/about-housing/median_rent", "2025", "usd"),
        "rent_up": db.figure(f"SELECT 100.0 * (({WA}) / ({WA}) - 1)", "wa/about-housing/median_rent", "", "2025", "wa/about-housing/median_rent", "", "2019",
                             unit="percent", period="2019 to 2025", source_id="wa/about-housing"),
        "rent_inflation": db.figure(f"SELECT 100.0 * (({WA}) / ({WA}) - 1)", "wa/about-income-and-inflation/cpi_us", "", "2025", "wa/about-income-and-inflation/cpi_us", "", "2019",
                                    unit="percent", period="2019 to 2025", source_id="wa/about-income-and-inflation"),
        "empty_then": housing("wa/about-housing/rental_vacancy", "2019", "percent"), "empty_now": housing("wa/about-housing/rental_vacancy", "2025", "percent"),
        "addiction": part("wa/services-homelessness/homeless_adult_needs", "wa/services-homelessness/homeless_adult_needs", "2026", "January 2026", "Addiction"),
        "mental": part("wa/services-homelessness/homeless_adult_needs", "wa/services-homelessness/homeless_adult_needs", "2026", "January 2026", "Mental health disorder"),
        "few_added": adults("{now} - {then}", FEW, FEW),
        "serious_down": adults("({then} - {then}) - ({now} - {now})", "", FEW, "", FEW),
        # Counties.
        "counties_up": db.figure(
            "SELECT SUM(b.value > a.value) FROM figures a JOIN figures b ON b.government_id = a.government_id AND b.measure_id = a.measure_id AND b.category = '' "
            "AND b.period = '2026' WHERE a.measure_id = 'wa/results-homelessness/homeless_pit' AND a.category = '' AND a.period = '2019' AND a.government_id LIKE 'wa/%-county' "
            "AND a.government_id <> 'wa/king-county'", unit="count", period=span, **people),
        "counties": db.figure("SELECT COUNT(*) FROM governments WHERE kind = 'county' AND id <> 'wa/king-county'", unit="count", period="2026", **people),
    }

    # Stop when a sentence would stop being true.
    v = {key: figure.value for key, figure in figures.items()}
    if not (95 < v["spending_up"] < 125 and v["spending_up"] > v["count_up"] > v["residents_up"] > v["records_up"] > 0 and v["outside_up"] > v["sheltered_up"] > 0):
        raise AnswerError("spending no longer about doubled, or the order of the changes moved; reread the page before publishing it")
    if abs(v["reported_now"] - v["reported_then"]) > 5 or v["king_reported_then"] > 50 or v["king_reported_now"] < 60:
        raise AnswerError("the share of projects that report dollars moved; rewrite what the page says about better reporting")
    if not (v["state_cents"] > 60 and v["grant_now"] > 6 * v["grant_then"] and v["state_share"] > v["local_share"] > v["federal_share"]):
        raise AnswerError("the state no longer supplied most of the added money; rewrite why spending rose")
    if not (v["bed_now"] > 1.2 * v["bed_then"] and v["shelter_beds_up"] > 25 and v["supportive_beds_up"] > 25):
        raise AnswerError("beds or the cost of a bed moved; rewrite what the money bought")
    if not (local("Services bought from others").value > 94 and v["own_staff"] < 5 and 8 < 100 * v["largest"] / v["total"] < 12):
        raise AnswerError("who got the money changed; rewrite that section")
    drops = {r["category"]: r["drop_"] for r in db.rows(
        "SELECT a.category, a.value - COALESCE(ka.value, 0) - b.value + COALESCE(kb.value, 0) AS drop_ FROM figures a "
        "JOIN figures b ON b.government_id = 'wa' AND b.measure_id = a.measure_id AND b.category = a.category AND b.period = 'FY2026' "
        "LEFT JOIN figures ka ON ka.government_id = 'wa/king-county' AND ka.measure_id = a.measure_id AND ka.category = a.category AND ka.period = a.period "
        "LEFT JOIN figures kb ON kb.government_id = 'wa/king-county' AND kb.measure_id = a.measure_id AND kb.category = a.category AND kb.period = b.period "
        "WHERE a.government_id = 'wa' AND a.measure_id = 'wa/spending-homelessness/homeless_operations' AND a.category <> '' AND a.period = 'FY2025'")}
    if not (0.8 < v["fell_state"] / v["fell"] < 1 and max(drops, key=drops.get) == "Emergency shelter"):
        raise AnswerError("the drop in 2026 is no longer mostly state money and shelter; rewrite that sentence and the words on the chart")
    flow = {name: {r["period"][2:]: r["value"] for r in db.rows(
        "SELECT period, value FROM figures WHERE government_id = 'wa' AND measure_id = ? ORDER BY period", measure)}
        for name, measure in (("Came for the first time", "wa/results-housing-outcomes/homeless_first_time"), ("Left for housing", "wa/results-housing-outcomes/homeless_left_for_housing"))}
    came, went = flow.values()
    if not all(came[year] > 1.5 * went[year] for year in came) or went["2024"] > went["2019"] or abs(came["2018"] / came["2024"] - 1) > 0.05:
        raise AnswerError("arrivals and exits moved; rewrite why the count is not falling")
    recent = db.value(f"SELECT ({WA}) / ({WA}) - ({WA}) / ({WA})", "wa/about-housing/median_rent", "", "2025", "wa/about-housing/median_rent", "", "2023", "wa/about-income-and-inflation/cpi_us", "", "2025", "wa/about-income-and-inflation/cpi_us", "", "2023")
    if recent <= 0:
        raise AnswerError("rents no longer beat inflation while more rentals stood empty; rewrite that paragraph")
    if not (v["rent_up"] > v["rent_inflation"] + 5 and v["empty_now"] > v["empty_then"] + 1 and v["few_added"] > 0 and v["serious_down"] > 0):
        raise AnswerError("rents, empty rentals or the needs of homeless adults moved; rewrite those sections")
    kinds = {r["category"]: r["value"] for r in db.rows(
        "SELECT category, value FROM figures WHERE government_id = 'wa' AND measure_id = 'wa/spending-homelessness/homeless_operations' AND period = ?", END)}
    rest = kinds.pop("") - sum(kinds[name] for name in TYPES)
    if list(TYPES)[:4] != sorted(kinds, key=kinds.get, reverse=True)[:4]:
        raise AnswerError("the largest uses changed; rewrite what the money buys")

    # Counts outside King County. The state less King where both exist, otherwise the sum of the other 38 counties.
    counted = {r["period"]: r["value"] for r in db.rows(COUNTIES)}
    for r in db.rows(OUTSIDE, "wa/results-homelessness/homeless_pit", ""):
        if counted.get(r["period"], r["value"]) != r["value"]:
            raise AnswerError(f"the counties do not add up to the state less King in {r['period']}")
        counted[r["period"]] = r["value"]
    real = {r["year"]: r["value"] for r in db.rows(
        f"SELECT SUBSTR(f.period, 3) AS year, f.value * {CPI.format('?')} / {CPI.format('f.period')} AS value FROM figures f WHERE f.government_id = 'wa' "
        "AND f.measure_id = 'wa/spending-homelessness/homeless_operations_outside_king' AND f.category = '' AND f.period >= ? ORDER BY f.period", END, START)}

    def change(name, values, **extra):
        return Series(name, [Point(year, 100 * (values[year] / values["2019"] - 1), **extra) for year in sorted(values) if year >= "2019"])
    spending, count = change("Spending, after inflation", real), change("People counted", counted)
    if abs(spending.points[-1].value - v["spending_up"]) > 0.01 or abs(count.points[-1].value - v["count_up"]) > 0.01:
        raise AnswerError("the main chart does not end at the numbers in the answer")
    king = {r["period"]: r["value"] for r in db.rows(
        "SELECT period, value FROM figures WHERE government_id = 'wa/king-county' AND measure_id = 'wa/results-homelessness/homeless_pit' AND category = '' ORDER BY period")}

    charts = {
        "main": Chart(
            "lines", "Percent change since 2019, outside King County", "percent", [spending, count], ["wa/spending-homelessness", "wa/results-homelessness", "wa/about-income-and-inflation"],
            lead="People counted", plus=True,
            note="Spending is for years ending in June. The state did not collect it for 2020, and there was no full count in January 2021. "
                 "The newest inflation figure could still change a little."),
        "uses": Chart("bars", "What the money paid for across Washington, year ending June 2026", "usd",
                      [Series("Reported spending", [*(Point(plain, kinds[name], sub=sub, highlight=name == "Emergency shelter") for name, (plain, sub) in TYPES.items()),
                                                    Point("Everything else", rest, sub="such as day centers and referrals")])], ["wa/spending-homelessness"]),
        # The home page shows this one too.
        "growth": Chart("bars", "Change outside King County from 2019 to 2026", "percent",
                        [Series("Change", [Point("Spending, after inflation", v["spending_up"]), Point("People counted on one January night", v["count_up"], highlight=True),
                                           Point("Residents", v["residents_up"]), Point("People homeless in January, from state records", v["records_up"])])],
                        ["wa/spending-homelessness", "wa/results-homelessness", "wa/about-population"], plus=True, noun="Measure"),
        "flow": Chart("lines", "People in Washington's homeless programs each year", "count",
                      [Series(name, [Point(year, value) for year, value in values.items() if year >= "2019"]) for name, values in flow.items()],
                      ["wa/results-housing-outcomes"], lead="Left for housing", noun="Year ending September", zero=True,
                      note="Shelters, short-term programs and housing programs, statewide. It leaves out people who never came to a program."),
        "king": Chart("columns", "King County's January number, as published by the state", "count",
                      [Series("People", [Point(y, n, highlight=y >= "2022") for y, n in king.items()])], ["wa/results-homelessness"], noun="January",
                      note="From 2022 on, the number of people outside is an estimate from a survey. Do not compare those years with earlier ones."),
    }

    rate = db.figure("SELECT 10000.0 * c.value / p.value FROM figures c JOIN figures p ON p.government_id = 'wa' AND p.measure_id = 'wa/about-population/population' AND p.period = c.period "
                     "WHERE c.government_id = 'wa' AND c.measure_id = 'wa/results-homelessness/homeless_pit' AND c.category = '' AND c.period = '2026'", unit="count", period="January 2026", **people)

    return PageData(
        topic="places",
        figures=figures,
        charts=charts,
        places={"homeless-count": county_block(db, rate)},
    )
