"""How a city or a school district that crosses a county line divides between its counties: registry/county-shares.tsv.

    python3 registry/county_shares.py [folder with homes.dat, cities.csv and grf.zip]

A city is divided by its residents, and a school district by the value of the homes that owners live in on each side. Places
inside one county are left out.
"""
import csv
import io
import re
import sys
import urllib.request
import zipfile
from collections import Counter, defaultdict
from pathlib import Path
from xml.etree import ElementTree

HERE = Path(__file__).resolve().parent
CACHE = Path(sys.argv[1]) if len(sys.argv) > 1 else Path.home() / ".cache" / "government-roster"
DOCS = {
    "homes.dat": "https://www2.census.gov/programs-surveys/acs/summary_file/2022/table-based-SF/data/5YRData/acsdt5y2022-b25082.dat",
    "cities.csv": "https://www2.census.gov/programs-surveys/popest/datasets/2020-2024/cities/totals/sub-est2024.csv",
    "grf.zip": "https://nces.ed.gov/programs/edge/data/GRF26.zip",
}
MAIN = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
LEAST = 0.002


def fetch(doc):
    CACHE.mkdir(mode=0o700, parents=True, exist_ok=True)
    path = CACHE / doc
    if not path.exists():
        request = urllib.request.Request(DOCS[doc], headers={"User-Agent": "civic-data-client/1.0"})
        with urllib.request.urlopen(request, timeout=180) as response:
            path.write_bytes(response.read())
    return path


def cities():
    parts = defaultdict(Counter)
    with fetch("cities.csv").open(encoding="latin-1", newline="") as f:
        for r in csv.DictReader(f):
            if r["SUMLEV"] == "157" and r["PLACE"] != "99990":
                parts[r["STATE"] + r["PLACE"]][r["STATE"] + r["COUNTY"]] = int(r["POPESTIMATE2022"])
    return parts


def schools():
    value, kind = {}, {}
    with fetch("homes.dat").open(encoding="ascii") as f:
        for line in f:
            area, amount = line.split("|")[:2]
            if area[:9] == "1500000US" and amount.isdigit():
                value[area[9:]] = int(amount)
            elif area[:9] in ("9500000US", "9600000US", "9700000US"):
                kind[area[9:]] = area[:3]
    with zipfile.ZipFile(fetch("grf.zip")) as z:
        book = io.BytesIO(z.read(next(n for n in z.namelist() if n.endswith("_lea_blkgrp.xlsx"))))
    rows, land, rest = [], Counter(), b""
    with zipfile.ZipFile(book) as x:
        shared = ["".join(t.text or "" for t in i.iter(MAIN + "t")) for i in ElementTree.fromstring(x.read("xl/sharedStrings.xml")).iter(MAIN + "si")]
        with x.open("xl/worksheets/sheet1.xml") as f:
            while block := f.read(1 << 20):
                *found, rest = (rest + block).split(b"</row>")
                for row in found:
                    cells = {c: shared[int(v)] if b't="s"' in about else v.decode() for c, about, v in re.findall(rb'<c r="([A-Z]+)\d+"([^>]*)><v>([^<]*)</v>', row)}
                    if cells.get(b"C", "").isdigit():
                        rows.append((cells[b"A"], cells[b"C"], float(cells.get(b"E") or 0)))
    # Where one district runs the lower grades and another the high schools, both cover the same land.
    for district, block, area in rows:
        land[kind.get(district), block] += area
    homes, plain = defaultdict(Counter), defaultdict(Counter)
    for district, block, area in rows:
        whole = land[kind.get(district), block]
        homes[district][block[:5]] += value.get(block, 0) * area / whole if whole else 0
        plain[district][block[:5]] += area
    return {d: homes[d] if sum(homes[d].values()) else plain[d] for d in plain}


def main():
    rows = []
    for path in sorted(HERE.glob("??.csv")):
        with path.open(encoding="utf-8", newline="") as f:
            rows += csv.DictReader(f)
    county, parts = {r["geoid"]: r["id"] for r in rows if r["kind"] == "county"}, {"city": cities(), "school": schools()}
    n = 0
    with (HERE / "county-shares.tsv").open("w", encoding="utf-8", newline="") as f:
        writer = csv.writer(f, delimiter="\t", lineterminator="\n")
        writer.writerow(["place", "county", "share"])
        for r in sorted(rows, key=lambda r: r["id"]):
            shares = parts.get(r["kind"], {}).get(r["geoid"]) or {}
            whole = sum(shares.values())
            split = [(county[c], v / whole) for c, v in shares.items() if c in county and v / whole > LEAST] if whole else []
            if len(split) > 1:
                n += 1
                writer.writerows([r["id"], c, f"{s:.4f}"] for c, s in sorted(split, key=lambda x: -x[1]))
    print(n, "places in more than one county")


if __name__ == "__main__":
    main()
