"""Run with python3 -I extract.py [download directory outside the repository].

A row in an FBI city or county table becomes an FBI agency number (ORI) first, through the FBI's own employee file,
which prints the same name and population beside the number. The number then becomes the government that runs the agency:
same state, a county in common by Census code, the same name and kind, and a similar population.

The yearly tables only hold what passed the FBI's review and its deadline. A department they leave out is read from the
FBI's file of monthly reports instead, when all twelve months are there. For 100,000 people or more, the FBI's public page
has to say the same."""
import csv
import gzip
import hashlib
import io
import json
import re
import shutil
import sys
import time
import unicodedata
import zipfile
import xml.etree.ElementTree as ET
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

HERE = Path(__file__).resolve().parent
REGISTRY = HERE.parents[2] / "registry"
API = "https://cde.ucr.cjis.gov/LATEST/"
CENSUS = "https://www2.census.gov/geo/docs/reference/codes2020/"
YEARS = range(2022, 2026)
FIELDS = "place measure category period_type period value status through doc".split()
STATE_FILE = "additional-datasets/srs/estimated_crimes_1979_2025.csv"
EMPLOYEES = "additional-datasets/law-enforcement/lee_1960_2025.csv"
PARTICIPATION = "additional-datasets/ucr/ucr_participation_1960_2025.csv"
TYPE = r" (Charter Township|Township|Village|Borough|Town|City)$"
VIOLENT = {"Murder": "F", "Rape, older definition": "G", "Rape": "H", "Robbery": "I", "Aggravated assault": "J"}
PROPERTY = {"Burglary": "L", "Theft": "M", "Vehicle theft": "N"}
OLD_RAPE, NEW_RAPE = "Rape, older definition", "Rape"
# Where each kind of crime stands in a department's row: violent, murder, rape, robbery, assault, property, burglary, theft, vehicle theft.
KINDS = {"violent": {"Murder": 1, "Robbery": 3, "Aggravated assault": 4}, "property": {"Burglary": 6, "Vehicle theft": 8}}
LARGE = 100000
LEFT_OUT = "The FBI's yearly tables leave this department out, because it reported late or didn't pass their review. This is the count in the FBI's file of monthly reports."

# Departments whose printed name isn't the name of the government that runs them. Each was looked up by its number.
RUNS = {
    "KY0568000": "ky/louisville", "TN0190100": "tn/nashville", "GA0290100": "ga/athens", "NC0600100": "nc/charlotte",
    "NV0020100": "nv/clark-county", "NJ0040800": "nj/camden", "LA0550100": "la/terrebonne", "NM0150100": "nm/los-alamos-county",
    "CA0560800": "ca/san-buenaventura", "CA0400400": "ca/el-paso-de-robles", "CA0270100": "ca/carmel-by-the-sea", "CA0050100": "ca/angels-city",
    "FL0500500": "fl/lake-worth-beach", "FL0150100": "fl/cross", "MI6358500": "mi/milford", "VT0060300": "vt/swanton", "NJ0071700": "nj/orange-city-township", "NJ0181500": "nj/peapack-and-gladstone",
    "MA0031200": "ma/north-attleborough-town", "MA0121700": "ma/middleborough-town", "MA0094500": "ma/tyngsborough-town",
    "MA0021200": "ma/lanesborough-town", "KY0070100": "ky/middlesborough", "OH0311700": "oh/the-village-of-indian-hill",
    "OK0750100": "ok/new-cordell", "WI0651100": "wi/fontana", "WI0370600": "wi/marathon", "WV0330100": "wv/bath",
    "NY0276700": "ny/webster-town", "NY0335000": "ny/camillus-town", "NY0324100": "ny/new-hartford-town", "NY0552700": "ny/new-paltz-town",
    "NY0315400": "ny/lewiston-town", "NY0583000": "ny/macedon-town", "NY0456800": "ny/waterford-town", "NY0502000": "ny/addison-town",
    "NY0595600": "ny/mamaroneck-town", "AK0011800": "ak/north-slope-borough", "AK0010700": "ak/petersburg-borough",
    "AK0012100": "ak/haines-borough", "AK0011000": "ak/skagway-borough", "AK0014600": "ak/bristol-bay-borough",
    # The city and county are one government here, and its police are the sheriff's office.
    "FL0160000": "fl/jacksonville", "GA1210000": "ga/augusta", "GA0110000": "ga/macon-bibb", "GA1520000": "ga/webster-county",
    "KS0360000": "ks/greeley-county", "MT0470000": "mt/butte-silver-bow", "MT0120000": "mt/anaconda-deer-lodge", "NV0130000": "nv/carson-city",
    "TN0850000": "tn/hartsville", "TN0640000": "tn/lynchburg",
}
# What the state's own file corrects. California has 102,289 property crimes for Los Angeles in 2024, and both files have about
# 86,600 for 2025. Oakland found mistakes in its 2023 and sent the state new numbers: 10,190 violent and 39,069 property crimes.
# San Jose's 2023 is the other way round: the state's file has only ten months of it.
CORRECTED = {("ca/los-angeles", 2024, "property"), ("ca/oakland", 2023, "violent"), ("ca/oakland", 2023, "property")}
SHERIFFS = {k for k in RUNS if k.endswith("0000") and k[:2] in ("FL", "GA", "KS", "MT", "NV", "TN")}
SAYS = {
    "NV0020100": "This is the Las Vegas Metropolitan Police Department. It serves the city of Las Vegas and the parts of the county outside other cities.",
    "NC0600100": "This department also serves parts of Mecklenburg County outside Charlotte.",
    "NJ0040800": "Camden County runs this department. The FBI lists it for the city of Camden.",
    "LA0550100": "This is the Houma police department. The parish sheriff reports separately.",
}


