"""Build the static data in build/site after build.py and answers.py.

Each detail page stands alone. Periods are keys, amounts are numbers, and
display[field] is ready for prose. Notes identify filed figures by the same
keys as the database. Derived values carry flags from all their inputs.
Vendor search routing and thresholds are in payments/search/index.json.

    python3 -m engine.export        everything
    python3 -m engine.export us     only the answers about the country, in the folder that is there
    python3 -m engine.export words  all answers and their names in the search box, in the folder that is there: after new words in a page.md, without new data
"""
from __future__ import annotations

import csv
import gzip
import hashlib
import json
import os
import math
import re
import shutil
import sqlite3
import sys
import tempfile
from collections import Counter, defaultdict
from contextlib import closing
from pathlib import Path

from engine.answers import DB, HOMES, OUT, PLACEHOLDER, Figure, display
from engine.registry import slug
from engine.source import PLACES
from engine.privacy import check_answer
from engine.older.payments import organization
from engine.opening import standouts
from engine.standouts import build_standouts

SITE = Path(os.environ.get("SITE_DATA", DB.parent / "site"))  # the site reads the same variable
US = DB.with_name("us.db")
ASSETS = Path(__file__).resolve().parent / "older/assets"
GAZETTEER = ASSETS / "census-places-2024-wa.txt"
CENSUS = "https://www2.census.gov/geo/docs/maps-data/data/gazetteer/2024_Gazetteer/2024_gaz_place_53.txt"
UTILITIES = {
    "Storm drainage", "Cable and internet", "Electric or gas utility", "Water",
    "Sewer and reclaimed water", "Garbage and recycling", "Combined utilities",
    "Irrigation and reclamation",
}
DISTRICT_TYPES = {
    "Airports and ports": ["Port/Airport District"],
    "Cemeteries": ["Cemetery District"],
    "Conservation and environment": ["Conservation District", "Air Pollution District"],
    "Fire and emergency medical services": ["Fire Protection District"],
    "Health and hospitals": ["Hospital District", "Health District"],
    "Housing and community services": ["Housing Authority"],
    "Irrigation and reclamation": ["Irrigation and Reclamation District"],
    "Libraries": ["Library District"],
    "Parks": ["Park and Recreation District"],
    "Recreation, culture and education": ["Park and Recreation District"],
    "Sewer and reclaimed water": ["Water/Sewer District"],
    "Storm drainage": ["Diking/Drainage District"],
    "Transit and other transportation": ["Transportation Authority"],
    "Water": ["Water/Sewer District"],
}


def encode(data):
    return (json.dumps(data, ensure_ascii=False, separators=(",", ":"), allow_nan=False) + "\n").encode()


class Files:
    def __init__(self, root):
        self.root = root
        self.sizes = {}

    def write(self, path, data):
        if path in self.sizes:
            raise ValueError(f"Duplicate page {path}")
        contents = data if isinstance(data, bytes) else encode(data)
        target = self.root / path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(contents)
        self.sizes[path] = len(contents)

    def report(self, report):
        """What is in the folder, with the length of each file, also its own."""
        report["files"]["manifest.json"] = 0
        while report["files"]["manifest.json"] != len(encode(report)):
            report["files"]["manifest.json"] = len(encode(report))
        self.write("manifest.json", report)

    def finish(self, date, counts, privacy):
        for path in self.root.rglob("*.json"):
            if path.relative_to(self.root).as_posix() not in self.sizes and path.name != "manifest.json":
                path.unlink()
        report = dict(build_date=date, counts=counts, vendor_privacy=privacy,
                      files=dict(sorted(self.sizes.items())))
        self.report(report)
        print(f"{len(self.sizes):,} files, {sum(self.sizes.values()):,} bytes")
        print(counts, privacy)


COUNTED = {"people", "students", "fte", "households", "offenses", "claims"}


def shown(value, unit="usd"):
    if value is None:
        return None
    # display() takes a magnitude for dollars. Preserve the sign on net credits.
    if unit == "index":
        return f"{value:,.1f}"
    unit = "count" if unit in COUNTED else unit
    label = display(Figure(abs(value), unit, "", "", ""))
    return f"−{label}" if value < 0 else label


def add(row, key, value, unit="usd", flags=()):
    row[key] = value
    row.setdefault("display", {})[key] = shown(value, unit)
    if flags:
        row.setdefault("flags", {})[key] = sorted(flags)


def ratio(value, denominator):
    return value / denominator if value is not None and denominator else None


def rows(db, query, args=()):
    cursor = db.execute(query, args)
    names = [d[0] for d in cursor.description]
    return [dict(zip(names, row)) for row in cursor]


