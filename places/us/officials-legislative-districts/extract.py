"""Rebuild figures/: the land each city, town, county and school district has in each state legislative district.

    python3 -I extract.py [folder with the downloads]

The Census Bureau has a table of the 2024 districts and every place. Its list of blocks for 2026 differs only in Michigan's
Senate, Minnesota and Mississippi, and this stops if that is no longer so. There it adds up the land of every census block, the
way us/officials-house-districts does, and first shows that the blocks give the Bureau's own numbers for 2024.
"""
import csv
import gzip
import hashlib
import io
import json
import re
import runpy
import zipfile
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent
HOUSE = runpy.run_path(str(HERE.parent / "officials-house-districts" / "extract.py"))
CENSUS, REL, RDO, FIELDS, fetch, lines = (HOUSE[k] for k in ("CENSUS", "REL", "RDO", "FIELDS", "fetch", "lines"))
TABLES = {doc.split("-")[0]: (doc, *rest) for doc, rest in HOUSE["TABLES"].items()}
CHAMBERS = {"upper": "sldu", "lower": "sldl"}
CHANGED = {("26", "upper"), ("27", "upper"), ("27", "lower"), ("28", "upper"), ("28", "lower")}
# Until this day the people elected on the 2024 lines sit. Mississippi voted on its new lines in November 2025.
OLD_UNTIL = {"26": "2027-01-01", "27": "2027-01-04", "28": "2026-01-06"}
DOCS = {f"{chamber}-{places}": f"{REL}cd-sld/tab20_{file}202420_{table}_natl.txt" for chamber, file in CHAMBERS.items() for places, (_, table, _, _) in TABLES.items()}
BLOCKS = {(chamber, year): f"{RDO}{folder}/{file}{year % 100}.zip" for chamber, file in CHAMBERS.items()
          for year, folder in ((2024, "2025/2024-state-legislative-bef"), (2026, "2027/2026-state-legislative-bef"))}
DOCS |= {f"{chamber}-blocks-{year}": url for (chamber, year), url in BLOCKS.items()}
STATES = {"26": ("MI", "Michigan"), "27": ("MN", "Minnesota"), "28": ("MS", "")}
HELP = HOUSE["HELP"]
HELP.clear()
for _code, (_short, _towns) in STATES.items():
    HELP["in-" + _code] = f"{CENSUS}geo/docs/maps-data/data/baf2020/BlockAssign_ST{_code}_{_short}.zip"
    HELP["land-" + _code] = f"{REL}t10t20/TAB2010_TAB2020_ST{_code}.zip"
    if _towns:
        HELP["towns-" + _code] = f"{CENSUS}programs-surveys/decennial/2020/data/01-Redistricting_File--PL_94-171/{_towns}/{_short.lower()}2020.pl.zip"


def official(doc):
    """What the Bureau's table says: census code -> district -> square meters of land."""
    chamber, places = doc.split("-")
    district, end = f"GEOID_{CHAMBERS[chamber].upper()}2024_20", TABLES[places][2]
    land, printed = defaultdict(dict), {}
    for row in csv.DictReader(lines(DOCS[doc]), delimiter="|"):
        number, part = row["GEOID_" + end], int(row["AREALAND_PART"] or 0)
        if number and part and row[district] and not row[district].endswith("ZZZ"):
            short = number[-5:] if end == "COUSUB_20" and number[:2] == "09" else number
            printed[short] = number
            land[short][row[district]] = part
    return land, printed


def blocks(chamber):
    """The blocks of the states that changed, in both years. Stops when another state changed too."""
    found = []
    for year in (2024, 2026):
        with zipfile.ZipFile(fetch(BLOCKS[chamber, year])) as archive:
            name, = [n for n in archive.namelist() if n.startswith("National")]
            held = archive.read(name).decode("ascii").replace('"', "").splitlines()[1:]
        found.append({line[:15]: line[line.rindex(",") + 1:].strip() for line in held})
    old, new = found
    states = {block[:2] for block, district in new.items() if old.get(block) != district}
    if states != {code for code, half in CHANGED if half == chamber} or old.keys() != new.keys():
        raise SystemExit(f"{chamber}: the Bureau's lists of blocks differ in {sorted(states)}")
    return [{block: block[:2] + district for block, district in held.items() if block[:2] in states} for held in found]