def fetch(cache, documents, key, doc):
    directory = key.endswith(".json")
    url = key if key.startswith("https:") else API + ("agency/byStateAbbr/" + key[:2] if directory else "s3/signedurl?key=" + key)
    path = cache / key.removeprefix(CENSUS).replace("/", "_")
    if not path.exists():
        def request(address):
            return urlopen(Request(address, headers={"User-Agent": "civic-data-client/1.0"}), timeout=120)
        address = url
        if "signedurl" in url:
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


def table(path, number):
    with zipfile.ZipFile(path) as z:
        member, = [n for n in z.namelist() if f"Table_{number}_" in n and n.endswith(".xlsx")]
        return member, list(sheet(io.BytesIO(z.read(member))))


def norm(name):
    return re.sub("[^a-z0-9]", "", unicodedata.normalize("NFKD", name.lower()))


def county(name):
    return re.sub("^saint", "st", norm(re.sub(r"(?i) (county|parish|borough|census area|municipality|city and borough)$", "", name.strip())))


def split(label):
    """'Franklin Township, Warren County' is a name, a kind of place and a county."""
    name, _, place = bare(label).partition(", ")
    name = re.sub(r"^(Town|Village|City) of (.*)$", r"\2 \1", name)
    kind = re.search(TYPE, name)
    return name, kind[1] if kind else "", county(place) if place else ""


def bare(label):
    return re.sub(r"(?i)\s*(Police (Department|Dept)\w?|Sheriff'?s? (Office|Department))(?=, .* County$|$)", "", label)


def same_kind(kind, r):
    """New York's towns and Pennsylvania's townships are the same kind of thing, and the FBI calls Wisconsin's towns townships."""
    return bool(kind) and kind.split()[-1].replace("Township", "Town") == r["function"].split()[-1].replace("Township", "Town")


class Governments:
    def __init__(self, places_by_county, towns_by_county):
        lies_in = defaultdict(set)
        self.known = defaultdict(set)
        for path, code in ((places_by_county, "PLACEFP"), (towns_by_county, "COUSUBFP")):
            with path.open(encoding="utf-8-sig") as stream:
                for r in csv.DictReader(stream, delimiter="|"):
                    middle = r["COUNTYFP"] if code == "COUSUBFP" else ""
                    lies_in[r["STATEFP"] + middle + r[code]].add(county(r["COUNTYNAME"]))
                    self.known[r["STATE"]].add(county(r["COUNTYNAME"]))
        self.named, self.counties, self.all = defaultdict(list), {}, {}
        self.states = {}
        for f in sorted(REGISTRY.glob("??.csv")):
            st = f.stem.upper()
            if st in {"US", "PR", "VI", "GU", "MP", "AS"}:
                continue
            with f.open() as stream:
                rows = [r for r in csv.DictReader(stream) if r["active"] == "Y"]
            self.states[norm(rows[0]["name"])] = st
            names = {r["id"]: county(r["name"]) for r in rows if r["kind"] == "county"}
            for r in rows:
                if r["kind"] not in ("city", "town", "county"):
                    continue
                self.all[r["id"]] = r
                if r["kind"] == "county":
                    self.counties[st, names[r["id"]]] = r["id"]
                    continue
                r["in"] = {names[c] for c in r["county"].split("|") if c in names} | lies_in.get(r["geoid"], set())
                name = re.sub(r"^(Town|City|Village) of | \(.*\)$", "", r["name"])
                for key in {norm(name), norm(re.sub(TYPE, "", name))}:
                    self.named[st, key].append(r)

    def match(self, st, label, counties, people):
        """The one city or town with this name, in one of these counties, of about this size. Or None and why."""
        name, kind, own = split(label)
        counties = ({own} if own else counties) & self.known[st]    # Connecticut's are planning regions now.
        same = {r["id"]: r for r in self.named[st, norm(name)]}
        if kind:
            same.update({r["id"]: r for r in self.named[st, norm(re.sub(TYPE, "", name))] if same_kind(kind, r)})
        if not same:
            return None, "no city or town has this name"
        near = [r for r in same.values() if not counties or not r["in"] or counties & r["in"]]
        if not near:
            return None, "the name is in another county"
        of_kind = [r for r in near if same_kind(kind, r)] or [r for r in near if not kind and r["kind"] == "city"] or near
        size = {r["id"]: people / int(r["population"] or 0) if int(r["population"] or 0) else 0 for r in near}
        alike = [r for r in of_kind if 0.8 <= size[r["id"]] <= 1.25] or [r for r in near if 0.8 <= size[r["id"]] <= 1.25]
        if len(alike) == 1:
            return alike[0]["id"], ""
        if not alike and len(of_kind) == 1 and 0.1 <= size[of_kind[0]["id"]] <= 6:
            return of_kind[0]["id"], ""
        return None, "two places fit" if alike or len(of_kind) > 1 else "the population is too different"