class Records:
    """One read of the shared figure and note keys for local pages and comparisons."""
    def __init__(self, db):
        self.gov = {}
        self.by_kind = defaultdict(list)
        filed = {gid for gid, in db.execute("SELECT DISTINCT government_id FROM figures WHERE measure_id LIKE 'wa/spending-cities-and-counties/%'")}
        for g in rows(db, "SELECT * FROM governments ORDER BY name, id"):
            gid = g["id"]
            if g["kind"] == "district" or (g["kind"] == "special" and gid not in filed):
                continue  # police agencies that have crime counts but no money of their own
            g["slug"] = gid.rsplit("/", 1)[-1]
            self.gov[gid] = g
            self.by_kind[g["kind"]].append(gid)
        self.notes = defaultdict(list)
        self.flags = defaultdict(set)
        for note in rows(db, "SELECT * FROM notes ORDER BY government_id,period,measure_id,category,kind"):
            gid = note["government_id"]
            self.notes[gid].append(note)
            if note["kind"] in {"series_break", "likely_error"}:
                self.flags[gid, note["period"], note["measure_id"], note["category"]].add(note["kind"])
        self.data = defaultdict(dict)
        self.periods = defaultdict(dict)
        self.services = set()
        for gid, m, year, category, value, status, through in db.execute("""
            SELECT government_id,measure_id,period,category,value,status,data_through
            FROM figures WHERE measure_id IN (
                'wa/about-population/population','wa/spending-cities-and-counties/sao_spending','wa/spending-cities-and-counties/sao_revenue','wa/spending-cities-and-counties/sao_capital','wa/spending-cities-and-counties/sao_debt_payments',
                'wa/spending-cities-and-counties/sao_general_coverage','wa/taxes-property/property_tax_own_rate','wa/taxes-property/property_tax_own_levy',
                'wa/taxes-property/property_tax_billed','wa/budget-capital/capital_county_map','wa/spending-schools/school_enrollment','wa/spending-schools/school_enrollment_k12',
                'wa/spending-schools/school_staff','wa/spending-schools/school_fund_balance','wa/spending-schools/school_revenue','wa/spending-schools/school_revenue_per_student',
                'wa/spending-schools/school_spending','wa/spending-schools/school_spending_per_student','wa/payments/state_payments_total',
                'wa/results-schools/student_ela','wa/results-schools/student_math','wa/results-schools/student_graduation','wa/results-schools/student_attendance')
            ORDER BY government_id,measure_id,category,period_type,period
        """):
            self.data[gid, year, m][category] = value
            self.periods[m][year] = dict(status=status, data_through=through or None)
            if m == "wa/spending-cities-and-counties/sao_spending" and category and not category.startswith("Difference between"):
                self.services.add(category)
        self.local_years = [p for p in self.years("wa/spending-cities-and-counties/sao_spending") if p.isdigit()]
        self.final = max(p for p in self.local_years if self.periods["wa/spending-cities-and-counties/sao_spending"][p]["status"] == "final")
        self.provisional = max(p for p in self.local_years if self.periods["wa/spending-cities-and-counties/sao_spending"][p]["status"] == "provisional")

    def years(self, measure):
        return sorted(self.periods[measure])

    def last_filed(self, gid):
        """The newest year this place reported spending. Some have no filing for the latest years."""
        return next((y for y in reversed(self.local_years) if self.get(gid, y, "wa/spending-cities-and-counties/sao_spending") is not None), None)

    def values(self, gid, year, measure):
        return self.data.get((gid, year, measure), {})

    def get(self, gid, year, measure):
        return self.values(gid, year, measure).get("")

    def marks(self, gid, year, measure, category=""):
        return self.flags.get((gid, year, measure, category), set())

    def ref(self, gid):
        g = self.gov[gid]
        return dict(name=g["name"], slug=g["slug"])

    def breakdown(self, gid, year, measure, denominator=None, per_measure=None):
        parts = []
        for category, amount in self.values(gid, year, measure).items():
            if not category:
                continue
            part = dict(name=category)
            marks = self.marks(gid, year, measure, category)
            add(part, "amount", amount, flags=marks)
            if denominator:
                add(part, "per_resident", ratio(amount, self.get(gid, year, denominator)),
                    "usd_per_person", marks | self.marks(gid, year, denominator))
            if per_measure:
                add(part, "per_student", self.values(gid, year, per_measure).get(category),
                    "usd_per_student", marks | self.marks(gid, year, per_measure, category))
            parts.append(part)
        return sorted(parts, key=lambda p: -p["amount"])


def taxes(r, gid, missing):
    result = {}
    for year in r.years("wa/taxes-property/property_tax_own_levy"):
        row = {}
        for key, m in [("levy", "wa/taxes-property/property_tax_own_levy"), ("rate", "wa/taxes-property/property_tax_own_rate")]:
            add(row, key, r.get(gid, year, m), "usd" if key == "levy" else "usd_per_1000_av",
                r.marks(gid, year, m))
        if row["levy"] is None or row["rate"] is None:
            absent = [key for key in ("levy", "rate") if row[key] is None]
            missing.append(f"No {year} own property tax {' or '.join(absent)}")
        if r.gov[gid]["kind"] == "county":
            add(row, "billed", r.get(gid, year, "wa/taxes-property/property_tax_billed"))
            row["billed_by_district"] = r.breakdown(gid, year, "wa/taxes-property/property_tax_billed")
        result[year] = row
    return result


def spending_year(r, gid, year, missing):
    row = dict(r.periods["wa/spending-cities-and-counties/sao_spending"][year])
    for key, m in [("spending", "wa/spending-cities-and-counties/sao_spending"), ("revenue", "wa/spending-cities-and-counties/sao_revenue")]:
        add(row, key, r.get(gid, year, m), flags=r.marks(gid, year, m))
    if row["spending"] is None and row["revenue"] is None:
        missing.append(f"No {year} filing totals")
    return row


