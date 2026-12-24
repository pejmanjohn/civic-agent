"""Build prices and income from BLS, BEA, OFM and Census public files."""

import csv
import hashlib
import io
import json
import re
import sys
import zipfile
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from decimal import Decimal
from pathlib import Path
from statistics import mean
from xml.etree import ElementTree as ET

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from state_operating_budget.fiscal import check, contract, fetch
from extract_revenue import parse_xlsx_rows

SID = HERE.name
CENSUS = "https://www2.census.gov/"
BEA = "https://apps.bea.gov/national/Release/TXT/"
ACS = {
    str(y): CENSUS
    + f"programs-surveys/acs/summary_file/{y}/table-based-SF/data/5YRData/acsdt5y{y}-b19013.dat"
    for y in range(2021, 2025)
}
# B19013 sequence and one-based column from the annual ACS summary file lookups.
SEQUENCES = {
    2005: (79, 177), 2006: (78, 126), 2007: (83, 126), 2008: (78, 126),
    2009: (79, 126), 2010: (79, 126), 2011: (86, 7), 2012: (86, 7),
    2013: (82, 177), 2014: (77, 177), 2015: (77, 177), 2016: (78, 177),
    2017: (78, 177), 2018: (78, 177), 2019: (77, 177),
}


def survey_urls():
    urls = {}
    base = CENSUS + "programs-surveys/acs/summary_file/"
    for y, (seq, _) in SEQUENCES.items():
        folder = "1_year_seq_by_state/" if y >= 2009 else "1_year/" if y >= 2007 else ""
        state = "WA" if y == 2009 else "Washington"
        path = base + f"{y}/data/{folder}{state}/"
        urls[f"geo{y}"] = path + ("wageo.2005-1yr" if y == 2005 else f"g{y}1wa.txt")
        urls[f"acs1_{y}"] = path + ("wa0000079.2005-1yr.zip" if y == 2005 else f"{y}1wa{seq:04}000.zip")
    for y in range(2021, 2026):
        urls[f"acs1_{y}"] = base + f"{y}/table-based-SF/data/1YRData/acsdt1y{y}-b19013.dat"
    for y in (2024, 2025):
        urls[f"saipe{y}"] = CENSUS + f"programs-surveys/saipe/datasets/{y}/{y}-state-and-county/est{y%100}-wa.txt"
    return urls


