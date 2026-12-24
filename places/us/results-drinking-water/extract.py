"""Run with python3 -I extract.py [download directory outside the repository]."""
import csv
import hashlib
import io
import json
import random
import re
import shutil
import sys
import unicodedata
import zipfile
from collections import Counter, defaultdict
from datetime import date
from pathlib import Path
from urllib.request import Request, urlopen

HERE = Path(__file__).resolve().parent
BASE = "https://echo.epa.gov/files/echodownloads/"
SEARCH = "SDWA_system_search_download.zip"
PERIOD = "2026-09"
START, END = date(2021, 10, 1), date(2026, 9, 30)


def download(cache, filename, remote):
    path = cache / filename
    if not path.exists():
        temp = path.with_suffix(".part")
        req = Request(BASE + remote, headers={"User-Agent": "civic-data-client/1.0"})
        with urlopen(req, timeout=180) as response, temp.open("wb") as out:
            shutil.copyfileobj(response, out)
        with zipfile.ZipFile(temp):
            temp.replace(path)
    return path


def rows(archive, table):
    with archive.open("SDWA_" + table + ".csv") as source:
        yield from csv.DictReader(io.TextIOWrapper(source, encoding="latin1", newline=""))


def norm(name):
    return re.sub("[^a-z0-9]", "", unicodedata.normalize("NFKD", name.lower()))


def places():
    index = defaultdict(set)
    for path in (HERE.parents[2] / "registry").glob("??.csv"):
        data = list(csv.DictReader(path.open()))
        counties = {r["id"]: r["geoid"] for r in data if r["kind"] == "county" and r["active"] == "Y"}
        for r in data:
            if r["kind"] not in ("city", "town") or r["active"] != "Y":
                continue
            name = r["name"].removesuffix(" Town") if r["function"] == "Town" else r["name"]
            for county in r["county"].split("|"):
                if county in counties:
                    index[path.stem.upper(), counties[county], norm(name)].add(r["id"])
    return index


def municipal(name, system):
    system = norm(system)
    labels = {name, "cityof" + name, name + "cityof", "townof" + name, name + "townof",
              "villageof" + name, name + "villageof"}
    suffixes = ("", "waterdepartment", "waterdept", "waterworks", "watersystem",
                "publicwatersystem", "pws", "municipalwater", "municipalwatersystem")
    return any(system == label + suffix for label in labels for suffix in suffixes)


def systems(archive, omitted):
    registry = places()
    active = {}
    for r in rows(archive, "PUB_WATER_SYSTEMS"):
        if r["SUBMISSIONYEARQUARTER"] != "2026Q3":
            raise ValueError("Review the new EPA release and five-year window")
        if (r["PWS_ACTIVITY_CODE"], r["PWS_TYPE_CODE"], r["OWNER_TYPE_CODE"]) != ("A", "CWS", "L"):
            continue
        pid = r["PWSID"]
        pop = r["POPULATION_SERVED_COUNT"]
        if r["SUBMISSION_STATUS_CODE"] != "Y" or r["IS_WHOLESALER_IND"] != "N" or not pop.isdigit() or int(pop) <= 0:
            omitted.writerow([pid, "wholesaler, unaccepted inventory or missing population"])
            continue
        active[pid] = (r["PWS_NAME"], pop)
    cities, counties = defaultdict(set), defaultdict(set)
    for r in rows(archive, "GEOGRAPHIC_AREAS"):
        pid = r["PWSID"]
        if pid not in active:
            continue
        if r["AREA_TYPE_CODE"] == "CN":
            counties[pid].add(r["ANSI_ENTITY_CODE"])
        if r["AREA_TYPE_CODE"] == "CT":
            cities[pid].add((r["STATE_SERVED"], norm(r["CITY_SERVED"])))
    state_ids = {st: fips[:2] for st, fips, _ in registry}
    matched = {}
    for pid, (system, pop) in active.items():
        if len(cities[pid]) != 1 or len(counties[pid]) != 1:
            omitted.writerow([pid, "need one city and one county served"])
            continue
        (st, name), = cities[pid]
        county, = counties[pid]
        fips = state_ids.get(st, "") + county
        ids = registry[st, fips, name]
        if not name or not st or not pid.startswith(st) or len(ids) != 1 or not municipal(name, system):
            omitted.writerow([pid, "no unique city, county and municipal system name match"])
            continue
        matched[pid] = next(iter(ids)), pop, fips, name
    return matched


def violations(archive, matched):
    events = defaultdict(dict)
    unknown = set()
    with archive.open("SDWA_VIOLATIONS_ENFORCEMENT.csv") as f:
        data = csv.reader(io.TextIOWrapper(f, encoding="latin1", newline=""))
        header = next(data)
        enforcement = header.index("ENFORCEMENT_ID")
        pi, vi, bi, hi, si = [header.index(k) for k in ("PWSID", "VIOLATION_ID", "NON_COMPL_PER_BEGIN_DATE",
                                                       "IS_HEALTH_BASED_IND", "VIOLATION_STATUS")]
        for row in data:
            pid = row[pi]
            if pid not in matched or row[hi] == "N":
                continue
            if not row[vi] and row[enforcement] and not row[hi] and not row[bi]:
                continue
            if not row[bi]:
                unknown.add(pid)
                continue
            month, day, year = map(int, row[bi].split("/"))
            if not START <= date(year, month, day) <= END:
                continue
            key, status = row[vi], row[si]
            if not key or row[hi] != "Y" or status not in {"Resolved", "Addressed", "Unaddressed"}:
                unknown.add(pid)
                continue
            if events[pid].setdefault(key, status) != status:
                unknown.add(pid)
    return events, unknown


