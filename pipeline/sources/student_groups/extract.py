"""OSPI Report Card, statewide by grade, by group of students and by level, plus each district's share of low-income students."""
import csv
import io
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from contract import SOURCES, write_source
import json

OLD, NEW, ABSENT = "6rue-47ak", "9fjj-2374", "a8jp-e4w6"  # tests to 2018-19, tests since, attendance
YEARS = ["2017-18", "2018-19", "2021-22", "2022-23", "2023-24", "2024-25", "2025-26"]
SBAC = "testadministration='SBAC' AND testsubject in('ELA','Math')"
QUERIES = {
    "old": (OLD, f"organizationlevel='State' AND {SBAC}", 864),
    "new": (NEW, f"organizationlevel='State' AND {SBAC}", 2240),
    "absent": (ABSENT, "organizationlevel='State' AND measure='Regular Attendance' AND studentgroup='All Students' "
                       "AND gradelevel='All Grades'", 12),
    "old_districts": (OLD, "organizationlevel='District' AND testadministration='SBAC' AND testsubject='Math' AND gradelevel='All Grades' "
                           "AND studentgroup in('All Students','Low-Income') AND schoolyear='2017-18'", None),
    "new_districts": (NEW, "organizationlevel='District' AND testadministration='SBAC' AND testsubject='Math' AND gradelevel='All Grades' "
                           "AND studentgroup in('All Students','Low-Income') AND schoolyear='2025-26'", None),
}
GROUPS = {
    "Female": "Girls", "Male": "Boys",
    "Low-Income": "Low-income", "Non-Low Income": "Not low-income",
    "Students with Disabilities": "Students with disabilities", "English Language Learners": "Learning English",
    "American Indian/ Alaskan Native": "American Indian or Alaska Native", "Asian": "Asian",
    "Black/ African American": "Black", "Hispanic/ Latino of any race(s)": "Hispanic",
    "Native Hawaiian/Pacific Islander": "Pacific Islander", "Two or More Races": "Two or more races", "White": "White",
}
GRADES = {"03": "Grade 3", "04": "Grade 4", "05": "Grade 5", "06": "Grade 6", "07": "Grade 7", "08": "Grade 8", "10": "Grade 10"}
LEVELS = {f"Level {n}": f"percentlevel{n}_including" for n in range(1, 5)}
LEVELS["Level 2 and above"] = "percent_foundational_grade"
RULE = "Smarter Balanced tests given in spring, share of students who took the test. "


def url(key):
    code, where, _ = QUERIES[key]
    return f"https://data.wa.gov/resource/{code}.csv?" + urlencode({"$where": where, "$limit": 50000})


def download(key):
    with urlopen(Request(url(key), headers={"User-Agent": "civic-data-client/1.0"}), timeout=55) as response:
        rows = list(csv.DictReader(io.TextIOWrapper(response, encoding="utf-8-sig")))
    expected = QUERIES[key][2]
    if expected and len(rows) != expected:
        raise ValueError((key, len(rows), expected))
    return rows


