"""Build Washington local government actuals from the September 2026 FIT milestone."""
from __future__ import annotations

import gzip
import json
import sys
import time
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from decimal import Decimal
from pathlib import Path
from urllib.parse import quote
from urllib.request import Request, urlopen

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1]))
from contract import government_id, write_source

SID = "sao_filings"
API = "https://portal.sao.wa.gov/FIT/api/Snapshots(34)/"
YEARS = list(range(2015, 2026))
LOCAL = {"06": "county", "07": "city"}
DIMS = ("fund eq null and fundTypeId eq null and fundCategoryId eq null and "
        "expenditureObjectId eq null and subElementId eq null")
CUBE = "Schedule1AggregationsByGovt?$filter=govTypeCode in ('06','07') and " + DIMS
AMOUNT = "totalAmountExclIntlSrvc"
QUERIES = {
    "detail": "detail",
    "seattle_police": CUBE + " and mcag eq '0433' and fsSectionId eq 30 and subAccountId eq 2083 and elementId ne null"
                      "&$select=mcag,year,elementId,totalAmountExclIntlSrvc&$count=true",
    "metrics": "GovernmentMetrics?$count=true",
    "annual_revenue": "Schedule1AggregationsByGovt?$filter=year eq 2025 and " + DIMS +
                      " and elementId eq null and basicAccountId eq null and subAccountId eq null "
                      "and fsSectionId eq 20&$select=mcag,year,totalAmountExclIntlSrvc&$count=true",
    "governments": "LocalGovernments?$select=mcag,govTypeCode,commonName,countyCodes,fiscalYearEnd&$count=true",
    "filings": "FilingStatuses?$count=true",
    "sections": CUBE + " and fsSectionId in (20,30,35) and elementId eq null and basicAccountId eq null "
                "and subAccountId eq null&$select=mcag,year,fsSectionId,totalAmountExclIntlSrvc&$count=true",
    "accounts": CUBE + " and fsSectionId in (20,30,35) and elementId eq null and basicAccountId ne null "
                "and subAccountId ne null&$select=mcag,year,fsSectionId,subAccountId,totalAmountExclIntlSrvc&$count=true",
    "taxes": CUBE + " and fsSectionId eq 20 and elementId ne null and basicAccountId eq 6 "
             "and subAccountId ne null&$select=mcag,year,subAccountId,elementId,totalAmountExclIntlSrvc&$count=true",
    "health": "IndicatorReports?$filter=measure ne null and (contains(code,'DebtLoad') or "
              "contains(code,'Sufficiency') or contains(code,'Sustainability'))"
              "&$select=mcag,year,code,instanceCode,subTitle,measure,filingBasis&$count=true",
}
URLS = {name: API + quote(query, safe="()',$=&?") for name, query in QUERIES.items()}
CHECKS = {
    # Snapshot 34 GovernmentMetrics, 2024 revenue and spending in dollars.
    "0433": (6460233468, 5579811007),
    "0724": (729876646, 648638448),
    "0374": (728857371, 544983739),
    "0127": (6204971000, 5312711000),
    "0152": (1086328271, 883659316),
}
GAP = "Difference between FIT headline and service accounts"


def check(actual, expected, label):
    if actual != expected:
        raise ValueError(f"{label}: {actual} vs {expected}")


def fetch(name):
    req = Request(URLS[name], headers={"User-Agent": "civic-data-client/1.0", "Accept-Encoding": "gzip"})
    for attempt in range(3):
        try:
            with urlopen(req, timeout=60) as response:
                raw = response.read()
                if response.headers.get("Content-Encoding") == "gzip":
                    raw = gzip.decompress(raw)
                payload = json.loads(raw, parse_float=Decimal)
            break
        except (OSError, EOFError, json.JSONDecodeError):
            if attempt == 2:
                raise
            time.sleep(1 + attempt)
    if name == "detail":
        return payload
    rows = payload["value"]
    check(len(rows), payload["@odata.count"], name)
    check(payload.get("@odata.nextLink"), None, name)
    print(name, len(rows), flush=True)
    return rows


