"""Which school districts serve each city and town, for links that people pass on.

A link that names a town and a school district must not point at a few homes. So a district is here only when it covers
nearly all of the town, or when about 1,000 people or more live in both. That is an estimate: the land they share times the
lower of their two densities. Reads the school geography file that build.py locks (grf.zip in evidence/sources.tsv).

    python3 -I registry/town_schools.py <folder with grf.zip>
"""
import collections
import csv
import io
import sys
import zipfile
from pathlib import Path
from xml.etree import ElementTree

HERE = Path(__file__).resolve().parent
ENOUGH, NEARLY_ALL = 1000, 0.9
N = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"


def sheet(archive, name):
    book = zipfile.ZipFile(io.BytesIO(archive.read(f"GRF26/grf26_lea_{name}.xlsx")))
    words = []
    if "xl/sharedStrings.xml" in book.namelist():
        words = ["".join(t.text or "" for t in s.iter(N + "t")) for s in ElementTree.parse(book.open("xl/sharedStrings.xml")).iter(N + "si")]
    for _, row in ElementTree.iterparse(book.open("xl/worksheets/sheet1.xml")):
        if row.tag != N + "row":
            continue
        cells = []
        for c in row:
            v = c.find(N + "v")
            cells.append("".join(t.text or "" for t in c.iter(N + "t")) if v is None else words[int(v.text)] if c.get("t") == "s" else v.text)
        yield cells
        row.clear()


def main(folder):
    towns, schools = {}, {}
    for path in sorted(HERE.glob("??.csv")):
        for p in csv.DictReader(path.open(encoding="utf-8")):
            if p["geoid"] and p["active"] != "N" and p["kind"] in ("city", "town", "school"):
                (schools if p["kind"] == "school" else towns)[p["geoid"]] = p["id"], int(p["population"] or 0), p["function"]
    archive = zipfile.ZipFile(Path(folder) / "grf.zip")
    whole = collections.Counter()
    for lea, _, _, _, _, land, _ in list(sheet(archive, "county"))[1:]:
        whole[lea] += float(land)
    served = collections.defaultdict(list)
    for name in ("place", "cousub"):
        shared = [(lea, town, float(land)) for lea, _, town, _, _, land, _ in list(sheet(archive, name))[1:]]
        # A high school district lies over the elementary ones, so a town's land is there twice.
        levels = collections.defaultdict(collections.Counter)
        for lea, town, land in shared:
            level = schools[lea][2] if lea in schools else ""
            for one in ("high",) if level.startswith("Secondary") else ("low",) if level.startswith("Elementary Only") else ("high", "low"):
                levels[town][one] += land
        for lea, town, land in shared:
            if town not in towns or lea not in schools or not land:
                continue
            (id, people, _), (school, students, _), area = towns[town], schools[lea], max(levels[town].values())
            both = land * min(people / area, students / whole[lea])
            if land / area >= NEARLY_ALL or both >= ENOUGH:
                served[id].append((-land, school.rsplit("/", 1)[1]))
    with (HERE / "evidence" / "town-schools.tsv").open("w", encoding="utf-8") as out:
        out.write("town\tschools\n")
        for id in sorted(served):
            out.write(f"{id}\t{' '.join(s for _, s in sorted(served[id]))}\n")
    print(f"{len(served):,} towns")


main(sys.argv[1])
