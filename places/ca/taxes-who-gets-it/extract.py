"""Rebuild the figures: who ends up with California's property tax, by county.

    python3 -I extract.py [folder with the downloads] [folder to write to]

The State Controller's workbook has the basic 1% tax and the voter-approved debt of every body. Most of what it lists for the school
fund (ERAF) is then paid to cities and counties, in place of a car fee the state took. The Controller's city and county files say how much.
San Francisco's own report is a PDF, so this needs pdftotext. Los Angeles and Sacramento counties publish a split of their own, which
counts the school fund another way, so theirs is printed as they have it.
"""
import csv
import html
import json
import re
import subprocess
import sys
import urllib.request
import zipfile
from collections import Counter
from pathlib import Path
from xml.etree import ElementTree

HERE = Path(__file__).resolve().parent
CACHE = Path(sys.argv[1]) if len(sys.argv) > 1 else HERE / ".downloads"
OUT = Path(sys.argv[2]) if len(sys.argv) > 2 else HERE
PROOF = json.loads((HERE / "proof.json").read_text(encoding="utf-8"))
URLS = {d["id"]: d["url"] for d in PROOF["documents"]}
YEAR, TAX_YEAR = "2025", "2024"
# Development areas get so much here that the table would hide who ends up with it: most of that money moves on to schools and the county.
MOST_FOR_DEVELOPMENT = 0.15
UNSETTLED = {
    "Del Norte": "its car fee money is six times as much from one year to the next",
    "Kings": "its car fee money is filed as zero",
    "Mono": "the school fund hands back unused money, and no state file says how much",
    "Napa": "the school fund hands back unused money, and no state file says how much",
    "Plumas": "its voter-approved debt is eleven times as much from one year to the next",
    "San Mateo": "the school fund hands back about 7% of all the tax, and its own page counts it with the county",
    "Los Angeles": "its own page has the split, read below",
    "Sacramento": "its own page has the split, read below",
    "Kern": "its own page counts what the school fund pays to cities and the county as the schools' money",
    "Contra Costa": "its own page counts what the school fund pays to cities and the county as the schools' money",
    "Placer": "its own page counts what the school fund pays to cities and the county as the schools' money",
    "Orange": "its own page counts what the school fund pays to cities and the county as the schools' money",
    "Sierra": "its one city's car fee money is eight times as much from one year to the next",
}

LOS_ANGELES = {"Unincorporated Areas - County": "County", "Incorporated Areas - Cities": "City or town", "School Districts": "Schools",
               "Special Districts": "Special districts and city development areas", "Redevelopment Agencies": "Special districts and city development areas"}
SACRAMENTO = {"Schools": "Schools", "Incorporated Cities": "City or town", "County General Fund": "County"}


def place(name):
    return "ca/san-francisco" if name == "San Francisco" else f"ca/{name.lower().replace(' ', '-')}-county"


def fetch(doc):
    CACHE.mkdir(parents=True, exist_ok=True)
    path = CACHE / doc
    if not path.exists():
        request = urllib.request.Request(URLS[doc], headers={"User-Agent": "civic-data-client/1.0"})
        with urllib.request.urlopen(request, timeout=180) as response:
            path.write_bytes(response.read())
    return path


def money(text):
    return 0 if text in (None, "", "NULL") else round(float(text))


def sheet(doc, name):
    """Rows of a sheet as {column letters: text}."""
    main = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
    with zipfile.ZipFile(fetch(doc)) as z:
        number = re.findall(r'<sheet [^>]*name="([^"]*)"', z.read("xl/workbook.xml").decode()).index(name) + 1
        shared = ["".join(t.text or "" for t in item.iter(main + "t")) for item in ElementTree.fromstring(z.read("xl/sharedStrings.xml")).iter(main + "si")]
        for row in z.read(f"xl/worksheets/sheet{number}.xml").split(b"</row>"):
            yield {column.decode(): shared[int(value)] if b't="s"' in about else html.unescape(value.decode())
                   for column, about, value in re.findall(rb'<c r="([A-Z]+)\d+"([^>]*)>(?:<f[^>]*>[^<]*</f>|<f[^>]*/>)?<v>([^<]*)</v>', row)}


