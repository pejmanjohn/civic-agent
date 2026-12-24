"""School spending after inflation beside state test results, national scores, graduation and attendance."""

from answers import PageData, AnswerError, Chart, Database, Figure, PlaceRow, Places, Point, Series, display


START, END, NEWEST = "2018-19", "2024-25", "2025-26"
BACK = "2021-22"  # the first spring tests after the gap
TESTED = ["2017-18", START, BACK, "2022-23", "2023-24", END, NEWEST]  # one set of rules, spring tests only
NATIONAL = ["Grade 4 math", "Grade 8 math", "Grade 4 reading", "Grade 8 reading"]
MINIMUM = 1_000

STATE = "SELECT value FROM figures WHERE government_id = 'wa' AND measure_id = ? AND category = '' AND period = ?"
CPI = ("(SELECT value FROM figures WHERE government_id = 'wa' AND measure_id = 'cpi_us' AND category = '' "
       "AND period_type = 'school_year' AND period = {})")
# Change after inflation, in percent. Parameters: measure, first year, last year.
REAL = (f"SELECT 100.0 * ((b.value / {CPI.format('b.period')}) / (a.value / {CPI.format('a.period')}) - 1) "
        "FROM figures a JOIN figures b ON b.government_id = a.government_id AND b.measure_id = a.measure_id AND b.category = a.category "
        "WHERE a.government_id = 'wa' AND a.measure_id = ? AND a.category = '' AND a.period = ? AND b.period = ?")
# Each part of spending per student in both years, in dollars of the later year. Parameters: first year, last year.
PARTS = (f"SELECT a.category, a.value * {CPI.format('b.period')} / {CPI.format('a.period')} AS before, b.value AS after "
         "FROM figures a JOIN figures b ON b.government_id = a.government_id AND b.measure_id = a.measure_id AND b.category = a.category "
         "WHERE a.government_id = 'wa' AND a.measure_id = 'school_spending_per_student' AND a.period = ? AND b.period = ?")
# One row for each district with at least MINIMUM students in both years. Parameters: MINIMUM, MINIMUM, first year, last year.
DISTRICTS = f"""
    WITH d AS (
        SELECT g.id, REPLACE(g.name, ' School District', '') AS name, n1.value AS students,
               100.0 * ((s1.value / {CPI.format('s1.period')}) / (s0.value / {CPI.format('s0.period')}) - 1) AS spending,
               m1.value - m0.value AS math, e1.value - e0.value AS english
        FROM governments g
        JOIN figures s0 ON s0.government_id = g.id AND s0.measure_id = 'school_spending_per_student' AND s0.category = ''
        JOIN figures s1 ON s1.government_id = g.id AND s1.measure_id = s0.measure_id AND s1.category = ''
        JOIN figures n0 ON n0.government_id = g.id AND n0.measure_id = 'school_enrollment' AND n0.category = '' AND n0.period = s0.period AND n0.value >= ?
        JOIN figures n1 ON n1.government_id = g.id AND n1.measure_id = n0.measure_id AND n1.category = '' AND n1.period = s1.period AND n1.value >= ?
        JOIN figures m0 ON m0.government_id = g.id AND m0.measure_id = 'student_math' AND m0.category = '' AND m0.period = s0.period
        JOIN figures m1 ON m1.government_id = g.id AND m1.measure_id = 'student_math' AND m1.category = '' AND m1.period = s1.period
        JOIN figures e0 ON e0.government_id = g.id AND e0.measure_id = 'student_ela' AND e0.category = '' AND e0.period = s0.period
        JOIN figures e1 ON e1.government_id = g.id AND e1.measure_id = 'student_ela' AND e1.category = '' AND e1.period = s1.period
        WHERE g.kind = 'school' AND s0.period = ? AND s1.period = ?
    ), halves AS (
        SELECT *, NTILE(2) OVER (ORDER BY spending) AS half FROM d
    ), ordered AS (
        SELECT *, ROW_NUMBER() OVER (PARTITION BY half ORDER BY math) AS place, COUNT(*) OVER (PARTITION BY half) AS size FROM halves
    )
"""
MEDIAN = "SELECT -AVG(math) FROM ordered WHERE half = ? AND place IN ((size + 1) / 2, (size + 2) / 2)"
AHEAD = ("SELECT SUM(value = 1) FROM figures WHERE government_id = 'wa' AND measure_id = 'naep_score_nation_sig' "
         "AND category NOT LIKE '%without%' AND period = ?")
NAMED = {"Seattle", "Kent", "Moses Lake", "Burlington-Edison", "Selah", "Nine Mile Falls", "Yakima"}


