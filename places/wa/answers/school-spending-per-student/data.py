"""What a year of school cost in each district, why it differs, who paid and whether it lines up with test scores."""

from engine.answers import PageData, AnswerError, Chart, Database, PlaceRow, Places, Point, Series


YEAR, TAX_YEAR, STATES_YEAR = "2025-26", "2025", "2023-24"
SEATTLE, YAKIMA = "wa/schools/seattle", "wa/schools/yakima"
MINIMUM = 1_000
# They run online schools for students from all over the state, so an average there is not the cost of a year in a building.
ONLINE = ("wa/schools/south-bend", "wa/schools/goldendale", "wa/schools/omak", "wa/schools/quillayute-valley")
SOURCES = ["wa/spending-schools"]
# One row for each district, charter school and tribal school. Money is in dollars and people in full-time jobs.
D = f"""
    WITH d AS (
        SELECT g.id, REPLACE(g.name, ' School District', '') AS name, g.name AS full_name, g.county, g.detail,
            MAX(CASE WHEN f.measure_id = 'wa/spending-schools/school_enrollment' THEN f.value END) AS students,
            MAX(CASE WHEN f.measure_id = 'wa/spending-schools/school_spending' AND f.category = '' THEN f.value END) AS spent,
            MAX(CASE WHEN f.measure_id = 'wa/spending-schools/school_spending' AND f.category = 'Teaching' THEN f.value END) AS teaching,
            SUM(CASE WHEN f.measure_id = 'wa/spending-schools/school_spending' AND f.category IN ('Principals and program supervision', 'Central administration') THEN f.value ELSE 0 END) AS admin,
            MAX(CASE WHEN f.measure_id = 'wa/spending-schools/school_spending' AND f.category = 'Student transportation' THEN f.value END) AS buses,
            SUM(CASE WHEN f.measure_id = 'wa/spending-schools/school_spending_by_type' AND (f.category LIKE 'Salaries of%' OR f.category = 'Employee benefits') THEN f.value ELSE 0 END) AS pay,
            MAX(CASE WHEN f.measure_id = 'wa/spending-schools/school_spending_by_type' AND f.category = 'Purchased services' THEN f.value END) AS outside,
            MAX(CASE WHEN f.measure_id = 'wa/spending-schools/school_staff' AND f.category = '' THEN f.value END) AS people,
            MAX(CASE WHEN f.measure_id = 'wa/spending-schools/school_staff' AND f.category = 'Teachers' THEN f.value END) AS teachers,
            MAX(CASE WHEN f.measure_id = 'wa/spending-schools/school_staff' AND f.category = 'Principals and administrators' THEN f.value END) AS bosses,
            MAX(CASE WHEN f.measure_id = 'wa/spending-schools/school_staff' AND f.category LIKE 'Other professional staff%' THEN f.value END) AS specialists,
            MAX(CASE WHEN f.measure_id = 'wa/spending-schools/school_revenue' AND f.category = '' THEN f.value END) AS took_in,
            MAX(CASE WHEN f.measure_id = 'wa/spending-schools/school_revenue' AND f.category = 'State' THEN f.value ELSE 0 END) AS state,
            MAX(CASE WHEN f.measure_id = 'wa/spending-schools/school_revenue' AND f.category LIKE 'Local property taxes%' THEN f.value ELSE 0 END) AS local,
            MAX(CASE WHEN f.measure_id = 'wa/spending-schools/school_revenue' AND f.category = 'Federal' THEN f.value ELSE 0 END) AS federal,
            MAX(CASE WHEN f.measure_id = 'wa/spending-school-programs/school_special_education' THEN f.value END) AS special,
            MAX(CASE WHEN f.measure_id = 'wa/spending-school-programs/school_office_staff_pay' THEN f.value END) AS office,
            MAX(CASE WHEN f.measure_id = 'wa/spending-school-programs/school_outside_services' AND f.category = 'Student transportation' THEN f.value ELSE 0 END) AS bus_companies,
            MAX(CASE WHEN f.measure_id = 'wa/spending-school-programs/school_outside_services' AND f.category = 'Special education' THEN f.value ELSE 0 END) AS special_outside,
            MAX(CASE WHEN f.measure_id = 'wa/spending-school-programs/school_levy_help' THEN f.value ELSE 0 END) AS help,
            MAX(CASE WHEN f.measure_id = 'wa/spending-school-programs/school_technology_levy_moved' THEN f.value ELSE 0 END) AS tech,
            MAX(CASE WHEN f.measure_id = 'wa/spending-school-pay/school_state_pay_add_on' AND f.category LIKE 'Principals%' THEN f.value END) AS add_on,
            MAX(CASE WHEN f.measure_id = 'wa/results-disability/students_with_disabilities_share' THEN f.value END) AS disabled,
            MAX(CASE WHEN f.measure_id = 'wa/results-disability/students_by_head' AND f.category = 'With disabilities' THEN f.value END) AS with_disabilities,
            MAX(CASE WHEN f.measure_id = 'wa/results-disability/students_by_head' AND f.category = 'Low-income' THEN 100.0 * f.value END)
                / MAX(CASE WHEN f.measure_id = 'wa/results-disability/students_by_head' AND f.category = 'Everyone' THEN f.value END) AS low_income,
            MAX(CASE WHEN f.measure_id = 'wa/results-disability/students_tested' AND f.category = 'Math' THEN f.value END) AS math_took,
            MAX(CASE WHEN f.measure_id = 'wa/results-disability/students_met_standard' AND f.category = 'Math' THEN f.value END) AS math_met,
            MAX(CASE WHEN f.measure_id = 'wa/results-disability/students_tested' AND f.category = 'English' THEN f.value END) AS english_took,
            MAX(CASE WHEN f.measure_id = 'wa/results-disability/students_met_standard' AND f.category = 'English' THEN f.value END) AS english_met,
            (SELECT value FROM figures WHERE government_id = g.id AND measure_id = 'wa/taxes-property/assessed_value' AND category = '' AND period = '{TAX_YEAR}') AS property,
            (SELECT value FROM figures WHERE government_id = g.id AND measure_id = 'wa/taxes-property/property_tax_own_rate' AND category = 'Enrichment levy' AND period = '{TAX_YEAR}') AS rate
        FROM governments g JOIN figures f ON f.government_id = g.id AND f.period = '{YEAR}'
        WHERE (g.kind = 'school' OR g.id = 'wa') AND f.measure_id IN ('wa/spending-schools/school_enrollment', 'wa/spending-schools/school_spending', 'wa/spending-schools/school_spending_by_type', 'wa/spending-schools/school_staff', 'wa/spending-schools/school_revenue',
            'wa/spending-school-programs/school_special_education', 'wa/spending-school-programs/school_office_staff_pay', 'wa/spending-school-programs/school_outside_services', 'wa/spending-school-programs/school_levy_help', 'wa/spending-school-programs/school_technology_levy_moved', 'wa/spending-school-pay/school_state_pay_add_on', 'wa/results-disability/students_with_disabilities_share',
            'wa/results-disability/students_by_head', 'wa/results-disability/students_tested', 'wa/results-disability/students_met_standard')
        GROUP BY g.id HAVING students > 0 AND spent > 0
    ), district AS (
        SELECT * FROM d WHERE detail = 'School district' AND id NOT IN {ONLINE}
    ), big AS (
        SELECT * FROM district WHERE students >= {MINIMUM}
    ), ranked AS (
        /* Four groups with about the same number of students, from the fewest low-income students to the most. */
        SELECT *, MIN(4, 1 + CAST(4.0 * (SUM(students) OVER (ORDER BY low_income, id) - students) / SUM(students) OVER () AS INTEGER)) AS part FROM big
    )
"""
GAP = "(SELECT 1.0 * s.{0} / s.students - 1.0 * y.{0} / y.students FROM d s, d y WHERE s.id = '" + SEATTLE + "' AND y.id = '" + YAKIMA + "')"
USES = {"Student and teacher support": "Counselors, nurses, libraries and other support", "Principals and program supervision": "Principals and supervisors",
        "Central administration": "District offices", "Student transportation": "Getting students to school", "Food service": "Meals", "Technology, printing, debt and other": "Technology, printing and other"}
