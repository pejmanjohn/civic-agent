"""Run python3 -I extract.py [download-directory] [cache-root] to rebuild the survey."""
import csv
import gzip
import hashlib
import io
import json
import math
import os
import shutil
import sys
import tempfile
import zipfile
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.request import Request, urlopen

HERE = Path(__file__).resolve().parent
REGISTRY = HERE.parents[2] / "registry"
BASE = "https://www2.census.gov/programs-surveys/acs/summary_file/2024/table-based-SF/data/5YRData/"
HEADER = "place,measure,category,period_type,period,value,status,through,doc"
CONTROLLED = "-555555555"

# A term names a Census table and the lines to add. A second term is the denominator.
MEASURES = {
    "population": ("people", "Residents in the five-year survey",
                   "Everyone living in the area, including people in group housing.", ("B01003", 1)),
    "median_income": ("usd", "Median household income",
                      "The middle household income before taxes for the past 12 months, in 2024 dollars.", ("B19013", 1)),
    "poverty": ("percent", "People below the poverty line",
                "Share of people living below the poverty line, among those the Census Bureau could classify.",
                ("B17020", 2), ("B17020", 1)),
    "child_poverty": ("percent", "Children below the poverty line",
                      "Share of children under 18 whose family income fell below the poverty line. Excludes children the survey could not classify.",
                      ("B17020", 3, 4, 5), ("B17020", 3, 4, 5, 11, 12, 13)),
    "median_rent": ("usd", "Median monthly rent with utilities",
                    "The middle monthly cost among homes where people pay rent, in 2024 dollars. Includes fuel and utilities.", ("B25064", 1)),
    "rent_burden": ("percent", "Renters spending at least 30% of income on housing",
                    "Share of renting households paying that much for rent, utilities and fuel. Excludes homes where the survey could not calculate the share.",
                    ("B25070", 7, 8, 9, 10), ("B25070", *range(2, 11))),
    "home_value": ("usd", "Median value of owner-occupied homes",
                   "What owners thought their homes would sell for, in 2024 dollars. Half the estimates were higher and half lower.", ("B25077", 1)),
    "property_tax": ("usd", "Typical yearly property tax bill",
                     "The middle bill on homes owners live in, as they told the survey. It is the whole bill, for schools, city, county and others, not one city's rate. In dollars of the survey's last year. No number at $10,000 or more: see property_tax_limit.", ("B25103", 1)),
    "homeownership": ("percent", "Households that own their home",
                      "Share of occupied homes where the owner lives, including homes with a mortgage.", ("B25003", 2), ("B25003", 1)),
    "uninsured": ("percent", "People without health insurance",
                  "Share of civilians without coverage. Excludes people in institutions such as nursing homes and prisons.",
                  ("B27020", 6, 12, 17), ("B27020", 1)),
    "bachelors": ("percent", "Adults 25 and older with a bachelor's degree or higher",
                  "Share of people 25 and older who have a bachelor's, graduate or professional degree.",
                  ("B15003", 22, 23, 24, 25), ("B15003", 1)),
    "commute": ("minutes", "Average one-way trip to work",
                "Minutes to get to work for workers 16 and older who worked away from home.", ("B08013", 1), ("B08303", 1)),
    "foreign_born": ("percent", "People born abroad without U.S. citizenship at birth",
                     "Includes people who later became citizens. People born in Puerto Rico or other U.S. territories count as U.S. born.",
                     ("B05012", 3), ("B05012", 1)),
    "median_age": ("count", "Median age in years",
                   "Half of residents were older and half were younger.", ("B01002", 1)),
    "under_18": ("percent", "Residents under 18",
                 "Share of all residents younger than 18.", ("B09001", 1), ("B01003", 1)),
    "age_65_plus": ("percent", "Residents 65 and older",
                    "Share of all residents who were at least 65.", ("B09020", 1), ("B01003", 1)),
    "broadband": ("percent", "Households with a broadband subscription",
                  "Share of households with a broadband internet plan. Includes households with only a cellular data plan.",
                  ("B28002", 4), ("B28002", 1)),
}
# The Census Bureau prints 10,001 for "$10,000 or more" and 199 for "less than $200", with this in place of a margin.
CODED = "-333333333"
LIMITS = {("10001", CODED): ("At least", 10000), ("199", CODED): ("Less than", 200)}
TABLES = sorted({term[0] for spec in MEASURES.values() for term in spec[3:]} | {"B05012PR"})
# The bill five years earlier, from the survey of 2015 to 2019, and nothing else of it. Its table is a file of its own.
BILL, EARLIER = "B25103", "B25103-2019"
EARLIER_URL = "https://www2.census.gov/programs-surveys/acs/summary_file/2019/prototype/5YRData/acsdt5y2019-b25103.dat"
# The same place under the number it had then. The Bureau's lists of 2019 and 2024 give both numbers the same name and the same land,
# within a twentieth. The first three figures say what it was: 060 a town, 160 a city, 950 to 970 a school district.
THEN = {
    "060/1713526094": "060/1713526904", "160/0812030": "160/0812080", "160/1731991": "160/1731992", "160/1817704": "160/1817722",
    "160/1919315": "160/1919360", "160/2501185": "160/2501260", "160/2501370": "060/2501501325", "160/2519365": "160/2519370",
    "160/2527060": "160/2527100", "160/2540675": "160/2540710", "160/2546598": "060/2500546575", "160/2573405": "160/2573440",
    "160/2767130": "160/2743270", "160/3727324": "160/3727320", "160/4817021": "160/4817024", "160/4834018": "160/4833980",
    "160/4859065": "160/4859066", "160/5531525": "060/5508731550", "160/5544847": "060/5513344850", "160/5566350": "060/5510166375",
    "160/5582575": "060/5513382575", "160/5584275": "060/5513384275", "950/1701434": "950/1712270", "950/4000033": "950/4016440",
    "950/4000798": "950/4009480", "960/1700333": "960/1709780", "970/2300064": "970/2300002", "970/2300066": "970/2300001",
    "970/2300069": "970/2300003", "970/3000655": "970/3009560", "970/3000656": "970/3016950", "970/3600024": "970/3606750",
    "970/3800392": "970/3830049", "970/3800401": "970/3814880", "970/4000802": "970/4021840", "970/5000393": "970/5099933",
    "970/5000396": "970/5099914", "970/5000398": "970/5099902", "970/5000399": "970/5099923", "970/5000400": "970/5099928",
    "970/5000402": "970/5099903", "970/5000403": "970/5099942",
}
# How much land each place had, in the Bureau's lists of January 2019 and January 2024.
LAND = "https://www2.census.gov/geo/docs/maps-data/data/gazetteer/{0}_Gazetteer/{0}_Gaz_{1}_national.zip"
LEVELS = {"counties": "050", "cousubs": "060", "place": "160", "elsd": "950", "scsd": "960", "unsd": "970"}


