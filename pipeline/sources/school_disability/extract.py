"""Who each district's students are, and how many met the state standard, as counts of students from OSPI's Report Card."""
import csv
import io
import sys
from datetime import date
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from state_operating_budget.fiscal import check, contract, fetch

SID, YEAR = HERE.name, "2025-26"
DATA = ("https://data.wa.gov/resource/wvqy-yp3m.csv?%24where=gradelevel%3D%27All%20Grades%27%20AND%20organizationlevel%20in%28%27District%27%2C%27State%27%29"
        "&%24limit=2000")
TESTS = ("https://data.wa.gov/resource/9fjj-2374.csv?%24where=schoolyear%3D%272025-26%27%20AND%20organizationlevel%20in%28%27District%27%2C%27State%27%29%20AND%20studentgroup%3D%27All%20Students%27"
         "%20AND%20gradelevel%3D%27All%20Grades%27%20AND%20test_administration_group%3D%27SBAC%27&%24limit=3000")
GROUPS = {"all_students": "Everyone", "low_income": "Low-income", "students_with_disabilities": "With disabilities"}
SUBJECTS = {"Math": "Math", "ELA": "English"}


def place(row):
    return "wa" if row["organizationlevel"] == "State" else "school:" + row["districtcode"].zfill(5)


def main():
    known = {g["id"] for g in contract.read_source(HERE.parent / "school_finance")["governments"]} | {"wa"}
    figures, seen = [], set()

    def add(gov, measure, value, category=""):
        check("counted once", (gov, measure, category) in seen, False)
        seen.add((gov, measure, category))
        if gov in known:
            figures.append(dict(government_id=gov, measure_id=measure, category=category, period_type="school_year", period=YEAR, value=value, status="final", data_through=""))

    rows = list(csv.DictReader(io.StringIO(fetch(DATA).decode())))
    check("one year", {r["schoolyear"] for r in rows}, {YEAR})
    totals = {}
    for r in rows:
        everyone, disabled = int(r["all_students"]), int(r["students_with_disabilities"] or 0)
        if disabled + int(r["students_without_disabilities"] or 0) not in (everyone, 0) or int(r["low_income"] or 0) + int(r["non_low_income"] or 0) not in (everyone, 0):
            raise ValueError(r["districtname"])
        level = "state" if place(r) == "wa" else "districts"
        for field, category in GROUPS.items():
            if r[field]:
                add(place(r), "students_by_head", int(r[field]), category)
                totals[level, category] = totals.get((level, category), 0) + int(r[field])
        if everyone and disabled:
            add(place(r), "students_with_disabilities_share", 100 * disabled / everyone)
    for category in GROUPS.values():
        if abs(totals["districts", category] / totals["state", category] - 1) > 0.005:
            raise ValueError(("districts do not add up to the state", category, totals))

    for r in csv.DictReader(io.StringIO(fetch(TESTS).decode())):
        tested, met = r["count_of_students_tested"], r["count_consistent_grade_level"]
        if r["testsubject"] in SUBJECTS and tested and met:
            add(place(r), "students_tested", int(tested), SUBJECTS[r["testsubject"]])
            add(place(r), "students_met_standard", int(met), SUBJECTS[r["testsubject"]])

    source = dict(
        id=SID, title="Report Card student counts, 2025-26", publisher="Washington Office of Superintendent of Public Instruction (OSPI)",
        url="https://data.wa.gov/d/wvqy-yp3m", files=dict(enrollment=DATA, tests=TESTS), retrieved_at=date.today().isoformat(), data_through=YEAR, update_cadence="Yearly",
        covers="Students in each school district in 2025-26, counted by head: everyone, those from low-income families and those with disabilities. Also how many took the state tests in spring 2026 and met the standard.",
        leaves_out="How much help each student needs, which varies a great deal. Districts whose count is not shown.")
    measures = [dict(id=i, source_id=SID, label=label, unit=unit, basis="count", definition=text) for i, label, unit, text in (
        ("students_by_head", "Students counted by head", "students", "Preschool through grade 12. A part-time student counts as one. Low-income means the student qualifies for free or reduced-price meals. The groups overlap, so do not add them."),
        ("students_met_standard", "Students who met the state standard for their grade", "students", "State tests in grades 3 to 8 and 10, spring 2026. Divide by students_tested."),
        ("students_tested", "Students who took the state test", "students", "State tests in grades 3 to 8 and 10, spring 2026."),
        ("students_with_disabilities_share", "Students with disabilities, share of all students", "percent", "Students with disabilities who qualify for special education, divided by all students, counted by head."))]
    contract.write_source(source, measures, figures)
    value = {(f["government_id"], f["measure_id"], f["category"]): f["value"] for f in figures}
    print(len(figures), "figures.", *(f"{g} {value[g, 'students_by_head', 'With disabilities']}" for g in ("wa", "school:17001", "school:39007")))


if __name__ == "__main__":
    main()
