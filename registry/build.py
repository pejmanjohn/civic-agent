"""Build the public government directory from pinned official rosters."""

import argparse
import csv
import hashlib
import html
import io
import json
import os
import re
import struct
import subprocess
import unicodedata
from bisect import bisect_left
from collections import Counter, defaultdict
from pathlib import Path
from urllib.parse import urlsplit
from xml.etree import ElementTree as ET
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parent
FIELDS = "id name kind county population population_year lat lon website census_id geoid nces_id function active aka".split()
RECORDS = set("officials meetings laws elections budget spending taxes payments services results audits lawsuits about".split())
RESERVED = set("answers stories schools districts compare payments sources places records build about ask grants parks".split())
KINDS = dict(federal="country", territory="state", district_of_columbia="state",
             municipio="city", municipality="city", township="town", special="district", tribal="tribe")
CITIES = {"175728": "Nashville", "164911": "Kansas City", "165831": "Lexington",
          "165866": "Louisville", "166054": "Baton Rouge", "194679": "Augusta",
          "161834": "Athens", "175805": "Lynchburg", "175834": "Hartsville", "194805": "New York City"}
SHORTER = {"Commonwealth of the Northern Mariana Islands": "Northern Mariana Islands", "United States Virgin Islands": "U.S. Virgin Islands"}


def slug(name):
    text = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode()
    return re.sub("[^a-z0-9]+", "-", text.lower().replace("'", "")).strip("-")


def short_school(name):
    base = re.sub(r"^(?:school-district|public-schools)-of-", "", name)
    base = re.sub(r"-(?:no-)?[0-9]+(?:-[0-9]+)*$", "", base)
    base = re.sub(r"(-(school|schools|district|dist|sch|unified|independent|public|community|unit|local|joint|isd|usd|csd|cisd|esd|elementary|high|regional|consolidated|area))+$", "", base)
    return name if base in {"school", "district", "regional", "community", "public"} else base


def address(x):
    st = x["state"].lower()
    kind = KINDS.get(x["kind"], x["kind"])
    label = x["plain_name"]
    name = slug(label)
    if kind == "country":
        return "us"
    if kind == "state":
        return st
    if kind == "tribe":
        return "tribes/" + slug(label.split(" (")[0])
    if kind == "school":
        return st + "/schools/" + name
    if kind == "district":
        return st + "/districts/" + slug(x["name"])
    if kind == "county":
        name = slug(x["name"].split(" OF ", 1)[1]) + "-" + x["name"].split()[0].lower()
    elif x["kind"] != "municipio":
        name = slug(CITIES.get(x["census_id"], x["name"].split(" OF ", 1)[-1]))
        if kind == "town":
            name += "-town" if x["name"].startswith(("TOWN OF", "PLANTATION")) else "-township"
    return st + "/" + name


def allocate(rows):
    full = [address(x) for x in rows]
    short = [p.split("/schools/")[0] + "/schools/" + short_school(p.split("/")[-1])
             if x["kind"] == "school" else p for p, x in zip(full, rows)]
    counts = Counter(short)
    ids = [p if counts[p] == 1 else q for p, q in zip(short, full)]
    counts = Counter(ids)
    for i, (p, x) in enumerate(zip(ids, rows)):
        if counts[p] > 1:
            ids[i] += "-" + slug(x["counties"].split("|")[0])
        if ids[i].split("/")[-1] in RESERVED:
            ids[i] += "-" + KINDS.get(x["kind"], x["kind"])
        if ids[i].split("/")[-1].split("-")[0] in RECORDS:
            folder, leaf = ids[i].rsplit("/", 1)
            prefix = slug(x["counties"].split("|")[0]).removesuffix("-county")
            ids[i] = folder + "/" + (prefix or KINDS.get(x["kind"], x["kind"])) + "-" + leaf
    counts = Counter(ids)
    for i, p in enumerate(ids):
        if counts[p] > 1:
            ids[i] += "-" + rows[i]["census_id"]
    assert len(ids) == len(set(ids))
    assert all(re.fullmatch(r"[a-z0-9]+(?:[-/][a-z0-9]+)*", k) for k in ids)
    return ids


EXPAND = {
    "DIST": "District", "DISTR": "District", "DT": "District", "AUTH": "Authority",
    "HSG": "Housing", "CTY": "City", "SCH": "School", "SCHL": "School", "ELEM": "Elementary",
    "PROT": "Protection", "PROTEC": "Protection", "PROTECTN": "Protection",
    "ASSOC": "Association", "VOC": "Vocational", "HOSP": "Hospital", "IRR": "Irrigation",
    "BORO": "Borough", "RD": "Road", "CONSV": "Conservation", "IMPRV": "Improvement",
    "WTR": "Water", "SWR": "Sewer", "PUB": "Public", "UTIL": "Utility", "REC": "Recreation",
    "CO": "County", "DEV": "Development", "IMP": "Improvement", "IMPR": "Improvement",
    "CEM": "Cemetery", "TWP": "Township", "DEPT": "Department", "JT": "Joint",
    "ST": "St.", "MT": "Mt.", "FT": "Ft.", "MACARTHUR": "MacArthur",
    "MACBRIDE": "MacBride", "MACKENZIE": "MacKenzie", "MACAULAY": "MacAulay",
}
ACRONYMS = set("""ISD CSD USD ESD PUD EMS MWD MUD UISD CISD REAA NYC CC SWCD
SID TDD WCID IWDD SUD JPB FWSD CDD BOCES E911 ESD LLC USA TV HRA HCD EDC EC""".split())


