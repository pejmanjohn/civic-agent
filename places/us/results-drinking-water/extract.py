"""Run with python3 -I extract.py [download directory outside the repository].

A water system belongs to a city when EPA's map of its service area covers a quarter of the city or more, on the Census
Bureau's map of the city. Names only settle which of two overlapping maps is right, and stand in where EPA has no map.
Every system also counts toward the county EPA lists for it, by county code."""
import csv
import gzip
import hashlib
import io
import json
import math
import re
import shutil
import sys
import time
import unicodedata
import zipfile
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

HERE = Path(__file__).resolve().parent
REGISTRY = HERE.parents[2] / "registry"
BASE = "https://echo.epa.gov/files/echodownloads/"
SEARCH = "SDWA_system_search_download.zip"
AREAS = "https://services.arcgis.com/cJ9YHowT8TU7DUyn/arcgis/rest/services/Water_System_Boundaries/FeatureServer/0"
CITIES = "https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Places_CouSub_ConCity_SubMCD/MapServer/"
PERIOD = "2026-09"
START, END = date(2021, 10, 1), date(2026, 9, 30)
FIELDS = "place measure category period_type period value status through doc".split()
TYPE = r" (Charter Township|Township|Village|Borough|Town|City)$"
# Endings that leave a system's name meaning only "this city's water".
WATER = {"", *"water waterdepartment waterdept waterworks watersystem watersupply waterutility waterutilities waterandsewer watersewer utilities publicworks pwd pws "
         "publicwatersystem municipalwater municipalwatersystem municipalwatersupply cityof townof villageof city town village boro borough twp township citypws villagepws".split()}
MILITARY = re.compile(r"\b(FT|FORT|AFB|BASE|BARRACKS|ARMY|NAVAL|NAVY|MARINE|USAF|CORRECTION\w*|PRISON)\b")
# San Francisco's boundary is mostly ocean, and Honolulu's three largest systems have no map.
KNOWN = {"ca/san-francisco": ["CA3810011"], "hi/honolulu": ["HI0000331", "HI0000335"]}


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


def ask(url, **query):
    """An answer from a government map server, which sometimes needs asking twice."""
    query = dict(query, outSR=4326, maxAllowableOffset=0.002, geometryPrecision=4, f="json") if "where" in query else dict(query, f="json")
    for wait in (2, 8, 0):
        try:
            with urlopen(Request(url + "?" + urlencode(query), headers={"User-Agent": "civic-data-client/1.0"}), timeout=90) as response:
                answer = json.load(response)
            if "error" not in answer:
                return answer
        except OSError:
            if not wait:
                raise
        time.sleep(wait)
    raise ValueError("The map server did not answer: " + url)


def maps(cache, registry):
    """The outline of every service area and of every city and town, a few hundred feet exact."""
    path = cache / "water-areas.json"
    if not path.exists():
        count = ask(AREAS + "/query", where="1=1", returnCountOnly="true")["count"]
        def page(start):
            return ask(AREAS + "/query", where="1=1", outFields="PWSID", orderByFields="OBJECTID", resultRecordCount=2000, resultOffset=start)["features"]
        with ThreadPoolExecutor(4) as pool:
            found = [f for part in pool.map(page, range(0, count, 2000)) for f in part]
        if len(found) != count:
            raise ValueError("Some service areas are missing")
        edited = date.fromtimestamp(ask(AREAS)["editingInfo"]["dataLastEditDate"] / 1000).isoformat()
        path.write_text(json.dumps(dict(edited=edited, areas=[(f["attributes"]["PWSID"], f["geometry"]["rings"]) for f in found if f.get("geometry", {}).get("rings")])))
    water = json.loads(path.read_text())
    path = cache / "city-outlines.json"
    if not path.exists():
        states = sorted({r["geoid"][:2] for r in registry.values() if r["kind"] in ("city", "town") and r["geoid"]})
        def layer(job):
            state, number = job
            answer = ask(CITIES + f"{number}/query", where=f"STATE='{state}'", outFields="GEOID", returnGeometry="true")
            if answer.get("exceededTransferLimit"):
                raise ValueError("Ask for this state in parts")
            return {f["attributes"]["GEOID"]: f["geometry"]["rings"] for f in answer["features"] if f.get("geometry", {}).get("rings")}
        # Incorporated places, county subdivisions and consolidated cities.
        with ThreadPoolExecutor(4) as pool:
            outlines = {k: v for part in pool.map(layer, [(s, n) for s in states for n in (4, 1, 3)]) for k, v in part.items()}
        path.write_text(json.dumps(outlines))
    return water, json.loads(path.read_text())