def place_year(r, gid, year, missing):
    row = spending_year(r, gid, year, missing)
    pop = r.get(gid, year, "wa/about-population/population")
    marks = r.marks(gid, year, "wa/about-population/population")
    add(row, "population", pop, "count", marks)
    spend_marks = marks | r.marks(gid, year, "wa/spending-cities-and-counties/sao_spending")
    add(row, "per_resident", ratio(row["spending"], pop), "usd_per_person", spend_marks)
    add(row, "revenue_per_resident", ratio(row["revenue"], pop), "usd_per_person",
        marks | r.marks(gid, year, "wa/spending-cities-and-counties/sao_revenue"))
    services = r.values(gid, year, "wa/spending-cities-and-counties/sao_spending")
    adjusted = row["spending"]
    if adjusted is not None:
        for name, value in services.items():
            if name in UTILITIES:
                adjusted -= value
                spend_marks |= r.marks(gid, year, "wa/spending-cities-and-counties/sao_spending", name)
    add(row, "per_resident_without_utilities", ratio(adjusted, pop), "usd_per_person", spend_marks)
    for key, m in [("capital", "wa/spending-cities-and-counties/sao_capital"), ("wa/taxes-debt/debt_payments", "wa/spending-cities-and-counties/sao_debt_payments")]:
        add(row, key, r.get(gid, year, m), flags=r.marks(gid, year, m))
        if row["spending"] is not None and row[key] is None:
            missing.append(f"No {year} {key.replace('_', ' ')} reported")
    coverage = r.get(gid, year, "wa/spending-cities-and-counties/sao_general_coverage")
    flags = r.marks(gid, year, "wa/spending-cities-and-counties/sao_general_coverage")
    add(row, "reported_general_coverage_percent", coverage, "percent", flags)
    days = round(coverage * 3.65) if coverage is not None and "likely_error" not in flags else None
    add(row, "general_fund_days", days, "count", flags)
    if days is None and row["spending"] is not None:
        missing.append(f"No reliable {year} general fund coverage")
    if year in (r.final, r.provisional) or year == r.last_filed(gid):
        row["spending_by_service"] = r.breakdown(gid, year, "wa/spending-cities-and-counties/sao_spending", "wa/about-population/population")
        row["revenue_by_type"] = r.breakdown(gid, year, "wa/spending-cities-and-counties/sao_revenue", "wa/about-population/population")
        row["unreported_services"] = sorted(r.services.difference(services)) if row["spending"] is not None else None
    return row


def peers(r, gid, summaries, size, fields):
    own = summaries[gid][size]
    if own is None:
        return []
    candidates = [other for other, s in summaries.items() if other != gid and s[size] is not None
                  and (size != "enrollment" or r.gov[other]["detail"] == "School district")]
    candidates.sort(key=lambda other: (abs(summaries[other][size] - own), other))
    result = []
    for other in candidates[:5]:
        summary = summaries[other]
        entry = r.ref(other)
        for field in (size, *fields):
            entry[field] = summary[field]
            entry.setdefault("display", {})[field] = summary["display"][field]
            if field in summary.get("flags", {}):
                entry.setdefault("flags", {})[field] = summary["flags"][field]
        if any(entry[field] is None for field in fields):
            entry["missing"] = ("No filing totals for this year" if size == "population"
                                else "No per-student figures published for this school year")
        if size == "population":
            entry["notes"] = [n for n in r.notes[other] if n["period"] == r.final and
                              (n["measure_id"] == "wa/about-population/population" or
                               (n["measure_id"] == "wa/spending-cities-and-counties/sao_spending" and
                                (not n["category"] or n["category"] in UTILITIES)))]
        result.append(entry)
    return result


def district_index(r):
    index = defaultdict(list)
    for gid in r.by_kind["special"]:
        g = r.gov[gid]
        for year in (r.final, r.provisional):
            # District fiscal years can end before December.
            period = year if r.get(gid, year, "wa/spending-cities-and-counties/sao_spending") is not None else "FY" + year
            if r.get(gid, period, "wa/spending-cities-and-counties/sao_spending") is not None:
                index[g["county"], year, g["detail"]].append(dict(name=g["name"], mcag=g["slug"], period=period))
    return index


def places(r, files, kind):
    index = district_index(r)
    pages = {}
    for gid in r.by_kind[kind]:
        g = r.gov[gid]
        missing = []
        page = dict(**g, latest_complete_year=r.final, provisional_year=r.provisional,
                    missing=missing, notes=r.notes[gid], property_tax=taxes(r, gid, missing))
        page["population"] = {year: r.get(gid, year, "wa/about-population/population") for year in r.years("wa/about-population/population")}
        page["population_display"] = {y: shown(p, "count") for y, p in page["population"].items()}
        page["years"] = {y: place_year(r, gid, y, missing) for y in r.local_years}
        if kind == "city":
            counties = g["county"].split(", ")
            page["counties"] = [r.ref("wa/" + slug(c) + "-county") for c in counties]
            page["district_note"] = ("Districts in this county are listed by type and filing year. "
                                     "The data does not identify which cities they serve or break down their spending by service.")
            for year in (r.final, r.provisional):
                row = page["years"][year]
                row["districts_in_this_county"] = [
                    dict(service=name, county=c, type=t, districts=index[c, year, t])
                    for name in row["unreported_services"] or [] for t in DISTRICT_TYPES.get(name, [])
                    for c in counties if index[c, year, t]]
        else:
            for group, key in [("city", "cities"), ("school", "schools")]:
                page[key] = [r.ref(other) for other in r.by_kind[group]
                             if g["county"] in r.gov[other]["county"].split(", ")]
            page["state_capital_budget"] = {}
            for period in r.years("wa/budget-capital/capital_county_map"):
                value = r.get(gid, period, "wa/budget-capital/capital_county_map")
                page["state_capital_budget"][period] = dict(amount=value, display=shown(value))
            page["capital_note"] = ("The same project can appear in full at several locations. "
                                    "Do not add counties or treat this as a payment to the county government.")
        pages[gid] = page
    summaries = {gid: p["years"][r.final] for gid, p in pages.items()}
    eligible = {gid: s["per_resident"] for gid, s in summaries.items() if s["per_resident"] is not None
                and "likely_error" not in s.get("flags", {}).get("per_resident", [])}
    for gid, page in pages.items():
        value = summaries[gid]["per_resident"]
        rank = 1 + sum(x > value for x in eligible.values()) if gid in eligible else None
        page["rank"] = dict(year=r.final, measure="per_resident", highest_first=True,
                            rank=rank, out_of=len(eligible), display=shown(rank, "count"),
                            out_of_display=shown(len(eligible), "count"))
        page["peers"] = peers(r, gid, summaries, "population", ["per_resident", "per_resident_without_utilities"])
        page["standouts"] = r.standouts[gid]
        files.write(f"places/{page['slug']}.json", page)
    return pages


