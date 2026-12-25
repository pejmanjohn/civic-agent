"""Run with python3 -I extract.py [download directory outside the repository].

A water system belongs to a city when EPA's map of its service area covers a quarter of the city or more, on the Census
Bureau's map of the city. Names only settle which of two overlapping maps is right, and stand in where EPA has no map.
Every system also counts toward the county EPA lists for it, by county code.

A violation counts when it was in effect at any time in the five years, whenever it began. Each health violation is also a
dated item in entries.csv, together with the others of the same rule at the same system."""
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
from datetime import date, timedelta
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
ENTRY = "id place record date until title text status url doc where".split()
PAGE = "https://echo.epa.gov/detailed-facility-report?fid={}&sys=SDWIS"
TYPE = r" (Charter Township|Township|Village|Borough|Town|City)$"
# Endings that leave a system's name meaning only "this city's water".
WATER = {"", *"water waterdepartment waterdept waterworks watersystem watersupply waterutility waterutilities waterandsewer watersewer utilities publicworks pwd pws "
         "publicwatersystem municipalwater municipalwatersystem municipalwatersupply cityof townof villageof city town village boro borough twp township citypws villagepws".split()}
MILITARY = re.compile(r"\b(FT|FORT|AFB|BASE|BARRACKS|ARMY|NAVAL|NAVY|MARINE|USAF|CORRECTION\w*|PRISON)\b")
# EPA's codes for a test of the water that wasn't done or wasn't reported on time.
TESTS = set("03 04 19 23 24 25 26 27 30 31 32 34 36 38 51 52 53 56 3A 3B 3C 3D 3E 3F 4B 4J 4K".split())
# Its codes for everything else that isn't a health rule, in plain words.
NOTICES = {
    **dict.fromkeys("06 65 75 76 77".split(), "Telling customers about a problem, late or not at all"),
    **dict.fromkeys("71 72".split(), "The yearly water report, late, missing or incomplete"),
    "66": "Telling people the lead test results of their own tap, late or not at all",
    "4H": "Telling people that their pipe is or may be lead, late or not at all",
    **dict.fromkeys("05 73 4D 4E 4F".split(), "Telling the state or another water system, late or not at all"),
    "4G": "Reports to the state on lead pipes, late or missing",
    **dict.fromkeys("08 09 10 20 28 29 33 35 39 4A 4C 5A 5B".split(), "Plans, records and other reports, late or missing"),
}
BYPRODUCT, CHEMICAL, DISINFECTANT = "a byproduct of disinfecting the water", "an industrial chemical", "used to kill germs"
# Limits on a substance, by EPA's contaminant code: its name, and what it is where the name doesn't say. From EPA's list of limits.
SUBSTANCES = {
    "2950": ("trihalomethanes", BYPRODUCT), "2456": ("haloacetic acids", BYPRODUCT), "1009": ("chlorite", BYPRODUCT), "1011": ("bromate", BYPRODUCT),
    "0999": ("chlorine", DISINFECTANT), "1006": ("chloramine", DISINFECTANT), "1008": ("chlorine dioxide", DISINFECTANT),
    "1005": ("arsenic", ""), "1040": ("nitrate", ""), "1041": ("nitrite", ""), "1038": ("nitrate and nitrite", ""), "1025": ("fluoride", ""),
    "1045": ("selenium", ""), "1094": ("asbestos", ""), "1075": ("beryllium", ""), "1074": ("antimony", ""), "1085": ("thallium", ""),
    "1020": ("chromium", ""), "1010": ("barium", ""), "1024": ("cyanide", ""),
    "4010": ("radium", "a radioactive metal"), "4006": ("uranium", "a radioactive metal"), "4000": ("alpha particles", "a kind of radiation"),
    "2977": ("1,1-dichloroethylene", CHEMICAL), "2380": ("cis-1,2-dichloroethylene", CHEMICAL), "2982": ("carbon tetrachloride", CHEMICAL),
    "2987": ("tetrachloroethylene", CHEMICAL), "2984": ("trichloroethylene", CHEMICAL), "2964": ("dichloromethane", CHEMICAL),
    "2980": ("1,2-dichloroethane", CHEMICAL), "2946": ("ethylene dibromide", CHEMICAL), "2039": ("di(2-ethylhexyl) phthalate", CHEMICAL),
    "2990": ("benzene", CHEMICAL), "2992": ("ethylbenzene", CHEMICAL), "2976": ("vinyl chloride", CHEMICAL),
    "2050": ("atrazine", "a weed killer"), "2010": ("lindane", "an insecticide"),
}
DEFECT = "a defect that could let contamination in, not fixed by the deadline"
UNFILTERED = "water served without the filter it needs"
# The other health rules, by EPA's violation code and rule code. The words follow 40 CFR part 141.
RULES = {
    ("1A", "111"): "signs of E. coli in the water, or missed follow-up tests for it",
    ("45", "140"): DEFECT, ("45", "122"): DEFECT, ("45", "123"): DEFECT,
    ("48", "140"): "contamination at the source of the water, not dealt with by the deadline",
    ("2E", "351"): "a list of lead pipes that was late, unfinished or not public",
    ("12", "210"): "no qualified operator in charge",
    ("41", "121"): "water from a river, lake or similar source, not filtered or disinfected well enough",
    ("41", "123"): "not enough treatment against the parasite Cryptosporidium",
    ("41", "140"): "not enough treatment against viruses in water from the ground",
    ("42", "121"): UNFILTERED, ("42", "123"): UNFILTERED, ("42", "140"): UNFILTERED,
    ("43", "122"): "water too cloudy after filtering, over the most that is ever allowed",
    ("44", "122"): "water too cloudy after filtering, too often in a month",
    ("46", "210"): "too little natural material taken out before disinfecting, which can leave more byproducts",
    ("47", "122"): "treated water kept in an open reservoir", ("47", "123"): "treated water kept in an open reservoir",
    ("37", "122"): "a change in treatment without the state's approval", ("37", "123"): "a change in treatment without the state's approval",
    ("33", "123"): "a report on the treatment it needs, late or not sent",
    ("2A", "111"): "a required search for the cause of bacteria, late or not done",
    ("2B", "111"): "a required in-depth search for the cause of bacteria, late or not done",
    ("2C", "111"): "a problem found in a search for the cause of bacteria, not fixed in time",
    ("2D", "111"): "steps required before opening for the season, not done",
    ("57", "350"): "a study or plan to control lead and copper, late or not done",
    ("58", "350"): "treatment to control lead and copper, not in place on time",
    ("59", "350"): "water not kept at the levels that stop pipes from releasing lead and copper",
    ("63", "350"): "more lead or copper at the source than the state allows",
    ("64", "350"): "too few lead pipes replaced on schedule",
    ("65", "350"): "people not told in time about high lead and how to avoid it",
    ("07", "320"): "a limit on a chemical used to treat the water, not met",
}
# San Francisco's boundary is mostly ocean, and Honolulu's three largest systems have no map. Terrebonne is a whole parish, mostly marsh
# and the Gulf, and these are the only two community systems that EPA lists there.
KNOWN = {"ca/san-francisco": ["CA3810011"], "hi/honolulu": ["HI0000331", "HI0000335"], "la/terrebonne": ["LA1109001", "LA1109002"]}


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


