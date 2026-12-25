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
                     "The middle bill on homes owners live in, as they told the survey. It is the whole bill, for schools, city, county and others, not one city's rate. No number at $10,000 or more: see property_tax_limit.", ("B25103", 1)),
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
                covers="American Community Survey and Puerto Rico Community Survey estimates for 2020 through 2024. The Bureau fills in some missing answers. School figures cover all residents of the district at the time. Some districts have closed or changed boundaries. Even a zero can have a wide margin of error.",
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


def download(cache, table):
    url = BASE + f"acsdt5y2024-{table.lower()}.dat"
    path = cache / (table.lower() + ".dat")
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


def write_figures(data, limits, target):
    target.mkdir(parents=True, exist_ok=True)
    path = target / "figures.csv.gz"
    counts = defaultdict(int)
    with path.with_suffix(".part").open("wb") as raw, gzip.GzipFile(
        filename="", fileobj=raw, mode="wb", mtime=0, compresslevel=6
    ) as gz, io.TextIOWrapper(gz, encoding="utf-8", newline="") as out:
        out.write(HEADER + "\n")
        writer = csv.writer(out, lineterminator="\n")
        for place, values in sorted(data.items()):
            for name, (unit, label, _, *terms) in MEASURES.items():
                result = estimate(values, unit, *terms)
                if result is None:
                    continue
                value, margin = result
                doc = terms[0][0]
                if doc == "B05012" and place.split("/")[0] == "pr":
                    doc = "B05012PR"
                writer.writerow([place, name, "", "calendar_year", 2024, display(value, unit),
                                 "estimated", "2024-12-31", doc])
                counts[name] += 1
                if margin is not None:
                    writer.writerow([place, "margin_" + unit, label, "calendar_year", 2024,
                                     display(margin, unit), "estimated", "2024-12-31", doc])
            if place in limits:
                side, amount = limits[place]
                writer.writerow([place, "property_tax_limit", side, "calendar_year", 2024, amount, "estimated", "2024-12-31", "B25103"])
                counts["property_tax_limit"] += 1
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


def proof_item(item, data, total=False, margin=False):
    place, row, measure, printed = item
    unit, label, _, term = MEASURES[measure]
    doc, line = term
    result = estimate(data[place], unit, term)
    if result is None or result[1 if margin else 0] != printed:
        raise ValueError(f"Changed proof at {place} {measure}")
    figure = dict(place=place, measure=measure, period="2024")
    if margin:
        figure.update(measure="margin_" + unit, category=label)
    column = f"{doc}_{'M' if margin else 'E'}{line:03}"
    location = dict(doc=doc, row=row, column=column, as_printed=str(printed), times=1)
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
    data, limits = read_terms(cache)
    checks = [proof_item(x, data) for x in CHECKS]
    checks.extend(proof_item(x, data, margin=True) for x in MARGINS)
    proof = dict(documents=docs, totals=[proof_item(x, data, total=True) for x in TOTALS], checks=checks, replay=REPLAY)
    meta = source()
    meta["files"] = write_figures(data, limits, target)
    for name, obj in (("source", meta), ("proof", proof)):
        (HERE / (name + ".json")).write_text(json.dumps(obj, indent=2) + "\n")


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(sys.argv[2]) if len(sys.argv) > 2 else Path(os.getenv("CIVIC_CACHE", Path.home() / ".cache" / "civic"))
        main(Path(sys.argv[1] if len(sys.argv) > 1 else tmp), root / HERE.name)
