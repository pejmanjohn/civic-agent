"""Washington DOR Comparative State and Local Taxes, FY2022 edition."""

import json
import sys
from collections import defaultdict
from datetime import date
from pathlib import Path
from urllib.request import Request, urlopen

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1]))
import contract
from sources.school_finance.agency_files import Workbook

BASE = "https://dor.wa.gov/sites/default/files/"
URL = BASE + "2025-06/Comparative_2022.xlsx"
WA, US = "Washington", "U.S. Average"
INCOME, CAPITA = "per_1000_income", "per_person"
SALES = [
    "General sales and gross receipts",
    "Taxes on specific goods and services",
    "All sales and gross receipts",
]
SHEETS = "TOC T1 C1 T2 T3 T4 T5 T6 C2 T7 T8 T9 T10 T11 C3 T12 T13 T14 T15 T16 T17 C4"
COUNTS = [28, 61, 6, 24, 20, 60, 60, 63, 6, 59, 24, 20, 59, 85, 5, 43, 61, 59, 60, 65, 61, 5]


def check(label, actual, expected):
    if actual != expected:
        raise ValueError(f"{label}: {actual} != {expected}")


def comparisons(book):
    sheets = {s.strip().replace("Table ", "T").replace("Chart ", "C"): book.rows(s) for s in book.sheets}
    check("sheet inventory", " ".join(sheets), SHEETS)
    check("row counts", list(map(len, sheets.values())), COUNTS)
    data = {}
    states = {r[0].title() for r in sheets["T1"][6:56]}
    check("state count", len(states), 50)

    def put(state, year, unit, category, amount, rank, table):
        key = (state, int(year), unit, category)
        if key in data:
            raise ValueError(f"duplicate {key}")
        data[key] = dict(amount=amount, rank=int(rank) if rank else None, source=table)

    for row in sheets["T6"][6:42]:
        for i in range(0, len(row), 5):
            year, wa, us, rank = row[i : i + 4]
            if year in (2001, 2003):
                check("Census gap", [wa, us, rank], ["n.a."] * 3)
                continue
            put(WA, year, INCOME, "", wa, rank, "T6")
            put(US, year, INCOME, "", us, None, "T6")
    check("long series", {k[1] for k in data}, set(range(1960, 2023)) - {2001, 2003})

    for table, unit, category in [
        ("T1", INCOME, ""),
        ("T4", INCOME, "Property"),
        ("T7", CAPITA, ""),
        ("T10", CAPITA, "Property"),
    ]:
        rows = sheets[table]
        check(table, {r[0].title() for r in rows[6:56]}, states)
        check(table, rows[57][0], US)
        for r in rows[6:56] + [rows[57]]:
            state = r[0].title()
            for year in range(2018 if table == "T1" else 2019, 2023):
                col = year - 2017 if table == "T1" else 1 + 3 * (year - 2019)
                rank = None if state == US else r[col + (6 if table == "T1" else 1)]
                if table == "T1" and state in (WA, US):
                    item = data[state, year, unit, category]
                    check(f"T1 vs T6 {year}", (item["amount"], item["rank"]), (r[col], rank))
                else:
                    put(state, year, unit, category, r[col], rank, table)

    for table, unit in [("T3", INCOME), ("T9", CAPITA)]:
        for year, r in zip(range(2022, 2012, -1), sheets[table][8:18]):
            check(table, r[0], year)
            check(f"{year} state + local", round(r[1] + r[5], 6), round(r[9], 6))
            for col, cat in [(1, "State only"), (5, "Local only")]:
                put(WA, year, unit, cat, r[col], r[col + 1], table)
            if unit == CAPITA and year < 2019:
                put(WA, year, unit, "", r[9], r[10], table)
            elif year == 2022:
                check(table, data[WA, year, unit, ""]["amount"], r[9])

    # T11 gives per-person collections. Divide by each state's total to get
    # the exact share and apply that share to T1. T12 prints the US shares.
    check("T11", {r[0].title() for r in sheets["T11"][7:57]}, states)
    for r in sheets["T11"][7:57]:
        state = r[0].title()
        check(state, round(r[1] + r[5], 6), round(r[9], 6))
        for cat, col in zip(SALES, [1, 5, 9]):
            put(state, 2022, CAPITA, cat, r[col], r[col + 2], "T11")
            share = r[col] / data[state, 2022, CAPITA, ""]["amount"]
            put(
                state, 2022, INCOME, cat, share * data[state, 2022, INCOME, ""]["amount"], None, "T11/T7*T1"
            )
    for cat in SALES:
        amounts = [data[s, 2022, INCOME, cat]["amount"] for s in states]
        for state in states:
            entry = data[state, 2022, INCOME, cat]
            entry["rank"] = 1 + sum(x > entry["amount"] for x in amounts)
    us = sheets["T12"][13]
    check("T12", us[0], US)
    for cat, share in zip(SALES, [us[3], us[4], us[3] + us[4]]):
        for unit in (CAPITA, INCOME):
            put(US, 2022, unit, cat, share * data[US, 2022, unit, ""]["amount"], None, "T12*US total")

    for unit, wa, us_total, rank in [(INCOME, 101.26, 107.30, 28), (CAPITA, 7457.76, 6691.25, 14)]:
        values = [data[s, 2022, unit, ""]["amount"] for s in states]
        item = data[WA, 2022, unit, ""]
        check(
            unit,
            (
                round(item["amount"], 2),
                round(data[US, 2022, unit, ""]["amount"], 2),
                item["rank"],
                1 + sum(x > item["amount"] for x in values),
            ),
            (wa, us_total, rank, rank),
        )
    return data


