"""Rebuild figures/ and notes.json from the Election Assistance Commission's survey files and the Census estimate of adult citizens.

    python3 extract.py [cache folder] [folder to write to]
"""
import csv
import glob
import gzip
import hashlib
import io
import json
import re
import sys
import urllib.request
import zipfile
from collections import defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
REGISTRY = HERE.parents[2] / "registry"
CACHE = Path(sys.argv[1]) if len(sys.argv) > 1 else Path.home() / ".cache" / "civic" / "downloads" / HERE.name
OUT = Path(sys.argv[2]) if len(sys.argv) > 2 else HERE
EAC = "https://www.eac.gov/sites/default/files/"
CENSUS = "https://www2.census.gov/"
DOCS = {
    "eavs-2024": EAC + "2026-02/2024_EAVS_for_Public_Release_nolabel_V2_csv.zip",
    "eavs-2020": EAC + "2023-12/2020_EAVS_for_Public_Release_nolabel_V1.2_CSV.zip",
    "eavs-2016": EAC + "2023-12/EAVS_2016_for_Public_Release_nolabel_V1.1_CSV.zip",
    "citizens-2024": CENSUS + "programs-surveys/acs/summary_file/2024/table-based-SF/data/1YRData/acsdt1y2024-b29001.dat",
    "counties": CENSUS + "geo/docs/reference/codes2020/national_county2020.txt",
    "places": CENSUS + "geo/docs/reference/codes2020/national_place_by_county2020.txt",
    "towns": CENSUS + "geo/docs/reference/codes2020/national_cousub2020.txt",
}
FIELDS = "place,measure,category,period_type,period,value,status,through,doc".split(",")
DAY = {"2024": "2024-11-05", "2020": "2020-11-03", "2016": "2016-11-08"}

# Counties whose government is a city (Census class H6). The Census place list can't tell which city in the county it is.
MERGED = {
    "02020": "ak/anchorage", "02110": "ak/juneau", "02220": "ak/sitka", "02275": "ak/wrangell",
    "06075": "ca/san-francisco", "08014": "co/broomfield", "08031": "co/denver", "11001": "dc",
    "12031": "fl/jacksonville", "13021": "ga/macon-bibb", "13053": "ga/cusseta-chattahoochee-county",
    "13059": "ga/athens", "13215": "ga/columbus", "13239": "ga/georgetown-and-quitman-county",
    "13245": "ga/augusta", "13307": "ga/webster-county", "18097": "in/indianapolis", "20071": "ks/greeley-county",
    "20209": "ks/kansas-city", "21067": "ky/lexington", "21111": "ky/louisville", "22033": "la/baton-rouge",
    "22055": "la/lafayette", "22071": "la/new-orleans", "22109": "la/terrebonne", "30023": "mt/anaconda-deer-lodge",
    "30093": "mt/butte-silver-bow", "42101": "pa/philadelphia", "47037": "tn/nashville", "47127": "tn/lynchburg",
    "47169": "tn/hartsville", **dict.fromkeys(["36005", "36047", "36061", "36081", "36085"], "ny/new-york"),
}
# Shannon County, South Dakota became Oglala Lakota County in 2015 and got a new Census code.
RENAMED = {"46113": "46102"}
# City election offices that cover a city, or the part of it in one county. The county's own office covers the rest.
CITY_OFFICES = {
    "1714000": "17031", "1706613": "17113", "1718563": "17183", "1722255": "17163", "1728326": "17095",
    "1765000": "17201", "1703012": "17089", "2938000": "29095",
}
KANSAS_CITY = "2938000"

WAYS = {
    "In person on election day": ["F1b"],
    "In person before election day": ["F1f"],
    "By mail": ["F1d", "F1g"],
    "Provisional ballot": ["F1e"],
    "Military or overseas ballot": ["F1c"],
    "Another way": ["F1h"],
}
COUNTS = {
    "registered": ["A1a"],
    "registered_active": ["A1b"],
    "voted": ["F1a"],
    "provisional_cast": ["E1a"],
    "provisional_counted": ["E1b"],
    "provisional_rejected": ["E1d"],
    "election_day_places": ["D3a"],
    "early_places": ["D4a"],
    "mail_returned": ["C1b"],
    "mail_rejected": ["C9a"],
}
NOT_HERE = "does not apply"