def readable(name):
    def word(m):
        v = m[0]
        if m.start() and name[m.start()-1].isdigit() and v in ("ST", "ND", "RD", "TH"):
            return v.lower()
        if v in ACRONYMS or re.fullmatch("I{1,3}|IV|VI{0,3}|IX|XI{0,3}", v):
            return v
        if m.start() and v in ("AND", "OF", "THE", "FOR", "AT", "IN", "ON", "TO"):
            return v.lower()
        if v.startswith("MC") and len(v) > 2:
            return "Mc" + v[2:].capitalize()
        return EXPAND.get(v, v.title())

    name = re.sub(r"\bRESOURCE CONS\b", "RESOURCE CONSERVATION", name)
    name = re.sub(r"\bNO\.? (?=\d)", "NO. ", name)
    name = name.replace("IMPROVEMENT CO.", "IMPROVEMENT COMPANY")
    name = re.sub(r"IMPROVEMENT CO$", "IMPROVEMENT COMPANY", name)
    name = re.sub(r"\bO FALLON\b", "O'FALLON", name)
    name = re.sub(r"\b([A-Z]+)\.", lambda m: m[1] if m[1] in EXPAND else m[0], name)
    return re.sub(r"[A-Z]+", word, name).replace("'S ", "'s ").replace("..", ".")


NEW_ENGLAND = {"CT", "MA", "ME", "NH", "RI", "VT"}


def display(x):
    if x["census_id"] in CITIES:
        return CITIES[x["census_id"]]
    if x["kind"] == "municipality":
        geo = re.sub(r" (city and borough|city|village|town|borough|municipality|corporation)$", "", x["geo_name"])
        roster = readable(x["name"].split(" OF ", 1)[-1])
        if geo.lower() in (roster.lower() + " city", roster.lower() + " town"):
            return roster  # the map says "Boise City" and "Amherst Town", residents and the roster don't
        if geo and geo != x["geo_name"]:
            return geo
        return readable(x["name"].split(" OF ", 1)[-1])
    if x["kind"] == "township":
        typ, name = x["name"].split(" OF ", 1)
        geo = re.sub(r" (charter township|township|town|plantation)$", "", x["geo_name"])
        if geo and geo == x["geo_name"]:
            return geo
        name = geo or readable(name)
        if typ == "TOWN":
            return name if x["state"] in NEW_ENGLAND else "Town of " + name
        return name + " " + typ.title()
    if x["kind"] == "special" or (x["kind"] == "school" and not x["geo_name"]):
        name = x["name"]
        if x["state"] == "TX":
            name = re.sub(r"\bMUD(?= \d)", "MUNICIPAL UTILITY DISTRICT", name)
        return readable(name)
    return SHORTER.get(x["plain_name"], x["plain_name"])


def places(rows):
    ids = allocate(rows)
    # New York City holds its five counties, and not the other way round.
    counties = {x["geoid"]: p for p, x in zip(ids, rows) if x["kind"] == "county" and x["geoid"] not in BOROUGHS}
    for x, p in zip(rows, ids):
        kind = KINDS.get(x["kind"], x["kind"])
        parents = [counties[c] for c in x["county_fips"].split("|") if c in counties and counties[c] != p]
        yield dict(x, id=p, name=display(x), official=x["name"], kind=kind, county="|".join(parents),
                   lat=x["latitude"], lon=x["longitude"], active=x["active"] or "Y", aka="",
                   function=re.sub(r"^\d+ - ", "", x["function"]).title().replace(" And ", " and "))


def identity(x):
    if x.get("census_id"):
        return "census", x["census_id"]
    if x.get("aka"):
        return "legacy", x["aka"]
    return x["kind"], x.get("geoid") or x["name"]


def retain(data, previous, changes):
    previous = list(previous)
    assigned = {identity(r): r["id"] for r in previous}
    order = {r["id"]: r.get("county", "") for r in previous}
    occupied = set(assigned.values()) | {x["id"] for x in changes}
    retired = {x["id"] for x in changes if x["action"] in ("merge", "end")}
    missing = set(assigned) - {identity(x) for x in data}
    unresolved = sorted(assigned[key] for key in missing if assigned[key] not in retired)
    if unresolved:
        raise ValueError(f"Resolve missing places in changes.csv first: {unresolved[:10]}")
    mapped = {}
    for x in sorted(data, key=lambda x: x["id"]):
        key = identity(x)
        candidate = x["id"]
        if key in assigned:
            candidate = assigned[key]
        elif candidate in occupied:
            extra = x.get("census_id") or x.get("geoid") or x.get("aka")
            if not extra:
                raise ValueError(f"Review new place at {candidate}")
            candidate += "-" + slug(extra)
            if candidate in occupied:
                raise ValueError(f"Address already in use: {candidate}")
        occupied.add(candidate)
        mapped[x["id"]] = candidate
    if len(set(mapped.values())) != len(data):
        raise ValueError("Two rows claim one address")
    for x in data:
        x["id"] = mapped[x["id"]]
        if x["id"].split("/")[-1].split("-")[0] in RECORDS:
            raise ValueError(f"Place conflicts with a source folder: {x['id']}")
        if x.get("county"):
            x["county"] = "|".join(mapped[k] for k in x["county"].split("|"))
            # Which county comes first was put right by hand for many. While the counties are the same, their order stays.
            before = order.get(x["id"], "")
            if set(before.split("|")) == set(x["county"].split("|")):
                x["county"] = before


def write(data):
    by_file = defaultdict(list)
    for row in data:
        by_file[row["id"].split("/")[0]].append(row)
    for key, rows in by_file.items():
        target = ROOT / (key + ".csv")
        temp = target.with_suffix(".tmp")
        with temp.open("w", encoding="utf8", newline="") as f:
            writer = csv.DictWriter(f, FIELDS, extrasaction="ignore", lineterminator="\n")
            writer.writeheader()
            writer.writerows(sorted(rows, key=lambda x: x["id"]))
        temp.replace(target)