def columns(first, last):
    number = lambda letters: sum((ord(c) - 64) * 26 ** i for i, c in enumerate(reversed(letters)))
    letters = lambda n: (letters((n - 1) // 26) if n > 26 else "") + chr(65 + (n - 1) % 26)
    return [letters(n) for n in range(number(first), number(last) + 1)]


def car_fee(doc, county):
    """What the cities or the county of each county get in place of the car fee."""
    paid = Counter()
    with fetch(doc).open(encoding="utf-8", newline="") as f:
        for row in csv.DictReader(f):
            paid[row[county]] += money(row.get("value") or row.get("values"))
    return paid


def san_francisco_returned():
    """What the school fund handed back to San Francisco, in the first column of its Controller's table: last year's actual."""
    text = subprocess.run(["pdftotext", "-layout", str(fetch("sf-six-month")), "-"], check=True, capture_output=True).stdout.decode("utf-8", "replace")
    return round(float(re.search(r"^ *Excess ERAF +([\d.]+)", text, re.M)[1]) * 1_000_000)


def splits():
    colleges = Counter()
    for r in sheet("workbook", "LG_SCHOOL_DIST_PROP_TAX"):
        if r.get("C") == YEAR and r.get("E") == "Community College":
            colleges[r["A"]] += money(r.get("K"))
    cities, counties = car_fee("car-fee-cities", "county"), car_fee("car-fee-counties", "entity_name")
    for r in sheet("workbook", "LG_PROP_TAX_ALLOC_TOT"):
        name = r.get("A")
        if r.get("C") != YEAR:
            continue
        if name in UNSETTLED:
            print(f"left out: {name}, {UNSETTLED[name]}")
            continue
        add = lambda *names: sum(money(r.get(c)) for c in names)
        back = san_francisco_returned() if name == "San Francisco" else 0
        development = add("AN", *columns("BN", "BQ"))
        parts = {
            "Schools": add("AR", "AW", *columns("BR", "BU")) - colleges[name] - cities[name] - counties[name] - back,
            "Community college": colleges[name],
            "County": add("G", "L", "Q", "V", "AA", "AF", *columns("BB", "BI")) + counties[name],
            "City or town": add("AJ", *columns("BJ", "BM")) + cities[name] + back,
            "Special districts and city development areas" if development else "Special districts": add("AV", *columns("BV", "BY")) + development,
        }
        # The parts have to add up to the two totals the Controller prints: the 1% tax, and the voter-approved taxes.
        whole = add("BA", *columns("BZ", "CC"))
        if abs(sum(parts.values()) - whole) > 5:
            raise ValueError(f"{name}: the parts make {sum(parts.values()):,}, and the Controller prints {whole:,}")
        if development > MOST_FOR_DEVELOPMENT * whole:
            print(f"left out: {name}, development areas get {development / whole:.1%}")
            continue
        yield place(name), {k: v for k, v in parts.items() if v}


def los_angeles():
    """Its Auditor-Controller's two tables for the bills of 2026: the 1% tax and the voter-approved debt."""
    text = re.sub(r"(?s)<(script|style).*?</\1>", " ", fetch("los-angeles").read_text(encoding="utf-8", errors="replace"))
    text = re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", text)))
    parts = Counter()
    for kind in ("1% Property Tax Revenue", "Debt Service Tax Revenue"):
        table = text.split(f"FY 2026-2027 {kind} Allocation Summary", 1)[1].split(" FY 20", 1)[0].split("Allocation Chart", 1)[1]
        found = {name: money(re.search(name + r" Total Secured Levy.*?Total Levy ([\d,]+)", table)[1].replace(",", "")) for name in LOS_ANGELES}
        printed = money(re.search(r"Overall Total Total Secured Levy.*?Total Levy ([\d,]+)", table)[1].replace(",", ""))
        if abs(sum(found.values()) - printed) > 5:
            raise ValueError(f"Los Angeles: the parts make {sum(found.values()):,}, and the county prints {printed:,}")
        for name, value in found.items():
            parts[LOS_ANGELES[name]] += value
    return {k: v for k, v in parts.items() if v}


def sacramento():
    """The Assessor's yearly report prints the percents of the 1% tax."""
    text = subprocess.run(["pdftotext", "-layout", str(fetch("sacramento")), "-"], check=True, capture_output=True).stdout.decode("utf-8", "replace")
    parts = {part: float(re.search(r"([\d.]+)% " + name, text)[1]) for name, part in SACRAMENTO.items()}
    parts["Special districts and city development areas"] = round(sum(float(re.search(r"([\d.]+)% " + name, text)[1]) for name in ("Special Districts", "Redevelopment")), 1)
    if abs(sum(parts.values()) - 100) > 0.25:
        raise ValueError(f"Sacramento: the parts make {sum(parts.values())}")
    return parts


def export():
    rows = [[where, "levied", part, "tax_year", TAX_YEAR, value, "final", "", "workbook"] for where, parts in splits() for part, value in parts.items()]
    rows += [["ca/los-angeles-county", "levied", part, "tax_year", "2026", value, "final", "", "los-angeles"] for part, value in los_angeles().items()]
    rows += [["ca/sacramento-county", "part", part, "tax_year", "2025", value, "final", "", "sacramento"] for part, value in sacramento().items()]
    with (OUT / "figures.csv").open("w", encoding="utf-8", newline="") as f:
        writer = csv.writer(f, lineterminator="\n")
        writer.writerow("place,measure,category,period_type,period,value,status,through,doc".split(","))
        writer.writerows(sorted(rows))
    return rows


if __name__ == "__main__":
    print(len({r[0] for r in export()}), "places")