def fetch(doc):
    url = DOCS[doc]
    path = CACHE / url.rsplit("/", 1)[1]
    if not path.exists():
        CACHE.mkdir(mode=0o700, parents=True, exist_ok=True)
        request = urllib.request.Request(url, headers={"User-Agent": "civic-data-client/1.0"})
        with urllib.request.urlopen(request, timeout=180) as answer:
            path.write_bytes(answer.read())
    return path.read_bytes()


def table(doc, delimiter=","):
    raw = fetch(doc)
    if raw[:2] == b"PK":
        with zipfile.ZipFile(io.BytesIO(raw)) as z:
            raw = z.read(next(n for n in z.namelist() if n.lower().endswith(".csv")))
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = raw.decode("cp1252")
    quoting = csv.QUOTE_NONE if delimiter == "|" else csv.QUOTE_MINIMAL
    return list(csv.DictReader(io.StringIO(text, newline=""), delimiter=delimiter, quoting=quoting))


def plain(name):
    name = re.sub(r"[^a-z0-9 ]", "", name.lower().replace("-", " ").replace("saint ", "st "))
    return " ".join(name.split())


def bare(name):
    name = re.sub(r"^(city|town|village|plantation|township|borough) of ", "", plain(name))
    return re.sub(r" (city|town|village|plantation|plt|township|twp|borough)$", "", name)


def registry():
    rows = []
    for path in sorted(glob.glob(str(REGISTRY / "??.csv"))):
        with open(path, encoding="utf-8", newline="") as f:
            rows += [r for r in csv.DictReader(f) if r["kind"] in ("state", "county", "city", "town")]
    return rows


class Places:
    def __init__(self):
        rows = registry()
        self.ids = {r["id"] for r in rows}
        self.by_geoid = {r["geoid"]: r["id"] for r in rows if r["geoid"]}
        self.geoid = {r["id"]: r["geoid"] for r in rows}
        self.people = {r["id"]: int(r["population"] or 0) for r in rows}
        self.towns, self.names = {}, defaultdict(list)
        for r in rows:
            if r["kind"] == "town" and len(r["geoid"]) == 10:
                self.towns[r["geoid"][:2], r["geoid"][5:]] = r["id"]
            if r["kind"] in ("city", "town"):
                self.names[r["id"][:2], bare(r["name"])].append(r["id"])
        in_county = defaultdict(dict)
        self.merged = dict(MERGED)
        for p in table("places", "|"):
            if p["TYPE"] != "INCORPORATED PLACE":
                continue
            in_county[p["STATEFP"] + p["COUNTYFP"]][bare(p["PLACENAME"])] = p["STATEFP"] + p["PLACEFP"]
            if p["CLASSFP"] == "C7":
                self.merged[p["STATEFP"] + p["COUNTYFP"]] = self.by_geoid[p["STATEFP"] + p["PLACEFP"]]
        self.city_of_town = {}
        for t in table("towns", "|"):
            place = in_county[t["STATEFP"] + t["COUNTYFP"]].get(bare(t["COUSUBNAME"] or ""))
            if place in self.by_geoid:
                self.city_of_town[t["STATEFP"], t["COUSUBFP"]] = self.by_geoid[place]
        missing = set(self.merged.values()) - self.ids
        if missing:
            raise SystemExit(f"not in the registry: {sorted(missing)}")

    def county(self, code):
        code = RENAMED.get(code, code)
        return self.merged.get(code) or self.by_geoid.get(code)

    def find(self, state, code, name):
        """The place ids one survey row counts toward, and how it was matched."""
        fips = STATE_CODES[state]
        if state == "WI":
            last = code[-5:]
            kind = plain(name).split(" of ")[0]
            found = self.towns.get((fips, last)) if kind == "town" else self.by_geoid.get(fips + last)
            wanted = bare(re.sub(r"^\w+ OF ", "", name.upper()).rsplit(" - ", 1)[0])
            same = found and found in self.names["wi", wanted]
            return ([found], "code" if same else "code, name differs") if found else ([], "")
        if code[2:] == "00000000" or state in ("DC", "AS", "GU", "MP", "PR", "VI"):
            return [], "state"
        if code[:7] in CITY_OFFICES and code[7:] == "000":
            ids = [self.by_geoid[code[:7]]] if code[:7] != KANSAS_CITY else []
            return ids + [self.county(CITY_OFFICES[code[:7]])], "city office"
        if code[5:] == "00000":
            found, own = self.county(code[:5]), self.by_geoid.get(code[:5])
            # Brooklyn's voters are New York City's, and Kings County's too.
            return ([found, own] if own and own != found else [found], "code") if found else ([], "")
        town = (fips, code[5:])
        found = self.towns.get(town) or self.city_of_town.get(town) or self.by_geoid.get(fips + code[5:])
        if found and bare(name) == bare(found.split("/")[1].replace("-", " ")):
            return [found], "code"
        ward = re.fullmatch(r"(.+?) (?:ward )?(\d\d)", plain(name))
        label = ward[1] if ward else bare(name)
        same = self.names[state.lower(), bare(label)]
        if len(same) == 1:
            return same, "ward" if ward else "code" if found == same[0] else "name"
        return ([found], "code, name differs") if found else ([], "")