def school_year(r, gid, year, missing):
    row = dict(r.periods["wa/spending-schools/school_spending"][year])
    for key, measure, unit in (
        ("enrollment", "wa/spending-schools/school_enrollment", "count"),
        ("spending", "wa/spending-schools/school_spending", "usd"),
        ("revenue", "wa/spending-schools/school_revenue", "usd"),
        ("spending_per_student", "wa/spending-schools/school_spending_per_student", "usd_per_student"),
        ("revenue_per_student", "wa/spending-schools/school_revenue_per_student", "usd_per_student"),
        ("fund_balance", "wa/spending-schools/school_fund_balance", "usd"),
        ("staff", "wa/spending-schools/school_staff", "count"),
    ):
        add(row, key, r.get(gid, year, measure), unit, r.marks(gid, year, measure))
    share = ratio(row["fund_balance"], row["spending"])
    months = 12 * share if share is not None else None
    add(row, "months_covered", months, "count",
        r.marks(gid, year, "wa/spending-schools/school_fund_balance") | r.marks(gid, year, "wa/spending-schools/school_spending"))
    if months is not None:
        # display(count) rounds to a whole month, losing sub-month reserves.
        row["display"]["months_covered"] = shown(months, "times").removesuffix(" times")
    if row["spending"] is None:
        missing.append(f"No {year} spending reported")
    else:
        for field in ("enrollment", "revenue", "fund_balance", "staff", "spending_per_student",
                      "revenue_per_student", "months_covered"):
            if row[field] is None:
                missing.append(f"No {year} {field.replace('_', ' ')} reported")
    return row


def student_results(r, gid):
    """Spring test results, graduation and attendance by year, beside the statewide figure."""
    out = {}
    for key, m in [("english", "wa/results-schools/student_ela"), ("math", "wa/results-schools/student_math"),
                   ("graduation", "wa/results-schools/student_graduation"), ("attendance", "wa/results-schools/student_attendance")]:
        for year in r.years(m):
            if year == "2020-21" and key in ("english", "math"):
                continue  # those tests were given in fall 2021 and cannot join the spring line
            value = r.get(gid, year, m)
            if value is None:
                continue  # hidden for small groups, or not tested
            state = r.get("wa", year, m)
            out.setdefault(year, {})[key] = dict(value=value, display=shown(value, "percent"), statewide=state,
                                                 statewide_display=shown(state, "percent"))
    return out


def schools(r, files):
    years = r.years("wa/spending-schools/school_spending")
    latest = years[-1]
    statewide = {y: school_year(r, "wa", y, []) for y in years}
    pages = {}
    for gid in r.by_kind["school"]:
        g = r.gov[gid]
        missing = []
        page = dict(**g, code=g["slug"], type=g["detail"], county_slug=slug(g["county"]) + "-county",
                    latest_complete_year=latest, missing=missing, notes=r.notes[gid],
                    property_tax=taxes(r, gid, missing), statewide=statewide)
        page["years"] = {}
        for y in years:
            row = school_year(r, gid, y, missing)
            row["spending_by_activity"] = r.breakdown(gid, y, "wa/spending-schools/school_spending",
                                                      per_measure="wa/spending-schools/school_spending_per_student")
            row["revenue_by_source"] = r.breakdown(gid, y, "wa/spending-schools/school_revenue",
                                                   per_measure="wa/spending-schools/school_revenue_per_student")
            row["staff_by_role"] = [
                dict(name=name, fte=v, display=shown(v, "count"))
                for name, v in r.values(gid, y, "wa/spending-schools/school_staff").items() if name]
            page["years"][y] = row
        page["results"] = student_results(r, gid)
        page["results_same_rules_since"] = "2017-18"  # high school testing rules changed that year
        page["k12_enrollment"] = {
            y: dict(enrollment=v, display=shown(v, "count"), **r.periods["wa/spending-schools/school_enrollment_k12"][y])
            for y in r.years("wa/spending-schools/school_enrollment_k12")
            if (v := r.get(gid, y, "wa/spending-schools/school_enrollment_k12")) is not None}
        pages[gid] = page
    for gid, page in pages.items():
        year = next((y for y in reversed(years) if page["years"][y]["enrollment"] is not None), None)
        page["peer_basis"] = "wa/spending-schools/school_enrollment" if year else "wa/spending-schools/school_enrollment_k12"
        if year:
            summaries = {k: p["years"][year] for k, p in pages.items()}
        else:
            # Two former schools have only K-12 counts. Compare like counts in
            # that year and never use them as a denominator for finance figures.
            year = max(y for y, row in page["k12_enrollment"].items() if row["status"] == "final")
            page["missing"].append("No finance enrollment. Peers use K-12 enrollment only.")
            summaries = {}
            for k, p in pages.items():
                summary = {}
                add(summary, "enrollment", r.get(k, year, "wa/spending-schools/school_enrollment_k12"), "count")
                for field in ("spending_per_student", "revenue_per_student"):
                    add(summary, field, p["years"].get(year, {}).get(field), "usd_per_student")
                summaries[k] = summary
        page["peer_year"] = year
        page["peers"] = peers(r, gid, summaries, "enrollment", ["spending_per_student", "revenue_per_student"])
        page["standouts"] = r.standouts[gid]
        files.write(f"schools/{page['code']}.json", page)
    return pages


def special_districts(r, files):
    by_type = defaultdict(list)
    for gid in r.by_kind["special"]:
        g = r.gov[gid]
        by_type[g["detail"]].append(dict(name=g["name"], mcag=g["slug"], county=g["county"]))
    for gid in r.by_kind["special"]:
        g = r.gov[gid]
        missing = []
        fiscal = any(r.get(gid, "FY" + y, "wa/spending-cities-and-counties/sao_spending") is not None for y in r.local_years)
        years = [("FY" if fiscal else "") + y for y in r.local_years]
        page = dict(**g, mcag=g["slug"], type=g["detail"], county_slug=slug(g["county"]) + "-county",
                    years={y: spending_year(r, gid, y, missing) for y in years},
                    same_type=[x for x in by_type[g["detail"]] if x["mcag"] != g["slug"]],
                    notes=r.notes[gid], missing=missing)
        files.write(f"districts/{page['mcag']}.json", page)


