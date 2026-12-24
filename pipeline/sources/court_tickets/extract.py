"""Traffic tickets filed in district and municipal courts: the whole state, who wrote them, and each city.

The state courts' yearly report lost King County District Court on November 2, 2020. That court prints its own counts for
2020, 2021, 2022 and 2025, so those years are whole again. Nobody publishes its traffic count for 2023 or 2024.
Camera tickets are filed as parking (RCW 46.63.220), so none of these are camera tickets.
"""
import hashlib
import io
import json
import re
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET
import zipfile
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path
from urllib.request import Request, urlopen

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1]))
from contract import SOURCES, slug, write_source

COURTS = "https://www.courts.wa.gov/caseload/content/"
KING = "https://cdn.kingcounty.gov/-/media/king-county/courts/district-court/misc-documents/king-county-district-court-2025-annual-report.pdf"
SHORELINE = "http://cosweb.ci.shoreline.wa.us/uploads/attachments/cmo/councilupdatesattachements/"
URLS = {
    **{str(y): f"{COURTS}archive/clj/Annual/{y}.pdf" for y in range(2015, 2026)},
    "excel": COURTS + "edr/clj/annual/RPT01Annual.xlsx",
    "king2025": KING, "king2022": SHORELINE + "2023/20230203/kcdcreport.pdf", "king2021": SHORELINE + "2022/20220311/kcdc.pdf",
}
# "Infraction - Traffic" in the court's own reports. The tables are pictures, so they were read by eye from these editions.
# Each table's other rows were added up against its printed total: 134,105, 139,785, 137,485 and 277,884.
KING_COURT = {2020: 60_914, 2021: 61_541, 2022: 54_201, 2025: 94_194}
KING_DIGESTS = {
    "king2021": "fb29eb03dd43f56455a54b6f509fce724595e2a2ac582fdbfbfbdc299b1eee5b",
    "king2022": "83c5bfdbef5bd3efe3b784e2ad6b62633d272161c8c7a3d32f365495fe1cb87d",
    "king2025": "6a74f24961207de8717acbdd61f621597b497c67226cd4bf2c99e594296c0cbc",
}
OLD_TOTAL_2025 = 468_942
TOTALS = {2015: 810_635, 2016: 715_216, 2017: 710_067, 2018: 738_746, 2019: 706_773, 2020: 473_084, 2021: 364_136,
          2022: 346_999, 2023: 427_240, 2024: 465_879, 2025: 507_314}
# Labels in the reports that are not a city's usual name. None means more than one city, or not a city.
NAMES = {"lake-forest-pk": "lake-forest-park", "e-wenatchee": "east-wenatchee", "du-pont": "dupont", "w-richland": "west-richland",
         "everson-nooksack": None, "moxee-city": "moxee", "goldbar": "gold-bar", "s-prairie": "south-prairie",
         "n-bonneville": "north-bonneville", "vashon-island": None, "union-town": "uniontown", "yelm-trials": "yelm",
         "tenino-trials": "tenino", "beaux-arts": "beaux-arts-village", "sea-tac": "seatac", "mossy-rock": "mossyrock", "mt-vernon": "mount-vernon"}
# The new 2025 report counts these cities' district court tickets under their county. The old report, which still ran in 2025, has them.
OLD_REPORT_2025 = {"...Edgewood M": 449, "...Eatonville M": 227, "...University Place M": 475, ".Oakville M": 54}
CITY_ROWS = {".Steilacoom (CST)", ".University Place"}  # City courts whose label lacks the usual M.
MEASURES = {
    "tickets_filed": ("Traffic tickets filed in court",
        "Notices of traffic infraction filed in district and municipal courts. Written by officers. Excludes parking, camera tickets and crimes such as drunk driving. "
        "2023 and 2024 leave out King County District Court. The two categories add up to the total."),
    "tickets_filed_by_officer": ("Traffic tickets filed outside King County, by who wrote them",
        "City police cases are filed under a city's name. The rest are filed by the State Patrol, sheriffs and other state and county officers. King County is left out because its district court mixes the two."),
    "city_tickets_filed": ("Traffic tickets filed under a city's name",
        "Traffic infractions a court filed for one city, 2015 and 2025. Leaves out tickets that troopers and deputies wrote there, and cities whose cases went to King County District Court in 2025."),
}


