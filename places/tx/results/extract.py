"""Make figures.csv from the state's own files.

    python3 extract.py                                 downloads the files in proof.json and writes figures.csv
    python3 extract.py --match ../../../registry       a new year: matches the state's district numbers to our addresses

The state numbers its districts its own way. The federal directory lists the state's number beside the federal one,
and our registry has the federal one. --match joins the two and writes "replay" in proof.json.
The documents, totals and single checks in proof.json were copied by hand. This script doesn't write them.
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
from pathlib import Path
from xml.etree import ElementTree

HERE = Path(__file__).resolve().parent
X = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
COLUMNS = {"graduation": "DIST_ALLR_GRAD", "dropout": "DIST_ALLR_DROP", "class": "DIST_ALLD"}
# The four ways a class can end. Together they are the whole class.
ENDINGS = ["DIST_ALLN_GRAD", "DIST_ALLN_CONT", "DIST_ALLN_TXCHSE", "DIST_ALLN_DROP"]
FEDERAL = {"CALC_FOR_STATE_ACCT": "No"}    # "Yes" rows leave out more students, for the state's own grades
# Copied by hand from the state's report, page 103 of the file, table 22: class, graduation rate, dropout rate.
# They have their own measures: they count charter schools, and "replay" compares whole tables.
STATE = {2021: ("388,517", "90.0", "5.8"), 2022: ("396,228", "89.7", "6.4"), 2023: ("403,301", "90.3", "6.3"),
         2024: ("405,019", "90.7", "5.8"), 2025: ("426,137", "91.2", "5.9")}


def download(doc):
    ask = urllib.request.Request(doc["url"], headers={"User-Agent": "civic-data-client/1.0"})
    with urllib.request.urlopen(ask, timeout=60) as answer:
        data = answer.read()
    if hashlib.sha256(data).hexdigest() != doc["sha256"]:
        raise SystemExit(f"{doc['id']} has changed since proof.json was written.")
    return zipfile.ZipFile(io.BytesIO(data))


def table(book, sheet):
    """The rows of one sheet, by column name."""
    strings = []
    for _, item in ElementTree.iterparse(book.open("xl/sharedStrings.xml")):
        if item.tag == X + "si":
            strings.append("".join(t.text or "" for t in item.iter(X + "t")))
            item.clear()
    names = [s.get("name") for s in ElementTree.parse(book.open("xl/workbook.xml")).iter(X + "sheet")]
    header = None
    for _, row in ElementTree.iterparse(book.open(f"xl/worksheets/sheet{names.index(sheet) + 1}.xml")):
        if row.tag != X + "row":
            continue
        cells = {}
        for cell in row.iter(X + "c"):
            value = cell.findtext(X + "v")
            if value is None:
                value = "".join(t.text or "" for t in cell.iter(X + "t"))
            cells[re.sub(r"\d", "", cell.get("r"))] = strings[int(value)] if cell.get("t") == "s" else value
        row.clear()
        if header is None:
            header = cells
        else:
            yield {name: cells.get(letter, "") for letter, name in header.items()}


def period(year):
    return f"{year - 1}-{year % 100}"


def match(documents, registry):
    """Which of our addresses each of the state's district numbers belongs to."""
    with open(registry / "tx.csv", encoding="utf-8", newline="") as stream:
        ours = {r["nces_id"]: r["id"] for r in csv.DictReader(stream) if r["nces_id"]}
    book = download(documents["federal-directory"])
    name, = [n for n in book.namelist() if n.endswith(".csv")]
    with io.TextIOWrapper(book.open(name), encoding="latin-1", newline="") as stream:
        address = {r["ST_LEAID"].removeprefix("TX-"): ours[r["LEAID"]] for r in csv.DictReader(stream)
                   if r["ST"] == "TX" and r["LEAID"] in ours}
    replay = []
    for year in STATE:
        rows = list(table(download(documents[f"class-{year}"]), f"Comp_{year}_4yr"))
        number = next(name for name in rows[0] if name.upper() == "DISTRICT")    # 2024 has it in small letters
        places = {r[number]: address[r[number]] for r in rows if r[number] in address}
        replay.append({"doc": f"class-{year}", "sheet": f"Comp_{year}_4yr", "where": FEDERAL, "id_column": number,
                       "matches": "nces_id", "period": period(year), "columns": COLUMNS, "places": dict(sorted(places.items()))})
    return replay


def figures(documents, replay):
    for year, printed in STATE.items():
        for measure, value in zip(("texas_class", "texas_graduation", "texas_dropout"), printed):
            yield ["tx", measure, "", "school_year", period(year), value.replace(",", ""), "final", "", "report-2025"]
    with ThreadPoolExecutor(3) as pool:
        books = list(pool.map(download, [documents[spec["doc"]] for spec in replay]))
    for spec, book in zip(replay, books):
        for row in table(book, spec["sheet"]):
            place = spec["places"].get(row[spec["id_column"]])
            if not place or any(row[k] != v for k, v in spec["where"].items()):
                continue
            printed = {m: row[c].replace(",", "") for m, c in spec["columns"].items()}
            if printed["class"] == "-1":    # hidden by the state: too few students
                assert set(printed.values()) == {"-1"}, place
                continue
            size, ends = int(printed["class"]), [int(row[c].replace(",", "")) for c in ENDINGS]
            assert sum(ends) == size, place
            for rate, count in ((printed["graduation"], ends[0]), (printed["dropout"], ends[3])):
                assert abs(100 * count / size - float(rate)) < 0.051, (place, rate)
            for measure, value in printed.items():
                yield [place, measure, "", "school_year", spec["period"], value, "final", "", spec["doc"]]


def main():
    proof = json.loads((HERE / "proof.json").read_text(encoding="utf-8"))
    documents = {doc["id"]: doc for doc in proof["documents"]}
    if sys.argv[1:2] == ["--match"]:
        proof["replay"] = match(documents, Path(sys.argv[2]))
        (HERE / "proof.json").write_text(json.dumps(proof, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    rows = sorted(figures(documents, proof["replay"]), key=lambda r: (r[0], r[1], r[4]))
    with open(HERE / "figures.csv", "w", encoding="utf-8", newline="") as stream:
        out = csv.writer(stream, lineterminator="\n")
        out.writerow("place,measure,category,period_type,period,value,status,through,doc".split(","))
        out.writerows(rows)
    print(f"{len(rows):,} figures for {len({r[0] for r in rows}):,} places")


if __name__ == "__main__":
    main()
