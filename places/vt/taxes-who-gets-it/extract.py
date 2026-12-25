"""Rebuild figures.csv: the tax rates that homes in each Vermont town, city and village paid, by who gets the money.

The state lists some taxes on rows of their own, below the town. Those that the town itself charges on all of it, or on all of it
outside its village, belong to the town's rate. They are named in proof.json, under "replay", and so is which place each code is."""
import csv
import hashlib
import io
import json
import re
import urllib.request
import zipfile
from decimal import Decimal
from pathlib import Path
from xml.etree import ElementTree

HERE = Path(__file__).resolve().parent
PROOF = json.loads((HERE / "proof.json").read_text(encoding="utf-8"))
NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"


def rows(data):
    """The rows of the workbook's one sheet, by the names in its second row."""
    book = zipfile.ZipFile(io.BytesIO(data))
    words = ["".join(t.text or "" for t in item.iter(NS + "t")) for item in ElementTree.fromstring(book.read("xl/sharedStrings.xml"))]
    names = {}
    for row in ElementTree.fromstring(book.read("xl/worksheets/sheet1.xml")).iter(NS + "row"):
        cells = {}
        for cell in row:
            value = cell.find(NS + "v")
            if value is not None:
                cells[re.sub(r"\d", "", cell.get("r"))] = words[int(value.text)] if cell.get("t") == "s" else value.text
        if row.get("r") == "2":
            names = {column: " ".join(name.split()) for column, name in cells.items()}
        elif names:
            yield {name: cells.get(column, "") for column, name in names.items()}


def main():
    document = PROOF["documents"][0]
    request = urllib.request.Request(document["url"], headers={"User-Agent": "civic-data-client/1.0"})
    with urllib.request.urlopen(request, timeout=60) as response:
        data = response.read()
    if hashlib.sha256(data).hexdigest() != document["sha256"]:
        raise SystemExit("The state has changed the file. Look at what is new before you use it.")
    table, rates = list(rows(data)), {}
    for block in PROOF["replay"]:
        for row in table:
            place = block["places"].get(row["Town Code"])
            if not place or any(row[k] != v for k, v in block.get("where", {}).items()):
                continue
            for target, column in block["columns"].items():
                category = target.partition("/")[2]
                if "categories" in block:
                    category = block["categories"].get(row[block["category_column"]].strip())
                if category and row[column]:
                    # The workbook holds 0.9145 as 0.91450000000000009.
                    rates[place, category] = rates.get((place, category), 0) + Decimal(row[column]).quantize(Decimal("0.0001"))
    with (HERE / "figures.csv").open("w", encoding="utf-8", newline="") as f:
        writer = csv.writer(f, lineterminator="\n")
        writer.writerow("place,measure,category,period_type,period,value,status,through,doc".split(","))
        for (place, category), rate in sorted(rates.items()):
            writer.writerow([place, "rate", category, "tax_year", block["period"], f"{rate:f}", "final", "", document["id"]])


if __name__ == "__main__":
    main()
