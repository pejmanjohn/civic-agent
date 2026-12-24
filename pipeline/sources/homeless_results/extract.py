"""What Washington's homeless programs offer, who pays, and what homeless adults need, from state records.

Needs pdftotext. Reads two of the project workbooks that homeless_spending already totals, two yearly
snapshots, one monthly snapshot, one study and one audit. Every printed total is checked.
"""
import io
import re
import string
import subprocess
import sys
import xml.etree.ElementTree as ET
import zipfile
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from decimal import Decimal
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1]))
from contract import write_source
from sources.homeless_spending.extract import BOOKS, DOWNLOAD, amount, check, fetch, project_type, read_sheet

SID = HERE.name
BOX = "https://deptofcommerce.app.box.com/index.php?rm=box_download_shared_file&shared_name="
SNAPSHOTS = BOX + "xonalo6msygtcjt0hr7ci7qjg8lug7rc&file_id=f_"
URLS = {
    "projects_2019": DOWNLOAD + str(BOOKS[2019][0]), "projects_2026": DOWNLOAD + str(BOOKS[2026][0]),
    "year_2024": SNAPSHOTS + "1931356991833", "year_2025": SNAPSHOTS + "2169480594415",
    "january_2026": SNAPSHOTS + "2661198671345",
    "audit": "https://sao.wa.gov/wp-content/uploads/Tabs/PerformanceAudit/PA_Contracted_Homeless_Services_ar-1031310.pdf",
    "needs": BOX + "ww7rgnbw493crqla1a679nvql3izi83w&file_id=f_1965365514043",
}
NEEDS = ("Few recorded health needs", "Serious health problems, often with addiction", "Jail or prison history", "Mental illness", "The most care needs")
NEEDS_KNOWN = {"2019": (111994, 28924), "2023": (120420, 40320)}
MEASURES = {
    "homeless_streams": ("Homelessness money by program that paid", "usd",
        "Operating and service dollars by funding column in the state's project workbook. Column names changed between 2019 and 2026, and counties choose the column."),
    "homeless_streams_outside_king": ("Homelessness money by program that paid, outside King County", "usd",
        "The same columns without projects in King County."),
    "homeless_beds": ("Beds in homeless programs by type", "people",
        "Total Project Beds in the state's project workbook, by project type. Includes projects that reported no dollars. Rapid rehousing beds are rentals in use, not buildings."),
    "homeless_beds_outside_king": ("Beds in homeless programs outside King County by type", "people", "The same without projects in King County."),
    "homeless_shelter_bed_cost": ("Shelter spending for each bed, outside King County", "usd",
        "Operating dollars divided by Total Project Beds, only for emergency shelter projects that reported both. Many projects report one without the other, so do not divide the two totals."),
    "homeless_people_served": ("People served by type of program", "people",
        "People Served in the state's project workbook. One person can be counted in several projects."),
    "homeless_agencies": ("Homelessness money by organization that ran the project", "usd",
        "Operating dollars by agency as named in the state's workbook, for agencies with at least $30 million. Some appear under several names, so each amount is a minimum."),
    "homeless_over_year": ("People homeless at some point in the year", "people",
        "State yearly snapshot, Table 1, homeless only. People recorded outside or in emergency shelter in at least one month, from Medicaid, food and cash aid and homeless service records, with their household. "
        "New means not recorded as homeless at any time in the year before."),
    "homeless_audited_programs": ("Homeless programs that kept missing their targets", "people",
        "State Auditor, Contracted Homeless Services, Exhibit 11. Programs, not people. Programs in Seattle, Spokane, Snohomish County and Yakima County that consistently missed targets, and how many of them the government took corrective action on."),
    "homeless_adult_needs": ("Adults without stable housing, by health condition", "people",
        "State snapshot for January 2026, Table 2. Adults 18 and older recorded as homeless or unstably housed. A condition comes from up to 36 months of diagnoses, prescriptions, treatment or arrests. People can have both."),
    "homeless_single_adults": ("Single adults homeless during the year, by kind of need", "people",
        "State study of single adults on Medicaid, RDA Report 11.277. The model puts each person in one group from health and justice records. Few recorded needs can also mean needs nobody has recorded."),
}


