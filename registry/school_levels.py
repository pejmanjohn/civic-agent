"""Do two school districts divide a town, or does every home there have both? registry/school-levels.json

In 942 towns a grade school district and a high school district lie on top of each other, and until December 2026 our pages said "One of 2. Which one it is depends on
the address." The Census Bureau's list of governments has a word for what a district teaches, and for 688 it isn't what its gazetteer says: which grades each district has
on its land. By the word 168 towns have a grade twice, and by the gazetteer none of 35,566 has. This program stops when that isn't so any more.

    python3 -I registry/school_levels.py <folder with elsd26.zip, scsd26.zip, unsd26.zip, place26.zip, cousubs26.zip and grf.zip>

`levels` has only the districts where the grades and the word (`function` in the lists here) don't agree: {"lower": [ids], "upper": [ids], "all": [ids]}.
Who lives in which of them is in town-districts.json, by people: see town_districts.py. Until December 27, 2026 it was here, by land."""
import csv
import io
import json
import sys
import zipfile
from collections import defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from main_schools import sheet  # noqa: E402

SAYS = {"Elementary Only": "lower", "Secondary Only": "upper"}
ROUGHLY = 1.05            # The two maps were drawn at different times, so their land isn't the same to the acre.


def gazetteer(folder, name):
    with zipfile.ZipFile(folder / f"{name}.zip") as z:
        text = io.TextIOWrapper(z.open(next(n for n in z.namelist() if n.endswith(".txt"))), encoding="utf-8-sig")
        head = [h.strip() for h in text.readline().split("|")]
        for line in text:
            yield dict(zip(head, (c.strip() for c in line.split("|"))))


def level(low, high):
    """Whose grades these are. Nearly every one ends with the 8th grade or begins with the 9th, and the others with the 5th to 7th."""
    grade = lambda g: 0 if g in ("PK", "KG") else int(g)
    return "lower" if grade(high) <= 9 else "upper" if grade(low) >= 5 else "all"


def main(folder):
    folder, rows = Path(folder), {}
    for path in sorted(HERE.glob("??.csv")):
        with path.open(encoding="utf-8", newline="") as f:
            rows.update((r["id"], r) for r in csv.DictReader(f) if r["active"] != "N")
    grades = {r["GEOID"]: level(r["LOGRADE"], r["HIGRADE"]) for name in ("elsd26", "scsd26", "unsd26") for r in gazetteer(folder, name)}
    size = {r["GEOID"]: float(r["ALAND_SQMI"]) for name in ("place26", "cousubs26") for r in gazetteer(folder, name)}
    ours = {r["nces_id"]: i for i, r in rows.items() if r["kind"] == "school" and r["nces_id"]}
    towns = {(r["kind"] == "city", r["geoid"]): i for i, r in rows.items() if r["kind"] in ("city", "town") and r["geoid"]}
    land = defaultdict(lambda: defaultdict(float))
    with zipfile.ZipFile(folder / "grf.zip") as z:
        for name in ("place", "cousub"):
            for r in list(sheet(io.BytesIO(z.read(next(n for n in z.namelist() if n.endswith(f"_lea_{name}.xlsx"))))))[1:]:
                if town := towns.get((name == "place", r.get("C"))):
                    land[town][r["A"]] += float(r.get("F") or 0)
    twice = []
    for town, parts in land.items():
        whole = size.get(rows[town]["geoid"], 0)
        for one in ("lower", "upper"):
            has = sum(v for lea, v in parts.items() if grades.get(lea) in (one, "all"))
            if whole > 0.05 and has > ROUGHLY * whole:
                twice.append(f"{town} has its {one} grades {has / whole:.2f} times")
    if twice:
        raise SystemExit("\n".join(["The grades don't fit the land any more:", *twice[:20]]))
    levels = defaultdict(list)
    for lea, id in sorted(ours.items(), key=lambda x: x[1]):
        if lea in grades and grades[lea] != SAYS.get(rows[id]["function"], "all"):
            levels[grades[lea]].append(id)
    text = json.dumps({"levels": dict(sorted(levels.items()))}, ensure_ascii=False, indent=0)
    (HERE / "school-levels.json").write_text(text + "\n", encoding="utf-8")
    print(f"{len(land):,} towns, and none has a grade twice.", {k: len(v) for k, v in levels.items()})


if __name__ == "__main__":
    main(sys.argv[1])
