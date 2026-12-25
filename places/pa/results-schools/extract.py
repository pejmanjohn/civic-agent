"""Make figures.csv from the state's own files.

    python3 -I extract.py

It downloads the documents listed in proof.json, checks their fingerprints, and reads each table the way "replay"
in proof.json describes. For a new year, add the new file and its "replay" there, then run this again.

"places" in proof.json joins the state's district number (AUN) to our address. The federal school directory
(https://nces.ed.gov/ccd/files.asp) prints the AUN after "PA-" in ST_LEAID, beside LEAID, which is nces_id in our registry.
Steel Valley and Steelton-Highspire have no nces_id there. Their names and counties settled it.
"""
import csv
import hashlib
import io
import json
import re
import urllib.request
import zipfile
from concurrent.futures import ThreadPoolExecutor
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path
from xml.etree import ElementTree

HERE = Path(__file__).resolve().parent
X = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
R = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"
DECIMALS = {"graduation": 2}
# Another official file contradicts these. source.json says so in "leaves_out".
LEFT_OUT = {("pa/schools/chester-upland", "2017-18"), ("pa/schools/sharon-city", "2016-17")}


def download(doc):
    ask = urllib.request.Request(doc["url"], headers={"User-Agent": "civic-data-client/1.0"})
    with urllib.request.urlopen(ask, timeout=120) as answer:
        data = answer.read()
    if hashlib.sha256(data).hexdigest() != doc["sha256"]:
        raise SystemExit(f"{doc['id']} has changed since proof.json was written.")
    return zipfile.ZipFile(io.BytesIO(data))


def table(book, sheet, header_row):
    """The rows of one sheet, by column name. A column without a name keeps its letter."""
    strings = ["".join(t.text or "" for t in item.iter(X + "t"))
               for item in ElementTree.parse(book.open("xl/sharedStrings.xml")).getroot()]
    links = {r.get("Id"): r.get("Target") for r in ElementTree.parse(book.open("xl/_rels/workbook.xml.rels")).getroot()}
    where = {s.get("name"): links[s.get(R + "id")] for s in ElementTree.parse(book.open("xl/workbook.xml")).iter(X + "sheet")}
    names = {}
    for _, row in ElementTree.iterparse(book.open("xl/" + where[sheet].removeprefix("/xl/"))):
        if row.tag != X + "row":
            continue
        cells = {}
        for cell in row.iter(X + "c"):
            value = cell.findtext(X + "v")
            if value is None:
                value = "".join(t.text or "" for t in cell.iter(X + "t"))
            elif cell.get("t") == "s":
                value = strings[int(value)]
            cells[re.sub(r"\d", "", cell.get("r"))] = value.strip()
        number = int(row.get("r"))
        row.clear()
        if number == header_row:
            names = {letter: " ".join(value.split()) for letter, value in cells.items() if value}
        elif number > header_row:
            yield {names.get(letter, letter): value for letter, value in cells.items()}


def figures(specs, book):
    """Every table that reads the same sheet, in one pass."""
    first = specs[0]
    for row in table(book, first["sheet"], first["header_row"]):
        for spec in specs:
            if any(row.get(k) != v for k, v in spec.get("where", {}).items()):
                continue
            place = spec["places"].get(row.get(spec["id_column"], ""))
            if not place or (place, spec["period"]) in LEFT_OUT:
                continue
            for measure, column in spec["columns"].items():
                printed = row.get(column, "")
                if printed in ("", "*"):
                    continue
                value = (Decimal(printed) * spec.get("times", 1)).quantize(Decimal(1).scaleb(-DECIMALS.get(measure, 0)), ROUND_HALF_UP)
                yield [place, measure, "", "school_year", spec["period"], f"{value:f}", "final", "", spec["doc"]]


def main():
    proof = json.loads((HERE / "proof.json").read_text(encoding="utf-8"))
    with ThreadPoolExecutor(2) as pool:
        books = dict(zip([d["id"] for d in proof["documents"]], pool.map(download, proof["documents"])))
    sheets = {}
    for spec in proof["replay"]:
        sheets.setdefault((spec["doc"], spec["sheet"]), []).append(spec)
    rows = sorted(row for (doc, _), specs in sheets.items() for row in figures(specs, books[doc]))
    with open(HERE / "figures.csv", "w", encoding="utf-8", newline="") as stream:
        out = csv.writer(stream, lineterminator="\n")
        out.writerow(["place", "measure", "category", "period_type", "period", "value", "status", "through", "doc"])
        out.writerows(rows)
    print(f"{len(rows):,} figures")


if __name__ == "__main__":
    main()
