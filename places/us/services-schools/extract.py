"""Rebuild with python3 -I extract.py [cache-directory]."""
import csv
import io
import sys
import zipfile
from collections import defaultdict
from decimal import Decimal
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "spending-schools"))
from schools import CACHE, DOCS, NCES, PLACES, STATES, districts, file, save

for _ in districts():
    pass
# The Census crosswalk is documented in spending-schools. Only CCD files supply values here.
DOCS.clear()
figures, totals, checks = [], [], []


def records(doc, filename):
    with zipfile.ZipFile(file(doc, NCES + filename)) as book:
        name, = [s for s in book.namelist() if s.lower().endswith(".csv")]
        with io.TextIOWrapper(book.open(name), encoding="latin1", newline="") as stream:
            yield from csv.DictReader(stream)


DIRECTORY = {16: "data/zip/ccd_lea_029_1516_w_1a_011717_csv.zip", 21: "Data/zip/ccd_lea_029_2021_w_1a_080621.zip",
             26: "Data/zip/ccd_lea_029_2526_w_1a_072926.zip"}


def combined_systems(end):
    # NCES F-33 state notes, rows 22 and 151. The offices report money together.
    file_name = DIRECTORY[end]
    offices = {"0601325", "0601327", "0601328", "0601329", "0601330", "3620580"}
    groups, members = {}, defaultdict(set)
    for row in records(f"districts{end}.zip", file_name):
        lea = row["LEAID"]
        key = (lea[:2], row["UNION"])
        if lea in offices:
            assert row["LEA_TYPE"] == "3" and row["UNION"]
            groups[lea] = key
        elif row["LEA_TYPE"] == "2":
            members[key].add(lea)
    assert groups.keys() == offices
    combined = {office: members[key] for office, key in groups.items()}
    for office, parts in combined.items():
        assert len(parts) == (33 if office == "3620580" else 2)
        assert not parts.intersection(PLACES)
    return combined


def counts(end, level, staff):
    components = {}
    wanted = set().union(*combined.values())
    component = "059" if staff else "052"
    key = "seastaff" if staff and level == "sea" else "staff" if staff else level
    doc = key + str(end)
    if end == 16:
        prefix = "CCD_LEA_059_1516_W" if key == "staff" else f"ccd_{level}_{component}_1516_w"
        path = f"data/zip/{prefix}_1a_011717_csv.zip"
        col = "TOTTCH" if staff else "MEMBER"
    else:
        suffix = "2526_l_1a_072926" if end == 26 else "2021_l_1a_080621"
        path = f"Data/zip/ccd_{level}_{component}_{suffix}.zip"
        col = "STAFF_COUNT" if staff else "STUDENT_COUNT"
    for r in records(doc, path):
        if end == 16:
            if r.get("I" + col, "R") != "R":
                continue
        else:
            if staff and r["STAFF"] != "Teachers":
                continue
            if not staff and r["TOTAL_INDICATOR"] != "Derived - Education Unit Total minus Adult Education Count":
                continue
            if r["DMS_FLAG"] not in ("Reported", "Derived"):
                continue
        if not r[col] or Decimal(r[col]) < 0:
            continue
        st = r["STABR" if end == 16 else "ST"].lower()
        if level == "sea":
            if st not in STATES.values():
                continue
            target = (st, "")
        else:
            if r["LEAID"] in combined:
                continue
            if r["LEAID"] in wanted:
                assert r["LEAID"] not in components
                components[r["LEAID"]] = Decimal(r[col])
                continue
            target = PLACES.get(r["LEAID"])
            if not target or target[0][:2] != st:
                continue
        selector = r.get("LEAID", st.upper())
        if end != 16:
            start = "LEAID" if level == "lea" else "ST"
            selector = " | ".join(list(r.values())[list(r).index(start):list(r).index(col)])
        yield target, Decimal(r[col]), doc, col, selector
    if level == "lea":
        for office, parts in combined.items():
            if parts <= components.keys():
                yield PLACES[office], sum(components[x] for x in parts), doc, col, None


def open_schools(end):
    """How many schools each district runs, and each state in all, from the directory that lists every district."""
    doc, col = f"districts{end}.zip", "SCH" if end == 16 else "OPERATIONAL_SCHOOLS"
    held, states = {}, defaultdict(int)
    with zipfile.ZipFile(CACHE / doc) as book:
        name, = [s for s in book.namelist() if s.lower().endswith(".csv")]
        with io.TextIOWrapper(book.open(name), encoding="latin1", newline="") as stream:
            for r in csv.DictReader(stream):
                if r[col].isdigit():
                    held[r["LEAID"]] = int(r[col])
                    states[r["STABR" if end == 16 else "ST"].lower()] += int(r[col])
    for office, parts in combined.items():
        if parts <= held.keys():
            yield PLACES[office], sum(held[x] for x in parts), doc, col, None
    inside = set(combined).union(*combined.values())
    for lea, n in held.items():
        if lea in PLACES and lea not in inside and n:
            yield PLACES[lea], n, doc, col, lea
    for st, n in states.items():
        if st in STATES.values():
            yield (st, ""), n, doc, col, None


def recounted(rows):
    """California's districts. Their files for fall 2015 hold 554,706 students at 1,233 charter schools. Agencies that run
    only charter schools had 14,193 students there in 2015 and 561,502 in 2020, so a change from 2015 is mostly counting."""
    held = {}
    for place, measure, category, _, period, *_ in rows:
        if place.startswith("ca/") and measure == "students" and not category:
            held.setdefault(place, []).append(period)
    return [dict(place=place, measure="students", category="", period=min(p for p in periods if p > "2015-16"), kind="moved",
                 note="California counted many charter schools with their districts in 2015 and apart from them by 2020. Compare 2020 and later.")
            for place, periods in sorted(held.items()) if "2015-16" in periods and max(periods) > "2015-16"]


