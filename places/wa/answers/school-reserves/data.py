"""How long each district's savings would last, why they shrank after 2020-21, and what happens when they run out."""

from engine.answers import AnswerError, Chart, Database, Figure, PageData, Places, PlaceRow, Point, Series


# Savings were highest in 2020-21. The count of districts goes back to the first year on file, so nobody takes that year for normal.
FIRST, START, END, BEFORE = "2013-14", "2020-21", "2025-26", "2024-25"
MONTHS, DAYS = 12, 365
SMALL, MIDDLE, BIG = 500, 2000, 10000
FINANCE, LETTERS = {"source_id": "wa/spending-schools"}, {"source_id": "wa/audits-schools"}
WHOLE = "SELECT value FROM figures WHERE government_id = ? AND measure_id = ? AND category = ? AND period = ?"
# One row for each school district and year. Charter and tribal schools are left out.
DISTRICTS = f"""
    WITH d AS (
        SELECT g.id, REPLACE(g.name, ' School District', '') AS name, g.county, b.period, b.value AS savings, s.value AS spending,
               r.value AS income, e.value AS students, 1.0 * {DAYS} * b.value / s.value AS days, b.value < s.value / {MONTHS} AS low
        FROM figures b
        JOIN figures s ON s.government_id = b.government_id AND s.period = b.period AND s.measure_id = 'wa/spending-schools/school_spending' AND s.category = ''
        JOIN figures r ON r.government_id = b.government_id AND r.period = b.period AND r.measure_id = 'wa/spending-schools/school_revenue' AND r.category = ''
        JOIN figures e ON e.government_id = b.government_id AND e.period = b.period AND e.measure_id = 'wa/spending-schools/school_enrollment' AND e.category = ''
        JOIN governments g ON g.id = b.government_id
        WHERE b.measure_id = 'wa/spending-schools/school_fund_balance' AND b.category = '' AND g.detail = 'School district'
    )
"""
# The same district in the first and last year of the page.
PAIRS = DISTRICTS + f"""
    , pair AS (
        SELECT n.id, n.name, n.students, n.low, n.days AS now, o.days AS before, 1.0 * n.students / o.students - 1 AS growth
        FROM d n JOIN d o ON o.id = n.id AND o.period = '{START}' WHERE n.period = '{END}'
    )
"""
MEDIAN = DISTRICTS + """
    , ordered AS (SELECT days, ROW_NUMBER() OVER (ORDER BY days) AS place, COUNT(*) OVER () AS size FROM d WHERE period = ? AND students >= ? AND students < ?)
    SELECT AVG(days) FROM ordered WHERE place IN ((size + 1) / 2, (size + 2) / 2)
"""
SIZES = [("Under 500 students", 0, SMALL), ("500 to 1,999", SMALL, MIDDLE), ("2,000 to 9,999", MIDDLE, BIG), ("10,000 or more", BIG, 10 ** 9)]
LIKE = {0: "with fewer than 500 students", SMALL: "with 500 to 1,999 students", MIDDLE: "with 2,000 to 9,999 students", BIG: "with 10,000 students or more"}

COSTS, FEWER, LATE, OFFICE, LESS, PANDEMIC, VOTERS = REASONS = (
    "Costs rose, or the state didn't cover them", "Fewer students", "Staffing or spending wasn't cut enough",
    "Problems with budgets, bookkeeping or leadership changes", "Other state or local money came up short",
    "Pandemic money ended", "Voters rejected a local school tax")
PAY = ("Salaries of teachers, principals and other certificated staff", "Salaries of aides, drivers, office and other classified staff", "Employee benefits")
UNDER_RULES = {"Vancouver", "Shelton", "Kiona-Benton City", "Prosser", "Burlington-Edison", "Mabton", "Yelm", "Prescott"}
RELEASED = {"Bellevue", "La Conner", "Marysville", "Mount Baker", "Tukwila"}


def code(db: Database, name: str) -> str:
    return db.rows("SELECT id FROM governments WHERE name = ? AND detail = 'School district'", f"{name} School District")[0]["id"]


