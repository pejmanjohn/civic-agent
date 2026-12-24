"""Where the money for school buildings comes from, from OSPI's statewide summaries of every district's yearly report.

Needs pdftotext. The capital projects fund pays for land, new schools, major repairs and technology. Each report prints
several years, so three of them cover 2011-12 to 2024-25, and years printed twice must match. The latest year comes from
a workbook that does not split local taxes from other local money. Money raised by selling bonds is counted when the bonds are sold.
Property taxes that pay them back go to another fund and are left out, so nothing is counted twice.
"""
import io
import re
import subprocess
import sys
import zipfile
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
sys.path.insert(0, str(HERE.parent / "school_finance"))
from state_operating_budget.fiscal import check, contract, fetch
from extract import Workbook

SID = HERE.name
PAGE = "https://ospi.k12.wa.us/policy-funding/school-apportionment/school-publications/financial-reporting-summary"
FILES = "https://ospi.k12.wa.us/sites/default/files/"
# Budget columns come first in each report, then the years that were filed, newest first.
REPORTS = {
    "2023-08/1516section2full.pdf": (2, ["2015-16", "2014-15", "2013-14", "2012-13", "2011-12"]),
    "2023-08/financialreportingsummary21-22sectiontwo.pdf": (2, ["2021-22", "2020-21", "2019-20", "2018-19", "2017-18", "2016-17"]),
    "2025-12/24-25-f-196-section-2-posting.pdf": (1, ["2024-25", "2023-24", "2022-23", "2021-22", "2020-21"]),
}
LATEST, WORKBOOK = "2025-26", "2026-12/budgetary-comparisons-25-26.xlsx"
SECTION = re.compile(r"Capital Projects? Fund Revenues?(.*?)(?:Transportation Vehicle Fund|Debt Service Fund) Revenue", re.S)
LINES = {
    "1000": "Total Local Taxes", "2000": "Total Local Support Non-Tax", "3000": "Total State, General Purpose", "4000": "Total State, Special Purpose",
    "5000": "Total Federal, General Purpose", "6000": "Total Federal, Special Purpose", "7000": "Total Other School Districts",
    "8000": "Total Other Entities", "9100": "Sale Of Bonds", "9000": "Total Other Financing Sources",
}
BONDS, LOCAL, STATE, FEDERAL, OTHER = ("Bond sales", "Local taxes, fees and interest", "State", "Federal", "Property sales, transfers and other")


def money(text):
    return [int(n.replace(",", "")) for n in re.findall(r"(?<![\d.,])\d[\d,]*(?![\d.,%])", text)]


def printed(path):
    skip, years = REPORTS[path]
    text = subprocess.run(["pdftotext", "-layout", "-", "-"], input=fetch(FILES + path), capture_output=True, check=True).stdout.decode()
    # The heading repeats on the second page of the table, so take the longest stretch before the next fund.
    part = max((m[1] for m in SECTION.finditer(text)), key=len)
    header = re.findall(r"20\d\d[–-]\d\d", part[:1500].replace("–", "-"))
    check(f"{path} years", list(dict.fromkeys(header))[-len(years):], years)
    found = {}
    for code, title in LINES.items():
        row = re.search(rf"^ *{code} +{re.escape(title)}(.*)$", part, re.M)
        found[code] = money(row[1])[skip:]
        check(f"{path} {title} columns", len(found[code]), len(years))
    total = money(re.search(r"TOTAL REVENUES AND OTHER FINANCING SOURCES(.*)", part)[1])[skip:]
    for i, year in enumerate(years):
        added = sum(found[c][i] for c in LINES if c != "9100")
        if abs(added - total[i]) > 5:
            raise ValueError(f"{year}: the parts add to {added:,} and OSPI prints {total[i]:,}")
    return {year: ({c: found[c][i] for c in LINES}, total[i]) for i, year in enumerate(years)}


