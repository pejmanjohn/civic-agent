"""Refresh the archived report excerpts from layout-preserving text of WASPC PDFs.

For each URL in reports.json, save pdftotext -layout YEAR.pdf YEAR.txt in
a scratch directory. Run python3 archive.py DIRECTORY. This is a one-time
transcription step for the PDF sources. extract.py reads the archived lines.
"""
import gzip
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).parent
FIELDS = ("Murder", "Rape", "Sodomy", "Sex", "Fondling", "Robbery",
          "Aggravated", "Burglary", "Larceny", "Motor", "Arson")


def main(folder):
    results = {}
    for year, report in sorted(json.loads((ROOT / "reports.json").read_text()).items()):
        pages = (folder / (year + ".txt")).read_text().split("\f")
        if len(pages) - 1 != report["pages"]:
            raise ValueError((year, len(pages)))
        profiles = []
        for i, page in enumerate(pages, 1):
            if "Months Reported:" not in page and "Reported NIBRS:" not in page:
                continue
            lines = [s for s in page.splitlines() if s.strip()]
            if "Summary" in lines[0]:
                continue
            title = lines[1] if "NIBRS" in lines[0] or "Transitional" in lines[0] else lines[0]
            columns = [s for s in lines if ("2011" in s and "2012" in s)
                       or ("Reported" in s and "Cleared" in s) or "Change" in s]
            rows = [next(s for s in lines if re.match(r"^\s*(?:Forcible |\*)?" + field, s))
                    for field in FIELDS]
            profiles.append(dict(page=i, title=title, columns=columns, rows=rows,
                                 population=next(s for s in lines if "Population:" in s),
                                 months=next(s for s in lines if "Months Reported:" in s or "Reported NIBRS:" in s),
                                 correction=bool(re.search("post.production", page, re.I))))
        if len(profiles) != report["profiles"]:
            raise ValueError((year, len(profiles)))
        # State Offense by Category table. Do not replace these with profile sums.
        page_no, state = next((i, p) for i, p in enumerate(pages, 1)
                              if re.search(r"(?mi)^\s*Aggravated Assault +[0-9,]+ +[0-9.]+%", p))
        totals = [next(s for s in state.splitlines() if re.match(
            r"^\s*(?:Forcible )?" + field + r"[^0-9]*? +[\d,]+\s+[\d.]+%", s)) for field in FIELDS]
        results[year] = dict(profiles=profiles, state_page=page_no, state=totals)
    (ROOT / "reports.json.gz").write_bytes(gzip.compress(json.dumps(results).encode(), mtime=0))


if __name__ == "__main__":
    main(Path(sys.argv[1]))