def wa_name(name):
    s = name.upper().replace("&", " AND ")
    s = re.sub(r"\b(NO|NUMBER)\.?\s*(?=\d)", "", s)
    words = {"DIST": "DISTRICT", "AUTH": "AUTHORITY", "HSG": "HOUSING", "PROT": "PROTECTION",
             "CO": "COUNTY", "CEM": "CEMETERY", "IRR": "IRRIGATION", "WTR": "WATER",
             "SWR": "SEWER", "DRNG": "DRAINAGE", "ST": "SAINT", "UTIL": "UTILITY",
             "PUB": "PUBLIC", "HOSP": "HOSPITAL", "PUD": "PUBLIC UTILITY DISTRICT",
             "FPD": "FIRE PROTECTION DISTRICT", "REC": "RECREATION"}
    s = " ".join(words.get(w, w) for w in re.findall(r"[A-Z]+|[0-9]+", s))
    s = s.replace("FIRE DISTRICT", "FIRE PROTECTION DISTRICT")
    s = s.replace("PARKS AND RECREATION", "PARK AND RECREATION")
    s = re.sub(r"^PUBLIC UTILITY DISTRICT (\d+) OF (.+ COUNTY)$", r"\2 PUBLIC UTILITY DISTRICT \1", s)
    s = re.sub(r"^HOUSING AUTHORITY (?:OF )?(?:THE )?(?:CITY OF )?(.+)$", r"\1 HOUSING AUTHORITY", s)
    s = re.sub(r" (CTY|CITY) HOUSING AUTHORITY$", " HOUSING AUTHORITY", s)
    s = re.sub(r"^CITY OF (.+) HOUSING AUTHORITY$", r"\1 HOUSING AUTHORITY", s)
    return s.replace(" ", "")


def washington(data, ccd):
    with (ROOT / "evidence/washington.tsv").open(encoding="utf8") as f:
        legacy = list(csv.DictReader(f, delimiter="\t"))
    schools = {x["ST_LEAID"]: x for x in ccd.values() if x["ST"] == "WA"}
    assert len(schools) == sum(x["ST"] == "WA" for x in ccd.values())
    by_nces = {}
    names = defaultdict(set)
    by_id = {r["id"]: r for r in data}
    for r in data:
        if r["id"].split("/")[0] != "wa":
            continue
        if r.get("nces_id"):
            by_nces[r["nces_id"]] = r["id"]
        counties = [r["id"]] if r["kind"] == "county" else r["county"].split("|")
        name = r["official"] if r["kind"] == "district" else r["name"]
        if r["kind"] == "city":
            name = r["geo_name"].rsplit(" ", 1)[0]
        for county in counties:
            names[r["kind"], county, wa_name(name)].add(r["id"])
    claims = Counter()
    for r in legacy:
        old = r["id"]
        r["kind"] = KINDS.get(r["kind"], r["kind"])
        r["county"] = "|".join("wa/" + slug(c) + "-county" for c in r["county"].split(", ") if c)
        if r["kind"] == "school":
            school = schools.get("WA-" + old.split(":")[1], {})
            r["nces_id"] = school.get("LEAID", "")
            r["website"] = site(school.get("WEBSITE"))
            r["active"] = {"Closed": "N", "Inactive": "N", "Open": "Y"}.get(school.get("UPDATED_STATUS_TEXT"), "")
            match = by_nces.get(r["nces_id"])
        else:
            candidates = set()
            for c in r["county"].split("|"):
                candidates.update(names[r["kind"], c, wa_name(r["name"])])
            match = next(iter(candidates)) if len(candidates) == 1 else None
        r["match"] = match
        claims[match] += 1
    extras = []
    for r in legacy:
        old = r["id"]
        if r["match"] and claims[r["match"]] == 1:
            found = by_id[r["match"]]
            found.update(aka=old, name=r["name"] if r["kind"] != "school" else found["name"])
            continue
        assert r["kind"] in ("school", "district"), r
        base = slug(r["name"])
        folder = "wa/districts/"
        if r["kind"] == "school":
            base = short_school(base)
            folder = "wa/schools/"
        if r["name"] == "YAKIMA LEAD TASK FORCE":
            r["name"] = "Yakima Lead Task Force"
        extras.append(dict(r, id=folder + base, aka=old, function=r["detail"]))
    seen = Counter(x["id"] for x in extras)
    for x in extras:
        if x["match"] or x["id"] in by_id or seen[x["id"]] > 1:
            x["id"] += "-" + x["aka"].split(":")[1]
    data.extend(extras)
    assert len({x["id"] for x in data}) == len(data)
    assert len(legacy) == 2386


def inputs(cache):
    if cache.resolve().is_relative_to(ROOT.parent):
        raise ValueError("Keep downloaded files outside the repository.")
    cache.mkdir(mode=0o700, parents=True, exist_ok=True)
    if hasattr(os, "getuid") and cache.stat().st_uid != os.getuid():
        raise ValueError("The download folder belongs to somebody else.")
    evidence = ROOT / "evidence"
    for line in (evidence / "sources.tsv").read_text().splitlines():
        name, digest, url = line.split("\t")
        path = (evidence if url == "-" else cache) / name
        new = not path.exists()
        src = path.with_suffix(".part") if new else path
        if new:
            if url == "-":
                raise FileNotFoundError(path)
            subprocess.run(["curl", "-q", "-fsSL", "--proto", "=https", "--retry", "2",
                            "--max-time", "360", "-A", "civic-data-client/1.0",
                            url, "-o", str(src)], check=True)
        with src.open("rb") as f:
            if hashlib.sha256(f.read()).hexdigest() != digest:
                raise ValueError(f"Review changed bytes before updating the lock for {name}")
        if new:
            src.replace(path)


def member(file, suffix, contains=""):
    with ZipFile(file) as z:
        name, = [n for n in z.namelist() if n.endswith(suffix) and contains in n]
        return io.BytesIO(z.read(name))


def sheet(file, number=1, suffix=".xlsx", limit=None):
    ns = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
    with ZipFile(member(file, suffix) if file.suffix == ".zip" else file) as book:
        strings = ["".join(t.text or "" for t in item.iter(ns + "t"))
                   for item in ET.fromstring(book.read("xl/sharedStrings.xml"))]
        headers = {}
        for _, row in ET.iterparse(book.open(f"xl/worksheets/sheet{number}.xml")):
            if row.tag != ns + "row":
                continue
            values = {}
            for cell in row[:limit]:
                val = cell.findtext(ns + "v")
                if val:
                    col = cell.get("r").rstrip("0123456789")
                    values[col] = strings[int(val)] if cell.get("t") == "s" else val
            row.clear()
            if not headers:
                headers = values
            else:
                yield {key: values.get(col, "") for col, key in headers.items()}