def latest():
    rows = {}
    for row in Workbook(fetch(FILES + WORKBOOK)).rows("Capital Projects"):
        cells = [c for c in row if c is not None]
        if len(cells) >= 3 and isinstance(cells[0], str):
            rows.setdefault(cells[0].strip(), cells[1:])
    actual = lambda name: float(rows[name][1])
    # In this table the third column is the change from the budget, so a bond sale is the budget plus that change.
    bonds, loans = (float(rows[n][0]) + float(rows[n][2]) for n in ("Bond Sales and Refunding Bond Sales", "Long-Term Financing"))
    parts = {LOCAL: actual("Local"), STATE: actual("State"), FEDERAL: actual("Federal"), BONDS: bonds}
    check("2025-26 revenue", round(sum(actual(n) for n in ("Local", "State", "Federal", "Other")), 2), round(actual("TOTAL REVENUES"), 2))
    printed_net = actual("TOTAL OTHER FINANCING SOURCES (USES)")
    # Transfers out are printed below zero and other uses above it. Both are money leaving.
    pieces = [bonds, loans, actual("Transfers In"), actual("Transfers Out"), -actual("Other Financing Uses")]
    # "Other" appears twice. The second one belongs to financing and closes the printed total.
    parts[OTHER] = actual("Other") + loans + actual("Transfers In") + (printed_net - sum(pieces))
    # The same total is item 962 of the capital projects fund in OSPI's district file, actualsitemnumbers2526.csv.
    check("2025-26 total", round(sum(parts.values())), 3_169_042_627)
    return parts


def main():
    with ThreadPoolExecutor(max_workers=2) as pool:
        books = list(pool.map(printed, REPORTS))
        newest = pool.submit(latest).result()
    years = {}
    for book in books:
        for year, (lines, total) in book.items():
            if year in years:
                old, _ = years[year]
                for code in ("3000", "4000", "9100"):
                    if abs(old[code] - lines[code]) > 200_000:
                        raise ValueError(f"{year} line {code}: two reports disagree, {old[code]:,} and {lines[code]:,}")
            years[year] = (lines, total)
    check("years", sorted(years), [f"{y}-{(y + 1) % 100:02d}" for y in range(2011, 2025)])
    # Printed values that the parsed ones must match.
    check("2017-18 bonds", years["2017-18"][0]["9100"], 2_510_229_939)
    check("2011-12 state", years["2011-12"][0]["4000"], 263_531_822)
    check("2024-25 total", years["2024-25"][1], 2_898_007_162)

    rows = []
    def add(measure, year, value, category=""):
        rows.append(dict(government_id="wa", measure_id=measure, category=category, period_type="school_year", period=year,
                         value=round(value, 2), status="final", data_through=""))
    for year, (n, _) in sorted(years.items()):
        parts = {BONDS: n["9100"], LOCAL: n["1000"] + n["2000"], STATE: n["3000"] + n["4000"], FEDERAL: n["5000"] + n["6000"],
                 OTHER: n["7000"] + n["8000"] + n["9000"] - n["9100"]}
        for name, value in parts.items():
            add("school_building_money", year, value, name)
        add("school_building_money", year, sum(parts.values()))
        add("school_building_taxes", year, n["1000"])
    for name, value in newest.items():
        add("school_building_money", LATEST, value, name)
    add("school_building_money", LATEST, sum(newest.values()))

    measures = [
        dict(id="school_building_money", source_id=SID, label="Money for school buildings", unit="usd", basis="filed_actual",
             definition="Money that came into the capital projects funds of all school districts, charter schools and tribal compact schools. The fund pays for land, "
                        "new schools, major repairs and technology. Bond sales are what districts borrowed. Local covers property tax from building levies, interest, "
                        "developer fees and gifts. State is mostly construction help and includes other state grants. Other includes transfers from a district's own funds. "
                        "Leaves out the property taxes that pay bonds back, which go to a separate fund."),
        dict(id="school_building_taxes", source_id=SID, label="Local taxes paid straight into building funds", unit="usd", basis="filed_actual",
             definition="Line 1000 of the capital projects fund. Mostly property tax from voter-approved building and technology levies. Part of the local money in "
                        "school_building_money, so never add the two. The 2025-26 report does not show it separately."),
    ]
    source = dict(
        id=SID, title="Where money for school buildings comes from", publisher="Washington Office of Superintendent of Public Instruction (OSPI)",
        url=PAGE, reports=[FILES + p for p in (*REPORTS, WORKBOOK)], retrieved_at=date.today().isoformat(), data_through=LATEST,
        update_cadence="Yearly, in December",
        covers="Money coming into school building funds statewide each school year since 2011-12, by where it came from.",
        leaves_out="Amounts by district, and what each project cost. Property taxes that repay bonds are in another fund. State money includes grants other than construction help.")
    folder = contract.write_source(source, measures, rows, [dict(id="wa", kind="state", name="Washington", county="")], [])
    check("contract", contract.problems([contract.read_source(folder)]), [])
    for r in rows:
        if r["category"] in ("", BONDS, STATE, LOCAL):
            print(r["period"], r["measure_id"], r["category"] or "total", f"{r['value']:,.0f}")


if __name__ == "__main__":
    main()