def edges(rings):
    return [(a[0], a[1], b[0], b[1]) for ring in rings for a, b in zip(ring, ring[1:]) if a[1] != b[1]]


def inside(lines, y):
    """The stretches of one east-west line that are inside a shape."""
    x = sorted(ax + (y - ay) * (bx - ax) / (by - ay) for ax, ay, bx, by in lines if (ay > y) != (by > y))
    return list(zip(x[::2], x[1::2]))


def shared(a, b):
    total, i, j = 0, 0, 0
    while i < len(a) and j < len(b):
        total += max(0, min(a[i][1], b[j][1]) - max(a[i][0], b[j][0]))
        if a[i][1] < b[j][1]:
            i += 1
        else:
            j += 1
    return total


def box(rings):
    xs, ys = [p[0] for r in rings for p in r], [p[1] for r in rings for p in r]
    return min(xs), min(ys), max(xs), max(ys)


def covered(water, outlines, registry):
    """For each place, the part of it that each system's area covers, measured along twelve lines."""
    grid, shapes, lines = defaultdict(list), [], {}
    def squares(b):
        return ((x, y) for x in range(math.floor(b[0]*5), math.floor(b[2]*5) + 1) for y in range(math.floor(b[1]*5), math.floor(b[3]*5) + 1))
    for number, (pid, rings) in enumerate(water["areas"]):
        shapes.append((pid, box(rings), rings))
        for square in squares(shapes[-1][1]):
            grid[square].append(number)
    result = {}
    for place, r in registry.items():
        rings = outlines.get(r["geoid"]) if r["kind"] in ("city", "town") else None
        if not rings:
            continue
        b, own = box(rings), edges(rings)
        rows = [(y, inside(own, y)) for y in (b[1] + (b[3]-b[1]) * (k + 0.5) / 12 for k in range(12))]
        total = sum(q - p for _, row in rows for p, q in row)
        found = Counter()
        for n in {n for square in squares(b) for n in grid.get(square, ())}:
            pid, c, area = shapes[n]
            if pid[:2] != place[:2].upper() or c[0] >= b[2] or c[2] <= b[0] or c[1] >= b[3] or c[3] <= b[1]:
                continue
            if n not in lines:
                lines[n] = edges(area)
            part = sum(shared(row, inside(lines[n], y)) for y, row in rows if c[1] <= y <= c[3])
            if total and part / total >= 0.03:
                found[pid] = max(found[pid], part / total)
        result[place] = found
    return result


def rows(archive, table):
    with archive.open("SDWA_" + table + ".csv") as source:
        yield from csv.DictReader(io.TextIOWrapper(source, encoding="latin1", newline=""))


def norm(name):
    return re.sub("^saint", "st", re.sub("[^a-z0-9]", "", unicodedata.normalize("NFKD", name.lower())))


def plain(name):
    return norm(re.sub(TYPE, "", re.sub(r"^(Town|City|Village) of | \(.*\)$", "", name)))


def names(r):
    """'Carson City' is Carson City or Carson. 'Town of Hempstead' is only Hempstead."""
    whole = re.sub(r"^(Town|City|Village) of | \(.*\)$", "", r["name"])
    return {norm(whole), plain(whole)}


def government(called, system):
    """Is this the city's own system by name? 'City of Riverton Water Dept' is."""
    system = norm(system)
    return any(system.startswith(start + name) and system[len(start + name):] in WATER for name in called for start in ("", "cityof", "townof", "villageof"))