def states(raw):
    dbf = member(raw / "state26.zip", ".dbf")
    header = dbf.read(32)
    count = int.from_bytes(header[4:8], "little")
    fields = []
    while (field := dbf.read(32))[:1] != b"\r":
        if not field:
            raise ValueError("Missing field terminator")
        fields.append((field[:11].strip(b"\0").decode(), field[16]))
    dbf.seek(int.from_bytes(header[8:10], "little"))
    for _ in range(count):
        assert dbf.read(1) == b" "
        yield {name: dbf.read(size).decode().strip() for name, size in fields}


def outlines(raw):
    """Each state's edges as the Census Bureau draws them, its water included: (state, [(x, y, next x, next y)]). Alaska's last islands
    are past the date line, so what is east of it is counted on from -180."""
    shapes = member(raw / "state26.zip", ".shp").read()
    at = 100
    for state in states(raw):
        size = 2 * int.from_bytes(shapes[at + 4:at + 8], "big")
        parts, count = struct.unpack_from("<2i", shapes, at + 44)
        starts = struct.unpack_from(f"<{parts}i", shapes, at + 52)
        flat = struct.unpack_from(f"<{2 * count}d", shapes, at + 52 + 4 * parts)
        xs, ys = [x - 360 if x > 0 and state["STUSPS"] == "AK" else x for x in flat[::2]], flat[1::2]
        yield state["STUSPS"].lower(), [(xs[i], ys[i], xs[i + 1], ys[i + 1]) for a, b in zip(starts, (*starts[1:], count)) for i in range(a, b - 1)]
        at += 8 + size


def positions(raw, data):
    """Hold every city, town and county against the outline of its own state, and keep the box around each state for the tests."""
    points, boxes, outside = defaultdict(list), [], []
    for x in data:
        if x["kind"] in ("city", "town", "county") and x["lat"]:
            st, lon = x["id"].split("/")[0], float(x["lon"])
            points[st].append((float(x["lat"]), lon - 360 if lon > 0 and st == "ak" else lon, x["id"]))
    for st, edges in outlines(raw):
        here = sorted(points[st])
        lats, inside = [p[0] for p in here], [False] * len(here)
        for x1, y1, x2, y2 in edges:
            for i in range(bisect_left(lats, min(y1, y2)), bisect_left(lats, max(y1, y2))):
                inside[i] ^= here[i][1] < x1 + (lats[i] - y1) * (x2 - x1) / (y2 - y1)
        outside += [p[2] for p, yes in zip(here, inside) if not yes]
        xs, ys = [e[0] for e in edges], [e[1] for e in edges]
        boxes.append((st, *(f"{v:.4f}" for v in (min(xs), min(ys), max(xs), max(ys)))))
    assert not outside, outside
    evidence("state-boxes.tsv", "state west south east north", boxes)


def run_by_cities(raw, county, data):
    """The counties that a city's government runs. They have no row, so the city answers to the county's name too. It is the largest
    city of a county with no government of its own, when its government is called more than a city or it has over nine tenths of the land."""
    city, joined = gaz(raw, "place"), whole(raw)
    held, here, largest = {x["census_id"]: x for x in data if x.get("census_id")}, {x["geoid"] for x in data if x["kind"] == "county"}, {}
    for x in sheet(raw / "units26.zip", 1):
        code, r = x["FIPS_STATE"] + x["FIPS_COUNTY"], held.get(x["CENSUS_ID_PID6"], {})
        if r.get("kind") == "city" and code in county and code not in here:
            largest[code] = max(largest.get(code, r), r, key=lambda r: int(r["population"] or 0))
    for code, r in largest.items():
        number, name = r["geoid"], county[code]["NAME"]
        land = int(city.get(joined[number][2] if number in joined else number, {}).get("ALAND", 0)) / int(county[code]["ALAND"])
        if name.endswith((" County", " Parish")) and name != r["name"] and (land > 0.9 or r["function"] not in ("City", "Town", "Village", "Borough")):
            yield code, name, r["id"]


# Anyone can make a page on these, so an address there says nothing about who runs it.
BY_PATH = set("""google.com facebook.com instagram.com twitter.com x.com linkedin.com youtube.com geocities.com wikipedia.org manta.com
answers.com familyeducation.com myschoolonline.com edline.net eboard.com youseemore.com tinyurl.com""".split())
BY_SUBDOMAIN = set("""angelfire.com tripod.com wordpress.com blogspot.com weebly.com wix.com wixsite.com squarespace.com godaddysites.com
yolasite.com webs.com homestead.com freeservers.com""".split())


def bare(host):
    return re.sub(r"^www\d?\.", "", host.lower())


def platform(host):
    host = bare(host)
    return host in BY_SUBDOMAIN or any(host == p or host.endswith("." + p) for p in BY_PATH)


def site(v):
    url = (v or "").strip()
    if not url or re.search(r"[\s@<>\\\\]", url):
        return ""
    if "://" not in url:
        url = "https://" + url
    try:
        parts = urlsplit(url)
        _ = parts.port
    except ValueError:
        return ""
    host = parts.hostname or ""
    if parts.scheme in ("http", "https") and re.fullmatch(r"[a-z0-9.-]+\.[a-z]{2,}", host) and not platform(host):
        return parts.geturl()
    return ""


def shared_hosts(data):
    """Platforms, and hosts that several governments list. None of them proves whose page it is. A star covers every subdomain."""
    users = defaultdict(set)
    for x in data:
        if x.get("website"):
            users[bare(urlsplit(x["website"]).hostname)].add(x["id"])
    return sorted(BY_SUBDOMAIN | BY_PATH | {"*." + p for p in BY_PATH} | {host for host, ids in users.items() if len(ids) > 3})


def text_rows(file, encoding="utf8", delimiter=","):
    with file.open(encoding=encoding, newline="") as f:
        yield from csv.DictReader(f, delimiter=delimiter)


def gaz(raw, kind):
    stream = io.TextIOWrapper(member(raw / (kind + "26.zip"), ".txt"), encoding="utf-8-sig")
    return {r["GEOID"]: r for r in csv.DictReader(stream, delimiter="|")}


def point(row, geo):
    row.update(geoid=geo["GEOID"], geo_name=geo["NAME"], latitude=geo["INTPTLAT"],
               longitude=geo.get("INTPTLONG") or geo["INTPTLON"])