def main():
    with ThreadPoolExecutor(3) as pool:
        got = dict(zip(QUERIES, pool.map(download, QUERIES)))
    figures = []

    def add(gov, measure, category, year, value):
        figures.append(dict(government_id=gov, measure_id=measure, category=category, period_type="school_year",
                            period=year, value=value, status="final", data_through=""))

    state = {(r["testsubject"], r["studentgroup"], r["gradelevel"], r["schoolyear"]): r for r in got["old"] + got["new"]}
    for subject, name in (("ELA", "english"), ("Math", "math")):
        for year in YEARS:
            everyone = state[subject, "All Students", "All Grades", year]
            for level, field in LEVELS.items():
                add("wa", f"student_{name}_levels", level, year, 100 * float(everyone[field]))
            if abs(sum(float(everyone[LEVELS[f"Level {n}"]]) for n in range(1, 5)) - 1) > 1e-6:
                raise ValueError(("levels do not add up", subject, year))
            add("wa", f"student_{name}_tested", "", year, 100 * float(everyone["percent_participation"]))
            for group, label in GROUPS.items():
                add("wa", f"student_{name}_by_group", label, year,
                    100 * float(state[subject, group, "All Grades", year]["percent_consistent_grade"]))
            for grade, label in GRADES.items():
                add("wa", f"student_{name}_by_grade", label, year,
                    100 * float(state[subject, "All Students", grade, year]["percent_consistent_grade"]))
    # OSPI's news release of September 10, 2026 prints these two.
    for subject, printed in (("ELA", 73.7), ("Math", 66.5)):
        if round(100 * float(state[subject, "All Students", "All Grades", "2025-26"]["percent_foundational_grade"]), 1) != printed:
            raise ValueError((subject, "does not match the printed figure", printed))

    for r in got["absent"]:
        attended, everyone = int(r["numerator"]), int(r["denominator"])
        if abs(attended / everyone - float(r["percent"])) > 1e-3:
            raise ValueError(r)
        add("wa", "students_often_absent", "", r["schoolyear"], everyone - attended)
        add("wa", "students_attendance_counted", "", r["schoolyear"], everyone)

    known = {g["id"] for g in json.loads((SOURCES / "school_finance/governments.json").read_text())}
    tested = {}
    for r in got["old_districts"] + got["new_districts"]:
        if r["count_of_students_tested"] not in ("", "NULL"):
            tested["school:" + r["districtcode"].zfill(5), r["schoolyear"], r["studentgroup"]] = int(r["count_of_students_tested"])
    districts = set()
    for (gov, year, group), low in tested.items():
        everyone = tested.get((gov, year, "All Students"))
        if group == "Low-Income" and gov in known and everyone:
            add(gov, "student_low_income_share", "", year, 100 * low / everyone)
            districts.add(gov)
    if len(districts) < 250:
        raise ValueError(("too few districts", len(districts)))

    def measure(id, label, unit, definition):
        return dict(id=id, source_id="student_groups", basis="context" if unit == "percent" else "count", unit=unit, label=label, definition=definition)

    measures = []
    for name, title in (("english", "English"), ("math", "math")):
        measures += [
            measure(f"student_{name}_levels", f"State {title} test, share at each level", "percent",
                    RULE + "OSPI calls Level 1 below grade-level knowledge, Level 2 foundational, Level 3 consistent and Level 4 advanced."),
            measure(f"student_{name}_tested", f"Took the state {title} test", "percent",
                    "Share of students expected to take the state test in spring who did."),
            measure(f"student_{name}_by_group", f"Meeting standard in {title}, by group", "percent",
                    RULE + "Level 3 and above. Groups overlap. Who counts in a group can change from year to year."),
            measure(f"student_{name}_by_grade", f"Meeting standard in {title}, by grade", "percent",
                    RULE + "Level 3 and above. Each year is a different group of children."),
        ]
    attendance = ("OSPI counts excused and unexcused absences of students enrolled at least 90 calendar days. "
                  "Rules differed while buildings were closed in 2019-20 and 2020-21.")
    measures += [
        measure("students_often_absent", "Students who missed two or more days a month", "students",
                "Students who averaged two or more full-day absences for each month enrolled. " + attendance),
        measure("students_attendance_counted", "Students whose attendance was counted", "students", attendance),
        measure("student_low_income_share", "Share of tested students from low-income families", "percent",
                "Students from low-income families as a share of students who took the state math test. OSPI marks a student "
                "as low-income when they qualify for free or reduced-price meals. Districts with few students are hidden."),
    ]
    write_source(dict(
        id="student_groups", title="Washington State Report Card, by grade, group and level",
        publisher="Washington Office of Superintendent of Public Instruction", url="https://data.wa.gov/d/9fjj-2374",
        urls=[url(key) for key in QUERIES], retrieved_at=date.today().isoformat(), data_through="2025-26", update_cadence="Annual",
        covers="Statewide state test results by grade, by group of students and by level, spring 2018 to spring 2026. "
               "Students who missed a lot of school. Each district's share of tested students from low-income families.",
        leaves_out="Alternate tests, private schools and the shorter tests given in fall 2021. No tests were given in spring 2020. "
                   "Groups that OSPI hides because they are small."), measures, figures)
    print(len(figures), "figures,", len(districts), "districts")


if __name__ == "__main__":
    main()
