"""Refresh the archived lines for offenses that ../crime leaves out, from the same yearly reports.

For 2016 on in ../crime/reports.json, save pdftotext -layout YEAR.pdf YEAR.txt in a scratch directory.
Run python3 archive.py DIRECTORY. extract.py reads the archived lines, so it needs no PDF tools.
"""
import gzip
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).parent
CRIME = ROOT.parent / "crime"
FIRST = "2016"  # Early enough to show that starting in 2019 does not decide the answer.
FIELDS = ("Simple Assault", "Fraud Offenses", "Destruction of Property", "Drug/Narcotic Violations", "Drug Equipment Violations")
STATE = ("Simple Assault", "Fraud Offenses", "Destruction", "Drug/Narcotic", "Drug Equipment")


def main(folder):
    reports = json.loads(gzip.decompress((CRIME / "reports.json.gz").read_bytes()))
    kept = {}
    for year, report in sorted(reports.items()):
        if year < FIRST:
            continue
        pages = (folder / (year + ".txt")).read_text().split("\f")
        profiles = []
        for p in report["profiles"]:
            # A star marks a line that the report corrected or warns about. It is part of the print, not of the name.
            lines = [s.strip().lstrip("*") for s in pages[p["page"] - 1].splitlines()]
            rows = {f: next((s for s in lines if s.startswith(f)), "") for f in FIELDS}
            # Granite Falls has no fraud line in 2016. Any other gap means a label was missed.
            missing = [f for f, row in rows.items() if not row]
            if missing and (year, missing) != ("2016", ["Fraud Offenses"]):
                raise ValueError((year, p["page"], missing))
            profiles.append(dict(page=p["page"], title=p["title"].strip(), change=any("Change" in c for c in p["columns"]), rows=rows))
        table = [s.strip() for s in pages[report["state_page"] - 1].splitlines()]
        kept[year] = dict(profiles=profiles, state={f: next(s for s in table if re.match(re.escape(f) + r"[^0-9]*[\d,]+", s)) for f in STATE})
    (ROOT / "reports.json.gz").write_bytes(gzip.compress(json.dumps(kept).encode(), mtime=0))


if __name__ == "__main__":
    main(Path(sys.argv[1]))