def number(row, columns):
    """The sum of the columns, NOT_HERE when none applies, or None when the office gave no usable answer."""
    found, silent = [], False
    for c in columns:
        text = (row.get(c) or "").strip().replace(",", "")
        if text in ("-88", "-77") or text.startswith("-888888") or (c == "F1h" and not text):
            continue
        if re.fullmatch(r"\d+(\.0+)?", text):
            found.append(int(float(text)))
        else:
            silent = True
    # A county votes by mail under F1d or F1g. Ways() checks that the parts still fit the total.
    if silent and not (columns == ["F1d", "F1g"] and found):
        return None
    return sum(found) if found else NOT_HERE


def add(values):
    values = list(values)
    if any(v is None for v in values):
        return None
    values = [v for v in values if v != NOT_HERE]
    return sum(values) if values else NOT_HERE


def believable(offices, year):
    """Drop answers that can't be right. Returns what was dropped."""
    dropped = []
    for o in offices:
        v = o["v"]
        voters = v["voted"] if isinstance(v["voted"], int) else None
        registered = v.get("registered") if isinstance(v.get("registered"), int) else None
        if voters == 0:
            if registered:
                dropped.append((year, o["state"], o["name"], "voted", 0, f"{registered} registered"))
            v["voted"] = None
        for m in ("election_day_places", "early_places"):
            if isinstance(v.get(m), int) and voters and v[m] > 20 and voters / v[m] < 20:
                dropped.append((year, o["state"], o["name"], m, v[m], f"{voters} voters"))
                v[m] = None
        if isinstance(v.get("mail_rejected"), int) and isinstance(v.get("mail_returned"), int) and v["mail_rejected"] > v["mail_returned"]:
            dropped.append((year, o["state"], o["name"], "mail_rejected", v["mail_rejected"], f"{v['mail_returned']} returned"))
            v["mail_rejected"] = None
    return dropped


def ways(v):
    """Ways of voting, only where they fit inside the number who voted."""
    total = v["voted"]
    if not isinstance(total, int) or not total:
        return {}
    known = {w: v[w] for w in WAYS if isinstance(v.get(w), int)}
    unknown = [w for w in WAYS if v.get(w) is None]
    added = sum(known.values())
    if added > total * 1.01 or (not unknown and added < total * 0.97):
        return {}
    return known