def lunch_counts():
    file("notes26", NCES + "xls/SY_2025-26_CCD_Final_1a_Data_Notes.xlsx")
    schools = defaultdict(set)
    excluded = set()
    for row in records("sch26", "Data/zip/ccd_sch_129_2526_w_1a_072926.zip"):
        lea = row["LEAID"]
        schools[lea].add(row["NCESSCH"])
        if row["NSLP_STATUS"] != "NSLPWOPRO" or row["ST"] in ("OK", "VA"):
            excluded.add(lea)
    eligible = {}
    for row in records("lunch26", "Data/zip/ccd_sch_033_2526_l_1a_072926.zip"):
        if row["DATA_GROUP"] != "Free and Reduced-price Lunch Table" or row["TOTAL_INDICATOR"] != "Education Unit Total":
            continue
        if row["DMS_FLAG"] == "Reported" and row["STUDENT_COUNT"].isdigit():
            school = row["NCESSCH"]
            assert school not in eligible
            eligible[school] = int(row["STUDENT_COUNT"])
    for lea, ids in schools.items():
        if lea not in excluded and lea in PLACES and ids <= eligible.keys():
            yield PLACES[lea], sum(eligible[s] for s in ids)


file("state24", NCES + "xls/2026011_F33_FY24_Version1a_StateNotes.xlsx")
for end in (16, 21, 26):
    combined = combined_systems(end)
    period = f"20{end-1}-{end}"
    students, teachers = {}, {}
    for level in ("sea", "lea"):
        for measure, values in (("students", students), ("teachers", teachers)):
            for target, value, doc, col, selector in counts(end, level, measure == "teachers"):
                place, category = target
                if target in values:
                    raise ValueError((period, target, measure))
                values[target] = value
                figures.append((place, measure, category, "school_year", period, value, "final", "", doc))
                where = dict(doc=doc, file=".csv", row=selector, column=col, as_printed=str(value))
                if end == 26 and place in ("wa", "ca", "pr") and not category and measure == "students":
                    totals.append(dict(says=f"{place.upper()} students excluding adult education", **where,
                                       adds_up=dict(place=place, measure=measure, period=period)))
                if (end == 16 and place in ("wa/schools/seattle", "ct/andover-town", "ma/boston", "ak/anchorage", "dc", "hi", "tx")
                    or end != 16 and level == "sea" and place in ("wa", "tx", "hi")
                    or end != 16 and level == "lea" and place == "ct/andover-town"):
                    checks.append(dict(place=place, category=category, measure=measure, period=period, **where))
    for target in sorted(students.keys() & teachers.keys()):
        if teachers[target] > 0 and students[target] > 0:
            ratio = round(students[target] / teachers[target], 2)
            figures.append((target[0], "students_per_teacher", target[1], "school_year", period, ratio,
                            "final", "", ("staff" if target[1] or "/" in target[0] else "seastaff") + str(end)))
    for (place, category), n, doc, col, row in open_schools(end):
        figures.append((place, "schools", category, "school_year", period, n, "final", "", doc))
        if (place in ("wa/schools/seattle", "ak/anchorage") or category == "Prince Georges County Schools") and end != 21 or place == "tx/schools/houston" and end == 21:
            checks.append(dict(place=place, category=category, measure="schools", period=period, doc=doc, file=".csv", row=row, column=col, as_printed=str(n)))
    print(period, len(students), len(teachers), flush=True)

for target, n in lunch_counts():
    if 0 <= n <= students.get(target, -1) and students[target] > 0:
        figures.append((target[0], "lunch", target[1], "school_year", period,
                        round(100 * n / students[target], 2), "final", "", "lunch26"))

save(dict(title="Public school students and teachers", records=["services"],
          publisher="National Center for Education Statistics", url=NCES + "files.asp",
          updates="Yearly", next="2027-09-30",
          beside="School counts only. See us/services-government-jobs for government payroll.",
          covers="Public school enrollment and teaching jobs in 2015-16, 2020-21 and 2025-26. For New York City and five California systems, we add the districts that report finances together. We exclude the central office and require a count from each district.",
          leaves_out="No missing, hidden or imputed counts. Lunch rules vary. Some schools serve everyone free. We omit districts with special meal rules or missing school reports. Oklahoma and Virginia report eligibility differently. No statewide lunch comparisons.",
          measures=dict(
              students=dict(record="services", label="Students enrolled", unit="students", basis="count", same_as="services/students",
                            definition="Students enrolled in the fall, including part-time students and preschool. California and Oregon don't report preschool. Excludes adult education. This is a head count."),
              schools=dict(record="services", label="Public schools", unit="count", basis="count",
                           definition="Schools the district runs that were open that year. A state's number adds up all of its districts, with charter schools."),
              teachers=dict(record="services", label="Full-time teaching jobs", unit="fte", basis="count", same_as="services/teachers",
                            definition="Teachers counted by time worked. Two half-time teachers count as one full-time job."),
              students_per_teacher=dict(record="services", label="Students per teacher", unit="count", basis="context",
                                        definition="Fall enrollment divided by full-time teaching jobs. Class sizes can be different."),
              lunch=dict(record="services", label="Eligible for free or reduced-price lunch", unit="percent", basis="context",
                         definition="Share of fall students who qualify in 2025-26. Every school must report eligibility under the regular federal rules. This does not measure poverty."))),
     figures, totals, checks, moved=recounted(figures))