def rules(db: Database, value: int) -> set[str]:
    return {r["name"] for r in db.rows(
        "SELECT REPLACE(g.name, ' School District', '') AS name FROM figures f JOIN governments g ON g.id = f.government_id "
        "WHERE f.measure_id = 'wa/audits-schools/school_under_state_rules' AND f.value = ?", value)}


def guard(db: Database) -> None:
    """Stop the build when a sentence on the page would stop being true."""
    def names(where):
        return {r["name"] for r in db.rows(DISTRICTS + f"SELECT name FROM d WHERE {where}")}

    def one(sql, *params):
        return db.value(sql, *params)

    low = names(f"period = '{END}' AND low")
    checks = {
        "districts below zero": names(f"period = '{END}' AND savings < 0") == {"Vancouver", "Shelton", "Kiona-Benton City"},
        "large districts named at the top": {"Seattle", "Tacoma", "Vancouver", "Spokane Public Schools", "Kent", "Bellevue"} <= low,
        "Bellevue below zero the year before": "Bellevue" in names(f"period = '{BEFORE}' AND savings < 0"),
        "districts under the state's rules": rules(db, 1) == UNDER_RULES and rules(db, 0) == RELEASED,
        "released districts still low": RELEASED & low == RELEASED - {"Tukwila"},
        "fewest low districts in START": one(DISTRICTS + "SELECT COUNT(*) FROM (SELECT period, SUM(low) AS n FROM d GROUP BY period "
                                             "HAVING n <= (SELECT SUM(low) FROM d WHERE period = ?))", START) == 1,
        "never two months of savings, and most of all in START": one(DISTRICTS + "SELECT MAX(share) FROM (SELECT SUM(savings) / SUM(spending) AS share FROM d "
                                                                    "GROUP BY period)") == one(DISTRICTS + "SELECT SUM(savings) / SUM(spending) FROM d WHERE period = ?", START) < 2 / MONTHS,
        "a little over a month now": 1 / MONTHS < one(DISTRICTS + "SELECT SUM(savings) / SUM(spending) FROM d WHERE period = ?", END) < 1.25 / MONTHS,
        "largest share of students": one(DISTRICTS + "SELECT COUNT(*) FROM (SELECT SUM(low * students) / SUM(students) AS share FROM d GROUP BY period "
                                         "HAVING share >= (SELECT SUM(low * students) / SUM(students) FROM d WHERE period = ?))", END) == 1,
        "small districts low less often every year": one(
            DISTRICTS + "SELECT COUNT(*) FROM (SELECT AVG(CASE WHEN students < ? THEN low END) AS small, AVG(CASE WHEN students >= ? THEN low END) AS big "
            "FROM d GROUP BY period HAVING small >= big)", SMALL, BIG) == 0,
        "less spent on buses and meals in START": one(
            "SELECT SUM(CASE WHEN period = ? THEN value ELSE -value END) FROM figures WHERE government_id = 'wa' AND measure_id = 'wa/spending-schools/school_spending' "
            "AND category IN ('Student transportation', 'Food service') AND period IN (?, '2019-20')", START, START) < 0,
        "fewer teachers, more aides, counselors and nurses": [one(
            "SELECT SUM(CASE WHEN period = ? THEN value ELSE -value END) FROM figures WHERE government_id = 'wa' AND measure_id = 'wa/spending-schools/school_staff' "
            "AND category = ? AND period IN ('2019-20', ?)", END, kind, END) > 0 for kind in
            ("Teachers", "Support staff, including aides, drivers and cooks", "Other professional staff, including counselors and nurses")] == [False, True, True],
        "Kennewick's two rejected taxes": one(
            "SELECT COUNT(*) FROM figures WHERE government_id = ? AND measure_id = 'wa/elections-schools/school_ballot_passed' AND period = '2022' "
            "AND category LIKE '%Enrichment levy' AND value = 0", code(db, "Kennewick")) == 2,
        "Yelm's four rejections, then a yes": [r["value"] for r in db.rows(
            "SELECT value FROM figures WHERE government_id = ? AND measure_id = 'wa/elections-schools/school_ballot_passed' AND category LIKE '%Enrichment levy' "
            "AND period >= '2024' ORDER BY category", code(db, "Yelm"))] == [0, 0, 0, 0, 100],
        "districts whose voters said no": {r["name"] for r in db.rows(
            "SELECT REPLACE(g.name, ' School District', '') AS name FROM figures f JOIN governments g ON g.id = f.government_id "
            "WHERE f.measure_id = 'wa/audits-schools/school_letter_reason' AND f.category = ?", VOTERS)} == {"Marysville", "Yelm", "Kiona-Benton City"},
        "every reason is on the chart": {r["category"] for r in db.rows(
            "SELECT DISTINCT category FROM figures WHERE measure_id = 'wa/audits-schools/school_letter_reason'")} == set(REASONS),
    }
    # Spending grew faster than the money coming in, and that money kept up with inflation, from every one of these years.
    for year in ("2018-19", "2019-20", START):
        grew = db.rows(DISTRICTS + "SELECT SUM(CASE WHEN period = ? THEN spending END) / SUM(CASE WHEN period = ? THEN spending END) AS spent, "
                       "SUM(CASE WHEN period = ? THEN income END) / SUM(CASE WHEN period = ? THEN income END) AS came FROM d", END, year, END, year)[0]
        prices = one(WHOLE, "wa", "wa/about-income-and-inflation/cpi_us", "", END) / one(WHOLE, "wa", "wa/about-income-and-inflation/cpi_us", "", year)
        checks[f"spending ahead of money in, and both ahead of inflation, since {year}"] = grew["spent"] > grew["came"] > prices
    wrong = [name for name, right in checks.items() if not right]
    if wrong:
        raise AnswerError("no longer true: " + "; ".join(wrong))


