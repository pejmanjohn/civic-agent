"""Rebuild Washington's annual histories. Run with SSL_CERT_FILE set to a current CA bundle."""

import csv
import hashlib
import io
import json
import re
import sys
import zipfile
import zlib
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from decimal import Decimal
from pathlib import Path
from urllib.parse import urlencode, urljoin
from urllib.request import Request
from xml.etree import ElementTree as ET

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from state_operating_budget.fiscal import CLIENT, check, contract, fetch, figure
import extract_revenue as viewer
import census_history as census

SID = HERE.name
FISCAL = "https://fiscal.wa.gov/Spending/SpendHistFundStatewide.aspx"
OFM = "https://ofm.wa.gov/wp-content/uploads/"
REPORTS = json.loads((HERE / "ofm_reports.json").read_text())
URLS = {
    "caseload": "https://cfc.wa.gov/sites/default/files/Documents/ForecastNarratives.pdf",
    "cash": "https://erfc.wa.gov/sites/default/files/2026-12/nov26pub.pdf",
    "dor": "https://dor.wa.gov/sites/default/files/2026-03/Table2_2025.xlsx",
    **{
        f"ofm{y}": OFM
        + f"sites/default/files/public/accounting/report/CAFR/{y}/{'CAFR' if y<=2020 else 'ACFR'}{y%100}.pdf"
        for y in range(2017, 2025)
    },
    "ofm2025": OFM + "FY-2025-Annual-Comprehensive-Financial-Report.pdf",
    "ofm2026": OFM + "2026/12/2026_ACFR_State_of_Washington.pdf",
    **{f"census{y}": census.url(y) for y in range(1992, 2023)},
}
FUNDS = {
    "budgeted_spending": (
        "Total Budgeted (TOT-B)",
        171,
        "Spending from all budgeted funds",
        "Funds subject to appropriation or allotment, including federal and local money.",
    ),
    "outlook_actual_spending": (
        "Funds Subject to Outlook (NGF-O)",
        152,
        "Spending from Outlook funds",
        "The narrower state account group used for the budget outlook. Its membership changed over time.",
    ),
    "gfs_spending": (
        "Total General Fund - State (001-S)",
        150,
        "General Fund-State spending",
        "The state share of the General Fund. Excludes federal and local funding.",
    ),
}
AREAS = {
    "Legislative": "Legislature",
    "Judicial": "Courts",
    "Governmental Operations": "Government operations",
    "Other Human Services": "Other health and human services",
    "DSHS": "Social and Health Services",
    "Natural Resources": "Natural resources",
    "Transportation": "Transportation",
    "Public Schools": "Public schools",
    "Higher Education": "Higher education",
    "Other Education": "Other education",
    "Special Appropriations": "Special appropriations",
    "Total": "",
}
# Published annual averages in the Actual section of the November narratives.
# Printed PDF page, series, label, unit, scope, first and last published amounts.
CASES = [
    (
        2,
        "common_school_fte",
        "Public school enrollment",
        "fte",
        "Includes Running Start, Open Doors, summer school and part-time public services for private and home-schooled students.",
        1101758,
        1053149,
    ),
    (
        4,
        "special_education_students",
        "Students in special education",
        "students",
        "School-year average. Eligibility and funding rules changed.",
        160361,
        172235,
    ),
    (
        6,
        "bilingual_students",
        "Students receiving bilingual education",
        "students",
        "School-year average headcount.",
        129601,
        156455,
    ),
    (
        23,
        "prison_population",
        "Adults in state custody",
        "people",
        "Includes state prisons and partial confinement facilities.",
        17111,
        13958,
    ),
    (
        36,
        "basic_food_households",
        "Households getting food assistance",
        "households",
        "Basic Food, including SNAP and the state Food Assistance Program.",
        494990,
        531420,
    ),
    (
        38,
        "child_care_households",
        "Households getting child care subsidies",
        "households",
        "Working Connections Child Care. FY2026 is still a forecast in this release.",
        25291,
        34382,
    ),
    (
        51,
        "medical_families",
        "Health coverage for children and caretakers",
        "people",
        "Health Care Authority adult caretaker and child programs. Caseloads can overlap other medical programs.",
        965919,
        990947,
    ),
    (
        53,
        "medical_low_income_adults",
        "Apple Health for low-income adults",
        "people",
        "Medicaid expansion adults plus state Apple Health Expansion from July 2024. Excludes other eligibility groups.",
        561654,
        617712,
    ),
    (
        55,
        "medical_aged_disabled",
        "Health assistance for older and disabled residents and others",
        "people",
        "Nine medical assistance programs, including Medicare assistance and emergency coverage. Do not sum the medical series as unique people.",
        265802,
        297227,
    ),
    (
        57,
        "nursing_home_clients",
        "Nursing home clients",
        "people",
        "Medicaid clients in licensed nursing facilities.",
        9214,
        8033,
    ),
    (
        59,
        "home_care_clients",
        "Home and community care clients",
        "people",
        "Long-term care at home, in residential settings or through managed care.",
        58464,
        81319,
    ),
]


