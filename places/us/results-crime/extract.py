"""Run with python3 -I extract.py [download directory outside the repository]."""
import csv
import gzip
import hashlib
import io
import json
import random
import re
import shutil
import sys
import unicodedata
import zipfile
import xml.etree.ElementTree as ET
from collections import Counter, defaultdict
from pathlib import Path
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

HERE = Path(__file__).resolve().parent
REGISTRY = HERE.parents[2] / "registry"
API = "https://cde.ucr.cjis.gov/LATEST/"
YEARS = range(2022, 2026)
FIELDS = "place measure category period_type period value status through doc".split()
STATE_FILE = "additional-datasets/srs/estimated_crimes_1979_2025.csv"


def fetch(cache, documents, key, doc):
    directory = key.endswith(".json")
    url = API + ("agency/byStateAbbr/" + key[:2] if directory else "s3/signedurl?key=" + key)
    path = cache / key.replace("/", "_")
    if not path.exists():
        def request(address):
            return urlopen(Request(address, headers={"User-Agent": "civic-data-client/1.0"}), timeout=120)
        address = url
        if not directory:
            with request(url) as response:
                address = json.load(response)[key]
            if urlsplit(address).hostname != "cde-prd-data.s3.us-gov-east-1.amazonaws.com":
                raise ValueError("Review the FBI file host")
        temp = path.with_suffix(".part")
        with request(address) as response, temp.open("wb") as output:
            shutil.copyfileobj(response, output)
        temp.replace(path)
    documents.append(dict(id=doc, url=url, sha256=hashlib.sha256(path.read_bytes()).hexdigest()))
    return path


def sheet(file):
    with zipfile.ZipFile(file) as z:
        strings = ["".join(s.itertext()) for s in ET.fromstring(z.read("xl/sharedStrings.xml"))]
        for row in ET.fromstring(z.read("xl/worksheets/sheet1.xml")).findall(".//{*}row"):
            cells = {}
            for c in row:
                v = c.findtext("{*}v")
                if v is not None:
                    cells[c.get("r").rstrip("0123456789")] = strings[int(v)] if c.get("t") == "s" else v
            yield int(row.get("r")), cells


def norm(name):
    return re.sub("[^a-z0-9]", "", unicodedata.normalize("NFKD", name.lower()))


def place_index(st):
    rows = list(csv.DictReader((REGISTRY / (st.lower() + ".csv")).open()))
    counties = {r["id"]: norm(re.sub(r" (County|Parish|Borough)$", "", r["name"]))
                for r in rows if r["kind"] == "county" and r["active"] == "Y"}
    index = defaultdict(set)
    for pid, name in counties.items():
        index["County", name, name].add(pid)
    for r in rows:
        if r["active"] != "Y" or r["kind"] not in ("city", "town"):
            continue
        name = r["name"]
        names = {name}
        if r["function"] == "Town":
            names.add(name.removesuffix(" Town"))
        for county in r["county"].split("|"):
            if county in counties:
                for n in names:
                    index["City", counties[county], norm(n)].add(r["id"])
    return index


def directory_matches(path, st, omitted):
    index = place_index(st)
    matched = defaultdict(set)
    for rows in json.loads(path.read_bytes()).values():
        for r in rows:
            typ, ori, county = r["agency_type_name"], r["ori"], norm(r["counties"] or "")
            if typ not in ("County", "City"):
                continue
            name = r["agency_name"]
            suffix = r" Police Department$" if typ == "City" else r" (?:County|Parish) Sheriff(?:'s)? (?:Office|Department)$"
            base = re.sub(suffix, "", name, flags=re.I)
            ids = index[typ, county, norm(base)]
            if base == name or len(ids) != 1 or r["state_abbr"] != st or not ori.endswith("00"):
                omitted.writerow(["directory", ori, typ, county, name, "no unique matching government or agency type"])
                continue
            matched[typ, norm(base)].add((ori, next(iter(ids))))
    return matched


def monthly(path, year):
    # Return A stores seven-character ORIs and twelve 590-byte months after a 305-byte header.
    data = {}
    with zipfile.ZipFile(path) as z, z.open(z.namelist()[0]) as source:
        for raw in source:
            line = raw.rstrip(b"\r\n")
            if len(line) != 7385 or line[13:15] != str(year)[2:].encode():
                raise ValueError(f"Review Return A layout for {year}")
            ori = line[3:10].decode("ascii") + "00"
            if ori in data or any(not re.fullmatch(rb"(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])\d\d", line[i+2:i+8])
                                  for i in range(305, 7385, 590)):
                data[ori] = None
                continue
            # Actual offenses. Assault includes simple assault, which the violent total excludes.
            totals = [0] * 7
            for i in range(462, 7385, 590):
                cells = [line[i+5*j:i+5*j+5] for j in (0, 2, 5, 10, 15, 16, 20, 21)]
                if not all(v.isdigit() for v in cells):
                    data[ori] = None
                    break
                murder, rape, robbery, assault, simple, burglary, theft, auto = map(int, cells)
                values = murder, rape, robbery, assault - simple, burglary, theft, auto
                totals = [a+b for a, b in zip(totals, values)]
            else:
                data[ori] = (norm(line[120:144].decode("latin1")), line[44:53].lstrip(b"0").decode(), tuple(totals))
    return data