class Agencies:
    """The FBI's agency number for a name in its yearly tables."""

    def __init__(self, employees, directories):
        self.printed, self.info, self.listed, self.called, self.who = defaultdict(set), {}, defaultdict(set), {}, defaultdict(dict)
        with employees.open(encoding="utf-8-sig", newline="") as stream:
            for r in csv.DictReader(stream):
                if int(r["data_year"]) not in YEARS or r["agency_type_name"] not in ("City", "County"):
                    continue
                unit = "" if r["pub_agency_unit"] == "NULL" else r["pub_agency_unit"]
                label = norm(r["pub_agency_name"] + unit)
                size = r["population"] if r["agency_type_name"] == "City" else ""
                self.printed[int(r["data_year"]), r["state_abbr"], r["agency_type_name"], label, size].add(r["ori"])
                self.info[r["ori"]] = r["county_name"]
                self.who[r["ori"]][int(r["data_year"])] = r["state_abbr"], r["agency_type_name"], r["pub_agency_name"].strip() + (" " + unit if unit else ""), int(r["population"] or 0)
        for st, path in directories.items():
            for rows in json.loads(path.read_bytes()).values():
                for r in rows:
                    if r["agency_type_name"] not in ("City", "County"):
                        continue
                    self.info[r["ori"]] = r["counties"] or self.info.get(r["ori"], "")
                    self.called[r["ori"]] = r["agency_name"]
                    names = {norm(r["agency_name"])}
                    if r["agency_type_name"] == "City" or "Sheriff" in r["agency_name"]:
                        names.add(norm(bare(r["agency_name"])))
                    for name in names:
                        self.listed[st, r["agency_type_name"], name].add(r["ori"])

    def number(self, year, st, typ, label, people, monthly):
        """The number, and how it was found."""
        found = self.printed[year, st, typ, norm(label), people if typ == "City" else ""]
        if len(found) == 1:
            return next(iter(found)), "employee file"
        if (year, st, typ, label) == (2022, "FL", "County", "Miami-Dade"):     # That year's table leaves out "Police Department".
            return "FL0130000", "looked up"
        if typ == "City":
            found = {o for o in monthly.get((norm(label), people), ()) if o in self.info and o[:2] == ("NB" if st == "NE" else st)}
            if len(found) == 1:
                return next(iter(found)), "monthly file"
        for form in (label, label + " County", label + " Parish", label + " Police Department"):
            found = self.listed[st, typ, norm(form)]
            if len(found) == 1:
                return next(iter(found)), "agency list"
        return "", ""

    def counties(self, ori):
        return {county(c) for c in self.info[ori].split(",") if c.strip()}


def monthly(path, year):
    """Return A: seven-character numbers and twelve 590-byte months after a 305-byte header."""
    data, names = {}, defaultdict(set)
    with zipfile.ZipFile(path) as z, z.open(z.namelist()[0]) as source:
        for raw in source:
            line = raw.rstrip(b"\r\n")
            if len(line) != 7385 or line[13:15] != str(year)[2:].encode():
                raise ValueError(f"Review Return A layout for {year}")
            ori = line[3:10].decode("ascii") + "00"
            people = sum(int(line[i:i+9].strip() or 0) for i in (44, 59, 74))    # A city in several counties has several parts.
            names[norm(line[120:144].decode("latin1")), str(people)].add(ori)
            blank = sum(not re.fullmatch(rb"(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])\d\d", line[i+2:i+8]) for i in range(305, 7385, 590))
            totals = [0] * 7
            for i in range(462, 7385, 590):
                cells = [line[i+5*j:i+5*j+5] for j in (0, 2, 5, 10, 15, 16, 20, 21)]
                if not all(v.isdigit() for v in cells):
                    blank += 1
                    continue
                murder, rape, robbery, assault, simple, burglary, theft, auto = map(int, cells)
                values = murder, rape, robbery, assault - simple, burglary, theft, auto
                totals = [a+b for a, b in zip(totals, values)]
            data[ori] = None if ori in data else (tuple(totals), blank)
    return data, names