URLS = dict(
    cpi="https://downloadt.bls.gov/pub/time.series/cu/cu.data.1.AllItems",
    annual=BEA + "NipaDataA.txt",
    quarterly=BEA + "NipaDataQ.txt",
    monthly=BEA + "NipaDataM.txt",
    population="https://ofm.wa.gov/wp-content/uploads/sites/default/files/public/dataresearch/pop/april1/hseries/ofm_april1_postcensal_estimates_pop_1960-present.xlsx",
    revised="https://ofm.wa.gov/wp-content/uploads/sites/default/files/public/dataresearch/pop/april1/hseries/ofm_april1_intercensal_estimates_2010_2020.xlsx",
    personal="https://apps.bea.gov/regional/zip/CAINC1.zip",
    quarterly_income="https://apps.bea.gov/regional/zip/SQINC.zip",
    historical="https://ofm.wa.gov/wp-content/uploads/2026/02/MHI_Historical_Reference_Series_1989-2010.pdf",
    median="https://ofm.wa.gov/wp-content/uploads/sites/default/files/public/dataresearch/economy/median_household_income_estimates.xlsx",
    places=CENSUS + "geo/docs/maps-data/data/gazetteer/2024_Gazetteer/2024_gaz_place_53.txt",
    **ACS,
    **survey_urls(),
)
CPI = {"CUUR0000SA0": "cpi_us", "CUURS49DSA0": "cpi_seattle"}
MATCHED = (
    "BLS did not publish October 2025. For FY2026 and school year 2025-26, "
    "multiply the previous full year's index by the ratio of the two years' "
    "averages for the same {count} published months, excluding October in both. "
    "These provisional comparisons use no estimate for October."
)
DEFINITIONS = {
    "cpi_us": (
        "US consumer prices",
        "BLS CUUR0000SA0. All urban consumers, all items, unadjusted, 1982-84 = 100. Calendar years use BLS annual averages. Fiscal and school years normally average 12 monthly observations. "
        + MATCHED.format(count=11),
    ),
    "cpi_seattle": (
        "Seattle area consumer prices",
        "BLS CUURS49DSA0. Seattle-Tacoma-Bellevue area, all urban consumers, all items, unadjusted, 1982-84 = 100. Calendar years use BLS annual averages. Other periods average published observations on a regular schedule. This metro area does not cover Washington as a whole. "
        + MATCHED.format(count=5),
    ),
    "pce_ipd": (
        "US price deflator for personal spending",
        "BEA DPCERD, implicit price deflator for personal consumption expenditures, 2017 = 100. OFM describes this budget measure. Fiscal years average four published quarterly indexes. School years average 12 monthly implicit deflators, calculated as 100 times current-dollar spending (DPCERC) divided by real spending (DPCERX).",
    ),
    "population_april": (
        "Population on April 1",
        "OFM population on April 1 inside each fiscal or school year. FY2026 and 2025-26 both use April 1, 2026. Census counts in census years, otherwise postcensal estimates. County totals include cities. City boundaries can change. Missing city counts are omitted.",
    ),
    "population_intercensal": (
        "Revised April 1 population",
        "OFM recalculated 2011 to 2019 using both the 2010 and 2020 censuses. Calendar years. County totals include cities. The original population series uses the earlier census only.",
    ),
    "personal_income": (
        "Total personal income",
        "BEA CAINC1 line 1 for calendar years. Washington fiscal years average four quarterly annual rates from SQINC1 line 1, July through June. Current dollars received by residents, including benefits and investment income. Excludes capital gains. This is broader than pay.",
    ),
    "personal_income_per_capita": (
        "Personal income per person",
        "BEA CAINC1 line 3. Current dollars per resident using BEA's midyear population. This is an average, not a typical paycheck.",
    ),
    "median_household_income": (
        "Median household income, Washington OFM estimates",
        "State Office of Financial Management series in current dollars. Census-based reference through 2010, then based on Census small-area estimates. OFM estimates for 2024 and 2025 differ from Census releases. Use the separate ACS measure for one-year survey results. Excludes employer health and pension contributions.",
    ),
    "acs_median_household_income": (
        "Median household income, Census one-year survey",
        "American Community Survey table B19013. Income in the past 12 months in each survey year's dollars. Compare years after adjusting for inflation. See the matching 90% margin of error.",
    ),
    "acs_median_household_income_moe": (
        "Margin of error for the Census one-year household median",
        "ACS B19013, 90% confidence. Add or subtract this dollar amount from the same year's one-year survey median.",
    ),
    "saipe_median_household_income": (
        "Median household income, Census small-area estimates",
        "Census Small Area Income and Poverty Estimates (SAIPE) in current dollars for the two years where OFM uses its own estimates. These estimates combine survey and other data and differ from ACS B19013.",
    ),
    "city_median_household_income": (
        "Median household income over five years",
        "Census ACS B19013. Five-year survey estimate in end-year dollars. The year is the last of five overlapping survey years. Small places can have wide margins of error. Compare nonoverlapping windows only.",
    ),
}
GAP = "BLS did not publish October 2025 during the federal funding lapse. This is BLS's own annual average."


def row(mid, period, value, gov="wa"):
    period = str(period)
    kind = "fiscal_year" if period.startswith("FY") else "school_year" if "-" in period else "calendar_year"
    return dict(
        measure_id=mid,
        government_id=gov,
        category="",
        period_type=kind,
        period=period,
        value=value,
        status="final",
        data_through="",
    )


def note(mid, period, text, kind="context", gov="wa"):
    return dict(measure_id=mid, government_id=gov, category="", period=period, kind=kind, note=text)


