"""Rebuild figures/ and notes.json from USAspending.gov.

    python3 extract.py [cache folder] [folder to write to]

USAspending changes past months every night, so a new download gives slightly different numbers.
"""
import csv
import glob
import gzip
import hashlib
import io
import json
import sys
import time
import urllib.request
import zipfile
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from decimal import Decimal
from pathlib import Path

HERE = Path(__file__).resolve().parent
REGISTRY = HERE.parents[2] / "registry"
CACHE = Path(sys.argv[1]) if len(sys.argv) > 1 else Path.home() / ".cache" / "civic" / "downloads" / HERE.name
OUT = Path(sys.argv[2]) if len(sys.argv) > 2 else HERE
API = "https://api.usaspending.gov/api/v2/"
COUNTIES = "https://www2.census.gov/geo/docs/reference/codes2020/national_county2020.txt"
PLACES = "https://www2.census.gov/geo/docs/reference/codes2020/national_place_by_county2020.txt"
YEARS = {"FY2025": "final", "FY2026": "provisional"}
# On December 24, 2026 the file held $0.07 billion of Defense contracts dated September 25 to 30.
# The same six days of 2025 held $46.9 billion.
SHORT = {("Contracts", "FY2026"): "2026-09-24"}
FIELDS = "place,measure,category,period_type,period,value,status,through,doc".split(",")
# Only money whose recorded place is where the person, the work or the borrower is. Medicare is recorded at the offices
# of the companies that process its claims, and insured home loans at the lender's, so both would point at the wrong place.
KINDS = {
    "social-security": ("Social Security and SSI", {"program_numbers": ["96.001", "96.002", "96.004", "96.006"]}),
    "veterans": ("Veterans' disability and pension payments", {"program_numbers": ["64.104", "64.105", "64.109", "64.110"]}),
    "grants": ("Grants", "grants"),
    "contracts": ("Contracts", "contracts"),
}
# The VA reports only the part of each loan that it guarantees: $51.0 billion here for fiscal 2025. Its Annual Benefits Report has a "total
# guaranty amount" of $51,062,754,543 that year, on loans of $206,106,170,595. The other programs report whole loans.
# Program 64.118 stays out. It is named for direct loans to disabled veterans, but nearly all of it is the VASP program: guaranteed loans
# that the VA bought from lenders when veterans fell behind. They aren't new. And the file has $5.0 billion of them in fiscal 2025, half
# of the $10.0 billion in the VA's Agency Financial Report, and $3.9 billion in fiscal 2026, after the program took nobody new.
LOANS = {"59.012": "Small businesses", "59.041": "Small businesses", "64.114": "Veterans' homes, guaranteed part", "10.410": "Rural homes", "10.417": "Rural homes"}
# The county with each state's capital, where the county has a government.
CAPITALS = """01101 02110 04013 05119 06067 08031 10001 12073 13121 15003 16001 17167 18097 19153 20177 21073 22033 23011 24003
26065 27123 28049 29051 30049 31109 32510 33013 34021 35049 36001 37183 38015 39049 40109 41047 42043 45079 46065 47037 48453
49035 50023 51760 53067 54039 55025 56021""".split()
# Counties whose government is a city (Census class H6). The Census place list can't tell which city in the county it is.
MERGED = {
    "02020": "ak/anchorage", "02110": "ak/juneau", "02220": "ak/sitka", "02275": "ak/wrangell",
    "06075": "ca/san-francisco", "08014": "co/broomfield", "08031": "co/denver",
    "12031": "fl/jacksonville", "13021": "ga/macon-bibb", "13053": "ga/cusseta-chattahoochee-county",
    "13059": "ga/athens", "13215": "ga/columbus", "13239": "ga/georgetown-and-quitman-county",
    "13245": "ga/augusta", "13307": "ga/webster-county", "18097": "in/indianapolis", "20071": "ks/greeley-county",
    "20209": "ks/kansas-city", "21067": "ky/lexington", "21111": "ky/louisville", "22033": "la/baton-rouge",
    "22055": "la/lafayette", "22071": "la/new-orleans", "22109": "la/terrebonne", "30023": "mt/anaconda-deer-lodge",
    "30093": "mt/butte-silver-bow", "42101": "pa/philadelphia", "47037": "tn/nashville", "47127": "tn/lynchburg",
    "47169": "tn/hartsville", **dict.fromkeys(["36005", "36047", "36061", "36081", "36085"], "ny/new-york"),
}
LOAN_COLUMNS = ["face_value_of_loan", "prime_award_transaction_place_of_performance_county_fips_code",
                "prime_award_transaction_place_of_performance_state_fips_code", "cfda_number"]


