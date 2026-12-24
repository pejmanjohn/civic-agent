"""Read every Golden project row, including filtered rows. Use cached values, never formula text as data."""
import csv
import io
import re
import string
import sys
import xml.etree.ElementTree as ET
import zipfile
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from decimal import Decimal
from pathlib import Path
from urllib.request import Request, urlopen

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1]))
from contract import government_id, write_source

KEY = "v9pliuty6kcb36uwjd9ihb2q2rmik0oz"
FOLDER = "https://deptofcommerce.box.com/s/" + KEY
DOWNLOAD = "https://deptofcommerce.app.box.com/index.php?rm=box_download_shared_file&shared_name=" + KEY + "&file_id=f_"
AUDIT = "https://sao.wa.gov/wp-content/uploads/Tabs/PerformanceAudit/PA_Contracted_Homeless_Services_ar-1031310.pdf#page=9"
# Box file, project sheet, sheet count, project rows, operating and capital totals.
BOOKS = {
    2016: (1700359062654, "Sheet1", 1, 2026, "AW", "BF"),
    2018: (1700359071913, "2018 Golden", 4, 2354, "AG", "AP"),
    2019: (1700357639487, "Golden SFY2019", 1, 2361, "AG", "AP"),
    2021: (1700357108868, "Golden", 2, 2684, "AL", "AV"),
    2022: (1700349868049, "Golden final", 3, 2833, "AK", "AU"),
    2023: (1700356351013, "Golden 2023", 3, 2813, "AM", "AX"),
    2024: (1720796420868, "Golden 2024", 3, 3104, "AQ", "BB"),
    2025: (2090537128673, "Annual Expenditure Report 2025", 5, 2975, "AP", "AZ"),
    2026: (2669758429678, "Annual Expenditure Report 2026", 5, 2820, "AM", "AV"),
}
# Within each block use each funding column exactly once, in Federal, State, Local, Private order.
CAP = ("AJ AN", "AK AM", "AH AI AL", "AO")
FUNDING = {
    2016: (("AK:AN AU", "AO:AR AT", "AI AJ AS", "AV"), ("AZ BD", "BA BC", "AX AY BB", "BE")),
    2018: (("N:U AD", "V:AA AC AF", "L M AB", "AE"), CAP),
    2019: (("O:V AE", "W:AB AD", "M N AC", "AF"), CAP),
    2021: (("L:Z AJ", "AA:AG AI", "J K AH", "AK"), ("AP AT", "AM AQ AS", "AN AO AR", "AU")),
    2022: (("L:X AI", "Y:AF AH", "J K AG", "AJ"), ("AO AS", "AL AP AR", "AM AN AQ", "AT")),
    2023: (("L:W AK", "X:AH AJ", "J K AI", "AL"), ("AQ AV", "AN AR AS AU", "AO AP AT", "AW")),
    2024: (("L:W AO", "X:AK AN", "J K AL AM", "AP"), ("AT AZ", "AU AV AY", "AR AS AW AX", "BA")),
    2025: (("L:W AN", "X:AK AM", "J K AL", "AO"), ("AS AX", "AT AU AW", "AQ AR AV", "AY")),
    2026: (("K:U AK", "V:AH AJ", "J AI", "AL"), ("AO AT", "AP AQ AS", "AN AR", "AU")),
}
COLUMNS = [p + c for p in ("", "A", "B") for c in string.ascii_uppercase]
MEASURES = {
    "homeless_operations": ("Homeless services and prevention by project type", "usd",
        "Sum of reported operating and service totals. Includes prevention and housing. Excludes capital and the separate FY2022 temporary rent sheet."),
    "homeless_funding": ("Who paid for homeless services and prevention", "usd",
        "Same operations by named funding stream. Federal includes HUD through Commerce, VA, HHS and federal relief. State includes Commerce programs, HEN and Housing Trust Fund. Local includes document fees and King County Other. Private includes foundations. These labels do not trace every dollar back through grants."),
    "homeless_capital": ("Reported homelessness capital spending by project type", "usd",
        "Voluntary capital entries only. Missing entries are common. This is not all housing construction."),
    "homeless_capital_funding": ("Who paid for reported homelessness capital spending", "usd",
        "Same reported capital by funding stream. Local includes King County Other. Private includes donations and investments."),
    "homeless_operations_outside_king": ("Homeless services and prevention outside King County", "usd",
        "Reported operating and service totals outside King County, using the same exclusions. Douglas has no operating total in FY2026."),
    "homeless_rent_relief": ("Temporary rent assistance reported separately", "usd",
        "FY2022 temporary federal rent assistance sheet only. County figures omit combined areas, which are included once statewide."),
    "homeless_reporting": ("Listed projects reporting operating dollars", "percent",
        "Percent of listed project rows with a positive operating and service total. Blank and zero totals both fall outside the numerator. See coverage.csv for counts."),
    "homeless_reporting_outside_king": ("Listed projects reporting dollars outside King County", "percent",
        "Percent of all listed project rows outside King County with positive operating and service dollars. Blank and zero amounts count only in the denominator. Each project row counts equally."),
    "homeless_household_exits": ("Household exits to permanent housing", "households",
        "Reported exits by household since FY2018. Repeat exits can count again across projects. CY2016 successful exits use a different category."),
    "homeless_person_exits": ("People exiting to permanent housing", "people",
        "Reported exits by person since FY2025. A person can appear more than once. Excludes the separate lookback field for two years earlier."),
}
for unit in ("household", "person"):
    label, units, definition = MEASURES[f"homeless_{unit}_exits"]
    MEASURES[f"homeless_{unit}_exits_by_project"] = (
        label + " by project type", units, definition + " These are the same statewide exits split by project type.")
    MEASURES[f"homeless_{unit}_exits_outside_king"] = (
        label + " outside King County by project type", units, definition + " Excludes projects in King County.")