def check(actual, expected, label):
    if actual != expected:
        raise ValueError(f"{label}: {actual} vs {expected}")


def fetch(name):
    with urlopen(Request(URLS[name], headers={"User-Agent": "civic-data-client/1.0"}), timeout=110) as response:
        return response.read()


def court_rows(year, pdf, total=None):
    """(county, court, is a city, traffic infractions) for every court in the Cases Filed table."""
    with tempfile.NamedTemporaryFile(suffix=".pdf") as file:
        file.write(pdf)
        file.flush()
        text = subprocess.run(["pdftotext", "-layout", file.name, "-"], check=True, capture_output=True, text=True).stdout
    inside, county, rows, printed, counties = False, None, [], {}, {}
    for line in text.split("\n"):
        if re.match(rf"\s*[A-Z][A-Za-z/ -]+ - {year} Annual", line):
            inside = line.strip().startswith("Cases Filed")
        elif inside and (m := re.match(r"\s*(\S.*?)\s{2,}((?:[\d,]+\s+){10}[\d,]+)\s*$", line)):
            label, n = m[1], int(m[2].split()[0].replace(",", ""))
            if label in (".State/County", ".Municipal", "Municipal Courts", "State Total"):
                printed.setdefault(label, n)
            elif re.match(r"[A-Z].* County$", label):
                counties[label[:-7]] = n
            elif not label.endswith("Total"):
                city = label.startswith("...") or label in CITY_ROWS or bool(re.search(r" (M|TVB)( |$)", label))
                rows.append((county, label, city, n))
        elif inside and (m := re.match(r"\s*([A-Z][A-Za-z ]+?) County\s*$", line)):
            county = m[1]
    total = total or TOTALS[year]
    check(sum(r[3] for r in rows), total, f"courts {year}")
    check(printed["State Total"], total, f"state total {year}")
    check(sum(r[3] for r in rows if r[2]), printed[".Municipal"] + printed["Municipal Courts"], f"cities {year}")
    check({c: sum(r[3] for r in rows if r[0] == c) for c in counties}, counties, f"counties {year}")
    return rows


def excel_rows(data):
    with zipfile.ZipFile(io.BytesIO(data)) as book:
        strings = ["".join(s.itertext()) for s in ET.fromstring(book.read("xl/sharedStrings.xml"))]
        sheet = []
        for row in ET.fromstring(book.read("xl/worksheets/sheet1.xml")).iterfind(".//{*}row"):
            cells = {c.get("r")[0]: strings[int(v)] if c.get("t") == "s" else v for c in row if (v := c.findtext("{*}v")) is not None}
            if cells:
                sheet.append(cells)
    check([sheet[1]["A"], sheet[3]["D"], sheet[-1]["A"]], ["Summary - Cases Filed Annual Report, 2025", "Traffic Infractions", "Statewide Total:"], "the state's new report has a new year or layout")
    rows, county = [], None
    for r in sheet[4:-1]:
        county = r.get("A") or county
        if r.get("B"):
            rows.append((county, r["B"], r.get("C", ""), int(float(r["D"]))))
    check(sum(r[3] for r in rows), TOTALS[2025], "courts 2025")
    check(sum(r[3] for r in rows if "KCDC" in r[1]), 0, "King County District Court is back in the state report")
    # Pierce County District Court lists 227 tickets with no place. They count as written by state or county officers.
    check([r[3] for r in rows if not r[2] and r[3]], [227], "tickets without a place")
    return rows


def city_id(label, known):
    name = slug(re.sub(r" (M|TVB)( .*)?$| \(.*$", "", re.sub(r"^(CITY|TOWN) OF ", "", label.strip(". "))))
    name = NAMES.get(name, name)
    if name and f"city:{name}" not in known:
        raise ValueError(f"no city named {label}")
    return name and f"city:{name}"


