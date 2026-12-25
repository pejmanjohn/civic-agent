"""Compare money across years using the national all-items CPI-U, from places/us/about-inflation.

BLS has monthly national coverage. Seattle covers only part of Washington
and its publication schedule varies. This is a household purchasing-power
benchmark, not a measure of what it costs the state to deliver services.
A missing index raises ValueError. Never replace a missing month with an
estimate, even for a biennium.
"""

import csv
import math
import re
from functools import lru_cache
from pathlib import Path

DATA = Path(__file__).resolve().parents[1] / "places/us/about-inflation/figures.csv"


@lru_cache(maxsize=1)
def _indexes():
    with DATA.open(encoding="utf-8", newline="") as stream:
        return {
            (r["period_type"], r["period"]): (float(r["value"]), r["status"])
            for r in csv.DictReader(stream)
            if r["measure"] == "cpi_us" and r["status"] in ("final", "provisional")
        }


def _period_type(period):
    if re.fullmatch(r"\d{4}", period):
        return "calendar_year"
    if re.fullmatch(r"FY\d{4}", period):
        return "fiscal_year"
    if re.fullmatch(r"\d{4}-\d{2}", period):
        length = (int(period[-2:]) - int(period[:4])) % 100
        if length in (1, 2):
            return "school_year" if length == 1 else "biennium"
    raise ValueError(f"Invalid period {period!r}")


def _index(period, kind):
    if _period_type(period) != kind:
        raise ValueError(f"Expected {kind}, got {period!r}")
    if kind == "biennium":
        start = int(period[:4])
        years = [_index(f"FY{y}", "fiscal_year") for y in (start + 1, start + 2)]
        return sum(v for v, _ in years) / 2, (
            "provisional" if any(s == "provisional" for _, s in years) else "final"
        )
    try:
        return _indexes()[kind, period]
    except KeyError:
        raise ValueError(f"No published US CPI-U for {period}") from None


def price_note(*periods):
    """Return the site warning for either endpoint of adjust or keep_up, else None."""
    statuses = [_index(str(p), _period_type(str(p)))[1] for p in periods]
    if "provisional" in statuses:
        return (
            "Provisional US CPI-U comparison. BLS did not publish October 2025. "
            "We applied the change across the same 11 published months in both years "
            "to the prior full year's index. No October value was estimated."
        )
    return None


def adjust(value, from_period, to_period, period_type):
    """Return an amount in the destination period's dollars, without rounding.

    Use calendar_year or tax_year (2024), fiscal_year (FY2024, July-June),
    school_year (2023-24, September-August), or biennium (2021-23, July-June).
    BLS annual averages include its official 2025 value. FY2026 and 2025-26
    use provisional matched months. Display price_note(from_period, to_period).
    """
    kind = "calendar_year" if period_type == "tax_year" else period_type
    return float(value) * (_index(str(to_period), kind)[0] / _index(str(from_period), kind)[0])


def keep_up(value, start, end, population_start, population_end):
    """Return the amount keeping real spending per person constant.

    Infer the period type from the labels. Supply positive populations for
    the same place in both years. This is a comparison, not a cost forecast.
    Display price_note(start, end) when it returns a warning.
    """
    if any(not math.isfinite(n) or n <= 0 for n in (population_start, population_end)):
        raise ValueError("Populations must be positive and finite")
    return adjust(value, start, end, _period_type(str(start))) * (population_end / population_start)