def fetch(url):
    with urlopen(Request(url, headers={"User-Agent": "civic-data-client/1.0"}), timeout=50) as f:
        return f.read()


def check(got, expected, label):
    if got != expected:
        raise ValueError(f"{label}: {got} vs {expected}")


def read_sheet(book, strings, number):
    rows, totals = [], []
    hidden = set()
    with book.open(f"xl/worksheets/sheet{number}.xml") as sheet:
        for _, row in ET.iterparse(sheet):
            if not row.tag.endswith("}row"):
                continue
            values = {}
            for cell in row:
                v = cell.findtext("{*}v")
                if v is not None:
                    key = cell.get("r").rstrip(string.digits)
                    values[key] = strings[int(v)] if cell.get("t") == "s" else v
            if any("SUBTOTAL" in c.findtext("{*}f", "") for c in row):
                totals.append(values)
            elif values:
                rows.append(values)
                if row.get("hidden") == "1":
                    hidden.add(len(rows) - 1)
            row.clear()
    header = next(i for i, r in enumerate(rows) if "County" in r.values())
    return rows[header], rows[header + 1:], totals, {i - header - 1 for i in hidden if i > header}


def project_type(raw):
    t = (raw or "").lower().replace("–", "-").replace("ph-", "ph - ")
    if t.startswith("emergency shelter"):
        return "Emergency shelter"
    if "permanent supportive housing" in t:
        return "Permanent supportive housing"
    if t.startswith("ph -") or t in ("oph", "other permanent housing"):
        return "Rapid rehousing" if "rapid" in t else "Other permanent housing"
    if t in ("homeless prevention", "homelessness prevention"):
        return "Homelessness prevention"
    if t in ("", "unknown", "missing project type", "n/a", "information not provided"):
        return "Type not reported"
    return {"system coord": "System coordination", "coordinated assessment": "Coordinated entry"}.get(t, t.capitalize())


def fund_map(block, total):
    result = {}
    for label, ranges in zip(("Federal", "State", "Local", "Private"), block):
        for part in ranges.split():
            ends = part.split(":")
            for col in COLUMNS[COLUMNS.index(ends[0]):COLUMNS.index(ends[-1]) + 1]:
                if col in result:
                    raise ValueError(col)
                result[col] = label
    check(sorted(result, key=COLUMNS.index), COLUMNS[COLUMNS.index(total)-len(result):COLUMNS.index(total)], total)
    return result


def amount(row, col):
    value = row.get(col)
    return Decimal(value) if value not in (None, "", "-") else None