def consumer_prices(raw):
    data = {mid: {} for mid in CPI.values()}
    for line in raw.splitlines()[1:]:
        code, year, month, value, *flags = line.split()
        if code.decode() not in CPI:
            continue
        key = int(year), int(month[1:])
        if value == b"-":
            check("missing CPI", (key, flags), ((2025, 10), [b"X"]))
            continue
        series = data[CPI[code.decode()]]
        if key in series:
            raise ValueError("Duplicate CPI observation")
        series[key] = float(value)
    for mid, obs in data.items():
        national = mid == "cpi_us"
        check(mid, len(obs), 1479 if national else 599)
        check(
            "BLS June and August levels",
            [obs[y, m] for y in (2014, 2025) for m in (6, 8)],
            [238.343, 237.852, 322.561, 323.976] if national else [247.642, 247.185, 364.344, 365.211],
        )
        for (year, month), value in obs.items():
            if month == 13:
                yield row(mid, year, value)
        # Seattle changed collection frequency. Use only windows with a
        # complete, uniformly spaced set of observations. No interpolations.
        for end in range(1914, 2027):
            for offset, label in [(6, f"FY{end}"), (8, f"{end-1}-{end%100:02}")]:
                months = [divmod(m, 12) for m in range((end - 1) * 12 + offset, end * 12 + offset)]
                points = [obs.get((y, m + 1)) for y, m in months]
                positions = [i for i, x in enumerate(points) if x is not None]
                if end == 2026:
                    scheduled = list(range(0, 12)) if national else list(range(1, 12, 2))
                    check(label, positions, [i for i in scheduled if months[i] != (2025, 9)])
                    prior = {i: obs[y - 1, m + 1] for i, (y, m) in enumerate(months) if i in scheduled}
                    plain = mean(points[i] for i in positions)
                    base = mean(prior.values())
                    matched = base * plain / mean(prior[i] for i in positions)
                    print(mid, label, "matched", matched, "plain", plain, "prior", base)
                    yield dict(row(mid, label, round(matched, 8)), status="provisional")
                    continue
                if len(positions) not in ((12,) if national else (2, 4, 6, 12)):
                    continue
                step = 12 // len(positions)
                if positions == list(range(positions[0] % step, 12, step)):
                    yield row(mid, label, round(mean(points[i] for i in positions), 8))


def deflator(annual, quarterly, monthly):
    def series(raw):
        return {
            key: float(value)
            for _, key, value in csv.reader(
                line.decode() for line in raw.splitlines() if line.startswith(b"DPCERD,")
            )
        }

    a, q = series(annual), series(quarterly)
    check("IPD years", sorted(a), list(map(str, range(1929, 2026))))
    check("IPD quarters", len(q), 319)
    check("IPD observations", (q["1947Q3"], q["2026Q2"]), (11.865, 131.0))
    for y, val in a.items():
        yield row("pce_ipd", y, val)
    for y in range(1948, 2027):
        yield row(
            "pce_ipd", f"FY{y}", mean(q[f"{yr}Q{k}"] for yr, k in [(y - 1, 3), (y - 1, 4), (y, 1), (y, 2)])
        )
    amounts = {
        (k, t): int(v.replace(",", ""))
        for k, t, v in csv.reader(
            line.decode() for line in monthly.splitlines() if line.startswith((b"DPCERC,", b"DPCERX,"))
        )
    }
    check("BEA monthly real spending", sum(k == "DPCERX" for k, t in amounts), 239)
    check(
        "BEA monthly levels",
        [amounts[k, t] for t in ("2007M09", "2026M08") for k in ("DPCERC", "DPCERX")],
        [9845072, 11309630, 22349726, 16979553],
    )
    for y in range(2007, 2026):
        months = [f"{y+i//12}M{i%12+1:02}" for i in range(8, 20)]
        index = mean(100 * amounts["DPCERC", t] / amounts["DPCERX", t] for t in months)
        yield row("pce_ipd", f"{y}-{(y+1)%100:02}", round(index, 8))


def population_sheet(raw, expected):
    # The calendar-year measure belongs to ofm_population. Use a distinct
    # measure ID so the contract can validate each source independently.
    with zipfile.ZipFile(io.BytesIO(raw)) as book:
        sheets = ET.fromstring(book.read("xl/workbook.xml")).findall(".//{*}sheet")
        check("OFM population sheets", [s.get("name") for s in sheets], expected)
        strings = ["".join(s.itertext()).strip() for s in ET.fromstring(book.read("xl/sharedStrings.xml"))]
        sheet = ET.fromstring(book.read("xl/worksheets/sheet2.xml"))
    for line in sheet.iterfind(".//{*}row"):
        cells = {}
        for c in line.findall("{*}c"):
            v = c.findtext("{*}v", "")
            cells[c.get("r").rstrip("0123456789")] = strings[int(v)] if c.get("t") == "s" else v
        yield cells


