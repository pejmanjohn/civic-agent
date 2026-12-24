#!/usr/bin/env python3
"""Rebuild the December 2026 release from Fiscal WA's workbooks and read-only cache.

Run python3 -B pipeline/sources/state_payments/extract.py. Set CHECKBOOK_DIR to
override the directory containing raw/VendorPayments*.xlsx and open_checkbook.sqlite.
"""
import csv
import gzip
import json
import os
import re
import sqlite3
import sys
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor
from contextlib import closing
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1]))
from contract import ROOT, write_source
from public_payments import PAYMENTS, PAYMENT_FIELDS, generate, public_top

sys.path.insert(0, str(ROOT / "jurisdictions/washington/scripts"))
from extract_open_checkbook import load_shared_strings, sheet_paths

CACHE = Path(os.getenv("CHECKBOOK_DIR", "~/.civic-agent/data/sources/washington/open_checkbook")).expanduser().resolve()
BASE = "https://fiscal.wa.gov/Spending/"
# Column K sums in cents and data row counts, independently tallied from the 14 sheets.
SHEETS = {
    2014: (783330, 1570677328775), 2015: (812514, 1814218004715),
    2016: (792711, 1841978056952), 2017: (645085, 2008613824245),
    2018: (616329, 2043153799256), 2019: (616825, 2170107932348),
    2020: (555203, 2338186124702), 2021: (426264, 2861507300013),
    2022: (451029, 2953536945965), 2023: (484824, 3371181245138),
    2024: (496769, 3496086026178), 2025: (499939, 4087953589113),
    2026: (466526, 4174570796505), 2027: (201626, 2096823911752),
}
# Power BI "Total Dollars" data in cents, all filters cleared, 2026-12-23.
# Reconcile rather than impute two agencies absent from the early downloads.
# The last column is the sum of their separate "Agencies Ranked" entries.
DASHBOARD = {
    2014: ("Checkbook1315.aspx", 3384931674011, 36004309 + 336212),
    2016: ("Checkbook1517.aspx", 3850649700805, 57819608),
    2018: ("Checkbook1719.aspx", 4213261731604, 0),
    2020: ("Checkbook1921.aspx", 5199693424715, 0),
    2022: ("Checkbook2123.aspx", 6324718191103, 0),
    2024: ("Checkbook2325.aspx", 7584039615291, 0),
    2026: ("Checkbook.aspx", 6271394708257, 0),
}


def check(actual, expected, label):
    if actual != expected:
        raise ValueError(f"{label}: {actual!r} != {expected!r}")


def dollars(cents):
    return f"{'-' if cents < 0 else ''}{abs(cents) // 100}.{abs(cents) % 100:02}"


def vendor_cells(book, sheet, strings):
    # The cache collapses internal whitespace. Recover column J in insertion order,
    # removing fixed-width field padding only. Match every name against the cache.
    cells = re.compile(rb'<c r="J[0-9]+"[^>]* t="s"><v>([0-9]+)</v>')
    with book.open(sheet) as f:
        tail = b""
        while block := f.read(1024 * 1024):
            rows, _, tail = (tail + block).rpartition(b"</row>")
            for index in cells.findall(rows):
                yield strings[int(index)]


def connect():
    return sqlite3.connect((CACHE / "open_checkbook.sqlite").as_uri() + "?mode=ro&immutable=1", uri=True)