def read(year, places):
    offices, log = [], []
    for r in table("eavs-" + year):
        state = r.get("State_Abbr") or r["State"]
        name = r.get("Jurisdiction_Name") or r["JurisdictionName"]
        code = r["FIPSCode"].split(".")[0].zfill(10)
        ids, how = places.find(state, code, name)
        row = dict(r)
        if year == "2020":
            row["C9a"] = r["C4a"]
        columns = {m: COUNTS[m] for m in ("registered", "voted")} if year == "2016" else {**COUNTS, **WAYS}
        offices.append({"state": state, "code": code, "name": name, "ids": ids, "how": how,
                        "v": {m: number(row, c) for m, c in columns.items()}})
        if how not in ("code", "state", "ward", "city office"):
            log.append((year, state, code, name, how or "no place", "|".join(ids)))
    return offices, log


def misplaced(answers, people):
    """Rows that carry another place's numbers, for the voters part and the registration part of the survey.

    A number is odd when it is over twice the population, or when it can't fit the population and is also far from the
    same place's number in another year.
    When two places in a state are too high to be true, that part of the state's rows was mixed up in the official file.
    Two towns of the same size could have been swapped unseen, so none of the state's local rows can be trusted there.
    """
    odd, high = set(), defaultdict(int)
    for (year, place), v in answers.items():
        n = people.get(place, 0)
        if "/" not in place or n < 500:
            continue
        for m, low, top in (("voted", 0.2, 1.0), ("registered", 0.35, 1.15)):
            others = [answers[y, place].get(m) for y in DAY if y != year and (y, place) in answers]
            far = [o for o in others if isinstance(o, int) and isinstance(v.get(m), int) and max(o, v[m]) > 1.8 * max(1, min(o, v[m]))]
            if isinstance(v.get(m), int) and (v[m] > 2 * n or far and not low * n <= v[m] <= top * n):
                odd.add((year, place, m))
                high[year, place[:2], m] += v[m] > top * n
    return {k for k, count in high.items() if count > 1}, odd


def impossible(answers, mixed, odd):
    """(year, place, measure) of numbers that can't be right by the place's own other numbers, with why.

    East Hartford, Connecticut has 36,318 voters in 2024, more than its 33,609 registered, after 20,803 four years before. In
    Appomattox County, Virginia the voters halved to 37% of the registered, and the voter list hardly changed. Where the voters are
    like those of other years, the number of registered people is the wrong one, as in Illinois in 2020.
    """
    found, number = {}, lambda v: v if isinstance(v, int) else None
    apart = lambda a, b: max(a, b) / max(1, min(a, b))
    for (year, place), v in answers.items():
        voters, listed = number(v.get("voted")), number(v.get("registered"))
        if "/" not in place or not voters or not listed:
            continue
        others = [(number(o.get("voted")), number(o.get("registered"))) for y in DAY if y != year and (y, place[:2], "voted") not in mixed and (y, place, "voted") not in odd
                  for o in [answers.get((y, place), {})]]
        others = [(a, b) for a, b in others if a]
        if voters >= listed and others and all(apart(voters, a) >= 1.35 for a, _ in others):
            found[year, place, "voted"] = f"{listed} registered, and {others[0][0]} voters in another year"
        if voters == listed and voters >= 300:
            found[year, place, "registered"] = "the same number as the voters"
        for a, b in others:
            if b and apart(listed, b) <= 1.3 and apart(voters, a) >= 1.6 and max(voters, a) >= 200:
                here, there = voters / listed, a / b
                if here < 0.45 and here < there or here > 0.85 and voters >= 1000 and there > 0.45:
                    found.setdefault((year, place, "voted"), f"{here:.0%} of those registered, and {there:.0%} in another year")
    return found


# Early voters who came in person are counted among the mail ballots here, 1.4 million of Indiana's 1.6 million.
NOT_BY_MAIL = {("2024", "in"), ("2020", "ri")}


def reach(offices, measure):
    """Share of the state's registered voters whose office answered this question."""
    size = lambda o: next((o["v"][m] for m in ("registered", "voted") if isinstance(o["v"].get(m), int)), 0)
    silent = [o for o in offices if o["v"][measure] is None]
    if sum(o["v"]["registered"] is None and o["v"]["voted"] is None for o in silent) > 1:
        return 0
    whole = sum(map(size, offices))
    return 1 - sum(map(size, silent)) / whole if whole else 0


