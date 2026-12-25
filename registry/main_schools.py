"""The one school district (or the two) that a city or town pays, for its receipt: registry/main-schools.tsv.

    python3 registry/main_schools.py [folder with grf.zip and il-cities]

A district is named only when it has nine tenths of the town's land, or when Illinois's own rate table names it for the town.
"""
import csv
import io
import re
import sys
import zipfile
from collections import defaultdict
from pathlib import Path
from xml.etree import ElementTree

HERE, MAIN = Path(__file__).resolve().parent, "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
CACHE = Path(sys.argv[1]) if len(sys.argv) > 1 else Path.home() / ".cache" / "government-roster"
MOST = 0.9


def sheet(raw):
    """Rows of the first sheet, as {column letters: text}."""
    with zipfile.ZipFile(raw) as z:
        shared = []
        if "xl/sharedStrings.xml" in z.namelist():
            shared = ["".join(t.text or "" for t in i.iter(MAIN + "t")) for i in ElementTree.fromstring(z.read("xl/sharedStrings.xml")).iter(MAIN + "si")]
        for _, row in ElementTree.iterparse(z.open("xl/worksheets/sheet1.xml")):
            if row.tag == MAIN + "row":
                cells = [(re.match("[A-Z]+", c.get("r"))[0], c.get("t"), c.find(MAIN + "v")) for c in row]
                yield {column: shared[int(v.text)] if kind == "s" else v.text for column, kind, v in cells if v is not None}
                row.clear()


def main():
    rows = {}
    for path in sorted(HERE.glob("??.csv")):
        with path.open(encoding="utf-8", newline="") as f:
            rows.update((r["id"], r) for r in csv.DictReader(f))
    schools = {r["nces_id"]: r for r in rows.values() if r["kind"] == "school" and r["nces_id"]}
    towns = {(r["kind"] == "city", r["geoid"]): r["id"] for r in rows.values() if r["kind"] in ("city", "town") and r["geoid"]}
    land = defaultdict(lambda: defaultdict(float))
    with zipfile.ZipFile(CACHE / "grf.zip") as z:
        for name in ("place", "cousub"):
            file = next(n for n in z.namelist() if n.endswith(f"_lea_{name}.xlsx"))
            for r in list(sheet(io.BytesIO(z.read(file))))[1:]:
                town = towns.get((name == "place", r.get("C")))
                if town and r.get("A") in schools:
                    land[town][r["A"]] += float(r.get("F") or 0)
    found = {}
    for town, parts in land.items():
        total = sum(parts.values())
        # Where one district runs the lower grades and another the high schools, the land counts twice.
        best = sorted(parts, key=parts.get, reverse=True)
        if total and parts[best[0]] / total >= MOST:
            found[town] = [best[0]]
        elif len(best) > 1 and parts[best[1]] / total >= MOST / 2 and parts[best[0]] / total <= 1 - MOST / 2:
            pair = [schools[b]["name"] for b in best[:2]]
            if sum(bool(re.search(r"High|Union|Regional|Township", n)) for n in pair) == 1:
                found[town] = best[:2]
    numbers = defaultdict(dict)
    for r in schools.values():
        n = re.search(r"\d+$", r["name"])
        if r["id"].startswith("il/") and n:
            for county in r["county"].split("|"):
                numbers[county][n[0]] = r["nces_id"]
    plain = lambda s: re.sub(r"[^a-z]", "", s.lower())
    # A city in two counties is looked for in the one where most of its people live.
    most = {}
    with (HERE / "county-shares.tsv").open(encoding="utf-8", newline="") as f:
        for r in csv.DictReader(f, delimiter="\t"):
            most[r["place"]] = max(most.get(r["place"], (0, "")), (float(r["share"]), r["county"]))
    county = lambda r: most[r["id"]][1] if r["id"] in most else r["county"].split("|")[0]
    cities = {(plain(r["name"]), plain(rows[county(r)]["name"].removesuffix(" County"))): r for r in rows.values()
              if r["kind"] == "city" and r["id"].startswith("il/") and r["county"]}
    # A city has a row for each township and school district it reaches into. Its own is the one whose districts have the most of its
    # land: a corner of Waukegan lies in Libertyville Township, where the tax on a home is three times as high. The receipt takes its
    # numbers from a row with these districts. See illinois() in places/us/taxes-who-gets-it/extract.py.
    held = defaultdict(list)
    for r in list(sheet(CACHE / "il-cities"))[4:]:
        name = re.sub(r"^(No|So) ", lambda m: {"No": "North ", "So": "South "}[m[1]], r.get("A", ""))
        city = cities.get((plain(name), plain(r.get("B", ""))))
        if city and float(r.get("I") or 0):
            held[city["id"]].append(r)
    for city, several in held.items():
        near = numbers[county(rows[city])]
        named = [n for r in several if (n := [near.get(r.get(c, "")) for c in "NP" if r.get(c, "0") != "0"]) and all(n)]
        found.pop(city, None)
        if named and len(named) == len(several):
            found[city] = max(named, key=lambda ids: sum(land[city].get(s, 0) for s in ids) / len(ids))
    with (HERE / "main-schools.tsv").open("w", encoding="utf-8", newline="") as f:
        writer = csv.writer(f, delimiter="\t", lineterminator="\n")
        writer.writerow(["place", "schools", "others"])
        # "Y" when more than a tenth of the town's land is in another district.
        rest = lambda town, ids: "Y" if sum(land[town].get(s, 0) for s in ids) < MOST * sum(land[town].values()) else ""
        writer.writerows([town, "|".join(schools[s]["id"] for s in ids), rest(town, ids)] for town, ids in sorted(found.items()))
    print(len(found), "towns with a named district")


if __name__ == "__main__":
    main()