def source():
    measures = {}
    topics = {"median_income": "jobs", "commute": "jobs", "uninsured": "health", "bachelors": "schools",
              "median_rent": "housing", "rent_burden": "housing", "home_value": "housing", "property_tax": "housing", "homeownership": "housing"}
    for name, (unit, label, definition, *_) in MEASURES.items():
        measures[name] = dict(record="about", label=label, unit=unit, basis="context", definition=definition,
                              topic=topics.get(name, "general"))
    measures["median_income"]["same_as"] = "about/income"
    measures["median_rent"]["same_as"] = "about/rent"
    measures["property_tax_limit"] = dict(
        record="about", label="Typical yearly property tax bill, beyond what the survey prints", unit="usd", basis="context", topic="housing",
        definition="The survey prints no exact bill of $10,000 or more, or below $200. The category says which side of this amount the middle bill is on.")
    for unit, scale in [("people", "people"), ("usd", "dollars"), ("percent", "percentage points"),
                        ("count", "years"), ("minutes", "minutes")]:
        measures["margin_" + unit] = dict(record="about", label=f"Margin of error in {scale}",
                                          unit=unit, basis="context",
                                          definition=f"Add or subtract this many {scale} from the estimate named in the category for a 90% confidence range.")
    return dict(title="People and homes, 2020 to 2024", publisher="U.S. Census Bureau",
                url="https://www.census.gov/programs-surveys/acs/data/summary-file.html",
                records=["about"], updates="Yearly", next="2027-01-21", retrieved="2026-12-24",
                beside="The five-year survey describes residents and housing. The annual July 1 estimate is in about-population.",
                data_through="2020 to 2024", license="public domain",
                covers="Census survey estimates for 2020 to 2024, with Puerto Rico. The property tax bill also has the survey of 2015 to 2019, inside the borders of that time. The Bureau fills in some missing answers. School figures cover all residents of a district at the time. Even a zero can have a wide margin of error.",
                leaves_out="Add and subtract the margin of error for a 90% confidence range. We omit shares with margins over 10 percentage points. We skip other estimates and group sizes with margins over half the value. Census gives no margin for totals fixed to other records. Calculated margins are approximate.",
                measures=measures)