def annual(path, year, typ, states):
    number = 8 if typ == "City" else 10
    compact = number == 10 and year < 2024
    name = "C" if number == 10 and not compact else "B"
    cols = "CDEFGHIJK" if compact else "DEFGHIJKL"
    member, rows = table(path, number)
    state = ""
    for row, cells in rows:
        if row <= (4 if number == 8 else 5) or name not in cells:
            continue
        if cells.get("A"):
            state = states.get(norm(re.sub(r"\d+$", "", cells["A"].split(" - ")[0].strip())), "")
        numbers = [cells.get(c, "") for c in cols]
        values = tuple(map(int, numbers)) if all(v.isdigit() for v in numbers) else ()
        loc = (f"{year % 100}tbl{number:02}", row, cols[0], cols[5], member)
        label = cells[name].strip()
        broken = label == "Los Angeles2"    # The 2024 table's only marked name. Its footnote 2 says not to compare it with earlier years.
        yield state, label.rstrip("2") if broken else label, values, loc, cells.get("C", "") if typ == "City" else ""


def off(a, b):
    """Two counts of the same thing that rounding or a late report can't explain."""
    return abs(a - b) > max(20, max(a, b) / 5)


def explorer(cache, docs, numbers, year):
    """What the FBI's own web page says today for these departments: violent and property crimes in a year."""
    path = cache / f"explorer-{year}.json"
    held = json.loads(path.read_text()) if path.exists() else {}

    def ask(job):
        ori, kind = job
        url = API + f"summarized/agency/{ori}/{kind}?from=01-{year}&to=12-{year}"
        with urlopen(Request(url, headers={"User-Agent": "civic-data-client/1.0"}), timeout=60) as response:
            series = json.load(response)["offenses"]["actuals"]
        months = next((list(v.values()) for k, v in series.items() if k.endswith("Offenses")), [])
        return ori, kind, sum(months) if len(months) == 12 and None not in months else None

    with ThreadPoolExecutor(2) as pool:    # The FBI turns away a computer that asks too fast.
        for ori, kind, count in pool.map(ask, [(o, k) for o in numbers if o not in held for k in "VP"]):
            held.setdefault(ori, {})[kind] = count
    path.write_text(json.dumps(held))
    docs.append(dict(id="explorer", url=API + f"summarized/agency/NY0303000/V?from=01-{year}&to=12-{year}",
                     changes="The FBI adds late reports to this page every month. Each department has its own page, by its number."))
    return held


def public_counts(cache, numbers):
    """Violent and property crimes in each year on the FBI's public page, or None for a year it doesn't hold in full."""
    path = cache / "explorer-left-out.json"
    held = json.loads(path.read_text()) if path.exists() else {}
    for ori in sorted(numbers - held.keys()):
        found = {}
        for kind in "VP":
            url = API + f"summarized/agency/{ori}/{kind}?from=01-{min(YEARS)}&to=12-{max(YEARS)}"
            for wait in (30, 120, 300, 0):    # The FBI turns away a computer that asks too fast.
                time.sleep(0.4)
                try:
                    with urlopen(Request(url, headers={"User-Agent": "civic-data-client/1.0"}), timeout=60) as response:
                        series = json.load(response)["offenses"]["actuals"]
                    break
                except OSError:
                    if not wait:
                        raise
                    time.sleep(wait)
            months = next((v for k, v in series.items() if k.endswith("Offenses")), {})
            years = {str(y): [n for month, n in months.items() if month.endswith(str(y))] for y in YEARS}
            found[kind] = {y: sum(v) if len(v) == 12 and None not in v else None for y, v in years.items()}
        held[ori] = found
        path.write_text(json.dumps(held))
    return held