def district_block(db: Database, literals_note: str) -> Places:
    rows = db.rows(
        f"""SELECT g.id, g.name, g.county, n.value AS students,
                  m0.value AS math_then, m1.value AS math_now, e0.value AS english_then, e1.value AS english_now,
                  100.0 * ((s1.value / {CPI.format('s1.period')}) / (s0.value / {CPI.format('s0.period')}) - 1) AS spending
           FROM governments g
           JOIN figures m0 ON m0.government_id = g.id AND m0.measure_id = 'student_math' AND m0.period = ?
           JOIN figures m1 ON m1.government_id = g.id AND m1.measure_id = 'student_math' AND m1.period = ?
           JOIN figures e0 ON e0.government_id = g.id AND e0.measure_id = 'student_ela' AND e0.period = m0.period
           JOIN figures e1 ON e1.government_id = g.id AND e1.measure_id = 'student_ela' AND e1.period = m1.period
           JOIN figures n ON n.government_id = g.id AND n.measure_id = 'school_enrollment' AND n.category = '' AND n.period = m1.period
           JOIN figures s0 ON s0.government_id = g.id AND s0.measure_id = 'school_spending_per_student' AND s0.category = '' AND s0.period = m0.period
           JOIN figures s1 ON s1.government_id = g.id AND s1.measure_id = s0.measure_id AND s1.category = '' AND s1.period = ?
           WHERE g.kind = 'school' ORDER BY g.name""", START, NEWEST, END)
    math = {}
    for r in db.rows("SELECT government_id, period, value FROM figures WHERE measure_id = 'student_math'"):
        math[r["government_id"], r["period"]] = round(r["value"], 1)
    one = ("SELECT value FROM figures WHERE government_id = ? AND measure_id = ? AND category = '' AND period = ?")

    def moved(now: float, then: float) -> str:
        """Compare the rounded numbers the reader sees."""
        return "the same as" if round(now) == round(then) else "up from" if now > then else "down from"

    out = []
    for r in rows:
        def share(measure, key, period):
            return Figure(r[key], "percent", period, "student_results", one, (r["id"], measure, period))
        spent = Figure(abs(r["spending"]), "percent", f"{START} to {END}", "school_finance", REAL.replace("'wa'", "?"),
                       (r["id"], "school_spending_per_student", START, END))
        change = ("stayed about level with inflation" if abs(r["spending"]) < 0.5
                  else ("rose" if r["spending"] > 0 else "fell") + " {spending} after inflation")
        small = " This is a small district, so a few students can move these figures." if r["students"] < 500 else ""
        figures = {"math_now": share("student_math", "math_now", NEWEST), "math_then": share("student_math", "math_then", START),
                   "english_now": share("student_ela", "english_now", NEWEST), "english_then": share("student_ela", "english_then", START)}
        if "{spending}" in change:
            figures["spending"] = spent
        code = r["id"].split(":")[1]
        out.append(PlaceRow(
            id=code, kind="school", name=r["name"], figures=figures, sub=f"{r['county']} County",
            county=r["county"].split(", ")[0].lower().replace(" ", "-") + "-county", link=f"/schools/{code}",
            values=[math.get((r["id"], period)) for period in TESTED],
            say=f"**{{math_now}}** met the state math standard in spring 2026, {moved(r['math_now'], r['math_then'])} {{math_then}} in spring 2019. "
                f"In English it was {{english_now}}, {moved(r['english_now'], r['english_then'])} {{english_then}}. "
                f"Spending per student {change} from 2018-19 to 2024-25.{small}"))
    return Places(
        question="How are students in {place} doing?", sentence="**{math_now}**", start="17001", rows=out,
        chart={"kind": "columns", "unit": "percent", "noun": "School year", "title": "Students meeting the state math standard in {place}",
               "periods": TESTED, "series_name": "Met the math standard", "source_ids": ["student_results"], "note": literals_note})