def national(raw, state, dc):
    web = json.loads((ROOT / "evidence/state-web.json").read_text())
    pid = {r[:2].decode(): r[6:12].decode() for r in member(raw / "finance.zip", ".txt", "Fin_PID")
           if r[2:3] == b"0"}
    pop = {x["STATE"]: x["POPESTIMATE2026"] for x in text_rows(raw / "pop26.csv")
           if x["SUMLEV"] in ("010", "040")}
    islands = {"60": 49710, "66": 153836, "69": 47329, "78": 87146}
    assert all(f"{n:,}" in (raw / "island.html").read_text() for n in islands.values())
    assert len(pid) == 50
    yield dict(kind="federal", plain_name="United States", population=pop["00"],
               population_year=2026, website="https://www.usa.gov/")
    for a in states(raw):
        st = a["GEOID"]
        if st == "11":
            dc.update(a)
        elif st in state:
            ab = state[st]
            r = dict(kind="state", state=ab, plain_name=a["NAME"], census_id=pid.get(st, ""),
                     population=pop.get(st, islands.get(st)), population_year=2020 if st in islands else 2026,
                     website=site(web[ab][1]))
            point(r, a)
            yield r


def puerto_rico(raw, county):
    links = re.findall(r'<a href="(/directorio-municipos/[^"]+)"[^>]*>.*?field="title"[^>]*>([^<]+)',
                       (raw / "prdir.html").read_text(), re.S)
    lookup = {slug(html.unescape(name)): "https://www.pr.gov" + url for url, name in links}
    pop = {"72" + x["MUNICIPIO"]: x["POPESTIMATE"] for x in text_rows(raw / "pr.csv", "latin1")
           if x["YEAR"] == "7"}
    assert len(lookup) == len(pop) == 78
    for key in pop:
        name = county[key]["NAME"].removesuffix(" Municipio")
        row = dict(kind="municipio", state="PR", plain_name=name, website=lookup[slug(name)],
                   population=pop[key], population_year=2025)
        point(row, county[key])
        yield row


# New York City's five counties are "substantially consolidated with the city for governmental purposes and are not counted as
# operating governments" (Census Bureau, Individual State Descriptions, 2022, page 214). So they aren't in its list, and people
# still ask about them. They have an address and no Census number.
BOROUGHS = {"36005": "the Bronx", "36047": "Brooklyn", "36061": "Manhattan", "36081": "", "36085": "Staten Island"}


def boroughs(raw, county):
    pop = {x["STATE"] + x["COUNTY"]: x["POPESTIMATE2024"] for x in text_rows(raw / "sub25.csv", "latin1") if x["SUMLEV"] == "050"}
    for code, called in BOROUGHS.items():
        name = county[code]["NAME"]
        row = dict(kind="county", state="NY", name="COUNTY OF " + name.removesuffix(" County").upper(), plain_name=name + f" ({called})" * bool(called),
                   population=pop[code], population_year=2024, function="County")
        point(row, county[code])
        yield row


STATES = """Alabama Alaska Arizona Arkansas California Colorado Connecticut Florida Idaho Indiana Iowa Kansas Louisiana Maine Massachusetts
Michigan Minnesota Mississippi Montana Nebraska Nevada Oklahoma Oregon Texas Utah Virginia Washington Wisconsin Wyoming""".split() + [
    "New Mexico", "New York", "North Carolina", "North Dakota", "Rhode Island", "South Carolina", "South Dakota"]


def tribes(raw):
    def key(name):
        return slug(name.split(" (")[0].replace("—", " ")).replace("-", "")

    bia = {key(a["tribefullname"]): a for feature in json.loads((raw / "bia.json").read_text())["features"]
           if (a := feature["attributes"])["tribalcomponent"] == "Tribe"}
    names = [" ".join("".join(x.itertext()).replace("Tribe—Eastern", "Tribe, Eastern").replace("—", " ").split()) for x in ET.parse(raw / "tribes.xml").findall(".//FP")]
    assert len(names) == len(bia) == 577 and set(map(key, names)) == set(bia)
    states = "|".join(STATES)
    short = {full: re.sub(rf",(?: (?:{states}|and|&),?)+$", "", re.split(r" \(", full)[0]) for full in names}
    uses = Counter(short.values())
    for full in names:
        if full.startswith(("Pribilof Islands Aleut Communities of", "Native Village of Venetie Tribal Government (")):
            continue
        a = bia[key(full)]
        name = short[full] if uses[short[full]] == 1 else re.split(r" \(", full)[0]
        yield dict(kind="tribal", plain_name=name, latitude=a["latitude"], longitude=a["longitude"],
                   website=site(a["website"]))


OPEN = {"Open", "New", "Added", "Reopened", "Changed Boundary/Agency"}
LEVEL = "03 - ELEMENTARY AND SECONDARY"


def regular(agency):
    """An open school district, and not a charter, a service agency or a state's own school. Bureau of Indian Education schools are federal."""
    return agency.get("UPDATED_STATUS_TEXT") in OPEN and agency["LEA_TYPE"] in ("1", "2") and agency["ST"] != "BI"


def why_not(agency, run, schools, ccd):
    """Why an open school district has no address of its own here, or "" when it should have one. `run` is its line in the Census
    Bureau's list of school systems that another government runs."""
    if run and run["UNIT_TYPE"][0] != "0":
        return "run by its " + {"1": "county", "2": "city", "3": "town"}.get(run["UNIT_TYPE"][0], "parent government")
    if agency["ST"] in PAIRED:
        return "shares one board with the district beside it"
    if agency["LEAID"] not in schools:
        return "no area on the Census Bureau's school map"
    if sum(a["ST"] == agency["ST"] and regular(a) and lea in schools for lea, a in ccd.items()) == 1:
        return "the only one, run by the state or territory"
    return "" if int(agency["OPERATIONAL_SCHOOLS"] or 0) else "runs no school"


