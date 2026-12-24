"""Prepare the same payment rows for the database and the downloadable file."""
from __future__ import annotations

import csv
import gzip
from collections import Counter
from decimal import Decimal
from functools import cache
from itertools import groupby
from operator import itemgetter
from pathlib import Path

from engine.privacy import LABEL, payee_problem, reviewed
PUBLIC = Path(__file__).resolve().parents[2] / "places/wa/payments/payments_public.csv.gz"
PAYMENT_FIELDS = ["fiscal_year", "agency_code", "agency", "category", "subcategory", "vendor", "amount", "payments"]


def organization(name):
    return bool(name and name != LABEL and not payee_problem(name, reviewed(PUBLIC.parent)))


@cache
def public_name(name: str) -> str:
    return name if organization(name) else LABEL


def payment_rows(path: Path):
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
                if safe != name or name in counts:
                    raise ValueError(f"{path}:{reader.line_num}: unsafe or repeated payee. Regenerate the public file.")
                cents = Decimal(amount) * 100
                if cents != int(cents) or int(count) <= 0:
                    raise ValueError(f"{path}:{reader.line_num}: check the dollars and transaction count.")
                amounts[safe] += int(cents)
                counts[safe] += int(count)
            for name in sorted(amounts):
                yield (*key, name, amounts[name], counts[name])