def annual(path, year, typ, states):
    table = 8 if typ == "City" else 10
    compact = table == 10 and year < 2024
    name = "C" if table == 10 and not compact else "B"
    cols = "CDEFGHIJK" if compact else "DEFGHIJKL"
    with zipfile.ZipFile(path) as z:
        member, = [n for n in z.namelist() if f"Table_{table}_" in n and n.endswith(".xlsx")]
        rows = sheet(io.BytesIO(z.read(member)))
    state = ""
    for row, cells in rows:
        if row <= (4 if table == 8 else 5) or name not in cells:
            continue
        if cells.get("A"):
            state = states.get(norm(re.sub(r"\d+$", "", cells["A"].split(" - ")[0].strip())), "")
        numbers = [cells.get(c, "") for c in cols]
        values = tuple(map(int, numbers)) if all(v.isdigit() for v in numbers) else ()
        loc = (f"{year % 100}tbl{table:02}", row, cols[0], cols[5], member)
        label = cells[name]
        if year == 2024 and typ == "City" and state == "CA" and label == "Los Angeles2":
            label = "Los Angeles"
        yield state, label, values, loc, cells.get("C") if typ == "City" else None


def build(cache):
    docs, checks, totals = [], [], []
    footnoted = {}
    rows, states, match, seen = defaultdict(list), {}, {}, set()
    sample = []
    revisions = (cache / "crime-differences.csv").open("w", newline="")
    revised = csv.writer(revisions)
    revised.writerow(["year", "ori", "place", "published violent", "monthly violent", "published property", "monthly property"])
    audit = (cache / "crime-exclusions.csv").open("w", newline="")
    omitted = csv.writer(audit)
    omitted.writerow(["year", "id", "type", "county", "name", "reason"])
    for f in REGISTRY.glob("??.csv"):
        if f.stem in {"us", "pr", "vi", "gu", "mp", "as"}:
            continue
        st = f.stem.upper()
        states[norm(next(csv.DictReader(f.open()))["name"])] = st
        path = fetch(cache, docs, st + ".json", "directory-" + f.stem)
        match[st] = directory_matches(path, st, omitted)
    if len(states) != 51:
        raise ValueError("Check state coverage")

    def add(place, scope, year, values, doc, locator, ori=""):
        for kind, value, col in zip(("violent", "property"), values, locator[2:4]):
            measure = scope + "_" + kind
            key = place, measure, year
            if key in seen:
                raise ValueError(key)
            seen.add(key)
            status = "estimated" if scope == "estimated" else "final"
            rows[place[:2]].append((place, measure, "", "calendar_year", str(year), value, status, f"{year}-12-31", doc))
            ref = dict(place=place, period=str(year), measure=measure)
            printed = dict(doc=doc, sheet=locator[0], cell=col + str(locator[1]), as_printed=str(value))
            if len(locator) == 5:
                printed["file"] = locator[4]
            if place == "wa" and year == 2025:
                totals.append(dict(says="FBI state estimate of " + kind + " crime", **printed, adds_up=ref))
            if (place, year) in {("nd", 2022), ("ak", 2022), ("ca", 2023), ("wa/seattle", 2025), ("wa/king-county", 2024),
                                 ("ca/los-angeles", 2024), ("wa/seattle", 2022), ("wa/ritzville", 2023),
                                 ("wa/ritzville", 2025), ("al/abbeville", 2025), ("tx/houston", 2024),
                                 ("ma/brookline-town", 2025), ("ny/buffalo", 2025), ("co/boulder", 2023)}:
                checks.append(dict(**ref, category="", **printed, **({"ori": ori} if ori else {})))

    for row, c in sheet(fetch(cache, docs, STATE_FILE, "states")):
        if c.get("A") not in set(map(str, YEARS)) or c.get("B") not in match:
            continue
        v, p = int(c["E"]), int(c["K"])
        if v != sum(int(c[k]) for k in "FHIJ") or p != sum(int(c[k]) for k in "LMN"):
            raise ValueError(row)
        # The historic file uses NC for both North Carolina and North Dakota in 2022.
        if c["A"] == "2022" and c["C"].strip() == "North Dakota" and c["B"] == "NC":
            table = fetch(cache, docs, "cius/2023/cius-estimations-2023.zip", "estimates-2023")
            with zipfile.ZipFile(table) as z:
                member, = [n for n in z.namelist() if "Table_4_" in n]
                other = dict(sheet(io.BytesIO(z.read(member))))[85]
            if (other["A"].strip(), other["B"], int(other["D"]), int(other["N"])) != ("North Dakota", "2022", v, p):
                raise ValueError("Review the North Dakota estimate")
            add("nd", "estimated", 2022, (v, p), "estimates-2023", ("23tbl04", 85, "D", "N", member))
            continue
        if states[norm(re.sub(r"\d+$", "", c["C"].strip()))] != c["B"]:
            raise ValueError("Conflicting FBI state and name")
        if c["C"].strip()[-1].isdigit():
            footnoted[c["C"].strip()] = c["B"].lower()
        add(c["B"].lower(), "estimated", int(c["A"]), (v, p), "states", ("estimated_crimes_1979_2025", row, "E", "K"))
    if len(seen) != 2 * 51 * len(YEARS):
        raise ValueError("Missing state estimates")
    for year in YEARS:
        doc = f"tables-{year}"
        tables = fetch(cache, docs, f"cius/{year}/offenses-known-to-le-{year}.zip", doc)
        counts = monthly(fetch(cache, docs, f"master_files/reta/reta-{year}.zip", f"monthly-{year}"), year)
        for typ in ("City", "County"):
            records = list(annual(tables, year, typ, states))
            names = Counter((st, norm(n)) for st, n, *_ in records)
            for st, name, v, loc, population in records:
                ids = match.get(st, {}).get((typ, norm(name)), set())
                if len(ids) != 1 or names[st, norm(name)] != 1:
                    omitted.writerow([year, st, typ, "", name, "missing or ambiguous directory match"])
                    continue
                ori, place = next(iter(ids))
                if place == "ca/los-angeles" and year < 2024:
                    omitted.writerow([year, ori, typ, "", name, "2024 Table 8 footnote 2 marks a break"])
                    continue
                if not counts.get(ori):
                    omitted.writerow([year, ori, typ, "", name, "missing, incomplete or ambiguous monthly record"])
                    continue
                agency, pop, parts = counts[ori]
                if agency != norm(name) or (typ == "City" and population != pop):
                    omitted.writerow([year, ori, typ, "", name, "agency name or population differs"])
                    continue
                if not v or v[0] != sum(v[1:5]) or v[5] != sum(v[6:]):
                    omitted.writerow([year, ori, typ, "", name, "annual components missing or inconsistent"])
                    continue
                comparison = (place, ori, v[0], sum(parts[:4]), v[5], sum(parts[4:]))
                if v[1:5]+v[6:] != parts:
                    if year == max(YEARS):
                        omitted.writerow([year, ori, typ, "", name, "latest monthly and annual counts disagree"])
                        continue
                    revised.writerow([year, ori, place, *comparison[2:]])
                add(place, "police" if typ == "City" else "sheriff", year, (v[0], v[5]), doc, loc, ori)
                if year == 2025:
                    sample.append(comparison)
    audit.close()
    revisions.close()
    with (cache / "crime-sample.csv").open("w") as f:
        writer = csv.writer(f)
        writer.writerow(["place","ori","annual_violent","monthly_violent","annual_property","monthly_property"])
        writer.writerows(random.Random(20261224).sample(sorted(sample), 12))
    if len(checks) < 10:
        raise ValueError("Review spot checks")
    (HERE / "figures").mkdir(exist_ok=True)
    for st, figures in rows.items():
        out = io.StringIO()
        writer = csv.writer(out, lineterminator="\n")
        writer.writerow(FIELDS)
        writer.writerows(sorted(figures))
        (HERE / "figures" / (st + ".csv.gz")).write_bytes(gzip.compress(out.getvalue().encode(), mtime=0))
    replay = [dict(doc="states", sheet="estimated_crimes_1979_2025", id_column="state_name",
                   matches="name", kind="state", places=footnoted, where={"year": str(year)}, period=str(year),
                   columns={"estimated_violent": "violent_crime", "estimated_property": "property_crime"})
              for year in YEARS]
    proof = dict(documents=sorted(docs, key=lambda d: d["id"]), totals=totals, checks=checks, replay=replay)
    (HERE / "proof.json").write_text(json.dumps(proof, indent=2) + "\n")
    print(len(seen), "figures", len(checks), "checks", len(sample), "2025 local agencies")


if __name__ == "__main__":
    cache = Path(sys.argv[1]) if len(sys.argv) > 1 else Path.home() / ".cache" / "civic" / "downloads" / "results-crime"
    cache.mkdir(mode=0o700, parents=True, exist_ok=True)
    build(cache)
