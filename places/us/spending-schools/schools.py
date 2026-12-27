"""Shared readers for the three national school extracts. Run extract.py [cache-directory]."""
import csv
import gzip
import hashlib
import io
import itertools
import json
import re
import sys
import tempfile
import urllib.request
import xml.etree.ElementTree as ET
import zipfile
from collections import Counter
from pathlib import Path

HERE = Path(sys.argv[0]).resolve().parent
CACHE = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(tempfile.gettempdir()) / "school-releases"
CACHE.mkdir(exist_ok=True, parents=True)
DOCS = []
PLACES = {}
PARENTS = {}
SINGLE = {}
STATES = {}


def file(key, url):
    path = CACHE / key
    if not path.exists():
        request = urllib.request.Request(url, headers={"User-Agent": "civic-data-client/1.0"})
        with urllib.request.urlopen(request, timeout=180) as response:
            data = response.read()
        if not data:
            raise ValueError(url)
        path.write_bytes(data)
    with path.open("rb") as stream:
        h = hashlib.sha256()
        for chunk in iter(lambda: stream.read(1 << 20), b""):
            h.update(chunk)
        digest = h.hexdigest()
    DOCS.append(dict(id=key, url=url, sha256=digest))
    return path


def sheet(path, n=1):
    with zipfile.ZipFile(path) as book:
        strings = ["".join(t.text or "" for t in item.iterfind(".//{*}t"))
                   for item in ET.fromstring(book.read("xl/sharedStrings.xml"))]
        with book.open(f"xl/worksheets/sheet{n}.xml") as data:
            for _, row in ET.iterparse(data):
                if not row.tag.endswith("}row"):
                    continue
                values = {}
                for cell in row:
                    value = cell.findtext("{http://schemas.openxmlformats.org/spreadsheetml/2006/main}v")
                    if value is not None:
                        key = cell.get("r").rstrip("0123456789")
                        values[key] = strings[int(value)] if cell.get("t") == "s" else value
                yield int(row.get("r")), values
                row.clear()


# Edgartown and Oak Bluffs, Massachusetts. In every table of the Census Bureau's survey each of them has the other one's federal number, and with
# it the other one's students. The money follows the name. The Department of Education's directory and the state have the numbers right.
CROSSED = {"2504650": "2509090", "2509090": "2504650"}


def registry():
    pids = {}
    for path in sorted((HERE.parents[2] / "registry").glob("??.csv")):
        with path.open() as stream:
            for row in csv.DictReader(stream):
                place = row["id"]
                if row["kind"] in ("state", "country"):
                    STATES[row["name"]] = place
                if row["census_id"]:
                    pids[row["census_id"]] = place
                if row["kind"] == "school" and row["nces_id"]:
                    PLACES[row["nces_id"]] = (place, "")
    return pids


def districts():
    pids = registry()
    units = file("units26.zip", "https://www2.census.gov/programs-surveys/gus/datasets/2026/gov_units_2026.zip")
    with zipfile.ZipFile(units) as z:
        rows = sheet(io.BytesIO(z.read("Govt_Units_2026_Final.xlsx")), 4)
        assert next(rows)[1]["S"] == "PARENT_CENSUS_ID_PID6"
        for _, row in rows:
            if row.get("S") in pids:
                name = row["B"].strip().title().replace(" Isd", " ISD")
                name = name.replace("Co Spl Schs Oper By Co Supt", "County Special Schools")
                terms = {"Co": "County", "Sch": "School", "Schs": "Schools", "Dist": "District",
                         "Spl": "Special", "Supt": "Superintendent", "Of": "of", "(Reaa)": ""}
                name = " ".join(terms.get(word, word) for word in name.split()).strip()
                PARENTS[row["A"]] = (pids[row["S"]], name)
    counts = Counter(place for place, _ in PARENTS.values())
    for pid, (place, name) in PARENTS.items():
        if "/" in place and counts[place] == 1:
            SINGLE[place] = name
            PARENTS[pid] = (place, "")
    table = file("tab24", CENSUS + "elsec24t.xlsx")
    rows = sheet(table)
    head = next(rows)[1]
    assert (head["B"], head["J"]) == ("PID6", "NCESID")
    for i, row in rows:
        pid, lea = row["B"], CROSSED.get(row.get("J", ""), row.get("J", ""))
        if pid in PARENTS and re.fullmatch(r"\d{7}", lea):
            # A district that a state has taken over is on the Bureau's list under the state, and has an address of its own here.
            PARENTS[pid] = PLACES.setdefault(lea, PARENTS[pid])
        if pid in pids or pid in PARENTS:
            yield i, row, PARENTS.get(pid) or (pids[pid], "")


CENSUS = "https://www2.census.gov/programs-surveys/school-finances/tables/2024/secondary-education-finance/"
NCES = "https://nces.ed.gov/ccd/"
HEADER = "place,measure,category,period_type,period,value,status,through,doc"


def write(name, data):
    (HERE / name).write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n")


def save(source, figures, totals, checks, replay=None, moved=()):
    assert len(totals) >= 2 and len(checks) >= 10
    assert len({d["id"] for d in DOCS}) == len(DOCS)
    for measure in source["measures"].values():
        measure["topic"] = "schools"
    write("source.json", {**source, "license": "public record", "retrieved": "2026-12-24"})
    proof = dict(documents=DOCS, totals=totals, checks=checks)
    if replay:
        proof["replay"] = replay
    write("proof.json", proof)
    figures.sort()
    notes = {}
    previous = None
    for place, measure, category, _, period, value, status, _, doc in figures:
        assert (place, measure, category, period) != previous
        previous = (place, measure, category, period)
        if measure == "estimated_share":    # Its category is the name of an amount, not of a school system.
            continue
        system = category or SINGLE.get(place)
        if system:
            key = place, category
            priority = (period, measure in ("students", "current"), measure == "federal")
            if key not in notes or priority > notes[key][0]:
                note = f"The Census Bureau lists {system} under this government. These figures cover that school system alone."
                notes[key] = priority, dict(place=place, measure=measure, category=category, period=period,
                                           kind="other", note=note)
    if notes or moved:
        write("notes.json", [note for _, note in notes.values()] + list(moved))
    def csv_text(rows):
        stream = io.StringIO()
        stream.write(HEADER + "\n")
        csv.writer(stream, lineterminator="\n").writerows(rows)
        return stream.getvalue().encode()
    if len(figures) < 50000:
        (HERE / "figures.csv").write_bytes(csv_text(figures))
    else:
        folder = HERE / "figures"
        folder.mkdir(exist_ok=True)
        for state, rows in itertools.groupby(figures, key=lambda row: row[0][:2]):
            with gzip.GzipFile(folder / f"{state}.csv.gz", "wb", mtime=0) as stream:
                stream.write(csv_text(rows))
    print(len(figures), "figures,", len({row[0] for row in figures}), "places,", len(notes), "dependent systems")
