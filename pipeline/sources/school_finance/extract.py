"""School district, charter school and tribal compact school finance from OSPI.

    python3 pipeline/sources/school_finance/extract.py            download and rebuild
    python3 pipeline/sources/school_finance/extract.py --cached   reuse the last download

Money comes from the F-196, the year-end financial report every district files with OSPI.
OSPI published it as Access databases through 2018-19 and as CSV files since. Each new year
needs its own lines in ITEM_CSVS, ACTIVITY_CSVS, REVENUE_CSVS and STAFF_BOOKS.
"""

from __future__ import annotations

import collections
import csv
import datetime
import hashlib
import io
import re
import sys
import zipfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parents[1]), str(HERE)]
from agency_files import AccessFile, SourceChanged, Workbook, fetch_all  # noqa: E402
from contract import write_source  # noqa: E402

FILES = "https://ospi.k12.wa.us/sites/default/files/"
FINANCE_PAGE = "https://ospi.k12.wa.us/policy-funding/school-apportionment/school-publications/financial-reporting-summary"
DATA_PAGE = "https://ospi.k12.wa.us/safs-data-files"
STAFF_PAGE = "https://ospi.k12.wa.us/policy-funding/school-apportionment/school-publications/personnel-summary-reports"

TEN_YEAR = "2026-12/10-year-f-196-data-2025-26.xlsx"
SECTION_ONE = "2026-12/section-one-25-26.xlsx"
COMPARISON = "2026-12/f196-table3districtcomparisontool25-26.xlsx"
ENROLLMENT = "2024-11/historical-enrollment-summary-2001-02.xlsx"
ENROLLMENT_NOW = "2026-09/26-27-enrollment-summary.xlsx"
STAFF_HISTORY = "2026-02/table_01-06_historical_comparison_of_statewide_school_district_personnel_2025-26.xlsx"
ACCESS = {
    "2013-14": "2023-08/af1961314_web-corrected.zip",
    "2014-15": "2023-08/2014-15finalf-196accessdatabase.zip",
    "2015-16": "2023-08/2015-16f-196access.zip",
    "2016-17": "2023-08/2016-17_f-196_access-original.zip",
    "2017-18": "2023-08/2017-18_f-196_access-original.zip",
    "2018-19": "2023-08/2018-19-f-196-access-original_0.accdb",
}
ITEM_CSVS = [
    "2023-08/actualsitemnumbers.csv",
    "2023-12/actualsitemnumbers-safs3dw_actualsitemnumbers.csv",
    "2024-12/actualsitemnumbers2023-24.csv",
    "2025-12/24-25-actuals-item-numbers.csv",
    "2026-12/actualsitemnumbers2526.csv",
]
ACTIVITY_CSVS = [
    "2023-08/actualsgeneralfundexpenditures_1.csv",
    "2023-12/actualsgeneralfundexpenditures-safs3dw_actualsgeneralfundexpenditures.csv",
    "2024-12/actualsgeneralfundexpenditures2023-24.csv",
    "2025-12/24-25-actuals-general-fund-expenditures.csv",
    "2026-12/actualsgeneralfundexpenditures2526.csv",
]
REVENUE_CSVS = [
    "2023-08/actualsgeneralfundrevenues.csv",
    "2023-12/actualsgeneralfundrevenues-safs3dw_actualsgeneralfundrevenues.csv",
    "2024-12/actualsgeneralfundrevenues2023-24.csv",
    "2025-12/24-25-actuals-general-fund-revenues.csv",
    "2026-12/actualsgeneralfundrevenues2526.csv",
]
STAFF_TABLES = {
    "Table 19": "table_19_certificated_teacher-duty_roots_31_32_33_34",
    "Table 34B": "table_34b_certificated_instructional_staff_in_all_programs",
    "Table 36B": "table_36b_certificated_administrative_staff_in_all_programs",
    "Table 38B": "table_38b_classified_staff_in_all_programs",
}
STAFF_BOOKS = {
    **{y: {t: f"2024-02/{name}_{y}.xlsx" for t, name in STAFF_TABLES.items()} for y in ("2019-20", "2020-21", "2021-22")},
    "2022-23": {t: f"2023-10/{name}_2022-23.xlsx" for t, name in STAFF_TABLES.items()},
    "2023-24": "2024-12/table_15-40_school_district_personnel_summary_profiles_2023-24.xlsx",
    "2024-25": "2025-02/table_15-40_school_district_personnel_summary_profiles_2024-25.xlsx",
    "2025-26": "2026-02/table_15-40_school_district_personnel_summary_profiles_2025-26.xlsx",
}
# OSPI's own per-student tables, by district, used only to check this work.
PER_STUDENT_TABLES = {
    "2017-18": "2023-08/1-1718gfexprevfbperpupilbyenroll.xlsx",
    "2019-20": "2023-10/11920exprevfbperpupilbyenrollment-1.xlsx",
    "2020-21": "2023-10/1-exp-rev-fb-pp-enrollment.xlsx",
}
# OSPI's own table of spending by object, by district, used only to check this work.
OBJECT_TABLE_YEAR, OBJECT_TABLE = "2019-20", "2023-10/111920perpupilexpbyobjbyenrollment.xlsx"