def compare(r, files, table, pages):
    school = table == "schools"
    measure = "wa/spending-schools/school_spending_per_student" if school else "wa/spending-cities-and-counties/sao_spending"
    size = "enrollment" if school else "population"
    fields = [size, "spending_per_student"] if school else [size, "per_resident", "per_resident_without_utilities"]
    categories = sorted({c for (gid, y, m), parts in r.data.items() if gid in pages and m == measure
                         for c in parts if c})
    periods = r.years("wa/spending-schools/school_spending") if school else r.local_years
    result = dict(columns=fields + categories, periods={y: r.periods[measure][y] for y in periods},
                  unit="usd_per_student" if school else "usd_per_person",
                  flags_key="flags[year][column index] lists warnings. Absent means no warning.",
                  missing="Null means no reported figure or no denominator for that period.", rows=[])
    for gid, page in pages.items():
        entry = dict(**r.ref(gid), county=page["county"], years={}, flags={})
        for year in periods:
            row = page["years"][year]
            values = [row[f] for f in fields]
            flags = {str(i): row["flags"][f] for i, f in enumerate(fields) if f in row.get("flags", {})}
            for category in categories:
                v = r.values(gid, year, measure).get(category)
                marks = r.marks(gid, year, measure, category)
                if not school:
                    marks = marks | r.marks(gid, year, "wa/about-population/population")
                    v = ratio(v, row["population"])
                if marks:
                    flags[str(len(values))] = sorted(marks)
                values.append(v)
            entry["years"][year] = values
            if flags:
                entry["flags"][year] = flags
        result["rows"].append(entry)
    files.write(f"compare/{table}.json", result)


def answers(files, db):
    summaries = []
    for path in sorted(OUT.glob("*.json")):
        raw = path.read_bytes()
        page = json.loads(raw)
        check_answer(db, page, organization)
        figures = page["figures"]
        first = PLACEHOLDER.search(page["answer"])[1]
        answer = PLACEHOLDER.sub(lambda match: figures[match[1]]["display"], page["answer"])
        main = {k: figures[first][k] for k in ("value", "unit", "display", "period", "source_id", "status")}
        summaries.append(dict(slug=page["slug"], topic=page["topic"], question=page["question"],
                              answer=answer, main_figure=main))
        files.write(f"answers/{page['slug']}.json", raw)
    if not summaries:
        raise ValueError("Build answers with python3 -m engine.answers first")
    files.write("answers.json", summaries)
    return summaries


def country(files, db):
    """Answers about the whole country with their places, the sources behind them, and the places that stand out in each state."""
    summaries = []
    out = HOMES["us"].out
    for path in sorted(out.glob("*.json")):
        page = json.loads(path.read_text(encoding="utf-8"))
        words = PLACEHOLDER.sub(lambda match: page["figures"][match[1]]["display"], page["answer"])
        summaries.append(dict(slug=page["slug"], topic=page["topic"], question=page["question"], answer=words))
        files.write(f"answers/us/{path.name}", path.read_bytes())
        for held in sorted((out / path.stem).glob("*.json")):
            files.write(f"answers/us/{path.stem}/{held.name}", held.read_bytes())
    files.write("answers/us.json", summaries)
    listed = rows(db, """SELECT s.id,s.title,s.publisher,s.url,s.retrieved AS retrieved_at,s.covers,s.leaves_out,s.updates AS update_cadence,
        (SELECT max(replace(last_period,'FY','')) FROM coverage WHERE source=s.pk) AS data_through
        FROM sources s WHERE s.id LIKE 'us/%' ORDER BY s.id""")
    for source in listed:
        source["measures"] = rows(db, """SELECT m.id,m.label,m.definition,m.unit,m.basis FROM measures m
            JOIN sources s ON s.pk=m.source WHERE s.id=? ORDER BY m.id""", (source["id"],))
    files.write("answers/us-sources.json", listed)
    for state, held in standouts(db).items():
        files.write(f"standouts/{state}.json", held)
    return summaries


def vendor_totals(db, periods):
    """Group only the reviewed raw spellings. Compute in cents before ranking."""
    reviewed = json.loads((PLACES / "wa/payments/vendor_aliases.json").read_text())
    aliases = {}
    for record in reviewed:
        for name in record["raw_names"]:
            if name in aliases:
                raise ValueError(f"Repeated reviewed alias {name}")
            aliases[name] = record["display_name"]
    full = sorted(int(y[2:]) for y, meta in periods.items() if meta["status"] == "final")
    marks = ",".join("?" for _ in full)
    query = f"""
        SELECT v.id, v.name,
               SUM(CASE WHEN p.fiscal_year IN ({marks}) THEN ROUND(p.amount*100) END),
               SUM(CASE WHEN p.fiscal_year=? THEN ROUND(p.amount*100) END)
        FROM vendors v JOIN payment_rows p ON p.vendor_id=v.id
        GROUP BY v.id
    """
    totals = Counter()
    latest = Counter()
    raw = defaultdict(list)
    for vid, raw_name, amount, recent in db.execute(query, (*full, full[-1])):
        name = aliases.get(raw_name, raw_name)
        if amount is not None:
            totals[name] += int(amount)
        if recent is not None:
            latest[name] += int(recent)
        raw[name].append((vid, raw_name))
    by_name = {x["display_name"]: x for x in reviewed}
    for name, record in by_name.items():
        if sorted(n for _, n in raw[name]) != sorted(record["raw_names"]):
            raise ValueError(f"Alias coverage changed for {name}")
    candidates = [n for n, cents in totals.items() if cents >= 2500000]
    names = sorted((n for n in candidates if organization(n)), key=lambda n: (-totals[n], n))
    summary = json.loads((PLACES / "wa/payments/vendor_privacy.json").read_text())
    if (summary["retained"] != len(names) or
            summary["outcomes"]["organization"]["cents"] != sum(totals[n] for n in names)):
        raise ValueError("Payment search and privacy totals disagree. Regenerate the public payments together.")
    privacy = dict(**summary, reviewed=sum(n in by_name for n in names),
                   rule="Only identifiable organizations are listed. We withhold possible personal names and "
                        "uncertain entries. A missing name does not imply there were no payments.")
    reviewed_slugs = Counter(slug(n) for n in by_name)
    vendors = []
    for name in names:
        record = by_name.get(name)
        # Distinct unreviewed spellings can have the same normalized slug.
        key = slug(name)
        if not record or reviewed_slugs[key] > 1:
            key += "-" + hashlib.sha256(name.encode()).hexdigest()[:10]
        vendors.append(dict(name=name, slug=key, total=totals[name] / 100,
                            latest_full_year_amount=latest[name] / 100 if name in latest else None,
                            ids=[vid for vid, _ in raw[name]], review=record))
    return vendors, privacy, [f"FY{y}" for y in full]