SIZES = [(0, 100, "Under 100 students"), (100, 500, "100 to 499"), (500, 1_000, "500 to 999"), (1_000, 10_000, "1,000 to 9,999"), (10_000, 10**9, "10,000 or more")]
ADDED = [(-1, 0, "Nothing added for local housing costs"), (0, 11.9, "Adds less than 12%"), (11.9, 17.9, "Adds 12% to 17%"), (17.9, 99, "Adds 18% or more")]


def build(db: Database) -> PageData:
    rows = {r["id"]: r for r in db.rows(D + "SELECT * FROM d")}
    big = db.rows(D + "SELECT * FROM big ORDER BY spent / students")
    wa, seattle, yakima = rows["wa"], rows[SEATTLE], rows[YAKIMA]
    each = lambda r, key: r[key] / r["students"]

    def stop_unless(true, words):
        if not true:
            raise AnswerError(words)

    # ---------- things the sentences take for granted ----------
    stop_unless(len(big) == 142 and big[-1]["id"] == SEATTLE and big[0]["name"] == "Pullman", "the highest or lowest large district changed")
    stop_unless(all(None not in (r["people"], r["add_on"], r["disabled"], r["low_income"], r["math_met"], r["english_met"], r["with_disabilities"], r["property"]) for r in big), "a large district has a gap in its records")
    crowd = sorted((r["people"] / r["students"], r["id"]) for r in rows.values() if r["students"] >= MINIMUM and r["detail"] == "School district")
    stop_unless({i for _, i in crowd[:4]} == set(ONLINE) and crowd[3][0] < 0.07 and crowd[4][0] > 0.08, "the four districts with online schools no longer have the fewest staff")
    stop_unless([r["id"] for r in rows.values() if r["students"] >= 40_000 and r["id"] != "wa"] == [SEATTLE], "Seattle is no longer the only district with a higher levy limit")
    stop_unless(seattle["add_on"] == 18 and yakima["add_on"] == 0, "what the state adds to salaries changed")
    stop_unless(yakima["bus_companies"] < 0.15 * yakima["buses"] and seattle["bus_companies"] > 0.85 * seattle["buses"], "who runs the buses changed")
    stop_unless(yakima["tech"] == 0 and seattle["help"] == 0, "Yakima used a technology levy or Seattle got levy help")
    stop_unless(0.3 < each(yakima, "local") / each(seattle, "local") < 0.37, "Yakima's levy no longer brings in about a third as much")
    stop_unless(outside_share(seattle, yakima, "bus_companies") > outside_share(seattle, yakima, "special_outside") > 0.3, "buses are no longer the biggest gap in outside services, or special education is not next")
    stop_unless(sum(r["detail"] == "School district" for r in rows.values()) == 295, "the number of districts changed")
    allowed = 193_979_002  # Seattle's limit for 2025 in all, from the state schools office's Report 2030
    levied = db.value("SELECT value FROM figures WHERE government_id = ? AND measure_id = 'wa/taxes-property/property_tax_own_levy' AND category = 'Enrichment levy' AND period = '2025'", SEATTLE)
    stop_unless(abs(levied / allowed - 1) < 0.01, "Seattle's levy is no longer at its limit")
    stop_unless(seattle_savings(db) < 1, "one more year like this one would not use up Seattle's savings")
    stop_unless(yakima["rate"] < 2.5 and seattle["took_in"] < seattle["spent"], "Yakima is at the limit, or Seattle stopped using savings")
    stop_unless(seattle["federal"] / seattle["students"] < each(yakima, "federal"), "Seattle gets more federal money for each student than Yakima")

    link = {"period": YEAR, "source_id": "wa/spending-schools"}
    figures = {}

    def add(key, sql, unit, *params, **more):
        figures[key] = db.figure(D + "SELECT " + sql, *params, unit=unit, **(link | more))

    money = "usd_per_student"
    one = " FROM d WHERE id = ?"
    # ---------- the opening and where the money goes ----------
    add("statewide", "spent / students" + one, money, "wa")
    for name, place in (("seattle", SEATTLE), ("yakima", YAKIMA)):
        add(name, "spent / students" + one, money, place)
        add(name + "_people", "1000.0 * people / students" + one, "count", place)
        add(name + "_pay", "pay / people" + one, "usd", place, exact=True)
    add("lowest", "MIN(spent / students) FROM big", money)
    add("compared", "COUNT(*) FROM big", "count")
    add("gap", GAP.format("spent"), money)
    add("people_share", "100.0 * pay / spent" + one, "percent", "wa")
    add("teaching", "100.0 * teaching / spent" + one, "count", "wa")
    add("admin", "100.0 * admin / spent" + one, "count", "wa")
    add("school_cost", "400.0 * spent / students" + one, "usd", "wa")
    add("school_teachers", "400.0 * teachers / students" + one, "count", "wa")
    add("school_others", "ROUND(400.0 * people / students) - ROUND(400.0 * teachers / students)" + one, "count", "wa")
    # ---------- the difference between Seattle and Yakima ----------
    for key in ("admin", "teaching"):
        add(key + "_gap", "100.0 * " + GAP.format(key) + " / " + GAP.format("spent"), "count")
    add("dearer", "100.0 * ((SELECT pay / people FROM d WHERE id = ?) / (SELECT pay / people FROM d WHERE id = ?) - 1)", "percent", SEATTLE, YAKIMA)
    add("specialists_more", "1000 * " + GAP.format("specialists"), "count")
    add("teachers_more", "1000 * " + GAP.format("teachers"), "count")
    more = "100.0 * ((SELECT {0} FROM d WHERE id = ?) / (SELECT {0} FROM d WHERE id = ?) - 1)"
    add("bosses_more", more.format("bosses / students"), "percent", SEATTLE, YAKIMA)
    # The rest of the gap in administration, from the same reports: administrators' pay, benefits and outside services, each under a quarter of it.
    office_part = db.value(D + "SELECT " + GAP.format("office") + " / " + GAP.format("admin"))
    stop_unless(office_part > 0.4, "office staff are no longer the biggest part of the gap in administration")
    add("seattle_add", "add_on" + one, "percent", SEATTLE, source_id="wa/spending-school-pay")
    add("nothing_added", "COUNT(*) FROM big WHERE add_on = 0", "count", source_id="wa/spending-school-pay")
    for name, place in (("seattle", SEATTLE), ("yakima", YAKIMA)):
        add(name + "_disabled", "disabled" + one, "percent", place, source_id="wa/results-disability", exact=True)
        add(name + "_special", "special / with_disabilities" + one, "usd", place, source_id="wa/spending-school-programs", exact=True)
        add(name + "_buses", "buses / students" + one, money, place)
    # ---------- the least and the most ----------
    add("tiny", "SUM(spent) / SUM(students) FROM district WHERE students < 100", money)
    add("tiny_districts", "COUNT(*) FROM district WHERE students < 100", "count")
    add("tiny_share", "100.0 * (SELECT SUM(students) FROM district WHERE students < 100) / students FROM d WHERE id = 'wa'", "percent")
    add("south_bend", "spent / students" + one, money, ONLINE[0])
    # ---------- who pays ----------
    add("state_cents", "100.0 * state / took_in" + one, "count", "wa")
    add("local_cents", "100.0 * local / took_in" + one, "count", "wa")
    add("federal_cents", "100.0 * federal / took_in" + one, "count", "wa")
    tax = {"period": TAX_YEAR, "source_id": "wa/taxes-property"}
    for name, place in (("seattle", SEATTLE), ("yakima", YAKIMA)):
        add(name + "_dollar", "property / 1000 / students" + one, money, place, **tax)
        add(name + "_rate", "rate" + one, "usd_per_1000_av", place, **tax)
    add("yakima_most", "2.5 * property / 1000 / students" + one, money, YAKIMA, **tax)
    add("helped", "COUNT(*) FROM d WHERE help > 0 AND detail = 'School district'", "count", source_id="wa/spending-school-programs")
    add("seattle_over", "(spent - took_in) / students" + one, money, SEATTLE)
    for key, year in (("savings_then", "2024-25"), ("savings_now", YEAR)):
        figures[key] = db.figure("SELECT value FROM figures WHERE government_id = ? AND measure_id = 'wa/spending-schools/school_fund_balance' AND category = '' AND period = ?", SEATTLE, year,
                                 unit="usd", period="August 31, " + ("2025" if key == "savings_then" else "2026"), source_id="wa/spending-schools")
    # ---------- rich, poor and results ----------
    groups = db.rows(D + "SELECT part, COUNT(*) AS n, SUM(students) AS students, SUM(spent) / SUM(students) AS spent, 100.0 * SUM(math_met) / SUM(math_took) AS math, 100.0 * SUM(english_met) / SUM(english_took) AS english, "
                         "MIN(low_income) AS low, MAX(low_income) AS high FROM ranked GROUP BY part ORDER BY part")
    stop_unless([g["part"] for g in groups] == [1, 2, 3, 4] and max(g["students"] for g in groups) < 1.12 * min(g["students"] for g in groups), "the four groups are uneven")
    stop_unless(abs(groups[0]["spent"] / groups[3]["spent"] - 1) < 0.05 and groups[0]["math"] > 2 * groups[3]["math"] and groups[0]["spent"] > groups[3]["spent"],
                "richer and poorer districts no longer spend about the same")
    scores = [r["math_met"] / r["math_took"] for r in big]
    stop_unless(tied([r["low_income"] for r in big], scores) < -0.8 and abs(tied([each(r, "spent") for r in big], scores)) < 0.2,
                "scores no longer follow family income closely, or they now follow spending")
    for name, part in (("fewest", 1), ("most", 4)):
        add(name + "_spent", "SUM(spent) / SUM(students) FROM ranked WHERE part = ?", money, part)
        add(name + "_math", "100.0 * SUM(math_met) / SUM(math_took) FROM ranked WHERE part = ?", "percent", part, source_id="wa/results-disability")
    gap = "(SELECT SUM({0}) / SUM(students) FROM ranked WHERE part = {1}) - (SELECT SUM({0}) / SUM(students) FROM ranked WHERE part = {2})"
    add("voted_gap", gap.format("local + tech + help", 1, 4), money, source_id="wa/spending-school-programs")
    add("federal_gap", gap.format("federal", 4, 1), money)
    add("fewest_top", "MAX(low_income) FROM ranked WHERE part = 1", "percent", source_id="wa/results-disability")
    add("most_bottom", "MIN(low_income) FROM ranked WHERE part = 4", "percent", source_id="wa/results-disability")
    # ---------- other states ----------
    state = "SELECT value FROM figures WHERE government_id = 'wa' AND measure_id = 'wa/spending-schools-by-state/school_spending_by_state' AND category = ? AND period = ?"
    census = {"period": STATES_YEAR, "source_id": "wa/spending-schools-by-state"}
    figures["washington"] = db.figure(state, "Washington", STATES_YEAR, unit=money, **census)
    figures["country"] = db.figure(state, "United States", STATES_YEAR, unit=money, **census)
    figures["rank"] = db.figure("SELECT 1 + COUNT(*) FROM figures WHERE measure_id = 'wa/spending-schools-by-state/school_spending_by_state' AND category NOT IN ('United States', 'District of Columbia') "
                                "AND value > (SELECT value FROM figures WHERE measure_id = 'wa/spending-schools-by-state/school_spending_by_state' AND category = 'Washington')", unit="count", **census)
    states = {r["category"]: r["value"] for r in db.rows("SELECT category, value FROM figures WHERE measure_id = 'wa/spending-schools-by-state/school_spending_by_state' AND period = ?", STATES_YEAR)}

    # ---------- charts ----------
    more_people = (each(seattle, "people") - each(yakima, "people")) * yakima["pay"] / yakima["people"]
    dearer = each(seattle, "people") * (seattle["pay"] / seattle["people"] - yakima["pay"] / yakima["people"])
    outside = each(seattle, "outside") - each(yakima, "outside")
    rest = each(seattle, "spent") - each(yakima, "spent") - more_people - dearer - outside
    stop_unless(dearer > outside > more_people > 1_000 and -400 < rest < 0, "the reasons for the gap changed order")
    stop_unless(0.63 < (dearer + more_people) / (each(seattle, "spent") - each(yakima, "spent")) < 0.7, "staff are no longer about two-thirds of the gap")
    band = lambda key, least, most: [r for r in big if least < r[key] <= most]
    paid = [(label, band("add_on", least, most)) for least, most, label in ADDED]
    uses = db.rows("SELECT category, value FROM figures WHERE government_id = 'wa' AND measure_id = 'wa/spending-schools/school_spending_per_student' AND category <> '' AND period = ? ORDER BY value DESC", YEAR)
    sizes = [(label, SIZE[1]) for label, SIZE in ((s[2], average(db, *s[:2])) for s in SIZES)]
    charts = {
        "gap": Chart("steps", "Why Seattle spent more than Yakima for each student in 2025-26", money, [Series("Spending per student", [
            Point("Yakima", each(yakima, "spent")),
            Point("Each staff member costs more", dearer, highlight=True),
            Point("More outside services, such as bus companies", outside),
            Point("More staff for each student", more_people, highlight=True),
            Point("Supplies and everything else", rest),
            Point("Seattle", each(seattle, "spent"))])], SOURCES,
            note="Staff are counted as full-time jobs, and their cost includes benefits. The minus means Yakima spends more on that part."),
        "uses": Chart("shares", "What {statewide} per student paid for", money, [Series("Spending per student", [Point(USES.get(r["category"], r["category"]), r["value"]) for r in uses])], SOURCES),
        "pay": Chart("bars", "What the average staff member cost, by how much the state adds to salaries", "usd",
                     [Series("Pay and benefits", [Point(label, sum(r["pay"] for r in g) / sum(r["people"] for r in g), highlight=label == "Adds 18% or more", sub=f"{len(g)} districts") for label, g in paid])],
                     ["wa/spending-schools", "wa/spending-school-pay"], noun="District", note="Pay and benefits for one full-time job in 2025-26. Districts with at least 1,000 students."),
        "sizes": Chart("bars", "Spending per student in 2025-26, by the size of the district", money,
                       [Series("Spending per student", [Point(label, value, highlight=i == 0) for i, (label, value) in enumerate(sizes)])], SOURCES, noun="District",
                       note="Leaves out the four districts that host large online schools."),
        "dollar": Chart("bars", "What a tax of $1 for each $1,000 of property would raise for each student", money,
                        [Series("Raised per student", [Point(r["name"].replace(" Public Schools", ""), r["property"] / 1000 / r["students"], highlight=r["id"] == SEATTLE, second=r["id"] == YAKIMA)
                                                       for r in sorted((r for r in big if r["name"] in ("Toppenish", "Yakima", "Spokane Public Schools", "Tacoma", "Vancouver", "Bellevue", "Seattle")),
                                                                       key=lambda r: -r["property"] / r["students"])])], ["wa/taxes-property", "wa/spending-schools"], noun="District",
                        note="Property values used for 2025 tax bills, and students in 2025-26."),
        "local": Chart("bars", "Voter-approved taxes and state levy help, for each student in 2025-26", money,
                       [Series("Per student", [
                           Point("Seattle's levy for running schools", each(seattle, "local"), part_of="Seattle"), Point("Seattle's technology levy", each(seattle, "tech"), part_of="Seattle"),
                           Point("Yakima's levy for running schools", each(yakima, "local"), part_of="Yakima"), Point("Yakima's levy help from the state", each(yakima, "help"), highlight=True, part_of="Yakima")])],
                       ["wa/spending-schools", "wa/spending-school-programs"], noun="Money"),
        "results": Chart("versus", "Spending and test results in the two groups, 2025-26", "percent", [
            Series(name, [Point("Spending per student", g["spent"], unit=money), Point("Met the state's math standard", g["math"]), Point("Met the state's English standard", g["english"])])
            for name, g in (("Fewest low-income students", groups[0]), ("Most low-income students", groups[3]))],
            ["wa/spending-schools", "wa/results-disability"], noun="Districts with the", note="Test results are for students in grades 3 to 8 and 10 who took the state tests in spring 2026."),
        "states": Chart("bars", "Yearly school spending per student, 2023-24", money, [Series("Spending per student", [
            Point("United States" if name == "United States" else name, states[name], highlight=name == "Washington", second=name == "United States")
            for name in sorted(("New York", "California", "Washington", "Oregon", "United States", "Texas", "Idaho"), key=states.get, reverse=True)])],
            ["wa/spending-schools-by-state"], noun="State", note="The Census Bureau counts every student as one, even part-time students."),
    }
    stop_unless(all(abs(a[1] / b[1] - 1) > 0.02 and a[1] < b[1] for a, b in zip([(l, sum(r["pay"] for r in g) / sum(r["people"] for r in g)) for l, g in paid], [(l, sum(r["pay"] for r in g) / sum(r["people"] for r in g)) for l, g in paid][1:])),
                "staff no longer cost more where the state adds more")
    return PageData(topic="schools", figures=figures, charts=charts, places={"school-spending-per-student": districts(db, rows)})