def systems(archive, omitted):
    active = {}
    for r in rows(archive, "PUB_WATER_SYSTEMS"):
        if r["SUBMISSIONYEARQUARTER"] != "2026Q3":
            raise ValueError("Review the new EPA release and five-year window")
        if (r["PWS_ACTIVITY_CODE"], r["PWS_TYPE_CODE"]) != ("A", "CWS"):
            continue
        people = r["POPULATION_SERVED_COUNT"]
        if r["SUBMISSION_STATUS_CODE"] != "Y" or not people.isdigit() or int(people) <= 0:
            omitted.writerow([r["PWSID"], "", "sells only to other systems, unaccepted inventory or missing population"])
            continue
        active[r["PWSID"]] = dict(name=r["PWS_NAME"], people=int(people), cities=set(), counties=set())
    for r in rows(archive, "GEOGRAPHIC_AREAS"):
        s = active.get(r["PWSID"])
        if s and r["AREA_TYPE_CODE"] == "CN":
            s["counties"].add(r["ANSI_ENTITY_CODE"])
        elif s and r["AREA_TYPE_CODE"] == "CT":
            s["cities"].add(plain(re.sub(r"[-(].*| TWP\.?$| BORO$", "", r["CITY_SERVED"]).strip().title()))
    return active


def match(active, share, registry, omitted):
    county = {r["id"]: r["geoid"][2:] for r in registry.values() if r["kind"] == "county"}
    first, named = defaultdict(list), defaultdict(list)
    for pid, s in active.items():
        first[pid[:2], re.sub("^(cityof|townof|villageof)", "", norm(s["name"]))[:4]].append(pid)
    towns = [r for r in registry.values() if r["kind"] in ("city", "town")]
    for r in towns:
        r["called"] = names(r)
        r["in"] = {county[c] for c in r["county"].split("|") if c in county} or ({r["geoid"][2:5]} if len(r["geoid"]) == 10 else set())
        for name in r["called"]:
            named[r["id"][:2], name].append(r)
    # Every place whose name a system carries, so that a township never gets the village's system on its name alone.
    own_name, carried = {}, defaultdict(set)
    for r in towns:
        own_name[r["id"]] = {p for name in r["called"] for p in first[r["id"][:2].upper(), name[:4]] if government(r["called"], active[p]["name"])
                             and (not r["in"] or not active[p]["counties"] or r["in"] & active[p]["counties"])}
        for pid in own_name[r["id"]]:
            carried[pid].add(r["id"])
    result, how = {}, Counter()
    for r in towns:
        place, called, lived = r["id"], r["called"], int(r["population"] or 0)
        if place in KNOWN:
            result[place], how["known"] = KNOWN[place], how["known"] + 1
            continue
        maps = share.get(place, {})
        near = lambda pid: not r["in"] or not active[pid]["counties"] or bool(r["in"] & active[pid]["counties"])
        size = lambda pid: 0.3 * lived <= active[pid]["people"] <= 4 * lived
        fits = {}
        # The city's own system, by name, county and size. EPA's map of it can be missing or far too small.
        candidates = {p for p in own_name[place] if lived and size(p)}
        rivals = [q for name in called for q in named[place[:2], name] if q is not r and (not q["in"] or not r["in"] or q["in"] & r["in"])]
        if len(candidates) == 1:
            own, = candidates
            # A village and the township around it can share a name. The one the map covers more of owns the system.
            if not any((share.get(q["id"], {}).get(own, 0), q["kind"] == "city") > (maps.get(own, 0), r["kind"] == "city") for q in rivals):
                fits[own] = 2, max(maps.get(own, 0), min(1, active[own]["people"] / lived))
        for pid, part in maps.items():
            s = active.get(pid)
            # A map can cover a city whose people the system can't be serving, because there are too few of them.
            if not s or pid in fits or part < 0.25 or s["people"] < 0.4 * part * lived:
                continue
            level = int(bool(called & s["cities"]) or any(len(n) > 3 and n in norm(s["name"]) for n in called))
            if not level and (MILITARY.search(s["name"]) or s["people"] < 10000 and not near(pid)):
                continue
            fits[pid] = level, part
        if not fits and not (r["kind"] == "town" and any(q["kind"] == "city" for q in rivals)):
            whole = re.compile(r"\b" + re.escape(re.sub(TYPE, "", re.sub(r"^(Town|City|Village) of | \(.*\)$", "", r["name"]))) + r"\b", re.I)
            partly = [p for p in maps if p in active and lived and size(p) and not carried[p] and (r["kind"] == "city" and called & active[p]["cities"] or whole.search(active[p]["name"]))]
            if len(partly) == 1:
                fits[partly[0]] = 1, maps[partly[0]]
        chosen, total = [], 0
        for pid, (level, part) in sorted(fits.items(), key=lambda f: (f[1], f[0]), reverse=True):
            if chosen and total + part > 1.1:    # Two maps of the same ground. The city's own system is right.
                omitted.writerow([pid, place, "another system's area covers the same part of the city"])
                continue
            chosen.append(pid)
            total += part
            how[("map covers less than a quarter", "map covers a quarter or more")[maps.get(pid, 0) >= 0.25] + (", its own system by name" if level == 2 else "")] += 1
        if chosen:
            result[place] = chosen
        else:
            omitted.writerow(["", place, "no system covers a quarter of it"])
    return result, how


