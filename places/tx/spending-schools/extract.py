"""Makes figures.csv.gz from the Texas Education Agency's summarized financial file.
Run: python3 -I extract.py. proof.json says which district number is which place."""
import csv
import gzip
import hashlib
import io
import json
import re
import tempfile
import urllib.request
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
MAIN = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
FIELDS = ["place", "measure", "category", "period_type", "period", "value", "status", "through", "doc"]


def column(cell):
    number = 0
    for letter in re.match("[A-Z]+", cell).group():
        number = number * 26 + ord(letter) - 64
    return number


def table(book):
    """Each district and year, by the heading of the column. Every cell holds its own text or number."""
    heads = None
    with zipfile.ZipFile(book) as archive, archive.open("xl/worksheets/sheet1.xml") as sheet:
        for _, row in ET.iterparse(sheet):
            if row.tag != MAIN + "row":
                continue
            cells = {}
            for cell in row:
                value = cell.find(MAIN + "v")
                cells[column(cell.get("r"))] = value.text if value is not None else "".join(t.text or "" for t in cell.iter(MAIN + "t"))
            row.clear()
            if heads is None:
                heads = cells
            else:
                yield {heads[k]: v for k, v in cells.items()}


def main():
    proof = json.loads((HERE / "proof.json").read_text(encoding="utf-8"))
    paper = next(d for d in proof["documents"] if d["id"] == "summary")
    spec = proof["replay"]
    with urllib.request.urlopen(paper["url"], timeout=300) as answer:
        data = answer.read()
    if hashlib.sha256(data).hexdigest() != paper["sha256"]:
        raise SystemExit("The state's file has changed since this was made.")
    lines = []
    with tempfile.TemporaryFile() as book:
        book.write(data)
        for row in table(book):
            place = spec["places"].get(row[spec["id_column"]])
            if place:
                for target, name in spec["columns"].items():
                    measure, _, category = target.partition("/")
                    lines.append([place, measure, category, "fiscal_year", "FY" + row["YEAR"], str(int(row[name])), "final", "", "summary"])
    lines.sort()
    text = io.StringIO()
    writer = csv.writer(text, lineterminator="\n")
    writer.writerow(FIELDS)
    writer.writerows(lines)
    (HERE / "figures.csv.gz").write_bytes(gzip.compress(text.getvalue().encode(), 9, mtime=0))


if __name__ == "__main__":
    main()
