"""Run with python3 -I extract.py [download directory outside the repository]."""
import calendar
import csv
import gzip
import hashlib
import io
import json
import shutil
import sys
from collections import defaultdict
from decimal import Decimal
from pathlib import Path
from urllib.request import Request, urlopen

HERE = Path(__file__).resolve().parent
LAUS = "https://downloadt.bls.gov/pub/time.series/la/"
PAY = "https://data.bls.gov/cew/data/api/{}/{}/industry/10.csv"
# The site's robots.txt says no to every program. The Bureau's own page for programmers invites them to these addresses, and that counts
# more: see "robots.txt" in docs/format.md.
INVITED = dict(official="The Bureau's page for programmers gives this address as its example and says how to change the year, the quarter and the code.",
               official_url="https://www.bls.gov/cew/additional-resources/open-data/csv-data-slices.htm")
FILES = ("la.data.0.CurrentU15-19", "la.data.0.CurrentU20-24", "la.data.0.CurrentU25-29")
MEASURES = {"03": "unemployment_rate", "06": "labor_force"}
FIELDS = "place measure category period_type period value status through doc".split()


def get(cache, name, url, doc, documents):
    path = cache / name
    if not path.exists():
        temp = path.with_name(name + ".part")
        with urlopen(Request(url, headers={"User-Agent": "civic-data-client/1.0"}), timeout=180) as response:
            with temp.open("wb") as f:
                shutil.copyfileobj(response, f)
            if temp.stat().st_size != int(response.headers.get("Content-Length", temp.stat().st_size)):
                raise ValueError("Incomplete download of " + name)
        temp.replace(path)
    with path.open("rb") as f:
        digest = hashlib.file_digest(f, "sha256").hexdigest()
    documents.append(dict(id=doc, url=url, sha256=digest, **(INVITED if url.startswith(PAY.split("{")[0]) else {})))
    return path


def registry():
    by_id = defaultdict(list)
    for path in (HERE.parents[2] / "registry").glob("??.csv"):
        for r in csv.DictReader(path.open()):
            g = r["geoid"]
            if not g or r["active"] != "Y" or r["kind"] not in ("state", "county", "city", "town"):
                continue
            if len(g) == 2:
                key = "ST", g
            elif len(g) == 5:
                key = "CN", g
            elif len(g) == 7:
                key = "CT", g
            elif len(g) == 10:
                key = "CS", g[:2] + g[5:]
            else:
                raise ValueError(g)
            by_id[key].append(r)
    return {k: v[0] for k, v in by_id.items() if len(v) == 1}


def areas(path, index, omitted):
    result = {}
    for r in csv.DictReader(path.open(), delimiter="\t"):
        code = r["area_code"]
        kind = code[:2]
        if kind not in ("ST", "CN", "CT", "CS"):
            continue
        size = {"ST": 2, "CN": 5, "CT": 7, "CS": 7}[kind]
        place = index.get((kind, code[2:2+size]))
        if not place or code[2+size:].strip("0"):
            omitted.writerow(["laus", code, r["area_text"], "no unique government with that geographic code"])
        elif kind in ("CT", "CS") and int(place["population"] or "0") < 25000:
            omitted.writerow(["laus", code, r["area_text"], "registry population below 25000 or missing"])
        else:
            result[code] = place["id"]
    return result


def labor(path, area_map, doc, omitted):
    latest = {}
    with path.open() as f:
        if next(f).split() != ["series_id", "year", "period", "value", "footnote_codes"]:
            raise ValueError("Review the BLS columns")
        for line in f:
            if line[18:20] not in MEASURES or line[3:18] not in area_map:
                continue
            series, year, month, value, flags = [x.strip() for x in line.split("\t")]
            if not series.startswith("LAU") or int(year) < 2015:
                continue
            place = area_map[series[3:18]]
            measure = MEASURES[series[-2:]]
            if value == "-" or set(flags.split(",")) - {"", "P", "G", "R"}:
                if month == "M13" or year == "2026":
                    omitted.writerow([doc, series, year + month, flags or "missing"])
                continue
            if not Decimal(value).is_finite() or Decimal(value) < 0:
                raise ValueError(line)
            status = "provisional" if "P" in flags or "R" in flags else "estimated"
            locator = dict(row=" | ".join(line.split("\t")[:3]), column="value")
            if month == "M13":
                yield (place, measure, "", "calendar_year", year, value, status, year + "-12-31", doc), locator
            elif year == "2026":
                period = year + "-" + month[1:]
                end = calendar.monthrange(int(year), int(month[1:]))[1]
                row = (place, "monthly_" + measure, "", "month", period, value, status, f"{period}-{end}", doc)
                key = place, measure
                if key not in latest or period > latest[key][0][4]:
                    latest[key] = row, locator
    yield from latest.values()


