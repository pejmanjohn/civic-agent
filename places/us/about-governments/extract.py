"""Counties, cities, towns and districts, counted. Run python3 -I extract.py [cache-directory]."""
import csv
import gzip
import io
import json
import sys
import zipfile
from collections import Counter, defaultdict
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "spending-schools"))
from schools import DOCS, file, sheet

CENSUS = "https://www2.census.gov/programs-surveys/gus/"
TABLE = "2026_GS2600ORG02_Data_Aggregate Descriptions.xlsx"
KINDS = {"county": "Counties", "city": "Cities, villages and boroughs", "town": "Towns and townships",
         "school": "School and college districts", "district": "Special districts"}
PRINTED = {"GO0002": "", "GO0005": KINDS["county"], "GO0007": KINDS["city"], "GO0008": KINDS["town"],
           "GO0009": KINDS["district"], "GO0010": KINDS["school"]}
YEAR = "2026"

places = {}
for path in sorted((HERE.parents[2] / "registry").glob("??.csv")):
    with path.open(encoding="utf-8") as stream:
        places.update((row["id"], row) for row in csv.DictReader(stream))
states = {p["name"]: p["id"] for p in places.values() if p["kind"] in ("state", "country")}
listed = [p for p in places.values() if p["census_id"] and p["kind"] in KINDS]
figures, checks, totals = [], [], []

# What the Bureau prints for the country and each state. The District of Columbia is a city in its table and a state here.
table = file("totals26.zip", CENSUS + "tables/2026/2026_GS2600ORG02.zip")
with zipfile.ZipFile(table) as z:
    rows = sheet(io.BytesIO(z.read(TABLE)))
    head = next(rows)[1]
    if [head[c] for c in "BDE"] != ["GEO_ID_TTL", "AMOUNT", "AGG_DESC"]:
        raise ValueError("The table has other columns now")
    for number, row in rows:
        place = states.get(row["B"])
        if row["E"] not in PRINTED or place is None or row["D"] in ("0", "X"):  # X: the state has none of this kind
            continue
        category = PRINTED[row["E"]]
        figures.append((place, "listed", category, row["D"], "totals26.zip"))
        spot = dict(doc="totals26.zip", file=TABLE, sheet="GS2600ORG02_Data", cell=f"D{number}", near=row["B"], as_printed=row["D"])
        if (place, category) in {("us", ""), ("oh", "")}:
            totals.append(dict(says=f"{row['B']}, {row['F'].lower()}", adds_up=dict(place=place, measure="listed", period=YEAR, category="*"), **spot))
        if place in ("us", "tx", "nd", "hi") and category in ("", KINDS["district"], KINDS["school"]):
            checks.append(dict(place=place, measure="listed", category=category, period=YEAR, **spot))

# The registry is made from the Bureau's list of June 2026, so the two have to agree before anything is counted from it.
own = Counter()
for p in listed:
    for place in ("us", p["id"].split("/")[0]):
        own[place, ""] += 1
        own[place, KINDS[p["kind"]]] += 1
for place, _, category, value, _ in figures:
    dc = category in ("", KINDS["city"]) and place in ("us", "dc")
    if own[place, category] + dc != int(value):
        raise ValueError(f"{place} {category}: the registry has {own[place, category]} and the table {value}")

units = file("units26.zip", CENSUS + "datasets/2026/gov_units_2026.zip")
inside = defaultdict(Counter)
for p in listed:
    if p["active"] == "Y":
        for county in {p["id"]} if p["kind"] == "county" else set(p["county"].split("|")) - {""}:
            inside[county][p["kind"]] += 1
for county, held in inside.items():
    if places[county]["kind"] == "county" and places[county]["active"] == "Y":
        figures.append((county, "in_county", "", sum(held.values()), "units26.zip"))
        figures += [(county, "in_county", KINDS[kind], n, "units26.zip") for kind, n in held.items() if kind != "county"]

jobs = defaultdict(Counter)
for p in listed:
    if p["kind"] == "district":
        for place in ("us", p["id"].split("/")[0]):
            jobs[place][p["function"]] += 1
for place, held in jobs.items():
    figures.append((place, "jobs", "", sum(held.values()), "units26.zip"))
    figures += [(place, "jobs", job, n, "units26.zip") for job, n in held.items() if job]

SOURCE = dict(
    title="Counties, cities, towns and districts, counted", publisher="U.S. Census Bureau", records=["about"],
    url="https://www.census.gov/data/datasets/2026/econ/gus/public-use-files.html",
    covers="Every county, city, village, borough, town, township, school district and special district on the Census Bureau's list of June 2026, counted for the country, each state and each county, and special districts by the job they do.",
    leaves_out="Tribes, Puerto Rico and the island territories. The states and the federal government. Agencies that are part of another body, such as schools a county runs. No map says which special districts cover one address.",
    beside="The other facts about a place say how many people live there and how they live. This says who taxes and serves them.",
    updates="The list every year, the full count in years ending in 2 and 7", next="2027-09-30", retrieved="2026-12-24", data_through="2026-06-30", license="public domain",
    measures=dict(
        listed=dict(record="about", label="Counties, cities, towns and districts", unit="count", basis="count", topic="general",
                    definition="The Census Bureau's own totals. They include the ones it calls dormant. It counts Washington, D.C. as a city, and in many states places called town, such as all in North Carolina."),
        in_county=dict(record="about", label="Public bodies that tax or serve people in the county", unit="count", basis="count", topic="general",
                       definition="Counted from the list: the county itself and every active one that covers any part of it. A special district counts only in its main county."),
        jobs=dict(record="about", label="Special districts by the job they do", unit="count", basis="count", topic="general",
                  definition="Counted from the list, by the main job the Census Bureau gives each. Dormant ones are included.")))

figures.sort(key=lambda f: f[:3])
if len({f[:3] for f in figures}) != len(figures):
    raise ValueError("The same count twice")
text = io.StringIO()
out = csv.writer(text, lineterminator="\n")
out.writerow("place measure category period_type period value status through doc".split())
out.writerows((place, measure, category, "calendar_year", YEAR, value, "final", "", doc) for place, measure, category, value, doc in figures)
(HERE / "figures.csv.gz").write_bytes(gzip.compress(text.getvalue().encode(), mtime=0))
replay = [dict(doc="totals26.zip", file=TABLE, sheet="GS2600ORG02_Data", header_row=1, id_column="GEO_ID_TTL", period=YEAR,
               where={"AGG_DESC": "GO0002"}, columns={"listed": "AMOUNT"}, places={name: id for name, id in states.items() if (id, "listed", "") in {f[:3] for f in figures}})]
for name, data in (("source.json", SOURCE), ("proof.json", dict(documents=DOCS, totals=totals, checks=checks, replay=replay))):
    (HERE / name).write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
print(len(figures), "figures")
