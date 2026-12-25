"""Makes figures.csv and notes.json from the two Wisconsin Department of Revenue workbooks.
Which row is which government is listed under "replay" in proof.json. Run: python3 -I extract.py"""
import csv
import io
import json
import re
import urllib.request
import xml.etree.ElementTree as ET
import zipfile
from decimal import Decimal
from pathlib import Path

HERE = Path(__file__).resolve().parent
NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
REL = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"


def workbook(url):
    request = urllib.request.Request(url, headers={"User-Agent": "civic-data-client/1.0"})
    with urllib.request.urlopen(request, timeout=120) as answer:
        z = zipfile.ZipFile(io.BytesIO(answer.read()))
    shared = ["".join(t.text or "" for t in s.iter(NS + "t")) for s in ET.fromstring(z.read("xl/sharedStrings.xml")).findall(NS + "si")]
    targets = {r.get("Id"): r.get("Target").lstrip("/") for r in ET.fromstring(z.read("xl/_rels/workbook.xml.rels"))}
    sheets = {}
    for sheet in ET.fromstring(z.read("xl/workbook.xml")).iter(NS + "sheet"):
        target = targets[sheet.get(REL)]
        names, rows = {}, []
        for row in ET.fromstring(z.read(target if target.startswith("xl/") else "xl/" + target)).iter(NS + "row"):
            cells = {}
            for c in row:
                v = c.find(NS + "v")
                if v is not None:
                    cells[re.sub(r"\d", "", c.get("r"))] = shared[int(v.text)] if c.get("t") == "s" else v.text
            if not names:
                names = {k: " ".join(v.split()) for k, v in cells.items()}
            elif cells:
                rows.append({names[k]: v for k, v in cells.items() if k in names})
        sheets[sheet.get("name")] = rows
    return sheets


def main():
    proof = json.loads((HERE / "proof.json").read_text(encoding="utf-8"))
    urls = {d["id"]: d["url"] for d in proof["documents"]}
    books = {doc: workbook(urls[doc]) for doc in sorted({s["doc"] for s in proof["replay"]})}
    figures, notes = [], []
    for spec in proof["replay"]:
        for row in books[spec["doc"]][spec["sheet"]]:
            if any(row.get(k) != v for k, v in spec.get("where", {}).items()):
                continue
            place = spec["places"].get(row.get(spec["id_column"], ""))
            if not place:
                continue
            for target, column in spec["columns"].items():
                measure, _, category = target.partition("/")
                said = row.get(column, "")
                if said == "" or (category and Decimal(said) == 0):
                    continue
                value = format(Decimal(said).normalize(), "f")
                figures.append([place, measure, category, "calendar_year", spec["period"], value, "provisional", "", spec["doc"]])
                if value.startswith("-"):
                    notes.append({"place": place, "measure": measure, "category": category, "period": spec["period"],
                                  "kind": "as_filed", "note": "Below zero in the state's file. It is shown as printed."})
    for place, text in (("clay-banks-town", "Most of it, $2.2 million, is filed as refunds, gifts and other."),
                        ("jackson-town-burnett-county", "Fire, $2.7 million, and road upkeep, $2.1 million, are the largest lines."),
                        ("park-falls", "Parks and recreation, $8.8 million, and debt payments, $4.9 million, are the largest lines."),
                        ("true-town", "The 2024 workbook prints this town's name as 1. It is matched by its code, 54-040.")):
        notes.append({"place": "wi/" + place, "measure": "spent", "category": "", "period": "2024", "kind": "other", "note": text})
    figures.sort(key=lambda r: (r[0], r[4], r[1], r[2]))
    with open(HERE / "figures.csv", "w", encoding="utf-8", newline="") as out:
        writer = csv.writer(out, lineterminator="\n")
        writer.writerow("place,measure,category,period_type,period,value,status,through,doc".split(","))
        writer.writerows(figures)
    (HERE / "notes.json").write_text(json.dumps(notes, indent=1) + "\n", encoding="utf-8")
    print(len(figures), "figures,", len({r[0] for r in figures}), "places,", len(notes), "notes")


if __name__ == "__main__":
    main()
