"""Makes figures.csv from the State Auditor's 2023 town finances spreadsheet.

proof.json says which row is which town (by county and town name), and which column is which measure.
notes.json says which towns' figures the Auditor could not verify or review. Those are marked provisional.
"""
import csv
import io
import json
import re
import urllib.request
import xml.etree.ElementTree as ET
import zipfile

NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
REL = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"


def sheet_rows(data, wanted):
    book = zipfile.ZipFile(io.BytesIO(data))
    strings = ["".join(t.text or "" for t in s.iter(NS + "t")) for s in ET.fromstring(book.read("xl/sharedStrings.xml"))]
    targets = {r.get("Id"): r.get("Target") for r in ET.fromstring(book.read("xl/_rels/workbook.xml.rels"))}
    target = next(targets[s.get(REL)] for s in ET.fromstring(book.read("xl/workbook.xml")).iter(NS + "sheet") if s.get("name") == wanted)
    names = None
    for row in ET.fromstring(book.read("xl/" + target)).iter(NS + "row"):
        cells = {}
        for c in row:
            v = c.find(NS + "v")
            if v is not None:
                cells[re.match("[A-Z]+", c.get("r"))[0]] = strings[int(v.text)] if c.get("t") == "s" else v.text
        if names is None:
            names = {k: " ".join(v.split()) for k, v in cells.items()}
        else:
            yield {names[k]: v for k, v in cells.items() if k in names}


proof = json.load(open("proof.json", encoding="utf-8"))
unsure = {(n["place"], n["measure"]) for n in json.load(open("notes.json", encoding="utf-8"))}
tables = {t["where"]["CountyName"]: t for t in proof["replay"]}
url = next(d["url"] for d in proof["documents"] if d["id"] == "towns-2023")
with urllib.request.urlopen(url, timeout=120) as answer:
    data = answer.read()

out = []
for row in sheet_rows(data, "Governmental Funds"):
    if not row.get("Town Name"):     # Empty rows at the end of the sheet.
        continue
    table = tables[row["CountyName"]]
    place = table["places"].get(row["Town Name"])
    if not place:
        continue
    for target, column in table["columns"].items():
        measure, _, category = target.partition("/")
        if row.get(column, "") != "":
            status = "provisional" if (place, measure) in unsure else "final"
            out.append([place, measure, category, "calendar_year", table["period"], row[column], status, "", "towns-2023"])

with open("figures.csv", "w", encoding="utf-8", newline="") as f:
    w = csv.writer(f, lineterminator="\n")
    w.writerow("place,measure,category,period_type,period,value,status,through,doc".split(","))
    w.writerows(sorted(out, key=lambda r: r[:3]))
