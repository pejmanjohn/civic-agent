"""Run python3 -I extract.py [download-directory] to rebuild July 1 estimates."""
import csv
import gzip
import hashlib
import io
import json
import sys
import tempfile
from collections import defaultdict
from pathlib import Path
from urllib.request import Request, urlopen

HERE = Path(__file__).resolve().parent
REGISTRY = HERE.parents[2] / "registry"
BASE = "https://www2.census.gov/programs-surveys/popest/datasets/"
FILES = {
    "pop26": "2020-2026/state/totals/NST-EST2026-ALLDATA.csv",
    "sub25": "2020-2025/cities/totals/sub-est2025.csv",
    "pr": "2020-2025/puerto-rico/asrh/cc-est2025-agesex-72.csv",
    "local10": "2010-2020/intercensal/cities/sub-est2020int.csv",
    "pr10": "2010-2020/municipios/totals/PRM-EST2020.csv",
    "us10": "2010-2020/intercensal/national/asrh/nc-est2020int-agesex-res.csv",
}
SOURCE = {
    "title": "Annual population estimates",
    "publisher": "U.S. Census Bureau",
    "url": "https://www.census.gov/programs-surveys/popest/data/data-sets.html",
    "records": ["about"],
    "beside": "The annual estimates give a July 1 population alongside the five-year survey in about-people-and-homes.",
    "covers": "July 1 estimates for 2010 and each year since 2020. The 2026 release covers the U.S., states, D.C. and Puerto Rico. The 2025 release covers counties, cities, towns, townships and Puerto Rico's municipalities.",
    "leaves_out": "These are estimates. The Bureau revises earlier years. From 2020 on, every year is counted inside today's borders. 2010 comes from an older list, with the borders of about 2020. A note says where an older list had over a quarter more or fewer. Areas overlap, so adding them counts people twice. No school districts, or places without a Census code. The U.S. total excludes Puerto Rico.",
    "updates": "Yearly, starting in December for states and in the spring for local areas",
    "next": "2027-03-31", "retrieved": "2026-12-24", "data_through": "2026-07-01",
    "license": "public domain",
    "measures": {
        "population": {"record": "about", "label": "Estimated population on July 1", "unit": "people",
                       "basis": "count", "same_as": "about/population", "topic": "general",
                       "definition": "People whose usual home was in the area on July 1, including those in group housing."}
    },
}
# Document, physical CSV row, column, registry address, year and printed value.
TOTALS = [
    ("pop26", 2, "POPESTIMATE2026", "us", 2026, 342294771),
    ("pop26", 67, "POPESTIMATE2026", "pr", 2026, 3175130),
]
CHECKS = [
    ("pop26", 63, "POPESTIMATE2026", "wa", 2026, 8023225),
    ("pop26", 20, "POPESTIMATE2024", "ca", 2024, 39323281),
    ("pop26", 24, "POPESTIMATE2026", "dc", 2026, 690772),
    ("sub25", 76264, "POPESTIMATE2025", "wa/king-county", 2025, 2344939),
    ("sub25", 75978, "POPESTIMATE2025", "wa/index", 2025, 165),
    ("sub25", 1116, "POPESTIMATE2021", "ak/adak", 2021, 108),
    ("sub25", 4670, "POPESTIMATE2025", "ct/andover-town", 2025, 3173),
    ("sub25", 15893, "POPESTIMATE2025", "in/indianapolis", 2025, 910638),
    ("sub25", 7466, "POPESTIMATE2022", "hi/honolulu", 2022, 993798),
    ("sub25", 70489, "POPESTIMATE2023", "tn/nashville", 2023, 720989),
    ("sub25", 46512, "POPESTIMATE2020", "ny/new-york", 2020, 8751188),
    ("pr", 456, "POPESTIMATE", "pr/san-juan", 2025, 329737),
    ("local10", 76507, "POPESTIMATE2010", "wa/seattle", 2010, 609927),
    ("pr10", 67, "POPESTIMATE2010", "pr/san-juan", 2010, 394235),
]


