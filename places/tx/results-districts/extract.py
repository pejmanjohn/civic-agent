"""Rebuild figures.csv with python3 -I extract.py.

Reads the first sheet of the Texas Education Agency's ratings spreadsheet. Rows with an empty Campus Number are
districts. "places" in proof.json says which state district number is which place here. The pairs came from joining
ST_LEAID to LEAID in the NCES district list for 2025-26 (ccd_lea_029_2526_w_1a_072926.zip), and LEAID to our nces_id.
A "." means the state gave no score. Those rows are left out.
"""
import csv
import hashlib
import io
import json
import re
import urllib.request
import zipfile
from pathlib import Path
from xml.etree.ElementTree import iterparse

HERE = Path(__file__).resolve().parent
MAIN = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
proof = json.loads((HERE / "proof.json").read_text(encoding="utf-8"))
document, = proof["documents"]
PLACES = proof["replay"][0]["places"]
YEARS = {spec["period"]: spec["columns"]["score"] for spec in proof["replay"]}

request = urllib.request.Request(document["url"], headers={"User-Agent": "civic-data-client/1.0"})
with urllib.request.urlopen(request, timeout=120) as answer:
    data = answer.read()
assert hashlib.sha256(data).hexdigest() == document["sha256"], "The official file has changed. Read it again."
book = zipfile.ZipFile(io.BytesIO(data))
strings = []
for _, item in iterparse(book.open("xl/sharedStrings.xml")):
    if item.tag == MAIN + "si":
        strings.append("".join(t.text or "" for t in item.iter(MAIN + "t")))
        item.clear()


def rows():
    for _, row in iterparse(book.open("xl/worksheets/sheet1.xml")):
        if row.tag == MAIN + "row":
            found = {}
            for cell in row:
                value = cell.findtext(MAIN + "v")
                if value is not None:
                    found[re.sub(r"\d", "", cell.get("r"))] = strings[int(value)] if cell.get("t") == "s" else value
            row.clear()
            yield found


table = rows()
names = next(table)
out, seen = [], set()
for cells in table:
    row = {name: cells.get(letter, "").strip() for letter, name in names.items()}
    if row["Campus Number"] or row["District Number"] not in PLACES:
        continue
    assert row["District Number"] not in seen
    seen.add(row["District Number"])
    for period, column in YEARS.items():
        score, rating = row[column], row[column.replace("Score", "Rating")]
        if score == ".":
            assert rating.startswith("Not Rated")
            continue
        value = int(score)
        assert rating == ("A" if value >= 90 else "B" if value >= 80 else "C" if value >= 70 else "D" if value >= 60 else "F")
        out.append([PLACES[row["District Number"]], "score", "", "school_year", period, value, "final", "", document["id"]])
assert seen == PLACES.keys()
with open(HERE / "figures.csv", "w", encoding="utf-8", newline="") as stream:
    writer = csv.writer(stream, lineterminator="\n")
    writer.writerow("place,measure,category,period_type,period,value,status,through,doc".split(","))
    writer.writerows(sorted(out))
