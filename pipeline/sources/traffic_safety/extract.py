"""Annual crash and court totals. Validate PDF transcriptions against pinned official editions."""
import csv
import hashlib
import io
import json
import sys
import time
import xml.etree.ElementTree as ET
import zipfile
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path
from urllib.request import Request, urlopen

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1]))
from contract import government_id, write_source
from sources.traffic_safety import fars

PORTAL = "https://remoteapps.wsdot.wa.gov/highwaysafety/collision/data/portal/public/"
SUMMARY = (PORTAL + "Api/CrashDataPortalService/GetPublicPortalTZSummaryByPriority?rptCategory=Summary%20Reports"
           "&rptName=TZ%20Fatalities%20and%20Suspected%20Serious%20Injuries%20by%20Year%20(xlsx)&rptTZGroupBy=")
COURTS = "https://www.courts.wa.gov/caseload/"
URLS = {
    "Statewide": SUMMARY + "Statewide", "County": SUMMARY + "County",
    "columns": PORTAL + "Scripts/ContentCode/generateExcelTZSummary.js?v=20260226",
    "chart": "https://app.leg.wa.gov/committeeschedules/Home/Document/292638",
    "plan": "https://wtsc.wa.gov/wp-content/uploads/dlm_uploads/2026/08/WA_FFY-27-29-Triennial-Highway-Safety-Plan_V2.pdf",
    "changes": COURTS + "?fa=caseload.showIndex&level=d&freq=a",
    "excel": COURTS + "content/edr/clj/annual/RPT01Annual.xlsx",
    **{f"court{y}": COURTS + f"content/archive/clj/Annual/{y}.pdf" for y in range(1998, 2025)},
    **{f"fars{y}": fars.URL.format(y) for y in range(1975, 2025)},
}
# WTSC slide 2, deaths involving non-impaired and impaired drivers, respectively.
CHART = [(297, 254), (268, 268), (286, 277), (284, 255), (285, 253),
         (293, 281), (324, 350), (355, 388), (400, 409), (388, 349)]
PLAN = {2023: 809, 2024: 737, 2025: 659}  # FFY 2027-29 plan, PDF page 18, All Fatalities.
DEFINITIONS = {
    "traffic_deaths": ("Traffic deaths reported by the Traffic Safety Commission",
        "Statewide WTSC counts. Use for the recent state trend. 2025 is preliminary. The federal release and WSDOT engineering series differ."),
    "traffic_deaths_fars": ("Traffic deaths in federal crash records",
        "NHTSA FARS annual crash files. Sum FATALS by crash county in Washington. Deaths within 30 days of a motor vehicle traffic crash on a public trafficway. The 2024 federal file differs from WTSC."),
    "traffic_deaths_wsdot": ("Traffic deaths in transportation department records",
        "WSDOT Target Zero fatalities by crash county. WSDOT uses engineering criteria, including different rules for natural disasters and private ways. Do not mix with WTSC or federal counts."),
    "traffic_serious_injuries": ("People with suspected serious injuries",
        "WSDOT Target Zero suspected serious injuries by crash county. Counts people, not crashes or confirmed hospital diagnoses."),
    "traffic_infractions": ("Traffic infractions filed in court",
        "District and municipal court Cases Filed, traffic infractions only. Excludes parking and criminal traffic cases. Includes pedestrian violations. Court coverage changes. Seattle reports camera tickets with parking since November 2008."),
    "traffic_infractions_outside_king": ("Traffic infractions filed outside King County",
        "Same filing reports less all King County courts. Other courts also changed systems. Filings cannot establish the number of tickets written by police."),
}


def check(actual, expected, label):
    if actual != expected:
        raise ValueError(f"{label}: {actual} vs {expected}")


def fetch(name):
    request = Request(URLS[name], headers={"User-Agent": "civic-data-client/1.0"})
    for attempt in range(3):
        try:
            with urlopen(request, timeout=55) as response:
                data = response.read()
            break
        except OSError:
            if attempt == 2:
                raise
            time.sleep(1 + attempt)
    if name.startswith("fars"):
        return fars.fatalities(data)
    if name in ("Statewide", "County"):
        return json.loads(json.loads(data))
    if name in ("excel", "columns", "changes"):
        return data
    return hashlib.sha256(data).hexdigest()