def extract_book(job):
    start, folder = job
    filename = f"VendorPayments{start - 2001}{start - 1999}.xlsx"
    with closing(connect()) as db, ZipFile(CACHE / "raw" / filename) as book:
        sheets = sheet_paths(book)
        check(len(sheets), 2, filename)
        strings = [name.strip() for name in load_shared_strings(book)]
        expected = SHEETS[start][0] + SHEETS[start + 1][0]
        check(db.execute("SELECT row_count FROM source_files WHERE url=?", (BASE + filename,)).fetchone(),
              (expected,), filename)
        for year, sheet in enumerate(sheets, start):
            vendors = vendor_cells(book, sheet, strings)
            check(next(vendors), "Vendor", sheet)
            rows = db.execute("""
                SELECT agency_code, agency_name, category, subcategory, vendor_name,
                       CAST(round(amount*100) AS INTEGER), calendar_month
                FROM payments NOT INDEXED WHERE payment_id BETWEEN ? AND ? AND fiscal_year=?
                ORDER BY payment_id
            """, (1 + sum(n for y, (n, _) in SHEETS.items() if y < year),
                  sum(n for y, (n, _) in SHEETS.items() if y <= year), year))
            grouped = {}
            months = set()
            for vendor, (code, agency, category, sub, normalized, cents, month) in zip(vendors, rows, strict=True):
                if vendor != normalized and " ".join(vendor.split()) != normalized:
                    raise ValueError(f"Vendor column and database out of sync in FY{year}")
                months.add(month)
                key = (code.zfill(3), agency, category, sub, vendor)
                amount, count = grouped.get(key, (0, 0))
                grouped[key] = amount + cents, count + 1
            check(months, {f"{year - 1 + (m+6)//12}-{(m+6)%12+1:02}" for m in range(5 if year == 2027 else 12)}, year)
            check((sum(k for t, k in grouped.values()), sum(t for t, k in grouped.values())), SHEETS[year], year)
            with open(folder / str(year), "w", newline="") as out:
                writer = csv.writer(out, lineterminator="\n")
                for key, (amount, count) in sorted(grouped.items()):
                    writer.writerow((year, *key, dollars(amount), count))
            print(f"{filename} FY{year}: {len(grouped):,} groups", flush=True)


SOURCE = {
    "id": "state_payments",
    "title": "Washington State Open Checkbook",
    "publisher": "Washington Office of Financial Management and Legislative Evaluation and Accountability Program Committee",
    "url": BASE + "Checkbook.aspx",
    "retrieved_at": "2026-12-23",
    "data_through": "2026-11",
    "covers": (
        "Unaudited budgeted payments through the state's Agency Financial Reporting System (AFRS), "
        "July 2013 through November 2026. Includes payments to other public agencies and intermediaries. "
        "This is only part of state spending. For FY2025 the checkbook shows $40.88 billion, compared "
        "with $85.27 billion in reported operating and capital spending including transportation."
    ),
    "leaves_out": (
        "Fiscal WA lists six exclusions: state employee salaries and benefits, payments exempt from "
        "disclosure under state and federal law, state apportionment payments to local school districts, "
        "state debt service payments, payments made through other state payment systems, and revenue refunds. "
        "Other systems include lottery prizes, workers' compensation, payments by higher education institutions "
        "and certain DSHS client and client service payments. Some rows still carry debt service or benefit "
        "labels. The checkbook does not identify the final recipient of every payment. The downloads also omit "
        "Charter School Commission payments in 2013-15 and 2015-17 and Turf Grass Seed Commission payments "
        "in 2013-15 that appear on the dashboards."
    ),
    "update_cadence": "Monthly for the previous month",
    "disclaimer_url": BASE + "DisclaimerWAVendorCB.pdf",
    "spending_url": BASE + "SpendHistFundYearChart.aspx",
    "reports": [BASE + page for page, _, _ in DASHBOARD.values()],
    "files": [BASE + f"VendorPayments{start - 2001}{start - 1999}.xlsx" for start in range(2014, 2028, 2)],
}

