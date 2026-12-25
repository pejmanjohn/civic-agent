"""Makes figures.csv again from the Comptroller's five workbooks, which proof.json lists. Run it inside this folder: python3 -I extract.py"""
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
DOCUMENTS = json.loads((HERE / "proof.json").read_text())["documents"]
COLUMNS = {"TOTALTAXRATE": "", "M&ORATE": "Maintenance and operations", "I&SRATE": "Debt payments"}


def download(document):
    request = urllib.request.Request(document["url"], headers={"User-Agent": "civic-data-client/1.0"})
    with urllib.request.urlopen(request, timeout=60) as response:
        data = response.read()
    if hashlib.sha256(data).hexdigest() != document["sha256"]:
        raise SystemExit(f"{document['id']} changed. Compare the new file before using it.")
    return data


def rows(data):
    """The first sheet, which has one row for each city: {column letter: text}."""
    with zipfile.ZipFile(io.BytesIO(data)) as book:
        words = ["".join(t.text or "" for t in item.iter() if t.tag.endswith("}t"))
                 for item in ElementTree.fromstring(book.read("xl/sharedStrings.xml"))]
        sheet = ElementTree.fromstring(book.read("xl/worksheets/sheet1.xml"))
    for row in (e for e in sheet.iter() if e.tag.endswith("}row")):
        found = {}
        for cell in row:
            text = "".join(t.text or "" for t in cell.iter() if t.tag.endswith(("}v", "}t")))
            found[re.sub(r"\d", "", cell.get("r"))] = words[int(text)] if cell.get("t") == "s" else text
        yield found


def rates(document, data):
    """Marfa's three rates. The county's number is there because another city could have the same name."""
    year = document["id"].removeprefix("city-")
    sheet = list(rows(data))
    heads = {text.upper().replace(" ", ""): letter for letter, text in sheet[2].items()}
    city, = [r for r in sheet if r.get("F") == "Marfa" and r.get("C") == "189"]
    if year not in sheet[1]["A"] or city.get("G") or city["H"].upper() != "WORKING":
        raise SystemExit(f"{document['id']}: check the year, a split rate and the version.")
    found = {ours: Decimal(repr(float(city[heads[theirs]]))) for theirs, ours in COLUMNS.items()}
    if found[""] != sum(value for name, value in found.items() if name):
        raise SystemExit(f"{document['id']}: the two parts don't add up to the total.")
    return [["tx/marfa", "rate", name, "tax_year", year, value, "provisional", "", document["id"]] for name, value in found.items()]


with ThreadPoolExecutor(3) as pool:
    books = list(pool.map(download, DOCUMENTS))
with (HERE / "figures.csv").open("w", newline="") as file:
    out = csv.writer(file, lineterminator="\n")
    out.writerow("place measure category period_type period value status through doc".split())
    for document, data in zip(DOCUMENTS, books):
        out.writerows(rates(document, data))