def key(r):
    return r["mcag"], r["year"]


def index(rows, get_key=key):
    indexed = {get_key(r): r for r in rows}
    check(len(indexed), len(rows), "unique source keys")
    return indexed


def jurisdictions(data, active):
    detail = data["detail"]
    counties = {r["countyCode"]: r["countyName"] for r in detail["counties"]}
    types = {r["code"]: r["description"] for r in detail["governmentTypes"]}
    records = index(data["governments"], lambda r: r["mcag"])
    check(set(records), {r["mcag"] for r in detail["governments"]}, "FIT roster")
    ids, special, year_ends = {}, [], {}
    for code in sorted(active):
        r = records[code]
        name = r["commonName"].strip()
        year_ends[code] = r["fiscalYearEnd"]
        kind = LOCAL.get(r["govTypeCode"])
        if kind:
            check(year_ends[code], "12/31", name)
            # OFM spells Saint John with an abbreviation.
            ids[code] = government_id(kind, "St. John" if code == "0825" else name)
        else:
            gid = ids[code] = government_id("special", code)
            special.append(dict(id=gid, kind="special", name=name, detail=types[r["govTypeCode"]],
                                county=", ".join(counties[n] for n in r["countyCodes"])))
    check(len(set(ids.values())), len(ids), "distinct governments")
    check(Counter(i.split(":")[0] for i in ids.values() if not i.startswith("special:")),
          Counter(city=281, county=39), "all cities and counties")
    check(sum(end != "12/31" for end in year_ends.values()), 72, "non-calendar fiscal years")
    return ids, special, year_ends


def breakdowns(data, local):
    mapping = json.loads((HERE / "mapping.json").read_text())
    prefixes = {}
    for measure, groups in mapping.items():
        for category, codes in groups.items():
            for code in codes:
                if any(p.startswith(code) or code.startswith(p) for p in prefixes):
                    raise ValueError(f"Overlapping BARS prefix {code}")
                prefixes[code] = measure, category
    accounts = index(data["detail"]["accountDescriptors"], lambda r: r["id"])
    groups = defaultdict(lambda: defaultdict(Counter))

    def assign(k, code, amount):
        for size in (3, 4, 5):
            if code[:size] in prefixes:
                measure, category = prefixes[code[:size]]
                groups[k][measure][category] += amount
                return
        raise ValueError(f"Unmapped BARS code {code}")

    # Replace the broad tax groups with their children. Never add both levels.
    taxes = Counter()
    for r in data["taxes"]:
        k = key(r)
        taxes[k, r["subAccountId"]] += r[AMOUNT]
        assign(k, accounts[r["elementId"]]["logicalAccount"], r[AMOUNT])
    sums = Counter()
    for r in data["accounts"]:
        k, section, sub = key(r), r["fsSectionId"], r["subAccountId"]
        code = accounts[sub]["logicalAccount"]
        sums[k, section] += r[AMOUNT]
        if section == 20 and code.startswith("31"):
            check(taxes.pop((k, sub)), r[AMOUNT], (k, code))
        elif section != 35 or code.startswith(("591", "592", "594", "595")):
            assign(k, code, r[AMOUNT])
    check(len(taxes), 0, "unmatched tax groups")
    sections = {(key(r), r["fsSectionId"]): r[AMOUNT] for r in data["sections"]}
    check(len(sections), len(data["sections"]), "section keys")
    check(len(sums), len(sections), "count of BARS section totals")
    for k, value in sections.items():
        check(sums.get(k), value, k)
    check(set(groups) - local.keys(), set(), "orphan accounts")
    gaps = Counter()
    for k, r in local.items():
        values = groups[k]
        check(sum(values["sao_revenue"].values()), r["revenues"], (k, "revenue"))
        spending = values["sao_spending"]
        diff = r["expenditures"] - sum(spending.values())
        if diff:
            # The full section 30 subtotal is also lower in these 39 filings.
            check(sum(spending.values()), sections[k, 30], (k, "spending"))
            gaps[k[0]] += 1
            spending[GAP] = diff
        check(sum(spending.values()), r["expenditures"], (k, "spending"))
        if k[0] in CHECKS and k[1] == 2024:
            actual = sum(values["sao_revenue"].values()), sum(spending.values())
            check(actual, CHECKS[k[0]], k)
            print(k, actual, "vs FIT", CHECKS[k[0]])
    check(gaps, Counter({"0247": 9, "0664": 8, "0679": 8, "0776": 8, "0610": 6}), "FIT differences")
    return groups