def revised_population(raw):
    lines = population_sheet(raw, ["Readme", "Total Population", "Household Population", "GQ Population",
                                   "Total Housing", "Occupied Housing", "Occupancy Rate", "Household Size"])
    header, *records = lines
    check("intercensal rows", len(records), 448)
    for year, col in enumerate("HIJKLMNOP", 2011):
        check(year, header[col], f"{year} Intercensal Total Population Estimate")
        counts = Counter()
        for r in records:
            if r.get("B") == "1":
                gov = "wa" if r["C"] == "State" else contract.government_id("county", r["C"])
            elif r.get("B") == "4":
                gov = contract.government_id("city", r["D"])
            else:
                continue
            if r[col] != ".":
                counts[gov] += int(r[col])
        check(year, sum(n for g, n in counts.items() if g.startswith("county:")), counts["wa"])
        for gov, n in counts.items():
            yield row("population_intercensal", year, n, gov)


def april_population(raw):
    records = []
    for cells in population_sheet(raw, ["Readme", "Population"]):
        if cells.get("A") == "Line":
            cols = {}
            for col, title in cells.items():
                if title[:4].isdigit():
                    year = int(title[:4])
                    if year not in cols or "Census Count" in title:
                        cols[year] = col
        if cells.get("B") in {"1", "4", "100"}:
            records.append(cells)
    check("OFM population years", sorted(cols), list(range(1960, 2027)))
    check("OFM population rows", Counter(r["B"] for r in records), {"1": 39, "4": 289, "100": 1})
    calendar = {
        (r["government_id"], int(r["period"])): int(r["value"])
        for r in contract.read_source(HERE.parent / "ofm_population")["figures"]
        if r["measure_id"] == "population" and r["period_type"] == "calendar_year"
    }
    for year, col in cols.items():
        counts = Counter()
        for r in records:
            if r["B"] == "4":
                if r[col] == ".":
                    continue
                gov = contract.government_id("city", r["D"].removesuffix(" (part)"))
            else:
                gov = "wa" if r["B"] == "100" else contract.government_id("county", r["C"])
            counts[gov] += int(r[col])
        check(year, sum(n for g, n in counts.items() if g.startswith("county:")), counts["wa"])
        for gov, n in counts.items():
            if (gov, year) in calendar:
                check((gov, year), n, calendar[gov, year])
            for label in (f"FY{year}", f"{year-1}-{year%100:02}"):
                yield row("population_april", label, n, gov)


def area(name):
    return (
        "wa"
        if name in ("Washington", "Washington State")
        else contract.government_id("county", name.removesuffix(", WA"))
    )


def personal(raw):
    with zipfile.ZipFile(io.BytesIO(raw)) as book:
        files = [n for n in book.namelist() if n.startswith("CAINC1_WA_")]
        check("BEA Washington file", files, ["CAINC1_WA_1969_2025.csv"])
        rows = list(csv.reader(io.StringIO(book.read(files[0]).decode("latin1")), skipinitialspace=True))
    years = rows[0][8:]
    check("income years", years, list(map(str, range(1969, 2026))))
    records = [r for r in rows if r[0].startswith("53")]
    check("BEA lines", len(records), 120)
    for i in range(0, 120, 3):
        group = records[i : i + 3]
        gov = area(group[0][1])
        check(
            gov,
            [(area(r[1]), r[4], r[7], len(r)) for r in group],
            [
                (gov, "1", "Thousands of dollars", 65),
                (gov, "2", "Number of persons", 65),
                (gov, "3", "Dollars", 65),
            ],
        )
        for j, y in enumerate(years, 8):
            total, people, per = (int(r[j]) for r in group)
            check((gov, y), round(total * 1000 / people), per)
            if gov == "wa":
                check(y, sum(int(r[j]) for r in records[3::3]), total)
            yield row("personal_income", y, total * 1000, gov)
            yield row("personal_income_per_capita", y, per, gov)


