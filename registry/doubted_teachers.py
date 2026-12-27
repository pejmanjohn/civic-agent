"""In which school districts "so many students for each teacher" says nothing about a classroom, into evidence/teachers-doubted.tsv. There are three reasons.

The National Center for Education Statistics asks every district and every school. Clarksville, Virginia has 3,792 students in both files, and 747 teachers
in one and 249 in the other. We don't know which is right, so "five students for each teacher" can't be told. Here are the districts where both files count
the same students and one has at least LIMIT times as many teachers as the other. Below that, teachers who go from school to school explain a difference.
In others many students learn online, often from all over the state: 11,700 of them made 75 students for each teacher in Fort Stockton, Texas. Here is
each district where ONLINE of the students or more are in schools that teach only or mostly online.
And some districts pay for students who go to school in another one: Mettawee, Vermont counts 232, and 108 of them are in its only school with all of its
teachers. That is 18 students for each teacher in the file, and eight in the school. Here is each district where ELSEWHERE of the students or more are in none
of its schools.

Change FILES when a new school year comes out.

    python3 -I registry/doubted_teachers.py <folder for the downloads, outside the repository>
"""
import collections
import csv
import io
import subprocess
import sys
import zipfile
from pathlib import Path

SITE = "https://nces.ed.gov/ccd/Data/zip/"
FILES = {"district teachers": "ccd_lea_059_2526_l_1a_072926", "school teachers": "ccd_sch_059_2526_l_1a_072926", "district students": "ccd_lea_052_2526_l_1a_072926", "school students": "ccd_sch_052_2526_l_1a_072926", "schools": "ccd_sch_129_2526_w_1a_072926"}
LIMIT = 1.5
ONLINE = 0.1
ELSEWHERE = 0.1
FEWEST = 50
OUT = Path(__file__).resolve().parent / "evidence" / "teachers-doubted.tsv"


def rows(folder, name):
    path = folder / f"{FILES[name]}.zip"
    if not path.exists():
        subprocess.run(["curl", "-q", "-fsSL", "--proto", "=https", "--max-time", "900", "-A", "civic-data-client/1.0", "-o", path, SITE + path.name], check=True)
    with zipfile.ZipFile(path) as z:
        yield from csv.DictReader(io.TextIOWrapper(z.open(next(n for n in z.namelist() if n.lower().endswith(".csv"))), "latin-1"))


def students(folder, name, only=None):
    got = collections.Counter()
    for r in rows(folder, name):
        if r["TOTAL_INDICATOR"] == "Derived - Education Unit Total minus Adult Education Count" and r["STUDENT_COUNT"] and (only is None or r["NCESSCH"] in only):
            got[r["LEAID"]] += int(r["STUDENT_COUNT"])
    return got


def main(folder):
    folder.mkdir(parents=True, exist_ok=True)
    whole = {r["LEAID"]: float(r["STAFF_COUNT"]) for r in rows(folder, "district teachers") if r["STAFF"] == "Teachers" and r["STAFF_COUNT"]}
    parts = collections.Counter()
    for r in rows(folder, "school teachers"):
        if r["TEACHERS"] and float(r["TEACHERS"]) > 0:
            parts[r["LEAID"]] += float(r["TEACHERS"])
    here, there = students(folder, "district students"), students(folder, "school students")
    same = [i for i in whole if parts[i] and here[i] >= FEWEST and here[i] == there[i]]
    doubted = sorted(i for i in same if not 1 / LIMIT < whole[i] / parts[i] < LIMIT)
    virtual = {r["NCESSCH"] for r in rows(folder, "schools") if r["VIRTUAL"] in ("FULLVIRTUAL", "FACEVIRTUAL")}
    online = students(folder, "school students", virtual)
    apart = sorted(i for i in online if online[i] >= ONLINE * there[i] and i not in doubted)
    away = sorted(i for i in whole if here[i] >= FEWEST and here[i] - there[i] >= ELSEWHERE * here[i] and i not in doubted and i not in apart)
    # A system is a district with an address of its own, or one that a county or a town runs (registry/school_areas.py).
    here_ = Path(__file__).resolve().parent
    ours = {r["nces_id"]: r["system"] for r in csv.DictReader((here_ / "evidence" / "school-systems.tsv").open(encoding="utf-8"), delimiter="\t")}
    for path in sorted(here_.glob("??.csv")):
        ours.update({p["nces_id"]: p["id"] for p in csv.DictReader(path.open(encoding="utf-8")) if p["kind"] == "school" and p["nces_id"]})
    with OUT.open("w", encoding="utf-8", newline="") as f:
        f.write("nces_id\tteachers_of_the_district\tteachers_of_its_schools\tstudents\tonline\telsewhere\tsystem\n")
        f.writelines(f"{i}\t{whole.get(i, 0):g}\t{parts[i]:g}\t{here[i]}\t{online[i]}\t{max(0, here[i] - there[i])}\t{ours.get(i, '')}\n" for i in sorted([*doubted, *apart, *away]))
    print(f"{len(doubted)} of {len(same)} districts with the same students in both files, {len(apart)} with many students online, and {len(away)} with many who are taught elsewhere")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