def build(cache):
    docs, checks, totals, notes, rows, seen = [], [], [], [], defaultdict(list), {}
    audit = (cache / "crime-exclusions.csv").open("w", newline="")
    omitted = csv.writer(audit, lineterminator="\n")
    omitted.writerow("year state type name people violent property ori reason".split())
    governments = Governments(fetch(cache, docs, CENSUS + "national_place_by_county2020.txt", "census-places"),
                              fetch(cache, docs, CENSUS + "national_cousub2020.txt", "census-towns"))
    states = governments.states
    if len(states) != 51:
        raise ValueError("Check state coverage")
    directories = {st: fetch(cache, docs, st + ".json", "directory-" + st.lower()) for st in states.values()}
    agencies = Agencies(fetch(cache, docs, EMPLOYEES, "employees"), directories)

    def add(place, measure, category, year, value, status, doc):
        key = place, measure, category, year
        if key in seen:
            raise ValueError(key)
        seen[key] = value
        rows[place[:2]].append((place, measure, category, "calendar_year", str(year), value, status, "", doc))

    def prove(place, measure, category, year, doc, name, cell, printed, file="", ori=""):
        if len(printed) and int(printed) != seen[place, measure, category, year]:
            raise ValueError((place, measure, year))
        checks.append(dict(place=place, measure=measure, category=category, period=str(year), doc=doc, sheet=name, cell=cell,
                           as_printed=printed, **({"file": file} if file else {}), **({"ori": ori} if ori else {})))

    def note(place, measure, category, year, kind, text):
        if len(text) > 200:
            raise ValueError(text)
        notes.append(dict(place=place, measure=measure, category=category, period=str(year), kind=kind, note=text))

    def withdraw(place, scope, year):
        gone = {(place, scope + "_violent", str(year)), (place, scope + "_property", str(year))}
        rows[place[:2]] = [r for r in rows[place[:2]] if (r[0], r[1], r[4]) not in gone]
        checks[:] = [c for c in checks if (c["place"], c["measure"], c["period"]) not in gone]

    series(cache, docs, states, add, prove, note, totals)
    matched = {}
    local(cache, docs, states, governments, agencies, add, prove, note, withdraw, omitted, matched)
    audit.close()
    (HERE / "figures").mkdir(exist_ok=True)
    for st, figures in rows.items():
        out = io.StringIO()
        writer = csv.writer(out, lineterminator="\n")
        writer.writerow(FIELDS)
        writer.writerows(sorted(figures))
        (HERE / "figures" / (st + ".csv.gz")).write_bytes(gzip.compress(out.getvalue().encode(), mtime=0))
    everywhere = dict(doc="states", sheet="estimated_crimes_1979_2025", id_column="state_name", matches="name", kind="state",
                      places={"District of Columbia4": "dc", "Florida3": "fl", "North Dakota3": "nd"}, period_column="year")
    printed = {"estimated_violent": "violent_crime", "estimated_property": "property_crime", "crime_population": "population",
               "estimated_violent/Murder": "homicide", "estimated_violent/Robbery": "robbery",
               "estimated_violent/Aggravated assault": "aggravated_assault", "estimated_property/Burglary": "burglary",
               "estimated_property/Theft": "larceny", "estimated_property/Vehicle theft": "motor_vehicle_theft"}
    replay = [dict(everywhere, columns=c) for c in (printed, {"estimated_violent/" + NEW_RAPE: "rape_revised"},
                                                    {"estimated_violent/" + OLD_RAPE: "rape_legacy"})]
    used = {c["doc"] for c in checks} | {r[-1] for f in rows.values() for r in f} | {"employees", "census-places", "census-towns", "participation", "explorer"}
    proof = dict(documents=[d for d in docs if d["id"] in used or d["id"].startswith(("directory", "monthly"))],
                 totals=totals, checks=checks, replay=replay, agencies=dict(sorted(matched.items())))
    (HERE / "proof.json").write_text(json.dumps(proof, indent=1) + "\n")
    (HERE / "notes.json").write_text(json.dumps(sorted(notes, key=lambda n: (n["place"], n["measure"], n["category"], n["period"])), indent=1, ensure_ascii=False) + "\n")
    print(sum(map(len, rows.values())), "figures", len(checks), "checks", len(matched), "agencies", len(notes), "notes")


