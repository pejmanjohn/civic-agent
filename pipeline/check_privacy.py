"""Maintainer check. Scan the files Git would publish without printing payees."""
from __future__ import annotations

import argparse
import csv
import gzip
import os
import re
import subprocess
import sys
from collections import Counter

from contract import ROOT
from privacy import classify
from public_payments import LABEL, PAYMENTS, PAYMENT_FIELDS, public_name


def withheld():
    if not PAYMENTS.is_file():
        sys.exit("The full name scan needs the maintainer's private build/payments.csv.gz. Never upload it.")
    with gzip.open(PAYMENTS, "rt", encoding="utf-8", newline="") as stream:
        rows = csv.reader(stream)
        if next(rows) != PAYMENT_FIELDS:
            sys.exit("Check the private payment column headings.")
        names = {row[5] for row in rows}
    return {name for name in names if name != LABEL and public_name(name) == LABEL}


def files(root):
    paths = subprocess.check_output(
        ["git", "ls-files", "--cached", "--others", "--exclude-standard", "-z"], cwd=root)
    for raw in sorted(set(paths.split(b"\0")) - {b""}):
        path = root / os.fsdecode(raw)
        if path.is_symlink():
            sys.exit("Review the symlink before publishing. The name scan cannot follow it safely.")
        if path.is_file():
            yield path


class Names:
    def __init__(self, names):
        self.raw = set(names)
        self.prefixes = {}
        for name in names:
            key = " ".join(name.upper().split())
            if key:
                self.prefixes.setdefault(key[:3], set()).add(key)
        self.lengths = {p: sorted({len(n) for n in group}) for p, group in self.prefixes.items()}

    def matches(self, line, *, csv_line=False):
        text = " ".join(line.upper().split()).replace("''", "'")
        cells = None
        for match in re.finditer(r"(?<!\w)\S", text):
            start = match.start()
            for width in (1, 2, 3):
                prefix = text[start:start + width]
                if len(prefix) != width:
                    continue
                for length in self.lengths.get(prefix, ()):
                    end = start + length
                    if end > len(text) or (end < len(text) and text[end].isalnum()):
                        continue
                    name = text[start:end]
                    if name not in self.prefixes[prefix]:
                        continue
                    left = text[start-1:start] if start else ""
                    right = text[end:end+1]
                    whole = left == right and left in ("", "'", '"', "`", "|")
                    if csv_line and left in ",\"" and right in ",\"":
                        # A comma inside a quoted company name is not the end of a payee field.
                        if cells is None:
                            cells = next(csv.reader([line]))
                        whole = name in cells
                    if whole:
                        if name in self.raw and name in line and (" " in name or "," in name):
                            kind = "exact label"
                        elif classify(name) == "person":
                            kind = "possible name"
                        else:
                            kind = "other field"
                    else:
                        kind = "phrase" if " " in name else "word"
                    yield start, kind


def scan(path, names):
    csv_line = path.name.endswith((".csv", ".csv.gz"))
    with path.open("rb") as stream:
        compressed = stream.read(2) == b"\x1f\x8b"
    with (gzip.open if compressed else open)(path, "rt", encoding="utf-8", errors="replace") as stream:
        for number, line in enumerate(stream, 1):
            for start, kind in names.matches(line, csv_line=csv_line):
                yield number, start + 1, kind


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--all", action="store_true", help="list every match, including fragments of longer names")
    args = parser.parse_args()
    private = withheld()
    if not private:
        sys.exit("No withheld payees found. Check the private input.")
    names = Names(private)
    checked = 0
    counts = Counter()
    for path in files(ROOT):
        checked += 1
        if path == PAYMENTS:
            sys.exit("Remove build/payments.csv.gz from Git before publishing.")
        for number, column, kind in scan(path, names):
            if args.all or kind in ("exact label", "possible name"):
                print(f"{path.relative_to(ROOT)}:{number}:{column}: {kind}")
            counts[kind] += 1
    print(f"Checked {checked:,} files against {len(private):,} withheld spellings.", file=sys.stderr)
    if counts:
        print(", ".join(f"{kind} {n:,}" for kind, n in counts.most_common()), file=sys.stderr)
        sys.exit("Review matches privately. Common words and parts of public names can match. Use --all for every location.")


if __name__ == "__main__":
    main()
