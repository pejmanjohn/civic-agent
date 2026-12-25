"""Which places each ZIP code area touches, from the Census Bureau's 2020 relationship files, into zips/areas.csv.

A ZIP code is a set of mail routes and has no border. The Census Bureau draws areas that come close, and says how much land each
shares with every city, town and county. It gives no area to a ZIP code that only serves post office boxes or one building.

    python3 -I registry/zips.py --cache ~/.cache/government-roster
"""
import argparse
import csv
import hashlib
import re
import subprocess
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent
URL = "https://www2.census.gov/geo/docs/maps-data/data/rel2020/zcta520/"
FILES = {"place": ("tab20_zcta520_place20_natl.txt", "698a5dad71ed419411677d0ffd8ecd9331067f59c472cdd239b92c12f698285d"),
         "cousub": ("tab20_zcta520_cousub20_natl.txt", "406d2f1b11692a185e930e53f63a68951e5b64dbb7b0cf201a934a8e54aee27b"),
         "county": ("tab20_zcta520_county20_natl.txt", "3ed41278d637dc249e0323306f68be8a6c234e3090f4de88ef328dee71aeaaaf")}
SLIVER = 0.01   # Of the area's land and of the place's. Two maps drawn apart never meet exactly.
ALONE = 0.9     # Of the area's land. Above it, a ZIP code opens its one town.
# A city that merged with its county keeps the towns inside it apart. The files name what is left "balance", with a number of its own.
MERGED = {"4752006": "4752004", "2148006": "2148003", "1836003": "1836000", "1304204": "1304200", "1303440": "1303436",
          "0947515": "0947500", "2148000": "2148003", "3011397": "3011390"}
WASHINGTON = "1150000"
KIND = re.compile(r"^(?:town|city|village) of |(?: (?:city|town|village|borough|township|municipality|charter township|unified government|cdp))+$")


def bare(name):
    """A name without what kind of place it is, for the few that only a name can match."""
    return re.sub("[^a-z]", "", KIND.sub("", name.lower()))




def rows(cache, kind):
    name, wanted = FILES[kind]
    file = cache / name
    if not file.exists():
        cache.mkdir(parents=True, exist_ok=True)
        subprocess.run(["curl", "-sSf", "-A", "civic-data-client/1.0", "-o", str(file), URL + name], check=True)
    if hashlib.sha256(file.read_bytes()).hexdigest() != wanted:
        raise ValueError(f"{name} changed. Look at what is new, then update its hash.")
    with file.open(encoding="utf-8-sig", newline="") as stream:
        for r in csv.DictReader(stream, delimiter="|"):
            code, area = r["GEOID_ZCTA5_20"], r[f"GEOID_{kind.upper()}_20"]
            if code and area and int(r["AREALAND_PART"]) > 0:
                yield code, MERGED.get(area, area), bare(r[f"NAMELSAD_{kind.upper()}_20"]), int(r["AREALAND_PART"]), int(r["AREALAND_ZCTA5_20"]), int(r[f"AREALAND_{kind.upper()}_20"])


def registered():
    """The registry's places by their census area: seven digits for a city, ten for a town, five for a county."""
    found = {}
    for file in sorted(ROOT.glob("??.csv")):
        with file.open(encoding="utf-8", newline="") as stream:
            for r in csv.DictReader(stream):
                if r["active"] != "N" and (r["kind"] in ("city", "town", "county") or r["id"] == "dc"):
                    # Connecticut's towns took the numbers of new regions in 2022. The last five digits are their own.
                    area = WASHINGTON if r["id"] == "dc" else "09" + r["geoid"][-5:] if r["id"].startswith("ct/") and r["kind"] == "town" and r["geoid"] else r["geoid"]
                    found[area or r["id"]] = (r["id"], "city" if r["id"] == "dc" else r["kind"], int(r["population"] or 0), bare(r["name"]))
    return found


def build(cache):
    pieces = [(kind, *row) for kind in FILES for row in rows(cache, kind)]
    areas = registered()
    here = {area[:2] + area[-5:] if kind == "cousub" and area.startswith("09") else area for kind, _, area, *_ in pieces}
    # A place that became a city, or took a new number, since 2020 goes by its name when one area in its state has it.
    named = defaultdict(set)
    for kind, _, area, name, *_ in pieces:
        if kind != "county" and area not in areas:
            named[area[:2], name].add(area)
    state = {area[:2]: held[0][:2] for area, held in areas.items() if area[0].isdigit() and held[1] == "county"}
    fips = {v: k for k, v in state.items()}
    for area, held in list(areas.items()):
        alike = named.get((fips.get(held[0][:2]), held[3]), ())
        alike = [a for a in alike if len(a) == 7] or list(alike)   # A city of Massachusetts is in both files.
        if area not in here and held[1] != "county" and len(alike) == 1:
            areas[alike[0]] = held
    touched = defaultdict(dict)
    for kind, code, area, _, part, whole, own in pieces:
        held = areas.get(area[:2] + area[-5:] if kind == "cousub" and area.startswith("09") else area)
        if held and (part >= SLIVER * whole or part >= SLIVER * own and held[1] != "county"):
            # Nobody publishes how many people live in each piece. Spread evenly, this puts the likeliest place first.
            touched[code][held[0]] = (held[1] == "county", -held[2] * part / own, part / whole)
    return touched, {held[0] for held in areas.values()} - {p for held in touched.values() for p in held}


def write(touched):
    with (ROOT / "zips" / "areas.csv").open("w", encoding="utf-8", newline="") as stream:
        out = csv.writer(stream, lineterminator="\n")
        out.writerow(["zip", "places", "alone"])
        for code, held in sorted(touched.items()):
            order = sorted(held, key=lambda p: held[p][:2] + (p,))
            towns = [p for p in order if not held[p][0]]
            if order:
                out.writerow([code, "|".join(order), "Y" if len(towns) == 1 and held[towns[0]][2] >= ALONE else ""])


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--cache", type=Path, required=True)
    touched, missed = build(parser.parse_args().cache)
    write(touched)
    print(f"{len(touched):,} ZIP code areas. No area touches {len(missed)} places: {', '.join(sorted(missed)[:40])}")
