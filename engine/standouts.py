"""Local comparisons for the site. Call build_standouts(db)[government_id] once per export
(cache the mapping), or run python3 -m engine.standouts for the standalone JSON.

Each comparison uses a typical year (median of three annual observations), then
gives each peer one vote. Changes compare two such windows for the same places.
The output includes the inputs, named comparison set and per-place results.
"""
from __future__ import annotations

import csv
import gzip
import json
import math
import sqlite3
from collections import Counter, defaultdict
from dataclasses import asdict, dataclass
from pathlib import Path
from statistics import median

from engine.answers import Chart, DB, Point, Series
from engine.prices import DATA, keep_up

OUT = DB.parent / "standouts"
BASIS = Path(__file__).resolve().parents[1] / "places/wa/spending-cities-and-counties/filing_basis.csv.gz"
POP = "wa/about-population/population"
ENROLL = "wa/spending-schools/school_enrollment"
K12 = "wa/spending-schools/school_enrollment_k12"
SPEND = "wa/spending-cities-and-counties/sao_spending"
REVENUE = "wa/spending-cities-and-counties/sao_revenue"
SCHOOL = "wa/spending-schools/school_spending"
RATE = "wa/taxes-property/property_tax_own_rate"
BILLED = "wa/taxes-property/property_tax_billed"
GROUPS = {"city": "cities and towns", "county": "counties", "School district": "school districts",
          "Charter school": "charter schools", "Tribal compact school": "tribal compact schools"}


@dataclass(frozen=True)
class Metric:
    topic: str
    kind: str
    measure: str
    category: str
    denominator: str
    scale: float
    unit: str
    label: str
    gap: float                  # Minimum absolute difference, in chart units
    relative: float             # Also require this fraction of the peer median
    caution: str
    change: float = 0           # Minimum difference in changes, or zero to omit
    high_only: bool = False

    def sources(self, ids):
        return sorted({ids[k] for k, _ in inputs(self)})


def local_metrics(group):
    county = group == "county"
    for topic, category, label, gap, change, caution in [
        ("roads", "Streets and roads", "street and road operations", 45, 60,
         "Road construction is separate." if not county else
         "The count includes city residents even where cities maintain their own roads."),
        ("police", "Police and sheriff", "policing", 80, 100,
         "Contracts and the area served can differ, so this cannot tell you how many officers patrol nearby."),
        ("parks", "Parks", "parks", 35, 45,
         "A separate park district can also pay for parks."),
        ("courts", "Courts and jail", "courts and jails", 42, 60,
         "A jail can house people from other places."),
        ("planning", "Planning and economic development", "planning and economic development", 45, 60,
         "The accounts combine planning with economic development."),
        # Leave out "General government". Filers move costs in and out of it, so its
        # changes and gaps mostly show bookkeeping. Seattle's rise of 214% is one case.
        ("recreation", "Recreation, culture and education", "recreation, culture and education", 55, 0,
         "The accounts group these activities together and list parks separately."),
        ("housing", "Housing and community services", "housing and community services", 65, 0,
         "This combines several services and leaves out separate housing authorities."),
    ]:
        yield Metric(topic, "service", SPEND, category, POP, 1, "usd_per_person", label,
                     gap, .35, caution, change, topic in {"courts", "recreation", "housing"})
    for topic, category, label, gap, change, caution in [
        ("fines", "Fines and penalties", "fines and penalties", 20, 0,
         "This includes more than traffic tickets, and people from outside the area can pay fines too."),
        ("sales", "Sales and use tax", "sales and use tax", 105, 110,
         "Visitors and businesses also pay this tax."),
        ("property", "Property tax", "property tax", 75, 100,
         "This leaves out property taxes collected by other governments."),
        ("permits", "Licenses and permits", "licenses and permits", 45, 0,
         "Construction can change how much comes in even if fees stay the same."),
        ("excise", "Real estate excise tax", "tax on real estate sales", 45, 0,
         "The amount depends on both the prices and the number of sales."),
        ("state", "Shared state revenue", "shared state revenue", 55, 0,
         "This line leaves out state grants."),
        ("rent", "Rents and leases", "rents and leases", 50, 0,
         "The filing does not identify individual properties or tenants."),
    ]:
        yield Metric(topic, "receipts", REVENUE, category, POP, 1, "usd_per_person", label,
                     gap, .4, caution, change, topic not in {"sales", "property"})
    yield Metric("tax_mix", "tax_mix", REVENUE, "Sales and use tax", "Property tax", 100, "percent",
                 "sales and use taxes", 15, 0, "These are just two tax sources, and shoppers can live elsewhere.")
    yield Metric("balance", "coverage", "wa/spending-cities-and-counties/sao_general_coverage", "", "", 3.65, "count",
                 "days of general fund costs", 65, .4,
                 "Costs include debt payments and transfers, and some money may be set aside.", 75)
    yield Metric("debt", "debt", "wa/spending-cities-and-counties/sao_debt_load", "", "", 1, "percent",
                 "debt payments", 4, .5, "This leaves out business funds such as utilities.", high_only=True)
    yield Metric("base", "tax_base", "wa/taxes-property/assessed_value", "", POP, 1, "usd_per_person",
                 "taxable property", 55000, .47,
                 "Business property counts too, so this says little about the price of a typical home.", 60000)
    yield Metric("property", "levy", "wa/taxes-property/property_tax_own_levy", "", POP, 1, "usd_per_person",
                 "property tax billed", 85, .35,
                 "This includes business property and the county road levy outside cities." if county else
                 "Businesses also pay, and other governments set their own levies.", 70)
    if county:
        yield Metric("all_levies", "county_bill", BILLED, "", POP, 1, "usd_per_person",
                     "property tax across all districts", 400, .22,
                     "These are bills for all taxable property, including businesses.", 300)
        yield Metric("all_rate", "all_rates", "wa/taxes-property/property_tax_average_rate", "", "", 1,
                     "usd_per_1000_av", "combined property tax rate", 1.2, .14,
                     "The average includes schools and other districts, and each address has its own mix.", 1.1)
        yield Metric("road_levy", "road_levy", "wa/taxes-property/property_tax_own_levy", "County roads, unincorporated areas only",
                     "wa/about-population/population_unincorporated", 1, "usd_per_person", "road levy", 40, .20,
                     "Only property outside cities pays this levy, including business property.")
        yield Metric("health", "service", SPEND, "Health and hospitals", POP, 1, "usd_per_person",
                     "health and hospitals", 60, .6, "Hospital districts can also provide care.", high_only=True)
        for category, label, gap in [
            ("County roads", "county roads", 4), ("Local school districts", "local school districts", 6),
            ("Fire protection", "fire protection", 4), ("Hospital districts", "hospital districts", 3),
            ("Cities and towns", "cities and towns", 4), ("County government", "county government", 4),
            ("Libraries", "libraries", 2.5), ("State schools", "the state school levy", 5),
        ]:
            yield Metric("bill", "tax_recipients", BILLED, category, BILLED, 100, "percent",
                         label, gap, .28, "Only properties outside cities pay the road levy." if category == "County roads"
                         else "These are amounts billed across the county, and the mix varies by address.", 3)