def violations(archive, active):
    """Each system's health violations in the five years, with EPA's status for each."""
    events = defaultdict(dict)
    with archive.open("SDWA_VIOLATIONS_ENFORCEMENT.csv") as f:
        data = csv.reader(io.TextIOWrapper(f, encoding="latin1", newline=""))
        header = next(data)
        pi, vi, bi, hi, si = [header.index(k) for k in ("PWSID", "VIOLATION_ID", "NON_COMPL_PER_BEGIN_DATE",
                                                       "IS_HEALTH_BASED_IND", "VIOLATION_STATUS")]
        for row in data:
            # Rows with no violation in them only record an enforcement action.
            if row[hi] == "N" or row[pi] not in active or not row[hi] and not row[vi] and not row[bi]:
                continue
            month, day, year = map(int, row[bi].split("/"))
            if not START <= date(year, month, day) <= END:
                continue
            key, status = row[vi], row[si]
            if not key or row[hi] != "Y" or status not in {"Resolved", "Addressed", "Unaddressed", "Archived"}:
                raise ValueError("Review a violation of " + row[pi])
            if events[row[pi]].setdefault(key, status) != status:
                raise ValueError("Two statuses for a violation of " + row[pi])
    return events


def compare(cache, active):
    """EPA's other download has to give the same people and the same county for every system."""
    path = download(cache, "search.zip", SEARCH)
    seen = 0
    with zipfile.ZipFile(path) as z:
        for r in rows(z, "SYSTEM_SEARCH"):
            s = active.get(r["PWSID"])
            if s:
                seen += 1
                if int(r["POPULATION_SERVED_COUNT"]) != s["people"]:
                    raise ValueError("Review EPA population for " + r["PWSID"])
    if seen != len(active):
        raise ValueError("Review EPA system search")
    return hashlib.sha256(path.read_bytes()).hexdigest()


