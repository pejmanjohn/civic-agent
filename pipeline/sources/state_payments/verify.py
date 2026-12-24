"""Independent, full readback of both compressed files. Run with python3 -B verify.py."""
import csv
import gzip
import json
from collections import Counter
from contextlib import closing
from decimal import Decimal
from itertools import groupby
from operator import itemgetter

from extract import HERE, PAYMENT_FIELDS, PAYMENTS, PREFIX, SHEETS, check, connect, dollars
from contract import read_source, problems
from public_payments import public_top


def main():
    source = read_source(HERE)
    check(problems([{**source, "governments": [dict(id="wa", name="Washington", kind="state", county="")]}]), [], "contract")
    figures = source["figures"]
    aliases = {v: a["display_name"] for a in json.loads((HERE / "vendor_aliases.json").read_text()) for v in a["raw_names"]}
    counts = Counter()
    vendor_totals = Counter()
    agencies = Counter()
    agency_categories = {}
    with gzip.open(PAYMENTS, "rt", newline="") as f, closing(connect()) as db:
        reader = csv.DictReader(f)
        check(reader.fieldnames, PAYMENT_FIELDS, "header")
        years = []
        for period, records in groupby(reader, itemgetter("fiscal_year")):
            year = int(period)
            years.append(year)
            actual = {}
            annual = Counter()
            groups = rows = total = 0
            previous = None
            for row in records:
                key = tuple(row[k] for k in PAYMENT_FIELDS[1:6])
                if previous and key <= previous:
                    raise ValueError(f"Duplicate or unordered output group in {period}")
                previous = key
                code, agency, category, sub, vendor = key
                cents = int(Decimal(row["amount"]) * 100)
                count = int(row["payments"])
                annual[aliases.get(vendor, vendor)] += cents
                vendor_totals[vendor] += cents
                agencies[code] += cents
                agency_categories.setdefault(code, set()).add((year, category))
                rows += count
                total += cents
                groups += 1
                # The original parser collapsed consecutive spaces inside the payee.
                canonical = code, agency, category, sub, " ".join(vendor.split())
                old, n = actual.get(canonical, (0, 0))
                actual[canonical] = old + cents, n + count
            expected = db.execute("""
                SELECT printf('%03d', agency_code), agency_name, category, subcategory, vendor_name,
                       sum(CAST(round(amount*100) AS INTEGER)), count(*)
                FROM payments WHERE fiscal_year=? GROUP BY 1,2,3,4,5
            """, (year,))
            normalized_groups = len(actual)
            for *key, cents, n in expected:
                check(actual.pop(tuple(key)), (cents, n), year)
            check(len(actual), 0, "extra groups")
            check((rows, total), SHEETS[year], period)
            values = {}
            for fig in figures:
                if fig["period"] != "FY" + period:
                    continue
                check((fig["status"], fig["data_through"]), ("partial", "2026-11") if year == 2027 else ("final", ""), year)
                values.setdefault(fig["measure_id"].removeprefix(PREFIX), {})[fig["category"]] = int(Decimal(fig["value"]) * 100)
            for level in ("total", "agency", "category", "subcategory"):
                check(sum(values[level].values()), total, (year, level))
            check(values["vendor"], dict(public_top(annual)), year)
            counts.update(groups=groups, normalized=normalized_groups, rows=rows, cents=total)
            print(period, groups, normalized_groups, rows, dollars(total), flush=True)
    check(years, list(reversed(SHEETS)), "years")
    check(sum(len(agency_categories[c]) for c, _ in agencies.most_common(25)),
          sum(f["measure_id"] == PREFIX + "agency_category" for f in figures), "agency categories")
    print(counts, len(vendor_totals), "vendor labels", len(agencies), "agencies")
    print("Top 250 raw names outside alias table:", sum(v not in aliases for v, _ in vendor_totals.most_common(250)))


if __name__ == "__main__":
    main()
