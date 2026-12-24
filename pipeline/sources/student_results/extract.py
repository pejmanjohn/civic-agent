"""OSPI Report Card. Use the district and state rows, never average schools."""
import csv
import io
import json
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from contract import SOURCES, write_source

# Expected rows before suppression, including the state. A changed release needs review.
TESTS = {"7a92-jdsy": 1780, "6rue-47ak": 1204, "5ch8-ymne": 620, "9fjj-2374": 3038}
GRAD = {"9dvy-pnhx": 1803, "i23g-ymbg": 265, "kigx-4b2d": 263, "76iv-8ed4": 264,
        "isxb-523t": 267, "j8mi-eris": 268}
FILES = {**TESTS, **GRAD, "a8jp-e4w6": 3910}
DESCRIPTIONS = {
    "student_ela": ("Meeting standard in English", "English language arts"),
    "student_math": ("Meeting standard in math", "Math"),
    "student_graduation": ("Graduating in four years", "Percent graduating within four years of starting grade nine. OSPI adjusts the cohort for transfers."),
    "student_attendance": ("Attending regularly", "Percent averaging fewer than two full-day absences per month enrolled. OSPI includes excused and unexcused absences. The usual window is September 1 to June 1 for students enrolled at least 90 calendar days."),
}
TEST_NOTE = (" Smarter Balanced, all grades, all students. Percent meeting standard among students tested. "
             "The tested-only field excludes prior passes through 2016-17. OSPI then reports the consistent grade level or above "
             "rate including previous passes. Excludes alternate tests. Participation matters.")
BREAKS = {
    "test": {
        "2014-15": "Smarter Balanced began. Participation and high school testing changed in the early years.",
        "2017-18": "High school testing moved to grade 10. The prior file excludes previous passes. The revised file includes them. Compare within the same grade mix.",
        "2020-21": "No spring 2020 tests. OSPI assigns the delayed, shorter fall 2021 tests to 2020-21. Do not compare them with spring results.",
        "2021-22": "Spring testing resumed after the gap and fall 2021 tests. Check participation before comparing with earlier years.",
    },
    "student_attendance": {
        "2019-20": "School buildings closed in March. The attendance window changed.",
        "2020-21": "Remote attendance rules differed from in-person attendance.",
        "2021-22": "Return to in-person learning. Compare cautiously with remote attendance.",
    },
    "student_graduation": {
        "2019-20": "Pandemic emergency graduation waivers became available. Requirements differed across cohorts.",
    },
}


def url(code):
    if code in TESTS:
        selection = "gradelevel='All Grades' AND testadministration='SBAC' AND testsubject in('ELA','Math')"
    elif code in GRAD:
        selection = "cohort='Four Year'"
    else:
        selection = "gradelevel='All Grades' AND measure='Regular Attendance'"
    where = "organizationlevel in('State','District') AND studentgroup='All Students' AND " + selection
    return f"https://data.wa.gov/resource/{code}.csv?" + urlencode({"$where": where, "$limit": 50000})


def download(code):
    with urlopen(Request(url(code), headers={"User-Agent": "civic-data-client/1.0"}), timeout=60) as response:
        rows = list(csv.DictReader(io.TextIOWrapper(response, encoding="utf-8-sig")))
    if len(rows) != FILES[code]:
        raise ValueError((code, len(rows), FILES[code]))
    return rows


def reading(code, r):
    if code in TESTS:
        metric = "student_" + r["testsubject"].lower()
        if code == "7a92-jdsy":
            return metric, r["percentmettestedonly"], r["suppression"] == "None"
        flag = r["dat_for_consistent_grade_level_knowledge_and_above_including_previously_passed_"]
        return metric, r["percent_consistent_grade"], r["dat"] == "None" and flag == "No DAT"
    if code in GRAD:
        flag = r.get("graddat", r.get("dat", r.get("suppression")))
        return "student_graduation", r["graduationrate"], flag == "No DAT"
    return "student_attendance", r["percent"], r["dat_reason"] == "None"


def main():
    govs = {g["id"]: g for g in json.loads((SOURCES / "school_finance/governments.json").read_text())}
    govs["wa"] = dict(id="wa", name="Washington", kind="state", county="")
    figures, notes, seen = [], [], {}
    with ThreadPoolExecutor(5) as pool:
        for code, rows in zip(FILES, pool.map(download, FILES)):
            for r in rows:
                metric, value, public = reading(code, r)
                if not public or value in ("", "NULL"):
                    continue
                gov = "wa" if r["organizationlevel"] == "State" else "school:" + r["districtcode"].zfill(5)
                if gov not in govs:  # ESDs and technical colleges also have district-level rows.
                    continue
                year = r["schoolyear"]
                pct = round(100 * float(value), 10)
                if not 0 <= pct <= 100 or (gov, metric, year) in seen:
                    raise ValueError((gov, metric, year, value))
                seen[gov, metric, year] = pct
                key = dict(government_id=gov, measure_id=metric, period=year, category="")
                figures.append(dict(**key, period_type="school_year", value=pct, status="final", data_through=""))
                warning = BREAKS[metric if metric in BREAKS else "test"].get(year)
                if warning:
                    notes.append(dict(**key, kind="series_break", note=warning))

    checks = {"student_ela": (284977, 539673, 52.80549518), "student_math": (231929, 538021, 43.10779691),
              "student_attendance": (798631, 1074723, 74.31), "student_graduation": (75862, 90960, 83.40149516271)}
    for metric, (numerator, denominator, expected) in checks.items():
        actual = seen["wa", metric, "2025-26"]
        precision = 2 if metric == "student_attendance" else 8
        if round(actual, precision) != round(expected, precision) or (
                denominator and round(numerator / denominator * 100, precision) != round(actual, precision)):
            raise ValueError((metric, actual, expected))
        years = sorted(y for g, m, y in seen if g == "wa" and m == metric)
        if years != [f"{y}-{(y+1)%100:02}" for y in range(2014, 2026)
                     if y != 2019 or metric in BREAKS]:
            raise ValueError((metric, years))
        print(metric, actual, expected)
    measures = [dict(id=m, source_id="student_results", basis="context", unit="percent", label=label,
                     definition=definition + ("" if m in BREAKS else TEST_NOTE))
                for m, (label, definition) in DESCRIPTIONS.items()]
    source = dict(id="student_results", title="Washington State Report Card",
                  publisher="Washington Office of Superintendent of Public Instruction",
                  url="https://data.wa.gov/d/9fjj-2374", urls=[url(code) for code in FILES],
                  notes_urls=[
                      "https://data.wa.gov/api/views/5pzm-ence/files/3bff989c-a29b-4bbc-975f-769bef6ae2e4?download=true&filename=ReportCardDataNotes.xlsx",
                      "https://data.wa.gov/api/views/9fjj-2374/files/a3fd4b45-9407-42f0-bfad-40f0f93d71d5?download=true&filename=2026-report-card-assessment-change-qa.pdf",
                  ],
                  retrieved_at=date.today().isoformat(), data_through="2025-26", update_cadence="Annual",
                  covers="All students statewide and in school finance districts. Four-year graduation, regular attendance and Smarter Balanced scores.",
                  leaves_out="No masked or bounded rates, alternate tests, separate colleges or educational service districts. No spring 2020 test. Fall 2021 appears as 2020-21.")
    ids = {f["government_id"] for f in figures}
    print(len(figures), len(ids)-1, "districts")
    write_source(source, measures, figures, [govs[g] for g in ids], notes)


if __name__ == "__main__":
    main()