def ask(url, body=None):
    data = json.dumps(body).encode() if body else None
    headers = {"User-Agent": "civic-data-client/1.0", "Content-Type": "application/json"}
    with urllib.request.urlopen(urllib.request.Request(url, data, headers), timeout=170) as answer:
        return answer.read()


def saved(name, make, whole):
    """The saved answer, or a new one. USAspending sometimes cuts an answer short, so each is read before it is kept."""
    path = CACHE / name
    for wait in (10, 30, 60, 0):
        if path.exists():
            break
        CACHE.mkdir(mode=0o700, parents=True, exist_ok=True)
        try:
            raw = make()
            whole(raw)
            path.write_bytes(raw)
        except (OSError, ValueError, zipfile.BadZipFile):
            if not wait:
                raise
            time.sleep(wait)
    return path.read_bytes()


def days(period):
    year = int(period[2:])
    return {"start_date": f"{year - 1}-10-01", "end_date": f"{year}-09-30"}


def type_codes():
    raw = saved("award_types.json", lambda: ask(API + "references/award_types/"), json.loads)
    return {group: sorted(codes) for group, codes in json.loads(raw).items()}


def by_area(layer, kind, period, codes):
    wanted = KINDS[kind][1]
    body = {"scope": "place_of_performance", "geo_layer": layer, "filters": {
        "time_period": [days(period)], **(wanted if isinstance(wanted, dict) else {"award_type_codes": codes[wanted]})}}
    return saved(f"{layer}-{kind}-{period}.json", lambda: ask(API + "search/spending_by_geography/", body), json.loads)


def loans(period, codes):
    def make():
        body = {"filters": {"prime_award_types": codes, "date_type": "action_date", "date_range": days(period),
                            "agencies": [{"type": "awarding", "tier": "toptier", "name": "All"}]},
                "columns": LOAN_COLUMNS, "file_format": "csv"}
        made = json.loads(ask(API + "bulk_download/awards/", body))
        for _ in range(60):
            state = json.loads(ask(made["status_url"]))["status"]
            if state == "finished":
                return ask(made["file_url"])
            if state == "failed":
                raise SystemExit("USAspending could not make the loan file")
            time.sleep(5)
        raise SystemExit("USAspending took over five minutes to make the loan file")
    return saved(f"loans-{period}.zip", make, lambda raw: zipfile.ZipFile(io.BytesIO(raw)).testzip())


def pipe_table(url):
    raw = saved(url.rsplit("/", 1)[1], lambda: ask(url), lambda raw: raw.decode())
    return list(csv.DictReader(io.StringIO(raw.decode(), newline=""), delimiter="|", quoting=csv.QUOTE_NONE))