def added(code, *maps):
    """The same thing as official(), added up from blocks, once for each list of blocks and districts."""
    held = [defaultdict(lambda: defaultdict(int)) for _ in maps]
    land, inside = HOUSE["pieces"](code)
    for block, area in land.items():
        for found, district in zip(held, maps):
            if area and not district[block].endswith("ZZZ"):
                for doc, number in inside[block]:
                    found[doc.split("-")[0], number][district[block]] += area
    return [{place: dict(parts) for place, parts in found.items()} for found in held]


def main():
    known, other = HOUSE["registry"]()
    # The Bureau's table has D.C. as a county. Its wards elect the Council, which does a legislature's work.
    known["counties-119", "11001"] = other["counties-119"]["11001"] = "dc"
    with ThreadPoolExecutor(4) as pool:
        list(pool.map(fetch, [*DOCS.values(), *HELP.values()]))
    with ProcessPoolExecutor(4) as pool:
        lists = dict(zip(CHAMBERS, pool.map(blocks, CHAMBERS)))
        jobs = {(code, chamber): pool.submit(added, code, *({b: d for b, d in held.items() if b[:2] == code} for held in lists[chamber])) for code, chamber in sorted(CHANGED)}
        summed = {key: job.result() for key, job in jobs.items()}
        tables = dict(zip(DOCS, pool.map(official, [d for d in DOCS if "blocks" not in d])))
    rows, tried, missing = defaultdict(list), 0, defaultdict(set)
    for (their_doc, number), place in known.items():
        places = their_doc.split("-")[0]
        code = next((c for c, (short, _) in STATES.items() if short.lower() == place[:2]), "")
        for chamber in CHAMBERS:
            land, doc = tables[f"{chamber}-{places}"][0].get(number), f"{chamber}-{places}"
            if not land:
                missing[places, chamber].add(place)
                continue
            editions = [("2024", "", land, doc)]
            if (code, chamber) in CHANGED:
                old, new = (held.get((places, number), {}) for held in summed[code, chamber])
                if old != land:
                    raise SystemExit(f"{doc} {number}: blocks give {old}, the Bureau prints {land}")
                tried += 1
                if new != old:
                    editions = [("2024", OLD_UNTIL[code], land, doc), ("2026", "", new, chamber + "-blocks-2026")]
            rows[place[:2]] += [(place, chamber, d, "calendar_year", period, v, "final", through, said)
                                for period, through, held, said in editions for d, v in sorted(held.items(), key=lambda x: (-x[1], x[0]))]
    print(f"In the changed states, blocks give the Bureau's own 2024 numbers all {tried:,} times.")
    folder = HERE / "figures"
    folder.mkdir(exist_ok=True)
    for state, held in rows.items():
        held.sort(key=lambda r: (r[0], r[1] == "lower", r[4]))
        text = io.StringIO()
        csv.writer(text, lineterminator="\n").writerows([FIELDS, *held])
        (folder / f"{state}.csv.gz").write_bytes(gzip.compress(text.getvalue().encode(), 9, mtime=0))
    path = HERE / "proof.json"
    proof = json.loads(path.read_text()) if path.exists() else {}
    proof["documents"] = [{"id": d, "url": u, "sha256": hashlib.sha256(fetch(u).read_bytes()).hexdigest()} for d, u in DOCS.items()]
    proof["replay"] = []
    for chamber, file in CHAMBERS.items():
        for places, (their_doc, _, end, kinds) in TABLES.items():
            printed = tables[f"{chamber}-{places}"][1]
            names = {printed[n]: p for n, p in sorted(other[their_doc].items()) if n in printed}
            proof["replay"].append({"doc": f"{chamber}-{places}", "id_column": "GEOID_" + end, "matches": "geoid", **({} if len(kinds) > 1 else {"kind": min(kinds)}),
                                    "period": "2024", "category_column": f"GEOID_{file.upper()}2024_20", "columns": {chamber: "AREALAND_PART"}, **({"places": names} if names else {})})
    path.write_text(json.dumps(proof, indent=1) + "\n", encoding="utf-8")
    print(f"{sum(map(len, rows.values())):,} rows for {len({r[0] for held in rows.values() for r in held}):,} places.")
    for (places, chamber), held in missing.items():
        print(f"{chamber}-{places} has no row for {len(held):,}, such as {', '.join(sorted(held)[:6])}.")


if __name__ == "__main__":
    main()