def places():
    levels = {"country": ["010"], "state": ["040"], "county": ["050"], "town": ["060"],
              "school": ["950", "960", "970"], "city": ["160", "170"]}
    lookup = {}
    for path in sorted(REGISTRY.glob("??.csv")):
        with path.open() as f:
            rows = list(csv.DictReader(f))
            state = next((r["geoid"] for r in rows if r["kind"] == "state"), None)
            for row in rows:
                kind, code = row["kind"], row["geoid"]
                if kind == "school" and not code and state and row["nces_id"].startswith(state):
                    code = row["nces_id"]
                if not code and row["id"] != "us":
                    continue
                options = ["050"] if kind == "city" and len(code) == 5 else levels.get(kind, [])
                for level in options:
                    key = level + "0000US" + code
                    if key in lookup:
                        raise ValueError(f"Ambiguous area {key}")
                    lookup[key] = row["id"]
    return lookup


def download(cache, table, url=None, ending=".dat"):
    url = url or BASE + f"acsdt5y2024-{table.lower()}.dat"
    path = cache / (table.lower() + ending)
    if not path.exists() or not path.stat().st_size:
        with urlopen(Request(url, headers={"User-Agent": "civic-data-client/1.0"}), timeout=180) as response:
            with path.with_suffix(".part").open("wb") as out:
                shutil.copyfileobj(response, out)
            if response.length:
                raise ValueError(f"Short download of {table}")
        path.with_suffix(".part").replace(path)
    with path.open("rb") as f:
        digest = hashlib.file_digest(f, "sha256").hexdigest()
    return dict(id=table, url=url, sha256=digest)


def combine(fields, lines):
    values, margins = [], []
    for i in lines:
        value, margin = fields[2*i-1:2*i+1]
        if not value or not margin or value.startswith("-") or (margin.startswith("-") and margin != CONTROLLED):
            return None
        values.append(float(value))
        if margin != CONTROLLED:
            margins.append(float(margin))
    return sum(values), math.hypot(*margins) if margins else None


def read_terms(cache):
    """The numbers of each place by term, and the places whose tax bill the survey only gives a limit for."""
    lookup = places()
    data, limits = defaultdict(dict), {}
    for table in TABLES:
        common = table.removesuffix("PR")
        terms = {term for spec in MEASURES.values() for term in spec[3:] if term[0] == common}
        with (cache / (table.lower() + ".dat")).open() as f:
            header = next(f).strip().split("|")
            for term in terms:
                for i in term[1:]:
                    if header[2*i-1:2*i+1] != [f"{table}_E{i:03}", f"{table}_M{i:03}"]:
                        raise ValueError(f"Unexpected columns in {table}")
            for line in f:
                place = lookup.get(line.partition("|")[0])
                if place is None:
                    continue
                fields = line.rstrip("\r\n").split("|")
                for term in terms:
                    if term in data[place]:
                        raise ValueError(f"Two rows for {place} in {table}")
                    data[place][term] = combine(fields, term[1:])
                if table == "B25103" and fields[2] == CODED:
                    limits[place] = LIMITS[fields[1], fields[2]]
    return data, limits