def write_figures(rows):
    """One small file for each state, always byte for byte the same for the same rows."""
    folder = OUT / "figures"
    folder.mkdir(parents=True, exist_ok=True)
    for old in folder.glob("*.csv.gz"):
        old.unlink()
    states = defaultdict(list)
    for r in sorted(rows, key=lambda r: r[:5]):
        states[r[0].split("/")[0]].append(r)
    for state, mine in states.items():
        text = io.StringIO()
        w = csv.writer(text, lineterminator="\n")
        w.writerow(FIELDS)
        w.writerows(mine)
        with open(folder / f"{state}.csv.gz", "wb") as raw, gzip.GzipFile("", "wb", fileobj=raw, mtime=0) as f:
            f.write(text.getvalue().encode())


def main():
    global STATE_CODES
    STATE_CODES = {c["STATE"]: c["STATEFP"] for c in table("counties", "|")}
    places = Places()
    out, notes, log, dropped = [], [], [], []

    def put(place, measure, category, year, value, doc=None, status="final"):
        out.append([place, measure, category, "calendar_year", year, value, status, DAY[year], doc or "eavs-" + year])

    voted, answers, complete = {}, {}, set()
    for year in DAY:
        offices, unmatched = read(year, places)
        log += unmatched
        dropped += believable(offices, year)
        measures = ["voted"] if year == "2016" else list(COUNTS)
        groups = defaultdict(list)
        for o in offices:
            groups[o["state"].lower()].append(o)
            for i in o["ids"]:
                if i != o["state"].lower():
                    groups[i].append(o)
        for place, members in groups.items():
            v = answers[year, place] = {}
            for m in members[0]["v"]:
                if "/" in place:
                    v[m] = add(o["v"][m] for o in members)
                    continue
                silent = [o for o in members if o["v"][m] is None]
                if silent and reach(members, m) < 0.95:
                    v[m] = None
                    continue
                v[m] = add(o["v"][m] for o in members if o["v"][m] is not None)
                if silent and isinstance(v[m], int) and m in measures:
                    notes.append({"place": place, "measure": m, "category": "", "period": year, "kind": "partial",
                                  "note": f"{len(silent)} of the {len(members)} election offices gave no usable number, so the real total is higher."})
            if "/" in place or reach(members, "voted") > 0.999:
                complete.add((year, place))
        for m in ("registered", "registered_active", "voted"):
            if m in measures:
                put("us", m, "", year, sum(o["v"][m] for o in offices if isinstance(o["v"][m], int)))
                silent = sum(o["v"][m] is None for o in offices)
                if silent:
                    notes.append({"place": "us", "measure": m, "category": "", "period": year, "kind": "partial",
                                  "note": f"{silent} of {len(offices):,} election offices gave no usable number. The total is what the others reported."})

    mixed, odd = misplaced(answers, places.people)
    wrong = impossible(answers, mixed, odd)
    for (year, place), v in sorted(answers.items()):
        lost = {m for m in ("voted", "registered") if "/" in place and ((year, place[:2], m) in mixed or (year, place, m) in odd or (year, place, m) in wrong)}
        untested = {m for y, state, m in mixed if y == year and state == place[:2] and "/" in place}
        for m in lost:
            dropped.append((year, place[:2].upper(), place, m, v.get(m), "rows mixed up" if (year, place[:2], m) in mixed else wrong.get((year, place, m)) or "does not fit this place"))
        for m in COUNTS if year != "2016" else ["voted"]:
            part = "voted" if m == "voted" else "registered" if m.startswith("registered") else ""
            if m == "mail_returned" and (year, place[:2]) in NOT_BY_MAIL:
                continue
            if isinstance(v[m], int) and part not in lost and (part or not untested):
                put(place, m, "", year, v[m])
        if year == "2016" or "voted" in lost:
            continue
        if isinstance(v["voted"], int) and (year, place) in complete:
            voted[place, year] = v["voted"]
        for w, n in ways(v).items():
            put(place, "voted_by", w, year, n)
            put(place, "voted_by_share", w, year, round(100 * n / v["voted"], 1))
        if "registered" not in lost and isinstance(v["registered"], int) and isinstance(v["voted"], int) and v["voted"] > v["registered"]:
            notes.append({"place": place, "measure": "registered", "category": "", "period": year, "kind": "as_filed",
                          "note": f"The office reported {v['voted']:,} voters, more than this number of people registered. Both numbers are as filed."})
    print("rows mixed up in", sorted(mixed), "lone numbers left out", len([o for o in odd if (o[0], o[1][:2], o[2]) not in mixed]))

    citizens = {r["GEO_ID"]: (int(r["B29001_E001"]), int(r["B29001_M001"] or -1))
                for r in table("citizens-2024", "|") if r["B29001_E001"].isdigit()}
    county_of = defaultdict(list)
    for code, place in places.merged.items():
        county_of[place].append(code)
    for (place, year), n in sorted(voted.items()):
        if year != "2024":
            continue
        geoid = places.geoid[place]
        if len(county_of.get(place, [])) == 1 and place != "dc":
            geoid = county_of[place][0]
        level = {2: "0400000US", 5: "0500000US", 7: "1600000US", 10: "0600000US"}.get(len(geoid))
        people, margin = citizens.get(f"{level}{geoid}", (0, 0))
        if people and margin > 0:
            put(place, "adult_citizens", "", year, people, "citizens-2024")
            put(place, "adult_citizens_margin", "", year, margin, "citizens-2024")
            put(place, "turnout", "", year, round(100 * n / people, 1), "citizens-2024")
            put(place, "turnout_margin", "", year, round(100 * n / people * margin / people, 1), "citizens-2024")

    seen = {}
    for row in out:
        key = tuple(row[:5])
        if key in seen:
            raise SystemExit(f"twice: {key}")
        seen[key] = row
    merged_ids = {i for c, i in places.merged.items() if c in MERGED and i not in ("dc", "ny/new-york")}
    county_names = {c["STATEFP"] + c["COUNTYFP"]: c["COUNTYNAME"] for c in table("counties", "|")}
    for i in sorted(merged_ids):
        for (place, measure, category, _, period) in seen:
            if place == i and measure == "voted":
                notes.append({"place": i, "measure": measure, "category": "", "period": period, "kind": "other",
                              "note": f"This and the other election numbers here cover all of {county_names[county_of[i][0]]}."})
    for code, county in CITY_OFFICES.items():
        for period in DAY:
            place = places.county(county)
            if (place, "voted", "", "calendar_year", period) in seen and any(
                    o == period for o in PAIRED[code]):
                city = "Kansas City" if code == KANSAS_CITY else name_of(places.by_geoid[code])
                notes.append({"place": place, "measure": "voted", "category": "", "period": period, "kind": "other",
                              "note": f"Adds the county's election office and {city}'s own election office."})

    write_figures(out)
    notes.sort(key=lambda n: (n["place"], n["measure"], n["period"], n["kind"]))
    (OUT / "notes.json").write_text("[\n" + ",\n".join(json.dumps(n, ensure_ascii=False) for n in notes) + "\n]\n", encoding="utf-8")
    with open(CACHE / "elections-log.csv", "w", encoding="utf-8", newline="") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(["what", "year", "state", "code_or_name", "name_or_measure", "how_or_value", "detail"])
        w.writerows([["match", *x] for x in log] + [["dropped", *x] for x in dropped])
    print(len(out), "figures", len({r[0] for r in out}), "places", len(notes), "notes", len(log), "unusual matches", len(dropped), "dropped")
    for doc in DOCS:
        print(doc, hashlib.sha256(fetch(doc)).hexdigest())


def name_of(place):
    return place.split("/")[1].replace("-", " ").title()


PAIRED = {code: ("2024", "2020") if code == "1703012" else ("2024", "2020", "2016") for code in CITY_OFFICES}
PAIRED["1703012"] = ("2016",)

if __name__ == "__main__":
    main()