def left_out(county, ccd, taken, parents, schools, edge, land, pop):
    """The open school districts that the Census Bureau's list of governments doesn't count as governments of their own.

    It files a district that a state has taken over under the state, so Blytheville, Arkansas had no address here. And it lacks a few
    that are new. Each has land on the Bureau's school map and runs a school. A district that a city or county runs is on that
    government's page, and Hawaii and the District of Columbia run their only one themselves."""
    for lea, agency in sorted(ccd.items()):
        run = parents.get(lea)
        if lea in taken or why_not(agency, run, schools, ccd):
            continue
        row = dict(name=run["UNIT_NAME"].strip() if run else agency["LEA_NAME"].upper(), plain_name=schools[lea]["NAME"], state=agency["ST"], census_id="", kind="school",
                   active="Y", website=site(agency["WEBSITE"]) or site((run or {}).get("WEB_ADDRESS")), nces_id=lea, function=(run or {}).get("SCHOOL_LEVEL_DESCRIPTION") or LEVEL)
        point(row, schools[lea])
        if lea in pop:
            row.update(population=pop[lea], population_year=2025)
        codes = edge.get(lea, set())
        most = max(sorted(codes), key=lambda c: land.get((lea, c), 0))
        row.update(county_fips="|".join(sorted(codes, key=lambda c: (c != most, c))), counties="|".join(county[k]["NAME"] for k in sorted(codes)))
        yield row


# Where an elementary and a high school district share one board, the Census Bureau counts them as one government, and so do we.
PAIRED = {"MT", "CA"}


# What a district's name says about its kind. "Steel Valley SD" and "STEEL VALLEY SCHOOL DISTRICT" are one.
SAYS_SCHOOL = set("school schools district public unified community unit cusd sd isd sau of the and no regional reg area".split())


def same_name(units, nces, ccd, schools, state):
    """{Census number: federal number} for the districts that the finance file has no open one for, when exactly one open district
    of the state, and one of ours, has the name."""
    def plain(text):
        words = re.findall(r"[a-z]+", readable(text.upper()).lower())
        return " ".join(sorted(set(words) - SAYS_SCHOOL))

    taken = {nces[x["CENSUS_ID_PID6"]] for x in units if ccd.get(nces.get(x["CENSUS_ID_PID6"]), {}).get("UPDATED_STATUS_TEXT") in OPEN}
    theirs, ours = defaultdict(set), defaultdict(list)
    for lea, agency in ccd.items():
        if regular(agency) and lea not in taken and lea in schools and agency["ST"] not in PAIRED:
            for name in {plain(agency["LEA_NAME"]), plain(schools[lea]["NAME"])}:
                theirs[agency["ST"], name].add(lea)
    for x in units:
        if x["ACTIVE"] == "Y" and nces.get(x["CENSUS_ID_PID6"]) not in taken:
            ours[state[x["FIPS_STATE"]], plain(x["UNIT_NAME"])].append(x["CENSUS_ID_PID6"])
    return {found[0]: min(theirs[key]) for key, found in ours.items() if key[1] and len(found) == len(theirs.get(key, ())) == 1}


def whole(raw):
    """The cities that joined with their county, from the estimates file: {the number of the city, or of its "balance": (the number of
    the whole, its line, the number of its balance)}. The balance is the city without the towns inside it that kept a government, so
    its residents are only a part: 899,274 of the 908,776 that Indianapolis had in 2024."""
    lines, rest = {}, {}
    for x in text_rows(raw / "sub25.csv", "latin1"):
        if x["SUMLEV"] == "170":
            lines[x["STATE"] + x["CONCIT"]] = x
        elif x["SUMLEV"] == "172" and x["NAME"].endswith("(balance)"):
            rest[x["STATE"] + x["CONCIT"]] = x["STATE"] + x["PLACE"]
    return {number: (key, x, rest[key]) for key, x in lines.items() for number in (key, rest[key])}


KIND_WORDS = re.compile(r"\b(?:city|town|township|village|borough|plantation|parish|county|consolidated|unified|metro|metropolitan|government|of|the)\b")


def base_name(name):
    return " ".join(KIND_WORDS.sub(" ", name.lower()).split())


def elsewhere(x, key, maps, alone, listed):
    """Where a government is whose number isn't on the Bureau's map as a working one, with why: (its line on the map, the reason).
    `alone` are the counties with no government of their own, and `listed` the numbers that other governments have."""
    city, town, county = maps
    st, typ, name = key[:2], len(key), base_name(x["UNIT_NAME"])
    mine = city if typ == 7 else town
    # A parish or county that a city's government runs. The city's own number belongs to a town that no longer has a government.
    if st + x["FIPS_COUNTY"] in alone and base_name(county[st + x["FIPS_COUNTY"]]["NAME"]) == name:
        return county[st + x["FIPS_COUNTY"]], "governs its whole county"
    # The land under the same number. The Bureau draws it, and no longer as a town with a government.
    if key in mine and base_name(re.sub(r" (?:CDP|UT)$", "", mine[key]["NAME"])) == name:
        return mine[key], "the map has its land, and no government there"
    # The same town in another county, or a town of exactly the same name in the same county, with a number no other government has.
    for says, found in (("its county has another number on the map", [g for k, g in mine.items() if typ == 10 and k[:2] == st and k[5:] == key[5:]]),
                        ("has another number on the map", [g for k, g in mine.items() if k[:2] == st and k not in listed and base_name(re.sub(r" CDP$", "", g["NAME"])) == name])):
        found = [g for g in found if g["FUNCSTAT"] == "A"]
        if len(found) == 1:
            return found[0], says
    return None, "not on the Census Bureau's 2026 map"


