"""Rebuild figures/: the land each city, town, county and school district has in each U.S. House district.

    python3 -I extract.py [folder with the downloads]

The 118th and 119th Congress come from the Census Bureau's own tables of districts and places. There is no such table for the
120th yet. In the nine states that drew new districts, this adds up the land of every census block, using the Bureau's
list of which block is in which new district. Everywhere else the old table still holds. It first does the same for the old districts and stops unless every
number equals the Bureau's own table.
"""
import csv
import gzip
import hashlib
import io
import json
import re
import sys
import urllib.request
import zipfile
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent
REGISTRY = HERE.parents[2] / "registry"
CACHE = Path(sys.argv[1]) if len(sys.argv) > 1 else Path.home() / ".cache" / "civic" / "downloads" / HERE.name
CENSUS = "https://www2.census.gov/"
REL, RDO = CENSUS + "geo/docs/maps-data/data/rel2020/", CENSUS + "programs-surveys/decennial/rdo/mapping-files/"
FIELDS = "place,measure,category,period_type,period,value,status,through,doc".split(",")
# Our kind of place, the Bureau's table, and the end of its column names.
TABLES = {"places-119": ("place20", "PLACE_20", {"city"}), "towns-119": ("cousub20", "COUSUB_20", {"town"}),
          "counties-119": ("county20", "COUNTY_20", {"county", "city"}), "schools-119": ("sdcombo20", "SDCOMBO_20", {"school"})}
# The Bureau says these nine drew new districts, and that nobody else's changed.
# https://www.census.gov/programs-surveys/decennial-census/about/rdo/congressional-districts.html
CHANGED = {"01": "AL", "06": "CA", "12": "FL", "22": "LA", "37": "NC", "39": "OH", "47": "TN", "48": "TX", "49": "UT"}


def earlier(doc):
    """The same table for the Congress before."""
    return doc.replace("-119", "-118")


DOCS = {name: f"{REL}cd-sld/tab20_cd11920_{table}_natl.txt" for name, (table, _, _) in TABLES.items()}
DOCS |= {earlier(name): url.replace("cd11920", "cd11820") for name, url in DOCS.items()}
DOCS["blocks-119"] = RDO + "2025/119-congressional-district-befs/cd119.zip"
DOCS["blocks-120"] = RDO + "2027/120-congressional-district-befs/cd120.zip"
HELP = {f"in-{code}": f"{CENSUS}geo/docs/maps-data/data/baf2020/BlockAssign_ST{code}_{state}.zip" for code, state in CHANGED.items()}
HELP |= {f"land-{code}": f"{REL}t10t20/TAB2010_TAB2020_ST{code}.zip" for code in CHANGED}
# Of the nine, only Ohio has townships that are governments. Its blocks are matched to them in the 2020 count.
HELP["towns-39"] = CENSUS + "programs-surveys/decennial/2020/data/01-Redistricting_File--PL_94-171/Ohio/oh2020.pl.zip"
# The Bureau gave these a new number after the 2020 count, or its table lists them under another one.
RENUMBERED = {"0812900": "0812910", "0947500": "0947515", "1731991": "1731992", "1836000": "1836003", "1919315": "1919360",
              "2501185": "2501260", "2540675": "2540710", "2573405": "2573440", "3908859": "3929288", "4834018": "4833980", "4859065": "4859066"}
# One government for the city and the county. The table splits off the towns inside, so take the county's row.
WHOLE_COUNTY = {"1303436": "13059", "1304200": "13245", "2028410": "20071", "2148003": "21111", "3011390": "30093", "4752004": "47037"}
PAST, NOW, NEXT = ("2023-25", "2025-01-03"), ("2025-27", "2027-01-03"), ("2027-29", "2029-01-03")


def fetch(url):
    path = CACHE / url.rsplit("/", 1)[1]
    if not path.exists():
        CACHE.mkdir(mode=0o700, parents=True, exist_ok=True)
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "civic-data-client/1.0"}), timeout=600) as answer:
            path.write_bytes(answer.read())
    return path


def lines(url, member=r".*"):
    path = fetch(url)
    if path.suffix != ".zip":
        with path.open(encoding="utf-8-sig") as stream:
            yield from stream
        return
    with zipfile.ZipFile(path) as archive:
        name, = [n for n in archive.namelist() if re.fullmatch(member, n)]
        with archive.open(name) as raw:
            yield from io.TextIOWrapper(raw, encoding="latin-1")


def registry():
    """(table, its code) -> our address, and those whose code in the table isn't the one we hold."""
    found, other = {}, defaultdict(dict)
    for file in sorted(REGISTRY.glob("??.csv")):
        with file.open(encoding="utf-8") as stream:
            for row in csv.DictReader(stream):
                number = row["geoid"]
                if not number or row["active"] == "0" or row["kind"] == "state":
                    continue
                ours, number = number, RENUMBERED.get(number) or WHOLE_COUNTY.get(number) or number
                if row["kind"] == "town" and number[:2] == "09":    # Connecticut's counties have new numbers. Its towns kept theirs.
                    number = number[-5:]
                doc = "counties-119" if len(number) == 5 and row["kind"] != "town" else next(d for d, (_, _, kinds) in TABLES.items() if row["kind"] in kinds)
                found[doc, number] = row["id"]
                if number != ours:
                    other[doc][number] = row["id"]
    return found, other