COUNTIES = [
    "Adams", "Asotin", "Benton", "Chelan", "Clallam", "Clark", "Columbia", "Cowlitz", "Douglas", "Ferry",
    "Franklin", "Garfield", "Grant", "Grays Harbor", "Island", "Jefferson", "King", "Kitsap", "Kittitas",
    "Klickitat", "Lewis", "Lincoln", "Mason", "Okanogan", "Pacific", "Pend Oreille", "Pierce", "San Juan",
    "Skagit", "Skamania", "Snohomish", "Spokane", "Stevens", "Thurston", "Wahkiakum", "Walla Walla",
    "Whatcom", "Whitman", "Yakima",
]
CHARTERS = {
    "04901": "Pinnacles Prep Charter School", "06901": "Rooted School Washington", "17901": "First Place Charter School",
    "17902": "Summit Public School: Sierra", "17905": "Summit Public School: Atlas", "17906": "Green Dot Excel Charter School",
    "17908": "Rainier Prep Charter School", "17910": "Rainier Valley Leadership Academy",
    "17911": "Impact Puget Sound Elementary", "17915": "Ashe Prep Charter School", "17916": "Impact Salish Sea Elementary",
    "17917": "Why Not You Academy", "17919": "Impact Black River Elementary", "18901": "Catalyst Public Schools",
    "27902": "Impact Commencement Bay Elementary", "27904": "Green Dot Destiny Charter School",
    "27905": "Summit Public School: Olympus", "27909": "SOAR Academy Charter School",
    "32901": "Spokane International Academy", "32903": "Lumen High School", "32907": "PRIDE Prep School",
    "36901": "Willow Charter School", "37902": "Whatcom Intergenerational High School", "38901": "Pullman Community Montessori",
}
TRIBAL = {
    "05903": "Quileute Tribal School", "17903": "Muckleshoot Tribal School", "18902": "Chief Kitsap Academy (Suquamish)",
    "24915": "Paschal Sherman Tribal School", "27901": "Chief Leschi Schools", "34901": "Wa He Lut Indian School",
    "37903": "Lummi Nation School", "39901": "Yakama Nation School",
}
# OSPI's data files shorten or misspell these; the names here follow its own directory of schools.
DISTRICT_NAMES = {
    "02420": "Asotin-Anatone School District", "03052": "Kiona-Benton City School District", "06101": "La Center School District",
    "06114": "Evergreen School District (Clark County)", "13151": "Coulee-Hartline School District",
    "14065": "McCleary School District", "14097": "Lake Quinault School District", "18303": "Bainbridge Island School District",
    "22009": "Reardan-Edwall School District", "23311": "Mary M. Knight School District",
    "25155": "Naselle-Grays River Valley School District", "27001": "Steilacoom Historical School District",
    "28010": "Shaw Island School District", "28137": "Orcas Island School District", "28144": "Lopez Island School District",
    "28149": "San Juan Island School District", "29100": "Burlington-Edison School District",
    "29101": "Sedro-Woolley School District", "29320": "Mount Vernon School District", "31401": "Stanwood-Camano School District",
    "27320": "Sumner-Bonney Lake School District", "32081": "Spokane Public Schools",
    "32361": "East Valley School District (Spokane County)", "32363": "West Valley School District (Spokane County)",
    "33205": "Evergreen School District (Stevens County)", "33206": "Columbia School District (Stevens County)",
    "34003": "North Thurston Public Schools", "36400": "Columbia School District (Walla Walla County)",
    "38126": "LaCrosse School District", "38322": "St. John School District",
    "39090": "East Valley School District (Yakima County)", "39208": "West Valley School District (Yakima County)",
}
# Colleges and regional service agencies appear in OSPI's enrollment file. They are in its state total but are not school districts.
NOT_DISTRICTS = {"27931", "27932", "17937", "17941", "17942", "06701", "06801", "29801", "34801"}
STATEWIDE = {"00000", "OSPI"}

# F-196 activity codes, grouped the way OSPI groups them in its district comparison tool.
ACTIVITY_GROUPS = {
    "Teaching": "27 28 29",
    "Principals and program supervision": "21 23",
    "Student and teacher support": "22 24 25 26 31 32 33 34 35",
    "Building upkeep and utilities": "61 62 63 64 65 66 67 68 69",
    "Central administration": "11 12 13 14 15",
    "Food service": "41 42 44 49",
    "Student transportation": "51 52 53 56 58 59",
    "Technology, printing, debt and other": "72 73 74 75 83 84 85 91",
}
GROUP_OF = {code: group for group, codes in ACTIVITY_GROUPS.items() for code in codes.split()}
# The item number that holds each activity's total, for the Access years.
ACTIVITY_ITEMS = {
    "711": "11", "712": "12", "713": "13", "710": "14", "730": "15", "714": "21", "715": "22", "716": "23", "717": "24",
    "718": "25", "719": "26", "720": "27", "721": "28", "722": "29", "994": "31", "995": "32", "740": "33", "AEK": "34",
    "723": "41", "724": "42", "725": "44", "726": "49", "727": "51", "728": "52", "729": "53", "732": "56", "704": "59",
    "735": "61", "736": "62", "737": "63", "738": "64", "739": "65", "741": "67", "742": "68", "743": "72", "744": "73",
    "745": "74", "746": "75", "748": "83", "749": "84", "750": "85", "751": "91",
}
# F-196 object codes: what the money bought. Codes 0 and 1 move costs between programs and cancel out in every district.
OBJECT_GROUPS = {
    "2": "Salaries of teachers, principals and other certificated staff",
    "3": "Salaries of aides, drivers, office and other classified staff",
    "4": "Employee benefits",
    "5": "Supplies and materials",
    "7": "Purchased services",
    "8": "Travel",
    "9": "Equipment and other capital outlay",
}
TRANSFERS = {"0", "1"}
REVENUE_GROUPS = {
    "1000": "Local property taxes and other local taxes", "2000": "Local fees, meals, gifts and other", "3000": "State", "4000": "State",
    "5000": "Federal", "6000": "Federal", "7000": "Other districts and agencies", "8000": "Other districts and agencies",
    "9000": "Loans, asset sales and transfers",
}
TOTAL_SPENT, ENDING_BALANCE = "532", "439"
FUNDS = {
    "1": "Day-to-day operations", "2": "Buildings and major repairs", "3": "Bond payments",
    "9": "School buses", "8": "Permanent funds",
}