def definitions():
    defs = []

    def add(mid, label, definition, unit="usd"):
        defs.append(
            dict(
                id=mid,
                source_id=SID,
                label=label,
                definition=definition,
                unit=unit,
                basis="filed_actual" if unit == "usd" else "count",
            )
        )

    for mid, (label, desc) in census.DEFS.items():
        add(mid, label, desc)
    for mid, (fund, _, label, desc) in FUNDS.items():
        add(
            mid,
            label,
            f"Fiscal WA {fund}. Operating and capital, including transportation. {desc} Excludes enacted columns. Earlier agencies can be recast to today's structure.",
        )
    for prefix, group, scope in [
        (
            "governmental",
            "governmental funds",
            "OFM Schedule 4. All governmental fund types. Excludes business activities and fiduciary funds.",
        ),
        (
            "acfr_general",
            "the accounting General Fund",
            "OFM Schedule 5. Includes federal money and administrative accounts, including the rainy day account. Broader than General Fund-State.",
        ),
    ]:
        for suffix, title, detail in [
            (
                "spending",
                "Expenditures",
                "Includes debt service and capital outlays. Excludes transfers out.",
            ),
            (
                "revenue",
                "Revenue",
                "Excludes borrowing and transfers in. Taxes include the separate tax breakdown.",
            ),
            ("taxes", "Tax revenue", "Part of revenue. The excise line does not isolate capital gains."),
        ]:
            add(
                prefix + "_" + suffix,
                f"{title} in {group}",
                f"{scope} {detail} Annual financial reports, modified accrual, rounded to millions.",
            )
    add(
        "state_fte",
        "State staff in full-time equivalents",
        "OFM Schedule 25. Operating and capital plus nonbudgeted higher education. Annual paid hours in full-time jobs, not people. Excludes local school staff.",
        "fte",
    )
    add(
        "gfs_fte",
        "General Fund-State staff in full-time equivalents",
        "OFM Schedule 26. Annual full-time equivalents paid from the state share of the General Fund.",
        "fte",
    )
    add(
        "budget_stabilization",
        "Rainy day fund balance",
        "OFM fund balance note. Amount committed for budget stabilization on June 30. Excludes the unrestricted ending balance and other reserves.",
    )
    add(
        "gfs_cash_revenue",
        "General Fund-State cash revenue",
        "ERFC November 2026 Table 3.17. History under the current fund definition, rounded to millions. No federal money.",
    )
    add(
        "outlook_cash_revenue",
        "Cash revenue for Outlook accounts",
        "ERFC Table 3.17, current definition. Includes General Fund-State and applicable education accounts. Excludes certain FY2014-15 lottery transfers. Includes FY2008-09 pension stabilization interest. Rounded to millions.",
    )
    add(
        "dor_tax_collections",
        "State tax collections by tax",
        "Department of Revenue Table 2, net state taxes, mostly cash collections. Includes taxes outside the General Fund. Timing and scope differ from the audited tax series.",
    )
    for page, mid, label, unit, desc, *_ in CASES:
        add(
            mid,
            label,
            f"Caseload Forecast Council, November 2026, page {page}. Annual average. {desc}",
            unit,
        )
    return defs


def xlsx(data, sheet, count):
    with zipfile.ZipFile(io.BytesIO(data)) as book:
        sheets = ET.fromstring(book.read("xl/workbook.xml")).findall(".//{*}sheet")
        check(sheet, [s.get("name") for s in sheets], [sheet])
    rows = viewer.parse_xlsx_rows(data, 1000)
    check(sheet, len(rows), count)
    return rows


