"""Rebuild the DOR study and screened IncRpt figures. See disclosures.py to refresh the snapshot."""

import hashlib
import json
import sys
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from decimal import Decimal
from pathlib import Path
from urllib.request import Request, urlopen

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1]))
import contract
from sources.school_finance.agency_files import Workbook
import disclosures

BASE = "https://dor.wa.gov/sites/default/files/"
FILES = {
    "workbook": BASE + "2024-01/Summary_of_Impacts_2024.xlsx",
    "study": BASE + "2024-01/2024_Exemption_Study.pdf",
    "controls": BASE + "2025-12/DescriptiveStatistics_2025.pdf",
    "reporting_change": BASE + "2022-02/DescriptiveStatistics2018.pdf",
}
DIGESTS = {
    "reporting_change": "c5394571fe3d7ebdb7aa6390c37a7f234e0a5d1442cef0e5d0a4e701d9bcb6ed",
    "study": "7922280a254c39fd55b8254aa0d3df564f3b60959298efeaa7d842b47a37e8db",
    "controls": "8c54a70aac6a6c1061b9c3e49ec9fba4cd1dc604e7c20b962e04002539766ba3",
    "companies": "8400dd5ed16b678d73d4219483e9225a360b6ed687deee6a0e85a8997555507a",
}
SERIES = {
    "state_savings": ("STATE Taxpayer Savings", "State taxes saved"),
    "state_repeal": ("STATE Revenues from Repeal", "Potential state revenue from repeal"),
    "local_savings": ("LOCAL Taxpayer Savings", "Local taxes saved"),
    "local_repeal": ("LOCAL Revenues from Repeal", "Potential local revenue from repeal"),
}
GROUPS = {
    "Business": "Businesses",
    "Individuals": "Households",
    "Agriculture": "Farming",
    "Interstate Commerce": "Interstate trade",
    "Tax Base": "What the tax covers",
    "Government": "Government",
    "Nonprofit": "Nonprofits",
    "Other": "Other",
}
TITLES = {
    "E1408-1": "Money, securities, patents and other intangible property",
    "E1533-1": "Personal and professional services",
    "E1083-1": "Sales of real estate",
    "E1579-1": "Sales protected by the state or federal constitution",
    "E1237-1": "Share of an estate below the tax threshold",
    "E1125-1": "Business income protected by the state or federal constitution",
    "E1074-1": "Employee wages and salaries",
    "E1630-1": "Groceries and food ingredients",
    "E1267-1": "Using a hazardous substance already taxed",
}
# Entries where the study explicitly describes a legal restriction or
# duplicate taxation. These are reading aids, not a legal test for repeal.
LEGAL = {
    1033,
    1074,
    1086,
    1125,
    1219,
    1224,
    1227,
    1229,
    1272,
    1312,
    1337,
    1360,
    1362,
    1363,
    1364,
    1366,
    1367,
    1368,
    1369,
    1370,
    1372,
    1488,
    1537,
    1541,
    1579,
    1633,
    1641,
    1766,
    1776,
    1777,
    1778,
    1793,
}
DOUBLE = {
    1014,
    1071,
    1124,
    1138,
    1156,
    1157,
    1185,
    1204,
    1207,
    1209,
    1222,
    1236,
    1242,
    1258,
    1263,
    1267,
    1274,
    1343,
    1344,
    1408,
    1480,
    1484,
    1485,
    1535,
    1574,
    1583,
    1759,
    1761,
    1762,
    1763,
    1767,
}
MISSING = {"CTI": "Confidential", "I": "Cannot determine", "M": "Less than $10,000"}


def check(label, actual, expected):
    if actual != expected:
        raise ValueError(f"{label}: {actual} != {expected}")


def fetch(key):
    with urlopen(Request(FILES[key], headers={"User-Agent": "civic-data-client/1.0"}), timeout=45) as f:
        data = f.read()
    if key in DIGESTS:
        check(key, hashlib.sha256(data).hexdigest(), DIGESTS[key])
    return data


def figure(key, year, category, value, company=False):
    return dict(
        government_id="wa",
        measure_id="tax_break_" + key,
        category=category,
        period_type="tax_year" if company else "fiscal_year",
        period=str(year) if company else f"FY{year}",
        value=value,
        status="final",
        data_through="",
    )


