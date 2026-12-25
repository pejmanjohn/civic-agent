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
        for measure, title in spec["columns"].items():
            if measure == "rate" and theirs in spec.get("rate_varies_in", []):
                continue
            key = place, measure, spec["period"], spec["doc"]
            into[key] = into.get(key, 0) + number(row.get(column[title], "0"))


def main():
    used = {s["doc"] for s in PROOF["replay"]} | {c["doc"] for c in PROOF["checks"] if c["measure"] == "rate" and "cell" in c}
    documents = [d for d in PROOF["documents"] if d["id"] in used]
    with ThreadPoolExecutor(3) as pool:
        sheets = dict(zip([d["id"] for d in documents], map(cells, pool.map(download, documents))))
    figures = {}
    for spec in PROOF["replay"]:
        replay(spec, sheets[spec["doc"]], figures)
    known = {key[:3] for key in figures}
    for one in PROOF["checks"]:      # A rate that only the state's city table gives.
        if one["doc"] in sheets and (one["place"], one["measure"], one["period"]) not in known:
            letter, line = re.fullmatch(r"([A-Z]+)(\d+)", one["cell"]).groups()
            figures[one["place"], one["measure"], one["period"], one["doc"]] = number(sheets[one["doc"]][int(line)][letter])
    with (HERE / "figures.csv").open("w", newline="") as f:
        table = csv.writer(f, lineterminator="\n")
        table.writerow("place measure category period_type period value status through doc".split())
        for (place, measure, period, doc), value in sorted(figures.items()):
            value = value.quantize(Decimal("0.01")) if MEASURES[measure]["unit"] == "usd" else value
            text = f"{value:f}"
            table.writerow([place, measure, "", "tax_year", period, text.rstrip("0").rstrip(".") if "." in text else text, "final", "", doc])


if __name__ == "__main__":
    main()