def pdf(data):
    return subprocess.run(["pdftotext", "-layout", "-", "-"], input=data, capture_output=True, check=True).stdout.decode()


def whole(text):
    return int(text.replace(",", ""))


def projects(year, data, add):
    _, name, _, count, op, _ = BOOKS[year]
    with zipfile.ZipFile(io.BytesIO(data)) as book:
        strings = ["".join(s.itertext()) for s in ET.fromstring(book.read("xl/sharedStrings.xml"))]
        names = [s.get("name") for s in ET.fromstring(book.read("xl/workbook.xml")).iterfind(".//{*}sheet")]
        header, rows, [printed], _ = read_sheet(book, strings, names.index(name) + 1)
    check(len(rows), count, year)
    # Construction columns repeat some names further right, so keep the first of each.
    fields = {}
    for k, v in header.items():
        fields.setdefault(" ".join(v.split()), k)
    kind = fields["HMIS Project Type"]
    beds = next(k for v, k in fields.items() if v.startswith("Total Project Beds"))
    letters = [p + c for p in ("", "A", "B") for c in string.ascii_uppercase]
    first = next(k for v, k in fields.items() if v.startswith(("Local Document Recording Fees", "Local Homeless Document Fees")))
    streams = {k: " ".join(header[k].split()) for k in letters[letters.index(first):letters.index(op)]}
    sums, period, both = Counter(), f"FY{year}", [Decimal(0), 0]
    for row in rows:
        areas = ["homeless_{}"] + ([] if row[fields["County"]].startswith("King") else ["homeless_{}_outside_king"])
        label = project_type(row.get(kind))
        spent, places = amount(row, op) or 0, int(float(row.get(beds) or 0))
        if label == "Emergency shelter" and len(areas) == 2 and spent > 0 and places > 0:
            both = [both[0] + spent, both[1] + places]
        for area in areas:
            sums[area.format("beds"), label] += int(float(row.get(beds) or 0))
            for column, stream in streams.items():
                sums[area.format("streams"), stream] += amount(row, column) or 0
        if year == 2026:
            sums["homeless_people_served", label] += int(row.get(fields["People Served"]) or 0)
            sums["homeless_agencies", (row.get(fields["Agency"]) or "").strip()] += amount(row, op) or 0
    check(len(streams), {2019: 20, 2026: 29}[year], (year, "funding columns"))
    for column, stream in streams.items():
        check(round(sums["homeless_streams", stream], 0), round(amount(printed, column) or 0, 0), (year, stream))
    # homeless_spending records why the 2019 columns add up to a little more than the project totals.
    gap = sum(v for (m, _), v in sums.items() if m == "homeless_streams") - amount(printed, op)
    check(round(gap), {2019: 1243058, 2026: 0}[year], (year, "funding columns against the total"))
    if year == 2026:
        check(sum(v for (m, _), v in sums.items() if m == "homeless_people_served"), int(printed[fields["People Served"]]), "people served")
    add("wa", "homeless_shelter_bed_cost", "", period, round(both[0] / both[1], 2))
    print(year, "shelter projects outside King County with dollars and beds:", both[1], "beds")
    for (measure, label), value in sums.items():
        if measure == "homeless_agencies" and value < 30_000_000 or not value:
            continue
        add("wa", measure, label, period, round(value, 2) if isinstance(value, Decimal) else value)
    check({k: v for k, v in ((lab, sums["homeless_beds", lab]) for lab in ("Emergency shelter", "Permanent supportive housing"))},
          {2019: {"Emergency shelter": 10272, "Permanent supportive housing": 10614},
           2026: {"Emergency shelter": 14574, "Permanent supportive housing": 16608}}[year], (year, "beds"))


def year_snapshot(year, data, add):
    text = pdf(data)
    check(f"SFY {year}" in text[:400], True, year)
    [line] = re.findall(r"TOTAL PERSONS +([\d, ]+)\n", text[:text.index("TOTAL HOUSEHOLDS")])
    _, _, _, anyone, new = map(whole, line.split())
    parts = re.findall(r"^ *\. \. \. in [^\n]*?((?: +[\d,]+){5})$", text[:text.index("TOTAL PERSONS")], re.M)
    check(sum(whole(p.split()[3]) for p in parts), anyone, (year, "homeless, by household"))
    check(sum(whole(p.split()[4]) for p in parts), new, (year, "newly homeless, by household"))
    add("wa", "homeless_over_year", "", f"FY{year}", anyone)
    add("wa", "homeless_over_year", "New", f"FY{year}", new)