def study(book, figures):
    check("study sheets", book.sheets, ["Contents", "ALL Impacts"] + [v[0] for v in SERIES.values()])
    sheet = book.rows("ALL Impacts")
    rows = [r for r in sheet[4:] if r and isinstance(r[0], float)]
    check("study inventory", (len(sheet), len(rows), len({r[1] for r in rows})), (796, 786, 786))
    check("order", [r[0] for r in rows], list(range(1, 787)))
    totals = Counter()
    groups = Counter()
    items = {}
    for r in rows:
        _, code, law, title, tax, kind, category = r[:7]
        number = int(code[1:-2]) if code.endswith("-1") else None
        group = GROUPS[category.title()]
        if number in LEGAL:
            group = "Legal limits on taxation"
        elif number in DOUBLE:
            group = "Avoiding a second tax"
        label = TITLES.get(code, " ".join(title.split()))
        tax_name = tax.replace("B&O Tax", "Business and occupation tax").replace(
            "Retail Sales & Use Tax", "Sales and use tax"
        )
        items[code] = dict(
            category=f"{group} | {label} ({tax_name}, {code})",
            group=group,
            official_title=title,
            study_group=category,
            tax=tax,
            type=kind,
            law=law,
            unavailable={},
        )
    for i, (key, (tab, _)) in enumerate(SERIES.items()):
        separate = book.rows(tab)
        check(tab, len(separate), 790)
        col = 10 + 4 * i
        check(tab, [v.strip() for v in sheet[3][col : col + 4]], [f"FY {y}" for y in range(2024, 2028)])
        for r, other in zip(rows, separate[4:], strict=True):
            code = r[1]
            check(code, (code, r[col : col + 4]), (other[1], other[10:14]))
            item = items[code]
            for y, value in enumerate(r[col : col + 4], 2024):
                if isinstance(value, str):
                    item["unavailable"].setdefault(key, {})[y] = MISSING[value]
                    continue
                dollars = round(value * 1_000_000)
                totals[key, y] += dollars
                groups[key, y, item["group"]] += dollars
                figures.append(figure(key, y, item["category"], dollars))
    for (key, year), value in totals.items():
        figures.append(figure(key, year, "", value))
    for (key, year, group), value in groups.items():
        figures.append(figure(key + "_group", year, group, value))
    # Chapter 1, page 1 and Tables 2a and 2b, in dollars.
    check("FY25 savings", totals["state_savings", 2025], 54_689_446_000)
    check("FY25 repeal", totals["state_repeal", 2025], 24_600_443_000)
    for first, expected in [
        (2024, [107442559, 24600443, 84667057, 9529813]),
        (2026, [114990001, 67770317, 89255348, 24885004]),
    ]:
        check(
            first, [totals[k, first] + totals[k, first + 1] for k in SERIES], [x * 1000 for x in expected]
        )
    return items


def companies(figures):
    payload = (HERE / "companies.json").read_bytes()
    check("screened disclosures", hashlib.sha256(payload).hexdigest(), DIGESTS["companies"])
    data = json.loads(payload)
    check("reports", list(map(int, data)), list(disclosures.YEARS))
    disclosures.verify(json.loads((HERE / "controls.json").read_text()))
    for year, rows in data.items():
        for row in rows:
            company, program = row["company"], row["program"]
            if not disclosures.eligible(company):
                raise ValueError("Company requires privacy review")
            deferred = "Defer" in program
            raw = row["project_total_never_add_across_years" if deferred else "claimed"]
            if Decimal(raw) < disclosures.MINIMUM:
                raise ValueError("Small filing")
            key = "annual_deferral" if deferred else "claimed"
            if key in row:
                figures.append(figure(key, year, f"{company} | {program}", row[key], company=True))


def main():
    with ThreadPoolExecutor(len(FILES)) as pool:
        files = dict(zip(FILES, pool.map(fetch, FILES)))
    figures, measures = [], []
    items = study(Workbook(files["workbook"]), figures)
    companies(figures)
    for key, (_, label) in SERIES.items():
        definition = (
            "DOR's 2024 study assumes repeal on July 1, 2024. FY2025 generally has 11 months of receipts. "
            "Legal restrictions, behavior and property tax shifts can limit collections."
            if "repeal" in key
            else "DOR's 2024 study estimates what taxpayers save. Repeal may raise less or shift a tax to other payers."
        )
        for suffix, extra in [("", ""), ("_group", " by group")]:
            measures.append(
                dict(
                    id="tax_break_" + key + suffix,
                    label=label + extra,
                    basis="forecast",
                    unit="usd",
                    source_id=HERE.name,
                    definition=definition + " Only numeric estimates count. Group and item views overlap.",
                )
            )
    for key, label, definition in [
        (
            "claimed",
            "Company-reported tax incentives",
            "Reported amount for one program and tax year. Excludes deferrals.",
        ),
        (
            "annual_deferral",
            "Annual part of company tax deferrals",
            "Only DOR's Annual Deferral Amount. The full project can appear eight times. Never add full amounts across years.",
        ),
    ]:
        measures.append(
            dict(
                id="tax_break_" + key,
                label=label,
                basis="context",
                unit="usd",
                source_id=HERE.name,
                definition=definition
                + " Self-reported tax relief. No government payment. Reporting forms changed in 2018. Only selected companies with at least $100,000 reported for that program and year before annualization.",
            )
        )
    source = dict(
        id=HERE.name,
        title="Tax Exemption Study and company incentive disclosures",
        publisher="Washington Department of Revenue",
        url="https://dor.wa.gov/about/statistics-reports/tax-incentives/tax-exemptions-2024",
        files=FILES,
        disclosures="https://secure.dor.wa.gov/gteunauth/?Link=IncRpt",
        retrieved_at=date.today().isoformat(),
        disclosure_snapshot="2026-12-23",
        data_through="FY2027",
        update_cadence="Periodic study and annual company disclosures",
        covers="786 study entries for FY2024 to FY2027. exemptions.json retains citations and unavailable estimates. Groups use workbook labels with selected legal and double taxation purposes separated after reading the study. Table 4 reverses the workbook counts for Other and Tax Base. Screened company reports cover 2013 to 2025. companies.json separates repeated project totals from annual amounts.",
        leaves_out="Locally administered taxes such as city business taxes. Confidential, indeterminate and minimal amounts have no numeric row. IncRpt covers selected programs only. We omit uncertain names, noncompanies, company-program amounts below $100,000 and programs with fewer than three reporting accounts that year. Exact duplicates count once. Company reports cannot be added to study estimates.",
    )
    contract.write_source(
        source, measures, figures, [dict(id="wa", name="Washington", kind="state", county="")]
    )
    (HERE / "exemptions.json").write_text(
        json.dumps(items, indent=2, ensure_ascii=False, sort_keys=True) + "\n"
    )
    print(len(figures), "figures,", len(items), "study entries")


if __name__ == "__main__":
    main()