def outside_share(a: dict, b: dict, part: str) -> float:
    """How much of the difference in outside services is for one thing."""
    gap = lambda key: a[key] / a["students"] - b[key] / b["students"]
    return gap(part) / gap("outside")


def seattle_savings(db: Database) -> float:
    """What is left, as a multiple of what was used in the last year."""
    then, now = (db.value("SELECT value FROM figures WHERE government_id = ? AND measure_id = 'wa/spending-schools/school_fund_balance' AND category = '' AND period = ?", SEATTLE, y) for y in ("2024-25", YEAR))
    return now / (then - now)


def tied(xs: list[float], ys: list[float]) -> float:
    """How closely two things move together, from -1 to 1. Zero is not at all."""
    x, y = sum(xs) / len(xs), sum(ys) / len(ys)
    return sum((a - x) * (b - y) for a, b in zip(xs, ys)) / (sum((a - x) ** 2 for a in xs) * sum((b - y) ** 2 for b in ys)) ** 0.5


def average(db: Database, least: int, most: int) -> tuple[int, float]:
    row = db.rows(D + "SELECT COUNT(*) AS n, SUM(spent) / SUM(students) AS spent FROM district WHERE students >= ? AND students < ?", least, most)[0]
    return row["n"], row["spent"]


def districts(db: Database, rows: dict[str, dict]) -> Places:
    """One row for each district, charter school and tribal school, beside others of its size."""
    link = {"period": YEAR, "source_id": "wa/spending-schools"}
    alike = [(least, most, label, average(db, least, most)[1]) for least, most, label in SIZES]
    out = []
    for r in sorted((r for r in rows.values() if r["id"] != "wa"), key=lambda r: r["full_name"]):
        code, county = r["id"].rsplit("/", 1)[-1], r["county"]
        ask = lambda sql, unit, **more: db.figure(D + "SELECT " + sql + " FROM d WHERE id = ?", r["id"], unit=unit, **(link | more))
        figures = {"spent": ask("spent / students", "usd_per_student")}
        parts = []
        for key, words in (("state", "{state} cents came from the state"), ("local", "{local} from local taxes"), ("federal", "{federal} from the federal government")):
            if r[key] >= 0.005 * r["took_in"]:
                figures[key] = ask(f"100.0 * {key} / took_in", "count")
                parts.append(words)
        if r["took_in"] - r["state"] - r["local"] - r["federal"] >= 0.005 * r["took_in"]:
            parts.append("the rest from smaller sources")
        if len(parts) == 1:
            del figures["state"]
        say = "It spent **{spent}** for each student in 2025-26. " + (
            "All of its money came from the state." if len(parts) == 1 else "Of every dollar it took in, " + ", ".join(parts[:-1]) + " and " + parts[-1] + ".")
        if r["help"] > 0 and r["detail"] == "School district":
            figures["help"] = ask("help / students", "usd_per_student", source_id="wa/spending-school-programs")
            say += " The state's part includes levy help, {help} for each student."
        if r["people"] and r["pay"]:
            figures |= {"people": ask("1000.0 * people / students", "count"), "pay": ask("pay / people", "usd", exact=True)}
            say += " It had {people} staff for every 1,000 students, and each cost {pay} on average, counting benefits."
        if r["id"] in ONLINE:
            say += " It hosts online schools for students from other districts, so this is not what a year in a school building costs."
        elif r["students"] < 100:
            say += " With so few students, one salary can move these numbers a lot."
        size = next((label, value) for least, most, label, value in alike if least <= r["students"] < most)
        words = size[0][0].lower() + size[0][1:] + ("" if "students" in size[0] else " students")
        out.append(PlaceRow(id=code, kind="school", name=r["full_name"], sub=f"{county} County", county=county.split(", ")[0].lower().replace(" ", "-") + "-county",
                            link=f"/wa/schools/{code}", figures=figures, say=say, bars=[
                                Point(r["name"], r["spent"] / r["students"], highlight=True), Point("Districts with " + words, size[1]),
                                Point("State average", rows["wa"]["spent"] / rows["wa"]["students"])]))
    return Places(
        question="What does {place} spend?", start=YAKIMA.rsplit("/", 1)[-1], rows=out, sentence="It spent **{spent}** for each student in 2025-26.",
        chart={"kind": "bars", "unit": "usd_per_student", "source_ids": ["wa/spending-schools", "wa/spending-school-programs"], "noun": "Average for", "series_name": "Spending per student",
               "title": "Spending per student in {place}, 2025-26",
               "note": "Running schools only. New buildings are separate."})
