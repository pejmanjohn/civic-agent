"""Ohio District Profile Report, FY2026. Run python3 -I extract.py, in this folder.

The places in proof.json pair each six-digit IRN with a district. The pairs were joined once through
the NCES district file for 2025-26, where ST_LEAID is "OH-" and the IRN.
"""
import csv
import hashlib
import io
import json
import re
import urllib.request
import xml.etree.ElementTree as ET
import zipfile
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path

HERE = Path(__file__).resolve().parent
NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
COLUMNS = {"students": "Enrolled ADM FY26", "teacher_pay": "Classroom Teachers' Average Salary FY26",
           "per_student": "Total Operating Expenditure Per Pupil FY26"}

proof = json.loads((HERE / "proof.json").read_text())
doc = proof["documents"][0]
places = proof["replay"]["places"]
request = urllib.request.Request(doc["url"], headers={"User-Agent": "civic-data-client/1.0"})
data = urllib.request.urlopen(request).read()
assert hashlib.sha256(data).hexdigest() == doc["sha256"], "The file has changed."

book = zipfile.ZipFile(io.BytesIO(data))
strings = ["".join(t.text or "" for t in item.iter(NS + "t"))
           for item in ET.fromstring(book.read("xl/sharedStrings.xml"))]
names = [s.get("name") for s in ET.fromstring(book.read("xl/workbook.xml")).iter(NS + "sheet")]


def rows(name):
    sheet = ET.fromstring(book.read(f"xl/worksheets/sheet{names.index(name) + 1}.xml"))
    for row in sheet.iter(NS + "row"):
        cells = {}
        for cell in row.findall(NS + "c"):
            value = cell.find(NS + "v")
            if value is not None:
                column = re.sub(r"\d", "", cell.get("r"))
                cells[column] = strings[int(value.text)] if cell.get("t") == "s" else value.text
        yield cells


def number(text):
    return Decimal(text).quantize(Decimal("0.01"), ROUND_HALF_UP)


figures = []
table = rows("District Data")
header = {title: column for column, title in next(table).items()}
seen = set()
for row in table:
    irn = row[header["IRN"]]
    assert re.fullmatch(r"\d{6}", irn) and irn not in seen
    seen.add(irn)
    for measure, title in COLUMNS.items():
        value = row.get(header[title], "#N/A")
        if value != "#N/A":
            figures.append((places[irn], measure, number(value)))
assert seen == set(places)

# The same file's statewide sheet is listed as its own document, as the district table does not hold it.
# The statewide sheet's enrollment is an average district, so it is left out.
statewide = {row.get("A"): row.get("B") for row in rows("Statewide Data")}
for measure in ("teacher_pay", "per_student"):
    figures.append(("oh", measure, number(statewide[COLUMNS[measure]])))
with open(HERE / "figures.csv", "w", newline="") as out:
    writer = csv.writer(out, lineterminator="\n")
    writer.writerow("place,measure,category,period_type,period,value,status,through,doc".split(","))
    for place, measure, value in sorted(figures):
        source = proof["documents"][1 if place == "oh" else 0]["id"]
        writer.writerow((place, measure, "", "fiscal_year", "FY2026", value, "final", "", source))
print(len(figures), "figures,", len({f[0] for f in figures}), "places")