# ---------------------------------------------------------------- reading


def code_of(cell) -> str:
    text = str(int(cell)) if isinstance(cell, float) else str(cell or "").strip()
    return text.zfill(5) if text.isdigit() and len(text) >= 4 else text


def is_code(text: str) -> bool:
    return bool(re.fullmatch(r"\d{5}", text))


def long_year(label: str) -> str:
    """'13-14' and '2019-2020' both become '2013-14' style."""
    start, end = re.fullmatch(r"(?:20)?(\d\d)-(?:20)?(\d\d)", str(label).strip()).groups()
    if (int(start) + 1) % 100 != int(end):
        raise SourceChanged(f"not a school year: {label}")
    return f"20{start}-{end}"


class Ledger:
    """General fund totals and fund totals for every year, straight from filed reports."""

    def __init__(self):
        self.activity = collections.Counter()  # (year, district, group)
        self.objects = collections.Counter()   # (year, district, kind of cost), from 2019-20
        self.revenue = collections.Counter()   # (year, district, source)
        self.spent = collections.Counter()     # (year, district, fund)
        self.balance: dict[tuple, float] = {}  # (year, district)
        self.state_rows = collections.Counter()  # OSPI's own statewide rows in the 2023-24 files

    def item(self, year, district, fund, item, amount) -> None:
        if not is_code(district):
            if item == TOTAL_SPENT and fund == "1":
                self.state_rows[year] += amount
            return
        if item == TOTAL_SPENT and fund in FUNDS:
            self.spent[(year, district, fund)] += amount
        elif item == ENDING_BALANCE and fund == "1":
            self.balance[(year, district)] = amount

    def read_access(self, year: str, body: bytes) -> None:
        if body[:2] == b"PK":
            archive = zipfile.ZipFile(io.BytesIO(body))
            (name,) = archive.namelist()
            body = archive.read(name)
        database = AccessFile(body)

        def rows(pattern: str):
            (table,) = [t for t in database.tables if re.fullmatch(pattern, t)]
            for row in database.rows(table):
                yield {re.sub(" NUMBER$", "", k.upper()): v for k, v in row.items()}

        for row in rows(r"\d{4}Actuals?Item ?Numbers"):
            if row["AMOUNT"]:
                fund, item = str(row["FUND"]), str(row["ITEM"])
                self.item(year, row["CCDDD"], fund, item, row["AMOUNT"])
                if fund == "1" and item in ACTIVITY_ITEMS:
                    self.activity[(year, row["CCDDD"], GROUP_OF[ACTIVITY_ITEMS[item]])] += row["AMOUNT"]
        for row in rows(r"\d{4}ActualsGeneralFundRevenues"):
            if row["AMOUNT"] and str(row["REVENUE"]) in REVENUE_GROUPS:
                self.revenue[(year, row["CCDDD"], REVENUE_GROUPS[str(row["REVENUE"])])] += row["AMOUNT"]

    @staticmethod
    def csv_rows(body: bytes, *names: str):
        reader = csv.reader(io.StringIO(body.decode("utf-8-sig")))
        header = next(reader)
        places = [header.index(n) for n in ("School Year Code", "County District Code", *names, "Amount")]
        for row in reader:
            yield (row[places[0]], code_of(row[places[1]]), *(row[p] for p in places[2:-1]), float(row[places[-1]]))

    def read_csvs(self, items: list[bytes], activities: list[bytes], revenues: list[bytes]) -> None:
        years: dict[str, str] = {}
        for body in items:
            for year, district, fund, item, amount in self.csv_rows(body, "Fund Code", "Item Code"):
                self.item(years.setdefault(year, long_year(year)), district, fund, item, amount)
        for body in activities:
            for year, district, activity, kind, amount in self.csv_rows(body, "Activity Code", "Object Code"):
                if is_code(district):
                    self.activity[(years[year], district, GROUP_OF[activity])] += amount
                    if kind not in TRANSFERS:
                        self.objects[(years[year], district, OBJECT_GROUPS[kind])] += amount
        for body in revenues:
            for year, district, code, amount in self.csv_rows(body, "Revenue Code"):
                if is_code(district) and code in REVENUE_GROUPS:
                    self.revenue[(years[year], district, REVENUE_GROUPS[code])] += amount