def series(cache, docs, states, add, prove, note, totals):
    """Every state from 1979, and the country: the same file to 2005, then the FBI's newer trend table."""
    lines = {r: c for r, c in sheet(fetch(cache, docs, STATE_FILE, "states")) if c.get("A", "").isdigit()}
    # The country's own rows have no name in this file, so the checker can't look them up as it does the states'.
    docs.append(dict(docs[-1], id="states-total"))
    member, trend = table(fetch(cache, docs, "cius/2025/cius-estimations-2025.zip", "trend"), 1)
    part = {}
    with fetch(cache, docs, PARTICIPATION, "participation").open(newline="") as stream:
        for year, name, listed, sent, *_ in csv.reader(stream):
            if norm(name) in states:
                part[states[norm(name)].lower(), year] = int(sent), int(listed)

    def put(place, year, doc, people, crimes, sums):
        add(place, "crime_population", "", year, people, "estimated", doc)
        for measure, total, parts in crimes:
            add(place, measure, "", year, total, "estimated", doc)
            for name, value in parts.items():
                add(place, measure, name, year, value, "estimated", doc)
            gap = total - sum(parts.values())
            if gap:
                note(place, measure, "", year, "as_filed", f"The FBI's total is {abs(gap):,} {'more' if gap > 0 else 'less'} than its kinds of crime add up to. Both are shown as printed.")

    rape = {}
    for row, c in lines.items():
        year, st = int(c["A"]), c.get("B")
        value = lambda k: int(c[k]) if str(c.get(k, "")).strip().isdigit() else None
        place = st.lower() if st else "us"
        # The 2022 file prints NC beside North Dakota. A second FBI table has the same counts under the right name.
        if year == 2022 and st == "NC" and c["C"].strip() == "North Dakota":
            other_member, other = table(fetch(cache, docs, "cius/2023/cius-estimations-2023.zip", "estimates-2023"), 4)
            other = dict(other)[85]
            if (other["A"].strip(), other["B"], int(other["D"]), int(other["N"])) != ("North Dakota", "2022", value("E"), value("K")):
                raise ValueError("Review the North Dakota estimate")
            place = "nd"
        elif st and states[norm(re.sub(r"\d+$", "", c["C"].strip()))] != st:
            raise ValueError("Conflicting FBI state and name")
        rape[place, year] = value("G"), value("H")
        if place == "us" and year > 2005:
            continue
        kinds = {k: value(col) for k, col in VIOLENT.items() if k != (OLD_RAPE if year > 2012 else NEW_RAPE)}
        put(place, year, "states" if st else "states-total", value("D"), [("estimated_violent", value("E"), kinds), ("estimated_property", value("K"), {k: value(col) for k, col in PROPERTY.items()})], True)
        if (place, year) in {("us", 1979), ("us", 1991), ("ak", 1979), ("ny", 1990), ("tx", 1993), ("ca", 2005), ("fl", 2020), ("il", 2021), ("ks", 1996), ("ms", 2013), ("wy", 2025)}:
            prove(place, "estimated_violent", "", year, "states" if st else "states-total", "estimated_crimes_1979_2025", f"E{row}", c["E"])
            prove(place, "estimated_property", "", year, "states" if st else "states-total", "estimated_crimes_1979_2025", f"K{row}", c["K"])
        if place == "nd" and year == 2022:
            prove(place, "estimated_violent", "", year, "estimates-2023", "23tbl04", "D85", other["D"], other_member)
        if place == "wa" and year == 2025:
            for measure, col in (("estimated_violent", "E"), ("estimated_property", "K")):
                totals.append(dict(says="FBI state estimate of " + measure.split("_")[1] + " crime", doc="states", sheet="estimated_crimes_1979_2025",
                                   cell=f"{col}{row}", as_printed=c[col], adds_up=dict(place=place, period="2025", measure=measure, category="*")))
        said = " ".join((c.get("O") or "").split())
        # The FBI's file prints New Hampshire's notes for 1997 to 1999 on Nebraska's rows.
        about = "nh" if place == "ne" and "New Hampshire" in said else place
        if "not comparable to previous" in said:
            for measure in ("estimated_violent", "estimated_property"):
                note(about, measure, "", year, "moved", f"The FBI says a change in how crime was reported means {year} can't be compared with the years before.")
        elif "unable to provide complete" in said:
            for measure in ("estimated_violent", "estimated_property"):
                note(about, measure, "", year, "partial", f"The state could not send the FBI complete figures for {year}, so the FBI estimated much more of this total than usual.")
        elif "rape figures in accordance" in said:
            note(about, "estimated_violent", NEW_RAPE if year > 2012 else OLD_RAPE, year, "partial", f"The state counted rape by its own rules. The FBI estimated this number from {'national rates' if about == 'il' else 'the reports it had'}.")
        elif "Limited data for 2025" in said:
            for measure in ("estimated_violent", "estimated_property"):
                note(about, measure, "", year, "partial", "The FBI says only limited data for 2025 were available from this state.")

    for row, c in trend:
        year = c.get("A", "")[:4]
        if not (year.isdigit() and 2006 <= int(year) <= 2025 and c.get("B", "").isdigit()) or ("us", int(year)) in rape and row > 24:
            continue
        year = int(year)
        value = lambda k: int(c[k])
        put("us", year, "trend", value("B"), [
            ("estimated_violent", value("C"), {"Murder": value("E"), OLD_RAPE if year < 2013 else NEW_RAPE: value("G"), "Robbery": value("I"), "Aggravated assault": value("K")}),
            ("estimated_property", value("M"), {"Burglary": value("O"), "Theft": value("Q"), "Vehicle theft": value("S")})], True)
        if year in (2006, 2013, 2021, 2025):
            prove("us", "estimated_violent", "", year, "trend", "25tbl01", f"C{row}", c["C"], member)
            prove("us", "estimated_property", "", year, "trend", "25tbl01", f"M{row}", c["M"], member)
    # The country's years to 2005 and from 2006 come from two FBI files. Both print 2006.
    older = next(c for c in lines.values() if c["A"] == "2006" and not c.get("B"))
    newer = dict(trend)[5]
    for measure, was, now in (("estimated_violent", older["E"], newer["C"]), ("estimated_property", older["K"], newer["M"])):
        note("us", measure, "", 2006, "restated", f"From 2006 on, these are the FBI's newest estimates. For 2006 the older file, used up to 2005, says {int(was):,}. This one says {int(now):,}.")
    note("us", "estimated_violent", "Murder", 2001, "other", "The FBI left out the people killed on September 11, 2001.")
    note("us", "estimated_violent", "", 2001, "other", "The FBI left out the people killed on September 11, 2001.")
    for place in ["us"] + sorted(s.lower() for s in states.values()):
        old, new = rape[place, 2013]
        for category in (NEW_RAPE, ""):
            note(place, "estimated_violent", category, 2013, "moved", f"The FBI widened its definition of rape in 2013. The same reports held {old:,} rapes by the old rule and {new:,} by the new one.")
        for measure in ("estimated_violent", "estimated_property"):
            if place == "us":
                note(place, measure, "", 2021, "partial", "In 2021 the FBI changed how police send it reports, and too few did. It says not to compare 2021 with any other year.")
                continue
            sent, listed = part[place, "2021"]
            before, earlier = part[place, "2020"]
            few = sent / listed < before / earlier - 0.1
            note(place, measure, "", 2021, "partial" if few else "other", f"In 2021 the FBI changed how police send it reports. {sent:,} of {listed:,} police agencies here did, and {before:,} of {earlier:,} the year before."
                 + (" Don't compare 2021 with other years." if few else ""))