def fiscal_export(mid):
    opener = viewer.make_opener()

    def get(url, data=None):
        with opener.open(Request(url, data, {"User-Agent": CLIENT}), timeout=35) as response:
            return response.geturl(), response.read()

    url, raw = get(FISCAL)
    form, fields = viewer.parse_report_form(raw.decode())
    for field, label in zip(
        fields,
        ["Both Operating & Capital", FUNDS[mid][0], "Both Omnibus and Transportation", "Fiscal Year"],
    ):
        form[field.name] = next(o.value for o in field.options if o.text.strip() == label)
    form.update(__EVENTTARGET=fields[3].name, __EVENTARGUMENT="")
    _, raw = get(url, urlencode(form).encode())
    base = urljoin(url, viewer.report_export_base(raw.decode()))
    return get(base + "EXCELOPENXML")[1]


def fiscal(mid, data):
    fund, count, *_ = FUNDS[mid]
    rows = xlsx(data, "SpendHistFund", count)
    check(
        mid,
        [rows[i][-1].strip() for i in (3, 5, 7, 9)],
        [
            "Expenditure History -  Operating & Capital",
            "Omnibus & Transportation",
            fund,
            "(Dollars in Thousands)",
        ],
    )
    check("fiscal years", rows[13][5:19], [f"FY {y}" for y in range(2014, 2028)])
    check("enacted boundary", rows[12][17], "Enacted")
    if "FY2026 and FY2027 amounts reflect the Enacted budgets" not in rows[-2][1]:
        raise ValueError("Review actuals cutoff")
    groups = [r for r in rows[14:] if len(r) > 16 and r[4] in AREAS]
    check(mid, [r[4] for r in groups], list(AREAS))
    positions = [i for i, r in enumerate(rows) if len(r) > 16 and r[4] in AREAS]
    for start, stop in zip(positions, positions[1:]):
        for j in range(5, 17):
            check(
                (mid, rows[start][4], rows[13][j]),
                sum(Decimal(r[j]) for r in rows[start + 1 : stop]),
                Decimal(rows[start][j]),
            )
    for y in range(2014, 2026):
        values = [Decimal(r[5 + y - 2014]) * 1000 for r in groups]
        check((mid, y), sum(values[:-1]), values[-1])
        for line, val in zip(groups, values):
            yield figure(mid, f"FY{y}", val.quantize(Decimal(".01")), AREAS[line[4]])


def audited():
    # Edition-specific transcriptions, in printed units. The columns overlap
    # in FY2017, so every transcribed row has a second edition to check.
    data = (HERE / "ofm_schedules.csv").read_bytes()
    check(
        "OFM schedules",
        hashlib.sha256(data).hexdigest(),
        "b218641d49ccebe30f21e0ded12cc8e89347e7664127bcb16c890739d7ae6095",
    )
    tables = defaultdict(dict)
    for year, schedule, label, *cells in list(csv.reader(io.StringIO(data.decode())))[1:]:
        check(label, len(cells), 10)
        for offset, v in enumerate(cells):
            key = int(schedule), int(year) - offset
            if label in tables[key]:
                check((key, label), v, tables[key][label])
            tables[key][label] = v
    names = {
        "Intergovernmental": "Payments to other governments",
        "Principal": "Debt principal",
        "Interest": "Debt interest",
        "Federal grants-in-aid": "Federal grants",
        "Total Taxes": "Taxes",
        "Property": "Property tax",
        "Excise": "Excise taxes",
        "Investment income (loss)": "Investment income or loss",
    }
    for (s, y), values in sorted(tables.items()):
        period = f"FY{y}"
        check((s, y), len(values), {4: 27, 5: 26, 25: 6, 26: 6}[s])
        if s in (25, 26):
            mid = "state_fte" if s == 25 else "gfs_fte"
            total = int(values.pop("Total"))
            check((mid, y), sum(map(int, values.values())), total)
            yield figure(mid, period, total)
            for k, v in values.items():
                yield figure(mid, period, int(v), k)
            continue
        prefix = "governmental" if s == 4 else "acfr_general"
        labels = list(values)
        start = 0
        for suffix, end in [
            ("taxes", "Total Taxes"),
            ("revenue", "Total Revenues"),
            ("spending", "Total Expenditures"),
        ]:
            mid = prefix + "_" + suffix
            stop = labels.index(end)
            parts = {k: int(values[k]) for k in labels[start:stop] if values[k]}
            total = int(values[end])
            # OFM rounds both totals and components to millions. Keep its totals.
            if abs(total - sum(parts.values())) > 2:
                raise ValueError((mid, y, total, parts))
            yield figure(mid, period, total * 1000000)
            for k, v in parts.items():
                yield figure(mid, period, v * 1000000, names.get(k, k))
            start = stop if suffix == "taxes" else stop + 1