def enhanced(data):
    with zipfile.ZipFile(io.BytesIO(data)) as book:
        names = [s.get("name") for s in ET.fromstring(book.read("xl/workbook.xml")).iterfind(".//{*}sheet")]
        check(names, ["Case Filed", "Footnote", "Splash Page Note"], "enhanced court sheets")
        strings = ["".join(s.itertext()) for s in ET.fromstring(book.read("xl/sharedStrings.xml"))]
        rows = []
        for row in ET.fromstring(book.read("xl/worksheets/sheet1.xml")).iterfind(".//{*}row"):
            d = {}
            for c in row:
                v = c.findtext("{*}v")
                if v is not None:
                    d[c.get("r")[0]] = strings[int(v)] if c.get("t") == "s" else v
            if d:
                rows.append(d)
    check(len(rows), 348, "Excel row count")
    check(rows[1]["A"], "Summary - Cases Filed Annual Report, 2025", "replace rolling report after next release")
    check(rows[3]["D"], "Traffic Infractions", "court column")
    check(rows[-1]["A"], "Statewide Total:", "court total")
    counties, subtotal = {}, 0
    kcdc = [int(r["D"]) for r in rows if "KCDC" in r.get("B", "")]
    check(kcdc, [0] * 6, "King District traffic reporting changed")
    for row in rows[4:-1]:
        if "B" in row:
            subtotal += int(row["D"])
        else:
            check(subtotal, int(row["D"]), row["A"])
            counties[row["A"]] = subtotal
            subtotal = 0
    check(sum(counties.values()), int(rows[-1]["D"]), "enhanced statewide")
    return counties


