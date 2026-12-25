"""Makes figures.csv from three workbooks of the Ohio Department of Education and Workforce.

Run: python3 -I extract.py
proof.json holds the addresses, the fingerprints and which district each state number (IRN) is.
"""
import csv
import hashlib
import io
import json
import re
import urllib.request
import xml.etree.ElementTree as ET
import zipfile
from decimal import Decimal
from pathlib import Path

HERE = Path(__file__).resolve().parent
MAIN = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
LINK = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"
PROOF = json.loads((HERE / "proof.json").read_text(encoding="utf-8"))
DOCS = {d["id"]: d for d in PROOF["documents"]}
PLACES = PROOF["replay"][0]["places"]

PAYMENTS = (("payments-2025", "2024-25"), ("payments-2026", "2025-26"))
TARGETS = (("FY25", "FY2025"), ("FY27", "FY2027"))
RIDERS = (("[a] School Bus (Type 1 and 2) Riders", ""),
          ("[a1] Public Riders", "Public school students"),
          ("[a2] Non-Public Riders", "Private school students"),
          ("[a3] Community/STEM School Riders", "Community (charter) and STEM school students"))
BUSES = "[f] Assigned School Buses"
# The payment report says 0 buses and the target workbook says 3, for 548 riders. Neither can be right, so it is left out.
DISPUTED = {("050120", "2025-26")}


def download(name):
    request = urllib.request.Request(DOCS[name]["url"], headers={"User-Agent": "civic-data-client/1.0"})
    with urllib.request.urlopen(request, timeout=120) as answer:
        data = answer.read()
    if hashlib.sha256(data).hexdigest() != DOCS[name]["sha256"]:
        raise SystemExit(f"{name} has changed since it was read")
    return zipfile.ZipFile(io.BytesIO(data))


def sheet(book, wanted):
    """The rows of one sheet, each as {column letter: text}."""
    shared = ["".join(t.text or "" for t in s.iter(MAIN + "t")) for s in ET.fromstring(book.read("xl/sharedStrings.xml"))]
    files = {r.get("Id"): r.get("Target") for r in ET.fromstring(book.read("xl/_rels/workbook.xml.rels"))}
    path = next(files[s.get(LINK)] for s in ET.fromstring(book.read("xl/workbook.xml")).iter(MAIN + "sheet") if s.get("name") == wanted)
    path = path.lstrip("/") if path.startswith("/") else "xl/" + path
    for row in ET.fromstring(book.read(path)).iter(MAIN + "row"):
        cells = {}
        for c in row:
            v = c.find(MAIN + "v")
            if v is not None:
                cells[re.sub(r"\d", "", c.get("r"))] = shared[int(v.text)] if c.get("t") == "s" else v.text
        yield cells


def main():
    rows = []
    for doc, year in PAYMENTS:
        table = list(sheet(download(doc), "Transportation"))
        letter = {name: k for k, name in table[0].items()}
        for r in table[1:]:
            if r["A"] not in PLACES:
                continue
            for heading, category in RIDERS:
                rows.append((PLACES[r["A"]], "riders", category, "school_year", year, r[letter[heading]], "final", doc))
            if (r["A"], year) not in DISPUTED:
                rows.append((PLACES[r["A"]], "buses", "", "school_year", year, r[letter[BUSES]], "final", doc))
    book = download("targets")
    for name, year in TARGETS:
        for r in sheet(book, name):
            if r.get("A") in PLACES:
                rows.append((PLACES[r["A"]], "target", "", "fiscal_year", year, str(round(Decimal(r["J"]), 2)), "final", "targets"))
    with open(HERE / "figures.csv", "w", encoding="utf-8", newline="") as out:
        write = csv.writer(out, lineterminator="\n")
        write.writerow("place,measure,category,period_type,period,value,status,through,doc".split(","))
        for place, measure, category, kind, period, value, status, doc in sorted(rows):
            write.writerow((place, measure, category, kind, period, value, status, "", doc))


if __name__ == "__main__":
    main()