def text_tables(data):
    # These two PDF editions store table text in compressed literal strings.
    for h in re.finditer(rb"\bstream\r?\n", data):
        try:
            stream = zlib.decompress(data[h.end() : data.find(b"endstream", h.end())])
        except zlib.error:
            continue
        if b"BT" in stream:
            yield [
                b"".join(re.findall(rb"\(((?:\\.|[^()\\])*)\)", block)).decode("latin1").strip()
                for block in re.findall(rb"BT\b(.*?)\bET\b", stream, re.S)
            ]


def cash(data):
    check(
        "ERFC 120 pages",
        hashlib.sha256(data).hexdigest(),
        "a73539e7606dd60e7a23dcb68898315248b9d546c5cd7ac36c8bfab0a8f56633",
    )
    cells = next(c for c in text_tables(data) if c and c[0] == "Table 3.17")
    check("ERFC cash history", len(cells), 432)
    history = cells[cells.index("History:") + 1 : cells.index("Forecast:")]
    indices = [i for i, c in enumerate(history) if c.startswith("FY ")]
    check("cash years", [history[i] for i in indices], [f"FY {y}" for y in range(2005, 2027)])
    for i, j in zip(indices, indices[1:] + [len(history)]):
        period = history[i].replace(" ", "")
        amounts = [int(v[1:].replace(",", "")) for v in history[i + 1 : j] if v.startswith("$")]
        if abs(sum(amounts[:-1]) - amounts[-1]) > 2:
            raise ValueError((period, amounts))
        yield figure("gfs_cash_revenue", period, amounts[0] * 1000000)
        yield figure("outlook_cash_revenue", period, amounts[-1] * 1000000)


def caseloads(data):
    check(
        "CFC 67 pages",
        hashlib.sha256(data).hexdigest(),
        "a2b82b7f3beb0a41c1285fda8bbb9275737bf322475b44387df85a74aab1a38d",
    )
    actuals = [
        s.split("Actual")[1].split("Forecast")[0]
        for s in ("".join(c) for c in text_tables(data))
        if "Actual20" in s and "Forecast" in s
    ]
    check("CFC narrative tables", len(actuals), 32)
    for page, mid, _, unit, _, first, last in CASES:
        school = page < 10
        key = ("2019-20" if school else "2020") + f"{first:,}"
        matches = [s for s in actuals if s.startswith(key)]
        check(mid, len(matches), 1)
        series = matches[0]
        for y in range(2020, 2026 if mid == "child_care_households" else 2027):
            period = f"{y-1}-{y%100}" if school else str(y)
            # Quantities contain comma groups. The next column has no separator.
            value = re.match(re.escape(period) + r"(\d{1,3}(?:,\d{3})+)", series)
            if not value:
                raise ValueError((mid, y))
            n = int(value[1].replace(",", ""))
            series = series[value.end() :]
            if y > 2020:
                series = series.split("%", 1)[1]
            yield dict(
                figure(mid, period if school else "FY" + period, n),
                period_type="school_year" if school else "fiscal_year",
            )
        check(mid, n, last)


def taxes(data):
    rows = xlsx(data, "Table 2", 58)
    check("tax units", rows[3][0], "Fiscal Years 2021 to 2025 ($000)")
    check("tax total", rows[55][0], "ALL STATE TAXES")
    for j in range(2, 7):
        y = 2019 + j
        check("tax year", rows[4][j], f"Fiscal Year {y}")
        amounts = [(r[1], round(Decimal(r[j]) * 1000, 2)) for r in rows[5:54] if r[1]]
        total = round(Decimal(rows[55][j]) * 1000, 2)
        check(y, sum(v for _, v in amounts), total)
        yield figure("dor_tax_collections", f"FY{y}", total)
        for tax, value in amounts:
            yield figure("dor_tax_collections", f"FY{y}", value, tax)


