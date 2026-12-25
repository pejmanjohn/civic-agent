"""Make figures.csv from the State Controller's workbook. proof.json says which sheet, column and name is which place."""
import hashlib, io, json, re, urllib.request, zipfile
from collections import defaultdict
from decimal import Decimal
from pathlib import Path
from xml.etree import ElementTree

HERE = Path(__file__).resolve().parent
NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
RID = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"


def read(book):
    strings = ["".join(t.text or "" for t in si.iter(NS + "t"))
               for si in ElementTree.fromstring(book.read("xl/sharedStrings.xml")).iter(NS + "si")]
    links = {r.get("Id"): r.get("Target").lstrip("/") for r in ElementTree.fromstring(book.read("xl/_rels/workbook.xml.rels"))}

    def sheet(name):
        target = next(links[s.get(RID)] for s in ElementTree.fromstring(book.read("xl/workbook.xml")).iter(NS + "sheet") if s.get("name") == name)
        head = None
        for row in ElementTree.fromstring(book.read(target if target.startswith("xl/") else "xl/" + target)).iter(NS + "row"):
            cells = {}
            for c in row:
                v = c.find(NS + "v")
                if v is not None:
                    cells[re.match("[A-Z]+", c.get("r")).group()] = strings[int(v.text)] if c.get("t") == "s" else v.text
            if head is None:
                head = cells
            else:
                yield {head[k]: v for k, v in cells.items() if k in head}
    return sheet


def number(row, start):
    value = next((v for k, v in row.items() if k.startswith(start)), "NULL")
    return Decimal(0) if value == "NULL" else Decimal(value)


def main():
    proof = json.loads((HERE / "proof.json").read_text())
    document = proof["documents"][0]
    data = urllib.request.urlopen(document["url"], timeout=300).read()
    if hashlib.sha256(data).hexdigest() != document["sha256"]:
        raise SystemExit("The workbook has changed since proof.json was written.")
    sheet = read(zipfile.ZipFile(io.BytesIO(data)))
    totals = defaultdict(Decimal)
    broken = set()
    for spec in proof["replay"]:
        for row in sheet(spec["sheet"]):
            if any(row.get(k) != v for k, v in spec.get("where", {}).items()):
                continue
            place = spec["places"].get(row.get(spec["id_column"], "").strip())
            value = row.get(spec["columns"]["voter_approved"], "NULL")
            if place and value != "NULL":
                totals[place, row["Fiscal Year"]] += Decimal(value)
    # A line where the state's homeowner share is over $100,000 and over 40% of the main bill cannot be right.
    # That place's year is left out.
    for spec in proof["replay"]:
        for row in sheet(spec["sheet"] + "_SUB"):
            if any(row.get(k) != v for k, v in spec.get("where", {}).items()):
                continue
            place = spec["places"].get(row.get(spec["id_column"], "").strip())
            share = number(row, "Homeowners")
            if place and share > 100000 and share > number(row, "Secured_Amount") * Decimal("0.4"):
                broken.add((place, row["Fiscal Year"]))
    for key in sorted(broken):
        print("left out", *key)
        totals.pop(key, None)
    with open(HERE / "figures.csv", "w", newline="") as out:
        out.write("place,measure,category,period_type,period,value,status,through,doc\n")
        for (place, year), value in sorted(totals.items()):
            out.write(f"{place},voter_approved,,fiscal_year,FY{year},{value.normalize():f},final,,sco\n")


main()
