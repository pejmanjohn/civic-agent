"""School spending after inflation beside test results, absence, graduation and college, and Washington beside other states."""

from math import sqrt
from statistics import fmean

from engine.answers import PageData, AnswerError, Chart, Database, Figure, PlaceRow, Places, Point, Series, display


def correlation(x, y):
    # Python 3.9 has no statistics.correlation.
    mx, my = fmean(x), fmean(y)
    xx = sum((v - mx) ** 2 for v in x)
    yy = sum((v - my) ** 2 for v in y)
    return sum((a - mx) * (b - my) for a, b in zip(x, y)) / sqrt(xx * yy)


# The year before the court-ordered money, which is also the first year of the state test's current rules.
START, JUMP, LOW, END = "2017-18", "2018-19", "2021-22", "2025-26"
TESTED = [START, JUMP, LOW, "2022-23", "2023-24", "2024-25", END]  # spring tests only
NATIONAL = ["Grade 4 math", "Grade 8 math", "Grade 4 reading", "Grade 8 reading"]
FIRST, BEFORE, LAST = "2013", "2019", "2024"  # national tests: the high point, the last before the pandemic, the newest
THEN, NOW = "2012-13", "2023-24"  # the school years of the national tests in 2013 and 2024
MINIMUM = 1_000

STATE = "SELECT value FROM figures WHERE government_id = 'wa' AND measure_id = ? AND category = ? AND period = ?"
CPI = ("(SELECT value FROM figures WHERE government_id = 'wa' AND measure_id = 'wa/about-income-and-inflation/cpi_us' AND category = '' "
       "AND period_type = 'school_year' AND period = {})")
# Spending per student in dollars of the last year. Parameters: last year, year.
TODAY = (f"SELECT s.value * {CPI.format('?')} / {CPI.format('s.period')} AS value FROM figures s "
         "WHERE s.government_id = 'wa' AND s.measure_id = 'wa/spending-schools/school_spending_per_student' AND s.category = '' AND s.period = ?")
# Change after inflation, in percent. Parameters: district, first year, last year.
REAL = (f"SELECT 100.0 * ((b.value / {CPI.format('b.period')}) / (a.value / {CPI.format('a.period')}) - 1) "
        "FROM figures a JOIN figures b ON b.government_id = a.government_id AND b.measure_id = a.measure_id AND b.category = a.category "
        "WHERE a.government_id = ? AND a.measure_id = 'wa/spending-schools/school_spending_per_student' AND a.category = '' AND a.period = ? AND b.period = ?")
CHANGE = ("SELECT 100.0 * (b.value / a.value - 1) FROM figures a JOIN figures b ON b.government_id = a.government_id "
          "AND b.measure_id = a.measure_id AND b.category = a.category AND b.period_type = a.period_type "
          "WHERE a.government_id = 'wa' AND a.measure_id = ? AND a.category = ? AND a.period_type = 'school_year' AND a.period = ? AND b.period = ?")
# Washington's place among the 50 states and D.C. Parameters: measure, year.
RANK = ("SELECT 1 + SUM(s.value > w.value) FROM figures s JOIN figures w ON w.measure_id = s.measure_id AND w.period = s.period "
        "AND w.category = 'Washington' WHERE s.category <> 'United States' AND s.measure_id = ? AND s.period = ?")
# Washington's smallest or largest lead over the country on the four national tests. Parameter: year.
LEAD = ("SELECT {}(w.value - u.value) FROM figures w JOIN figures u ON u.measure_id = 'wa/results-national-tests/naep_score_us' AND u.category = w.category AND u.period = w.period "
        "WHERE w.measure_id = 'wa/results-national-tests/naep_score' AND w.category NOT LIKE '%without%' AND w.period = ?")
