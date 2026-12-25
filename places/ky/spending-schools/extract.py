"""Make figures.csv from the state's own files.

    python3 extract.py                                 downloads the files in proof.json and writes figures.csv
    python3 extract.py --match ../../../registry       a new year: matches the state's district numbers to our addresses

"replay" in proof.json says which sheet, row and column each number comes from. For a new year, add its document
and its blocks there, then run --match. The totals and single checks in proof.json aren't written here.
"""
import csv
import hashlib
import io
import json
import re
import sys
import urllib.request
import zipfile
from concurrent.futures import ThreadPoolExecutor
from decimal import Decimal
from pathlib import Path
from xml.etree import ElementTree

HERE = Path(__file__).resolve().parent
X = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
R = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"


def download(doc):
    ask = urllib.request.Request(doc["url"], headers={"User-Agent": "civic-data-client/1.0"})
    with urllib.request.urlopen(ask, timeout=60) as answer:
        data = answer.read()
    if hashlib.sha256(data).hexdigest() != doc["sha256"]:
        raise SystemExit(f"{doc['id']} has changed since proof.json was written.")
    return zipfile.ZipFile(io.BytesIO(data))


def table(book, sheet, header_row):
    """The rows of one sheet, by column name."""
    strings = ["".join(t.text or "" for t in item.iter(X + "t"))
               for item in ElementTree.fromstring(book.read("xl/sharedStrings.xml")).iter(X + "si")]
    files = {r.get("Id"): r.get("Target") for r in ElementTree.fromstring(book.read("xl/_rels/workbook.xml.rels"))}
    name, = [files[s.get(R + "id")] for s in ElementTree.fromstring(book.read("xl/workbook.xml")).iter(X + "sheet") if s.get("name") == sheet]
    header = None
    for row in ElementTree.fromstring(book.read("xl/" + name)).iter(X + "row"):
        cells = {}
        for cell in row.iter(X + "c"):
            value = cell.findtext(X + "v")
            if value is not None:
                cells[re.sub(r"\d", "", cell.get("r"))] = strings[int(value)] if cell.get("t") == "s" else value
        if int(row.get("r")) == header_row:
            header = {letter: " ".join(text.split()) for letter, text in cells.items()}
        elif header:
            yield {title: cells.get(letter, "").strip() for letter, title in header.items()}


def number(text):
    """A cell as a plain number, or None when it is blank or hidden. Excel keeps 78.82 as 78.819999999999993."""
    text = text.replace("$", "").replace(",", "")
    return format(Decimal(format(float(text), ".12g")), "f") if re.fullmatch(r"-?\d+(\.\d+)?", text) else None


def read(spec, book):
    """Each matched row: its address, the row, and its numbers by measure."""
    for row in table(book, spec["sheet"], spec["header_row"]):
        place = spec["places"].get(row[spec["id_column"]])
        if place and all(row[k] == v for k, v in spec.get("where", {}).items()):
            found = {target: number(row[column]) for target, column in spec["columns"].items()}
            yield place, row, {target: value for target, value in found.items() if value is not None}


def match(proof, registry, state, code):
    """Join the state's numbers to ours: the federal directory prints both the state's number and the federal one."""
    with open(registry / f"{state}.csv", encoding="utf-8", newline="") as stream:
        ours = {r["nces_id"]: r["id"] for r in csv.DictReader(stream) if r["nces_id"]}
    book = download(next(d for d in proof["documents"] if d["id"] == "federal-directory"))
    name, = [n for n in book.namelist() if n.endswith(".csv")]
    with io.TextIOWrapper(book.open(name), encoding="latin-1", newline="") as stream:
        return {code(r["ST_LEAID"]): ours[r["LEAID"]] for r in csv.DictReader(stream) if r["ST"] == state.upper() and r["LEAID"] in ours}


def check(spec, row, numbers):
    """The file's own arithmetic. The 2023 spending sheet fails this, so proof.json doesn't read it."""
    for measure in ("spent", "revenue"):
        parts = [Decimal(v) for k, v in numbers.items() if k.startswith(measure + "/")]
        if parts:
            assert abs(sum(parts) - Decimal(numbers[measure])) <= len(parts), (spec["period"], row["District"], measure)


def main():
    proof = json.loads((HERE / "proof.json").read_text(encoding="utf-8"))
    documents = {doc["id"]: doc for doc in proof["documents"]}
    names = sorted({spec["doc"] for spec in proof["replay"]})
    with ThreadPoolExecutor(2) as pool:
        books = dict(zip(names, pool.map(lambda n: download(documents[n]), names)))
    if sys.argv[1:2] == ["--match"]:
        # "KY-001001000" is county 001, district 001. The state's files print "001 Adair County".
        address = match(proof, Path(sys.argv[2]), "ky", lambda theirs: theirs[6:9])
        for spec in proof["replay"]:
            if "Audited" in spec["where"]:
                rows = table(books[spec["doc"]], spec["sheet"], spec["header_row"])
                spec["places"] = {r["District"]: address[r["District"][:3]] for r in rows if r["District"][:3] in address}
        (HERE / "proof.json").write_text(json.dumps(proof, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    found = []
    for spec in proof["replay"]:
        for place, row, numbers in read(spec, books[spec["doc"]]):
            check(spec, row, numbers)
            for target, value in numbers.items():
                measure, _, category = target.partition("/")
                found.append([place, measure, category, "fiscal_year", spec["period"], value, "final", "", spec["doc"]])
    found.sort(key=lambda r: (r[0], r[1], r[4], r[2]))
    with open(HERE / "figures.csv", "w", encoding="utf-8", newline="") as stream:
        out = csv.writer(stream, lineterminator="\n")
        out.writerow("place,measure,category,period_type,period,value,status,through,doc".split(","))
        out.writerows(found)
    print(f"{len(found):,} figures for {len({r[0] for r in found}):,} places")


if __name__ == "__main__":
    main()
