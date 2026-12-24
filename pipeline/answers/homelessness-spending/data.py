"""Reported spending on homelessness beside the January count, the estimate from service records and recorded exits to housing."""

from answers import PageData, AnswerError, Chart, Database, Figure, PlaceRow, Places, Point, Series


START, END = "FY2019", "FY2026"
YEARS = "year ending June 2026"
WA = "SELECT value FROM figures WHERE government_id = 'wa' AND measure_id = ? AND category = ? AND period = ?"
KING = WA.replace("'wa'", "'county:king'")
CPI = ("(SELECT value FROM figures WHERE government_id = 'wa' AND measure_id = 'cpi_us' AND category = '' "
       "AND period_type = 'fiscal_year' AND period = {})")
# Reported operations outside King County by category, in dollars of the later year. Parameters: measure, first year, last year.
PARTS = f"""
    SELECT a.category, (a.value - COALESCE(ka.value, 0)) * {CPI.format('b.period')} / {CPI.format('a.period')} AS before,
           b.value - COALESCE(kb.value, 0) AS after
    FROM figures a
    JOIN figures b ON b.government_id = 'wa' AND b.measure_id = a.measure_id AND b.category = a.category
    LEFT JOIN figures ka ON ka.government_id = 'county:king' AND ka.measure_id = a.measure_id AND ka.category = a.category AND ka.period = a.period
    LEFT JOIN figures kb ON kb.government_id = 'county:king' AND kb.measure_id = a.measure_id AND kb.category = a.category AND kb.period = b.period
    WHERE a.government_id = 'wa' AND a.measure_id = ? AND a.period = ? AND b.period = ?
"""
REAL = f"SELECT 100.0 * (after / before - 1) FROM ({PARTS}) WHERE category = ''"
# The state less King County, by year, for counts of people. Parameters: measure, category.
OUTSIDE = """
    SELECT w.period, w.value - k.value AS value FROM figures w
    JOIN figures k ON k.government_id = 'county:king' AND k.measure_id = w.measure_id AND k.category = w.category AND k.period = w.period
    WHERE w.government_id = 'wa' AND w.measure_id = ? AND w.category = ?
"""
# Every county except King, for the years when only King skipped its count. Complete only when all 38 are there.
COUNTIES = """
    SELECT period, SUM(value) AS value FROM figures WHERE measure_id = 'homeless_pit' AND category = '' AND government_id LIKE 'county:%'
    AND government_id <> 'county:king' GROUP BY period HAVING COUNT(*) = 38
"""
# The Auditor's homeless services account, for cities and counties. Parameter: year.
FILED = """
    WITH filed AS (
        SELECT g.id, g.name, g.kind, f.value FROM figures f JOIN governments g ON g.id = f.government_id
        WHERE f.measure_id = 'sao_spending' AND f.category = 'Homeless services' AND f.period = ? AND g.kind IN ('city', 'county')
          AND NOT EXISTS (SELECT 1 FROM notes n WHERE n.government_id = f.government_id AND n.period = f.period
                          AND n.measure_id = f.measure_id AND n.category = f.category AND n.kind = 'likely_error')
    )
"""
# Household exits outside King County by type of program: the two with the most growth, and the two people think of first.
EXITS = {"Coordinated entry": "Intake", "Homelessness prevention": "Prevention", "Emergency shelter": "Shelter", "Rapid rehousing": "Rapid rehousing"}
TYPES = {
    "Emergency shelter": "a bed for now",
    "Permanent supportive housing": "a lasting home, with services",
    "Rapid rehousing": "short-term rent help to get housed",
    "Homelessness prevention": "help to avoid losing a home",
    "Other permanent housing": "",
    "Services only": "help without a bed",
    "Transitional housing": "housing for a limited time",
    "Street outreach": "",
}