def day(text):
    month, date_, year = map(int, text.split("/"))
    return date(year, month, date_)


def violations(archive, active):
    """Each system's violations that were in effect in the five years, by EPA's own number."""
    events = defaultdict(dict)
    with archive.open("SDWA_VIOLATIONS_ENFORCEMENT.csv") as f:
        data = csv.reader(io.TextIOWrapper(f, encoding="latin1", newline=""))
        header = next(data)
        pi, vi, bi, ei, ci, gi, hi, ti, ri, si = [header.index(k) for k in (
            "PWSID", "VIOLATION_ID", "NON_COMPL_PER_BEGIN_DATE", "NON_COMPL_PER_END_DATE", "VIOLATION_CODE", "VIOLATION_CATEGORY_CODE",
            "IS_HEALTH_BASED_IND", "CONTAMINANT_CODE", "RULE_CODE", "VIOLATION_STATUS")]
        for row in data:
            # Rows with no violation in them only record an enforcement action.
            if row[pi] not in active or not (row[hi] or row[vi] or row[bi]):
                continue
            began, ended = day(row[bi]), None if row[ei] == "--->" else day(row[ei])
            # EPA sometimes says a violation ended before it began. It still lists it.
            if began > END or ended and max(began, ended) < START:
                continue
            key, code, status = row[vi], row[ci], row[si]
            health = row[hi] == "Y"
            kind = "health" if health else "test" if code in TESTS else NOTICES.get(code, "")
            if not key or not kind or health != (row[gi] in ("MCL", "MRDL", "TT")) or status not in {"Resolved", "Addressed", "Unaddressed", "Archived"}:
                raise ValueError(f"Review violation {key} of {row[pi]}, code {code}")
            found = [kind, code, row[ri], row[ti], began.isoformat(), ended and ended.isoformat(), status]
            if events[row[pi]].setdefault(key, found) != found:
                raise ValueError("Two versions of a violation of " + row[pi])
    return events