def earlier(cache):
    """The bill of 2015 to 2019 for each of our places, those where it only gives a limit, and the row of each that had another number."""
    path = cache / (EARLIER.lower() + ".dat")
    with path.open() as f:
        if next(f).strip().split("|")[1:3] != [f"{BILL}_E001", f"{BILL}_M001"]:
            raise ValueError(f"Unexpected columns in {EARLIER}")
        rows = {area: (value, margin) for area, value, margin, *_ in (line.rstrip("\r\n").split("|") for line in f)}
    # Connecticut's planning regions took the place of its counties in 2022, so each town's number begins another way. Its own five
    # digits stayed, and each is used once in the state.
    towns = {area[-5:]: area for area in rows if area.startswith("0600000US09")}
    data, limits, moved = {}, {}, {}
    for area, place in places().items():
        was = area
        if area not in rows:
            level, code = area[:3], area[9:]
            was = towns.get(code[-5:]) if area.startswith("0600000US09") else THEN.get(f"{level}/{code}", "").replace("/", "0000US")
            if was not in rows:
                continue
            moved[was] = place
        if place in data:
            raise ValueError(f"Two rows for {place} in {EARLIER}")
        data[place] = {(BILL, 1): combine(("", *rows[was]), (1,))}
        if rows[was] in LIMITS:
            limits[place] = LIMITS[rows[was]]
    return data, limits, moved


def land(cache, year, docs):
    """Square meters of land by the Bureau's number of each place."""
    held = {}
    for kind, level in LEVELS.items():
        name = f"land-{year}-{kind}"
        docs.append(download(cache, name, LAND.format(year, kind), ".zip"))
        with zipfile.ZipFile(cache / (name + ".zip")) as z:
            member, = [n for n in z.namelist() if n.endswith(".txt")]
            for row in csv.DictReader(io.StringIO(z.read(member).decode("utf-8-sig", "replace")), delimiter="\t"):
                row = {k.strip(): v for k, v in row.items() if k}
                held[f"{level}0000US{row['GEOID']}"] = int(row["ALAND"])
    return held


def redrawn(cache, now, then, moved, docs):
    """A note for each place that has over a quarter more or less land than it had. Its two bills aren't of the same homes."""
    old, new = land(cache, 2019, docs), land(cache, 2024, docs)
    was = {place: area for area, place in moved.items()}
    for area, place in sorted(places().items(), key=lambda x: x[1]):
        a, b = old.get(was.get(place, area)), new.get(area)
        if a and b and max(a, b) > 1.25 * min(a, b) and place in now and place in then:
            yield dict(place=place, measure="property_tax", category="", period="2024", kind="moved",
                       note=f"Its borders changed between the two surveys. It had {miles(a)} square miles of land in 2019 and {miles(b)} in 2024.")


def miles(meters):
    value = meters / 2589988.11
    return f"{value:,.1f}" if value >= 1 else f"{value:.2f}"


def estimate(values, unit, numerator, denominator=None):
    if not (top := values.get(numerator)):
        return None
    n, mn = top
    if denominator is None:
        if mn is None or mn <= n / 2:
            return top
        return None
    if not (base := values.get(denominator)):
        return None
    d, md = base
    md = md or 0
    if d <= 0 or md > d / 2:
        return None
    ratio = n / d
    if mn is None and md == 0:
        return (100 * ratio if unit == "percent" else ratio), None
    # A zero difference can make 100% look certain even in a tiny sample.
    variance = (mn or 0)**2 - (ratio * md)**2
    if unit != "percent" or variance <= 0:
        variance = (mn or 0)**2 + (ratio * md)**2
    margin = math.sqrt(variance) / d
    if unit == "percent":
        if ratio > 1:
            raise ValueError(f"Share over 100% for {numerator}")
        if margin <= .10:
            return 100 * ratio, 100 * margin
    elif margin <= ratio / 2:
        return ratio, margin
    return None