def official(doc):
    """What the Bureau's table says: census code -> district as printed -> square meters of land."""
    _, end, _ = TABLES[doc.replace("-118", "-119")]
    district = f"_CD{doc[-3:]}_20"
    land, names, printed = defaultdict(dict), {}, {}
    for row in csv.DictReader(lines(DOCS[doc]), delimiter="|"):
        names[row["GEOID" + district]] = row["NAMELSAD" + district]
        part = int(row["AREALAND_PART"])
        number = row["GEOID_" + end]
        if number and part:
            short = number[-5:] if end == "COUSUB_20" and number[:2] == "09" else number
            printed[short] = number
            land[short][row["GEOID" + district]] = part
    return land, names, printed


def districts(url, member):
    """census block -> state and district, in the states that changed."""
    found = {}
    for line in lines(url, member):
        cells = line.strip().replace('"', "").split(",")
        if cells[0][:2] in CHANGED:
            found[cells[0]] = cells[0][:2] + cells[-1]
    return found


def pieces(code):
    """One state's blocks: how much land each has, and the city, county, town and school districts it is in."""
    land, inside = {}, defaultdict(list)
    for row in csv.DictReader(lines(HELP["land-" + code]), delimiter="|"):
        if row["STATE_2020"] == code:
            block = f"{code}{row['COUNTY_2020']}{row['TRACT_2020']}{row['BLK_2020']}"
            land[block] = int(row["AREALAND_2020"])
            inside[block] = [("counties-119", block[:5])]
    with zipfile.ZipFile(fetch(HELP["in-" + code])) as archive:
        members = archive.namelist()
    for end, doc in (("INCPLACE_CDP", "places-119"), ("SDUNI", "schools-119"), ("SDELM", "schools-119"), ("SDSEC", "schools-119")):
        name = next((m for m in members if m.endswith(f"_{end}.txt")), None)
        for line in lines(HELP["in-" + code], re.escape(name)) if name else ():
            block, _, number = line.strip().partition("|")
            if number and block in land:
                inside[block].append((doc, code + number))
    if "towns-" + code in HELP:
        for line in lines(HELP["towns-" + code], r"..geo2020\.pl"):
            cells = line.split("|", 18)
            if cells[2] == "750":
                inside[cells[9]].append(("towns-119", cells[9][:5] + cells[17]))
    return land, inside


def added(code, *maps):
    """The same thing as official(), added up from blocks, once for each list of blocks and districts."""
    held = [defaultdict(lambda: defaultdict(int)) for _ in maps]
    land, inside = pieces(code)
    for block, area in land.items():
        if area:
            for found, block_district in zip(held, maps):
                for place in inside[block]:
                    found[place][block_district[block]] += area
    return [{place: dict(parts) for place, parts in found.items()} for found in held]


def main():
    everyone, other = registry()
    with ThreadPoolExecutor(4) as pool:
        list(pool.map(fetch, [*DOCS.values(), *HELP.values()]))
    tables = {name: official(name) for doc in TABLES for name in (doc, earlier(doc))}
    names = {number: name for _, held, _ in tables.values() for number, name in held.items()}
    with ProcessPoolExecutor(4) as pool:
        old, new = pool.map(districts, (DOCS["blocks-119"], DOCS["blocks-120"]), (r"NationalCD119\.txt", r"NationalCD120\.txt"))
        jobs = [pool.submit(added, code, *({b: d for b, d in held.items() if b[:2] == code} for held in (old, new))) for code in CHANGED]
        summed = [job.result() for job in jobs]
    before, after = ({k: v for pair in summed for k, v in pair[n].items()} for n in (0, 1))
    tried = 0
    for (doc, number), place in everyone.items():
        land = tables[doc][0].get(number)
        if land and place[:2].upper() in CHANGED.values():
            if before[doc, number] != land:
                raise SystemExit(f"{doc} {number}: blocks give {before[doc, number]}, the Bureau prints {land}")
            tried += 1
    print(f"In the nine states, blocks give the Bureau's own numbers for all {tried:,} places.")
    rows, missing = defaultdict(list), defaultdict(list)
    for (doc, number), place in everyone.items():
        land = tables[doc][0].get(number)
        if not land:
            missing[doc].append(place)
            continue
        for (period, through), held, said in ((PAST, tables[earlier(doc)][0].get(number, {}), earlier(doc)), (NOW, land, doc), (NEXT, after.get((doc, number), land), "blocks-120" if (doc, number) in after else doc)):
            rows[place[:2]] += [(place, "land", names.get(d) or f"Congressional District {int(d[2:])}", "biennium", period, v, "final", through, said)
                                for d, v in sorted(held.items(), key=lambda x: -x[1])]
    folder = HERE / "figures"
    folder.mkdir(exist_ok=True)
    for state, held in rows.items():
        held.sort(key=lambda r: (r[0], r[4]))
        text = io.StringIO()
        csv.writer(text, lineterminator="\n").writerows([FIELDS, *held])
        (folder / f"{state}.csv.gz").write_bytes(gzip.compress(text.getvalue().encode(), 9, mtime=0))
    proof = json.loads((HERE / "proof.json").read_text()) if (HERE / "proof.json").exists() else {}
    proof["documents"] = [{"id": d, "url": u, "sha256": hashlib.sha256(fetch(u).read_bytes()).hexdigest()} for d, u in DOCS.items()]
    for table in proof.get("replay", ()):
        printed = tables[table["doc"]][2]
        table["places"] = {printed[n]: p for n, p in sorted(other[table["doc"].replace("-118", "-119")].items()) if n in printed}
        if not table["places"]:
            del table["places"]
    (HERE / "proof.json").write_text(json.dumps(proof, indent=1) + "\n", encoding="utf-8")
    print(f"{sum(map(len, rows.values())):,} rows for {len({r[0] for held in rows.values() for r in held}):,} places.")
    for kind, places in missing.items():
        print(f"{kind} has no row for {len(places):,} places, such as {', '.join(places[:8])}.")


if __name__ == "__main__":
    main()