MEASURES = [
    ("total", "State checkbook payments", "Net payments shown in the checkbook, including credits and transfers. This is a subset of spending."),
    ("category", "Payments by category", "Each payment appears once under its published spending category."),
    ("subcategory", "Payments by subcategory", "Each payment appears once under its spending category and subcategory. Similar labels may change between years."),
    ("agency", "Payments by agency", "The agency making the payment, grouped by three-digit code under its latest published name. Duties can move between agencies."),
    ("agency_category", "Payments by agency and category", "Spending categories for the 25 agencies with the largest net payments across the full series, including the partial year."),
    ("vendor", "Top 100 checkbook recipients each year", "Annual net payments ranked after grouping documented name variants. Within each year's top 100, amounts for uncertain or personal names are combined under one label. Recipients include agencies, local governments and payment processors. A name may be shortened or shared."),
]
PREFIX = "state_payments_"
SUBLABELS = {
    "Other Grants/Benefits/Client Svcs": "Other grants, benefits and client services",
    "Public Employee Benefit-BH/CH": "Public employee benefits (BH/CH)",
    "Vehicle Maintenance & Operating Cst": "Vehicle maintenance and operating costs",
    "Rentals & Leases-Furn/Equip/Softwr": "Furniture, equipment and software rentals and leases",
    "Employee Prof Dev & Training": "Employee development and training",
    "Noncapitalized Furnishings, Equip": "Furnishings and equipment expensed when purchased",
    "Archives & Records Management Svcs": "Archives and records management",
    "State Owned/Leased Fac Energy Costs": "Energy for state-owned or leased facilities",
    "Art Collections, Lib, Mus, Historic": "Art, library, museum and historical collections",
    "Interest-OST Lease/Pur Agreements": "Interest on state treasury lease-purchase agreements",
    "Principal-OST Lease/Pur Agreements": "Principal on state treasury lease-purchase agreements",
    "Principal-Ost Lease/Pur Agreements": "Principal on state treasury lease-purchase agreements",
    "Out-Of-State Air Transportation": "Out-of-State Air Transportation",
    "Out-Of-State Subsistence & Lodging": "Out-of-State Subsistence & Lodging",
}


def summarize(folder, aliases):
    amounts = defaultdict(Counter)
    agency_totals = Counter()
    agency_names = {}
    seen = set()
    count = 0
    for year in SHEETS:
        vendors = Counter()
        rows = cents = 0
        with open(folder / str(year), newline="") as f:
            for y, code, agency, category, sub, vendor, amount, payments in csv.reader(f):
                t = int(amount.replace(".", ""))
                count += 1
                rows += int(payments)
                cents += t
                agency_names[code] = agency
                agency_totals[code] += t
                amounts[year, "category"][category] += t
                amounts[year, "subcategory"][category + " / " + SUBLABELS.get(sub, sub)] += t
                amounts[year, "agency"][code] += t
                amounts[year, "agency_category"][code, category] += t
                if vendor in aliases:
                    seen.add(vendor)
                vendors[aliases.get(vendor, vendor)] += t
        check((rows, cents), SHEETS[year], year)
        amounts[year, "total"][""] = cents
        for dimension in ("category", "subcategory", "agency", "agency_category"):
            check(sum(amounts[year, dimension].values()), cents, (year, dimension))
        check(sum(vendors.values()), cents, year)
        check(len(vendors.most_common(100)), 100, year)
        amounts[year, "vendor"].update(public_top(vendors))
    check(set(aliases) - seen, set(), "unmatched vendor aliases")
    check(len(set(agency_names.values())), len(agency_names), "agency names")
    largest = dict(agency_totals.most_common(25))
    figures = []
    for (year, dimension), values in amounts.items():
        for label, value in values.items():
            if dimension == "agency":
                label = agency_names[label]
            elif dimension == "agency_category":
                code, category = label
                if code not in largest:
                    continue
                label = agency_names[code] + " / " + category
            partial = year == 2027
            figures.append(dict(government_id="wa", measure_id=PREFIX + dimension, category=label,
                                period_type="fiscal_year", period=f"FY{year}", value=dollars(value),
                                status="partial" if partial else "final", data_through="2026-11" if partial else ""))
    for start, (page, published, missing) in DASHBOARD.items():
        total = sum(amounts[y, "total"][""] for y in (start, start + 1))
        check(total, published - missing, page)
        print(f"{page}: ${dollars(total)} vs ${dollars(published)} published, dashboard-only ${dollars(missing)}")
    print(f"{count:,} payment groups, {len(figures):,} figures")
    return figures