def key(level, code):
    # Connecticut replaced counties with planning regions. Its town codes are unique statewide.
    if level == "town" and code.startswith("09"):
        return level, "09" + code[-5:]
    return level, code


def places():
    lookup = {}
    for path in sorted(REGISTRY.glob("??.csv")):
        with path.open() as f:
            for row in csv.DictReader(f):
                kind, code = row["kind"], row["geoid"]
                if kind not in {"state", "county", "city", "town"} or not code:
                    continue
                if kind == "city" and len(code) == 5:
                    kind = "county"
                k = key(kind, code)
                if k in lookup:
                    raise ValueError(f"Duplicate Census code {k}")
                lookup[k] = row["id"]
    return lookup


def figures(doc, row, lookup):
    if doc == "us10":
        if row["SEX"] == "0" and row["AGE"] == "999":
            yield "us", 2010, row["POPESTIMATE2010"]
        return
    if doc == "pr":
        # Year 1 is the April base, year 2 is the July 2020 estimate.
        year = 2018 + int(row["YEAR"])
        if 2020 <= year <= 2025:
            yield lookup["county", "72" + row["MUNICIPIO"]], year, row["POPESTIMATE"]
        return
    level, state = row["SUMLEV"], row["STATE"]
    if doc == "pop26" and level == "010":
        place = "us"
    elif level == "040" and doc != "sub25":
        place = lookup.get(("state", state))
    elif level == "050":
        place = lookup.get(("county", state + row["COUNTY"]))
    elif level == "061":
        place = lookup.get(key("town", state + row["COUNTY"] + row["COUSUB"]))
    elif level in {"162", "170"}:
        place = lookup.get(("city", state + row["PLACE" if level == "162" else "CONCIT"]))
    else:
        return
    if place:
        years = [2010] if doc.endswith("10") else range(2020, 2027 if doc == "pop26" else 2026)
        for year in years:
            yield place, year, row[f"POPESTIMATE{year}"]


# What the Bureau published at the time, inside the borders of that year. Its newest file counts every year inside today's borders.
THEN = {year: f"2020-{year}/cities/totals/sub-est{year}.csv" for year in (2022, 2023, 2024)}


def redrawn(cache, data, lookup):
    """A note for each year in which a place had over a quarter more or fewer people at the time than inside its borders of today.
    Money of such a year isn't divided by residents: Stacy, Minnesota spent for 1,700 people in 2023, and its land of today had 4,348."""
    notes = []
    for edition, filename in THEN.items():
        path = cache / f"sub{edition % 100}.csv"
        if not path.exists():
            with urlopen(Request(BASE + filename, headers={"User-Agent": "civic-data-client/1.0"}), timeout=180) as response:
                path.write_bytes(response.read())
        with io.StringIO(path.read_bytes().removeprefix(b"\xef\xbb\xbf").decode("latin1"), newline="") as f:
            for row in csv.DictReader(f):
                level, state = row["SUMLEV"], row["STATE"]
                place = (lookup.get(("county", state + row["COUNTY"])) if level == "050" else lookup.get(key("town", state + row["COUNTY"] + row["COUSUB"])) if level == "061"
                         else lookup.get(("city", state + row["PLACE" if level == "162" else "CONCIT"])) if level in ("162", "170") else None)
                for year in range(2020 if edition == 2022 else edition, edition + 1) if place else ():
                    then, now = int(row[f"POPESTIMATE{year}"]), data[place].get(year, 0)
                    if max(then, now) >= 50 and max(then, now) > 1.25 * min(then, now):
                        notes.append(dict(place=place, measure="population", category="", period=str(year), kind="restated",
                                          note=f"The Census Bureau counts this year inside today's borders. Its {edition} list, with the borders of that time, had {then:,} people here."))
    return sorted(notes, key=lambda n: (n["place"], n["period"]))