def fiscal_income(raw):
    with zipfile.ZipFile(io.BytesIO(raw)) as book:
        tables = [n for n in book.namelist() if n.startswith("SQINC1__ALL_AREAS_")]
        check("quarterly income table", tables, ["SQINC1__ALL_AREAS_1948_2026.csv"])
        rows = list(csv.reader(io.StringIO(book.read(tables[0]).decode("latin1")), skipinitialspace=True))
        if b"seasonally adjusted at annual rates" not in book.read("SQINC1__Footnotes.html"):
            raise ValueError("Verify quarterly income units")
    wa = [r for r in rows if r[0] == "53000"]
    check("SQINC1", (len(rows), len(wa), wa[0][4], wa[0][7]), (185, 3, "1", "Millions of dollars"))
    periods = [f"{y}:Q{q}" for y in range(1948, 2027) for q in range(1, 5)][:-1]
    check("SQINC1 quarters", rows[0][8:], periods)
    rates = [Decimal(v) * 1000000 for v in wa[0][8:]]
    check("published rates", (rates[0], rates[-1]), (3639600000, 736170200000))
    for i in range(2, len(rates) - 3, 4):
        yield row("personal_income", f"FY{1949+i//4}", int(mean(rates[i : i + 4])))


def medians(raw, historical):
    # OFM's one-page archive has no accompanying spreadsheet. Keep the
    # complete transcription with the two fingerprints so revisions fail.
    check(
        "OFM PDF",
        hashlib.sha256(historical).hexdigest(),
        "be41da9a4ca6a1bea5ff90061098800f168df48890c50d3dbb15b0edb81e9d04",
    )
    table = (HERE / "ofm_1989_2010.csv").read_bytes()
    check(
        "OFM archive",
        hashlib.sha256(table).hexdigest(),
        "46dc3b21ddb57549c45ccb60214e04714cf00d3efdf0ceb69cf9a3e60f13bf55",
    )
    old = list(csv.reader(io.StringIO(table.decode())))
    with zipfile.ZipFile(io.BytesIO(raw)) as book:
        sheets = ET.fromstring(book.read("xl/workbook.xml")).findall(".//{*}sheet")
        check("income sheets", [s.get("name") for s in sheets], ["MHI_2025_est"])
    current = parse_xlsx_rows(raw, 1000)
    check("OFM rows", (len(old), len(current)), (41, 63))
    check("county order", [area(x[0]) for x in old[1:]], [area(x[0]) for x in current[6:46]])
    for header, lines, start, end in [
        (old[0], old[1:], 1989, 2010),
        (current[4], current[6:46], 2011, 2025),
    ]:
        years = list(range(start, end + 1))
        check("OFM columns", [int(y) for y in header[1:] if y], years)
        for line in lines:
            for i, year in enumerate(years, 1):
                yield row("median_household_income", year, round(float(line[i])), area(line[0]))


def sequence_medians(year, files):
    seq, col = SEQUENCES[year]
    geography = files[f"geo{year}"].decode("latin1").splitlines()
    selected = {}
    for line in geography:
        match = re.search(r" (?:04000US53|05000US53(\d{3})) ", line)
        if match:
            selected[int(line[13:20])] = int(match[1] or 0)
    values = {}
    with zipfile.ZipFile(io.BytesIO(files[f"acs1_{year}"])) as book:
        for kind in ("e", "m"):
            filename = f"wa0000079{kind}.2005-1yr" if year == 2005 else f"{kind}{year}1wa{seq:04}000.txt"
            member, = [n for n in book.namelist() if Path(n).name == filename]
            rows = list(csv.reader(book.read(member).decode().splitlines()))
            check(year, len(rows), len(geography))
            check(year, {int(r[5]) for r in rows}, set(range(1, len(rows) + 1)))
            values[kind] = {selected[int(r[5])]: int(r[col - 1]) for r in rows if int(r[5]) in selected}
    return {code: (median, values["m"][code]) for code, median in values["e"].items()}