def figure_notes(figures, entries):
    flags = {e["display_name"]: e["flag"] for e in entries if e["flag"]}
    messages = {
        "state agency or fund": "This name identifies a state agency or account. Payments can move money within state government.",
        "local government": "This payment goes to a local public body. The recipient may use it to pay others.",
        "public education": "This is a public education recipient. Fiscal WA excludes regular state school apportionments.",
        "state university": "This is a payment to a public university. Fiscal WA excludes payments made by universities.",
        "tribal government": "This is a tribal recipient. The payment record does not show how it spent the money.",
        "purchase card intermediary": "The card program handles purchases for many agencies. Its total includes purchases from other sellers.",
        "payroll intermediary": "This name covers home care payroll services. The amount may include money paid to individual workers.",
        "public-private partnership": "State law establishes the exchange as a public-private partnership separate from the state.",
        "public financing body": "State law establishes the commission as a public body.",
        "grant intermediary": "Commerce used this contractor to help distribute grants. The amount can include money for grant recipients.",
    }
    # Federal recipients have no separate kind in the alias table.
    for name in ("US DISTRICT COURT CLERK", "USDA FOREST SERVICE"):
        flags[name] = "federal"
    messages["federal"] = "This is a federal government recipient."
    changes = {
        ("agency", "Health Care Authority", "FY2019"): "The authority took over behavioral health purchasing duties from Social and Health Services in July 2018.",
        ("agency", "Social and Health Services", "FY2019"): "Behavioral health and child welfare duties moved to other agencies in July 2018.",
        ("agency", "Children, Youth, and Families", "FY2019"): "This agency took over early learning and child welfare duties in July 2018.",
        ("agency", "Children, Youth, and Families", "FY2020"): "Juvenile justice duties moved here from Social and Health Services in July 2019.",
        ("vendor", "Consumer Direct Care Network Washington", "FY2022"): "Home care payroll moved to this employer. Earlier records include payments to Public Partnerships.",
        ("vendor", "Public Partnerships", "FY2022"): "Home care payroll began moving to Consumer Direct Care Network Washington during this year.",
        ("vendor", "King County", "FY2025"): "Payments under this name rose as separate county department names declined. Avoid treating this name alone as the county total.",
    }
    notes = []
    for figure in figures:
        measure, name, period = figure["measure_id"].removeprefix(PREFIX), figure["category"], figure["period"]
        key = {k: figure[k] for k in ("government_id", "measure_id", "category", "period")}
        if measure == "vendor" and name in flags:
            notes.append(dict(key, kind="context", note=messages[flags[name]]))
        if (measure, name, period) in changes:
            notes.append(dict(key, kind="series_break", note=changes[measure, name, period]))
        if measure == "total" and period in ("FY2014", "FY2015", "FY2016", "FY2017"):
            notes.append(dict(key, kind="context", note="The downloadable workbook leaves out some commission payments shown on the Fiscal WA dashboard. This figure follows the workbook."))
        if measure == "agency" and name == "Children, Youth, and Families" and period == "FY2027":
            notes.append(dict(key, kind="context", note="The first five months include $1.20 billion paid into a state self-insurance account."))
    return notes


def main():
    aliases = {}
    entries = json.loads((HERE / "vendor_aliases.json").read_text())
    check(len({e["display_name"] for e in entries}), len(entries), "unique display names")
    for entry in entries:
        for raw in entry["raw_names"]:
            if raw in aliases or not entry["evidence_url"].startswith("https://"):
                raise ValueError(entry)
            aliases[raw] = entry["display_name"]
    with closing(connect()) as db:
        check(db.execute("SELECT count(*) FROM payments").fetchone()[0], sum(n for n, _ in SHEETS.values()), "source rows")
    PAYMENTS.parent.mkdir(exist_ok=True)
    with TemporaryDirectory(dir=PAYMENTS.parent) as tmp:
        folder = Path(tmp)
        with ProcessPoolExecutor(max_workers=4) as pool:
            list(pool.map(extract_book, [(year, folder) for year in range(2014, 2028, 2)]))
        figures = summarize(folder, aliases)
        measures = [dict(id=PREFIX + key, label=label, definition=definition, source_id=SOURCE["id"],
                         basis="payment", unit="usd") for key, label, definition in MEASURES]
        with open(folder / PAYMENTS.name, "wb") as f, gzip.GzipFile(filename="", fileobj=f, mode="wb", compresslevel=5, mtime=0) as out:
            out.write((",".join(PAYMENT_FIELDS) + "\n").encode())
            # build.py keeps the first name it sees per code. Supply the newest first.
            for year in reversed(SHEETS):
                with open(folder / str(year), "rb") as part:
                    while chunk := part.read(1024 * 1024):
                        out.write(chunk)
        write_source(SOURCE, measures, figures, notes=figure_notes(figures, entries))
        (folder / PAYMENTS.name).replace(PAYMENTS)
    generate()


if __name__ == "__main__":
    main()