def county_block(db: Database, state_rate: Figure) -> Places:
    counts = {(r["government_id"], r["period"]): r["value"] for r in db.rows(
        "SELECT government_id, period, value FROM figures WHERE measure_id = 'homeless_pit' AND category = '' AND government_id LIKE 'county:%'")}
    periods = sorted({period for _, period in counts})
    rows = []
    for r in db.rows(
            """SELECT g.id, g.name, p.value AS people, s.value AS spent FROM governments g
               JOIN figures p ON p.government_id = g.id AND p.measure_id = 'population' AND p.period = '2026'
               LEFT JOIN figures s ON s.government_id = g.id AND s.measure_id = 'homeless_operations' AND s.category = '' AND s.period = ?
               WHERE g.kind = 'county' ORDER BY g.name""", END):
        gid, king = r["id"], r["id"] == "county:king"
        first = "2022" if king else "2019"
        now, then = counts[gid, "2026"], counts[gid, first]

        def count(period):
            return Figure(counts[gid, period], "count", f"January {period}", "homeless_count",
                          "SELECT value FROM figures WHERE government_id = ? AND measure_id = 'homeless_pit' AND category = '' AND period = ?", (gid, period))
        figures = {"now": count("2026"), "then": count(first)}
        words = (f"**{{now}}** people were {'estimated to be homeless' if king else 'counted as homeless'} on one night in January 2026, "
                 f"{'up from' if now > then else 'down from' if now < then else 'the same as'} {{then}} in {first}.")
        if now >= 20:
            figures["rate"] = Figure(10_000 * now / r["people"], "count", "January 2026", "homeless_count",
                                     "SELECT 10000.0 * c.value / p.value FROM figures c JOIN figures p ON p.government_id = c.government_id AND p.measure_id = 'population' "
                                     "AND p.period = c.period WHERE c.government_id = ? AND c.measure_id = 'homeless_pit' AND c.category = '' AND c.period = '2026'", (gid,))
            figures["state_rate"] = state_rate
            words += " That is {rate} for every 10,000 residents. The state figure is {state_rate}."
        if r["spent"]:
            figures["spent"] = Figure(r["spent"], "usd", YEARS, "homeless_spending", WA.replace("'wa'", "?"), (gid, "homeless_operations", "", END))
            words += " Projects there reported spending {spent} in the year ending June 2026."
        if king:
            words += " We start in 2022 because the method changed that year."
        elif now < 100:
            words += " With so few people counted, a small change can look large."
        slug = gid.split(":")[1] + "-county"
        rows.append(PlaceRow(id=slug, kind="county", name=r["name"], figures=figures, county=slug, link=f"/places/{slug}",
                             values=[counts.get((gid, period)) for period in periods], say=words))
    return Places(
        question="How many people were counted as homeless in {place}?", sentence="**{now}**", start="pierce-county", rows=rows,
        chart={"kind": "columns", "unit": "count", "noun": "January", "title": "People counted as homeless on one January night, {place}", "periods": periods,
               "series_name": "People counted", "source_ids": ["homeless_count", "homeless_spending", "ofm_population"],
               "note": "Some years had no full count. A zero means no one was found, not that no one was homeless. Counties count in different ways, "
                       "so compare a county with its own past before comparing it with another."})