def your_district(db: Database) -> Places:
    years = [r["period"] for r in db.rows(DISTRICTS + "SELECT DISTINCT period FROM d ORDER BY period")]
    history: dict[str, dict] = {}
    for r in db.rows(DISTRICTS + "SELECT * FROM d ORDER BY name"):
        history.setdefault(r["id"], {})[r["period"]] = r
    own = DISTRICTS + "SELECT {} FROM d WHERE id = ? AND period = ?"
    middle = {low: Figure(db.value(MEDIAN, END, low, high), "count", "August 31, 2026", "wa/spending-schools", " ".join(MEDIAN.split()), (END, low, high))
              for _, low, high in SIZES}
    under, released = rules(db, 1), rules(db, 0)
    rows = []
    for place, by_year in history.items():
        now, then = by_year.get(END), by_year.get(START)
        if not now or not then:
            continue
        def days(row, year):
            return Figure(row["days"], "count", f"August 31, 20{year[-2:]}", "wa/spending-schools", " ".join(own.format("days").split()), (place, year))
        size = max(low for _, low, _ in SIZES if now["students"] >= low)
        figures = {"then": days(then, START), "middle": middle[size]}
        if now["savings"] < 0:
            say = "**Below zero.** It had nothing saved on August 31, 2026. Five years earlier it had enough for {then} days."
        elif round(now["days"]) == 0:
            say = "Enough for **less than one day** of spending on August 31, 2026. Five years earlier it was {then} days."
        else:
            figures["now"] = days(now, END)
            say = f"Enough for **{{now}} days** of spending{', less than a month,' if now['low'] else ''} on August 31, 2026. Five years earlier it was {{then}} days."
        growth = 100 * (now["students"] / then["students"] - 1)
        if abs(growth) >= 1:
            figures["growth"] = Figure(abs(growth), "percent", f"{START} to {END}", "wa/spending-schools",
                                       f"SELECT 100.0 * ABS(({WHOLE}) / ({WHOLE}) - 1)", (place, "wa/spending-schools/school_enrollment", "", END, place, "wa/spending-schools/school_enrollment", "", START))
            say += f" It has {{growth}} {'more' if growth > 0 else 'fewer'} students than it had then."
        say += f" Half of the districts {LIKE[size]} had more than {{middle}} days saved."
        say += (" It is under the state's money rules." if now["name"] in under
                else " The state has released it from its money rules." if now["name"] in released else "")
        number, county = place.rsplit("/", 1)[-1], now["county"].split(", ")[0]
        rows.append(PlaceRow(
            id=number, kind="school", name=now["name"] if "Public Schools" in now["name"] else f"{now['name']} School District", figures=figures,
            sub=f"{county} County", county=county.lower().replace(" ", "-") + "-county", link=f"/wa/schools/{number}",
            values=[round(by_year[y]["days"]) if y in by_year else None for y in years], say=say))
    return Places(
        question="How long would the savings of {place} last?", sentence="**{now}**", start="seattle", rows=rows,
        chart={"kind": "columns", "unit": "count", "noun": "School year", "measure": "Days", "suffix": " days", "periods": years,
               "title": "Days of spending {place} had saved at the end of each school year", "series_name": "Days of spending saved",
               "source_ids": ["wa/spending-schools", "wa/audits-schools"], "note": "A column below the line means the account ended the year below zero."})