def read_matrix(book: Workbook, sheet: str, title: str) -> tuple[dict, dict, dict]:
    """A district by year sheet of the ten-year workbook: values, statewide row, names."""
    rows = book.rows(sheet)
    if title not in [str(c).strip() for c in rows[0] if c]:
        raise SourceChanged(f"{sheet}: title changed to {rows[0]}")
    years = [long_year(y) for y in rows[1][3:]]
    values, statewide, names = {}, {}, {}
    for row in rows[2:]:
        if len(row) < 4:
            continue
        code = code_of(row[1])
        for year, value in zip(years, row[3:]):
            if isinstance(value, float):
                if is_code(code):
                    values[(year, code)] = value
                else:
                    statewide[year] = value
        if is_code(code):
            names[code] = row[2].strip()
    return values, statewide, names


def read_k12(rows: list[list]) -> tuple[str, dict[str, float], dict[str, str], float]:
    """One sheet of the enrollment workbook: label, students by district, names, state total."""
    group = next(i for i, r in enumerate(rows[:5]) if any("K-12 FTE" in str(c) for c in r))
    header = rows[group + 1]
    first = next(i for i, c in enumerate(rows[group]) if "K-12 FTE" in str(c))
    last = first + next(i for i, c in enumerate(header[first:]) if str(c).strip() == "12th")
    grades = [str(c).strip() for c in header[first : last + 1]]
    if grades[-12:] != ["1st", "2nd", "3rd", "4th", "5th", "6th", "7th", "8th", "9th", "10th", "11th", "12th"] or grades[:-12] not in (["K"], ["1/2 K", "FDK"]):
        raise SourceChanged(f"grade columns changed: {grades}")
    code_at = next(i for i, c in enumerate(header) if str(c).strip() == "CCDDD")
    label = next(str(c).strip() for c in rows[group] if c)
    students, names, state = {}, {}, 0.0
    for row in rows[group + 2 :]:
        code = code_of(row[code_at]) if len(row) > last else ""
        if is_code(code):
            total = sum(c for c in row[first : last + 1] if isinstance(c, float))
            if code in STATEWIDE:
                state = total
            else:
                students[code] = total
                names[code] = str(row[code_at + 1]).strip()
    return label, students, names, state


def read_staff(rows: list[list], table: str) -> tuple[dict[str, float], float]:
    if not str(rows[0][0]).startswith(f"{table}:") or str(rows[3][4]).strip() != "FTE":
        raise SourceChanged(f"{table}: layout changed")
    jobs, state = {}, None
    for row in rows[4:]:
        if len(row) > 4 and isinstance(row[4], float):
            if is_code(code_of(row[0])):
                jobs[code_of(row[0])] = row[4]
            elif str(row[1]).strip() == "State Summary":
                state = row[4]
    return jobs, state


def full_name(code: str, short: str) -> tuple[str, str]:
    if code in CHARTERS:
        return CHARTERS[code], "Charter school"
    if code in TRIBAL:
        return TRIBAL[code], "Tribal compact school"
    if code[2] == "9":
        raise SourceChanged(f"new charter or tribal school {code} {short}: add its full name")
    if code not in DISTRICT_NAMES and re.search(r"[(/.]", short):
        raise SourceChanged(f"district name needs a readable form: {code} {short}")
    return DISTRICT_NAMES.get(code, f"{short} School District"), "School district"


# ---------------------------------------------------------------- main