def school_metrics():
    for topic, category, label, gap, relative, change, caution in [
        ("total", "", "running schools", 2000, .11, 1800,
         "The general fund leaves out construction, bond payments and bus purchases."),
        ("teaching", "Teaching", "teaching", 1400, .16, 1400,
         "This includes extracurricular activities and payments to other districts."),
        ("transport", "Student transportation", "student transportation", 260, .38, 350,
         "This excludes buying buses and counts all students, including those who never ride."),
        ("food", "Food service", "food service", 240, .38, 300,
         "This divides by all students, regardless of how many ate school meals."),
        ("office", "Central administration", "central administration", 380, .33, 450,
         "The board and central offices count here, while principals have a separate line."),
        ("support", "Student and teacher support", "student and teacher support", 420, .18, 430,
         "This combines counseling, libraries, health, training and other support."),
        ("building", "Building upkeep and utilities", "building upkeep and utilities", 380, .25, 400,
         "This covers operating costs and leaves out construction."),
        ("principals", "Principals and program supervision", "principals and program supervision", 260, .24, 300,
         "This combines school leadership and program oversight."),
    ]:
        yield Metric(topic, "operations" if not category else "activity", SCHOOL, category, ENROLL,
                     1, "usd_per_student", label, gap, relative, caution, change)
    for topic, category, label, gap, caution in [
        ("contracts", "Purchased services", "purchased services", 6,
         "That includes contractors, insurance, utilities and rent."),
        ("supplies", "Supplies and materials", "supplies and materials", 3,
         "Equipment and other capital purchases have a separate line."),
        ("salaries", "Salaries of teachers, principals and other certificated staff",
         "salaries for teachers and other certificated staff", 6,
         "This includes principals and counselors but leaves out employee benefits."),
    ]:
        yield Metric(topic, "purchases", "wa/spending-schools/school_spending_by_type", category, SCHOOL, 100,
                     "percent", label, gap, .15, caution)
    for topic, category, label, gap, caution in [
        ("state", "State", "the state", 8, "This includes both general and special purpose state funding."),
        ("local", "Local property taxes and other local taxes", "local taxes", 5,
         "Taxes for buildings and bonds go to other funds."),
        ("federal", "Federal", "federal funds", 5,
         "A temporary grant can raise the federal share."),
    ]:
        yield Metric(topic, "school_funding", "wa/spending-schools/school_revenue", category, "wa/spending-schools/school_revenue",
                     100, "percent", label, gap, .1, caution)
    for topic, category, label, gap in [
        ("teachers", "Teachers", "teaching positions", 8), ("staff", "", "staff positions", 16),
        ("aides", "Support staff, including aides, drivers and cooks", "support staff positions", 6),
        ("professional", "Other professional staff, including counselors and nurses",
         "other professional positions", 4),
    ]:
        caution = {"teachers": "This is a staffing ratio, not a class size.",
                   "aides": "This includes aides, drivers and cooks.",
                   "professional": "These include counselors and nurses and exclude teachers and administrators.",
                   "staff": "Part-time jobs count as fractions."}[topic]
        yield Metric(topic, "staffing", "wa/spending-schools/school_staff", category, ENROLL, 1000, "count",
                     label, gap, .16, caution)
    for topic, category, label, gap in [
        ("state", "State", "state funding", 2000),
        ("local", "Local property taxes and other local taxes", "local tax revenue", 750),
        ("federal", "Federal", "federal funding", 650),
    ]:
        yield Metric(topic, "aid", "wa/spending-schools/school_revenue", category, ENROLL, 1, "usd_per_student",
                     label, gap, .22, "This counts only money going into the general fund.", gap)
    yield Metric("teaching", "teaching_share", SCHOOL, "Teaching", SCHOOL, 100, "percent", "teaching", 4, 0,
                 "Teaching includes extracurricular activities and payments to other districts.", 3.5)
    yield Metric("balance", "school_balance", "wa/spending-schools/school_fund_balance", "", SCHOOL, 365,
                 "count", "days of general fund spending", 24, .45,
                 "Some of the year-end balance is restricted or already set aside.", 28)
    yield Metric("enrollment", "enrollment", K12, "", "", 1, "count", "K-12 enrollment", 0, 0,
                 "The count includes alternative programs and excludes Running Start.", 10)


