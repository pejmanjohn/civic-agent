"""Reproduce the growth decomposition from the checked source files, in billions."""

import csv
import gzip
import math
import sys
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from prices import keep_up


def totals():
    values = defaultdict(dict)
    for source in ("state_history", "prices_and_incomes"):
        with gzip.open(Path(__file__).resolve().parent.parent / source / "figures.csv.gz", "rt") as f:
            for row in csv.DictReader(f):
                mid = row["measure_id"]
                if row["government_id"] != "wa" or row["period_type"] != "fiscal_year":
                    continue
                if row["status"] != "final" and not (
                    mid in ("cpi_us", "cpi_seattle") and row["status"] == "provisional"
                ):
                    continue
                year = int(row["period"].removeprefix("FY"))
                values[mid, year][row["category"]] = float(row["value"])
    return values


def growth(values, mid, start, end, index):
    def get(m, y):
        return values[m, y][""]

    ratio = get(index, end) / get(index, start)
    p0, p1 = get("population_april", start), get("population_april", end)
    a, b = get(mid, start), get(mid, end)
    prices = a * (ratio - 1)
    population = a * ratio * (p1 / p0 - 1)
    remainder = b - a - prices - population
    if index == "cpi_us":
        baseline = keep_up(a, f"FY{start}", f"FY{end}", p0, p1)
        assert math.isclose(baseline, b - remainder, abs_tol=0.01)
    # Independent per-person calculation in the final year's dollars.
    assert math.isclose((b / p1 - get(mid, start) / p0 * ratio) * p1, remainder, abs_tol=0.01)
    parts = {
        label: v - get_start * ratio * p1 / p0
        for label, get_start in values[mid, start].items()
        if label and (v := values[mid, end].get(label)) is not None
    }
    if parts:
        assert abs(sum(parts.values()) - remainder) < (
            5e6 if mid.startswith(("governmental", "acfr")) else 0.01
        )
    return [a, b, b - a, prices, population, remainder], parts


def main():
    v = totals()
    for end in (2026, 2025):
        for start in (2010, 2014, 2019):
            for index in ("cpi_us", "cpi_seattle", "pce_ipd"):
                print(start, end, index)
                measures = [
                    "governmental_spending",
                    "governmental_revenue",
                    "governmental_taxes",
                    "acfr_general_spending",
                    "acfr_general_revenue",
                    "outlook_cash_revenue",
                ]
                if end == 2025 and start >= 2014:
                    measures.extend(["budgeted_spending", "outlook_actual_spending", "gfs_spending"])
                for mid in measures:
                    numbers, parts = growth(v, mid, start, end, index)
                    print(mid, *(f"{n/1e9:.3f}" for n in numbers), f"{100*(numbers[1]/numbers[0]-1):.2f}%")
                    if parts:
                        print(
                            "  ",
                            {k: round(n / 1e9, 3) for k, n in sorted(parts.items(), key=lambda kv: -kv[1])},
                        )
    for y in range(2008, 2027):
        income = v["personal_income", y][""]
        tax = v["governmental_taxes", y][""]
        print(y, f"income {income/1e9:.4f}, taxes {tax/1e9:.3f}, share {100*tax/income:.3f}%")
    for start in (2010, 2014, 2019):
        for end in (2025, 2026):
            print(
                start,
                end,
                {
                    k: round((v[k, end][""] / v[k, start][""] - 1) * 100, 2)
                    for k in [
                        "population_april",
                        "personal_income",
                        "state_fte",
                        "pce_ipd",
                        "cpi_us",
                        "cpi_seattle",
                    ]
                },
            )


if __name__ == "__main__":
    main()