def display(value, unit):
    if unit in {"people", "usd"}:
        return f"{value:.0f}"
    distance = min(value, 100 - value) if unit == "percent" else value
    precision = 1 - math.floor(math.log10(distance)) if 0 < distance < .1 else 1
    return f"{value:.{precision}f}"


def write_figures(editions, target):
    """`editions` is a list of (year, numbers, limits, measures, the table to name when it isn't the measure's own), the newest first."""
    target.mkdir(parents=True, exist_ok=True)
    path = target / "figures.csv.gz"
    counts = defaultdict(int)
    with path.with_suffix(".part").open("wb") as raw, gzip.GzipFile(
        filename="", fileobj=raw, mode="wb", mtime=0, compresslevel=6
    ) as gz, io.TextIOWrapper(gz, encoding="utf-8", newline="") as out:
        out.write(HEADER + "\n")
        writer = csv.writer(out, lineterminator="\n")
        for place in sorted(set().union(*(data for _, data, *_ in editions))):
            for year, data, limits, names, table in editions:
                through = f"{year}-12-31"
                for name in names if place in data else ():
                    unit, label, _, *terms = MEASURES[name]
                    result = estimate(data[place], unit, *terms)
                    if result is None:
                        continue
                    value, margin = result
                    doc = table or terms[0][0]
                    if doc == "B05012" and place.split("/")[0] == "pr":
                        doc = "B05012PR"
                    writer.writerow([place, name, "", "calendar_year", year, display(value, unit), "estimated", through, doc])
                    counts[year, name] += 1
                    if margin is not None:
                        writer.writerow([place, "margin_" + unit, label, "calendar_year", year, display(margin, unit), "estimated", through, doc])
                if place in limits:
                    side, amount = limits[place]
                    writer.writerow([place, "property_tax_limit", side, "calendar_year", year, amount, "estimated", through, table or BILL])
                    counts[year, "property_tax_limit"] += 1
    path.with_suffix(".part").replace(path)
    print(dict(counts))
    return dict(name=path.name, size=path.stat().st_size, url="", sha256=hashlib.sha256(path.read_bytes()).hexdigest())


TOTALS = [
    ("us", "0100000US", "population", 334922499),
    ("pr", "0400000US72", "population", 3234309),
]
CHECKS = [
    ("wa", "0400000US53", "median_income", 98141),
    ("pr", "0400000US72", "median_age", 44.8),
    ("ca", "0400000US06", "median_rent", 2036),
    ("dc", "0400000US11", "home_value", 737100),
    ("wa/king-county", "0500000US53033", "home_value", 859900),
    ("wa/seattle", "1600000US5363000", "median_rent", 2030),
    ("ca/lompoc", "1600000US0642524", "property_tax", 2737),
    ("mi/washtenaw-county", "0500000US26161", "property_tax", 5678),
    ("wa/index", "1600000US5333175", "home_value", 580400),
    ("wa/schools/seattle", "9700000US5307710", "population", 754696),
    ("ak/adak", "1600000US0200065", "home_value", 139100),
    ("ct/andover-town", "0600000US0911001080", "population", 3152),
    ("ma/concord-town", "0600000US2501715060", "median_income", 195350),
    ("in/indianapolis", "1700000US1836000", "population", 895436),
    ("tn/nashville", "1700000US4752004", "median_rent", 1582),
    ("pr/san-juan", "0500000US72127", "median_income", 27992),
]
MARGINS = [
    ("ca/lompoc", "1600000US0642524", "property_tax", 207),
    ("wa/king-county", "0500000US53033", "median_rent", 13),
    ("in/indianapolis", "1700000US1836000", "median_income", 967),
    ("ma/concord-town", "0600000US2501715060", "population", 21),
]