def audit(data, add):
    text = pdf(data)
    table = text[text.index("Exhibit 11 – Audited governments took"):][:1200]
    reviewed = list(map(int, re.findall(r"(\d+) programs", table)))[:4]
    acted, rest = table[table.index("Action taken"):].split("No action taken")
    acted, left = (list(map(int, re.findall(r"\b\d+\b", words))) for words in (acted, rest[:rest.index("Source")]))
    check((sum(reviewed), sum(acted), sum(left)), (66, 7, 59), "Exhibit 11")
    add("wa", "homeless_audited_programs", "", "2022", sum(reviewed), "calendar_year")
    add("wa", "homeless_audited_programs", "Action taken", "2022", sum(acted), "calendar_year")


def needs_now(data, add):
    text = pdf(data)
    table = text[text.index("TABLE 2. Special Populations"):]
    everyone = whole(re.search(r"Older Experiencing Housing +([\d,]+)", table)[1])
    for label, words in {"Mental health disorder": "with a mental health disorder", "Addiction": "with a substance use disorder",
                         "Both": "with co-occurring mental health and substance use disorders"}.items():
        add("wa", "homeless_adult_needs", label, "2026", whole(re.search(re.escape(words) + r" +([\d,]+)", table)[1]), "calendar_year")
    add("wa", "homeless_adult_needs", "", "2026", everyone, "calendar_year")


def needs_over_time(data, add):
    text = pdf(data)
    lines = re.findall(r"^\s*(20\d\d) +n = ([\d,]+) +\W?Total +([\d, ]+?) *$", text, re.M)
    check([y for y, _, _ in lines], ["2019", "2020", "2021", "2022", "2023"], "study years")
    for year, total, cells in lines:
        groups = list(map(whole, cells.split()))
        check(sum(groups), whole(total), (year, "single adults"))
        if year in NEEDS_KNOWN:
            check((whole(total), groups[0]), NEEDS_KNOWN[year], year)
        for label, value in zip(("", *NEEDS), (whole(total), *groups), strict=True):
            add("wa", "homeless_single_adults", label, year, value, "calendar_year")


def main():
    with ThreadPoolExecutor(3) as pool:
        files = dict(zip(URLS, pool.map(fetch, URLS.values())))
    figures = []

    def add(gov, measure, category, period, value, kind="fiscal_year"):
        figures.append(dict(government_id=gov, measure_id=measure, category=category, period_type=kind, period=period, value=value, status="final", data_through=""))

    for year in (2019, 2026):
        projects(year, files[f"projects_{year}"], add)
    for year in (2024, 2025):
        year_snapshot(year, files[f"year_{year}"], add)
    audit(files["audit"], add)
    needs_now(files["january_2026"], add)
    needs_over_time(files["needs"], add)
    found = {(r["government_id"], r["measure_id"], r["category"], r["period"]): r["value"] for r in figures}
    for key, expected in {("wa", "homeless_over_year", "New", "FY2025"): 95569, ("wa", "homeless_adult_needs", "Addiction", "2026"): 75016}.items():
        check(found[key], expected, key)
    source = dict(id=SID, title="Homeless programs and people's needs in Washington", publisher="Washington State Departments of Commerce and Social and Health Services, and the State Auditor",
                  url=URLS["projects_2026"], urls=URLS, retrieved_at=date.today().isoformat(), data_through="2026-06-30", update_cadence="Annual",
                  covers="State project workbooks for the years ending June 2019 and June 2026. "
                         "People homeless during the years ending June 2024 and June 2025. Needs of adults in January 2026 and of single adults from 2019 to 2023.",
                  leaves_out="People who never use a program or public aid. What each organization spent on its own offices is not reported.")
    measures = [dict(id=k, label=label, definition=words, unit=unit, source_id=SID, basis="filed_actual" if unit == "usd" else "count")
                for k, (label, unit, words) in MEASURES.items()]
    write_source(source, measures, figures)
    print(len(figures), "figures")


if __name__ == "__main__":
    main()