def census_medians(files):
    governments = {0: "wa"}
    for year, statewide, spokane in [(2024, 99309, 85192), (2025, 101963, 81078)]:
        saipe = {}
        for line in files[f"saipe{year}"].decode().splitlines():
            fields = line.split()
            check("state FIPS", fields[0], "53")
            code = int(fields[1])
            if code:
                governments[code] = area(line[193:239].strip())
            saipe[code] = int(fields[20])
        check(year, (len(saipe), saipe[0], saipe[63]), (40, statewide, spokane))
        for code, median in saipe.items():
            yield row("saipe_median_household_income", year, median, governments[code])
    check("county codes", len(set(governments.values())), 40)
    for year in [*SEQUENCES, *range(2021, 2026)]:
        if year in SEQUENCES:
            data = sequence_medians(year, files)
        else:
            header, *lines = files[f"acs1_{year}"].decode().splitlines()
            check(year, header, "GEO_ID|B19013_E001|B19013_M001")
            data = {}
            for line in lines:
                geo, median, margin = line.split("|")
                if geo == "0400000US53" or geo.startswith("0500000US53"):
                    data[0 if geo == "0400000US53" else int(geo[-3:])] = int(median), int(margin)
        check(year, len(data), 19 if year == 2005 else 20 if year < 2018 else 21)
        if year == 2025:
            check("Spokane County ACS", data[63], (81175, 2890))
        for code, (median, margin) in data.items():
            if median <= 0 or margin <= 0:
                raise ValueError((year, code, median, margin))
            yield row("acs_median_household_income", year, median, governments[code])
            yield row("acs_median_household_income_moe", year, margin, governments[code])


def cities(files):
    places = {
        "1600000US" + r[1]: contract.government_id("city", r[3].rsplit(" ", 1)[0])
        for r in csv.reader(io.StringIO(files["places"].decode()), delimiter="\t")
        if r[5] == "A"
    }
    check("incorporated places", len(set(places.values())), 281)
    for year, count, seattle, spokane in [
        ("2021", 275, 105391, 56977),
        ("2022", 274, 116068, 63316),
        ("2023", 272, 121984, 65745),
        ("2024", 273, 123860, 70064),
    ]:
        lines = files[year].splitlines()
        check("ACS header", lines[0], b"GEO_ID|B19013_E001|B19013_M001")
        incomes = {
            code: int(val)
            for code, val, _ in (l.decode().split("|") for l in lines if l.startswith(b"1600000US53"))
            if code in places
        }
        check(year, set(incomes), set(places))
        values = {places[k]: v for k, v in incomes.items() if v not in (-666666666, 250001)}
        check(year, (len(values), values["city:seattle"], values["city:spokane"]), (count, seattle, spokane))
        for gov, value in values.items():
            if not 0 < value <= 250000:
                raise ValueError((gov, value))
            yield row("city_median_household_income", year, value, gov)