def main():
    with ThreadPoolExecutor(4) as pool:
        data = dict(zip(URLS, pool.map(fetch, URLS)))
    for name, digest in KING_DIGESTS.items():
        check(hashlib.sha256(data[name]).hexdigest(), digest, f"{name} changed, read its table again")
    known = {g["id"] for path in SOURCES.glob("*/governments.json") for g in json.loads(path.read_text())}
    figures, notes = [], []

    def emit(mid, year, n, category="", area="wa", partial=False):
        figures.append(dict(government_id=area, measure_id=mid, category=category, period_type="calendar_year", period=str(year), value=n,
                            status="partial" if partial else "final", data_through=f"{year}-12" if partial else ""))

    king = lambda r: r[0] == "King" and (r[1] in (".King D", ".King E-Court") or r[1].startswith("..."))
    for y in range(2015, 2026):
        cities = defaultdict(int)
        if y < 2025:
            rows = court_rows(y, data[str(y)])
            inside, outside = sum(r[3] for r in rows if king(r)), [r for r in rows if r[0] != "King"]
            check(inside > 0, y <= 2020, f"King County District Court in the {y} report")
            by_city = sum(r[3] for r in outside if r[2])
            for r in rows:
                if r[2]:
                    cities[city_id(r[1], known)] += r[3]
        else:
            rows = excel_rows(data["excel"])
            inside, outside = 0, [r for r in rows if r[0] != "King"]
            by_city = sum(r[3] for r in outside if re.match("(CITY|TOWN) OF ", r[2]))
            for r in rows:
                if re.match("(CITY|TOWN) OF ", r[2]) and "KCDC" not in r[1]:
                    cities[city_id(r[2], known)] += r[3]
            older = {r[1]: r[3] for r in court_rows(2025, data["2025"], OLD_TOTAL_2025) if r[1] in OLD_REPORT_2025}
            check(older, OLD_REPORT_2025, "cities in the old 2025 report")
            for label, n in older.items():
                cities[city_id(label, known)] += n
            by_city += sum(older.values())  # Moved out of the state and county officers' count, so the total stays the same.
        court, others = KING_COURT.get(y, inside), TOTALS[y] - inside
        emit("tickets_filed", y, others + court, partial=not court)
        emit("tickets_filed", y, others, "All other courts")
        if court:
            emit("tickets_filed", y, court, "King County District Court")
        emit("tickets_filed_by_officer", y, by_city, "City police")
        emit("tickets_filed_by_officer", y, sum(r[3] for r in outside) - by_city, "Troopers, sheriffs and other state and county officers")
        if y in (2015, 2025):
            for city, n in cities.items():
                if city:
                    emit("city_tickets_filed", y, n, area=city)
        print(y, others + court, "city", by_city, "" if court else "without King County District Court")

    def note(mid, year, words, kind="context", area="wa"):
        notes.append(dict(government_id=area, measure_id=mid, category="", period=str(year), kind=kind, note=words))
    note("tickets_filed", 2020, "The state report has 44,067 tickets from King County District Court, through November 2. We use the court's own count for the whole year, 60,914.")
    left_out = "Leaves out King County District Court, which published no traffic count for this year. It had 54,201 in 2022 and 94,194 in 2025. "
    note("tickets_filed", 2023, left_out + "Tacoma Municipal Court left the state's old report in October.", "series_break")
    note("tickets_filed", 2024, left_out + "Tacoma is missing all year, and ten more courts left the old report during the year.", "series_break")
    note("tickets_filed", 2025, "From the state's new report, which has the courts that left the old one. For courts in both 2025 reports, the counts differ by less than 0.1%.")
    write_source(
        dict(id=HERE.name, title="Traffic tickets filed in court", publisher="Washington Courts and King County District Court", url="https://www.courts.wa.gov/caseload/?fa=caseload.showIndex&level=d&freq=a",
             urls=URLS, retrieved_at=date.today().isoformat(), data_through="2025-12-31", update_cadence="Annual",
             covers="Traffic infractions filed in district and municipal courts, 2015 to 2025, from the state courts' yearly report and King County District Court's own reports.",
             leaves_out="Warnings, parking, camera tickets, crimes such as drunk driving, tribal and federal courts, and what each ticket was for. King County District Court's count for 2023 and 2024 was not published."),
        [dict(id=k, label=a, basis="count", unit="offenses", definition=b, source_id=HERE.name) for k, (a, b) in MEASURES.items()], figures, notes=notes)
    print(len(figures), "figures")


if __name__ == "__main__":
    main()
