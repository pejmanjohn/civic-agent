"""Makes figures.csv.gz from the State Comptroller's yearly workbooks. proof.json says which code is which place."""
import csv
import gzip
import io
import json
import re
import urllib.request
import xml.etree.ElementTree as ET
import zipfile
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation

MAIN = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
LINK = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"
# The comptroller's school tax file, and the county's own total, put these at about half.
CONTRADICTED = {("ny/granby-town", "2025"), ("ny/nichols-town", "2024"), ("ny/nichols-town", "2025"), ("ny/nichols-town", "2026")}
UNSURE = {"full_value", "rate"}
# From PERIOD_END in each place's yearly filings, and FYE in the comptroller's list of filing deadlines:
# wwe1.osc.state.ny.us/localgov/findata and wwe1.osc.state.ny.us/localgov/afr-filing-deadlines
USUAL = {"County": "12-31", "Town": "12-31", "City": "12-31", "Village": "05-31"}
UNUSUAL = {
    "02-28": """baldwinsville churchville cornwall-on-hudson deposit fort-ann freeport great-neck-plaza hammondsport
        head-of-the-harbor hewlett-bay-park homer kensington lindenhurst newark-valley northport old-field phoenix
        russell-gardens saddle-rock sherburne south-corning thomaston washingtonville weedsport windsor woodsburgh""",
    "03-31": "alexander batavia hornell salamanca utica",
    "05-31": "olean",
    "06-30": "amsterdam auburn buffalo corning long-beach new-york rochester syracuse watertown white-plains yonkers",
    "07-31": "bloomingburg east-hampton lackawanna lake-placid monticello owego rensselaer shoreham woodridge",
    "12-31": """airmont camillus cobleskill harrison islandia kiryas-joel middleburgh montebello new-hempstead ossining
        schoharie sloatsburg south-blooming-grove""",
}
CLOSES = {"ny/" + name: day for day, names in UNUSUAL.items() for name in names.split()}
LAST_MAY = {"ny/bloomingburg": 2022, "ny/kiryas-joel": 2021, "ny/middleburgh": 2021, "ny/schoharie": 2020}


def closes(place, kind, year):
    day = "05-31" if int(year) <= LAST_MAY.get(place, 0) else CLOSES.get(place, USUAL[kind])
    return f"{year}-{day}"


def sheets(data):
    book = zipfile.ZipFile(io.BytesIO(data))
    words = ["".join(t.text or "" for t in item.iter(MAIN + "t")) for item in ET.fromstring(book.read("xl/sharedStrings.xml"))]
    files = {r.get("Id"): r.get("Target") for r in ET.fromstring(book.read("xl/_rels/workbook.xml.rels"))}
    found = {}
    for sheet in ET.fromstring(book.read("xl/workbook.xml")).iter(MAIN + "sheet"):
        rows = {}
        for row in ET.fromstring(book.read("xl/" + files[sheet.get(LINK)].replace("/xl/", ""))).iter(MAIN + "row"):
            cells = {}
            for cell in row.iter(MAIN + "c"):
                value = cell.find(MAIN + "v")
                if value is not None and value.text is not None:
                    text = words[int(value.text)] if cell.get("t") == "s" else value.text
                    cells[re.match("[A-Z]+", cell.get("r"))[0]] = text
            rows[int(row.get("r"))] = cells
        found[sheet.get("name").strip()] = rows
    return found


def number(text, places):
    try:
        value = Decimal(text).quantize(Decimal(1).scaleb(-places), ROUND_HALF_UP)
    except InvalidOperation:
        return None
    return f"{value.normalize() + 0:f}"


def main():
    with open("proof.json", encoding="utf-8") as file:
        proof = json.load(file)
    address = {d["id"]: d["url"] for d in proof["documents"]}
    read, out = {}, []
    for table in proof["replay"]:
        if table["doc"] not in read:
            ask = urllib.request.Request(address[table["doc"]], headers={"User-Agent": "civic-data-client/1.0"})
            with urllib.request.urlopen(ask, timeout=60) as answer:
                read[table["doc"]] = sheets(answer.read())
        rows = read[table["doc"]][table["sheet"]]
        letters = {" ".join(text.split()): letter for letter, text in rows[table["header_row"]].items()}
        for at, cells in rows.items():
            place = table["places"].get(cells.get(letters[table["id_column"]], "").strip())
            if at <= table["header_row"] or not place:
                continue
            for target, heading in table["columns"].items():
                measure, _, category = target.partition("/")
                value = number(cells.get(letters[heading], ""), 4 if measure == "rate" else 2)
                if value is None or measure in UNSURE and (place, table["period"]) in CONTRADICTED:
                    continue
                out.append((place, measure, category, "tax_year", table["period"], value, "final", closes(place, table["sheet"], table["period"]), table["doc"]))
    out.sort(key=lambda r: (r[0], r[1], r[2], r[4]))
    text = io.StringIO(newline="")
    writer = csv.writer(text, lineterminator="\n")
    writer.writerow("place,measure,category,period_type,period,value,status,through,doc".split(","))
    writer.writerows(out)
    with open("figures.csv.gz", "wb") as file, gzip.GzipFile(filename="", mode="wb", fileobj=file, mtime=0) as packed:
        packed.write(text.getvalue().encode("utf-8"))


if __name__ == "__main__":
    main()
