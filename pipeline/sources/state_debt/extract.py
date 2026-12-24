"""Rebuild from pinned OFM tables. See transcribe.py for exact PDF pages."""

import csv
import hashlib
import sys
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path
from urllib.request import Request, urlopen

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1]))
import contract

BASE = "https://ofm.wa.gov/wp-content/uploads/"
FILES = {
    "2017": BASE + "sites/default/files/public/accounting/report/CAFR/2017/CAFR17.pdf",
    "2026": BASE + "2026/12/2026_ACFR_State_of_Washington.pdf",
}
DIGESTS = {
    "2017": "a2de49babb12269cf165721e1a64376608aa616ad05bf4f87b47474c96b5aae6",
    "2026": "8414616c59158c8a3d053dc2dfdc5f66c28ffff5cb740751435b6dc9a68b2151",
    "csv": "56474519a0dd7ab878c4e4946a942dcb52c90fc7ffb69d766761122c41cf55f4",
}
TYPES = dict(
    go="General obligation bonds",
    revenue="Revenue bonds",
    certificates="Certificates of participation",
    capital="Capital leases and installment contracts",
    installments="Installment contracts",
    leases="Leases",
    subscriptions="Technology subscriptions",
)
PLANS = dict(
    PERS="Public employees",
    TRS="Teachers",
    PSERS="Public safety employees",
    LEOFF="Law enforcement officers and firefighters",
)
METRICS = {
    "total": (
        "State debt outstanding",
        "usd",
        "Schedule 10. Primary government debt on June 30, including business activities. Includes bond premiums and discounts. Rounded to millions. Do not add years.",
    ),
    "per_person": (
        "State debt per resident",
        "usd",
        "Schedule 10. OFM divides debt by population from Schedule 14. The result is not a bill.",
    ),
    "income_share": (
        "State debt as a share of personal income",
        "percent",
        "Schedule 10. OFM uses the previous year's income for the newest year in a report.",
    ),
    "payments": (
        "State debt payments",
        "usd",
        "Schedule 4. Principal and interest expenditures of governmental funds. Excludes business activities. Includes bonds outside the legal limit.",
    ),
    "limit": (
        "Annual limit on covered debt payments",
        "usd",
        "Schedule 11. Only debt subject to the limit. The revenue base changed in 2015.",
    ),
    "rate": (
        "Legal limit as a share of average revenue",
        "percent",
        "Schedule 11. Applied to average general state revenue. A three-year average through 2014 and six years after that. The statutory limit was tighter before 2010.",
    ),
    "peak": (
        "Highest projected annual payment on covered bonds",
        "usd",
        "Schedule 11. Largest future annual payment on outstanding bonds subject to the limit, as of June 30.",
    ),
    "available": (
        "Unused annual payment capacity",
        "usd",
        "Schedule 11. Limit less projected peak payments on covered bonds. OFM rounds each amount separately to millions.",
    ),
    "used": (
        "Share of the payment limit used",
        "percent",
        "100 minus the unused percentage in Schedule 11. Excludes bonds outside the legal limit.",
    ),
    "pension": (
        "Pension assets as a share of promised benefits",
        "percent",
        "Required supplementary information. Plan fiduciary net position divided by total pension liability at June 30 of the measurement year. Includes all employers in each plan. Never add the percentages or include these obligations in bond debt.",
    ),
}


def check(key, actual, expected):
    if actual != expected:
        raise ValueError(f"{key}: {actual} != {expected}")


def verify(edition):
    with urlopen(Request(FILES[edition], headers={"User-Agent": "civic-data-client/1.0"}), timeout=50) as f:
        check(edition, hashlib.sha256(f.read()).hexdigest(), DIGESTS[edition])