def metrics(group):
    if group in ("city", "county"):
        yield from local_metrics(group)
    else:
        yield from school_metrics()
    if group in ("city", "county", "School district"):
        note = {"city": "It leaves out school, county and special district taxes.",
                "county": "This leaves out the road levy, which applies only outside cities, and other governments’ taxes.",
                "School district": "This includes any bonds and building levies and leaves out the state school tax."}
        yield Metric("rate", "levy_rate", RATE, "", "", 1, "usd_per_1000_av", "property tax rate",
                     .6 if group == "School district" else .38, .24, note[group], .7 if group == "School district" else .4)
    if group == "School district":
        for category, label in [("Enrichment levy", "enrichment levy"), ("Bonds", "bond levy"),
                                ("Building, technology and bus levy", "building, technology and bus levy")]:
            yield Metric("component", "school_levy", RATE, category, "", 1, "usd_per_1000_av",
                         label, .46, .35, "This is one part of the local school tax and leaves out the state levy.")


def period(year, school):
    return f"{year}-{(year + 1) % 100:02}" if school else str(year)


def window(years):
    return f"{years[0]} to {years[-1]}"


def inputs(m):
    if m.kind == "tax_mix":
        return [(REVENUE, m.category), (REVENUE, m.denominator)]
    return [(m.measure, m.category)] + ([(m.denominator, "")] if m.denominator else [])


def annual(data, m, year):
    parts = [data.get((key, cat, year)) for key, cat in inputs(m)]
    if any(v is None or v <= 0 for v in parts):
        return None
    denominator = parts[1] if len(parts) > 1 else 1
    if m.kind == "tax_mix":
        denominator = sum(parts)
    v = m.scale * parts[0] / denominator
    if m.unit == "percent" and v > 100:
        return None
    return v


@dataclass(frozen=True)
class Result:
    current: float
    before: float | None = None
    enrollment: bool = False

    @property
    def value(self):
        if self.before is None:
            return self.current
        if self.enrollment:
            return (self.current / self.before - 1) * 100
        return self.current - self.before


def observation(data, basis, m, years):
    values = [annual(data, m, year) for year in years]
    if None in values:
        return None
    if m.measure.startswith("wa/spending-cities-and-counties/") and (not basis.get(years[-1]) or len({basis.get(y) for y in years}) != 1):
        return None
    if m.kind == "staffing" and min(data[ENROLL, "", y] for y in years) < 100:
        return None
    recent = median(values[-3:])
    if len(years) == 3:
        if m.kind in ("activity", "service", "receipts") and max(values) > 4 * min(values):
            return None
        return Result(recent)
    # The automated break detector has a million-dollar floor. Guard smaller
    # lines and unflagged moves between accounts as well.
    if any(max(a, b) > 2.5 * min(a, b) for a, b in zip(values, values[1:])):
        return None
    if m.measure == K12 and min(values) < 50:
        return None
    return Result(recent, median(values[:3]), m.measure == K12)


def load(db):
    groups = defaultdict(dict)
    for gid, name, kind, detail in db.execute("""
        SELECT id,name,kind,detail FROM governments
        WHERE kind IN ('city','county','school') ORDER BY id
    """):
        groups[detail or kind][gid] = name
    sources = dict(db.execute("SELECT id,source_id FROM measures"))
    data = defaultdict(dict)
    blocked = {(g, m, c, y) for g, m, c, y in db.execute("""
        SELECT government_id,measure_id,category,period FROM notes
        WHERE kind IN ('likely_error','series_break')
    """)}
    used = sorted({k for group in groups for m in metrics(group) for k, _ in inputs(m)})
    for g, m, c, y, v in db.execute(f"""
        SELECT government_id,measure_id,category,period,value FROM figures
        JOIN governments ON government_id=id WHERE kind IN ('city','county','school')
        AND status='final' AND measure_id IN ({','.join('?' for _ in used)})
    """, used):
        if (g, m, c, y) not in blocked and (g, m, "", y) not in blocked:
            data[g][m, c, y] = v
    # The Auditor's cash and accrual indicators use different definitions.
    basis = defaultdict(dict)
    with gzip.open(BASIS, "rt") as f:
        for r in csv.DictReader(f):
            basis[r["government_id"]][r["period"]] = r["filing_basis"]
    return groups, sources, data, basis