def main():
    with ThreadPoolExecutor(6) as pool:
        data = dict(zip(URLS, pool.map(fetch, URLS)))
    check(data["chart"], "7d27c22e75c27a235cd4c95b8f967ab8eac5cb2324d9e24b2ad62e9578a06d72", "WTSC chart")
    check(data["plan"], "6100057581da003a9aafd558daeeb41a4053be8ed44aa090512e22555f2205e7", "WTSC plan")
    check(b'"Fatal Crashes", "Fatalities"' in data["columns"], True, "WSDOT fatalities column")
    check(b'"Suspected Serious Injury Crashes", "Suspected Serious Injuries"' in data["columns"], True, "injury column")
    check(b"RPT01Annual.xlsx" in data["changes"], True, "enhanced report link")
    figures, notes = [], []

    def emit(mid, year, n, area="wa", provisional=False):
        figures.append(dict(government_id=area, measure_id=mid, category="", period_type="calendar_year",
                            period=str(year), value=n, status="provisional" if provisional else "final", data_through=""))

    def note(mid, year, message, area="wa", kind="series_break"):
        notes.append(dict(government_id=area, measure_id=mid, category="", period=str(year), kind=kind, note=message))

    commission = {year: sum(v) for year, v in enumerate(CHART, 2015)}
    check([commission[y] for y in (2023, 2024)], [PLAN[2023], PLAN[2024]], "WTSC overlap")
    commission.update(PLAN)
    for y, total in commission.items():
        emit("traffic_deaths", y, total, provisional=y == 2025)
    note("traffic_deaths", 2024, "WTSC reports 737. The federal annual file has 730. WSDOT counts 734 under its own criteria. The seven-death federal difference is unresolved.", kind="context")

    counties = sorted({r["Jurisdiction"] for r in data["County"]})
    check(len(counties), 39, "WSDOT counties")
    ids = {name: government_id("county", name) for name in counties}
    state = {r["Year"]: r for r in data["Statewide"]}
    check(sorted(state), list(range(2011, 2027)), "WSDOT years")
    check(len(state), len(data["Statewide"]), "unique state rows")
    missing = {}
    for y, summary in state.items():
        rows = [r for r in data["County"] if r["Year"] == y]
        areas = {r["Jurisdiction"] for r in rows}
        check(len(rows), len(areas), "unique county rows")
        if len(areas) < 39:
            missing[y] = sorted(set(counties) - areas)
        for col, mid in [("Col_6", "traffic_deaths_wsdot"), ("Col_8", "traffic_serious_injuries")]:
            check(sum(r[col] for r in rows), summary[col], (y, mid))
            if y == 2026:
                continue  # Open year with no published cutoff date.
            emit(mid, y, summary[col])
            for r in rows:
                emit(mid, y, r[col], ids[r["Jurisdiction"]])
    check(missing, {2015: ["Garfield"], 2018: ["Garfield"], 2020: ["Garfield"], 2025: ["Columbia"]}, "absent county rows")

    # Washington county FIPS codes run from 001 through 077 in alphabetical order.
    fips = dict(zip(range(1, 78, 2), (ids[n] for n in counties)))
    unknown = {}
    for y in range(1975, 2025):
        totals = data[f"fars{y}"]
        if not totals:
            raise ValueError(y)
        if 2015 <= y <= 2023:
            check(sum(totals.values()), commission[y], (y, "FARS vs WTSC"))
        emit("traffic_deaths_fars", y, sum(totals.values()), provisional=y == 2024)
        for code, n in totals.items():
            if code not in fips:
                unknown[y] = (code, n)
                continue
            emit("traffic_deaths_fars", y, n, fips[code], provisional=y == 2024)
    check(unknown, {1979: (6, 1), 1984: (0, 1)}, "unassigned FARS deaths")
    for y in unknown:
        note("traffic_deaths_fars", y, "One death lacks a valid county code and appears only in the state total.", kind="context")

    # Frozen transcriptions of Cases Filed, column 1, and Traffic Infractions, Notices of Infraction.
    # Check every edition, both published totals and all 39 county sums before using a PDF row.
    filings = {}
    with (HERE / "court_reports.csv").open(newline="") as f:
        for row in csv.DictReader(f):
            y = int(row.pop("year"))
            check(data[f"court{y}"], row.pop("pdf_sha256"), f"court PDF changed {y}")
            total = int(row.pop("cases_filed"))
            check(int(row.pop("traffic_notices")), total, f"notices {y}")
            filings[y] = {k: int(v) for k, v in row.items()}
            check(sum(filings[y].values()), total, f"county filings {y}")
    check(sorted(filings), list(range(1998, 2025)), "annual court PDFs")
    filings[2025] = enhanced(data["excel"])
    for y, rows in filings.items():
        check(sorted(rows), counties, (y, "court counties"))
        for county, n in rows.items():
            emit("traffic_infractions", y, n, ids[county])
        emit("traffic_infractions", y, sum(rows.values()))
        emit("traffic_infractions_outside_king", y, sum(n for c, n in rows.items() if c != "King"))
    for y, msg in {
        2020: "King County District Court moved systems November 2, 2020. The annual PDFs lose its filings.",
        2021: "First full year without King County District Court in the annual PDF.",
        2023: "Tacoma Municipal Court switched systems October 23, 2023. The PDF stops covering it.",
        2024: "Fircrest Ruston Municipal Court changed systems in March and nine courts in October. The PDF loses cases after conversion.",
        2025: "Enhanced Excel uses different codes and includes courts missing from the PDFs, which lost Seattle Municipal in July and Spokane Municipal in October. King District rows still show zero traffic filings. Coverage is incomplete."
    }.items():
        note("traffic_infractions", y, msg)
        if y <= 2021 or y == 2025:
            note("traffic_infractions", y, msg, "county:king")
        if y >= 2023:
            note("traffic_infractions_outside_king", y, msg)
            note("traffic_infractions", y, msg, "county:pierce")
    source = dict(id=HERE.name, title="Traffic deaths, serious injuries and court filings",
                  publisher="Washington Traffic Safety Commission, WSDOT, Washington Courts and NHTSA",
                  url=PORTAL, urls=URLS, retrieved_at=date.today().isoformat(), data_through="2025-12-31",
                  update_cadence="Annual with revisions",
                  covers="WTSC slide 2 and August 2026 plan page 18. Separate WSDOT engineering and federal FARS counts by crash county. "
                         "Courts of limited jurisdiction annual reports through 2024 and enhanced Excel for 2025 by court county.",
                  leaves_out="No incomplete 2026 crash year. Absent county entries are omitted. Two old FARS records lack valid county codes. "
                             "Court reports lose King District from November 2020, Tacoma Municipal from October 2023 and other converting courts in 2024. "
                             "The 2025 spreadsheet has broader coverage and different coding. Filing counts do not measure police stops or fines.",
                  wsdot_missing=missing)
    measures = [dict(id=k, label=label, basis="count", unit="offenses" if "infractions" in k else "people",
                     definition=desc, source_id=HERE.name) for k, (label, desc) in DEFINITIONS.items()]
    for mid, checks in {
        "traffic_deaths": {2015: 551, 2023: 809, 2024: 737, 2025: 659},
        "traffic_deaths_fars": {2015: 551, 2024: 730},
        "traffic_deaths_wsdot": {2015: 549, 2024: 734},
        "traffic_serious_injuries": {2015: 2099, 2024: 3304},
        "traffic_infractions": {2015: 810635, 2024: 465879, 2025: 507314},
        "traffic_infractions_outside_king": {2015: 592568, 2024: 429723},
    }.items():
        actual = {int(r["period"]): r["value"] for r in figures if r["measure_id"] == mid and r["government_id"] == "wa"}
        for y, expected in checks.items():
            check(actual[y], expected, (mid, y))
            print(mid, y, actual[y], "vs", expected)
    write_source(source, measures, figures, notes=notes)
    print(len(figures), "figures")


if __name__ == "__main__":
    main()