def compare(cache, matched):
    path = download(cache, "search.zip", SEARCH)
    sample = random.Random(20261224).sample(sorted(matched), 12)
    if len({matched[pid][0] for pid in sample}) != 12:
        raise ValueError("Select twelve different places")
    found = {}
    with zipfile.ZipFile(path) as z:
        for r in rows(z, "SYSTEM_SEARCH"):
            pid = r["PWSID"]
            if pid in matched:
                found[pid] = r["POPULATION_SERVED_COUNT"], r["FIPS_CODES"], norm(r["CITIES_SERVED"])
    for pid, (_, pop, _, _) in matched.items():
        if found[pid][0] != pop:
            raise ValueError("Review EPA population for " + pid)
    with (cache / "water-sample.csv").open("w") as f:
        writer = csv.writer(f)
        writer.writerow(["place", "PWSID", "inventory", "search", "same county and city"])
        for pid in sample:
            place, pop, fips, city = matched[pid]
            writer.writerow([place, pid, pop, found[pid][0], found[pid][1:] == (fips, city)])
            if found[pid] != (pop, fips, city):
                raise ValueError("Review EPA system search for " + pid)
    return hashlib.sha256(path.read_bytes()).hexdigest()


def build(cache):
    remote = "SDWA_latest_downloads.zip"
    path = download(cache, "water.zip", remote)
    with zipfile.ZipFile(path) as archive, (cache / "water-exclusions.csv").open("w") as f:
        omitted = csv.writer(f)
        omitted.writerow(["PWSID", "reason"])
        matched = systems(archive, omitted)
        events, unknown = violations(archive, matched)
        for pid in sorted(unknown):
            omitted.writerow([pid, "missing or ambiguous violation history"])
            del matched[pid]
    search_digest = compare(cache, matched)
    totals, checks, figures = [], [], []
    number = Counter(v[0] for v in matched.values())
    states = set()
    for pid, (place, pop, _, _) in sorted(matched.items()):
        category = "Water system " + pid if number[place] > 1 else ""
        count = len(events[pid])
        unresolved = sum(s != "Resolved" for s in events[pid].values())
        for measure, value, status in (("people_served", pop, "estimated"), ("health_violations", count, "final"),
                                       ("still_open", unresolved, "final")):
            doc = "search" if measure == "people_served" else "sdwis"
            figures.append((place, measure, category, "month", PERIOD, value, status, END.isoformat(), doc))
        ref = dict(place=place, measure="people_served", period=PERIOD, category=category)
        printed = dict(doc="search", file="SDWA_SYSTEM_SEARCH.csv", row=pid,
                       column="POPULATION_SERVED_COUNT", as_printed=pop)
        if pid[:2] in states:
            continue
        if len(totals) < 2:
            totals.append(dict(says="Total people served by " + pid, adds_up=ref, **printed))
        elif len(checks) < 14 or pid[:2] in {"NY", "MA", "WI"}:
            checks.append(dict(**ref, **printed))
        states.add(pid[:2])
    with path.open("rb") as file:
        digest = hashlib.file_digest(file, "sha256").hexdigest()
    documents = [dict(id="sdwis", url=BASE + remote, sha256=digest),
                 dict(id="search", url=BASE + SEARCH, sha256=search_digest)]
    replay = dict(doc="search", file="SDWA_SYSTEM_SEARCH.csv", id_column="PWSID", matches="id",
                  places={pid: matched[pid][0] for pid in sorted(matched) if number[matched[pid][0]] == 1},
                  where={"PWS_TYPE_CODE": "CWS", "OWNER_TYPE_CODE": "L", "PWS_ACTIVITY_CODE": "A"},
                  period=PERIOD, columns={"people_served": "POPULATION_SERVED_COUNT"})
    proof = dict(documents=documents, totals=totals, checks=checks, replay=replay)
    (HERE / "proof.json").write_text(json.dumps(proof, indent=2) + "\n")
    with (HERE / "figures.csv").open("w", newline="") as output:
        writer = csv.writer(output, lineterminator="\n")
        writer.writerow("place measure category period_type period value status through doc".split())
        writer.writerows(sorted(figures))
    print(len(matched), "systems", len(set(v[0] for v in matched.values())), "places", len(states), "states")


if __name__ == "__main__":
    cache = Path(sys.argv[1]) if len(sys.argv) > 1 else Path.home() / ".cache" / "civic" / "downloads" / "results-drinking-water"
    cache.mkdir(mode=0o700, parents=True, exist_ok=True)
    build(cache)