def build(db: Database) -> PageData:
    money, people = {"source_id": "homeless_spending"}, {"source_id": "homeless_count"}
    span = "2019 to 2026"

    def spent(measure, category="", period=END, sql=WA, **extra):
        return db.figure(sql, measure, category, period, unit="usd", period=YEARS if period == END else f"year ending June {period[2:]}", **money, **extra)

    def share(measure, category):
        return db.figure(f"SELECT 100.0 * ({WA}) / ({WA})", measure, category, END, measure, "", END, unit="percent", period=YEARS, **money)

    def real(start):
        return db.figure(REAL, "homeless_operations", start, END, unit="percent", period=f"{start[2:]} to 2026", status="provisional", **money)

    def grew(measure, category="", start="2019", source="homeless_count", sign=1):
        return db.figure(f"WITH o AS ({OUTSIDE}) SELECT {sign} * 100.0 * (b.value / a.value - 1) FROM o a JOIN o b ON b.period = '2026' WHERE a.period = ?",
                         measure, category, start, unit="percent", period=f"{start} to 2026", source_id=source)

    def night(category="", period="2026", sql=WA):
        return db.figure(sql, "homeless_pit", category, period, unit="count", period=f"January {period}", **people)

    def reported(period):
        return db.figure(WA, "homeless_reporting_outside_king", "", period, unit="percent", period=f"year ending June {period[2:]}", **money)

    def households(category, period):
        return db.figure(WA, "homeless_household_exits_outside_king", category, period, unit="count", period=f"year ending June {period[2:]}", **money)

    def king_intake(period):
        return db.figure(f"SELECT ({WA}) - ({WA})", "homeless_household_exits_by_project", "Coordinated entry", period, "homeless_household_exits_outside_king",
                         "Coordinated entry", period, unit="count", period=f"year ending June {period[2:]}", **money)

    def filed(expression, *params, year="2024"):
        return db.figure(FILED + f"SELECT {expression} FROM filed", year, *params, unit="usd", period=year, source_id="sao_filings")

    def added(measure, category):
        return db.figure(f"SELECT after - before FROM ({PARTS}) WHERE category = ?", measure, START, END, category, unit="usd", period=span, **money)

    figures = {
        "spending_up": real(START), "from_2018": real("FY2018"), "from_2024": real("FY2024"),
        "count_up": grew("homeless_pit"), "count_from_2018": grew("homeless_pit", start="2018"),
        "count_from_2024": grew("homeless_pit", start="2024", sign=-1),
        "records_up": grew("homeless_snapshot"),
        "residents_up": db.figure(
            "WITH o AS (SELECT w.period, w.value - k.value AS value FROM figures w JOIN figures k ON k.government_id = 'county:king' AND k.measure_id = w.measure_id "
            "AND k.period = w.period WHERE w.government_id = 'wa' AND w.measure_id = 'population') "
            "SELECT 100.0 * (b.value / a.value - 1) FROM o a JOIN o b ON b.period = '2026' WHERE a.period = '2019'",
            unit="percent", period=span, source_id="ofm_population"),
        "total": spent("homeless_operations"),
        "each": db.figure(
            "SELECT s.value / p.value FROM figures s JOIN figures p ON p.government_id = 'wa' AND p.measure_id = 'population_april' AND p.period = s.period "
            "AND p.period_type = 'fiscal_year' WHERE s.government_id = 'wa' AND s.measure_id = 'homeless_operations' AND s.category = '' AND s.period = ?",
            END, unit="usd_per_person", period=YEARS, **money),
        "state_share": share("homeless_funding", "State"), "local_share": share("homeless_funding", "Local"),
        "federal_share": share("homeless_funding", "Federal"),
        "state_part": db.figure(
            f"SELECT 100.0 * SUM(CASE WHEN category = 'State' THEN after - before END) / SUM(CASE WHEN category = '' THEN after - before END) FROM ({PARTS})",
            "homeless_funding", START, END, unit="percent", period=span, status="provisional", **money),
        "shelter_share": share("homeless_operations", "Emergency shelter"), "supportive_share": share("homeless_operations", "Permanent supportive housing"),
        "shelter_added": added("homeless_operations", "Emergency shelter"), "prevention_added": added("homeless_operations", "Homelessness prevention"),
        "untyped_then": db.figure(f"SELECT ({WA}) - ({KING})", "homeless_operations", "Type not reported", START, "homeless_operations", "Type not reported", START,
                                  unit="usd", period="year ending June 2019", **money),
        "reported_then": reported(START), "reported_low": reported("FY2021"), "reported_now": reported(END),
        "exits": db.figure(WA, "homeless_person_exits", "", END, unit="count", period=YEARS, **money),
        "intake_exits": db.figure(WA, "homeless_person_exits_by_project", "Coordinated entry", END, unit="count", period=YEARS, **money),
        "prevention_exits": db.figure(WA, "homeless_person_exits_by_project", "Homelessness prevention", END, unit="count", period=YEARS, **money),
        "households_then": households("", START), "households_now": households("", END),
        "intake_part": db.figure(
            f"SELECT 100.0 * (({WA}) - ({WA})) / (({WA}) - ({WA}))", *(x for category in ("Coordinated entry", "") for period in (END, START)
                                                                   for x in ("homeless_household_exits_outside_king", category, period)),
            unit="percent", period=span, **money),
        "king_intake_then": king_intake(START), "king_intake_now": king_intake(END),
        "night": night(), "records": db.figure(WA, "homeless_snapshot", "", "2026", unit="count", period="January 2026", **people),
        "outside_up": grew("homeless_pit", "Unsheltered"), "sheltered_up": grew("homeless_pit", "Sheltered"),
        "king_now": night(sql=KING),
        "king_up": db.figure(f"SELECT 100.0 * (({KING}) / ({KING}) - 1)", "homeless_pit", "", "2026", "homeless_pit", "", "2022",
                             unit="percent", period="2022 to 2026", **people),
        "king_spent_then": spent("homeless_operations", period=START, sql=KING), "king_spent_now": spent("homeless_operations", sql=KING),
        "king_blank_then": db.figure(KING, "homeless_reporting", "", START, unit="percent", period="year ending June 2019", **money),
        "king_blank_now": db.figure(KING, "homeless_reporting", "", END, unit="percent", period=YEARS, **money),
        "counties_up": db.figure(
            "SELECT SUM(b.value > a.value) FROM figures a JOIN figures b ON b.government_id = a.government_id AND b.measure_id = a.measure_id AND b.category = '' "
            "AND b.period = '2026' WHERE a.measure_id = 'homeless_pit' AND a.category = '' AND a.period = '2019' AND a.government_id LIKE 'county:%' "
            "AND a.government_id <> 'county:king'", unit="count", period=span, **people),
        "counties": db.figure("SELECT COUNT(*) FROM governments WHERE kind = 'county' AND id <> 'county:king'", unit="count", period="2026", **people),
        "pierce_part": db.figure(
            f"WITH o AS ({OUTSIDE}) SELECT 100.0 * ((SELECT value FROM figures WHERE government_id = 'county:pierce' AND measure_id = 'homeless_pit' AND category = '' AND period = '2026') "
            "- (SELECT value FROM figures WHERE government_id = 'county:pierce' AND measure_id = 'homeless_pit' AND category = '' AND period = '2019')) "
            "/ (b.value - a.value) FROM o a JOIN o b ON b.period = '2026' WHERE a.period = '2019'", "homeless_pit", "",
            unit="percent", period=span, **people),
        "cities_filed": filed("SUM(CASE WHEN kind = ? THEN value END)", "city"), "counties_filed": filed("SUM(CASE WHEN kind = ? THEN value END)", "county"),
        **{f"seattle_{year}": filed("SUM(CASE WHEN id = ? THEN value END)", "city:seattle", year=year) for year in ("2017", "2020", "2021", "2024")},
        **{f"{kind}_count": db.figure(FILED + "SELECT COUNT(*) FROM filed WHERE kind = ?", "2024", kind, unit="count", period="2024", source_id="sao_filings")
           for kind in ("city", "county")},
        "authority": db.figure("SELECT value FROM figures WHERE government_id = 'special:3268' AND measure_id = 'sao_spending' AND category = '' AND period = '2024'",
                               unit="usd", period="2024", source_id="sao_filings"),
        "rent_relief": db.figure(WA, "homeless_rent_relief", "", "FY2022", unit="usd", period="year ending June 2022", **money),
    }

    v = {key: figure.value for key, figure in figures.items()}
    if not (v["spending_up"] > v["count_up"] > v["residents_up"] > v["records_up"] > 0 and v["count_from_2024"] > 0 and v["from_2024"] > 0):
        raise AnswerError("the order of the changes moved; reread the page before publishing it")
    exits = {name: {r["period"][2:]: r["value"] for r in db.rows(
        "SELECT period, value FROM figures WHERE government_id = 'wa' AND measure_id = 'homeless_household_exits_outside_king' AND category = ? ORDER BY period", name)}
        for name in EXITS}
    if not (all(exits[name]["2026"] < exits[name]["2019"] for name in ("Emergency shelter", "Rapid rehousing")) and v["king_intake_then"] < 100
            and abs(v["reported_now"] - v["reported_then"]) < 5):
        raise AnswerError("the exits or the reporting moved; reread those sections before publishing them")
    if db.value(FILED + "SELECT COUNT(*) FROM filed WHERE id = 'city:seattle'", "2018") or db.value(FILED + "SELECT COUNT(*) FROM filed WHERE id = 'city:seattle'", "2019"):
        raise AnswerError("Seattle now has an amount for 2018 or 2019; rewrite the section on city and county filings")
    others = FILED + "SELECT SUM(value) FROM filed WHERE kind = 'city' AND id <> 'city:seattle'"
    if db.value(others, "2021") > db.value(others, "2020"):
        raise AnswerError("other cities also rose in 2021; Seattle no longer accounts for the whole jump")

    # Counts outside King County. The state less King where both exist, otherwise the sum of the other 38 counties.
    counted = {r["period"]: r["value"] for r in db.rows(COUNTIES)}
    for r in db.rows(OUTSIDE, "homeless_pit", ""):
        if counted.get(r["period"], r["value"]) != r["value"]:
            raise AnswerError(f"the counties do not add up to the state less King in {r['period']}")
        counted[r["period"]] = r["value"]
    if not (real("FY2025").value < 0 and counted["2026"] < counted["2025"]):
        raise AnswerError("spending and the count no longer both fell in the latest year; rewrite the note on the starting year")

    spending = db.series("Spending", "SELECT SUBSTR(period, 3), value FROM figures WHERE government_id = 'wa' "
                         "AND measure_id = 'homeless_operations_outside_king' AND category = '' AND period_type = 'fiscal_year' ORDER BY period")
    prices = db.prices("fiscal_year")
    for point in prices.points:
        point.label = point.label.removeprefix("FY")
    residents = db.series(
        "Residents", "SELECT SUBSTR(w.period, 3), w.value - k.value FROM figures w JOIN figures k ON k.government_id = 'county:king' AND k.measure_id = w.measure_id "
        "AND k.period = w.period AND k.period_type = w.period_type WHERE w.government_id = 'wa' AND w.measure_id = 'population_april' AND w.period_type = 'fiscal_year' "
        "AND w.period >= 'FY2018' ORDER BY w.period")

    payers = db.rows("SELECT category, value FROM figures WHERE government_id = 'wa' AND measure_id = 'homeless_funding' AND category <> '' AND period = ? "
                     "ORDER BY value DESC", END)
    kinds = {r["category"]: r["value"] for r in db.rows(
        "SELECT category, value FROM figures WHERE government_id = 'wa' AND measure_id = 'homeless_operations' AND period = ?", END)}
    rest = kinds.pop("") - sum(kinds[name] for name in TYPES)
    if payers[0]["category"] != "State" or list(TYPES)[:4] != sorted(kinds, key=kinds.get, reverse=True)[:4]:
        raise AnswerError("the largest payers or uses changed; rewrite those sections")
    largest = db.rows(FILED + "SELECT * FROM filed ORDER BY value DESC, name LIMIT 7", "2024")

    def share_reporting(government, measure):
        return [Point(r["year"], r["value"]) for r in db.rows(
            "SELECT SUBSTR(period, 3) AS year, value FROM figures WHERE government_id = ? AND measure_id = ? AND category = '' AND period_type = 'fiscal_year' ORDER BY period",
            government, measure)]
    king = {r["period"]: r["value"] for r in db.rows(
        "SELECT period, value FROM figures WHERE government_id = 'county:king' AND measure_id = 'homeless_pit' AND category = '' ORDER BY period")}

    charts = {
        "main": Chart(
            "pace", "Reported spending on homelessness outside King County, and the January count", "usd", [spending],
            ["homeless_spending", "prices_and_incomes", "ofm_population"], prices=prices, people=residents, look="columns",
            note="Spending years end in June. The state did not collect spending for 2020, and there was no full count in January 2021. "
                 "In 2022 pandemic rent help moved to a separate sheet, which is not included. The newest inflation figure is provisional, because October 2025 prices were never published.",
            result={"title": "People counted as homeless outside King County on one January night", "unit": "count",
                    "series": [Series("People counted", [Point(year, counted[year]) for year in sorted(counted) if year >= "2018"])], "source_ids": ["homeless_count"]}),
        "reporting": Chart(
            "lines", "Share of listed projects that reported spending above zero", "percent",
            [Series("Outside King County", share_reporting("wa", "homeless_reporting_outside_king")), Series("King County", share_reporting("county:king", "homeless_reporting"))],
            ["homeless_spending"], lead="Outside King County", noun="Year ending June"),
        "payers": Chart("shares", "Who paid for homeless services across Washington, year ending June 2026", "usd",
                        [Series("Reported spending", [Point({"State": "State programs", "Local": "Cities, counties and other local sources", "Federal": "Federal programs",
                                                             "Private": "Private donors and foundations"}[r["category"]], r["value"], highlight=r["category"] == "State")
                                                      for r in payers])], ["homeless_spending"]),
        "uses": Chart("bars", "What the money paid for across Washington, year ending June 2026", "usd",
                      [Series("Reported spending", [*(Point(name, kinds[name], sub=sub, highlight=name == "Emergency shelter") for name, sub in TYPES.items()),
                                                    Point("Everything else", rest, sub="such as day centers and referrals")])], ["homeless_spending"]),
        "exits": Chart(
            "lines", "Household exits to permanent housing outside King County, by type of program", "count",
            [Series(short, [Point(year, value) for year, value in exits[name].items()]) for name, short in EXITS.items()],
            ["homeless_spending"], lead="Intake", noun="Year ending June",
            note="Intake is what the state calls coordinated entry. One household can be counted more than once. No report was made for 2020."),
        "growth": Chart("bars", "Change outside King County from 2019 to 2026", "percent",
                        [Series("Change", [Point("Reported spending, after inflation", v["spending_up"]), Point("People counted on one January night", v["count_up"]),
                                           Point("Residents", v["residents_up"]), Point("Monthly estimate from service records", v["records_up"], highlight=True)])],
                        ["homeless_spending", "homeless_count", "ofm_population"], plus=True, noun="Measure"),
        "king": Chart("columns", "King County's January figure, as published by the state", "count",
                      [Series("People", [Point(y, n, highlight=y >= "2022") for y, n in king.items()])], ["homeless_count"], noun="January",
                      note="Blue years use the method that began in 2022, so do not compare them with earlier ones. The county's homelessness authority gives a higher figure for 2024. "
                           "The two differ on the number in shelter."),
        "filed": Chart("bars", "The largest amounts cities and counties reported for homeless services in 2024", "usd",
                       [Series("Homeless services", [Point(r["name"], r["value"], highlight=r["id"] == "city:seattle",
                                                           link="/places/" + r["id"].split(":")[1] + ("-county" if r["kind"] == "county" else "")) for r in largest])],
                       ["sao_filings"], noun="City or county"),
    }

    rate = db.figure("SELECT 10000.0 * c.value / p.value FROM figures c JOIN figures p ON p.government_id = 'wa' AND p.measure_id = 'population' AND p.period = c.period "
                     "WHERE c.government_id = 'wa' AND c.measure_id = 'homeless_pit' AND c.category = '' AND c.period = '2026'", unit="count", period="January 2026", **people)

    return PageData(
        topic="places",
        figures=figures,
        charts=charts,
        places={"homeless-count": county_block(db, rate)},
    )
