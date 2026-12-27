"""Which school system teaches in each town of a county that has several.

North Carolina's counties run their schools, and in twelve of them some cities have a system of their own. The national files count all of them under the county. So a
town's page has to know which one is its own, and a name doesn't always say it: Long View's children go to Hickory's schools, and the town of Halifax has Weldon's.
Reads the school geography file that build.py locks (grf.zip in evidence/sources.tsv), with the land that each town and each system share.

    python3 -I registry/town_systems.py <folder with grf.zip>

Writes town-systems.json: county, town, and its systems as the files of us/services-schools call them. The first one is the city's own where it has one, and else the
one with the most of its land. The others are here when they have a tenth of its land or more.
"""
import collections
import csv
import gzip
import io
import json
import re
import sys
import zipfile
from pathlib import Path
from xml.etree import ElementTree

HERE = Path(__file__).resolve().parent
SHARE = 0.1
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


def plain(name):
    """Hickory City Schools and Hickory Public Schools are one, and so are Mt Airy and Mount Airy."""
    words = re.sub(r"[^a-z]+", " ", re.sub(r"\bmt\b", "mount", name.lower())).split()
    return " ".join(w for w in words if w not in ("city", "public", "school", "schools"))


def main(folder):
    systems = collections.defaultdict(set)
    with gzip.open(HERE.parent / "places/us/services-schools/figures/nc.csv.gz", "rt", encoding="utf-8", newline="") as f:
        for r in csv.DictReader(f):
            if r["measure"] == "students" and r["category"] and r["place"].endswith("-county"):
                systems[r["place"]].add(r["category"])
    several = {county: {plain(name): name for name in names} for county, names in systems.items() if len(names) > 1}
    towns = {p["geoid"]: p for p in csv.DictReader((HERE / "nc.csv").open(encoding="utf-8")) if p["kind"] == "city" and p["active"] != "N" and p["geoid"]}
    land = collections.defaultdict(collections.Counter)
    for lea, name, town, _, _, area, _ in list(sheet(zipfile.ZipFile(Path(folder) / "grf.zip"), "place"))[1:]:
        if lea.startswith("37") and town in towns:
            land[town][plain(name)] += float(area)
    out = collections.defaultdict(dict)
    for geoid, shares in land.items():
        town, whole = towns[geoid], sum(shares.values())
        # The county that it is mostly in comes first in the list of places.
        county = town["county"].split("|")[0]
        if county not in several or not whole:
            continue
        here = [(area, several[county][name]) for name, area in shares.items() if name in several[county] and area >= SHARE * whole]
        own = plain(town["name"])
        here.sort(key=lambda s: (own not in f"{plain(s[1])} " or plain(s[1]).startswith(plain(county[3:].replace("-", " "))), -s[0]))
        if here:
            out[county][town["name"]] = [name for _, name in here]
    (HERE / "town-systems.json").write_text(json.dumps({c: dict(sorted(t.items())) for c, t in sorted(out.items())}, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"{sum(map(len, out.values()))} towns in {len(out)} of {len(several)} counties, {sum(len(s) > 1 for t in out.values() for s in t.values())} with more than one system")


if __name__ == "__main__":
    main(sys.argv[1])
