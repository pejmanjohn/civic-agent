"""Rebuild the figures: who gets the property tax on a main home in each Michigan city, village and township.

    python3 -I extract.py [folder with the downloads] [folder to write to]

Treasury prints two tables. One has the whole rate on a main home, for each town and school district. The other has the average
rate of the county, the town and the authorities there. What is left of the first after those and the 6 mills of state tax is
the schools' part. Both are PDFs, so this needs pdftotext. "places" in proof.json says which row of the first is which town.
"""
import csv
import json
import re
import subprocess
import sys
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
CACHE = Path(sys.argv[1]) if len(sys.argv) > 1 else Path.home() / ".cache" / "civic" / "downloads" / "mi-taxes-who-gets-it"
OUT = Path(sys.argv[2]) if len(sys.argv) > 2 else HERE
PROOF = json.loads((HERE / "proof.json").read_text(encoding="utf-8"))
DOCS = {d["id"]: d["url"] for d in PROOF["documents"]}
STATE_TAX = 6.0
RATES, LEVIES = "rates-2024", "levies-2024"


def pages(doc):
    CACHE.mkdir(mode=0o700, parents=True, exist_ok=True)
    path = CACHE / f"{doc}.pdf"
    if not path.exists():
        request = urllib.request.Request(DOCS[doc], headers={"User-Agent": "civic-data-client/1.0"})
        with urllib.request.urlopen(request, timeout=180) as response:
            path.write_bytes(response.read())
    done = subprocess.run(["pdftotext", "-layout", "-enc", "UTF-8", str(path), "-"], check=True, capture_output=True)
    return done.stdout.decode("utf-8", "replace").split("\f")


def plain(name):
    name = re.sub(r"\bst\b|\bste\b", "saint", re.sub(r"[.'’]", "", name.lower()))
    return re.sub(r"[^a-z]", "", re.sub(r"\b(twp|township|city|charter|village|of|the|county)\b", "", name))


def levies():
    """The printed average rates, by kind of town, county and name, and each village's own rate."""
    towns, villages = {}, {}
    for page in pages(LEVIES):
        head = page[:2500]
        authority = "AUTHORITY" in head
        kind = "town" if authority and "TOWNSHIP PROPERTY TAXES LEVIED" in head else "city" if authority and "CITY PROPERTY TAXES LEVIED" in head else None
        for line in page.split("\n"):
            m = re.match(r"\s*([A-Z][A-Za-z. ]+?)\s{2,}([A-Z].*?)\s{2,}(\d[\d,]+\s.*)$", line) if kind else None
            numbers = [float(n.replace(",", "")) for n in m[3].split()] if m else []
            if len(numbers) == 11:
                towns[kind, plain(m[1]), plain(m[2])] = dict(county=numbers[2], own=numbers[4], authorities=numbers[6])
            m = re.match(r"\s*([A-Z][A-Z. '\-]+?)\s{2,}\d[\d,]*\s+[\d,.]+\s+([\d.]+)\s*$", line)
            if m and not kind and "AVERAGE RATE PER" in head and "VILLAGE" in head:
                villages[plain(m[1])] = float(m[2])
    return towns, villages


def homes():
    """The whole rate on a main home, by the state's code, the village and the school district as printed."""
    county = town = code = None
    for line in (line for page in pages(RATES) for line in page.split("\n")):
        if m := re.match(r"\s*COUNTY: (.+?)\s*$", line):
            county = m[1]
        elif m := re.match(r"\s*(\S.*?)\s{2,}(\d{6})\s*$", line):
            town, code = m[1], m[2]
        elif m := re.match(r"\s*(?:VILLAGE OF (.+?)\s{2,})?(\S.*?)\s{2,}((?:\d+\.\d{4}\s*){6})$", line):
            rates = [float(n) for n in m[3].split()]
            key = " | ".join(filter(None, (code, m[1], m[2])))
            yield key, dict(kind="city" if code[2] == "2" else "town", county=county, town=town, village=m[1], main_home=rates[0], with_assessments=rates[4])


def export():
    towns, villages = levies()
    places, rows = PROOF["replay"]["places"], []
    for key, home in homes():
        place = places.get(key)
        if not place:
            continue
        town = towns[home["kind"], plain(home["county"]), plain(home["town"])]
        village = villages[plain(home["village"])] if home["village"] else 0
        # Police and fire can be charged as an assessment on the same taxable value. The last columns of the list have them.
        assessed = home["with_assessments"] - home["main_home"]
        own = {"Townships": (town["own"], LEVIES), "City or town": (village + assessed, LEVIES)} if home["village"] else {"City or town": (town["own"] + assessed, LEVIES)}
        schools = home["main_home"] - STATE_TAX - town["county"] - town["own"] - town["authorities"] - village
        parts = {"State": (STATE_TAX, RATES), "County": (town["county"], LEVIES), "Special districts": (town["authorities"], LEVIES), "Schools": (schools, RATES), **own}
        for category, (mills, doc) in parts.items():
            # The state prints 0.00 for a town that charges nothing. That is a number, too.
            if mills > 0.00005 or category == "City or town" and not round(mills, 5):
                rows.append([place, "rate", category, "tax_year", 2024, f"{mills / 10:.5f}".rstrip("0").rstrip("."), "final", "", doc])
    with (OUT / "figures.csv").open("w", encoding="utf-8", newline="") as f:
        writer = csv.writer(f, lineterminator="\n")
        writer.writerow("place,measure,category,period_type,period,value,status,through,doc".split(","))
        writer.writerows(sorted(rows))
    return rows


if __name__ == "__main__":
    print(len({row[0] for row in export()}), "places")