def main() -> None:
    reuse = "--cached" in sys.argv[1:]
    staff_files = [f for book in STAFF_BOOKS.values() for f in (book.values() if isinstance(book, dict) else [book])]
    wanted = [
        TEN_YEAR, SECTION_ONE, COMPARISON, ENROLLMENT, ENROLLMENT_NOW, STAFF_HISTORY, *ACCESS.values(), *ITEM_CSVS,
        *ACTIVITY_CSVS, *REVENUE_CSVS, *staff_files, *PER_STUDENT_TABLES.values(), OBJECT_TABLE,
    ]
    bodies = {url[len(FILES):]: body for url, body in fetch_all([FILES + f for f in wanted], HERE / "tmp", reuse).items()}

    ledger = Ledger()
    for year, file in ACCESS.items():
        ledger.read_access(year, bodies[file])
    ledger.read_csvs(*([bodies[f] for f in files] for files in (ITEM_CSVS, ACTIVITY_CSVS, REVENUE_CSVS)))

    ten_year = Workbook(bodies[TEN_YEAR])
    students, students_state, names = read_matrix(ten_year, "Enrollment", "Enrollment by District")
    published_revenue = read_matrix(ten_year, "REV by District", "General Fund Revenue by District")
    published_spending = read_matrix(ten_year, "EXP by District", "General Fund Expenditures by District")

    history = Workbook(bodies[ENROLLMENT])
    k12, k12_state = {}, {}
    for sheet in history.sheets:
        label, by_district, sheet_names, state = read_k12(history.rows(sheet))
        if not label.startswith(f"FINAL {sheet}"):
            raise SourceChanged(f"enrollment sheet {sheet} is labelled {label!r}, not final")
        k12[sheet], k12_state[sheet] = by_district, state
        for code, short in sheet_names.items():
            names.setdefault(code, short)
    now = Workbook(bodies[ENROLLMENT_NOW])
    label, by_district, sheet_names, state = read_k12(now.rows(now.sheets[0]))
    as_of = datetime.datetime.strptime(label, "%B %Y")
    start = as_of.year if as_of.month >= 9 else as_of.year - 1
    this_year = f"{start}-{(start + 1) % 100:02d}"
    if this_year in k12:
        raise SourceChanged(f"{this_year} is already final in the historical workbook; point ENROLLMENT_NOW at the new year")
    k12[this_year], k12_state[this_year] = by_district, state
    for code, short in sheet_names.items():
        names.setdefault(code, short)

    staff = {year: {} for year in STAFF_BOOKS}
    staff_state = {year: {} for year in STAFF_BOOKS}
    for year, book in STAFF_BOOKS.items():
        whole = Workbook(bodies[book]) if isinstance(book, str) else None
        for table in STAFF_TABLES:
            part = whole or Workbook(bodies[book[table]])
            sheet = next(s for s in part.sheets if s.replace(" ", "").lower() == table.replace(" ", "").lower())
            staff[year][table], staff_state[year][table] = read_staff(part.rows(sheet), table)

    failures = check(ledger, students, students_state, published_revenue, published_spending, k12, k12_state, staff, staff_state, bodies)
    if failures:
        sys.exit("\n".join(failures[:60]) + f"\n{len(failures)} checks failed. Nothing was written.")

    figures = build(ledger, students, students_state, k12, k12_state, as_of, this_year, staff)
    used = {f["government_id"][7:] for f in figures if f["government_id"] != "wa"}
    governments = []
    for code in sorted(used):
        name, detail = full_name(code, names[code])
        governments.append({"id": f"school:{code}", "name": name, "kind": "school", "county": COUNTIES[int(code[:2]) - 1], "detail": detail})
    repeated = [n for n, count in collections.Counter(g["name"] for g in governments).items() if count > 1]
    if repeated:
        sys.exit(f"two districts share a name: {repeated}")

    source, measures = describe(wanted, bodies, this_year, as_of)
    write_source(source, measures, figures, governments)
    print(f"Wrote {len(figures):,} figures for {len(governments)} districts and schools")


def build(ledger, students, students_state, k12, k12_state, as_of, this_year, staff) -> list[dict]:
    figures = []

    def add(district, measure, category, year, value, status="final", through=""):
        if round(value, 2):
            figures.append({
                "government_id": "wa" if district == "wa" else f"school:{district}", "measure_id": measure, "category": category,
                "period_type": "school_year", "period": year, "value": round(value, 2), "status": status, "data_through": through,
            })

    def enrolled(year, district):
        return students_state[year] if district == "wa" else students.get((year, district), 0)

    def add_money(measure, table, per_student=None):
        cells = collections.Counter()
        for (year, district, category), amount in table.items():
            for place in (district, "wa"):
                cells[(year, place, category)] += amount
                cells[(year, place, "")] += amount
        for (year, place, category), amount in cells.items():
            add(place, measure, category, year, amount)
            if per_student and enrolled(year, place):
                add(place, per_student, category, year, amount / enrolled(year, place))

    add_money("school_spending", ledger.activity, "school_spending_per_student")
    add_money("school_spending_by_type", ledger.objects)
    add_money("school_revenue", ledger.revenue, "school_revenue_per_student")
    add_money("school_spending_all_funds", {(y, d, FUNDS[f]): v for (y, d, f), v in ledger.spent.items()})
    balances = collections.Counter()
    for (year, district), amount in ledger.balance.items():
        add(district, "school_fund_balance", "", year, amount)
        balances[year] += amount
    for year, amount in balances.items():
        add("wa", "school_fund_balance", "", year, amount)

    for (year, district), count in students.items():
        add(district, "school_enrollment", "", year, count)
    for year, count in students_state.items():
        add("wa", "school_enrollment", "", year, count)
    for year, by_district in k12.items():
        extra = ("partial", as_of.strftime("%Y-%m")) if year == this_year else ("final", "")
        for district, count in by_district.items():
            if district not in NOT_DISTRICTS:
                add(district, "school_enrollment_k12", "", year, count, *extra)
        add("wa", "school_enrollment_k12", "", year, k12_state[year], *extra)

    for year, tables in staff.items():
        cells = collections.Counter()
        for district in {d for table in tables.values() for d in table if d not in NOT_DISTRICTS}:
            teachers, educators, leaders, others = (tables[t].get(district, 0) for t in ("Table 19", "Table 34B", "Table 36B", "Table 38B"))
            jobs = {
                "Teachers": teachers,
                "Other professional staff, including counselors and nurses": educators - teachers,
                "Principals and administrators": leaders,
                "Support staff, including aides, drivers and cooks": others,
            }
            for category, count in jobs.items():
                for place in (district, "wa"):
                    cells[(place, category)] += count
                    cells[(place, "")] += count
        for (place, category), count in cells.items():
            add(place, "school_staff", category, year, count)
    return figures


# ---------------------------------------------------------------- checks