def build(db: Database) -> PageData:
    guard(db)

    def one(select, unit, year=END, where="1"):
        """One value from the districts in one year."""
        return db.figure(DISTRICTS + f"SELECT {select} FROM d WHERE period = ? AND {where}", year, unit=unit, period=f"August 31, 20{year[-2:]}", **FINANCE)

    def named(name, select, unit, year=END):
        return one(select, unit, year, f"id = '{code(db, name)}'")

    def grew(column):
        return db.figure(DISTRICTS + f"SELECT 100.0 * (SUM(CASE WHEN period = ? THEN {column} END) / SUM(CASE WHEN period = ? THEN {column} END) - 1) FROM d",
                         END, START, unit="percent", period=f"{START} to {END}", **FINANCE)

    def pair(select, where="1", unit="count"):
        return db.figure(PAIRS + f"SELECT {select} FROM pair WHERE {where}", unit=unit, period=f"{START} to {END}", **FINANCE)

    def rose(measure, category, start=START, source="", status="final"):
        """How much a statewide amount grew."""
        return db.figure(f"SELECT 100.0 * (({WHOLE}) / ({WHOLE}) - 1)", "wa", measure, category, END, "wa", measure, category, start,
                         unit="percent", period=f"{start} to {END}", source_id=source, status=status)

    def districts_rose(measure, categories, start=START, sign=1):
        """The same for the school districts alone, without charter and tribal schools. One category or several added together."""
        categories = (categories,) if isinstance(categories, str) else categories
        total, marks = "SUM(CASE WHEN f.period = ? THEN f.value END)", ", ".join("?" for _ in categories)
        return db.figure(f"SELECT 100.0 * {sign} * ({total} / {total} - 1) FROM figures f JOIN governments g ON g.id = f.government_id "
                         f"WHERE g.detail = 'School district' AND f.measure_id = ? AND f.category IN ({marks})", END, start, measure, *categories,
                         unit="percent", period=f"{start} to {END}", **FINANCE)

    def cents(which):
        """The part of every extra dollar that went to some kinds of cost. The parts are in school_spending_by_type."""
        extra = f"SUM(CASE WHEN f.period = '{END}' THEN f.value ELSE -f.value END)"
        return db.figure(f"SELECT 100.0 * (SELECT {extra} {typed} AND {which}) / (SELECT {extra} {typed})", unit="count", period=f"{START} to {END}", **FINANCE)

    def change(name, measure, first, last, unit, sign=1):
        """How much one district's figure moved between two years. sign -1 states a drop as a positive amount."""
        sql = f"SELECT {sign} * (({WHOLE}) - ({WHOLE}))"
        return db.figure(sql, code(db, name), measure, "", last, code(db, name), measure, "", first, unit=unit, period=f"{first} to {last}", **FINANCE)

    def letters(reason):
        return db.figure("SELECT COUNT(DISTINCT government_id) FROM figures WHERE measure_id = 'wa/audits-schools/school_letter_reason' AND category = ?", reason,
                         unit="count", period="2023 to 2026", **LETTERS)

    typed = ("FROM figures f JOIN governments g ON g.id = f.government_id WHERE g.detail = 'School district' AND f.measure_id = 'wa/spending-schools/school_spending_by_type' "
             f"AND f.category <> '' AND f.period IN ('{START}', '{END}')")
    low, share = "SUM(low)", "100.0 * SUM(low * students) / SUM(students)"
    since = f"period > '{START}'"
    overspent = DISTRICTS + f"SELECT SUM(spending - income) FROM d WHERE {since}"
    drop = DISTRICTS + "SELECT SUM(CASE WHEN period = ? THEN savings ELSE -savings END) FROM d WHERE period IN (?, ?)"
    five = {"period": f"{START} to {END}", **FINANCE}
    figures = {
        "all": one("COUNT(*)", "count"), "under": one(low, "count"), "under_then": one(low, "count", START), "under_before": one(low, "count", BEFORE),
        "under_first": one(low, "count", FIRST), "taught": one(share, "percent"), "taught_first": one(share, "percent", FIRST),
        "in_up": grew("income"), "out_up": grew("spending"),
        "inflation": rose("wa/about-income-and-inflation/cpi_us", "", source="wa/about-income-and-inflation", status="provisional"),
        "inflation_19": rose("wa/about-income-and-inflation/cpi_us", "", "2019-20", "wa/about-income-and-inflation", "provisional"),
        "state_up": districts_rose("wa/spending-schools/school_revenue", "State"), "state_up_19": districts_rose("wa/spending-schools/school_revenue", "State", "2019-20"),
        "services_up": districts_rose("wa/spending-schools/school_spending_by_type", ("Purchased services",)),
        "services_19": districts_rose("wa/spending-schools/school_spending_by_type", ("Purchased services",), "2019-20"), "pay_up": districts_rose("wa/spending-schools/school_spending_by_type", PAY),
        "jobs_up": districts_rose("wa/spending-schools/school_staff", "", "2019-20"), "jobs_up_dip": districts_rose("wa/spending-schools/school_staff", ""),
        "students_down": districts_rose("wa/spending-schools/school_enrollment", "", "2019-20", -1),
        "pay_cents": cents("(f.category LIKE 'Salaries of %' OR f.category = 'Employee benefits')"),
        "goal_low": db.figure("SELECT 0.05 * ?", DAYS, unit="count", period="2026", **LETTERS),

        "climbed": db.figure(DISTRICTS + "SELECT COUNT(*) FROM d n JOIN d o ON o.id = n.id AND o.period = ? WHERE n.period = ? AND o.low AND NOT n.low",
                             BEFORE, END, unit="count", period=f"{BEFORE} to {END}", **FINANCE),
        "slipped": db.figure(DISTRICTS + "SELECT COUNT(*) FROM d n JOIN d o ON o.id = n.id AND o.period = ? WHERE n.period = ? AND n.low AND NOT o.low",
                             BEFORE, END, unit="count", period=f"{BEFORE} to {END}", **FINANCE),
        "saved_then": one("SUM(savings)", "usd", START), "saved_now": one("SUM(savings)", "usd"),
        "month_then": one(f"SUM(spending) / {MONTHS}", "usd", START), "month_now": one(f"SUM(spending) / {MONTHS}", "usd"),
        "overspent": db.figure(overspent, unit="usd", **five),
        "moved": db.figure(f"SELECT ({drop}) - ({overspent})", START, START, END, unit="usd", **five),
        "letters": db.figure("SELECT COUNT(*) FROM figures WHERE measure_id = 'wa/audits-schools/school_under_state_rules'", unit="count", period="2023 to 2026", **LETTERS),
        "by_district": db.figure("SELECT SUM(value) FROM figures WHERE measure_id = 'wa/audits-schools/school_letter_by_district'", unit="count", period="2023 to 2026", **LETTERS),
        "r_costs": letters(COSTS), "r_late": letters(LATE), "r_office": letters(OFFICE),
        "fed_down": db.figure("SELECT 100.0 * (1 - SUM(CASE WHEN f.period = ? THEN f.value END) / SUM(CASE WHEN f.period = ? THEN f.value END)) "
                              "FROM figures f JOIN governments g ON g.id = f.government_id WHERE g.detail = 'School district' "
                              "AND f.measure_id = 'wa/spending-schools/school_revenue' AND f.category = 'Federal'", END, "2021-22", unit="percent", period=f"2021-22 to {END}", **FINANCE),
        "k_now": named("Kennewick", "days", "count"), "p_now": named("Pasco", "days", "count"),
        "k_then": named("Kennewick", "days", "count", START), "p_then": named("Pasco", "days", "count", START),
        "built": pair("SUM(now > before)"),
        "shrunk_low": pair("100.0 * SUM(low) / COUNT(*)", f"students >= {MIDDLE} AND growth < -0.05", "percent"),
        "grown_low": pair("100.0 * SUM(low) / COUNT(*)", f"students >= {MIDDLE} AND growth > 0.05", "percent"),
        "on_rules": db.figure("SELECT SUM(value) FROM figures WHERE measure_id = 'wa/audits-schools/school_under_state_rules'", unit="count", period="December 2026", **LETTERS),
        "vancouver_short": named("Vancouver", "-savings", "usd"),
        "yelm_jobs": change("Yelm", "wa/spending-schools/school_staff", "2023-24", END, "count", -1),
        "yelm_yes": db.figure("SELECT value FROM figures WHERE government_id = ? AND measure_id = 'wa/elections-schools/school_ballot_yes' AND category = '2026-11-03 Enrichment levy'",
                              code(db, "Yelm"), unit="percent", period="November 3, 2026", source_id="wa/elections-schools"),
        "bellevue_now": named("Bellevue", "savings", "usd"), "bellevue_days": named("Bellevue", "days", "count"),
        "bellevue_cut": change("Bellevue", "wa/spending-schools/school_spending", BEFORE, END, "usd", -1), "bellevue_in": change("Bellevue", "wa/spending-schools/school_revenue", BEFORE, END, "usd"),
        "bellevue_students": change("Bellevue", "wa/spending-schools/school_enrollment", BEFORE, END, "count"),
        "bellevue_jobs": change("Bellevue", "wa/spending-schools/school_staff", BEFORE, END, "count", -1),
    }
    if abs(figures["pay_up"].value - figures["inflation"].value) > 2 or figures["services_up"].value < 2 * figures["inflation"].value:
        raise AnswerError("pay no longer rose about as much as inflation, or outside bills no longer rose far more")
    if db.value(PAIRS + f"SELECT AVG(students < {MIDDLE}) FROM pair WHERE now > before") < 0.6:
        raise AnswerError("most districts that built savings are no longer small")

    counts = db.rows(DISTRICTS + "SELECT period, SUM(low) AS n FROM d GROUP BY period ORDER BY period")
    by_size = [Point(name, db.value(DISTRICTS + "SELECT 100.0 * SUM(low) / COUNT(*) FROM d WHERE period = ? AND students >= ? AND students < ?", END, low, high),
                     highlight=low == BIG) for name, low, high in SIZES]
    named_in = sorted(((letters(reason).value, reason) for reason in REASONS), key=lambda pair: -pair[0])
    pace = [Series(name, [Point(r["period"], r["days"]) for r in db.rows(
        DISTRICTS + "SELECT period, days FROM d WHERE id = ? AND period >= ? ORDER BY period", code(db, name), START)]) for name in ("Kennewick", "Pasco")]
    charts = {
        "history": Chart("columns", "School districts with less than a month of spending saved, at the end of each school year", "count",
                         [Series("Districts", [Point(r["period"], r["n"], highlight=r["period"] == END) for r in counts])], ["wa/spending-schools"]),
        "size": Chart("bars", "Share of districts with less than a month saved, by number of students, August 2026", "percent",
                      [Series("Less than a month saved", by_size)], ["wa/spending-schools"]),
        "reasons": Chart("bars", "How we grouped the reasons in the {letters} letters", "count",
                         [Series("Letters", [Point(reason, value, highlight=reason == COSTS) for value, reason in named_in])], ["wa/audits-schools"],
                         note="Most letters name several reasons."),
        "neighbors": Chart("lines", "Days of spending saved at the end of each school year", "count", pace, ["wa/spending-schools"]),
    }
    return PageData(topic="schools", figures=figures, charts=charts, places={"school-reserves": your_district(db)})