def size_groups(names, data, group, year):
    school = group not in ("city", "county")
    sizes = {g: data[g].get((ENROLL if school else POP, "", year)) for g in names}
    sizes = {g: n for g, n in sizes.items() if n and n > 0}
    pools = {}
    for g, size in sizes.items():
        near = sorted((max(size/n, n/size), other) for other, n in sizes.items() if other != g)
        pool = [other for distance, other in near if distance <= 2][:12]
        large = not pool and size == max(sizes.values()) and group in ("city", "county")
        if large:
            pool = [other for distance, other in near if distance <= 4][:3]
        twin = None
        base = data[g].get(("wa/taxes-property/assessed_value", "", year[:4]))
        for distance, other in near:
            if distance > 1.1:
                break
            other_base = data[other].get(("wa/taxes-property/assessed_value", "", year[:4]))
            if base and other_base and .7 <= (base/size)/(other_base/sizes[other]) <= 1/.7:
                twin = other
                break
        pools[g] = (pool, large, twin)
    return sizes, pools


def magnitude(v, unit):
    if unit == "usd_per_1000_av":
        return f"${v:,.2f}"
    if unit.startswith("usd"):
        return f"${v:,.0f}" if v >= 10 else f"${v:,.2f}"
    if unit == "percent":
        return f"{v:.1f}%"
    return f"{v:,.0f}"


def movement(value, unit):
    if abs(value) < .5 and unit != "usd_per_1000_av":
        return "changed by less than " + magnitude(1, unit)
    return ("rose " if value > 0 else "fell ") + magnitude(abs(value), unit)


def upper(label):
    return label[0].upper() + label[1:]


def text_for(m, name, own, other, group, years, twin):
    label = m.label
    unit = "percent" if own.enrollment else m.unit
    a, b = magnitude(abs(own.value), unit), magnitude(abs(other), unit)
    gap = magnitude(abs(own.value - other), unit)
    direction = "more" if own.value > other else "less"
    recent = window(years[-3:])
    if own.before is not None:
        if own.enrollment:
            subject = "K-12 enrollment"
        elif unit == "count":
            subject = "General fund coverage"
        elif m.kind == "tax_recipients":
            subject = "Share of property tax billed for " + label
        elif m.kind == "teaching_share":
            subject = "Teaching’s share of general fund spending"
        elif unit == "usd_per_1000_av":
            subject = upper(label) + " per $1,000 of assessed value"
        elif m.kind == "aid":
            subject = upper(label) + " per student"
        elif m.kind in ("levy", "receipts", "county_bill"):
            subject = upper(label) + (" revenue" if m.kind == "receipts" else "") + " per resident"
        elif m.kind == "tax_base":
            subject = "Taxable value per resident"
        else:
            person = "student" if unit == "usd_per_student" else "resident"
            subject = f"Spending on {label} per {person}"
        days = " days" if unit == "count" else ""
        headline = f"{subject} {movement(own.value, unit)}{days}"
        if m.unit == "percent":
            headline = headline.replace("%", " percentage points")
            b = b.replace("%", " percentage points")
        change = f"{'an increase' if other > 0 else 'a decrease'} of {b}{days}"
        if abs(other) < .5 and unit != "usd_per_1000_av":
            amount = "one percentage point" if m.unit == "percent" else magnitude(1, unit) + (" day" if days else "")
            change = f"less than {amount} in either direction"
        context = (f"Comparing {window(years[:3])} with {recent}, the median change among {group} "
                   f"was {change}.")
        if unit in ("usd_per_student", "usd_per_person"):
            context += " These dollars are not adjusted for inflation."
        elif unit == "usd_per_1000_av":
            context += " The tax bill also depends on assessed value."
        else:
            context += " " + m.caution
        return headline, context, subject
    if m.kind in ("service", "activity", "operations", "receipts"):
        person = "student" if unit == "usd_per_student" else "resident"
        subject = f"{label} per {person}"
        verb = "took in" if m.kind == "receipts" else "spent"
        prep = "from" if m.kind == "receipts" else "on"
        if twin:
            headline = f"{name} {verb} {gap} {direction} per {person} {prep} {label} than {twin}"
        elif own.value >= 2 * other:
            headline = f"{upper(label)} brought in {a} per {person}" if m.kind == "receipts" else (
                f"{name} spent {a} per {person} on {label}")
        elif own.value < other / 2:
            headline = f"{'Revenue from' if m.kind == 'receipts' else 'Spending on'} {subject} came to {a}, under half the peer median"
        else:
            headline = f"{name} {verb} {gap} {direction} per {person} {prep} {label} than the peer median"
    elif m.kind == "aid":
        headline = f"{upper(label)} came to {a} per student"
        subject = f"{label} per student"
    elif m.kind == "levy":
        headline = f"{name} set a property tax levy of {a} per resident"
        subject = "Own property tax billed per resident"
    elif m.kind == "county_bill":
        headline = f"All property tax bills in {name} added up to {a} per resident"
        subject = "Total property tax billed per resident"
    elif m.kind == "road_levy":
        headline = f"The road levy came to {a} per resident outside cities"
        subject = "County road levy per resident outside cities"
    elif m.kind == "all_rates":
        headline = f"Property taxes across {name} averaged {a} per $1,000 of assessed value"
        subject = "Average combined rate per $1,000 of assessed value"
    elif m.kind == "school_levy":
        headline = f"The {label} came to {a} per $1,000 of assessed value"
        subject = f"{upper(label)} per $1,000 of assessed value"
    elif m.kind == "tax_mix":
        headline = f"Of two major taxes, sales and use tax brought in {a} and property tax the rest"
        subject = "Sales and use tax share of the two taxes"
    elif m.kind == "tax_recipients":
        headline = f"{upper(label)} accounted for {a} of property tax billed countywide"
        subject = f"Share of property tax billed for {label}"
    elif m.kind == "debt":
        headline = f"Debt payments took {a} of governmental fund revenue"
        subject = "Debt payments as a share of revenue"
    elif m.kind == "tax_base":
        headline = f"{name} had {a} in taxable property per resident"
        subject = "Assessed value per resident"
    elif m.kind == "levy_rate":
        headline = f"{name} levied {a} per $1,000 of assessed value"
        subject = "Own property tax per $1,000 of assessed value"
    elif m.kind in ("school_balance", "coverage"):
        headline = f"The year-end balance equaled {a} {label}"
        subject = upper(label)
        a, b = a + " days", b + " days"
    elif m.kind == "staffing":
        headline = f"{name} reported {a} {label} per 1,000 students"
        subject = f"Full-time equivalent {label} per 1,000 students"
    elif m.kind == "school_funding":
        headline = f"{upper(label)} supplied {a} of general fund revenue"
        subject = "Share of revenue from " + label
    else:
        headline = f"{upper(label)} accounted for {a} of general fund spending"
        subject = "Share of spending on " + label
    if twin:
        context = f"In {recent}, the typical annual figures were {a} here and {b} in {twin}."
    elif 2 * other <= own.value < 10 * other:
        context = f"That was {own.value / other:.1f} times the median of {b} for {group} in {recent}."
    elif "peer median" in headline and "under half" not in headline:
        context = f"In {recent}, the typical figure was {a} here and the median for {group} was {b}."
    elif m.kind in ("levy_rate", "school_levy", "all_rates"):
        context = f"Over {recent}, the middle rate among {group} was {b}."
    elif m.kind == "staffing":
        context = f"The median was {b} per 1,000 students among {group} in {recent}."
    elif m.kind in ("purchases", "school_funding", "tax_recipients", "tax_mix", "teaching_share"):
        context = f"Among {group}, the median share was {b} in {recent}."
    else:
        context = f"The median for {group} was {b} in {recent}."
    return headline, f"{context} {m.caution}", upper(subject)