def top_payments(amounts, limit=10):
    return [dict(name=name, amount=cents / 100, display=shown(cents / 100))
            for name, cents in sorted(amounts.items(), key=lambda pair: (-pair[1], pair[0]))[:limit]]


def vendor_page(db, r, vendor, full, notes):
    ids = vendor["ids"]
    review = vendor["review"] or {}
    name = vendor["name"]
    page = {k: vendor[k] for k in ("name", "slug", "total", "latest_full_year_amount")}
    page.update(reviewed=bool(review), raw_names=review.get("raw_names", [name]), notes=notes,
                full_years=full, years={}, missing=[], source_id="wa/payments")
    for field in ("kind", "description", "flag", "evidence_url"):
        page[field] = review.get(field)
    page["display"] = {k: shown(page[k]) for k in ("total", "latest_full_year_amount")}
    agencies = defaultdict(Counter)
    kinds = defaultdict(Counter)
    totals = Counter()
    query = f"""
        SELECT p.fiscal_year, a.name, k.category, k.subcategory, p.amount
        FROM payment_rows p JOIN agencies a ON a.id=p.agency_id
        JOIN payment_kinds k ON k.id=p.kind_id
        WHERE p.vendor_id IN ({','.join('?' for _ in ids)})
    """
    for fy, agency, category, subcategory, amount in db.execute(query, ids):
        year = f"FY{fy}"
        cents = round(amount * 100)
        totals[year] += cents
        for key in ([year, "full"] if year in full else [year]):
            agencies[key][agency] += cents
            kinds[key][f"{category} / {subcategory}" if subcategory else category] += cents
    if sum(totals[y] for y in full) != round(page["total"] * 100):
        raise ValueError(f"Year totals do not match {name}")
    for year, meta in sorted(r.periods["wa/payments/state_payments_total"].items()):
        value = totals[year] / 100 if year in totals else None
        if value is None:
            page["missing"].append(f"No {year} payment record")
        page["years"][year] = dict(**meta, amount=value, display=shown(value),
                                   top_agencies=top_payments(agencies[year]),
                                   top_kinds=top_payments(kinds[year]))
    page.update(top_agencies=top_payments(agencies["full"]), top_kinds=top_payments(kinds["full"]))
    return page


def search_shards(files, vendors, full):
    """Split only oversized prefixes. No ancestor shard is needed for a lookup."""
    shards = []
    columns = ["name", "total", "latest_full_year_amount", "slug"]
    meta = dict(columns=columns, full_years=full, latest_full_year=full[-1], minimum=25000,
                missing="Null means no payment row in the latest full year or no detail page.")
    def split(prefix, entries):
        if prefix:
            contents = encode(dict(**meta, rows=entries))
            if len(gzip.compress(contents, compresslevel=6, mtime=0)) <= 58000:
                shards.append(prefix)
                files.write(f"payments/search/{prefix}.json", contents)
                return
        children = defaultdict(list)
        for row in entries:
            key = slug(row[0]).replace("-", "")
            part = key[:len(prefix)+1]
            if part == prefix:
                part += "_"
            children[part].append(row)
        for part, child in sorted(children.items()):
            split(part, child)
    split("", [[v["name"], v["total"], v["latest_full_year_amount"], v["slug"] if i < 2000 else None]
               for i, v in enumerate(vendors)])
    files.write("payments/search/index.json", dict(**meta, shards=shards,
                routing="Normalize names and queries with NFKD, lowercase and retain ASCII letters and digits. "
                        "Append _ for the end of a name. Fetch only the matching prefix from shards, "
                        "as payments/search/<prefix>.json. If the query is shorter than any matching prefix, "
                        "wait for more letters. Filter normalized names by prefix in the browser."))
    return len(shards)


def payments(db, r, files):
    vendors, privacy, full = vendor_totals(db, r.periods["wa/payments/state_payments_total"])
    if len(vendors) < 2000:
        raise ValueError("Fewer than 2,000 eligible organizations")
    notes = defaultdict(list)
    for n in r.notes["wa"]:
        if n["measure_id"] == "wa/payments/state_payments_vendor":
            notes[n["category"]].append(n)
    for v in vendors[:2000]:
        page = vendor_page(db, r, v, full, notes[v["name"]])
        files.write(f"payments/{v['slug']}.json", page)
    shards = search_shards(files, vendors, full)
    return vendors, privacy, shards