def check(ledger, students, students_state, published_revenue, published_spending, k12, k12_state, staff, staff_state, bodies) -> list[str]:
    failures: list[str] = []

    def same(what, mine, theirs, tolerance):
        if mine is None or theirs is None or abs(mine - theirs) > tolerance:
            failures.append(f"{what}: this extract has {mine}, OSPI publishes {theirs}")

    spending, by_activity, revenue = collections.Counter(), collections.Counter(), collections.Counter()
    for (year, district, fund), amount in ledger.spent.items():
        if fund == "1":
            spending[(year, district)] += amount
    for (year, district, _), amount in ledger.activity.items():
        by_activity[(year, district)] += amount
    for (year, district, _), amount in ledger.revenue.items():
        revenue[(year, district)] += amount
    years = sorted({y for y, _ in spending})

    # 1. Every district's activities add to the total it filed, and both match the ten-year workbook.
    #    Ten cents, because OSPI's 2024-25 CSV files round their largest amounts to one decimal.
    for key in spending.keys() | by_activity.keys():
        same(f"spending by activity {key}", by_activity[key], spending[key], 0.10)
    for name, mine, (theirs, _, _) in (("spending", spending, published_spending), ("revenue", revenue, published_revenue)):
        for key in {k for k in mine if k[0] > "2013-14"} | {k for k, v in theirs.items() if v}:
            same(f"{name} {key}", mine[key], theirs.get(key, 0), 0.10)

    # 2. State totals match "Section One" of OSPI's Financial Reporting Summary, back to 2013-14.
    section = Workbook(bodies[SECTION_ONE])

    def by_label(sheet):
        out = {}
        for row in section.rows(sheet):
            cells = [c for c in row if c is not None]
            match = re.fullmatch(r"(?:20)?(\d\d)[-–](\d\d)", str(cells[0]).strip()) if cells else None
            if match:
                out[f"20{match[1]}-{match[2]}"] = cells[1:]
        return out

    money, per_student, balance = by_label("Table 1"), by_label("Table 2"), by_label("Table 9")
    print("school year  districts  general fund spending  OSPI Section One      per student  OSPI       fund balance   OSPI")
    for year in years:
        total = sum(v for (y, _), v in spending.items() if y == year)
        total_revenue = sum(v for (y, _), v in revenue.items() if y == year)
        total_balance = sum(v for (y, _), v in ledger.balance.items() if y == year)
        enrolled = students_state[year]
        print(f"{year}      {sum(y == year for y, _ in spending):>5}   {total:>18,.0f}  {money[year][0]:>18,.0f}   {total / enrolled:>10,.2f}  "
              f"{per_student[year][2]:>9,.2f}  {total_balance:>13,.0f}  {balance[year][0]:>13,.0f}")
        same(f"state spending {year}", total, money[year][0], 1)
        same(f"state revenue {year}", total_revenue, money[year][2], 1)
        # Section One counts 9.97 more students in 2024-25 than the ten-year workbook, which moves that year by 17 cents.
        same(f"state spending per student {year}", total / enrolled, per_student[year][2], 0.18 if year == "2024-25" else 0.02)
        same(f"state fund balance {year}", total_balance, balance[year][0], 1)
        same(f"students {year}", sum(v for (y, _), v in students.items() if y == year), enrolled, 1)
        if year in ledger.state_rows:
            same(f"statewide row inside the {year} file", total, ledger.state_rows[year], 1)
    if years != sorted(students_state) or years[0] != "2013-14":
        failures.append(f"spending covers {years} but enrollment covers {sorted(students_state)}")

    # 3. Spending by fund matches Section One, table 8, for the latest year.
    lines = {str(r[0]).strip(): r for r in ([c for c in row if c is not None] for row in section.rows("Table 8")) if r}
    for fund, label in (("1", "General"), ("2", "Capital Projects"), ("3", "Debt Service"), ("9", "Transportation Vehicle"), ("8", "Permanent Fund")):
        same(f"fund {label}", sum(v for (y, _, f), v in ledger.spent.items() if (y, f) == (years[-1], fund)), lines[label][1], 1)
    all_funds = sum(v for (y, _, _), v in ledger.spent.items() if y == years[-1])
    same("all governmental funds", all_funds, lines["Total Governmental Funds"][1], 1)
    print(f"All funds {years[-1]}: {all_funds:,.2f}; OSPI: {lines['Total Governmental Funds'][1]:,.2f}")

    # 4. District figures match OSPI's own per-student tables for three years, and its activity groups for the latest.
    compared = 0
    for year, file in PER_STUDENT_TABLES.items():
        book = Workbook(bodies[file])
        rows = book.rows(book.sheets[0])
        head = next(r for r in rows if any("District Name" in str(c) for c in r))
        at = next(i for i, c in enumerate(head) if str(c).strip() == "Enrollment")
        for row in rows:
            code = code_of(row[0]) if row else ""
            if code.startswith("123"):
                continue  # OSPI's subtotals by district size, numbered 12340 to 12350
            if is_code(code) and len(row) > at + 4 and isinstance(row[at], float) and row[at]:
                compared += 1
                same(f"spending per student {year} {code}", spending[(year, code)] / students[(year, code)], row[at + 2], 0.01)
                same(f"revenue per student {year} {code}", revenue[(year, code)] / students[(year, code)], row[at + 4], 0.01)
    print(f"Per-student spending and revenue compared with OSPI's tables for {compared} district-years")
    if compared < 600:
        failures.append(f"only {compared} district-years found in OSPI's per-student tables")

    tool = [[c for c in r if c is not None] for r in Workbook(bodies[COMPARISON]).rows("General Fund Data by Dist")]
    groups = {
        "Total Teaching": "Teaching", "Total Building Administration": "Principals and program supervision",
        "Total Student and Teaching Support": "Student and teacher support", "Total Maintenance and Operations": "Building upkeep and utilities",
        "Total Central Administration": "Central administration", "Total Food Service": "Food service",
        "Total Transportation": "Student transportation", "Total Other": "Technology, printing, debt and other",
    }
    seen = {str(r[0]).strip(): r for r in tool if r}
    for label, group in groups.items():
        mine = sum(v for (y, _, g), v in ledger.activity.items() if (y, g) == (years[-1], group))
        same(f"activity group {group}", mine, seen[label][1], 1)

    # 5. Spending by object adds to the total every district filed. It matches OSPI's table for each district in 2019-20,
    #    and Section One, table 6, for the latest year.
    by_object = collections.Counter()
    for (year, district, _), amount in ledger.objects.items():
        by_object[(year, district)] += amount
    for key in {k for k in spending if k[0] >= OBJECT_TABLE_YEAR} | by_object.keys():
        same(f"spending by object {key}", by_object[key], spending[key], 0.10)
    book = Workbook(bodies[OBJECT_TABLE])
    rows = book.rows(book.sheets[0])
    places = {OBJECT_GROUPS[str(int(c))]: i for i, c in enumerate(rows[1]) if isinstance(c, float)}
    if len(places) != len(OBJECT_GROUPS):
        raise SourceChanged(f"{OBJECT_TABLE}: columns changed to {rows[1]}")
    checked = {code_of(row[0]): row for row in rows[2:] if row and is_code(code_of(row[0])) and len(row) > max(places.values())}
    for code in {d for y, d in by_object if y == OBJECT_TABLE_YEAR}:
        for group, at in places.items():
            theirs = checked[code][at] if code in checked else None
            same(f"object {group} {OBJECT_TABLE_YEAR} {code}", ledger.objects[(OBJECT_TABLE_YEAR, code, group)], theirs, 0.02)
    labels = ["Certificated Salaries", "Classified Salaries", "Employee Benefits", "Supplies and Instructional Materials",
              "Purchased Services", "Travel", "Capital Outlay"]
    lines = {str(r[0]).strip(): r for r in ([c for c in row if c is not None] for row in section.rows("Table 6")) if r}
    for label, group in zip(labels, OBJECT_GROUPS.values()):
        same(f"object {group}", sum(v for (y, _, g), v in ledger.objects.items() if (y, g) == (years[-1], group)), lines[label][1], 1)
    print(f"Spending by object compared with OSPI's {OBJECT_TABLE_YEAR} table for {len(checked)} districts, and with Section One for {years[-1]}")

    # 6. K-12 enrollment adds up to OSPI's state row in every year.
    for year, by_district in k12.items():
        same(f"K-12 students {year}", sum(by_district.values()), k12_state[year], max(5, 0.0005 * k12_state[year]))
        if not 300 <= len(by_district) <= 330:
            failures.append(f"K-12 students {year}: {len(by_district)} rows")

    # 7. Staff add up to OSPI's state row and to its separate historical table.
    past = {}
    for row in Workbook(bodies[STAFF_HISTORY]).rows("Table 2"):
        cells = [c for c in row if c is not None]
        match = re.fullmatch(r"(20\d\d)[-–](\d\d)", str(cells[0]).strip()) if cells else None
        if match and len(cells) == 13:
            past[f"{match[1]}-{match[2]}"] = cells
    for year, tables in staff.items():
        for table, jobs in tables.items():
            same(f"staff {table} {year}", sum(jobs.values()), staff_state[year][table], 1)
        same(f"classified staff {year}", staff_state[year]["Table 38B"], past[year][11], 1)
        same(f"certificated administrators {year}", staff_state[year]["Table 36B"], past[year][1] + past[year][3], 1)
        same(f"certificated instructional staff {year}", staff_state[year]["Table 34B"], past[year][5] + past[year][7], 1)
    return failures