@dataclass
class Candidate:
    score: float
    kind: str
    metric: Metric
    years: list
    peers: list
    large: bool
    sizes: dict
    observations: dict


def candidates(group, names, data, basis):
    result = defaultdict(list)
    school = group not in ("city", "county")
    size_years = {}
    for m in metrics(group):
        academic = school and m.measure != RATE
        end = max((int(y[:4]) for g in names for k, c, y in data[g] if k == m.measure and c == m.category), default=None)
        if end is None:
            continue
        # Use an older window only for a missing filing, never to work around
        # an inconvenient gap, note or unreported category.
        anchor = ENROLL if academic else POP if m.measure.startswith("wa/spending-cities-and-counties/") else m.measure
        by_year = defaultdict(list)
        for g in names:
            for last in range(end, end - 3, -1):
                y = period(last, academic)
                if ((anchor, "", y) in data[g] and
                        (anchor != POP or (REVENUE, "", y) in data[g])):
                    by_year[last].append(g)
                    break
        for last, subjects in by_year.items():
            size_year = period(last, school)
            if size_year not in size_years:
                size_years[size_year] = size_groups(names, data, group, size_year)
            sizes, pools = size_years[size_year]
            for trend in (False, True):
                if (trend and not m.change) or (not trend and m.measure == K12):
                    continue
                start = (2016 if m.measure == K12 else 2015) if trend else last - 2
                years = [period(y, academic) for y in range(start, last + 1)]
                if trend and len(years) < 7:
                    continue
                obs = {g: r for g in sizes if (r := observation(data[g], basis[g], m, years))}
                for g in subjects:
                    if g not in obs:
                        continue
                    pool, large, twin = pools[g]
                    peers = [p for p in pool if p in obs and
                             (m.kind not in ("coverage", "debt") or basis[p].get(years[-1]) == basis[g].get(years[-1]))]
                    own = obs[g].value
                    if len(peers) >= max(2, math.ceil(len(pool) / 2)):
                        mid = median(obs[p].value for p in peers)
                        gap = abs(own - mid)
                        threshold = m.change if trend else max(m.gap, mid * m.relative)
                        same_side = sum((obs[p].value - own) * (mid - own) > 0 for p in peers)
                        enough = gap >= threshold and same_side * 3 >= len(peers) * 2
                        if m.kind in ("service", "activity") and min(own, mid) < .18 * m.gap and not trend:
                            enough = False
                        if trend:
                            enough &= abs(own) >= .65 * m.change
                        if m.high_only:
                            enough &= own > mid
                        if enough:
                            kind = m.kind
                            if trend and m.measure != K12:
                                kind = {"school_balance": "balance_change", "coverage": "balance_change",
                                        "tax_base": "tax_base_change", "levy_rate": "rate_change",
                                        "all_rates": "rate_change", "levy": "levy_change", "county_bill": "levy_change",
                                        "tax_recipients": "bill_change", "teaching_share": "teaching_change"}.get(
                                    m.kind, "revenue_change" if m.measure in (REVENUE, "wa/spending-schools/school_revenue") else "spending_change")
                            score = math.log2(gap / threshold + 1) + same_side / len(peers)
                            if len(peers) < 4:
                                score -= .35
                            if m.kind == "tax_recipients":
                                score += .6
                            result[g].append(Candidate(score, kind, m, years, peers, large, sizes, obs))
                    if trend or twin not in peers or m.kind not in ("service", "activity", "receipts"):
                        continue
                    peer = obs[twin].value
                    gap = abs(own - peer)
                    if (gap >= 1.5 * m.gap and min(own, peer) >= .35 * m.gap and
                            1.65 <= max(own, peer)/min(own, peer) <= 8 and not m.high_only):
                        score = 1 + math.log2(1 + gap / max(m.gap, .65 * peer))
                        result[g].append(Candidate(score, "twin", m, years, [twin], False, sizes, obs))
    return result