def proof_item(item, data, anchors, total=False):
    doc, row, column, place, year, value = item
    if data[place][year] != value:
        raise ValueError(f"Unexpected value for {place} in {year}")
    figure = dict(place=place, measure="population", period=str(year))
    location = dict(doc=doc, row=anchors[doc, row], column=column, as_printed=str(value), times=1)
    if total:
        area = "United States" if place == "us" else "Puerto Rico"
        return dict(**location, says=f"{area} resident population, July 1, {year}", adds_up=figure)
    return dict(**location, **figure)


def main(cache):
    cache.mkdir(parents=True, exist_ok=True)
    lookup = places()
    documents = []
    data = defaultdict(dict)
    anchors = {}
    origins = {}
    for doc, filename in FILES.items():
        url = BASE + filename
        path = cache / (doc + ".csv")
        if not path.exists():
            with urlopen(Request(url, headers={"User-Agent": "civic-data-client/1.0"}), timeout=180) as response:
                path.write_bytes(response.read())
        documents.append(dict(id=doc, url=url, sha256=hashlib.sha256(path.read_bytes()).hexdigest()))
        checks = {item[1]: item for item in TOTALS + CHECKS if item[0] == doc}
        with path.open(encoding="latin1", newline="") as f:
            for i, row in enumerate(csv.DictReader(f), 2):
                if i in checks:
                    _, _, column, _, _, value = checks.pop(i)
                    if row[column] != str(value):
                        raise ValueError(f"Changed proof at {doc} row {i}")
                    fields = {"pop26": 5, "pr": 4, "pr10": 5}.get(doc, 6)
                    anchors[doc, i] = ",".join(list(row.values())[:fields])
                for place, year, value in figures(doc, row, lookup):
                    if not value:
                        continue
                    if year in data[place] or not value.isdigit():
                        raise ValueError(f"Duplicate or invalid estimate for {place} in {year}")
                    data[place][year] = int(value)
                    origins[place, year] = doc
        if checks:
            raise ValueError(f"Missing rows in {doc}")
    for year in [2010, *range(2020, 2027)]:
        states = [values[year] for p, values in data.items() if "/" not in p and p not in {"us", "pr"}]
        if len(states) != 51 or sum(states) != data["us"][year]:
            raise ValueError(f"State sum differs from U.S. in {year}")
    proof = dict(documents=documents, totals=[proof_item(x, data, anchors, True) for x in TOTALS],
                 checks=[proof_item(x, data, anchors) for x in CHECKS],
                 replay=dict(doc="pop26", id_column="STATE", matches="geoid", times=1,
                             # The regions and divisions carry the country's code, 00. Only the country and the states are read.
                             category_column="SUMLEV", categories={"010": "", "040": ""},
                             period="2026", columns={"population": "POPESTIMATE2026"}, places={"00": "us"}))
    for name, obj in (("source", SOURCE), ("proof", proof)):
        (HERE / (name + ".json")).write_text(json.dumps(obj, indent=2) + "\n")
    notes = redrawn(cache, data, lookup)
    (HERE / "notes.json").write_text(json.dumps(notes, indent=2) + "\n")
    with (HERE / "figures.csv.gz").open("wb") as raw, gzip.GzipFile(
        filename="", fileobj=raw, mode="wb", mtime=0, compresslevel=6
    ) as gz, io.TextIOWrapper(gz, encoding="utf-8", newline="") as out:
        out.write("place,measure,category,period_type,period,value,status,through,doc\n")
        for place, series in sorted(data.items()):
            for year, value in sorted(series.items()):
                out.write(f"{place},population,,calendar_year,{year},{value},estimated,{year}-07-01,{origins[place, year]}\n")
    print(len(data), "places,", sum(map(len, data.values())), "estimates,", len({n["place"] for n in notes}), "places with other borders at the time")


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as tmp:
        main(Path(sys.argv[1] if len(sys.argv) > 1 else tmp))
