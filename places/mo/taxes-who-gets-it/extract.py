"""Rebuild the figures: who gets the property tax on a home in the Missouri towns whose county or city prints the whole list.

    python3 -I extract.py [folder with the downloads] [folder to write to]

St. Louis prints one sheet with its total. Greene County names the city, school and fire district of each of its tax districts.
Clay County prints each body's rate and the total of each tax area: "places" in proof.json has the one set that adds up to it.
All are PDFs, so this needs pdftotext.
"""
import csv
import json
import re
import subprocess
import sys
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
CACHE = Path(sys.argv[1]) if len(sys.argv) > 1 else Path.home() / ".cache" / "civic" / "downloads" / "mo-taxes-who-gets-it"
OUT = Path(sys.argv[2]) if len(sys.argv) > 2 else HERE
PROOF = json.loads((HERE / "proof.json").read_text(encoding="utf-8"))
DOCS = {d["id"]: d["url"] for d in PROOF["documents"]}
PLACES = {part["doc"]: part["places"] for part in PROOF["replay"]}
HALL, COUNTY, SCHOOLS, COLLEGE, SPECIAL, STATE = "City or town", "County", "Schools", "Community college", "Special districts", "State"
ST_LOUIS = {"CITY": HALL, "COMMUNITY CHILDREN’S SERVICE FUND": HALL, "COMMUNITY MENTAL HEALTH": HALL, "SENIOR SERVICES": HALL, "DEVELOPMENTAL DISABILITY RESOURCES": HALL,
            "JUNIOR COLLEGE": COLLEGE, "LIBRARY": SPECIAL, "METROPOLITAN ST. LOUIS SEWER DIST": SPECIAL, "METROPOLITAN ZOOLOGICAL PARK MUSEUM AND GARDEN DIST.": SPECIAL,
            "SCHOOL": SCHOOLS, "STATE": STATE}
GREENE_ALL = {"Disability Program": COUNTY, "Senior Services": COUNTY, "General Revenue": COUNTY, "Road & Bridge": COUNTY, "Library": SPECIAL, "OTC College": COLLEGE, "State of Missouri": STATE}
CLAY_COUNTY = ("County General", "County Road & Bridge", "Developmental Disabilities DDRB", "Mental Health", "Senior Services", "Health")
RATE = r"(\d\.\d{4})"


def lines(doc):
    CACHE.mkdir(mode=0o700, parents=True, exist_ok=True)
    path = CACHE / f"{doc}.pdf"
    if not path.exists():
        request = urllib.request.Request(DOCS[doc], headers={"User-Agent": "civic-data-client/1.0"})
        with urllib.request.urlopen(request, timeout=180) as response:
            path.write_bytes(response.read())
    done = subprocess.run(["pdftotext", "-layout", "-enc", "UTF-8", str(path), "-"], check=True, capture_output=True)
    return done.stdout.decode("utf-8", "replace").replace("\f", "\n").split("\n")


def st_louis():
    """Each body's total stands under its name."""
    parts, body = {}, None
    for line in lines("st-louis-2024"):
        if line.strip() in ST_LOUIS:
            body = line.strip()
        elif (m := re.match(rf"\s*Total\s+{RATE}\s*$", line)) and body:
            parts[ST_LOUIS[body]] = parts.get(ST_LOUIS[body], 0) + float(m[1])
            body = None
    for place in PLACES["st-louis-2024"].values():
        yield place, "st-louis-2024", parts


def greene():
    """The sheet has one table for each kind of body, with a column for each year, and then the tax districts."""
    rates, kind, column, districts = {}, None, None, {}
    for line in lines("greene"):
        if m := re.match(r"\s*(COMMON|SCHOOL|FIRE|CITY) LEVIES\s+(.*)$", line):
            kind, column = m[1], m[2].split().index("2024")
        elif kind and (m := re.match(r"\s*(\S.*?)\s{2,}((?:\d\.\d{4}%\s*)+)$", line)):
            rates[kind, m[1]] = float(m[2].split()[column].rstrip("%"))
        elif m := re.match(r"(\S.*?)\s{2,}\d{3}\s{2,}(\S.*?)\s{2,}(\S.*?)\s{2,}(\S.*?)(?:\s{2,}(\[No OTC\]))?\s*$", line):
            districts[m[1]] = m.groups()[1:]
    for name, place in PLACES["greene"].items():
        city, school, fire, no_college = districts[name]
        parts = {HALL: rates["CITY", city], SCHOOLS: rates["SCHOOL", school]}
        for body, category in GREENE_ALL.items():
            if not (no_college and category == COLLEGE):
                parts[category] = parts.get(category, 0) + rates["COMMON", body]
        parts[SPECIAL] += 0 if fire == "No Fire" else rates["FIRE", fire]
        yield place, "greene", parts


def clay():
    rates = {}
    for line in lines("clay-levies"):
        for m in re.finditer(rf"(?:\d+\. )?((?:#\d+ )?[A-Z](?:[A-Za-z.&#\d/-]| (?! ))*)\s{{2,}}{RATE}", line):
            kind = "city" if re.match(r"\d+\. ", m[0]) else "school" if m[0].startswith("#") else "other"
            rates[kind, m[1].strip()] = float(m[2])
    for key, place in PLACES["clay-levies"].items():
        _, city, school, *others = key.split(" | ")
        parts = {HALL: rates["city", city], SCHOOLS: rates["school", school], COUNTY: sum(rates["other", body] for body in CLAY_COUNTY), STATE: rates["other", "Blind Pension Fund"]}
        for body in others:
            category = COLLEGE if "College" in body else SPECIAL
            parts[category] = parts.get(category, 0) + rates["other", body]
        yield place, "clay-levies", parts


def export():
    rows = [[place, "rate", category, "tax_year", 2024, f"{rate:.4f}".rstrip("0").rstrip("."), "final", "", doc]
            for county in (st_louis, greene, clay) for place, doc, parts in county() for category, rate in parts.items() if rate]
    with (OUT / "figures.csv").open("w", encoding="utf-8", newline="") as f:
        writer = csv.writer(f, lineterminator="\n")
        writer.writerow("place,measure,category,period_type,period,value,status,through,doc".split(","))
        writer.writerows(sorted(rows))
    return rows


if __name__ == "__main__":
    print(len({row[0] for row in export()}), "places")