def others(cache, agencies, government, take, omitted, left_out):
    """Departments with a full year in the FBI's monthly file that its yearly tables leave out."""
    found = []
    for year, ori, (months, _) in left_out:
        years = agencies.who.get(ori)
        if not years:    # Colleges, state police and others that serve no one government.
            continue
        st, typ, label, people = years[min(years, key=lambda y: abs(y - year))]
        murder, rape, robbery, assault, burglary, theft, auto = months
        v = (murder + rape + robbery + assault, murder, rape, robbery, assault, burglary + theft + auto, burglary, theft, auto)
        place, why = government(ori, st, typ, label, people)
        if place == "ca/los-angeles" and year < 2024:
            place, why = None, "Table 8 for 2024 says not to compare it with earlier years"
        if place:
            found.append((year, ori, typ, label, people, st, place, v))
        else:
            omitted.writerow([year, st, typ, label, people, v[0], v[5], ori, "not in the yearly tables: " + why])
    public = public_counts(cache, {f[1] for f in found if f[4] >= LARGE})
    for year, ori, typ, label, people, st, place, v in sorted(found, key=lambda f: (-f[0], f[1])):
        now = [public[ori][k][str(year)] for k in "VP"] if ori in public else [v[0], v[5]]
        if None in now or off(v[0], now[0]) or off(v[5], now[1]):
            why = f"the FBI's public page says {now[0]} and {now[1]}"
        else:
            why = take(place, typ, label, year, v, people, ori, f"monthly-{year}", "provisional")
        if why:
            omitted.writerow([year, st, typ, label, people, v[0], v[5], ori, "not in the yearly tables: " + why])