def state(db, r, files, vendors):
    section = {
        "wa/budget-operating": "operating_budget", "wa/budget-capital": "capital_budget",
        "wa/budget-transportation": "transportation_budget", "wa/budget-revenue": "revenue",
        "wa/budget-outlook": "outlook", "wa/lawsuits-payouts": "lawsuits", "wa/taxes-property": "property_tax", "wa/about-population": "population",
    }
    allowed = {v["name"]: v["slug"] if i < 2000 else None for i, v in enumerate(vendors)}
    data = {key: {} for key in section.values()}
    data["payments"] = {}
    data["notes"] = [n for n in r.notes["wa"] if n["measure_id"] != "wa/payments/state_payments_vendor"
                     or n["category"] in allowed]
    data["vendor_note"] = ("Only identifiable organizations from the published top 100 are listed. "
                           "Totals include all payments in the checkbook.")
    for m, source, label, unit, basis, period, period_type, status, through, cat, value in db.execute("""
        SELECT m.id,m.source_id,m.label,m.unit,m.basis,f.period,f.period_type,f.status,
               f.data_through,f.category,f.value
        FROM figures f JOIN measures m ON m.id=f.measure_id
        WHERE f.government_id='wa' AND m.source_id LIKE 'wa/%' AND m.source_id!='wa/spending-schools'
        ORDER BY m.id, f.period, f.value DESC, f.category
    """):
        if source == "wa/payments":
            year = data["payments"].setdefault(period, dict(status=status, data_through=through or None))
            if m == "wa/payments/state_payments_total":
                year.update(total=value, display=shown(value))
                continue
            if m == "wa/payments/state_payments_vendor" and cat not in allowed:
                continue
            field = {"wa/payments/state_payments_category": "by_category", "wa/payments/state_payments_agency": "by_agency",
                     "wa/payments/state_payments_vendor": "top_vendors", "wa/payments/state_payments_subcategory": "by_subcategory",
                     "wa/payments/state_payments_agency_category": "by_agency_and_category"}[m]
            part = dict(name=cat, amount=value, display=shown(value))
            if m == "wa/payments/state_payments_vendor":
                part["slug"] = allowed[cat]
            if flags := r.marks("wa", period, m, cat):
                part["flags"] = sorted(flags)
            year.setdefault(field, []).append(part)
        else:
            # A source without a short name here is filed under its own id.
            series = data.setdefault(section.get(source, source), {}).setdefault(m, dict(label=label, basis=basis, unit=unit, periods={}))
            row = series["periods"].setdefault(period, dict(period_type=period_type, status=status,
                                                           data_through=through or None))
            text = shown(value, unit)
            if cat:
                row.setdefault("categories", []).append(dict(name=cat, value=value, display=text))
            else:
                row.update(value=value, display=text)
    files.write("state.json", data)


def sources(db, files):
    data = rows(db, "SELECT * FROM sources WHERE id LIKE 'wa/%' ORDER BY id")
    spans = {m: (first, last) for m, first, last in
             db.execute("SELECT measure_id, MIN(period), MAX(period) FROM figures GROUP BY measure_id")}
    for source in data:
        source["measures"] = rows(db, "SELECT * FROM measures WHERE source_id=? ORDER BY id", (source["id"],))
        for measure in source["measures"]:
            measure["first_period"], measure["last_period"] = spans.get(measure["id"], ("", ""))
    data.append(dict(id="wa/about-city-locations", publisher="U.S. Census Bureau", title="2024 Gazetteer Files, Washington places",
                     url=CENSUS, retrieved_at="2026-12-23", data_through="2024", update_cadence="Annual",
                     covers="Internal points of Washington's incorporated cities and towns.",
                     leaves_out="Unincorporated places and service boundaries.",
                     measures=[dict(id="wa/about-city-locations/city_point", label="City location", source_id="wa/about-city-locations",
                                    definition="Census internal latitude and longitude projected onto the county map.")]))
    files.write("sources.json", data)
    return data


def project(lat, lon):
    # Lambert conformal conic fitted to the 960 by 620 Washington county map in assets.
    a, b = map(math.radians, (47.5, 48.73))
    def t(phi):
        return math.tan(math.pi / 4 + phi / 2)
    n = math.log(math.cos(a) / math.cos(b)) / math.log(t(b) / t(a))
    f = math.cos(a) * t(a) ** n / n
    radius = f / t(math.radians(lat)) ** n
    angle = n * math.radians(lon + 120.85)
    x = 467.24570851370663 + 10135.74502327873 * radius * math.sin(angle)
    y = 9659.078153093236 - 10135.74502327873 * (f - radius * math.cos(angle))
    return round(x, 1), round(y, 1)


def gazetteer_bytes():
    raw = GAZETTEER.read_bytes()
    if hashlib.sha256(raw).hexdigest() != "b58b62d04aba3e51a86a43b4f0f1d6e9b2f3e3d81e6e60c9c2823ecde95bf472":
        raise ValueError("The 2024 Census place file changed. Recheck the map before publishing.")
    return raw


def county_map(r, files):
    data = json.loads((ASSETS / "wa-counties.json").read_text())
    for county in data["counties"]:
        county["slug"] = slug(county["name"]) + "-county"
    cities = {}
    reader = csv.DictReader(gazetteer_bytes().decode("latin1").splitlines(), delimiter="\t")
    reader.fieldnames = [k.strip() for k in reader.fieldnames]
    for row in reader:
        name, kind = row["NAME"].rsplit(" ", 1)
        if kind not in {"city", "town"}:
            continue
        key = slug(name).replace("-", "")
        if key in cities:
            raise ValueError(f"Ambiguous Census name {name}")
        cities[key] = row
    data["cities"] = []
    for gid in r.by_kind["city"]:
        g = r.gov[gid]
        row = cities.pop(slug(g["name"]).replace("-", ""))
        lat, lon = float(row["INTPTLAT"]), float(row["INTPTLONG"])
        x, y = project(lat, lon)
        data["cities"].append(dict(**r.ref(gid), county=g["county"], geoid=row["GEOID"],
                                   latitude=lat, longitude=lon, x=x, y=y))
    if cities or len(data["counties"]) != len(r.by_kind["county"]):
        raise ValueError("Map and government coverage differ")
    data.update(city_source=CENSUS, county_source="wa-counties-svg.json (supplied design asset)")
    files.write("map.json", data)