def records():
    csv_path = HERE / "schedules.csv"
    check("transcription", hashlib.sha256(csv_path.read_bytes()).hexdigest(), DIGESTS["csv"])
    debt, pensions = defaultdict(dict), defaultdict(dict)
    with csv_path.open() as stream:
        for edition, table, name, first, *amounts in list(csv.reader(stream))[1:]:
            for offset, text in enumerate(amounts):
                if not text:
                    continue
                year = int(first) - offset
                if edition == "2017" and year == 2017 and name in ("capital", "business_capital"):
                    # The newer edition shows these amounts as installment contracts.
                    continue
                row = pensions[year] if table == "RSI" else debt[year]
                value = float(text) if "." in text else int(text)
                # Use the newer population, income and precision for the overlap.
                if name in row and name not in ("rate", "per_person", "income_share", "unused_percent"):
                    check((year, name), value, row[name])
                row[name] = value
    check("debt years", sorted(debt), list(range(2008, 2027)))
    check("pension years", sorted(pensions), list(range(2014, 2026)))
    for year, row in debt.items():
        by_type = defaultdict(int)
        for prefix, subtotal in [("", "government"), ("business_", "business")]:
            parts = {label: row[prefix + k] for k, label in TYPES.items() if prefix + k in row}
            check((year, subtotal), sum(parts.values()), row[subtotal])
            for label, amount in parts.items():
                by_type[label] += amount
        check(year, sum(by_type.values()), row["total"])
        if abs(row["peak"] + row["available"] - row["limit"]) > 1:
            raise ValueError(f"Debt service margin exceeds rounding tolerance in {year}")
        for label, amount in by_type.items():
            yield year, "total", label, amount
        for name in ("total", "per_person", "income_share", "limit", "rate", "peak", "available"):
            yield year, name, "", row[name]
        yield year, "used", "", round(100 - row["unused_percent"], 1)
        yield year, "payments", "", row["principal"] + row["interest"]
        for key in ["principal", "interest"]:
            yield year, "payments", key.title(), row[key]
    for year, plans in pensions.items():
        check(year, len(plans), 7)
        for plan, ratio in plans.items():
            abbreviation, number = plan.split()
            yield year, "pension", f"{PLANS[abbreviation]} ({abbreviation}) Plan {number}", ratio
    check("2008, 2017, 2026", [debt[y]["total"] for y in (2008, 2017, 2026)], [15351, 26591, 36001])
    check(
        "FY2026 payments and limit",
        [debt[2026][k] for k in ("principal", "interest", "limit")],
        [1340, 1213, 2420],
    )


def main():
    with ThreadPoolExecutor(2) as pool:
        list(pool.map(verify, FILES))
    source = dict(
        id=HERE.name,
        title="Washington annual financial reports, debt and pensions",
        publisher="Washington Office of Financial Management",
        url="https://ofm.wa.gov/spending/financial-audit-reports/annual-comprehensive-financial-report/",
        files=FILES,
        retrieved_at=date.today().isoformat(),
        data_through="2026-06-30",
        update_cadence="Annual",
        covers="2017 and 2026 reports, schedules 4, 10 and 11. Newer figures take precedence. Seven retirement plans by measurement year through 2025.",
        leaves_out="Excludes local governments and component units. Debt is a balance, separate from annual payments. Excludes pensions and other non-debt liabilities. The payment limit covers only some debt.",
    )
    measures = [
        dict(
            id="debt_" + key,
            label=label,
            unit=unit,
            source_id=HERE.name,
            definition=description,
            basis="forecast" if key == "peak" else "context" if unit == "percent" else "filed_actual",
        )
        for key, (label, unit, description) in METRICS.items()
    ]
    figures, notes = [], []
    for year, key, category, amount in records():
        if METRICS[key][1] == "usd" and key != "per_person":
            amount *= 1_000_000
        target = dict(government_id="wa", measure_id="debt_" + key, period=f"FY{year}", category=category)
        figures.append(
            dict(**target, period_type="fiscal_year", value=amount, status="final", data_through="")
        )
        if key in ("total", "per_person", "income_share") and not category and year in (2022, 2023):
            notes.append(
                dict(
                    **target,
                    kind="series_break",
                    note={
                        2022: "GASB 87 changed lease reporting. The balance now includes leases shown separately.",
                        2023: "GASB 96 added technology subscription obligations.",
                    }[year],
                )
            )
        if key == "income_share" and year == 2026:
            notes.append(
                dict(
                    **target,
                    kind="context",
                    note="OFM used 2025 income because 2026 income was unavailable.",
                )
            )
        if key == "total" and year == 2026 and category == "General obligation bonds":
            notes.append(
                dict(
                    **target,
                    kind="context",
                    note="Schedule 10 reports the carrying amount. Note 7 reports $25,403,068,000 in principal separately from premiums and accreted interest.",
                )
            )
        if key == "total" and year == 2026 and not category:
            notes.append(
                dict(
                    **target,
                    kind="context",
                    note="Schedule 10 totals $36.001 billion. The financial overview reports $36.000 billion with premiums shown separately. Both tables round to millions.",
                )
            )
        if key == "used" and year == 2026:
            notes.append(
                dict(
                    **target,
                    kind="context",
                    note="The financial report dates this calculation June 30, 2026. The State Treasurer's signed certificate for fiscal year 2026 dates the same numbers June 30, 2025, so they leave out what the state borrowed after that.",
                )
            )
        if key == "limit" and year in (2010, 2015):
            notes.append(
                dict(
                    **target,
                    kind="series_break",
                    note="The statutory limit changed to match the constitutional limit."
                    if year == 2010
                    else "A constitutional amendment changed the rate and moved from a three-year to a six-year average of revenues.",
                )
            )
    contract.write_source(
        source, measures, figures, [dict(id="wa", name="Washington", kind="state", county="")], notes
    )
    print(len(figures), "figures")


if __name__ == "__main__":
    main()