# One row for each district with at least MINIMUM students in both years. Parameters: MINIMUM, MINIMUM, first year, last year.
DISTRICTS = f"""
    WITH d AS (
        SELECT g.id, REPLACE(g.name, ' School District', '') AS name, n1.value AS students, t1.value AS attendance, l1.value AS low_income,
               100.0 * ((s1.value / {CPI.format('s1.period')}) / (s0.value / {CPI.format('s0.period')}) - 1) AS spending,
               m1.value - m0.value AS math, e1.value - e0.value AS english
        FROM governments g
        JOIN figures s0 ON s0.government_id = g.id AND s0.measure_id = 'wa/spending-schools/school_spending_per_student' AND s0.category = ''
        JOIN figures s1 ON s1.government_id = g.id AND s1.measure_id = s0.measure_id AND s1.category = ''
        JOIN figures n0 ON n0.government_id = g.id AND n0.measure_id = 'wa/spending-schools/school_enrollment' AND n0.category = '' AND n0.period = s0.period AND n0.value >= ?
        JOIN figures n1 ON n1.government_id = g.id AND n1.measure_id = n0.measure_id AND n1.category = '' AND n1.period = s1.period AND n1.value >= ?
        JOIN figures m0 ON m0.government_id = g.id AND m0.measure_id = 'wa/results-schools/student_math' AND m0.category = '' AND m0.period = s0.period
        JOIN figures m1 ON m1.government_id = g.id AND m1.measure_id = 'wa/results-schools/student_math' AND m1.category = '' AND m1.period = s1.period
        JOIN figures e0 ON e0.government_id = g.id AND e0.measure_id = 'wa/results-schools/student_ela' AND e0.category = '' AND e0.period = s0.period
        JOIN figures e1 ON e1.government_id = g.id AND e1.measure_id = 'wa/results-schools/student_ela' AND e1.category = '' AND e1.period = s1.period
        JOIN figures t1 ON t1.government_id = g.id AND t1.measure_id = 'wa/results-schools/student_attendance' AND t1.category = '' AND t1.period = s1.period
        LEFT JOIN figures l1 ON l1.government_id = g.id AND l1.measure_id = 'wa/results-student-groups/student_low_income_share' AND l1.category = '' AND l1.period = s1.period
        WHERE g.kind = 'school' AND s0.period = ? AND s1.period = ?
    )
"""


def middle(value: str, groups: int, order: str) -> str:
    """The middle district's value in one group, when districts are split into equal groups. Parameter: the group."""
    return (f", g AS (SELECT *, NTILE({groups}) OVER (ORDER BY {order}) AS part FROM d), "
            f"o AS (SELECT {value} AS v, ROW_NUMBER() OVER (ORDER BY {value}) AS place, COUNT(*) OVER () AS size FROM g WHERE part = ? AND {value} IS NOT NULL) "
            "SELECT AVG(v) FROM o WHERE place IN ((size + 1) / 2, (size + 2) / 2)")


NAMED = {"Seattle", "Kent", "Moses Lake", "Burlington-Edison", "Selah", "Nine Mile Falls", "Yakima"}