def notes():
    result = []

    def add(mid, period, text, kind="series_break", category=""):
        result.append(
            dict(government_id="wa", measure_id=mid, category=category, period=period, kind=kind, note=text)
        )

    add(
        "census_state_spending",
        "FY2021",
        "Census removed social insurance trust spending from its total in 2022. This series stops before that change.",
        "context",
    )
    add(
        "census_general_spending",
        "FY2011",
        "Later Census function tables show direct expenditure only. The difference matters especially for money sent to schools.",
        "context",
    )
    add(
        "census_direct_spending",
        "FY2022",
        "Census reclassified environmental health and welfare spending. The new overall expenditure total also excludes insurance trusts.",
    )
    for m in (
        "acfr_general_revenue",
        "acfr_general_taxes",
        "acfr_general_spending",
        "gfs_cash_revenue",
        "outlook_cash_revenue",
        "gfs_fte",
    ):
        add(
            m,
            "FY2009",
            "Several education, public safety, water quality, drug enforcement and health accounts moved into General Fund-State in 2007-09. Coverage differs by report. ERFC uses the current fund definition.",
        )
    for m in FUNDS:
        add(
            m,
            "FY2019",
            "Child welfare and early learning moved to Children, Youth, and Families. The Legislature recasts earlier data for that agency, Social and Health Services and the Health Care Authority.",
        )
        add(
            m,
            "FY2024",
            "FY2024 and FY2025 are accounting actuals that Fiscal WA has not yet recast for recent changes. Later columns are budgets and are excluded.",
        )
    for m in ("outlook_actual_spending", "outlook_cash_revenue"):
        add(m, "FY2020", "The Outlook group added the Workforce Education Investment Account for 2019-21.")
        add(
            m,
            "FY2022",
            "The Outlook group added Fair Start for Kids for 2021-23. Membership does not imply receipts in every year.",
        )
    for m in ("governmental_spending", "acfr_general_spending"):
        add(
            m,
            "FY2022",
            "Washington adopted GASB 87 for leases. Lease and debt accounting can shift spending between lines.",
        )
        add(
            m,
            "FY2023",
            "GASB 96 changed accounting for subscriptions to information technology. Timing and classification can change.",
        )
        add(
            m,
            "FY2026",
            "Washington adopted GASB 103 and 104 and moved balances from repealed climate transportation accounts to the Wildlife and Natural Resources Fund.",
            "context",
        )
    for mid, old, new in [
        ("governmental_revenue", "77.591", "77.551"),
        ("governmental_taxes", "36.202", "36.191"),
        ("acfr_general_revenue", "55.776", "55.766"),
        ("acfr_general_taxes", "31.175", "31.165"),
    ]:
        add(
            mid,
            "FY2025",
            f"The 2026 financial report revises this 2025 total from ${old} billion to ${new} billion. We use the newer schedule. Note 2 describes corrections including local tax receipts held by the state.",
            "context",
        )
        if mid.endswith("taxes"):
            add(
                mid,
                "FY2026",
                "The Legislature extended sales tax to more services and changed business and occupation rates and surcharges. Many changes took effect in October 2025.",
                "context",
            )
    add(
        "governmental_revenue",
        "FY2026",
        "Auction proceeds under the Climate Commitment Act affect this line. The money is dedicated to specific uses.",
        "context",
        "Licenses, permits, and fees",
    )
    add(
        "governmental_revenue",
        "FY2021",
        "Federal grants include temporary pandemic aid. An increase in grants does not mean the state collected more taxes.",
        "context",
        "Federal grants",
    )
    add(
        "budget_stabilization",
        "FY2021",
        "The state transferred $1.82 billion from this account to the General Fund for pandemic costs. It also transferred $1 billion from the General Fund to the Washington Rescue Plan Transition Account.",
        "context",
    )
    add(
        "budget_stabilization",
        "FY2024",
        "The fund balance note reports $970,615,000. Another table shows $970,616,000. We use the note throughout.",
        "context",
    )
    add(
        "medical_low_income_adults",
        "FY2025",
        "The series began including the state Apple Health Expansion program in July 2024.",
    )
    add(
        "special_education_students",
        "2020-21",
        "The state moved services for children from birth to age two out of this program.",
    )
    add(
        "special_education_students",
        "2023-24",
        "The state raised the share of enrollment used for special education funding from 13% to 15%, then to 16% in 2024-25.",
    )
    add(
        "special_education_students",
        "2025-26",
        "The state ended the funding cap and expanded eligibility through the school year in which a student turns 22, or graduation if earlier.",
    )
    add(
        "common_school_fte",
        "2020-21",
        "The Caseload Forecast Council attributes part of the enrollment drop to pandemic schooling changes.",
        "context",
    )
    add(
        "dor_tax_collections",
        "FY2023",
        "First positive capital gains tax collections in this report. Collections follow the tax year.",
        "context",
        "Capital Gains",
    )
    return result