def main():
    with ThreadPoolExecutor(6) as pool:
        files = dict(zip(URLS, pool.map(fetch, URLS.values())))
    rows = [
        *consumer_prices(files["cpi"]),
        *deflator(files["annual"], files["quarterly"], files["monthly"]),
        *april_population(files["population"]),
        *revised_population(files["revised"]),
        *census_medians(files),
        *personal(files["personal"]),
        *fiscal_income(files["quarterly_income"]),
        *medians(files["median"], files["historical"]),
        *cities(files),
    ]
    # Annual indexes are published levels. Custom periods are independently
    # recomputed from the published monthly or quarterly levels.
    checks = {
        "cpi_us": {
            "1913": 9.9,
            "2025": 321.943,
            "FY2014": 234.96591667,
            "FY2025": 317.731,
            "2013-14": 235.685,
            "2024-25": 319.205,
            "FY2026": 327.47405605,
            "2025-26": 329.32415875,
        },
        "cpi_seattle": {
            "1915": 9,
            "2025": 362.039,
            "FY2014": 243.9395,
            "FY2025": 357.92983333,
            "2013-14": 244.67583333,
            "2024-25": 359.60183333,
            "FY2026": 371.78693230,
            "2025-26": 374.61991935,
        },
        "pce_ipd": {
            "1929": 8.787,
            "2025": 126.866,
            "FY1948": 12.186,
            "FY2026": 128.93425,
            "2007-08": 88.63069467,
            "2025-26": 129.65798704,
        },
        "population_april": {"FY1960": 2853214, "1959-60": 2853214, "FY2026": 8176300, "2025-26": 8176300},
        "personal_income": {
            "1969": 14235772000,
            "2025": 711640810000,
            "FY1949": 3828775000,
            "FY2026": 724669250000,
        },
        "personal_income_per_capita": {"1969": 4258, "2025": 88944},
        "median_household_income": {"1989": 31183, "2010": 54888, "2011": 55500, "2025": 98141},
        "acs_median_household_income": {"2005": 49262, "2019": 78687, "2024": 99389, "2025": 101946},
        "acs_median_household_income_moe": {"2005": 644, "2019": 923, "2024": 1322, "2025": 719},
        "population_intercensal": {"2011": 6777903, "2015": 7106620, "2019": 7581818},
    }
    for mid, expected in checks.items():
        values = {
            r["period"]: r["value"] for r in rows if r["government_id"] == "wa" and r["measure_id"] == mid
        }
        check(mid, {k: round(values[k], 8) for k in expected}, expected)
        print(mid, len(values), expected)
    notes = [note(m, "2025", GAP) for m in CPI.values()]
    population = [r for r in rows if r["measure_id"] == "population_april"]
    check("April 1 observations", len(population), 37670)
    zeros = [r for r in population if r["value"] == 0]
    check("OFM zero city observations", len(zeros), 38)
    for r in zeros:
        notes.append(
            note(
                "population_april",
                r["period"],
                "The OFM archive shows zero for this city. Leave this figure out of trends and per-person calculations.",
                "likely_error",
                r["government_id"],
            )
        )
    for mid, count in (("cpi_us", 11), ("cpi_seattle", 5)):
        for period in ("FY2026", "2025-26"):
            notes.append(note(mid, period, MATCHED.format(count=count)))
    notes.append(
        note(
            "cpi_seattle",
            "1997",
            "BLS has no annual entries here from 1987 through 1996. Area definitions and collection intervals have changed.",
            "series_break",
        )
    )
    for gov in sorted({r["government_id"] for r in rows if r["measure_id"] == "median_household_income"}):
        for year in ("2024", "2025"):
            text = "This is Washington OFM's model estimate. The Census Bureau publishes separate one-year survey and small-area figures."
            if year == "2025":
                text += " OFM used a smoothed ridge model for 2025."
            notes.append(note("median_household_income", year, text, gov=gov))
        notes.append(
            note(
                "median_household_income",
                "2011",
                "OFM changed from a decennial census reference series to ACS and SAIPE estimates. Do not interpret the change across 2010 as income growth.",
                "series_break",
                gov,
            )
        )
    source = dict(
        id=SID,
        title="Inflation, population and resident incomes",
        publisher="BLS, BEA, Washington OFM and US Census Bureau",
        url="https://ofm.wa.gov/data-research/economy/inflation/",
        files=URLS,
        retrieved_at=date.today().isoformat(),
        data_through="2026-11",
        update_cadence="Monthly prices, quarterly deflator, annual income",
        covers="US and Seattle area prices, US consumption deflator, April 1 population including 2011 to 2019 revisions, OFM and Census state and county income, city five-year medians.",
        leaves_out="No standard 2020 one-year ACS or counties below its publication threshold. No missing-month estimates. CPI for FY2026 and school year 2025-26 compares matching published months. No statewide CPI. City medians omit suppressed values and open-ended amounts above $250,000. Income does not measure take-home pay.",
    )
    measures = [
        dict(
            id=m,
            source_id=SID,
            label=label,
            definition=desc,
            basis="count" if m.startswith("population_") else "context",
            unit=(
                "people" if m.startswith("population_") else "index" if m in (*CPI.values(), "pce_ipd") else "usd"
            ),
        )
        for m, (label, desc) in DEFINITIONS.items()
    ]
    govs = json.loads((HERE.parent / "ofm_population/governments.json").read_text())
    used = {r["government_id"] for r in rows}
    selected = [g for g in govs if g["id"] in used]
    check("matched governments", {g["id"] for g in selected}, used)
    folder = contract.write_source(source, measures, rows, selected, notes)
    saved = contract.read_source(folder)
    check("saved", len(saved["figures"]), len(rows))
    check("contract", contract.problems([saved]), [])
    print(len(rows), "rows")


if __name__ == "__main__":
    main()