def district_block(db: Database, literals_note: str) -> Places:
    rows = db.rows(
        f"""SELECT g.id, g.name, g.county, n.value AS students,
                  m0.value AS math_then, m1.value AS math_now, e0.value AS english_then, e1.value AS english_now,
                  100.0 * ((s1.value / {CPI.format('s1.period')}) / (s0.value / {CPI.format('s0.period')}) - 1) AS spending
           FROM governments g
           JOIN figures m0 ON m0.government_id = g.id AND m0.measure_id = 'wa/results-schools/student_math' AND m0.period = ?
           JOIN figures m1 ON m1.government_id = g.id AND m1.measure_id = 'wa/results-schools/student_math' AND m1.period = ?
           JOIN figures e0 ON e0.government_id = g.id AND e0.measure_id = 'wa/results-schools/student_ela' AND e0.period = m0.period
           JOIN figures e1 ON e1.government_id = g.id AND e1.measure_id = 'wa/results-schools/student_ela' AND e1.period = m1.period
           JOIN figures n ON n.government_id = g.id AND n.measure_id = 'wa/spending-schools/school_enrollment' AND n.category = '' AND n.period = m1.period
           JOIN figures s0 ON s0.government_id = g.id AND s0.measure_id = 'wa/spending-schools/school_spending_per_student' AND s0.category = '' AND s0.period = m0.period
           JOIN figures s1 ON s1.government_id = g.id AND s1.measure_id = s0.measure_id AND s1.category = '' AND s1.period = ?
           WHERE g.kind = 'school' ORDER BY g.name""", START, END, END)
    math = {}
    for r in db.rows("SELECT government_id, period, value FROM figures WHERE measure_id = 'wa/results-schools/student_math'"):
        math[r["government_id"], r["period"]] = round(r["value"], 1)
    one = ("SELECT value FROM figures WHERE government_id = ? AND measure_id = ? AND category = '' AND period = ?")

    def moved(now: float, then: float) -> str:
        """Compare the rounded numbers the reader sees."""
        return "the same as" if round(now) == round(then) else "up from" if now > then else "down from"

    out = []
    for r in rows:
        def share(measure, key, period):
            return Figure(r[key], "percent", period, "wa/results-schools", one, (r["id"], measure, period))
        spent = Figure(abs(r["spending"]), "percent", f"{START} to {END}", "wa/spending-schools", REAL,
                       (r["id"], START, END), "provisional")
        change = ("stayed about level with inflation" if abs(r["spending"]) < 0.5
                  else ("rose" if r["spending"] > 0 else "fell") + " {spending} after inflation")
        small = " This is a small district, so a few students can move these figures." if r["students"] < 500 else ""
        figures = {"math_now": share("wa/results-schools/student_math", "math_now", END), "math_then": share("wa/results-schools/student_math", "math_then", START),
                   "english_now": share("wa/results-schools/student_ela", "english_now", END), "english_then": share("wa/results-schools/student_ela", "english_then", START)}
        if "{spending}" in change:
            figures["spending"] = spent
        code = r["id"].rsplit("/", 1)[-1]
        out.append(PlaceRow(
            id=code, kind="school", name=r["name"], figures=figures, sub=f"{r['county']} County",
            county=r["county"].split(", ")[0].lower().replace(" ", "-") + "-county", link=f"/wa/schools/{code}",
            values=[math.get((r["id"], period)) for period in TESTED],
            say=f"**{{math_now}}** met the state math standard in 2025-26, {moved(r['math_now'], r['math_then'])} {{math_then}} in 2017-18. "
                f"In English it was {{english_now}}, {moved(r['english_now'], r['english_then'])} {{english_then}}. "
                f"Spending per student {change} over those years.{small}"))
    return Places(
        question="How are students in {place} doing?", sentence="**{math_now}**", start="seattle", rows=out,
        chart={"kind": "columns", "unit": "percent", "noun": "School year", "title": "Students meeting the state math standard in {place}",
               "periods": TESTED, "series_name": "Met the math standard", "source_ids": ["wa/results-schools"], "note": literals_note})