def local(raw, county, dc, ccd, state, reasons, placed):
    city, town = gaz(raw, "place"), gaz(raw, "cousubs")
    schools = {k: v for level in ("elsd", "scsd", "unsd") for k, v in gaz(raw, level).items()
               if not k.endswith("99999")}
    parts, parish = defaultdict(set), {}
    for x in text_rows(raw / "sub25.csv", "latin1"):
        if x["SUMLEV"] == "157":
            parts[x["STATE"] + x["PLACE"]].add(x["STATE"] + x["COUNTY"])
        if x["SUMLEV"] == "050":
            parish[x["STATE"] + x["COUNTY"]] = x
    joined, governments = whole(raw), list(sheet(raw / "units26.zip", 1))
    alone = county.keys() - {x["FIPS_STATE"] + x["FIPS_COUNTY"] for x in governments if x["UNIT_TYPE"][0] == "1"}
    listed = {x["FIPS_STATE"] + x["FIPS_PLACE"] for x in governments if x["UNIT_TYPE"][0] == "2"}
    edge, land = defaultdict(set), {}
    for x in sheet(raw / "grf.zip", suffix="lea_county.xlsx"):
        edge[x["LEAID"]].add(x["STCOUNTY"])
        land[x["LEAID"], x["STCOUNTY"]] = float(x["LANDAREA"])
    with (raw / "saipe25.txt").open(encoding="latin1") as f:
        pop = {r[:2] + r[3:8]: int(r[82:90]) for r in f}
    nces = {x["PID6"]: x["NCESID"] for x in sheet(raw / "schools24.xlsx", limit=10)}
    assert len(nces) == 14077 and len(pop) == 13119
    kinds = {"1": "county", "2": "municipality", "3": "township", "4": "special", "5": "school"}
    units, dependents = (list(sheet(raw / "units26.zip", i)) for i in (3, 4))
    nces.update(same_name(units + dependents, nces, ccd, schools, state))
    parents = {nces[x["CENSUS_ID_PID6"]]: x for x in dependents if x["CENSUS_ID_PID6"] in nces}
    yield from left_out(county, ccd, {nces.get(x["CENSUS_ID_PID6"]) for x in units}, parents, schools, edge, land, pop)
    reasons.update((lea, why_not(a, parents.get(lea), schools, ccd)) for lea, a in ccd.items() if regular(a))
    for i in (1, 2, 3):
        for x in governments if i == 1 else sheet(raw / "units26.zip", i):
            pid = x["CENSUS_ID_PID6"]
            typ = x["UNIT_TYPE"][0] if i == 1 else str(i + 2)
            st = x["FIPS_STATE"]
            co = st + x["FIPS_COUNTY"]
            name = x["UNIT_NAME"].strip()
            row = dict(name=name, plain_name=name.title(), state=state[st], census_id=pid,
                       kind=kinds[typ], active=x["ACTIVE"], website=site(x["WEB_ADDRESS"]),
                       population=x.get("POPULATION", "").replace(",", ""),
                       population_year=x.get("POPULATION_SOURCE_YEAR", ""),
                       function=x.get("FUNCTION_NAME") or x.get("SCHOOL_LEVEL_DESCRIPTION")
                       or x.get("POLITICAL_CODE_DESCRIPTION", ""))
            codes = {co}
            if i == 1:
                code = x["FIPS_PLACE"]
                key = {"1": co, "2": st + code, "3": co + code}[typ]
                geo = {"1": county, "2": city, "3": town}[typ].get(key)
                if pid == "124214":
                    point(row, dc)
                    row.update(kind="district_of_columbia", plain_name="District of Columbia",
                               website=json.loads((ROOT / "evidence/state-web.json").read_text())["DC"][1])
                elif pid == "183701":
                    point(row, county["15003"])
                elif geo and geo.get("FUNCSTAT") not in ("S", "N", "F"):
                    point(row, geo)
                    if typ == "2":
                        codes = parts.get(key, codes)
                    if typ == "1":
                        row["plain_name"] = geo["NAME"]
                elif key in joined:
                    number, line, balance = joined[key]
                    point(row, city[balance])
                    row.update(geoid=number, geo_name=line["NAME"])
                    if int(row["population_year"] or 0) >= 2020:
                        row["population"] = line["POPESTIMATE" + row["population_year"]]
                    placed.append((pid, name, "the middle of the city without the towns inside it"))
                else:
                    geo, why = elsewhere(x, key, (city, town, county), alone, listed)
                    if geo:
                        point(row, geo)
                        row["geo_name"] = geo["NAME"] if geo.get("FUNCSTAT") == "A" else ""      # "Mitchell UT" isn't what anybody calls it.
                        if geo is county.get(co) and int(row["population_year"] or 0) >= 2020:
                            row["population"] = parish[co]["POPESTIMATE" + row["population_year"]]
                    placed.append((pid, name, why if geo else "no position: " + why))
            if i == 3 and pid in nces:
                lea = row["nces_id"] = nces[pid]
                agency = ccd.get(lea, {})
                if lea[:2] == st and agency:
                    row["website"] = row["website"] or site(agency["WEBSITE"])
                    if agency["UPDATED_STATUS_TEXT"] in OPEN:
                        if lea in pop:
                            row.update(population=pop[lea], population_year=2025)
                        if lea in schools:
                            point(row, schools[lea])
                            row["plain_name"] = schools[lea]["NAME"]
                            codes = edge.get(lea, codes)
            row.update(county_fips="|".join(sorted(codes)),
                       counties="|".join(county[k]["NAME"] for k in sorted(codes)))
            yield row


def evidence(name, columns, rows):
    path = ROOT / "evidence" / name
    with path.open("w", encoding="utf8", newline="") as f:
        writer = csv.writer(f, delimiter="\t", lineterminator="\n")
        writer.writerow(columns.split())
        writer.writerows(sorted(rows))


