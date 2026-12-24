"""Prepare the same payment rows for the database and the downloadable file."""
from __future__ import annotations

import csv
import gzip
import io
import json
import sys
from collections import Counter
from decimal import Decimal
from functools import cache
from itertools import groupby
from operator import itemgetter
from pathlib import Path
from tempfile import NamedTemporaryFile

from contract import ROOT, SOURCES
from privacy import LABEL, SOURCE, decision, organization

PAYMENTS = ROOT / "build/payments.csv.gz"
PUBLIC = SOURCES / "state_payments/payments_public.csv.gz"
PAYMENT_FIELDS = ["fiscal_year", "agency_code", "agency", "category", "subcategory", "vendor", "amount", "payments"]


@cache
def public_name(name: str) -> str:
    return name if organization(name) else LABEL


def public_top(vendors):
    """Rank first. Combining withheld entries before ranking would invent a leading payee."""
    result = Counter()
    for name, amount in vendors.most_common(100):
        result[public_name(name)] += amount
    return result


def privacy_summary():
    """Count names at the search threshold before they become one shared label."""
    aliases = {n: alias["display_name"] for alias in json.loads((SOURCE / "vendor_aliases.json").read_text())
               for n in alias["raw_names"]}
    with gzip.open(SOURCE / "figures.csv.gz", "rt", newline="") as stream:
        full = {row["period"][2:] for row in csv.DictReader(stream)
                if row["measure_id"] == "state_payments_total" and row["status"] == "final"}
    totals = Counter()
    with gzip.open(PAYMENTS, "rt", newline="") as stream:
        rows = csv.reader(stream)
        next(rows)
        for year, *_, name, amount, count in rows:
            totals[aliases.get(name, name)] += int(Decimal(amount) * 100) if year in full else 0
    outcomes = {key: dict(count=0, cents=0) for key in ("person", "unsure", "organization")}
    for name, cents in totals.items():
        if cents >= 2500000:
            group = outcomes[decision(name)]
            group["count"] += 1
            group["cents"] += cents
    retained = outcomes["organization"]["count"]
    eligible = sum(v["count"] for v in outcomes.values())
    return dict(grouped=len(totals), eligible_before_filter=eligible, retained=retained,
                removed=eligible - retained, outcomes=outcomes)


def payment_rows(path: Path, *, private: bool):
    """Read the extractor's sorted groups. Keep credits and zero balances."""
    with gzip.open(path, "rt", encoding="utf-8", newline="") as handle:
        reader = csv.reader(handle)
        if next(reader, None) != PAYMENT_FIELDS:
            raise ValueError(f"{path}: restore the eight payment column headings.")
        previous = None
        for key, rows in groupby(reader, itemgetter(0, 1, 2, 3, 4)):
            # The extractor writes the latest year first, then ascending keys.
            order = (-int(key[0]), *key[1:])
            if previous is not None and order <= previous:
                raise ValueError(f"{path}:{reader.line_num}: payment groups are out of order.")
            previous = order
            amounts = Counter()
            counts = Counter()
            for row in rows:
                if len(row) != len(PAYMENT_FIELDS):
                    raise ValueError(f"{path}:{reader.line_num}: expected eight payment columns.")
                name, amount, count = row[5:]
                safe = public_name(name)
                if not private and (safe != name or name in counts):
                    raise ValueError(f"{path}:{reader.line_num}: unsafe or repeated payee. Regenerate the public file.")
                cents = Decimal(amount) * 100
                if cents != int(cents) or int(count) <= 0:
                    raise ValueError(f"{path}:{reader.line_num}: check the dollars and transaction count.")
                amounts[safe] += int(cents)
                counts[safe] += int(count)
            for name in sorted(amounts):
                yield (*key, name, amounts[name], counts[name])


def generate():
    if not PAYMENTS.exists():
        sys.exit("Only a maintainer with build/payments.csv.gz can refresh the public file.")
    with NamedTemporaryFile(dir=PUBLIC.parent, delete=False) as raw:
        temp = Path(raw.name)
        try:
            with gzip.GzipFile(filename="", mode="wb", fileobj=raw, mtime=0) as zipped:
                with io.TextIOWrapper(zipped, encoding="utf-8", newline="") as stream:
                    writer = csv.writer(stream, lineterminator="\n")
                    writer.writerow(PAYMENT_FIELDS)
                    for *fields, cents, count in payment_rows(PAYMENTS, private=True):
                        writer.writerow((*fields, f"{Decimal(cents) / 100:f}", count))
            raw.close()
            temp.chmod(0o644)
            temp.replace(PUBLIC)
        finally:
            temp.unlink(missing_ok=True)
    (SOURCE / "vendor_privacy.json").write_text(json.dumps(privacy_summary(), indent=2) + "\n")
    print(f"Wrote {PUBLIC.relative_to(ROOT)} ({PUBLIC.stat().st_size:,} bytes).")


if __name__ == "__main__":
    generate()
