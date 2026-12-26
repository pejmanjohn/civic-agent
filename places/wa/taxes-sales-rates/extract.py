"""Fetch the official tables again and write figures.csv. proof.json says how to read each one, and which code is which place."""
import csv
import io
import json
import re
import urllib.request
import zipfile
from decimal import Decimal
from pathlib import Path
from xml.etree import ElementTree

HERE = Path(__file__).resolve().parent
NS = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
RELATION = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"


def fetch(url):
    request = urllib.request.Request(url, headers={"User-Agent": "civic-data-client/1.0"})
    with urllib.request.urlopen(request, timeout=90) as answer:
        return answer.read()


def sheet(data, name):
    with zipfile.ZipFile(io.BytesIO(data)) as book:
        shared = []
        if "xl/sharedStrings.xml" in book.namelist():
            shared = ["".join(t.text or "" for t in si.iterfind(".//m:t", NS)) for si in ElementTree.fromstring(book.read("xl/sharedStrings.xml"))]
        links = {r.get("Id"): r.get("Target") for r in ElementTree.fromstring(book.read("xl/_rels/workbook.xml.rels"))}
        target = next(links[s.get(RELATION)] for s in ElementTree.fromstring(book.read("xl/workbook.xml")).iterfind(".//m:sheet", NS) if s.get("name") == name)
        for row in ElementTree.fromstring(book.read("xl/" + target.lstrip("/").removeprefix("xl/"))).iterfind(".//m:row", NS):
            cells = {}
            for c in row.iterfind("m:c", NS):
                value, inline = c.find("m:v", NS), "".join(t.text or "" for t in c.iterfind(".//m:is//m:t", NS))
                said = inline or (value.text if value is not None else "") or ""
                cells[re.sub(r"\d", "", c.get("r"))] = shared[int(said)] if c.get("t") == "s" and said else said
            yield int(row.get("r")), cells


def table(data, spec):
    if spec.get("sheet"):
        names = {}
        for number, cells in sheet(data, spec["sheet"]):
            if number == spec.get("header_row", 1):
                names = {k: " ".join(v.split()) for k, v in cells.items()}
            elif names:
                yield {names[k]: v for k, v in cells.items() if k in names}
    elif spec.get("fixed"):
        for line in data.decode("utf-8", "replace").splitlines():
            yield {k: line[a - 1:b].strip() for k, (a, b) in spec["fixed"].items()}
    else:
        yield from csv.DictReader(io.StringIO(data.decode("utf-8-sig")))


def left_out(files, specs, rows):
    """Rates that the list has for places outside a county's cities, and we don't show. They depend on the transit area, and we had only the lower one."""
    for spec in specs:
        for row in table(files[spec["doc"]], spec):
            county = re.search(r"([A-Z][\w ]*) County Unincorp", str(row.get("Location name", "")))
            if county:
                place = f"wa/{county[1].lower().replace(' ', '-')}-county"
                rate = said(row[next(iter(spec["columns"].values()))], spec)
                if rate not in {value[0] for key, value in rows.items() if key[0] == place and key[4] == spec["period"]}:
                    yield f"{row['Location name']}: {rate}% in {spec['period']}"


def said(cell, spec):
    text = str(cell).strip().rstrip("*")
    value = Decimal(text.rstrip("%")) * (1 if "%" in text else Decimal(str(spec["times"])))
    return format(value.quantize(Decimal("0.000001")).normalize(), "f")


def main():
    proof = json.loads((HERE / "proof.json").read_text(encoding="utf-8"))
    files, rows = {d["id"]: fetch(d["url"]) for d in proof["documents"]}, {}
    for spec in proof["replay"]:
        (target, column), = spec["columns"].items()
        measure, _, part = target.partition("/")
        for row in table(files[spec["doc"]], spec):
            place = spec["places"].get(str(row.get(spec["id_column"], "")).strip())
            if place and re.search(r"\d", str(row.get(column, ""))):
                rows[place, measure, part, "quarter", spec["period"]] = (said(row[column], spec), "final", "", spec["doc"])
    missing = sorted(set(left_out(files, proof["replay"], rows)))
    if missing:
        raise SystemExit("The list has rates outside the cities that proof.json doesn't read: " + "; ".join(missing))
    with (HERE / "figures.csv").open("w", encoding="utf-8", newline="") as stream:
        out = csv.writer(stream, lineterminator="\n")
        out.writerow("place,measure,category,period_type,period,value,status,through,doc".split(","))
        out.writerows([*k, *v] for k, v in sorted(rows.items()))


if __name__ == "__main__":
    main()