def review_washington(data, ccd):
    places = [x for x in data if x["id"].startswith("wa/")]
    exact = defaultdict(list)
    partial = defaultdict(list)
    claims = Counter(wa_name(x["name"]) for x in places if x["aka"])
    for x in places:
        if x["kind"] == "district" and x.get("census_id"):
            name = x["official"]
            exact[wa_name(name)].append(x)
            if "(" in name:
                labels = re.findall(r"\(([^)]+)\)", name) + [re.sub(r"\([^)]+\)", "", name)]
                for label in labels:
                    partial[x["county"], wa_name(label)].append(x)
    checks = []
    for x in places:
        if not x["aka"] or (x.get("census_id") and x["active"] != "N"):
            continue
        key = wa_name(x["name"])
        if x.get("census_id"):
            reason, code, label = "Census marked inactive", x["census_id"], x["official"]
        elif x["kind"] == "school":
            code = x["nces_id"]
            label = ccd.get(code, {}).get("LEA_NAME", "")
            reason = "State code only, no Census PID" if code else "No state code in CCD"
            if code and wa_name(label) != key:
                reason += " (name differs)"
        else:
            hits = exact[key] or partial[x["county"], key]
            if x.get("match"):
                reason = "Two auditor IDs"
            elif exact[key]:
                reason = "Conflicting county"
            elif hits:
                reason = "Partial name only"
            elif claims[key] > 1:
                reason = "Two auditor IDs, no exact Census match"
            else:
                reason = "Unmatched"
            code = "|".join(r["census_id"] for r in hits)
            label = "|".join(f'{readable(r["official"])} ({r["counties"]})' for r in hits)
        checks.append([reason, x["aka"], x["name"], x["county"], code, label])
    evidence("washington-review.tsv", "reason aka name county census_or_nces other_label", checks)


def audit(raw, state, data, ccd):
    labels = {"GO0005": "county", "GO0007": "city", "GO0008": "town",
              "GO0009": "district", "GO0010": "school", "GO0002": "all"}
    current = {x["census_id"]: x for x in data if x.get("census_id")}
    local = {k: (x["id"][:2], "city" if x["id"] == "dc" else x["kind"]) for k, x in current.items()
             if x["id"] == "dc" or x["kind"] != "state"}
    prior = {}
    for i in (1, 2, 3):
        for row in sheet(raw / "units.zip", i):
            index = int(row["UNIT_TYPE"][0]) if i == 1 else i + 2
            prior[row["CENSUS_ID_PID6"]] = state[row["FIPS_STATE"]].lower(), list(labels.values())[index - 1]
    totals = defaultdict(dict)
    for roster, filename, suffix in ((prior, "totals.zip", "Data.xlsx"), (local, "totals26.zip", ".xlsx")):
        tally = Counter()
        for st, kind in roster.values():
            for group in (st, "us"):
                tally[group, kind] += 1
                tally[group, "all"] += 1
        for row in sheet(raw / filename, suffix=suffix):
            if row["AGG_DESC"] not in labels:
                continue
            st = "us" if row["GEO_ID"] == "0100000US" else state[row["GEO_ID"][-2:]].lower()
            kind = labels[row["AGG_DESC"]]
            expected = 0 if row["AMOUNT"] == "X" else int(row["AMOUNT"])
            if tally[st, kind] != expected:
                raise ValueError(f"{filename} {st} {kind}: got {tally[st, kind]}, expected {expected}")
            totals[row["YEAR"], st][kind] = expected
    assert sum(map(len, totals.values())) == 624
    evidence("counts.tsv", "year state county city town district school all",
             [(year, st, *(values[k] for k in labels.values())) for (year, st), values in totals.items()])
    evidence("prior-only.tsv", "census_id state kind", [(k, *prior[k]) for k in prior.keys() - current.keys()])
    evidence("school-status.tsv", "census_id nces_id status",
             [(k, r["nces_id"], ccd.get(r["nces_id"], {}).get("UPDATED_STATUS_TEXT", "Missing"))
              for k, r in current.items() if r.get("nces_id")
              and ccd.get(r["nces_id"], {}).get("UPDATED_STATUS_TEXT") != "Open"])
    dependents = [(x["CENSUS_ID_PID6"], x["UNIT_NAME"].strip(), current[x["PARENT_CENSUS_ID_PID6"]]["id"])
                  for x in sheet(raw / "units26.zip", 4)]
    assert len(dependents) == 1323
    evidence("dependent-schools.tsv", "census_id name parent", dependents)
    review_washington(data, ccd)
    print("624 Census totals match.")


def build(raw):
    inputs(raw)
    state = {x["STATE"]: x["STUSAB"] for x in text_rows(raw / "states.txt", delimiter="|")
             if x["STUSAB"] != "UM"}
    ccd = {x["LEAID"]: x for x in csv.DictReader(
        io.TextIOWrapper(member(raw / "districts26.zip", ".csv"), encoding="utf-8-sig"))}
    county = gaz(raw, "counties")
    dc, reasons, placed = {}, {}, []
    rows = [defaultdict(str, x) for group in (national(raw, state, dc), local(raw, county, dc, ccd, state, reasons, placed),
                                             puerto_rico(raw, county), boroughs(raw, county), tribes(raw)) for x in group]
    assert len(rows) == 92488
    data = list(places(rows))
    washington(data, ccd)
    previous = (row for p in ROOT.glob("*.csv") if p.name != "changes.csv" for row in text_rows(p))
    changes = list(text_rows(ROOT / "changes.csv"))
    retain(data, previous, changes)
    # The Census Bureau's list of governments can keep one for a while after it ended.
    ended = {x["id"] for x in changes if x["action"] in ("merge", "end")}
    for x in data:
        if x["id"] in ended:
            x["active"] = "N"
    # What websites.py found out about addresses that no longer opened.
    held = {r["place"]: r for r in text_rows(ROOT / "websites" / "checked.csv")}
    for x in data:
        found = held.get(x["id"])
        if found and (x["website"] or "") in ("", *found["was"].split(), found["website"]):
            x["website"] = found["website"]
    audit(raw, state, data, ccd)
    positions(raw, data)
    evidence("joined-counties.tsv", "geoid county place", run_by_cities(raw, county, data))
    # The places whose number isn't on the Bureau's map as a working government, and where they stand instead.
    evidence("positions.tsv", "census_id name position", placed)
    # Every open district of the newest federal list, and why it isn't here when it isn't. test_registry.py holds our list against it.
    here = {x.get("nces_id") for x in data}
    evidence("open-districts.tsv", "nces_id name why_not_here",
             [(lea, "", "") if lea in here else (lea, ccd[lea]["LEA_NAME"], why) for lea, why in reasons.items()])
    return data


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--cache", type=Path, default=Path.home() / ".cache/civic/registry")
    result = build(cli.parse_args().cache)
    write(result)
    (ROOT / "shared-hosts.txt").write_text("\n".join(shared_hosts(result)) + "\n")
    print(f"Wrote {len(result):,} places.")