def main():
    with urlopen(Request(URL, headers={"User-Agent": "civic-data-client/1.0"}), timeout=45) as response:
        data = comparisons(Workbook(response.read()))
    measures, figures, notes = [], [], []
    detail = defaultdict(list)
    for unit, label in [(INCOME, "per $1,000 of personal income"), (CAPITA, "per resident")]:
        for scope, title in [
            ("wa", "Washington taxes"),
            ("us", "US taxes"),
            ("rank", "Washington rank for taxes"),
        ]:
            definition = (
                "State and local collections including business taxes. Rank 1 is highest. "
                "General sales includes business and occupation tax. Specific taxes include fuel and utilities. "
                "All sales combines both. State and local splits overlap the tax types. "
                "Sales per $1,000 uses each state's sales share times total taxes per $1,000. "
                "We rank those results. US sales use Table 12 shares times US totals."
            )
            measures.append(
                dict(
                    id=f"tax_{scope}_{unit}",
                    source_id=HERE.name,
                    label=f"{title} {label}",
                    unit="index" if scope == "rank" else "usd",
                    basis="context",
                    definition=definition,
                )
            )
    for (state, year, unit, cat), entry in sorted(data.items()):
        detail[state].append(dict(year=year, unit=unit, category=cat or "All taxes", **entry))
        if state not in (WA, US):
            continue
        for scope, value in [
            ("wa" if state == WA else "us", round(entry["amount"], 6)),
            ("rank", entry["rank"]),
        ]:
            if value is None:
                continue
            mid = f"tax_{scope}_{unit}"
            figures.append(
                dict(
                    government_id="wa",
                    measure_id=mid,
                    category=cat,
                    period_type="fiscal_year",
                    period=f"FY{year}",
                    value=value,
                    status="final",
                    data_through="",
                )
            )
            if scope == "rank" and unit == INCOME and not cat and year in (2013, 2018, 2020):
                notes.append(
                    dict(
                        government_id="wa",
                        measure_id=mid,
                        category="",
                        period=f"FY{year}",
                        kind="context",
                        note="Table 6 gives the long series. Table 3 reports a different combined rank.",
                    )
                )
    source = dict(
        id=HERE.name,
        title="Comparative State and Local Taxes",
        publisher="Washington Department of Revenue",
        url=URL,
        report=BASE + "2025-06/Comparative_2022_1.pdf",
        household_model=BASE + "2022-02/TaxStructureWorkGroupTechnicalNotes2020.pdf",
        household_report=BASE + "2022-02/TaxStructureWorkGroupPrelimReport2020.pdf",
        retrieved_at=date.today().isoformat(),
        data_through="FY2022",
        update_cadence="Annual, with a lag",
        covers="Table 6 from 1960. Washington state and local splits from 2013. All states from 2018 for income, 2019 for per person and property, 2022 for sales. See comparison.json.",
        leaves_out="No Census local data in 2001 or 2003. Chart 3 disagrees with Table 7 and marks values in missing years. We use the tables. Tables 3 and 9 can differ from the main series. Collections include businesses and visitors. These are not household bills.",
    )
    contract.write_source(
        source, measures, figures, [dict(id="wa", kind="state", name=WA, county="")], notes
    )
    (HERE / "comparison.json").write_text(json.dumps(detail, indent=2, sort_keys=True) + "\n")
    print(len(figures), "figures,", len(data), "comparisons")


if __name__ == "__main__":
    main()