def render(g, group, names, ids, choice, data):
    m, years, peers = choice.metric, choice.years, choice.peers
    size_year = period(int(years[-1][:4]), group not in ("city", "county"))
    obs, sizes = choice.observations, choice.sizes
    own = obs[g]
    mid = median(obs[p].value for p in peers)
    twin = names[peers[0]] if choice.kind == "twin" else None
    noun = "students" if group not in ("city", "county") else "residents"
    size_text = "enrollment" if noun == "students" else "wa/about-population/population"
    if twin:
        comparison = f"1 match by {size_text}, {twin}"
    elif choice.large:
        comparison = f"{len(peers)} smaller {('cities' if group == 'city' else 'counties')} ({', '.join(names[p] for p in peers)})"
    else:
        comparison = f"{len(peers)} {GROUPS[group]} with similar {size_text}"
    headline, context, title = text_for(m, names[g], own, mid, comparison, years, twin)
    sources = m.sources(ids)
    if twin:
        sources = sorted(set(sources + [ids["wa/taxes-property/assessed_value"]]))
    size_measure = ENROLL if noun == "students" else POP
    label = names[g].removesuffix(" School District")
    unit = "percent" if own.enrollment else m.unit
    points = [Point(label, own.value, highlight=True), Point(twin or "Peer median", mid)]
    points.sort(key=lambda p: -p.value)
    note = (f"Median of three annual figures, {window(years[-3:])}. " if own.before is None else
            f"Change between three-year medians. {m.caution} ")
    if twin:
        note += (f"Closest by {size_year} {size_text} among those with similar taxable value per "
                 f"{'student' if noun == 'students' else 'resident'} ({size_year[:4]} assessments). ")
    else:
        note += (f"The comparison covers {GROUPS[group]} with positive figures each year and "
                 f"{min(sizes[p] for p in peers):,.0f} to {max(sizes[p] for p in peers):,.0f} {noun} in {size_year}. ")
    if m.kind in ("coverage", "debt"):
        note += "The comparison uses the same accounting method. "
    if m.kind == "tax_mix":
        note += "Sales and use tax divided by sales, use and property tax combined. "
    if m.kind == "staffing":
        note += "October full-time equivalents per 1,000 students in the year's finance count. "
    if m.kind == "service":
        note += "Operating spending only. Capital purchases and separate districts are outside this line. "
    if m.kind in ("activity", "operations"):
        note += "General fund only. "
    if noun == "students" and m.measure != K12:
        note += "Enrollment uses the state's full finance count. "
    if min(sizes[p] for p in [g, *peers]) < 500:
        note += "With small numbers, a single project or job can move the figures. "
    if own.before is None:
        chart = Chart("bars", title, unit, [Series(title, points)], sources, note.strip())
    else:
        # The median change is calculated within each peer first. It need
        # not equal the change in the middle line on this chart.
        series = [Series(label, [Point(y, annual(data[g], m, y)) for y in years]),
                  Series("Peer median", [Point(y, median(annual(data[p], m, y) for p in peers)) for y in years])]
        note += "The chart shows annual values. The text compares each place's change before taking the median."
        chart = Chart("lines", title, m.unit, series, sources, note)
        if m.unit == "percent":
            unit = "percentage_points"

    def member(p):
        result = dict(id=p, name=names[p], size=sizes[p], **asdict(obs[p]), value=obs[p].value)
        if twin:
            result["wa/taxes-property/assessed_value"] = data[p]["wa/taxes-property/assessed_value", "", size_year[:4]]
        return result
    return dict(type=choice.kind, topic=m.topic, headline=headline, context=context,
                figures=dict(local=member(g), comparison=mid, unit=unit, periods=years,
                             inputs=[dict(measure_id=k, category=c, source_id=ids[k]) for k, c in inputs(m)],
                             scale=m.scale, source_ids=sources, status="final"),
                comparison=dict(name=comparison, count=len(peers), members=[member(p) for p in peers],
                                size_period=size_year, size_measure=size_measure, size_source_id=ids[size_measure]),
                chart=asdict(chart))