def process(year, data):
    _, name, sheets, count, op, cap = BOOKS[year]
    with zipfile.ZipFile(io.BytesIO(data)) as book:
        strings = ["".join(s.itertext()) for s in ET.fromstring(book.read("xl/sharedStrings.xml"))]
        names = [s.get("name") for s in ET.fromstring(book.read("xl/workbook.xml")).iterfind(".//{*}sheet")]
        check(len(names), sheets, year)
        h, rows, totals, hidden = read_sheet(book, strings, names.index(name) + 1)
        if year == 2022:
            rent = read_sheet(book, strings, names.index("Temp Rent Assistance Golden") + 1)
    check(len(rows), count, year)
    check(len(totals), int(year != 2016), year)
    check(len(hidden), 1541 if year == 2021 else 0, year)
    fields = {v: k for k, v in h.items()}
    typ = next(fields[t] for t in ("HMIS Project Type", "Project Type", "HUD Type Code") if t in fields)
    check(h[op].lower().startswith("total operating"), True, year)
    check(h[cap].lower().startswith("total capital"), True, year)
    blocks = [(op, "homeless_operations", "homeless_funding", fund_map(FUNDING[year][0], op)),
              (cap, "homeless_capital", "homeless_capital_funding", fund_map(FUNDING[year][1], cap))]
    exits = {}
    if year >= 2018:
        exits["homeless_household_exits"] = fields["Household Permanent Exits" if year < 2025 else
                                                     "Households Exited to Permanent Housing Situations"]
    if year >= 2025:
        exits["homeless_person_exits"] = fields["People Exited to Permanent Housing Situations"]
    values, coverage, matched = Counter(), defaultdict(Counter), Counter()

    def add(gid, measure, value, category=""):
        values[gid, measure, category] += value
        values["wa", measure, category] += value

    for row in rows:
        gid = government_id("county", row[fields["County"]])
        label = project_type(row.get(typ))
        operating = amount(row, op)
        for area in (gid, "wa"):
            coverage[area]["listed"] += 1
            coverage[area]["positive"] += int(operating is not None and operating > 0)
        if gid == "county:king" and year in (2023, 2024):
            key = row.get(fields["Project ID"], "").strip() or row[fields["Project Name"]].strip()
            matched[key] += operating or 0
        if gid != "county:king" and operating is not None:
            values["wa", "homeless_operations_outside_king", ""] += operating
        for measure, column in exits.items():
            if row.get(column):
                count_exits = int(row[column])
                add(gid, measure, count_exits)
                values["wa", measure + "_by_project", label] += count_exits
                if gid != "county:king":
                    values["wa", measure + "_outside_king", label] += count_exits
        for total, measure, funding, mapping in blocks:
            reported = amount(row, total)
            if reported is not None:
                add(gid, measure, reported)
                add(gid, measure, reported, label)
                add(gid, funding, reported)
            for col, payer in mapping.items():
                value = amount(row, col)
                if value is not None:
                    add(gid, funding, value, payer)
    check(len(coverage), 40, year)
    outside = {key: coverage["wa"][key] - coverage["county:king"][key] for key in ("listed", "positive")}
    if year in (2025, 2026):
        check((outside["positive"], outside["listed"]), {2025: (1582, 2210), 2026: (1522, 2167)}[year], year)
    values["wa", "homeless_reporting_outside_king", ""] = round(Decimal(100 * outside["positive"]) / outside["listed"], 6)
    for measure, col in exits.items():
        visible = sum(int(r.get(col) or 0) for i, r in enumerate(rows) if i not in hidden)
        check(visible, int(totals[0][col]), (year, measure, "published subtotal"))
        total = values["wa", measure, ""]
        for suffix, expected in [("_by_project", total), ("_outside_king", total - values["county:king", measure, ""])]:
            mid = measure + suffix
            check(sum(v for (g, m, _), v in values.items() if g == "wa" and m == mid), expected, (year, mid))
            values["wa", mid, ""] = expected
    for area, counts in coverage.items():
        values[area, "homeless_reporting", ""] = round(Decimal(100 * counts["positive"]) / counts["listed"], 6)
        for total, measure, funding, mapping in blocks:
            difference = values[area, measure, ""] - sum(values[area, funding, k] for k in set(mapping.values()))
            if abs(difference) >= Decimal("0.005"):
                check((year, total), (2019, "AG"), "unexpected funding discrepancy")
                values[area, funding, "Difference from project totals"] = difference
    for total, measure, funding, mapping in blocks:
        got = round(values["wa", measure, ""], 2)
        if totals:
            visible = sum(amount(r, total) or 0 for i, r in enumerate(rows) if i not in hidden)
            check(round(visible, 2), round(amount(totals[0], total), 2), (year, measure))
        if year != 2019 or total == cap:
            check(round(sum(values["wa", funding, k] for k in set(mapping.values())), 2), got, funding)
        print(year, measure, got, "workbook subtotal", totals[0].get(total) if totals else "none")
    if year == 2022:
        header, items, [subtotal], _ = rent
        check(len(items), 38, "rent providers")
        combined = Counter()
        for r in items:
            amt = amount(r, "H")
            check(round(amt, 2), round(sum(amount(r, k) or 0 for k in "CDEFG"), 2), "rent sources")
            if "-" in r["A"]:
                combined[r["A"]] += amt
                values["wa", "homeless_rent_relief", ""] += amt
            else:
                add(government_id("county", r["A"]), "homeless_rent_relief", amt)
        check(round(values["wa", "homeless_rent_relief", ""], 2), round(amount(subtotal, "H"), 2), "rent subtotal")
    else:
        combined = {}
    return values, coverage, matched, names, combined