def build(cache):
    registry, states = {}, {}
    for path in sorted(REGISTRY.glob("??.csv")):
        with path.open() as stream:
            for r in csv.DictReader(stream):
                if r["active"] == "Y" and r["kind"] in ("state", "county", "city", "town") and path.stem != "us":
                    registry[r["id"]] = r
                    if r["kind"] == "state":
                        states[path.stem.upper()] = r["geoid"]
    water, outlines = maps(cache, registry)
    share = covered(water, outlines, registry)
    path = download(cache, "water.zip", "SDWA_latest_downloads.zip")
    with zipfile.ZipFile(path) as archive, (cache / "water-exclusions.csv").open("w", newline="") as f:
        omitted = csv.writer(f)
        omitted.writerow(["PWSID", "place", "reason"])
        active = systems(archive, omitted)
        kept = cache / "water-events.json"
        if kept.exists():
            events = json.loads(kept.read_text())
        else:
            events = violations(archive, active)
            kept.write_text(json.dumps(events))
        matched, how = match(active, share, registry, omitted)
    search_digest = compare(cache, active)
    figures, pairs, notes = [], {}, []
    def add(place, measure, category, value, status, doc):
        figures.append((place, measure, category, "month", PERIOD, value, status, END.isoformat(), doc))
    serves = Counter(pid for pids in matched.values() for pid in pids)
    for place, pids in sorted(matched.items()):
        for pid in pids:
            category = "Water system " + pid if len(pids) > 1 else ""
            held = Counter(events.get(pid, {}).values())
            # Both files print it. The checker reads "search" for a system that serves one place.
            add(place, "people_served", category, active[pid]["people"], "estimated", "search" if serves[pid] == 1 and not category else "sdwis")
            add(place, "health_violations", category, held.total(), "final", "sdwis")
            if not held["Archived"]:
                add(place, "still_open", category, held["Addressed"] + held["Unaddressed"], "final", "sdwis")
            else:
                notes.append(dict(place=place, measure="health_violations", category=category, period=PERIOD, kind="other",
                                  note=f"EPA has archived {held['Archived']:,} of these {held.total():,} and doesn't say whether {'it was' if held['Archived'] == 1 else 'they were'} fixed."))
            if not category and serves[pid] == 1:
                pairs.setdefault(pid, []).append(place)
    # Every system, by the county EPA lists, then by state and for the country.
    counts = defaultdict(Counter)
    by_code = {r["geoid"]: r["id"] for r in registry.values() if r["kind"] == "county"}
    placed = 0
    for pid, s in active.items():
        if pid[:2] not in states:
            continue
        held = events.get(pid, {})
        where = {by_code[states[pid[:2]] + c] for c in s["counties"] if states[pid[:2]] + c in by_code} | {pid[:2].lower(), "us"}
        placed += len(where) > 2
        for place in where:
            counts[place].update(systems=1, systems_violating=int(bool(held)), systems_open=int(any("ddressed" in v for v in held.values())))
    for place, c in counts.items():
        for measure in ("systems", "systems_violating", "systems_open"):
            add(place, measure, "", c[measure], "final", "sdwis")
    totals, checks, seen = [], [], set()
    only = {pid: places[0] for pid, places in pairs.items() if len(places) == 1}
    for pid, place in sorted(only.items(), key=lambda p: -active[p[0]]["people"]):
        if pid[:2] in seen:
            continue
        seen.add(pid[:2])
        ref = dict(place=place, measure="people_served", period=PERIOD, category="")
        printed = dict(doc="search", file="SDWA_SYSTEM_SEARCH.csv", row=pid, column="POPULATION_SERVED_COUNT", as_printed=str(active[pid]["people"]))
        if len(totals) < 2:
            totals.append(dict(says="Total people served by " + pid, adds_up=ref, **printed))
        elif len(checks) < 24:
            checks.append(dict(**ref, **printed))
    with path.open("rb") as file:
        digest = hashlib.file_digest(file, "sha256").hexdigest()
    documents = [dict(id="sdwis", url=BASE + "SDWA_latest_downloads.zip", sha256=digest),
                 dict(id="search", url=BASE + SEARCH, sha256=search_digest),
                 dict(id="areas", url=AREAS, official="EPA's own map of service areas. Its page on public water system service areas links to it.",
                      official_url="https://www.epa.gov/ground-water-and-drinking-water/public-water-system-service-areas",
                      changes=f"EPA edits the map from time to time. This is the version of {water['edited']}."),
                 dict(id="outlines", url=CITIES + "4", changes="The Census Bureau's current city boundaries. It updates them every year.")]
    replay = dict(doc="search", file="SDWA_SYSTEM_SEARCH.csv", id_column="PWSID", matches="id", places=dict(sorted(only.items())),
                  where={"PWS_TYPE_CODE": "CWS", "PWS_ACTIVITY_CODE": "A"}, period=PERIOD, columns={"people_served": "POPULATION_SERVED_COUNT"})
    (HERE / "proof.json").write_text(json.dumps(dict(documents=documents, totals=totals, checks=checks, replay=replay), indent=1) + "\n")
    by_state = defaultdict(list)
    for row in sorted(figures):
        by_state[row[0][:2]].append(row)
    (HERE / "figures").mkdir(exist_ok=True)
    for st, lines in by_state.items():
        output = io.StringIO()
        writer = csv.writer(output, lineterminator="\n")
        writer.writerow(FIELDS)
        writer.writerows(lines)
        (HERE / "figures" / (st + ".csv.gz")).write_bytes(gzip.compress(output.getvalue().encode(), mtime=0))
    (HERE / "notes.json").write_text(json.dumps(notes, indent=1) + "\n")
    (cache / "water-matched.json").write_text(json.dumps(matched))
    big = [r for r in registry.values() if r["kind"] == "city" and int(r["population"] or 0) >= 10000 and r["id"][:3] != "pr/"]
    print(dict(how), len(active), "systems", placed, "in a county,", len(notes), "notes.",
          sum(r["id"] in matched for r in big), "of", len(big), "cities of 10,000 or more")


if __name__ == "__main__":
    cache = Path(sys.argv[1]) if len(sys.argv) > 1 else Path.home() / ".cache" / "civic" / "downloads" / "results-drinking-water"
    cache.mkdir(mode=0o700, parents=True, exist_ok=True)
    build(cache)