def build(db: Database) -> PageData:
    finance, results, groups = {"source_id": "wa/spending-schools", "status": "provisional"}, {"source_id": "wa/results-schools"}, {"source_id": "wa/results-student-groups"}
    test, states, census = {"source_id": "wa/results-national-tests"}, {"source_id": "wa/results-tests-by-state"}, {"source_id": "wa/spending-school-comparisons"}
    span = f"{START} to {END}"

    def share(measure, period, category="", source=results):
        return db.figure(STATE, measure, category, period, unit="percent", period=period, **source)

    def today(period):
        return db.figure(TODAY, END, period, unit="usd", period=period, **finance)

    def rank(measure, period):
        return db.figure(RANK, measure, period, unit="count", period=period, **states)

    def district(select, *params, unit="count", sign="", start=START):
        return db.figure(DISTRICTS + (select if not sign else select.replace("SELECT AVG(v)", "SELECT -AVG(v)")),
                         MINIMUM, MINIMUM, start, END, *params, unit=unit, period=f"{start} to {END}", **results)

    def spending_gap(more, less, period):
        return db.figure(f"SELECT ({STATE}) - ({STATE})", "wa/spending-school-comparisons/states_school_spending", more, period, "wa/spending-school-comparisons/states_school_spending", less, period,
                         unit="usd", period=period, **census)

    figures = {
        # Money, in dollars of 2025-26.
        "spending_up": db.figure(REAL, "wa", START, END, unit="percent", period=span, **finance),
        "spent_then": today(START), "spent_now": today(END),
        "spending_added": db.figure(f"SELECT ({TODAY}) - ({TODAY})", END, END, END, START, unit="usd", period=span, **finance),
        "total_up": db.figure(CHANGE, "wa/spending-schools/school_spending", "", START, END, unit="percent", period=span, source_id="wa/spending-schools"),
        "inflation": db.figure(CHANGE, "wa/about-income-and-inflation/cpi_us", "", START, END, unit="percent", period=span, source_id="wa/about-income-and-inflation", status="provisional"),
        # State tests.
        "english_then": share("wa/results-schools/student_ela", START), "english_low": share("wa/results-schools/student_ela", LOW), "english_now": share("wa/results-schools/student_ela", END),
        "math_then": share("wa/results-schools/student_math", START), "math_low": share("wa/results-schools/student_math", LOW), "math_now": share("wa/results-schools/student_math", END),
        "math_basic_then": share("wa/results-student-groups/student_math_levels", START, "Level 2 and above", groups), "math_basic_now": share("wa/results-student-groups/student_math_levels", END, "Level 2 and above", groups),
        "english_basic_then": share("wa/results-student-groups/student_english_levels", START, "Level 2 and above", groups), "english_basic_now": share("wa/results-student-groups/student_english_levels", END, "Level 2 and above", groups),
        "took_then": share("wa/results-student-groups/student_math_tested", START, source=groups), "took_now": share("wa/results-student-groups/student_math_tested", END, source=groups),
        # Missing school, graduation and college.
        "absent_then": db.figure(f"SELECT 100 - ({STATE})", "wa/results-schools/student_attendance", "", START, unit="percent", period=START, **results),
        "absent_high": db.figure(f"SELECT 100 - ({STATE})", "wa/results-schools/student_attendance", "", LOW, unit="percent", period=LOW, **results),
        "absent_now": db.figure(f"SELECT 100 - ({STATE})", "wa/results-schools/student_attendance", "", END, unit="percent", period=END, **results),
        "absent_count": db.figure(f"SELECT 1000 * ROUND(({STATE}) / 1000)",
                                  "wa/results-student-groups/students_often_absent", "", END, unit="count", period=END, **groups),
        "graduation_then": share("wa/results-schools/student_graduation", START), "graduation_now": share("wa/results-schools/student_graduation", END),
        "college_then": db.figure(STATE, "wa/results-college-enrollment/college_within_year", "", "2018", unit="percent", period="Class of 2018", source_id="wa/results-college-enrollment"),
        "college_now": db.figure(STATE, "wa/results-college-enrollment/college_within_year", "", "2024", unit="percent", period="Class of 2024", source_id="wa/results-college-enrollment"),
        # Who fell.
        "girls_now": share("wa/results-student-groups/student_math_by_group", END, "Girls", groups), "boys_now": share("wa/results-student-groups/student_math_by_group", END, "Boys", groups),
        "disabled_now": share("wa/results-student-groups/student_math_by_group", END, "Students with disabilities", groups),
        "eighth_then": share("wa/results-student-groups/student_math_by_grade", START, "Grade 8", groups), "eighth_now": share("wa/results-student-groups/student_math_by_grade", END, "Grade 8", groups),
        "third_then": share("wa/results-student-groups/student_math_by_grade", START, "Grade 3", groups), "third_now": share("wa/results-student-groups/student_math_by_grade", END, "Grade 3", groups),
        # The national test.
        "fell_before": db.figure(
            "SELECT SUM(value = -1) FROM figures WHERE government_id = 'wa' AND measure_id = 'wa/results-national-tests/naep_score_change_sig' AND period = ? "
            "AND category LIKE '% compared with 2013'", BEFORE, unit="count", period=f"{FIRST} to {BEFORE}", **test),
        "fell_since": db.figure(
            "SELECT SUM(value = -1) FROM figures WHERE government_id = 'wa' AND measure_id = 'wa/results-national-tests/naep_score_change_sig' AND period = ? "
            "AND category LIKE '% compared with 2013'", LAST, unit="count", period=f"{FIRST} to {LAST}", **test),
        "eighth_rank_then": rank("wa/results-tests-by-state/states_grade_8_math", FIRST), "eighth_rank_now": rank("wa/results-tests-by-state/states_grade_8_math", LAST),
        "fourth_rank_then": rank("wa/results-tests-by-state/states_grade_4_math", FIRST), "fourth_rank_now": rank("wa/results-tests-by-state/states_grade_4_math", LAST),
        "la_less_now": spending_gap("Washington", "Louisiana", NOW),
        "ms_less": spending_gap("Washington", "Mississippi", NOW),
        "lead_small": db.figure(LEAD.format("MIN"), FIRST, unit="count", period=FIRST, **test), "lead_big": db.figure(LEAD.format("MAX"), FIRST, unit="count", period=FIRST, **test),
        # Districts.
        "minimum": db.figure("SELECT ?", MINIMUM, unit="count", period=END, source_id="wa/spending-schools"),
        "districts": district("SELECT COUNT(*) FROM d"), "ahead": district("SELECT SUM(math > 0) FROM d"),
        "more_half": district(middle("math", 2, "spending"), 2, sign="-"), "less_half": district(middle("math", 2, "spending"), 1, sign="-"),
        "more_rise": district(middle("spending", 2, "spending"), 2, unit="percent"), "less_rise": district(middle("spending", 2, "spending"), 1, unit="percent"),
        "low_income_best": district(middle("low_income", 4, "math"), 4, unit="percent"),
        "low_income_worst": district(middle("low_income", 4, "math"), 1, unit="percent"),
    }

    # Stop if the story in the words no longer matches the data.
    v = {key: figure.value for key, figure in figures.items()}
    score = {(r["category"], r["period"]): r["value"] for r in db.rows("SELECT category, period, value FROM figures WHERE measure_id = 'wa/results-national-tests/naep_score'")}
    country = {(r["category"], r["period"]): r["value"] for r in db.rows("SELECT category, period, value FROM figures WHERE measure_id = 'wa/results-national-tests/naep_score_us'")}
    sig = {(r["category"], r["period"]): r["value"] for r in db.rows("SELECT category, period, value FROM figures WHERE measure_id IN ('wa/results-tests-by-state/states_against_wa_sig', 'wa/results-tests-by-state/states_change_sig')")}
    lead = {(r["category"], r["period"]): r["value"] for r in db.rows("SELECT category, period, value FROM figures WHERE measure_id = 'wa/results-national-tests/naep_score_nation_sig'")}
    by = {(r["measure_id"], r["category"], r["period"]): r["value"] for r in db.rows(
        "SELECT measure_id, category, period, value FROM figures WHERE measure_id IN "
        "('wa/results-student-groups/student_math_by_group', 'wa/results-student-groups/student_english_by_group', 'wa/results-student-groups/student_math_by_grade', 'wa/results-student-groups/student_english_by_grade')")}
    years = [r["period"] for r in db.rows("SELECT period FROM figures WHERE government_id = 'wa' AND measure_id = 'wa/spending-schools/school_spending_per_student' AND category = '' AND period >= ? ORDER BY period", START)]
    real = {period: db.value(TODAY, END, period) for period in years}
    dots = db.rows(DISTRICTS + "SELECT * FROM d ORDER BY name", MINIMUM, MINIMUM, START, END)
    fell = {key: by[key[0], key[1], START] - value for key, value in by.items() if key[2] == END}
    math_groups = {g: x for (m, g, _), x in fell.items() if m == "wa/results-student-groups/student_math_by_group"}
    math_grades = {g: x for (m, g, _), x in fell.items() if m == "wa/results-student-groups/student_math_by_grade"}
    fourth, eighth = ("Grade 4 math", "Grade 4 reading"), ("Grade 8 math", "Grade 8 reading")
    states_moved = {m: {r["category"]: r["value"] for r in db.rows(
        "SELECT b.category, b.value - a.value AS value FROM figures a JOIN figures b ON b.measure_id = a.measure_id AND b.category = a.category "
        "WHERE a.measure_id = ? AND a.period = ? AND b.period = ? AND a.category <> 'United States'", "wa/results-tests-by-state/states_" + m.lower().replace(" ", "_"), FIRST, LAST)} for m in NATIONAL}
    quarter = {(name, part): db.value(DISTRICTS + middle(name, 4, "math"), MINIMUM, MINIMUM, START, END, part)
               for name in ("spending", "students", "attendance") for part in (1, 4)}
    checks = {
        "about half of the extra money came in the first year": 0.42 < (real[JUMP] - real[START]) / (real[END] - real[START]) < 0.55,
        "federal money peaked in 2021-22": db.value(
            "SELECT period = ? FROM figures WHERE government_id = 'wa' AND measure_id = 'wa/spending-schools/school_revenue_per_student' AND category = 'Federal' ORDER BY value DESC LIMIT 1", LOW) == 1,
        "state money kept growing after the federal money ran out": db.value(TODAY.replace("school_spending_per_student' AND s.category = ''", "school_revenue_per_student' AND s.category = 'State'"), END, END)
            > db.value(TODAY.replace("school_spending_per_student' AND s.category = ''", "school_revenue_per_student' AND s.category = 'State'"), END, LOW),
        "scores were flat before the pandemic": abs(db.value(STATE, "wa/results-schools/student_math", "", JUMP) - v["math_then"]) < 1 and abs(db.value(STATE, "wa/results-schools/student_ela", "", JUMP) - v["english_then"]) < 1,
        "math has made up less than a third and English none": 0.2 < (v["math_now"] - v["math_low"]) / (v["math_then"] - v["math_low"]) < 1 / 3 and v["english_now"] < v["english_low"],
        "across the country fourth grade math rose and reading fell": country["Grade 4 math", "2024"] - country["Grade 4 math", "2022"] > 2 and all(
            country[t, "2024"] - country[t, "2022"] < -1.5 for t in ("Grade 4 reading", "Grade 8 reading")),
        "girls were ahead across the country in 2019 and behind from 2022": [db.value(
            "SELECT value FROM figures WHERE measure_id = 'wa/results-tests-by-state/us_grade_8_math_boys_sig' AND period = ?", y) for y in ("2019", "2022", "2024")] == [-1, 1, 1],
        "absence has fallen every year since 2021-22": all(a < b for a, b in zip(*[[db.value(STATE, "wa/results-schools/student_attendance", "", y) for y in TESTED[i:len(TESTED) - 1 + i]] for i in (2, 3)])),
        "all four national tests fell before 2019 and all four led in 2013": v["fell_before"] == v["fell_since"] == 4 and all(lead[t, FIRST] == 1 and lead[t, LAST] == 0 for t in NATIONAL),
        "2013 was the high point on three of four": [t for t in NATIONAL if max(score[t, y] for y in ("2013", "2015", "2017", "2019", "2022", "2024")) > score[t, FIRST]] == ["Grade 4 reading"],
        "every rank on the page ends in th": all(v[k] % 10 not in (1, 2, 3) or 11 <= v[k] % 100 <= 13 for k in v if "_rank_" in k),
        "Washington fell more than the country and more than most states": all(
            score[t, LAST] - score[t, FIRST] < country[t, LAST] - country[t, FIRST] and sum(x < states_moved[t]["Washington"] for x in states_moved[t].values()) < 15
            and sum(x < 0 for x in states_moved[t].values()) > 40 for t in NATIONAL),
        "fourth graders in Mississippi were behind and are even, in Louisiana too": all(sig[f"{p}, {t}", FIRST] == -1 and sig[f"{p}, {t}", LAST] == 0 for p in ("Mississippi", "Louisiana") for t in fourth),
        "Mississippi rose in fourth grade and not in eighth": all(sig[f"Mississippi, {t} compared with 2013", LAST] == 1 for t in fourth) and all(sig[f"Mississippi, {t} compared with 2013", LAST] == 0 for t in eighth),
        "Mississippi rose most of any state in fourth grade": all(max(states_moved[t], key=states_moved[t].get) == "Mississippi" for t in fourth),
        "Louisiana rose in fourth grade reading, not clearly in math": sig["Louisiana, Grade 4 reading compared with 2013", LAST] == 1 and sig["Louisiana, Grade 4 math compared with 2013", LAST] == 0,
        "Washington's eighth graders are still ahead of Mississippi's": all(sig[f"Mississippi, {t}", LAST] == -1 for t in eighth),
        "Louisiana spent more than Washington and now spends less": spending_gap("Louisiana", "Washington", THEN).value > 0 and v["la_less_now"] > 0,
        "girls and boys were level and girls fell about twice as far": abs(by["wa/results-student-groups/student_math_by_group", "Girls", START] - by["wa/results-student-groups/student_math_by_group", "Boys", START]) < 0.1 and 1.7 < math_groups["Girls"] / math_groups["Boys"] < 2.3,
        "Pacific Islander students fell most and girls next": sorted(math_groups, key=math_groups.get)[:-3:-1] == ["Pacific Islander", "Girls"],
        "the income gap has not closed": abs(math_groups["Low-income"] - math_groups["Not low-income"]) < 1.5,
        "students with disabilities held level": abs(math_groups["Students with disabilities"]) < 0.5 and all(x > 1 for g, x in math_groups.items() if g != "Students with disabilities"),
        "eighth grade fell most in math, third and fourth least": max(math_grades, key=math_grades.get) == "Grade 8" and set(sorted(math_grades, key=math_grades.get)[:2]) == {"Grade 3", "Grade 4"},
        "English fell in every grade": all(6 < x < 10 for (m, _, _), x in fell.items() if m == "wa/results-student-groups/student_english_by_grade"),
        "third graders fell in English too": fell["wa/results-student-groups/student_english_by_grade", "Grade 3", END] > 5,
        "spending and results move separately": abs(correlation([r["spending"] for r in dots], [r["math"] for r in dots])) < 0.15,
        "the halves differ by about one student in 100, and the other way from a year later": 0 < v["less_half"] - v["more_half"] < 1.5 and all(
            a > b for a, b in [[-db.value(DISTRICTS + middle("math", 2, "spending"), MINIMUM, MINIMUM, JUMP, END, part) for part in (2, 1)]]),
        "the best and worst quarters are alike in spending and size": abs(quarter["spending", 1] - quarter["spending", 4]) < 5 and 0.7 < quarter["students", 1] / quarter["students", 4] < 1.4,
        "the best quarter has fewer low-income students": v["low_income_worst"] - v["low_income_best"] > 8 and quarter["attendance", 4] > quarter["attendance", 1],
    }
    if not all(checks.values()):
        raise AnswerError(f"the results changed; reread the page before publishing it: {[name for name, ok in checks.items() if not ok]}")

    def tested(measure):
        marks = ", ".join("?" for _ in TESTED)
        return db.series("", f"SELECT period, value FROM figures WHERE government_id = 'wa' AND measure_id = ? AND category = '' AND period IN ({marks}) ORDER BY period", measure, *TESTED).points

    def sides(title, measure, names, note=""):
        return Chart("versus", title, "percent", [Series(year, [Point(n, by[measure, n, year]) for n in names]) for year in (START, END)],
                     ["wa/results-student-groups"], noun="Students", note=note)

    absent = db.rows("SELECT period, 100 - value AS value FROM figures WHERE government_id = 'wa' AND measure_id = 'wa/results-schools/student_attendance' AND category = '' "
                     "AND period >= ? AND period NOT IN ('2019-20', '2020-21') ORDER BY period", START)
    charts = {
        "main": Chart("lines", "Share of Washington students who met the state standard", "percent",
                      [Series("Math", tested("wa/results-schools/student_math")), Series("English", tested("wa/results-schools/student_ela"))], ["wa/results-schools"], lead="Math", noun="School year",
                      note="Students in grades 3 to 8 and 10 who took the spring tests."),
        "spending": Chart("columns", "Spending per student, in 2025-26 dollars", "usd",
                          [Series("Spending per student", [Point(p, x, highlight=p == END) for p, x in real.items()])], ["wa/spending-schools", "wa/about-income-and-inflation"], noun="School year",
                          note="Inflation is taken out, so every year is in the same dollars."),
        "levels": Chart("shares", "Students at each level on the state math test, 2025-26", "percent",
                        [Series("Share of students", [Point(f"Level {n}", db.value(STATE, "wa/results-student-groups/student_math_levels", f"Level {n}", END), highlight=n > 2) for n in (4, 3, 2, 1)])],
                        ["wa/results-student-groups"], note="Blue is meeting the standard. The numbers are rounded, so adding them can be off by one."),
        "absent": Chart("columns", "Share of students who missed two or more days a month", "percent",
                        [Series("Missed a lot of school", [Point(r["period"], r["value"], highlight=r["period"] == END) for r in absent])], ["wa/results-schools"], noun="School year",
                        note="We left out 2019-20 and 2020-21. Absence was counted differently while school buildings were closed."),
        "before_after": Chart("versus", "Change in Washington's average score on the national test, in points", "count",
                              [Series(f"{a} to {b}", [Point(t, score[t, b] - score[t, a]) for t in NATIONAL]) for a, b in ((FIRST, BEFORE), (BEFORE, LAST))],
                              ["wa/results-national-tests"], plus=True, noun="Test", note="All of these drops are larger than chance would explain, except fourth grade math after 2019."),
        "country": Chart("versus", "Change in average score on the national test from 2013 to 2024, in points", "count",
                         [Series(name, [Point(t, table[t, LAST] - table[t, FIRST]) for t in NATIONAL]) for name, table in (("Washington", score), ("The country", country))],
                         ["wa/results-national-tests"], plus=True, noun="Test", note="Public schools only."),
        "mississippi": Chart("versus", "Change in average score on the national test from 2013 to 2024, in points", "count",
                             [Series(name, [Point(t, states_moved[t][name]) for t in ("Grade 4 math", "Grade 4 reading", "Grade 8 math", "Grade 8 reading")]) for name in ("Washington", "Mississippi")],
                             ["wa/results-tests-by-state"], plus=True, noun="Test", note="Mississippi's changes in eighth grade are too small to tell from chance."),
        "groups": sides("Share meeting the state math standard, by group", "wa/results-student-groups/student_math_by_group",
                        ["Girls", "Boys", "Low-income", "Not low-income", "Students with disabilities", "Learning English", "American Indian or Alaska Native", "Asian", "Black",
                         "Hispanic", "Pacific Islander", "Two or more races", "White"]),
        "grades": sides("Share meeting the state math standard, by grade", "wa/results-student-groups/student_math_by_grade", [f"Grade {n}" for n in (3, 4, 5, 6, 7, 8, 10)]),
        "districts": Chart(
            "scatter", f"Change in spending and in math results, {START} to {END}, districts with at least {{minimum}} students", "count",
            [Series("Change in share meeting the math standard", [
                Point(r["name"], r["math"], x=r["spending"], named=r["name"] in NAMED,
                      more=[f"{r['students']:,.0f} students"], link="/wa/schools/" + r["id"].rsplit("/", 1)[-1]) for r in dots])],
            ["wa/spending-schools", "wa/results-schools"], x={"label": "Change in spending per student after inflation", "unit": "percent"},
            measure="Change in share meeting the math standard, in points", suffix=" points", plus=True, noun="School district"),
    }
    statewide = f"Statewide, the share went from {display(figures['math_then'])} to {display(figures['math_now'])}."
    return PageData(topic="schools", figures=figures, charts=charts, places={"student-results": district_block(
        db, f"{statewide} No spring tests were given in 2020 or 2021. The state hides results for very small groups.")})
