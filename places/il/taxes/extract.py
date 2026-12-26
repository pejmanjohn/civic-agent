"""Makes figures.csv again from the official workbooks. proof.json says which rows belong to which government."""
import csv
import hashlib
import io
import json
import re
import urllib.request
import zipfile
from concurrent.futures import ThreadPoolExecutor
from decimal import Decimal
from pathlib import Path
from xml.etree import ElementTree

HERE = Path(__file__).resolve().parent
PROOF = json.loads((HERE / "proof.json").read_text())
MEASURES = json.loads((HERE / "source.json").read_text())["measures"]


def download(document):
    request = urllib.request.Request(document["url"], headers={"User-Agent": "civic-data-client/1.0"})
    for tries_left in (2, 1, 0):      # The states' sites sometimes drop a connection.
        try:
            with urllib.request.urlopen(request, timeout=30) as response:
                data = response.read()
            break
        except OSError:
            if not tries_left:
                raise
    if hashlib.sha256(data).hexdigest() != document["sha256"]:
        raise ValueError(f"{document['id']} changed. Compare the new file before using it.")
    return data


def cells(data):
    """The first sheet, as {row number: {column letter: text}}."""
    with zipfile.ZipFile(io.BytesIO(data)) as book:
        words = ["".join(t.text or "" for t in item.iter() if t.tag.endswith("}t"))
                 for item in ElementTree.fromstring(book.read("xl/sharedStrings.xml"))]
        sheet = ElementTree.fromstring(book.read("xl/worksheets/sheet1.xml"))
    found = {}
    for row in sheet.iter("{http://schemas.openxmlformats.org/spreadsheetml/2006/main}row"):
        line = found[int(row.get("r"))] = {}
        for cell in row:
            value = cell.findtext("{*}v")
            if value is not None:
                line[re.sub(r"\d", "", cell.get("r"))] = words[int(value)] if cell.get("t") == "s" else value
    return found


def number(text):
    """A spreadsheet keeps 0.07418 as 7.4179999999999996E-2."""
    return Decimal(repr(round(float(text), 6)))


def replay(spec, sheet, into):
    names = {k: " ".join(v.split()) for k, v in sheet[spec.get("header_row", 1)].items()}
    column = {v: k for k, v in names.items()}
    for line, row in sheet.items():
        theirs = row.get(column[spec["id_column"]], "").strip()
        place = spec["places"].get(theirs)
        if line <= spec.get("header_row", 1) or not place:
            continue
        if any(row.get(column[k], "").strip() != v for k, v in spec.get("where", {}).items()):
            continue
        if "categories" in spec and row.get(column[spec["category_column"]], "").strip() not in spec["categories"]:
            continue
        for measure, title in spec["columns"].items():
            key = place, measure, spec["period"], spec["doc"]
            into[key] = into.get(key, 0) + number(row.get(column[title], "0"))


def small_areas(specs, sheets):
    """Rates with a tax in them that only a small area pays. Oak Lawn's had one of $1,234 in all, and it added 0.012 to everybody's rate."""
    for spec in specs:
        if spec["columns"] != {"rate": "Rate"} or "categories" in spec:
            continue
        ours = {row.get("B", "").strip(): row for row in sheets[spec["doc"]].values() if row.get("B", "").strip() in spec["places"]}
        for row in sheets[spec["doc"].replace("rates", "funds")].values():
            whole = ours.get(row.get("C", "").strip())
            if whole and row.get("E") == "Special Service Area" and float(row.get("G") or 0) and float(row["K"]) / float(row["G"]) * 100 < .9 * float(whole["E"]):
                yield f"{row['B']}, {spec['period']}: ${float(row['K']):,.0f}"


def main():
    used = {s["doc"] for s in PROOF["replay"]} | {c["doc"] for c in PROOF["checks"] if c["measure"] == "rate" and "cell" in c}
    documents = [d for d in PROOF["documents"] if d["id"] in used]
    with ThreadPoolExecutor(3) as pool:
        sheets = dict(zip([d["id"] for d in documents], map(cells, pool.map(download, documents))))
    figures = {}
    for spec in PROOF["replay"]:
        replay(spec, sheets[spec["doc"]], figures)
    small = list(small_areas(PROOF["replay"], sheets))
    if small:
        raise SystemExit("These rates have a tax in them that only a small area pays: " + "; ".join(small))
    known = {key[:3] for key in figures}
    for one in PROOF["checks"]:      # A rate that only the state's city table gives.
        if one["doc"] in sheets and (one["place"], one["measure"], one["period"]) not in known:
            letter, line = re.fullmatch(r"([A-Z]+)(\d+)", one["cell"]).groups()
            figures[one["place"], one["measure"], one["period"], one["doc"]] = number(sheets[one["doc"]][int(line)][letter])
    # What corrections.csv took out stays out, as long as the state's file still has the same number.
    with (HERE / "corrections.csv").open(newline="") as f:
        gone = {(r["place"], r["measure"], r["period"], r["was"]) for r in csv.DictReader(f) if not r["now"]}
    with (HERE / "figures.csv").open("w", newline="") as f:
        table = csv.writer(f, lineterminator="\n")
        table.writerow("place measure category period_type period value status through doc".split())
        for (place, measure, period, doc), value in sorted(figures.items()):
            value = value.quantize(Decimal("0.01")) if MEASURES[measure]["unit"] == "usd" else value
            text = f"{value:f}"
            text = text.rstrip("0").rstrip(".") if "." in text else text
            if (place, measure, period, text) not in gone:
                table.writerow([place, measure, "", "tax_year", period, text, "final", "", doc])


if __name__ == "__main__":
    main()
