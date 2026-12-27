"""Which school districts lie in each city, town and county, for a sentence that may say "schools" only where there is exactly one.

Reads the file of the National Center for Education Statistics that says how much land of each place lies in each district (grf.zip in evidence/sources.tsv),
and the Census Bureau's list of school spending, which has the numbers of both offices for a system that a county or a town runs itself. Writes two lists:

evidence/school-areas.tsv: a place, and the federal numbers of its districts, the one with the most land first. Each one counts that has any land at all, however
little: 40 people of Grand Prairie Township, Ohio live in a thousandth of it that belongs to another district. Where a district has no land, nobody lives in it.
evidence/school-systems.tsv: the federal number of each system that a county, a city or a town runs, that place, and 1 where it lies in two counties, or in
a county and a city that belongs to none. Both pay for such a system.

    python3 -I registry/school_areas.py <folder with grf.zip and elsec24t.xlsx, outside the repository>
"""
import csv
import io
import re
import subprocess
import sys
import zipfile
from collections import Counter, defaultdict
from pathlib import Path
from xml.etree import ElementTree

HERE = Path(__file__).resolve().parent
SPENDING = "https://www2.census.gov/programs-surveys/school-finances/tables/2024/secondary-education-finance/elsec24t.xlsx"
LAND = "https://nces.ed.gov/programs/edge/data/GRF26.zip"
# A system lies in two counties when it has more than a hundredth of its land in each. Less is where two maps don't fit.
IN_BOTH = 0.01
N = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"


def sheet(raw, number=1):
    """The rows of a sheet, as {column letters: text}."""
    book = zipfile.ZipFile(raw)
    words = ["".join(t.text or "" for t in s.iter(N + "t")) for s in ElementTree.parse(book.open("xl/sharedStrings.xml")).iter(N + "si")]
    for _, row in ElementTree.iterparse(book.open(f"xl/worksheets/sheet{number}.xml")):
        if row.tag == N + "row":
            cells = {}
            for c in row:
                v = c.find(N + "v")
                if v is not None:
                    cells[re.match("[A-Z]+", c.get("r"))[0]] = words[int(v.text)] if c.get("t") == "s" else v.text
            yield cells
            row.clear()


def main(folder):
    folder.mkdir(parents=True, exist_ok=True)
    for name, url in (("grf.zip", LAND), ("elsec24t.xlsx", SPENDING)):
        if not (folder / name).exists():
            subprocess.run(["curl", "-q", "-fsSL", "--proto", "=https", "--max-time", "900", "-A", "civic-data-client/1.0", "-o", folder / name, url], check=True)
    towns, own, counties = {}, {}, {}
    for path in sorted(HERE.glob("??.csv")):
        for p in csv.DictReader(path.open(encoding="utf-8")):
            if p["active"] != "N" and p["geoid"]:
                if p["kind"] in ("city", "town"):
                    towns[p["geoid"]] = p["id"]
                elif p["kind"] == "county":
                    counties[p["geoid"]] = p["id"]
            if p["kind"] == "school" and p["nces_id"]:
                own[p["nces_id"]] = p["id"]
    # A system that a county or a town runs has no number of the Department of Education in the registry.
    runs = {r["census_id"]: r["parent"] for r in csv.DictReader((HERE / "evidence" / "dependent-schools.tsv").open(encoding="utf-8"), delimiter="\t")}
    rows = sheet(folder / "elsec24t.xlsx")
    head = next(rows)
    assert (head["B"], head["J"]) == ("PID6", "NCESID"), head
    systems = {r["J"]: runs[r["B"]] for r in rows if r.get("B") in runs and re.fullmatch(r"\d{7}", r.get("J", "")) and r["J"] not in own}
    archive, areas, spread = zipfile.ZipFile(folder / "grf.zip"), defaultdict(Counter), defaultdict(Counter)
    for name, ids in (("place", towns), ("cousub", towns), ("county", counties)):
        rows = sheet(io.BytesIO(archive.read(f"GRF26/grf26_lea_{name}.xlsx")))
        head = next(rows)
        assert head["A"] == "LEAID" and "LAND" in head["F"].upper(), head
        for r in rows:
            land = float(r.get("F") or 0)
            if name == "county":
                spread[r["A"]][r["C"]] += land
            if r["C"] in ids and land > 0:
                areas[ids[r["C"]]][r["A"]] += land
    alone = 0
    with (HERE / "evidence" / "school-areas.tsv").open("w", encoding="utf-8") as out:
        out.write("place\tdistricts\n")
        for place in sorted(areas):
            parts = areas[place]
            kept = [d for d, _ in parts.most_common()]
            alone += len(kept) == 1
            out.write(f"{place}\t{' '.join(kept)}\n")
    with (HERE / "evidence" / "school-systems.tsv").open("w", encoding="utf-8") as out:
        out.write("nces_id\tsystem\tin_two\n")
        for lea, place in sorted(systems.items()):
            parts, total = spread[lea], sum(spread[lea].values())
            out.write(f"{lea}\t{place}\t{1 if sum(land >= IN_BOTH * total for land in parts.values()) > 1 else ''}\n")
    print(f"{len(areas):,} places, {alone:,} with one district, and {len(systems):,} systems that a place runs, {sum(1 for l in systems if sum(x >= IN_BOTH * sum(spread[l].values()) for x in spread[l].values()) > 1)} in two counties")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