def prices(db):
    blocked = {p for p, in db.execute("""
        SELECT period FROM notes WHERE government_id='wa' AND measure_id='wa/about-income-and-inflation/cpi_us'
        AND kind IN ('likely_error','series_break')
    """)}
    with gzip.open(DATA, "rt") as stream:
        return {r["period"]: float(r["value"]) for r in csv.DictReader(stream)
                if r["measure"] == "cpi_us" and r["status"] == "final" and r["period"] not in blocked}


def dollars(v):
    if v >= 1e6:
        return f"${v/1e6:,.1f} million"
    return f"${v:,.0f}"


def growth(g, name, group, data, basis, ids, index):
    school = group not in ("city", "county")
    measure, denom = (SCHOOL, ENROLL) if school else (SPEND, POP)
    size = "enrollment" if school else "wa/about-population/population"
    dates = [int(y[:4]) for k,c,y in data if k == measure and c == ""]
    if not dates:
        return None
    eligible = []
    for m in metrics(group):
        if m.measure != measure or m.denominator != denom:
            continue
        records = []
        runs = []
        for year in range(max(dates), min(dates)-1, -1):
            y = period(year, school)
            cpi = index.get(y)
            amount = data.get((measure, m.category, y))
            count = data.get((denom, "", y))
            usable = cpi and amount and amount > 0 and count and count > 0 and (school or basis.get(y))
            if records and (not usable or (not school and basis.get(y) != basis.get(records[-1][0]))):
                runs.append(records)
                records = []
            if not usable:
                continue
            records.append((y, amount, count, cpi))
        records = next((run for run in [*runs, records] if len(run) >= 3 or
                        (school and len(run) == 2 and run[0][0] == "2024-25"
                         and data.get((measure, m.category, "2025-26"), 0) > 0)), None)
        if not records:
            continue
        records.reverse()
        years, amounts, counts, cpis = zip(*records)
        if any(max(a,b) > (3.5 if not school and max(counts) < 1000 else 2.5) * min(a,b)
               for a,b in zip(amounts, amounts[1:])):
            continue
        baseline = [keep_up(amounts[0], years[0], y, counts[0], n) for y,n in zip(years,counts)]
        gaps = [a - b for a, b in zip(amounts, baseline)]
        # Prefer sustained, large dollar differences to huge percentages on a
        # small base. Do not let a single high last year win the selection.
        recent = median(gaps[-3:])
        steady = min(recent, gaps[-1]) if recent > 0 and gaps[-1] > 0 else 0
        stable_base = max(amounts[-1] / baseline[-1], baseline[-1] / amounts[-1]) <= 4
        score = (years[-1], len(years) >= 5, stable_base, amounts[-1] > amounts[0], bool(m.category),
                 bool(steady), len(years),
                 steady if steady else amounts[-1] - amounts[0])
        eligible.append((score, m, years, amounts, counts, cpis, baseline))
    if not eligible:
        return None
    _, m, years, amounts, counts, cpis, baseline = max(eligible, key=lambda item: item[0])
    actual = 100 * (amounts[-1] / amounts[0] - 1)
    pace = 100 * (baseline[-1] / baseline[0] - 1)
    delta = amounts[-1] - baseline[-1]
    span = f"from {years[0]} to {years[-1]}"
    crowd = f"{size} {'growth' if counts[-1] >= counts[0] else 'change'}"
    peak = amounts.index(max(amounts))
    if amounts[peak] > 1.25 * amounts[-1] and peak not in (0, len(years)-1):
        headline = f"Spending on {m.label} peaked at {dollars(amounts[peak])} in {years[peak]}"
    elif abs(actual - pace) < 3:
        headline = f"Spending on {m.label} roughly tracked inflation and {crowd} {span}"
    elif abs(actual) > 300 or min(counts) < 500:
        headline = f"Spending on {m.label} went from {dollars(amounts[0])} to {dollars(amounts[-1])}"
    elif m.topic == "teaching" and counts[-1] < .94 * counts[0]:
        headline = f"Teaching costs {movement(actual, 'percent')} as the school finance count fell {100*(1-counts[-1]/counts[0]):.1f}%"
    elif actual > 0 and delta < 0:
        headline = f"Spending on {m.label} rose {actual:.1f}% but fell short of the pace of inflation and {crowd}"
    elif actual > 0 and actual > 2 * pace > 0:
        headline = f"Spending on {m.label} grew {actual:.1f}%, more than twice the pace of inflation and {crowd} combined"
    elif delta > 0 and actual > pace > 0:
        headline = f"Spending on {m.label} rose {actual:.1f}%, against {pace:.1f}% for inflation and {crowd} together"
    else:
        headline = f"Spending on {m.label} {movement(actual, 'percent')} {span}"
    comparison = f"Inflation and {crowd}"
    if "peaked" in headline:
        context = (f"By {years[-1]} it was down to {dollars(amounts[-1])}, {dollars(abs(delta))} "
                   f"{'above' if delta >= 0 else 'below'} the {dollars(baseline[-1])} needed to keep pace with "
                   f"inflation and {crowd} since {years[0]}.")
    elif min(counts) < 500 or abs(actual) > 300:
        context = (f"At the {years[0]} pace adjusted for inflation and {crowd}, spending in {years[-1]} "
                   f"would have been {dollars(baseline[-1])}, {dollars(abs(delta))} "
                   f"{'less' if delta >= 0 else 'more'} than reported.")
    elif crowd in headline:
        context = (f"From {years[0]} to {years[-1]}, spending went from {dollars(amounts[0])} to "
                   f"{dollars(amounts[-1])}, {dollars(abs(delta))} {'above' if delta >= 0 else 'below'} "
                   f"the {dollars(baseline[-1])} needed to keep pace.")
    else:
        context = (f"In {years[-1]}, spending was {dollars(amounts[-1])}, {dollars(abs(delta))} "
                   f"{'above' if delta >= 0 else 'below'} the {dollars(baseline[-1])} needed to keep up "
                   f"with inflation and {crowd} since {years[0]}.")
    context += " " + m.caution
    note = (f"Starting with {dollars(amounts[0])} in {years[0]}, the second line follows national inflation "
            f"and local {size}. " + ("Enrollment uses the state's full finance count."
                                    if school else "This excludes capital purchases and separate districts."))
    note += " The cost of providing services can rise faster or slower than inflation."
    if int(years[-1][:4]) < max(dates) - int(school):
        note += " More recent filings do not form a continuous, comparable series."
    reported = [Point(y, v) for y, v in zip(years, amounts)]
    if school and years[-1] == "2024-25" and "2025-26" not in index:
        latest = data.get((measure, m.category, "2025-26"))
        if latest and latest > 0:
            reported.append(Point("2025-26", latest))
            note += " The inflation comparison stops in 2024-25 because the October 2025 index is missing."
    if min(counts) < 500 or len(years) < 5:
        note += " One project or staffing change can move a short series or a small budget."
    sources = sorted(set(m.sources(ids) + ["wa/about-income-and-inflation"]))
    chart = Chart("lines", f"Spending on {m.label}", "usd", [
        Series("Reported spending", reported),
        Series(comparison, [Point(y, v) for y, v in zip(years, baseline)])
    ], sources, note)
    # A police outcome belongs alongside these years only after the source
    # supplies comparable reporting coverage and notes for the same area.
    return dict(type="growth", topic=m.topic, headline=headline, context=context, chart=asdict(chart),
                figures=dict(periods=list(years), unit="usd", status="final", source_ids=sources,
                             inputs=[dict(measure_id=k, category=c, source_id=ids[k]) for k,c in inputs(m)],
                             size=list(counts), cpi=list(cpis), growth_percent=actual,
                             keep_up_percent=pace, difference=delta,
                             price_measure="wa/about-income-and-inflation/cpi_us", price_url="https://downloadt.bls.gov/pub/time.series/cu/cu.data.1.AllItems"),
                comparison=dict(name=f"{name} at {years[0]} spending per {'student' if school else 'resident'}, adjusted for inflation",
                                count=1, members=[dict(id=g, name=name, period=years[0])], size_measure=denom))