def wages(path, index, omitted, year, quarter, doc):
    annual = quarter == "a"
    column = "annual_avg_wkly_wage" if annual else "avg_wkly_wage"
    with path.open() as f:
        for r in csv.DictReader(f):
            if (r["year"], r["qtr"], r["industry_code"]) != (year, quarter.upper(), "10"):
                raise ValueError("Review the QCEW release")
            level = r["agglvl_code"]
            if level not in {"50", "70"} or r["own_code"] != "0":
                continue
            code = r["area_fips"]
            key = ("ST", code[:2]) if level == "50" else ("CN", code)
            place = index.get(key)
            value = r[column]
            if not place or r["disclosure_code"] or not value.isdigit():
                omitted.writerow([doc, code, level, "suppressed, missing or no matching government"])
                continue
            if annual:
                status = "provisional" if year == "2025" else "final"
                row = (place["id"], "weekly_pay", "", "calendar_year", year, value, status, year + "-12-31", doc)
            else:
                row = (place["id"], "quarter_weekly_pay", "", "month", "2026-06", value, "provisional", "2026-06-30", doc)
            yield row, dict(row=f"{code} | 0 | 10 | {level}", column=column)


def build(cache):
    index = registry()
    documents, totals, checks = [], [], []
    rows = defaultdict(list)
    seen = set()
    with (cache / "jobs-exclusions.csv").open("w", newline="") as f:
        omitted = csv.writer(f)
        omitted.writerow(["source", "id", "detail", "reason"])
        geography = get(cache, "la.area", LAUS + "la.area", "areas", documents)
        get(cache, "bulk-la.footnote", LAUS + "la.footnote", "flags", documents)
        area_map = areas(geography, index, omitted)
        sources = []
        for name in FILES:
            doc = "laus-" + name[-5:]
            path = get(cache, name, LAUS + name, doc, documents)
            sources.append(labor(path, area_map, doc, omitted))
        for year in range(2015, 2026):
            doc = f"qcew-{year}"
            path = get(cache, f"pay{year}.csv", PAY.format(year, "a"), doc, documents)
            sources.append(wages(path, index, omitted, str(year), "a", doc))
        path = get(cache, "qcew", PAY.format(2026, 2), "qcew-2026-q2", documents)
        sources.append(wages(path, index, omitted, "2026", "2", "qcew-2026-q2"))
        for source in sources:
            for row, locator in source:
                place, measure, _, _, period, value, _, _, doc = row
                if row[:5] in seen:
                    raise ValueError(row)
                seen.add(row[:5])
                rows[place[:2]].append(row)
                ref = dict(place=place, measure=measure, period=period)
                printed = dict(doc=doc, as_printed=value, **locator)
                if measure == "labor_force" and place in ("ca", "wa") and period == "2025":
                    totals.append(dict(says="State civilian labor force, annual average", adds_up=ref, **printed))
                if (place == "wa/king-county" and measure == "weekly_pay") or (place, period) in {
                                       ("ak/anchorage", "2015"), ("wa/seattle", "2026-02"),
                                       ("ca/san-francisco", "2024"), ("ma/brookline-town", "2020"),
                                       ("tx", "2026-03"), ("pr/san-juan", "2019"), ("ny/new-york", "2023"),
                                       ("wa/king-county", "2026-06"), ("tx/king-county", "2026-06"),
                                       ("ak", "2026-06"), ("wy", "2026-06")}:
                    checks.append(dict(**ref, category="", **printed))
    if len(totals) != 2 or len(checks) < 10 or len(seen) < 90000:
        raise ValueError("Review coverage and spot checks")
    (HERE / "figures").mkdir(exist_ok=True)
    for st, data in rows.items():
        out = io.StringIO()
        writer = csv.writer(out, lineterminator="\n")
        writer.writerow(FIELDS)
        writer.writerows(sorted(data))
        (HERE / "figures" / (st + ".csv.gz")).write_bytes(gzip.compress(out.getvalue().encode(), mtime=0))
    state_ids = {g + "000": r["id"] for (kind, g), r in index.items() if kind == "ST"}
    replay = []
    for year in range(2015, 2027):
        quarter = year == 2026
        replay.append(dict(doc="qcew-2026-q2" if quarter else f"qcew-{year}", id_column="area_fips",
                           matches="geoid", places=state_ids, period="2026-06" if quarter else str(year),
                           where={"own_code": "0", "industry_code": "10", "disclosure_code": ""},
                           columns={"quarter_weekly_pay": "avg_wkly_wage"} if quarter else
                                   {"weekly_pay": "annual_avg_wkly_wage"}))
    proof = dict(documents=documents, totals=totals, checks=checks, replay=replay)
    (HERE / "proof.json").write_text(json.dumps(proof, indent=2) + "\n")
    print(len(seen), "figures", len(checks), "checks", len(rows), "states and territories")


if __name__ == "__main__":
    cache = Path(sys.argv[1]) if len(sys.argv) > 1 else Path.home() / ".cache" / "civic" / "downloads" / "about-jobs"
    cache.mkdir(mode=0o700, parents=True, exist_ok=True)
    build(cache)