def broke(code, rule, substance):
    """What was wrong, in plain words."""
    if (code, rule) in RULES:
        return RULES[code, rule]
    name, what = SUBSTANCES[substance]
    return f"{name} above the limit" + f" ({what})" * bool(what)


def spoken(iso):
    d = date.fromisoformat(iso)
    return f"{d:%B} {d.day}, {d.year}"


def spells(held):
    """The dates of violations of one rule. Ones that follow each other without a gap are said together."""
    runs = []
    for _, _, _, _, began, ended, _ in sorted(held, key=lambda v: (v[4], v[5] or "9999")):
        ended = ended and max(began, ended)
        last = runs[-1] if runs else None
        if last and (last[1] is None or date.fromisoformat(began) <= date.fromisoformat(last[1]) + timedelta(1)):
            last[1] = None if ended is None or last[1] is None else max(last[1], ended)
        else:
            runs.append([began, ended])
    return runs


def dated(runs):
    said = [f"since {spoken(a)}, with no end date" if b is None else f"on {spoken(a)}" if a == b else f"from {spoken(a)} to {spoken(b)}" for a, b in runs]
    if len(said) > 4:
        said = [*said[:2], f"{len(said) - 3} more times", said[-1]]
    return said[0] if len(said) == 1 else ", ".join(said[:-1]) + " and " + said[-1]


def fixed(held):
    count = Counter("open" if v[6] in ("Addressed", "Unaddressed") else v[6] for v in held)
    if len(count) == 1:
        it, are = ("it", "is") if len(held) == 1 else ("all of them", "are")
        return {"open": f"EPA still lists {it} as open.", "Resolved": f"EPA marks {it} resolved.",
                "Archived": f"EPA has archived {it} and doesn't say if {'it was' if len(held) == 1 else 'they were'} fixed."}[next(iter(count))]
    said = [f"{count[k]} {one if count[k] == 1 else more}" for k, one, more in (
        ("open", "is still open", "are still open"), ("Resolved", "is resolved", "are resolved"),
        ("Archived", "is archived, so EPA doesn't say if it was fixed", "are archived, so EPA doesn't say if they were fixed")) if count[k]]
    return ", ".join(said[:-1]) + " and " + said[-1] + "."