# ---------------------------------------------------------------- descriptions


def describe(files: list[str], bodies: dict[str, bytes], this_year: str, as_of: datetime.datetime) -> tuple[dict, list[dict]]:
    source = {
        "id": "school_finance",
        "title": "School district finance, enrollment and staffing (F-196, P-223 and S-275 reports)",
        "publisher": "Washington Office of Superintendent of Public Instruction",
        "url": FINANCE_PAGE,
        "retrieved_at": datetime.date.today().isoformat(),
        "data_through": as_of.strftime("%Y-%m"),
        "covers": (
            "Every school district, charter school and tribal compact school that files with the state. Money and the enrollment behind "
            "per-student figures: 2013-14 to 2025-26, all final. K-12 enrollment: 2001-02 to 2025-26 final, and "
            f"{this_year} so far through {as_of:%B %Y}. Staff: 2019-20 to 2025-26. A school year's books run from September 1 to August 31."
        ),
        "leaves_out": (
            "Private schools, individual schools inside a district, and regional educational service districts. General fund figures leave "
            "out construction, bond payments, school bus purchases and student club accounts. Technical colleges and service districts that "
            "enroll high school students are in the state enrollment total but are not listed one by one. Figures are not adjusted for inflation."
        ),
        "update_cadence": "Finance and final enrollment each December. Current-year enrollment monthly.",
        "known_issues": [
            "OSPI's 2023-24 files include a statewide row next to the districts. Adding every row doubles the total. That row is left out here and used as a check.",
            "Section One of OSPI's 2025-26 summary divides some statewide amounts (tables 5 and 8) by the 2024-25 enrollment. Per-student figures here use 2025-26 enrollment, as OSPI's tables 2 and 4 do.",
            "OSPI's 2024-25 data files round the largest amounts to the nearest ten cents, so a few districts differ from its workbook by less than a dime.",
        ],
        "related_pages": [DATA_PAGE, STAFF_PAGE],
        "files": [{"url": FILES + f, "sha256": hashlib.sha256(bodies[f]).hexdigest()} for f in files],
    }

    def measure(mid, label, basis, unit, definition):
        return {"id": mid, "label": label, "basis": basis, "unit": unit, "definition": definition, "source_id": "school_finance"}

    per_student = (
        "Divided by OSPI's total enrollment for the same year: average full-time-equivalent K-12 students, plus transition to kindergarten, "
        "Running Start, dropout reengagement, skill centers, students in state institutions and special education children from birth to five. That "
        "count is a few percent higher than K-12 enrollment, so dividing by K-12 enrollment gives a larger number. "
    )
    general = (
        "The general fund pays for running schools: staff, supplies, utilities, meals and bus service. It leaves out construction, "
        "bond payments, buying school buses and student club accounts. "
    )
    measures = [
        measure("school_spending_per_student", "Spending per student", "filed_actual", "usd",
                "General fund spending divided by students. " + general + per_student +
                "It includes state and federal money. Very small districts show very large figures. Not adjusted for inflation."),
        measure("school_revenue_per_student", "Revenue per student", "filed_actual", "usd",
                "General fund revenue divided by students, from all sources, including other financing sources such as loans and asset sales. " + per_student),
        measure("school_spending", "Total spending, general fund", "filed_actual", "usd",
                "What the district reported spending from its general fund in the school year. " + general +
                "Categories follow OSPI's activity groups. Teaching covers classroom teaching, extracurricular activities and payments to other "
                "districts. Student and teacher support covers counseling, health, libraries, safety, training and curriculum. Central "
                "administration covers the board, superintendent, business, personnel and public relations offices. A category can be negative "
                "when costs are charged to other programs."),
        measure("school_spending_by_type", "Spending by what it paid for, general fund", "filed_actual", "usd",
                "The same general fund spending as Total spending, split by what the money bought instead of by activity. Categories follow the "
                "objects of expenditure in OSPI's accounting manual. Certificated staff are in jobs that require a state education certificate, "
                "such as teachers, principals and counselors. Classified staff are in jobs that do not. Purchased services covers contractors, "
                "utilities, insurance, rentals and similar costs. Add both salary lines and employee benefits to get the cost of pay and "
                "benefits. Starts in 2019-20."),
        measure("school_revenue", "Total revenue, general fund", "filed_actual", "usd",
                "Money the general fund took in during the school year, by source. State combines general and special purpose funding. Local "
                "property taxes here come mainly from the voter-approved enrichment levy. Levies for buildings and bonds go to other funds. The total includes loans, asset sales and transfers in, as "
                "OSPI's district totals do."),
        measure("school_spending_all_funds", "Total spending, including construction and debt", "filed_actual", "usd",
                "Spending from all five governmental funds: general, capital projects, debt service, transportation vehicle and permanent. A building "
                "paid for with bonds counts once when it is built and again as the bonds are repaid, so do not read a multi-year sum as the cost of "
                "schooling. Student club accounts and trust funds are left out."),
        measure("school_fund_balance", "Year-end savings, general fund", "filed_actual", "usd",
                "Ending total fund balance of the general fund on August 31. It includes money that is restricted or set aside, so not all of it is "
                "free to spend. A negative figure means the fund ended the year in deficit."),
        measure("school_enrollment", "Students, as counted for per-student figures", "count", "students",
                "OSPI's total enrollment used for per-student finance. Average full-time-equivalent K-12 students plus transition to kindergarten, "
                "Running Start, dropout reengagement, skill centers, state institutions and special education children from birth to five. A half-time "
                "student counts as half, except that the youngest special education children are counted by head."),
        measure("school_enrollment_k12", "K-12 students", "count", "students",
                "Average full-time-equivalent students in kindergarten through grade 12 for the year, from the P-223 report, including alternative "
                "learning programs. It leaves out Running Start and transition to kindergarten. A half-time student counts as half. Until about "
                "2016-17 many kindergartners attended half days and counted as half, which makes earlier years look smaller. OSPI's final 2019-20 "
                "figures use actual counts through March and projections after schools closed. Use this for enrollment trends."),
        measure("school_staff", "Staff, full-time equivalent", "count", "fte",
                "Full-time-equivalent jobs held on October 1, from OSPI's final personnel summary reports (tables 19, 34B, 36B and 38B). A half-time "
                "job counts as half. Contracted professional staff, such as some therapists, are counted. People hired after October 1 and certificated staff on paid leave are left out."),
    ]
    return source, measures


if __name__ == "__main__":
    main()