def search(r, files, summaries, vendors, national):
    index = []
    folders = {"city": "places", "county": "places", "school": "schools", "special": "districts"}
    for kind, folder in folders.items():
        for gid in r.by_kind[kind]:
            g = r.gov[gid]
            name = g["name"]
            aliases = set()
            if kind == "school":
                base = name.removesuffix(" School District")
                if base != name:
                    aliases.update([base + " Public Schools", base + " SD"])
                    if base in {"Seattle", "Spokane"}:
                        aliases.add("SPS")
                aliases.add(g["slug"])
            elif kind == "special":
                aliases.add(g["slug"])
                if gid == "wa/districts/parks-tacoma":
                    aliases.update(["Metro Parks Tacoma", "Metropolitan Park District of Tacoma"])
            elif kind == "city":
                aliases.add("City of " + name)
            if "Mount " in name or "Mt. " in name:
                aliases.add(name.replace("Mount ", "Mt ").replace("Mt. ", "Mount "))
            index.append(dict(name=name, kind=kind, path="/" + gid,
                              county=g["county"], aliases=sorted(aliases)))
    index += [dict(name=a["question"], kind="answer", path="/wa/answers/" + a["slug"],
                   aliases=[a["topic"], a["slug"].replace("-", " ")]) for a in summaries]
    index += [dict(name=a["question"], kind="answer", path="/us/answers/" + a["slug"][3:],
                   aliases=[a["topic"], a["slug"][3:].replace("-", " ")]) for a in national]
    for v in vendors[:300]:
        index.append(dict(name=v["name"], kind="vendor", path="/wa/payments/" + v["slug"],
                          aliases=(v["review"] or {}).get("raw_names", [])))
    index.append(dict(name="Washington State", kind="state", path="/wa",
                      aliases=["WSDOT", "Washington State Department of Transportation", "Transportation budget",
                               "Operating budget", "Capital budget", "State revenue", "State outlook"]))
    files.write("search.json", index)
    return len(index)


def export(root):
    files = Files(root)
    db = sqlite3.connect(f"file:{DB}?mode=ro", uri=True)
    try:
        r = Records(db)
        r.standouts = build_standouts(db)
        source_list = sources(db, files)
        summaries = answers(files, db)
        county_map(r, files)
        for kind, table in [("city", "cities"), ("county", "counties")]:
            compare(r, files, table, places(r, files, kind))
        compare(r, files, "schools", schools(r, files))
        special_districts(r, files)
        vendors, privacy, shards = payments(db, r, files)
        state(db, r, files, vendors)
        with sqlite3.connect(f"file:{US}?mode=ro", uri=True) as directory:
            national = country(files, directory)
            entries = search(r, files, summaries, vendors, national)
            for address, card in directory.execute("""
                SELECT c.id,c.json FROM cards c JOIN places p ON p.id=c.id
                WHERE p.kind IN ('state','country') OR EXISTS (
                    SELECT 1 FROM coverage WHERE place=p.pk AND own!='none')
            """):
                files.write(f"cards/{address}.json", card.encode())
        counts = dict(answers=len(summaries), national_answers=len(national), places=len(r.by_kind["city"]) + len(r.by_kind["county"]),
                      cities=len(r.by_kind["city"]), counties=len(r.by_kind["county"]),
                      schools=len(r.by_kind["school"]), districts=len(r.by_kind["special"]),
                      payments=2000, vendor_search=len(vendors), shards=shards, search=entries,
                      sources=len(source_list))
        files.finish(max(s["retrieved_at"] for s in source_list), counts, privacy)
    finally:
        db.close()


def only_country():
    if not (SITE / "manifest.json").exists():
        raise SystemExit(f"There is nothing in {SITE} to add to. Run python3 -m engine.export first.")
    for folder in ("answers/us", "standouts"):
        shutil.rmtree(SITE / folder, ignore_errors=True)
    with sqlite3.connect(f"file:{US}?mode=ro", uri=True) as db:
        found = country(Files(SITE), db)
    print(f"{len(found)} answers about the country in {SITE}")


def only_words():
    """What a change of words in the answers changes in build/site. The databases are only read."""
    kept = {name: json.loads((SITE / name).read_text(encoding="utf-8")) for name in ("manifest.json", "search.json")}
    files = Files(SITE)
    with closing(sqlite3.connect(f"file:{DB}?mode=ro", uri=True)) as db, closing(sqlite3.connect(f"file:{US}?mode=ro", uri=True)) as us:
        for folder in ("answers", "standouts"):
            shutil.rmtree(SITE / folder, ignore_errors=True)
        found = {"/wa/answers/" + a["slug"]: a["question"] for a in answers(files, db)}
        found |= {"/us/answers/" + a["slug"][3:]: a["question"] for a in country(files, us)}
    if {row["path"] for row in kept["search.json"] if row["kind"] == "answer"} != set(found):
        raise SystemExit("There is a new answer, or one is gone. That takes python3 -m engine.export.")
    files.write("search.json", [row | {"name": found[row["path"]]} if row["kind"] == "answer" else row for row in kept["search.json"]])
    others = {name: size for name, size in kept["manifest.json"]["files"].items() if name.split("/")[0] not in ("answers", "standouts")}
    files.report(kept["manifest.json"] | {"files": dict(sorted((others | files.sizes).items()))})
    print(f"{len(found)} answers in {SITE}")


def main():
    SITE.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=SITE.parent) as temp:
        staged = Path(temp) / "new"
        previous = Path(temp) / "previous"
        export(staged)
        if SITE.exists():
            SITE.rename(previous)
        try:
            staged.rename(SITE)
        except OSError:
            if previous.exists():
                previous.rename(SITE)
            raise


if __name__ == "__main__":
    {("us",): only_country, ("words",): only_words}.get(tuple(sys.argv[1:]), main)()