def items(place, pid, events, shared, several):
    """A dated item for each health rule a system broke."""
    kinds = defaultdict(list)
    for v in events.values():
        if v[0] == "health":
            kinds[broke(*v[1:4])].append(v)
    for words, held in kinds.items():
        runs = spells(held)
        _, code, rule, substance = held[0][:4]
        text = f"{'One violation' if len(held) == 1 else f'{len(held)} violations'}, {dated(runs)}. {fixed(held)}" + " EPA gives an end date before the start." * any(v[5] and v[5] < v[4] for v in held) + (f" Water system {pid}." if several else "")
        yield [f"{pid}-{code}-{substance}" + (f"-{place.split('/')[-1]}" if shared else ""), place, "results", min(v[4] for v in held),
               "" if any(v[5] is None for v in held) else max(max(v[4:6]) for v in held), words[0].upper() + words[1:], text, "done", PAGE.format(pid), "sdwis",
               f"SDWA_VIOLATIONS_ENFORCEMENT.csv, system {pid}, code {code}"]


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
        kept = cache / "water-violations.json"
        if kept.exists():
            events = json.loads(kept.read_text())
        else:
            events = violations(archive, active)
            kept.write_text(json.dumps(events))
        matched, how = match(active, share, registry, omitted)
    search_digest = compare(cache, active)
    figures, pairs, notes, entries = [], {}, [], []
    def add(place, measure, category, value, status, doc):
        figures.append((place, measure, category, "month", PERIOD, value, status, END.isoformat(), doc))
    serves = Counter(pid for pids in matched.values() for pid in pids)
    for place, pids in sorted(matched.items()):
        others = Counter()
        for pid in pids:
            category = "Water system " + pid if len(pids) > 1 else ""
            held = Counter(v[6] for v in events.get(pid, {}).values() if v[0] == "health")
            kinds = Counter(v[0] for v in events.get(pid, {}).values())
            notices = Counter({k: n for k, n in kinds.items() if k not in ("health", "test")})
            others += notices
            # Both files print it. The checker reads "search" for a system that serves one place.
            add(place, "people_served", category, active[pid]["people"], "estimated", "search" if serves[pid] == 1 and not category else "sdwis")
            add(place, "health_violations", category, held.total(), "final", "sdwis")
            add(place, "missed_tests", category, kinds["test"], "final", "sdwis")
            add(place, "other_violations", category, notices.total(), "final", "sdwis")
            if not held["Archived"]:
                add(place, "still_open", category, held["Addressed"] + held["Unaddressed"], "final", "sdwis")
            else:
                notes.append(dict(place=place, measure="health_violations", category=category, period=PERIOD, kind="other",
                                  note=f"EPA has archived {held['Archived']:,} of these {held.total():,} and doesn't say whether {'it was' if held['Archived'] == 1 else 'they were'} fixed."))
            if kinds["test"] and not held:
                notes.append(dict(place=place, measure="health_violations", category=category, period=PERIOD, kind="other",
                                  note=f"The system also has {kinds['test']:,} violation{'s' * (kinds['test'] != 1)} for missed or late tests in these years, so zero can't show that the water met every limit."))
            entries += items(place, pid, events.get(pid, {}), serves[pid] > 1, len(pids) > 1)
            if not category and serves[pid] == 1:
                pairs.setdefault(pid, []).append(place)
        for kind, n in others.items():
            add(place, "other_violations", kind, n, "final", "sdwis")
    # Every system, by the county EPA lists, then by state and for the country.
    counts = defaultdict(Counter)
    by_code = {r["geoid"]: r["id"] for r in registry.values() if r["kind"] == "county"}
    placed = 0
    for pid, s in active.items():
        if pid[:2] not in states:
            continue
        held = [v for v in events.get(pid, {}).values() if v[0] == "health"]
        missed = any(v[0] == "test" for v in events.get(pid, {}).values())
        where = {by_code[states[pid[:2]] + c] for c in s["counties"] if states[pid[:2]] + c in by_code} | {pid[:2].lower(), "us"}
        placed += len(where) > 2
        for place in where:
            counts[place].update(systems=1, systems_violating=int(bool(held)), systems_open=int(any("ddressed" in v[6] for v in held)),
                                 systems_unsure=int(missed and not held))
    for place, c in counts.items():
        for measure in ("systems", "systems_violating", "systems_open", "systems_unsure"):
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
    (HERE / "notes.json").write_text("[\n" + ",\n".join(json.dumps(n) for n in notes) + "\n]\n")
    with (HERE / "entries.csv").open("w", newline="") as f:
        writer = csv.writer(f, lineterminator="\n")
        writer.writerow(ENTRY)
        writer.writerows(sorted(entries, key=lambda e: (e[1], e[3], e[0])))
    (cache / "water-matched.json").write_text(json.dumps(matched))
    big = [r for r in registry.values() if r["kind"] == "city" and int(r["population"] or 0) >= 10000 and r["id"][:3] != "pr/"]
    print(dict(how), len(active), "systems", placed, "in a county,", len(notes), "notes,", len(entries), "dated items.",
          sum(r["id"] in matched for r in big), "of", len(big), "cities of 10,000 or more")


if __name__ == "__main__":
    cache = Path(sys.argv[1]) if len(sys.argv) > 1 else Path.home() / ".cache" / "civic" / "downloads" / "results-drinking-water"
    cache.mkdir(mode=0o700, parents=True, exist_ok=True)
    build(cache)
