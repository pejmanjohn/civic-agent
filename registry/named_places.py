"""The places people name that have no government of their own, such as Bethesda and most of the Las Vegas Strip, and who runs
the ground there. Writes evidence/named-places.tsv.

The Census Bureau calls each a "census designated place" and draws it with the people who live there. None is a government, so none
has a row in the state files, a folder or a page. Next year, point SURVEY at the new table and update the hashes in the two files
named below.

    python3 -I registry/named_places.py --cache ~/.cache/government-roster
"""
import argparse
import csv
import hashlib
import json
import re
import runpy
import subprocess
import urllib.parse
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent
BUILD = runpy.run_path(str(ROOT / "build.py"))
# Residents of each place, and of its part in each county and each town. The hash is the one in the proof of us/about-people-and-homes.
SURVEY = "B01003"
PROOF = ROOT.parent / "places/us/about-people-and-homes/proof.json"
# What is at a point. Asked only for the places that are newer than the survey.
LOCATOR = "https://geocoding.geo.census.gov/geocoder/geographies/coordinates?"
KIND = re.compile(r" (?:CDP|comunidad|zona urbana)$")
GOVERNMENT = re.compile(r"^(?:city|town|village) of (?:the )?|(?: (?:city|town|village|borough|plantation|(?:charter )?township))+$")
COLUMNS = "geoid name state county town residents lat lon same_name"


def fetch(file, url):
    if not file.exists():
        subprocess.run(["curl", "-sSf", "--retry", "3", "-A", "civic-data-client/1.0", "-o", str(file), url], check=True)
    return file.read_bytes()


def bare(name):
    return re.sub(r"[^a-z0-9]+", " ", GOVERNMENT.sub("", BUILD["slug"](name).replace("-", " "))).strip()


def survey(cache, wanted):
    """(residents of each place, those of its part in each county, and in each town), by the Census code."""
    held, = [d for d in json.loads(PROOF.read_text())["documents"] if d["id"] == SURVEY]
    raw = fetch(cache / held["url"].rsplit("/", 1)[1], held["url"])
    if hashlib.sha256(raw).hexdigest() != held["sha256"]:
        raise ValueError("The survey table changed. Look at what is new, then update its hash.")
    whole, counties, towns = {}, defaultdict(dict), defaultdict(dict)
    for line in raw.decode().splitlines()[1:]:
        area, people, _ = line.split("|")
        level, _, code = area.partition("US")
        if level == "1600000" and code in wanted:
            whole[code] = int(people)
        elif level == "1550000" and code[:7] in wanted:         # State, place, county.
            counties[code[:7]][code[:2] + code[7:]] = int(people)
        elif level == "0700000" and code[:2] + code[10:] in wanted:     # State, county, town, place.
            towns[code[:2] + code[10:]][code[:10]] = int(people)
    return whole, counties, towns


def located(cache, place):
    """The county and the town at the middle of a place."""
    query = dict(x=float(place["INTPTLONG"]), y=float(place["INTPTLAT"]), benchmark="Public_AR_Current", vintage="Current_Current",
                 layers="Counties,County Subdivisions", format="json")
    folder = cache / "located"
    folder.mkdir(exist_ok=True)
    found = json.loads(fetch(folder / (place["GEOID"] + ".json"), LOCATOR + urllib.parse.urlencode(query)))["result"]["geographies"]
    return [x["GEOID"] for x in found["Counties"]], [x["GEOID"] for x in found["County Subdivisions"]]


def governments():
    """The registry's counties and towns by their area, and its cities and towns by state and name."""
    counties, towns, named = {}, {}, defaultdict(list)
    for file in sorted(ROOT.glob("??.csv")):
        for r in BUILD["text_rows"](file):
            if r["active"] == "N" or r["kind"] not in ("city", "town", "county"):
                continue
            if len(r["geoid"]) == 5:            # A county, a municipio of Puerto Rico, or a city that has the number of its county.
                counties[r["geoid"]] = r["id"]
            elif r["kind"] == "town" and r["geoid"]:
                towns[r["geoid"][:2] + r["geoid"][-5:] if file.stem == "ct" else r["geoid"]] = r["id"]
            if r["kind"] != "county":
                named[file.stem, bare(r["name"])].append((r["kind"] == "town", -int(r["population"] or 0), r["id"]))
    for r in BUILD["text_rows"](ROOT / "evidence" / "joined-counties.tsv", delimiter="\t"):
        counties.setdefault(r["geoid"], r["place"])
    return counties, towns, named


def build(cache):
    BUILD["inputs"](cache)
    places = {k: p for k, p in BUILD["gaz"](cache, "place").items() if p["FUNCSTAT"] == "S" and KIND.search(p["NAME"])}
    whole, in_county, in_town = survey(cache, places)
    counties, towns, named = governments()
    rows, newer = [], []
    for code, p in places.items():
        state, name = p["USPS"].lower(), KIND.sub("", p["NAME"])
        if code in whole:
            around, within = (sorted(held[code], key=lambda area: (-held[code][area], area)) for held in (in_county, in_town))
        else:
            around, within = located(cache, p)
            newer.append(code)
        # Connecticut's towns took the numbers of new regions in 2022. The last five digits are their own.
        within = [area[:2] + area[-5:] if state == "ct" else area for area in within]
        rows.append((code, name, state, "|".join(counties[c] for c in around if c in counties), "|".join(dict.fromkeys(towns[t] for t in within if t in towns)),
                     whole.get(code, ""), float(p["INTPTLAT"]), float(p["INTPTLONG"]), "|".join(held[-1] for held in sorted(named[state, bare(name)]))))
    return rows, newer


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--cache", type=Path, required=True)
    rows, newer = build(parser.parse_args().cache)
    BUILD["evidence"]("named-places.tsv", COLUMNS, rows)
    alone = Counter(r[2] for r in rows if not r[3] and not r[4])
    print(f"{len(rows):,} places with {sum(r[5] or 0 for r in rows):,} people. {len(newer)} are newer than the survey. "
          f"{sum(bool(r[8]) for r in rows):,} have the name of a city or town in their state. No county or town governs {sum(alone.values())}: {dict(alone)}")
