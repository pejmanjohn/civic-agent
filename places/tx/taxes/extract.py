"""Run extract.py alone to replay the saved matches, or with workbook.xlsx registry/tx.csv to rebuild them."""
import csv
import hashlib
import io
import json
import re
import sys
import urllib.request
import zipfile
from collections import Counter, defaultdict
from pathlib import Path
from xml.etree import ElementTree

HERE = Path(__file__).resolve().parent
URL = "https://comptroller.texas.gov/taxes/property-tax/docs/2025-total-rates-levies.xlsx"
SHA = "2a7746e44e20f29f3ceca21b9a2568e613719a2a02940a6add52290c3d0eb78c"
DOC = "rates-2025"
# Rates the state's own detailed files contradict, one district listed twice, and Marfa, which has its own folder. The state's file
# gives Burleson the rate of Cleburne (0.612548, and its council adopted 0.7218), and the city of Evant the rate of its schools
# (0.6608, and the Coryell appraisal district says 0.508652).
LEFT_OUT = set("""tx/burleson tx/evant tx/hamilton tx/hico tx/districts/hico-emergency-service-district tx/districts/bacliff-municipal-utility-district
tx/districts/galveston-county-navigation-district-1 tx/districts/bayview-municipal-utility-district tx/districts/san-leon-mud
tx/fort-bend-county tx/van-zandt-county tx/jeff-davis-county tx/mclean tx/districts/atascosa-county-mud-1 tx/mcallen tx/reagan-county
tx/camp-wood tx/pine-forest tx/districts/bastrop-county-emergency-services-district-1 tx/districts/hidalgo-county-emergency-services-district-2
tx/districts/menard-county-underground-water-district tx/districts/brazos-county-emergency-services-district-3
tx/districts/delta-county-emergency-service-district-1 tx/districts/delta-lake-irrigation-district tx/schools/ballinger tx/baylor-county
tx/callahan-county tx/marfa""".split())
# The Comptroller's county directory defines the first three digits and last two.
KINDS = {"00": "county", "02": "school", "03": "city"}
NAMES = {
    "consolidated common school district": "ccsd",
    "common school district": "csd",
    "municipal school district": "msd",
    "collegiate independent school district": "isd",
    "collegiate isd": "isd",
    "consolidated independent school district": "cisd",
    "independent school district": "isd",
    "municipal utility district": "mud",
    "emergency services district": "esd",
    "emergency service district": "esd",
    "water control and improvement district": "wcid",
    "fresh water supply district": "fwsd",
    "levee improvement district": "lid",
    "public utility district": "pud",
    "municipal management district": "mmd",
    "groundwater conservation district": "gcd",
    "ground wcd": "gcd",
    "gwcd": "gcd",
    "gw conservation district": "gcd",
    "water improvement district": "wid",
    "flood control district": "fcd",
    "water control and improv district": "wcid",
    "water conservation district": "wcd",
    "drainage district": "dd",
    "hospital district": "hd",
    "municipal water authority": "mwa",
    "utility district": "ud",
    "water district": "wd",
}
PHRASES = re.compile(r"\b(" + "|".join(NAMES) + r")\b")


def key(name, county="", kind=""):
    name = re.sub(r"^(city|town|village) of ", "", name.lower()).replace("&", " and ")
    name = " ".join(re.findall(r"[a-z0-9]+", name))
    if kind == "city":
        name = re.sub(r"^saint ", "st ", name)
        name = re.sub(r" (city|village)$", "", name)
    name = PHRASES.sub(lambda m: NAMES[m[0]], name)
    name = name.replace(" ", "")
    if kind == "district" and name.startswith(county):
        name = re.sub(r"^" + county + r"county(?=(mud|esd|lid|wcid|fwsd|dd|ud)\d)", county, name)
    return name


def match(rows, registry):
    with registry.open() as f:
        places = list(csv.DictReader(f))
    counties = {key(p["name"]): p["id"] for p in places if p["kind"] == "county"}
    short = {v: k.removesuffix("county") for k, v in counties.items()}
    county_ids = {}
    for _, row in rows:
        if row["B"].endswith("-00"):
            county_ids[row["B"][:3]] = counties[key(row["A"] + " County")]
    index = defaultdict(list)
    for p in places:
        for county in p["county"].split("|"):
            name = key(p["name"], short.get(county, ""), p["kind"])
            index[county, p["kind"], name].append(p["id"])
    for _, row in rows:
        name, code = row["A"], row["B"]
        if "*" in name or not row.get("C"):
            continue
        county = county_ids[code[:3]]
        kind = KINDS.get(code[-2:], "district")
        ids = [county] if kind == "county" else index[county, kind, key(name, short[county], kind)]
        if len(ids) == 1:
            yield code, ids[0]


def workbook(path):
    if path:
        data = path.read_bytes()
    else:
        request = urllib.request.Request(URL, headers={"User-Agent": "civic-data-client/1.0"})
        with urllib.request.urlopen(request, timeout=45) as response:
            data = response.read()
    if hashlib.sha256(data).hexdigest() != SHA:
        raise ValueError("The workbook changed. Review the new release first.")
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        strings = ["".join(s.itertext()) for s in ElementTree.fromstring(archive.read("xl/sharedStrings.xml"))]
        sheet = ElementTree.fromstring(archive.read("xl/worksheets/sheet1.xml"))
    for row in sheet.findall(".//{*}row")[3:]:
        cells = {}
        for cell in row.findall("{*}c"):
            value = cell.findtext("{*}v")
            cells[cell.get("r")[0]] = strings[int(value)] if cell.get("t") == "s" else value
        yield int(row.get("r")), cells


def extract(path=None, registry=None):
    rows = list(workbook(path))
    if registry:
        matches = dict(match(rows, registry))
        counts = Counter(matches.values())
        ids = {code: place for code, place in matches.items() if counts[place] == 1 and place not in LEFT_OUT}
    else:
        ids = json.loads((HERE / "proof.json").read_text())["replay"]["places"]
    rates = [(ids[r["B"]], str(float(r["C"]))) for _, r in rows if r["B"] in ids]
    with (HERE / "figures.csv").open("w", newline="") as f:
        writer = csv.writer(f, lineterminator="\n")
        writer.writerow("place measure category period_type period value status through doc".split())
        for place, value in sorted(rates):
            writer.writerow([place, "rate", "", "tax_year", "2025", value, "provisional", "", DOC])
    if not registry:
        return
    checks = []
    by_number = dict(rows)
    for number in (5, 126, 127, 701, 702, 1740, 2261, 2836, 4328, 4865):
        row = by_number[number]
        checks.append(dict(place=ids[row["B"]], measure="rate", period="2025", doc=DOC,
                           sheet="Statewide", cell=f"C{number}", near=row["A"] + " " + row["B"],
                           as_printed=str(float(row["C"]))))
    replay = dict(doc=DOC, sheet="Statewide", header_row=3, id_column="Taxing Unit ID",
                  period="2025", columns={"rate": "Total Tax Rate"}, places=ids)
    proof = dict(documents=[dict(id=DOC, url=URL, sha256=SHA)], totals=[], checks=checks, replay=replay)
    (HERE / "proof.json").write_text(json.dumps(proof, indent=2) + "\n")


if __name__ == "__main__":
    extract(*map(Path, sys.argv[1:]))