def place_of_code():
    """Census county code or state code -> place id, and each place's population."""
    by_geoid, people = {}, {}
    for path in sorted(glob.glob(str(REGISTRY / "*.csv"))):
        with open(path, encoding="utf-8", newline="") as f:
            for r in csv.DictReader(f):
                if r.get("kind") in ("state", "county", "city") and r["geoid"]:
                    by_geoid[r["geoid"]] = r["id"]
                    people[r["id"]] = int(r["population"] or 0)
    found = {code: i for code, i in by_geoid.items() if len(code) in (2, 5)}
    found.update(MERGED)
    for p in pipe_table(PLACES):
        if p["CLASSFP"] == "C7":
            found[p["STATEFP"] + p["COUNTYFP"]] = by_geoid[p["STATEFP"] + p["PLACEFP"]]
    # Brooklyn's money is New York City's, and Kings County's too.
    own = {code: by_geoid[code] for code, i in found.items() if len(code) == 5 and by_geoid.get(code, i) != i}
    return found, own, people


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
    codes = type_codes()
    counties = pipe_table(COUNTIES)
    state_code = {c["STATE"]: c["STATEFP"] for c in counties}
    county_name = {c["STATEFP"] + c["COUNTYFP"]: f"{c['COUNTYNAME']}, {c['STATE']}" for c in counties}
    place, own, people = place_of_code()
    jobs = [(layer, kind, period) for period in YEARS for kind in KINDS for layer in ("county", "state")]
    with ThreadPoolExecutor(2) as pool:
        answers = dict(zip(jobs, pool.map(lambda j: by_area(*j, codes), jobs)))
        files = dict(zip(YEARS, pool.map(lambda p: loans(p, codes["loans"]), YEARS)))

    money, homeless = defaultdict(Decimal), defaultdict(Decimal)

    def count(code, measure, category, period, amount, doc):
        if code in place:
            money[place[code], measure, category, period, doc] += amount
            if code in own:
                money[own[code], measure, category, period, doc] += amount
        else:
            homeless[code, measure, category, period] += amount

    for (layer, kind, period), raw in answers.items():
        for r in json.loads(raw, parse_float=Decimal, parse_int=Decimal)["results"]:
            code, amount = r["shape_code"], r["aggregated_amount"]
            if code is None or amount is None or (layer == "state" and code not in state_code):
                continue
            if layer == "county" and code == "11001":
                continue
            count(state_code[code] if layer == "state" else code, "money", KINDS[kind][0], period, amount, f"{layer}-{kind}-{period}")
    for period, raw in files.items():
        with zipfile.ZipFile(io.BytesIO(raw)) as z:
            for name in z.namelist():
                for r in csv.DictReader(io.TextIOWrapper(z.open(name), "utf-8-sig", newline="")):
                    state, county = (r[c] for c in reversed(LOAN_COLUMNS[1:3]))
                    kind, amount = LOANS.get(r["cfda_number"]), Decimal(r["face_value_of_loan"] or 0)
                    if not kind or not state or not amount:
                        continue
                    count(state, "loans", kind, period, amount, f"loans-{period}")
                    if county and county != "11001":
                        count(county, "loans", kind, period, amount, f"loans-{period}")

    rows = [[p, m, c, "fiscal_year", period, f"{v:.2f}".removesuffix(".00"),
             "partial" if (c, period) in SHORT else YEARS[period], SHORT.get((c, period), f"{period[2:]}-09-30"), doc]
            for (p, m, c, period, doc), v in money.items()]
    keys = [tuple(r[:5]) for r in rows]
    if len(keys) != len(set(keys)):
        raise SystemExit("the same figure twice")
    write_figures(rows)
    capitals = {place[c] for c in CAPITALS}
    notes = []
    for p, m, c, _, period, value, *_ in sorted(rows, key=lambda r: r[:5]):
        if c == "Grants" and p in capitals:
            notes.append({"place": p, "measure": m, "category": c, "period": period, "kind": "other",
                          "note": "The state capital is here. Grants to state agencies can be recorded here even when the money is used across the state."})
        if c == "Contracts" and "/" in p and people.get(p) and float(value) > 20000 * people[p]:
            notes.append({"place": p, "measure": m, "category": c, "period": period, "kind": "other",
                          "note": f"This is over ${float(value) // people[p] // 1000 * 1000:,.0f} for each resident. Work for the whole country can be run from one plant or office."})
    (OUT / "notes.json").write_text("[\n" + ",\n".join(json.dumps(n, ensure_ascii=False) for n in notes) + "\n]\n", encoding="utf-8")
    with open(CACHE / "no-place.csv", "w", encoding="utf-8", newline="") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(["code", "name", "measure", "category", "period", "amount"])
        w.writerows([k[0], county_name.get(k[0], ""), *k[1:], round(v)] for k, v in sorted(homeless.items()))
    print(len(rows), "figures", len({r[0] for r in rows}), "places", len({k[0] for k in homeless}), "areas with no government in the registry", len(notes), "notes")
    for path in sorted(CACHE.glob("*FY*")):
        print(path.name, hashlib.sha256(path.read_bytes()).hexdigest())


if __name__ == "__main__":
    main()