MEASURES = {
    "sao_spending": ("Total spending", "FIT GovernmentMetrics expenditures. Service rows use Schedule 1 section 30, excluding internal service and agency funds. "
                     "Transfers, debt payments and capital outlays are separate from this total. Other charges between funds may still appear twice. "
                     "In 39 filings the FIT headline exceeds section 30. A separate difference row shows the exact gap without assigning it to a service."),
    "sao_revenue": ("Total revenue", "FIT GovernmentMetrics revenues. City and county rows use Schedule 1 section 20 excluding internal service and agency funds. "
                    "Excludes transfers in, borrowing and other financing sources. Utility charges and utility taxes are separate."),
    "sao_capital": ("Capital spending", "BARS 594 and 595 in section 35, outside total spending. Includes purchases and construction reported there, excluding internal service funds."),
    "sao_debt_payments": ("Debt payments", "BARS 591 and 592 in section 35, outside total spending. Principal, interest and other debt costs, excluding internal service funds and separate refunding accounts."),
    "sao_debt_load": ("Debt payments as a share of revenue", "FIT CASH56 or GAAP67. Principal and interest divided by revenue for governmental funds. Excludes enterprise funds."),
    "sao_margin": ("Revenue left after spending and debt payments", "FIT CASH54 or GAAP64. Revenue less spending and debt payments, as a percent of governmental fund revenue. Excludes enterprise funds and capital outlays."),
    "sao_enterprise_debt_load": ("Debt payments by enterprise fund", "FIT CASH57 or GAAP68. Principal and interest as a percentage of each fund's revenue. Do not add percentages across funds."),
    "sao_general_coverage": ("General fund reserves as a share of annual costs", "FIT CASH47 or GAAP58. Ending cash and investments for cash filers or ending fund balance for GAAP filers. Costs include spending, debt service and transfers."),
    "sao_governmental_coverage": ("Governmental fund reserves as a share of annual costs", "FIT CASH48 or GAAP59. Includes the general fund. Ending cash and investments for cash filers or ending fund balance for GAAP filers. Costs include spending, debt service and transfers."),
    "sao_enterprise_coverage": ("Cash as a share of annual costs by enterprise fund", "FIT CASH49 or GAAP59A. Cash and investments compared with spending, debt service and transfers for cash filers or expenses less depreciation for GAAP filers. Do not add percentages across funds."),
}
DOLLARS = {"sao_revenue", "sao_spending", "sao_capital", "sao_debt_payments"}
INDICATORS = {
    "CASH56": "sao_debt_load", "GAAP67": "sao_debt_load",
    "CASH54": "sao_margin", "GAAP64": "sao_margin",
    "CASH57": "sao_enterprise_debt_load", "GAAP68": "sao_enterprise_debt_load",
    "CASH47": "sao_general_coverage", "GAAP58": "sao_general_coverage",
    "CASH48": "sao_governmental_coverage", "GAAP59": "sao_governmental_coverage",
    "CASH49": "sao_enterprise_coverage", "GAAP59A": "sao_enterprise_coverage",
}