def build_standouts(db):
    """Return a JSON-ready list for every government ID of the three page kinds."""
    groups, ids, data, basis = load(db)
    index = prices(db)
    pages = {}
    for group, names in groups.items():
        options = candidates(group, names, data, basis)
        for g, name in names.items():
            first = growth(g, name, group, data[g], basis[g], ids, index)
            page = pages[g] = [first] if first else []
            topics = {s["topic"] for s in page}
            kinds = Counter()
            ranked = sorted(options[g], key=lambda c: -c.score)
            for limit in (1, 2):
                for c in ranked:
                    if len(page) >= (6 if limit == 1 else 4):
                        break
                    if c.metric.topic in topics or kinds[c.kind] >= limit or (c.kind == "twin" and kinds[c.kind]):
                        continue
                    page.append(render(g, group, names, ids, c, data))
                    kinds[c.kind] += 1
                    topics.add(c.metric.topic)
    return pages


def main():
    db = sqlite3.connect(f"file:{DB}?mode=ro", uri=True)
    try:
        pages = build_standouts(db)
    finally:
        db.close()
    for gid, page in pages.items():
        kind, slug = gid.rsplit("/", 1)
        path = OUT / kind / f"{slug}.json"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(page, ensure_ascii=False, allow_nan=False, separators=(",", ":")) + "\n")
    print(len(pages), "pages", sorted(Counter(len(p) for p in pages.values()).items()))
    print(Counter(s["type"] for p in pages.values() for s in p))


if __name__ == "__main__":
    main()