def verify(rows):
    expected = {
        "census_state_revenue": (13443299000, 70533634000),
        "census_state_spending": (17316358000, 75383734000),
        "census_general_spending": (14724379000, 36888688000),
        "census_direct_spending": (27327232000, 46480335000),
        "budgeted_spending": (38611705171, Decimal("85266443543.43")),
        "outlook_actual_spending": (16490446171, Decimal("37727669409.53")),
        "gfs_spending": (16079163497, Decimal("35651233772.19")),
        "governmental_revenue": (30903000000, 84299000000),
        "governmental_taxes": (16892000000, 39817000000),
        "governmental_spending": (32748000000, 86084000000),
        "acfr_general_revenue": (21449000000, 58611000000),
        "acfr_general_taxes": (14307000000, 33450000000),
        "acfr_general_spending": (20300000000, 60290000000),
        "state_fte": (111420, 133691),
        "gfs_fte": (45162, 49222),
        "budget_stabilization": (1638335000, 1018228000),
        "gfs_cash_revenue": (13036000000, 34360000000),
        "outlook_cash_revenue": (13036000000, 37641000000),
        "dor_tax_collections": (Decimal("29969618786.66"), Decimal("36071901752.40")),
        **{item[1]: item[-2:] for item in CASES},
    }
    check("all measures checked", set(expected), {m["id"] for m in definitions()})
    for mid, pair in expected.items():
        total = sorted(
            (r["period"], r["value"]) for r in rows if r["measure_id"] == mid and not r["category"]
        )
        check(mid, (total[0][1], total[-1][1]), pair)
        print(mid, len(total), *total[0], *total[-1])
    check(
        "capital gains",
        [r["value"] for r in rows if r["category"] == "Capital Gains"],
        [0, 0, Decimal("847529886.50"), Decimal("356331752.90"), Decimal("552098006.33")],
    )


def load(key):
    if key in FUNDS:
        return list(fiscal(key, fiscal_export(key)))
    data = fetch(URLS[key])
    if key.startswith("ofm"):
        y = key[3:]
        entry = REPORTS[y]
        check(f"{y} OFM, {entry['pages']} pages", hashlib.sha256(data).hexdigest(), entry["sha256"])
        return [figure("budget_stabilization", "FY" + y, entry["balance_thousands"] * 1000)]
    if key.startswith("census"):
        return list(census.records(int(key[-4:]), data))
    return list({"cash": cash, "caseload": caseloads, "dor": taxes}[key](data))


def main():
    with ThreadPoolExecutor(7) as pool:
        rows = [row for batch in pool.map(load, [*FUNDS, *URLS]) for row in batch]
    rows.extend(audited())
    verify(rows)
    source = dict(
        id=SID,
        title="Washington spending, revenue, staffing, reserves and caseloads",
        publisher="Washington OFM, LEAP, ERFC, DOR, Caseload Forecast Council and US Census Bureau",
        url=FISCAL,
        files=URLS,
        glossary="https://fiscal.wa.gov/HelpAndSupport/Glossary.aspx",
        changes=census.BASE
        + "gov-finances/tables/2022/Summary%20of%20Content%20Changes%20for%20State%20and%20Local%20Government%20Finance%20Surveys.pdf",
        child_welfare="https://lawfilesext.leg.wa.gov/biennium/2017-18/Pdf/Bills/Session%20Laws/House/1661-S2.SL.pdf",
        recasting="https://app.leg.wa.gov/committeeschedules/Home/Document/301004",
        retrieved_at=date.today().isoformat(),
        data_through="2026-08",
        update_cadence="Annual actuals, revised by reporting agencies",
        covers="Annual actuals only. Separate Census, governmental fund, accounting General Fund, budgeted, Outlook and General Fund-State series. School averages end in August. Fiscal years end in June.",
        leaves_out="No forecasts or enacted columns. Different fund groups and accounting methods overlap. Do not add them. Medical categories are not a count of unique Apple Health clients. Cash collections and accounting revenue differ.",
    )
    gov = [dict(id="wa", kind="state", name="Washington", county="")]
    folder = contract.write_source(source, definitions(), rows, gov, notes())
    saved = contract.read_source(folder)
    check("saved", len(saved["figures"]), len(rows))
    check("contract", contract.problems([saved]), [])
    print(len(rows), "rows")


if __name__ == "__main__":
    main()