# The same from the survey of 2015 to 2019. Andover, Connecticut and Easthampton, Massachusetts had other numbers then.
EARLIER_CHECKS = [
    ("wa/king-county", "0500000US53033", "property_tax", 4930),
    ("ca/lompoc", "1600000US0642524", "property_tax", 2039),
    ("ct/andover-town", "0600000US0901301080", "property_tax", 5608),
    ("ma/easthampton-town", "1600000US2519370", "property_tax", 3786),
    ("in/indianapolis", "1700000US1836000", "property_tax", 1402),
    ("wa/schools/seattle", "9700000US5307710", "property_tax", 5160),
]


def proof_item(item, data, total=False, margin=False, year="2024", table=None):
    place, row, measure, printed = item
    unit, label, _, term = MEASURES[measure]
    doc, line = term
    result = estimate(data[place], unit, term)
    if result is None or result[1 if margin else 0] != printed:
        raise ValueError(f"Changed proof at {place} {measure}")
    figure = dict(place=place, measure=measure, period=year)
    if margin:
        figure.update(measure="margin_" + unit, category=label)
    column = f"{doc}_{'M' if margin else 'E'}{line:03}"
    location = dict(doc=table or doc, row=row, column=column, as_printed=str(printed), times=1)
    if total:
        area = "United States" if place == "us" else "Puerto Rico"
        return dict(**location, says=f"{area} total population, 2020 to 2024", adds_up=figure)
    return dict(**location, **figure)


# A table of one printed number each. The others hold parts that this script adds up or divides.
REPLAY = [dict(doc=spec[3][0], id_column="GEO_ID", matches="geo_id", period="2024",
               columns={name: f"{spec[3][0]}_E001", f"margin_{spec[0]}/{spec[1]}": f"{spec[3][0]}_M001"})
          for name, spec in MEASURES.items() if spec[3:] == ((spec[3][0], 1),)]


def main(cache, target):
    cache.mkdir(parents=True, exist_ok=True)
    with ThreadPoolExecutor(3) as pool:
        docs = list(pool.map(lambda table: download(cache, table), TABLES))
    docs.append(download(cache, EARLIER, EARLIER_URL))
    data, limits = read_terms(cache)
    before, limits_before, moved = earlier(cache)
    checks = [proof_item(x, data) for x in CHECKS]
    checks.extend(proof_item(x, data, margin=True) for x in MARGINS)
    checks.extend(proof_item(x, before, year="2019", table=EARLIER) for x in EARLIER_CHECKS)
    bill = next(r for r in REPLAY if r["doc"] == BILL)
    replay = [*REPLAY, dict(bill, doc=EARLIER, period="2019", places=dict(sorted(moved.items())))]
    bills = [{place for place, values in held.items() if estimate(values, "usd", (BILL, 1))} for held in (data, before)]
    notes = list(redrawn(cache, *bills, moved, docs))
    proof = dict(documents=docs, totals=[proof_item(x, data, total=True) for x in TOTALS], checks=checks, replay=replay)
    meta = source()
    meta["files"] = write_figures([(2024, data, limits, MEASURES, None), (2019, before, limits_before, ["property_tax"], EARLIER)], target)
    for name, obj in (("source", meta), ("proof", proof), ("notes", notes)):
        (HERE / (name + ".json")).write_text(json.dumps(obj, indent=2) + "\n")
    print(len(before), "places have the earlier bill or its margin,", len(moved), "under another number,", len(notes), "with other borders")


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(sys.argv[2]) if len(sys.argv) > 2 else Path(os.getenv("CIVIC_CACHE", Path.home() / ".cache" / "civic"))
        main(Path(sys.argv[1] if len(sys.argv) > 1 else tmp), root / HERE.name)