def main():
    urls = {str(y): DOWNLOAD + str(b[0]) for y, b in BOOKS.items()}
    with ThreadPoolExecutor(6) as pool:
        folder, *books = pool.map(fetch, [FOLDER, *urls.values()])
    listing = set(re.findall(rb'"typedID":"f_(\d+)"', folder))
    check(listing, {str(b[0]).encode() for b in BOOKS.values()} | {b"1842129762567"}, "Golden files")
    figures, notes, counts, sheets, projects = [], [], [], {}, {}
    for year, book in zip(BOOKS, books):
        values, coverage, projects[year], sheets[year], combined = process(year, book)
        if year == 2022:
            joint = {area: str(round(v, 2)) for area, v in combined.items()}
        period = str(year) if year == 2016 else f"FY{year}"
        for area, c in sorted(coverage.items()):
            counts.append((area, period, c["listed"], c["positive"]))
        for (area, measure, category), value in values.items():
            if MEASURES[measure][1] == "usd":
                value = round(value, 2)
            figures.append(dict(government_id=area, measure_id=measure, category=category, period=period,
                                period_type="calendar_year" if year == 2016 else "fiscal_year",
                                value=value, status="final", data_through=""))
            if category == "Difference from project totals":
                notes.append(dict(government_id=area, measure_id=measure, category=category, period=period,
                                  kind="context", note="Funding columns differ from project totals. Some totals are blank or zero despite reported funding."))
    prior = projects[2023]
    new = sum(v for k, v in projects[2024].items() if k in prior and prior[k] <= 0)
    check(round(new, 2), Decimal("153861163.15"), "King reporting change")
    print("King FY2024, listed without positive dollars in FY2023", round(new, 2))
    for area in ("wa", "county:king"):
        notes.append(dict(government_id=area, measure_id="homeless_operations", category="", period="FY2024",
                          kind="series_break", note=f"King County reporting changed. About ${new/1000000:.0f} million came from projects listed without positive spending a year earlier. A larger total can reflect better coverage."))
    for year, note in [(2021, "Includes filtered rows and rent relief in the main sheet. Commerce suspended FY2020 collection during COVID-19."),
                       (2022, "Temporary rent assistance appears on a separate sheet and is excluded here.")]:
        notes.append(dict(government_id="wa", measure_id="homeless_operations", category="", period=f"FY{year}",
                          kind="series_break", note=note))
    notes.append(dict(government_id="wa", measure_id="homeless_operations", category="", period="FY2026",
                      kind="context", note="Douglas County has listed projects but no operating total. The sum includes 38 counties."))
    notes.append(dict(government_id="wa", measure_id="homeless_capital", category="", period="FY2026",
                      kind="context", note="Only 22 counties have a capital total. Capital reporting is voluntary."))
    source = dict(id=HERE.name, title="Annual County Expenditure Report (Golden)",
                  publisher="Washington State Department of Commerce", url=FOLDER,
                  urls={**urls, "guide": DOWNLOAD + "1842129762567", "fy2020": AUDIT},
                  retrieved_at=date.today().isoformat(), data_through="2026-06-30", update_cadence="Annual",
                  covers="Counties and providers report project expenses from public and private sources, including prevention. "
                         "County means project location, not county government. Calendar 2016 then July to June from FY2018. "
                         "Includes hidden FY2021 projects. Exits can repeat. Breakdowns repeat the statewide totals. "
                         "Outside King County figures are subsets of the statewide totals.",
                  leaves_out="Missing reports and many capital costs. Commerce skipped FY2020 during COVID-19 (State Auditor, Contracted Homeless Services, page 9). "
                             "FY2022 temporary rent aid is separate. Local Homeless services (BARS 56540) counts only city and county spending coded there in calendar years. "
                             "It can overlap project dollars. Never add the series or interpret their difference as unspent money.",
                  sheets=sheets, funding_columns=FUNDING, funding_order=["Federal", "State", "Local", "Private"],
                  joint_rent_areas=joint, rounding="Sum unrounded workbook values before rounding to cents. Rounded parts can differ from the total by up to two cents.",
                  project_matching="King County FY2023 and FY2024 rows grouped by project ID, falling back to project name if absent.")
    measures = [dict(id=k, label=label, definition=desc, unit=unit, source_id=HERE.name,
                     basis="filed_actual" if unit == "usd" else "context" if unit == "percent" else "count")
                for k, (label, unit, desc) in MEASURES.items()]
    for period, expected in [("FY2019", "288666137.09"), ("FY2024", "832270968.17"), ("FY2026", "924905211.69")]:
        got = sum(r["value"] for r in figures if r["government_id"] == "wa" and r["period"] == period
                  and r["measure_id"] == "homeless_operations" and not r["category"])
        check(got, Decimal(expected), period)
    with (HERE / "coverage.csv").open("w", newline="") as f:
        writer = csv.writer(f, lineterminator="\n")
        writer.writerow(["government_id", "period", "listed", "positive_operating_dollars"])
        writer.writerows(counts)
    write_source(source, measures, figures, notes=notes)
    print(len(figures), "figures")


if __name__ == "__main__":
    main()