def build(db: Database) -> PageData:
    finance, results, test = {"source_id": "school_finance"}, {"source_id": "student_results"}, {"source_id": "national_test"}

    def result(measure, period):
        return db.figure(STATE, measure, period, unit="percent", period=period, **results)

    def real(start, end=END, measure="school_spending_per_student", status="final"):
        return db.figure(REAL, measure, start, end, unit="percent", period=f"{start} to {end}", status=status, **finance)

    def district(select, *params, start=START, end=END):
        return db.figure(DISTRICTS + select, MINIMUM, MINIMUM, start, end, *params, unit="count", period=f"{start} to {end}", **results)

    def part(*names):
        marks = ", ".join("?" for _ in names)
        return db.figure(f"SELECT SUM(after - before) FROM ({PARTS}) WHERE category IN ({marks})", START, END, *names,
                         unit="usd_per_student", period=f"{START} to {END}", **finance)

    figures = {
        "spending_up": real(START), "from_2013": real("2013-14"), "spending_newest": real(START, NEWEST, status="provisional"),
        "from_2017": real("2017-18"), "from_2021": real(BACK), "total_up": real(START, measure="school_spending"),
        "english_then": result("student_ela", START), "english_now": result("student_ela", END),
        "math_then": result("student_math", START), "math_now": result("student_math", END),
        "math_low": result("student_math", BACK), "math_newest": result("student_math", NEWEST),
        "english_low": result("student_ela", BACK), "english_newest": result("student_ela", NEWEST),
        "math_back": db.figure(
            f"SELECT 100.0 * (({STATE}) - ({STATE})) / (({STATE}) - ({STATE}))", "student_math", NEWEST, "student_math", BACK,
            "student_math", START, "student_math", BACK, unit="percent", period=f"{BACK} to {NEWEST}", **results),
        "fell_before": db.figure(
            "SELECT SUM(value = -1) FROM figures WHERE government_id = 'wa' AND measure_id = 'naep_score_change_sig' AND period = '2019' "
            "AND category LIKE '% compared with 2013'", unit="count", period="2013 to 2019", **test),
        "ahead_then": db.figure(AHEAD, "2013", unit="count", period="2013", **test),
        "ahead_before": db.figure(AHEAD, "2019", unit="count", period="2019", **test),
        "districts": district("SELECT COUNT(*) FROM d"),
        "minimum": db.figure("SELECT ?", MINIMUM, unit="count", period=END, **finance),
        "more_half": district(MEDIAN, 2), "less_half": district(MEDIAN, 1),
        "worst": district("SELECT -MIN(math) FROM d"), "best": district("SELECT MAX(math) FROM d"),
        "climbing": district("SELECT SUM(math > 0) FROM d", start=BACK, end=NEWEST),
        "climbing_of": district("SELECT COUNT(*) FROM d", start=BACK, end=NEWEST),
        "caught_up": district("SELECT SUM(math >= 0) FROM d", start=START, end=NEWEST),
        "extra": part(""), "teaching": part("Teaching"), "support": part("Student and teacher support"),
        "graduation_then": result("student_graduation", START), "graduation_now": result("student_graduation", NEWEST),
        "attendance_then": result("student_attendance", START), "attendance_now": result("student_attendance", NEWEST),
        "attendance_low": result("student_attendance", BACK),
    }

    # Stop if the story in the words no longer matches the data.
    v = {key: figure.value for key, figure in figures.items()}
    scores = {(r["category"], r["period"]): r for r in db.rows(
        "SELECT w.category, w.period, w.value AS wa, u.value AS us FROM figures w JOIN figures u ON u.measure_id = 'naep_score_us' "
        "AND u.category = w.category AND u.period = w.period WHERE w.measure_id = 'naep_score'")}
    change = {(t, a, b): scores[t, b]["wa"] - scores[t, a]["wa"] for t in NATIONAL for a, b in (("2013", "2019"), ("2019", "2024"))}
    grade4, grade8 = NATIONAL[0::2], NATIONAL[1::2]
    checks = [
        v["fell_before"] == 4 and v["ahead_then"] == 4,
        db.value(AHEAD, "2024") == 0 and all(0 < scores[t, "2024"]["wa"] - scores[t, "2024"]["us"] < 3 for t in NATIONAL),
        db.value(AHEAD + " AND category LIKE 'Grade 8%'", "2019") == v["ahead_before"],
        all(change[t, "2013", "2019"] < change[t, "2019", "2024"] < 0 for t in grade4),
        all(change[t, "2019", "2024"] < change[t, "2013", "2019"] < 0 for t in grade8),
        all(scores[t, "2024"]["wa"] - scores[t, "2013"]["wa"] < scores[t, "2024"]["us"] - scores[t, "2013"]["us"] for t in NATIONAL),
        db.value(AHEAD.replace("value = 1", "value = -1"), "2024") == 0,
        v["english_newest"] < v["english_low"] and v["math_low"] < v["math_newest"] < v["math_then"],
        abs(v["more_half"] - v["less_half"]) < 1,
    ]
    if not all(checks):
        raise AnswerError(f"the results changed; reread the page before publishing it: {checks}")
    if display(figures["english_newest"]) != display(figures["english_now"]) or display(figures["math_newest"]) != display(figures["math_now"]):
        raise AnswerError("the newest results no longer round to the same percentages; rewrite the note on the end year")

    def tested(measure, years):
        marks = ", ".join("?" for _ in years)
        return db.rows(f"SELECT period, value FROM figures WHERE government_id = 'wa' AND measure_id = ? AND category = '' "
                       f"AND period IN ({marks}) ORDER BY period", measure, *years)

    def columns(title, name, measure, years, note):
        rows = tested(measure, years)
        return Chart("columns", title, "percent", [Series(name, [Point(r["period"], r["value"], highlight=r is rows[-1]) for r in rows])],
                     ["student_results"], note=note, noun="School year")

    dots = db.rows(DISTRICTS + "SELECT * FROM d ORDER BY name", MINIMUM, MINIMUM, START, END)
    pieces = db.rows(f"SELECT category, after - before AS added FROM ({PARTS}) WHERE category <> '' ORDER BY added DESC", START, END)
    whole = db.rows(f"SELECT * FROM ({PARTS}) WHERE category = ''", START, END)[0]
    if pieces[0]["category"] != "Teaching" or pieces[1]["category"] != "Student and teacher support":
        raise AnswerError("the largest parts of the increase changed; rewrite the section on what the money bought")
    if abs(whole["before"] + sum(p["added"] for p in pieces) - whole["after"]) > 1:
        raise AnswerError("the parts of spending do not add up to the change")

    charts = {
        "main": Chart(
            "pace", "What schools spend per student, and how many students meet the state English standard", "usd",
            [db.series("Spending per student", "SELECT period, value FROM figures WHERE government_id = 'wa' "
                       "AND measure_id = 'school_spending_per_student' AND category = '' ORDER BY period")],
            ["school_finance", "prices_and_incomes"], prices=db.prices("school_year"),
            note="No state tests were given in spring 2020 or spring 2021. The test line starts in 2017-18, when the current rules began. "
                 "The newest inflation figure is provisional, because October 2025 prices were never published.",
            result={"title": "Share of tested students who met the English standard", "unit": "percent",
                    "series": [Series("Met the English standard", [Point(r["period"], r["value"]) for r in tested("student_ela", TESTED)])],
                    "source_ids": ["student_results"]}),
        "math": columns("Share of tested students meeting the state math standard", "Met the math standard", "student_math", TESTED,
                        "No spring tests were given in 2020 or 2021."),
        "before_after": Chart(
            "versus", "Change in Washington's average score on the national tests, in points", "count",
            [Series(f"{a} to {b}", [Point(t, change[t, a, b]) for t in NATIONAL]) for a, b in (("2013", "2019"), ("2019", "2024"))],
            ["national_test"], plus=True, noun="Test",
            note="Scores run from 0 to 500. Every drop is larger than chance would explain, except fourth grade math after 2019."),
        "lead": Chart(
            "multiples", "Washington's average score compared with the country's, in points", "count",
            [Series(t, [Point(period, scores[t, period]["wa"] - scores[t, period]["us"])
                        for test, period in sorted(scores) if test == t and period >= "2003"]) for t in NATIONAL],
            ["national_test"], suffix=" points", plus=True, noun="Year",
            note="Public schools only. In 2013 every one of these gaps was larger than chance would explain. In 2024 none was."),
        "districts": Chart(
            "scatter", "Change in spending and in math results, 2018-19 to 2024-25, districts with at least {minimum} students", "count",
            [Series("Change in share meeting the math standard", [
                Point(r["name"], r["math"], x=r["spending"], named=r["name"] in NAMED,
                      more=[f"{r['students']:,.0f} students"], link="/schools/" + r["id"].split(":")[1]) for r in dots])],
            ["school_finance", "student_results"], x={"label": "Change in spending per student after inflation", "unit": "percent"},
            measure="Change in share meeting the math standard, in points", suffix=" points", plus=True, noun="School district"),
        "bought": Chart(
            "steps", "Where the extra money per student went, in 2024-25 dollars", "usd_per_student",
            [Series("Spending per student", [
                Point(START, whole["before"], note="Total"),
                *(Point(p["category"], p["added"], highlight=p["category"] in ("Teaching", "Student and teacher support")) for p in pieces),
                Point(END, whole["after"], note="Total")])],
            ["school_finance", "prices_and_incomes"]),
        "attendance": columns(
            "Share of students attending regularly", "Attending regularly", "student_attendance",
            ["2014-15", "2015-16", "2016-17", "2017-18", START, BACK, "2022-23", "2023-24", END, NEWEST],
            "We left out 2019-20 and 2020-21. Attendance was counted differently while school buildings were closed."),
    }

    statewide = f"Statewide, the share went from {display(figures['math_then'])} to {display(figures['math_newest'])}."
    return PageData(
        topic="schools",
        figures=figures,
        charts=charts,
        places={"student-results": district_block(db, f"{statewide} No spring tests were given in 2020 or 2021. The state hides results for very small groups.")},
    )