def local(cache, docs, states, governments, agencies, add, prove, note, withdraw, omitted, matched):
    """One police department or sheriff at a time, newest year first, so a name is settled once."""
    show = {"ny/new-york", "tx/houston", "pa/philadelphia", "oh/columbus", "wa/seattle", "ca/los-angeles", "il/chicago", "az/phoenix", "ga/atlanta", "ma/boston",
            "fl/jacksonville", "nc/charlotte", "tn/nashville", "al/abbeville", "va/fairfax-county", "wa/king-county", "ct/hartford", "id/boise"}
    held, agree, left_out = defaultdict(dict), Counter(), []

    def government(ori, st, typ, label, people):
        """Who runs this department, or None and why."""
        place, why = matched.get(ori) or RUNS.get(ori), ""
        if place is None and typ == "City":
            place, why = governments.match(st, label, agencies.counties(ori), people)
        elif place is None:
            near = agencies.counties(ori)
            place = governments.counties.get((st, min(near))) if len(near) == 1 else None
            if place and "Police" in label and county(bare(label)) not in near:
                place, why = None, "run by several governments"
            why = "" if place else why or "no county government has this name"
        return place, why

    def take(place, typ, label, year, v, people, ori, doc, status):
        """Its counts for one year, in all and by kind. Or why not."""
        kind, lived = governments.all[place]["kind"], int(governments.all[place]["population"] or 0)
        size = min(lived, people or lived)
        if {(place, year, "violent"), (place, year, "property")} <= CORRECTED:
            return "the state's file has newer numbers"
        if kind != "county" and size >= 50000 and v[5] < size * 0.0015:
            return "far too few for a full year in a city of this size"
        scope = "police" if kind != "county" else "county_police" if typ == "City" or re.search("Police|Public Safety", label + agencies.called.get(ori, "")) else "sheriff"
        if (scope, year) in held[place]:
            return "a second department in the same place"
        matched[ori] = place
        held[place][scope, year] = v[0], v[5], people, ori, status
        for which, at in (("violent", 0), ("property", 5)):
            if (place, year, which) in CORRECTED:
                continue
            add(place, f"{scope}_{which}", "", year, v[at], status, doc)
            for name, i in KINDS[which].items():
                add(place, f"{scope}_{which}", name, year, v[i], status, doc)

    for year in reversed(YEARS):
        doc = f"tables-{year}"
        path = fetch(cache, docs, f"cius/{year}/offenses-known-to-le-{year}.zip", doc)
        counts, names = monthly(fetch(cache, docs, f"master_files/reta/reta-{year}.zip", f"monthly-{year}"), year)
        printed = set()
        for typ in ("City", "County"):
            for st, label, v, loc, people in annual(path, year, typ, states):
                def skip(why, ori=""):
                    omitted.writerow([year, st, typ, label, people, *(v[0:1] + v[5:6] or ("", "")), ori, why])
                ori, how = agencies.number(year, st, typ, label, people, names)
                if not ori:
                    skip("no single agency number")
                    continue
                printed.add(ori)
                place, why = government(ori, st, typ, label, int(people or 0))
                if not place:
                    skip(why, ori)
                    continue
                if not v or v[0] != sum(v[1:5]) or v[5] != sum(v[6:]):
                    skip("a kind of crime is missing", ori)
                    continue
                months, blank = counts.get(ori) or (None, 12)
                if months and any(months):
                    if blank and months == v[1:5] + v[6:]:
                        skip("the FBI's monthly file has no report for some months", ori)
                        continue
                    if not blank:
                        agree[year, months == v[1:5] + v[6:]] += 1
                        if off(v[0], sum(months[:4])) or off(v[5], sum(months[4:])):
                            skip(f"a later FBI file says {sum(months[:4])} and {sum(months[4:])}", ori)
                            continue
                if place == "ca/los-angeles" and year < 2024:
                    skip("Table 8 for 2024 says not to compare it with earlier years", ori)
                    continue
                why = take(place, typ, label, year, v, int(people or 0), ori, doc, "final")
                if why:
                    skip(why, ori)
                    continue
                scope = next(k for k, y in held[place] if y == year and held[place][k, y][3] == ori)
                for which, at, col in (("violent", 0, 2), ("property", 5, 3)):
                    if (place, year, which) not in CORRECTED and (place in show and year in (2022, 2025) or place == "ca/los-angeles" and year == 2024):
                        prove(place, f"{scope}_{which}", "", year, doc, loc[0], f"{loc[col]}{loc[1]}", str(v[at]), loc[4], ori)
                for which, name, i in (("violent", "Murder", 1), ("property", "Vehicle theft", 8)):
                    if place in ("ar/north-little-rock", "wa/seattle") and year in (2024, 2025):
                        prove(place, f"{scope}_{which}", name, year, doc, loc[0], f"{chr(ord(loc[2]) + i)}{loc[1]}", str(v[i]), loc[4], ori)
        left_out += [(year, ori, months) for ori, months in counts.items() if ori not in printed and months and not months[1] and any(months[0])]
    others(cache, agencies, government, take, omitted, left_out)
    # The newest table closes early. For large places, compare it with the FBI's web page, which takes late reports.
    newest = max(YEARS)
    large = {v[3]: (place, scope) for place, years in held.items() if int(governments.all[place]["population"] or 0) >= LARGE
             for (scope, year), v in years.items() if year == newest and scope != "sheriff"}
    for ori, now in explorer(cache, docs, sorted(large), newest).items():
        if ori not in large or None in now.values():
            continue
        place, scope = large[ori]
        violent, stolen, people, *_ = held[place][scope, newest]
        if off(violent, now["V"]) or off(stolen, now["P"]):
            omitted.writerow([newest, place[:2].upper(), "City", governments.all[place]["name"], people, violent, stolen, ori, f"the FBI's web page now says {now['V']} and {now['P']}"])
            withdraw(place, scope, newest)
            del held[place][scope, newest]
    if agree[2025, False] or agree[2025, True] < 10000:
        raise ValueError("Yearly and monthly counts for 2025 disagree, so an agency number may be wrong")
    print({f"{y} {'same' if same else 'revised'}": n for (y, same), n in sorted(agree.items())})
    for place, years in held.items():
        g = governments.all[place]
        for (scope, year), (violent, stolen, people, ori, _) in years.items():
            for measure, value, which in ((scope + "_violent", violent, 0), (scope + "_property", stolen, 1)):
                lived = int(g["population"] or 0)
                if governments.all[place]["kind"] != "county" and ori in SHERIFFS:
                    note(place, measure, "", year, "other", "The FBI lists the sheriff's office as the police here.")
                elif ori in SAYS:
                    note(place, measure, "", year, "other", SAYS[ori])
                elif scope == "police" and people and lived and not 0.8 <= people / lived <= 1.25:
                    note(place, measure, "", year, "other", f"The FBI puts {people:,} people in this department's area. {g['name']} has {lived:,}.")
                beside = [years[k][which] for k in (next(((scope, y) for y in range(year + step, 2022 - 1 if step < 0 else 2026, step) if (scope, y) in years), None) for step in (-1, 1)) if k]
                if years[scope, year][4] == "provisional":
                    note(place, measure, "", year, "partial", LEFT_OUT)
                if (place, year, which) == ("ca/los-angeles", 2024, 0):
                    note(place, measure, "", year, "as_filed", "California's own file has 29,089 for this year. We don't know why the two differ.")
                far = len(beside) == 2 and (value < 0.6 * min(beside) or value > 1.67 * max(beside)) or beside and (value < min(beside) / 3 or value > max(beside) * 3)
                if far and max(beside + [value]) >= 200:
                    note(place, measure, "", year, "as_filed", "This is far from the years beside it. It is what the FBI printed.")


if __name__ == "__main__":
    cache = Path(sys.argv[1]) if len(sys.argv) > 1 else Path.home() / ".cache" / "civic" / "downloads" / "results-crime"
    cache.mkdir(mode=0o700, parents=True, exist_ok=True)
    build(cache)