def main():
    with ThreadPoolExecutor(6) as pool:
        data = dict(zip(QUERIES, pool.map(fetch, QUERIES)))
    detail = data["detail"]
    check(detail["id"], 34, "snapshot")
    check(detail["includedYears"], YEARS, "years")
    check(len(detail["governments"]), 3020, "roster")
    metrics = index(data["metrics"])
    check(set(metrics), {(r["mcag"], y) for r in data["governments"] for y in YEARS}, "metrics grid")
    filings = index(data["filings"])
    for k, r in metrics.items():
        check(r["revenues"] is None, r["expenditures"] is None, k)
        if r["revenues"] is not None and k in filings and not filings[k]["dateSubmitted"]:
            raise ValueError(f"{k} has metrics without a submission")
    reported = {k: r for k, r in metrics.items() if r["revenues"] is not None}
    latest_revenue = sum(r["revenues"] for (code, year), r in reported.items() if year == 2025)
    check(latest_revenue, sum(r[AMOUNT] for r in data["annual_revenue"]), "2025 section 20")
    check(latest_revenue, Decimal("62574623139.7665"), "2025 FIT headline revenues")
    active = {c for (c, y), r in reported.items() if r["revenues"] or r["expenditures"]}
    ids, special, year_ends = jurisdictions(data, active)
    included = {k: r for k, r in reported.items() if k[0] in ids}
    local = {k: r for k, r in included.items() if not ids[k[0]].startswith("special:")}
    check(len(local), 3440, "city and county years")
    groups = breakdowns(data, local)
    # Check the filed lines behind the Seattle reporting warnings without changing the amounts.
    check(len(data["seattle_police"]), 69, "Seattle law enforcement elements")
    admin, = [a["id"] for a in detail["accountDescriptors"] if a["logicalAccount"] == "52110"]
    amounts = {r["year"]: r[AMOUNT] for r in data["seattle_police"] if r["elementId"] == admin}
    check([amounts[y] for y in (2017, 2018, 2019)],
          list(map(Decimal, ["67071232.717", "164050117.91", "103823462"])), "Seattle police administration")
    for year, drainage, sewer in [(2023, 180139673, 343099813), (2024, 353962084, 167675416)]:
        filed = groups["0433", year]["sao_spending"]
        check((filed["Storm drainage"], filed["Sewer and reclaimed water"]), (drainage, sewer), year)
    figures = []

    def emit(k, measure, amount, category=""):
        code, year = k
        calendar = year_ends[code] == "12/31"
        figures.append(dict(government_id=ids[code], measure_id=measure, category=category,
                            period_type="calendar_year" if calendar else "fiscal_year",
                            period=str(year) if calendar else f"FY{year}", value=format(Decimal(amount).normalize(), "f"),
                            status="provisional" if year == 2025 else "final", data_through=""))

    for k, r in included.items():
        emit(k, "sao_spending", r["expenditures"])
        emit(k, "sao_revenue", r["revenues"])
        for measure, parts in groups.get(k, {}).items():
            if measure in ("sao_debt_payments", "sao_capital"):
                emit(k, measure, sum(parts.values()))
            for category, value in parts.items():
                emit(k, measure, value, category)

    units = {r["code"]: r["measureUnitInfo"]["code"] for r in detail["indicatorNames"]}
    for r in data["health"]:
        k = key(r)
        measure = INDICATORS.get(r["code"].split(".")[0])
        if not measure or k not in included:
            continue
        if k in filings:
            check(r["filingBasis"], filings[k]["filingBasis"], k)
        amount = r["measure"]
        if measure.endswith("_coverage"):
            check(units[r["code"]], "DAY", r["code"])
            amount = (Decimal(amount) * 100 / 365).quantize(Decimal("0.0001"))
            check(round(amount * Decimal("3.65")), r["measure"], (k, "FIT days"))
        else:
            check(units[r["code"]], "PERCENT_TENTH", r["code"])
        category = r["subTitle"].strip() if "enterprise" in measure else ""
        emit(k, measure, amount, category)

    counts = {}
    for y in YEARS:
        annual = [r for k, r in filings.items() if k[1] == y]
        counts[y] = dict(submitted=sum(bool(r["dateSubmitted"]) for r in annual),
                         no_filing=sum(r["missingFilingReason"] == "NoFiling" for r in annual),
                         headline_totals=sum(k[1] == y for k in reported),
                         published=sum(k[1] == y for k in included),
                         cities=sum(k[1] == y and ids[k[0]].startswith("city:") for k in local),
                         counties=sum(k[1] == y and ids[k[0]].startswith("county:") for k in local))
        print(y, counts[y])
    check(counts[2025]["submitted"], 1739, "2025 submissions")
    check(counts[2025]["no_filing"], 144, "2025 missing filings")
    check(sum(r["missingFilingReason"] == "PendingEdits" for k, r in filings.items() if k[1] == 2025),
          7, "2025 pending edits")
    check(counts[2025]["headline_totals"], 1731, "2025 headline totals")
    check(len(reported.keys() - filings.keys()), 13, "historic totals without filing status")
    source = dict(
        id=SID, title="Local government annual financial reports", publisher="Washington State Auditor's Office",
        url=URLS["metrics"], urls={**URLS, "fund_types": "https://portal.sao.wa.gov/FIT/api/FundTypes",
                                 "milestones": "https://portal.sao.wa.gov/FIT/api/Snapshots?$filter=id%20in%20(33,34)"},
        mapping="mapping.json lists BARS logical account prefixes. Use tax elements for 31 and subaccounts elsewhere. "
                "Only the named section 35 groups are published. The FIT difference row has no BARS code.",
        filing_count_notes="Submitted counts dated filings, including reports of no activity. Headline totals count non-null "
                           "GovernmentMetrics pairs. Published counts exclude 52 districts with only zeros across the series. "
                           "The city and county counts refer to published pairs.",
        snapshot_note="FIT lists 1,732 filers with data in its 2025 banner. Of 1,739 submissions, seven await edits "
                      "and one more has no headline totals. The banner shows $86,988,127,110.57 in revenue. "
                      "GovernmentMetrics and section 20 excluding internal services both sum to $62,574,623,139.7665. "
                      "The reason for the banner difference is unknown. Do not treat the sum as consolidated statewide revenue.",
        retrieved_at=date.today().isoformat(), data_through="2025-12-31",
        update_cadence="Annual filings with periodic revisions", filing_counts=counts,
        covers="Financial Intelligence Tool (FIT), snapshot 34, revised September 30, 2026. "
               "Years ending in 2015 through 2025. FIT lists 72 districts with non-December year ends. "
               "City and county totals include utilities. "
               "District counties identify the FIT home county, not the full service area. "
               "Cash filers report receipts and payments. GAAP filers use modified accrual for governmental funds "
               "and accrual for business activities, which can include depreciation. "
               "The same transaction can appear in two governments' reports.",
        leaves_out="No schools, budgets, missing headline totals or districts with no revenue or spending in any year. "
                   "No service breakdown for districts. Indicators depend on the fund and filing basis. "
                   "2025 is provisional. FIT lists 1,739 submissions, 144 missing filings and 1,731 pairs of headline totals. "
                   "Thirteen older district reports have totals but no matching status record. "
                   "Years with reported zeros are retained for included governments.",
    )
    measures = []
    for mid, (label, definition) in MEASURES.items():
        if mid.endswith("_coverage"):
            definition += " FIT days divided by 365 and multiplied by 100. Multiply this percentage by 3.65 and round to recover days."
        measures.append(dict(id=mid, label=label, definition=definition, source_id=SID,
                             basis="filed_actual", unit="usd" if mid in DOLLARS else "percent"))
    # Keep the filing basis by year. A government can change accounting methods.
    with gzip.GzipFile(filename=str(HERE / "filing_basis.csv.gz"), mode="wb", mtime=0) as out:
        out.write(b"government_id,mcag,period,year_end,filing_basis\n")
        for code, year in sorted(included):
            basis = filings.get((code, year), {}).get("filingBasis", "")
            period = str(year) if year_ends[code] == "12/31" else f"FY{year}"
            out.write(f"{ids[code]},{code},{period},{year_ends[code]},{basis}\n".encode())
    write_source(source, measures, figures, special)
    print(len(ids), "governments,", len(figures), "figures")


if __name__ == "__main__":
    main()
