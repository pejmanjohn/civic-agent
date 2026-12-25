"""Make figures.csv.gz and notes.json from Michigan's Form F-65 files. Run: python3 -I extract.py

Reads the addresses, the line codes and the places from proof.json. Waits a minute between
files, as data.michigan.gov asks of programs.
"""
import calendar
import csv
import gzip
import io
import json
import tempfile
import time
import urllib.request
from decimal import Decimal
from pathlib import Path

HERE = Path(__file__).resolve().parent
FIELDS = ["place", "measure", "category", "period_type", "period", "value", "status", "through", "doc"]


def number(text):
    said = text.replace("$", "").replace(",", "").strip()
    if said.startswith("(") and said.endswith(")"):
        said = "-" + said[1:-1]
    return Decimal(said) if said else None


def plain(value):
    text = f"{value:f}"
    return text.rstrip("0").rstrip(".") if "." in text else text


def download(url, path):
    for _ in range(20):
        request = urllib.request.Request(url, headers={"User-Agent": "civic-data-client/1.0"})
        with urllib.request.urlopen(request, timeout=300) as answer:
            body = answer.read()
            if answer.status == 200 and body.lstrip(b"\xef\xbb\xbf").startswith(b"MUNICODE"):
                path.write_bytes(body)
                return
        time.sleep(60)      # The site is still making the file.
    raise SystemExit(f"No file from {url}")


def main():
    proof = json.loads((HERE / "proof.json").read_text(encoding="utf-8"))
    rows = {}
    with tempfile.TemporaryDirectory() as folder:
        for n, doc in enumerate(proof["documents"]):
            if n:
                time.sleep(60)
            path = Path(folder) / (doc["id"] + ".csv")
            download(doc["url"], path)
            wanted = {}
            for spec in proof["replay"]:
                if spec["doc"] == doc["id"]:
                    measure = next(iter(spec["columns"]))
                    for code, category in spec["categories"].items():
                        wanted[code] = (measure, category, spec["places"])
            with open(path, encoding="utf-8-sig", newline="") as stream:
                for row in csv.DictReader(stream):
                    if row["FIELD_NAME"] not in wanted:
                        continue
                    measure, category, places = wanted[row["FIELD_NAME"]]
                    value = number(row["FIELD_DATA"])
                    if value is None:
                        continue
                    year, month = int(row["FY"]), int(row["FiscalEndMonth"])
                    through = f"{year}-{month:02d}-{calendar.monthrange(year, month)[1]:02d}"
                    key = (places[row["MUNICODE"]], measure, category, f"FY{year}")
                    if key in rows:
                        raise SystemExit(f"Two rows for {key}")
                    rows[key] = (value, through, doc["id"])

    text = io.StringIO()
    out = csv.writer(text, lineterminator="\n")
    out.writerow(FIELDS)
    for key in sorted(rows):
        value, through, doc = rows[key]
        place, measure, category, period = key
        out.writerow([place, measure, category, "fiscal_year", period, plain(value), "final", through, doc])
    (HERE / "figures.csv.gz").write_bytes(gzip.compress(text.getvalue().encode("utf-8"), 9, mtime=0))

    write_notes(rows)
    print(len(rows), "figures,", len({k[0] for k in rows}), "places")


def write_notes(rows):
    """Numbers that look wrong or odd, and are what was filed."""
    notes = []

    def note(place, measure, period, says):
        notes.append({"place": place, "measure": measure, "category": "", "period": period, "kind": "as_filed", "note": says})

    names = {"spending": "Spending", "revenue": "Money taken in", "wages": "Wages"}
    for (place, measure, category, period), (value, _, _) in sorted(rows.items()):
        if not category and measure in ("police", "fire") and period == "FY2025":
            before = rows.get((place, measure, "", "FY2024"))
            if before and max(value, before[0]) > 10_000_000 and (value > 2 * before[0] or value * 2 < before[0]):
                note(place, measure, period, "Less than half or more than twice the year before, as filed. Costs may have been entered on a different line.")
        if category or measure not in names:
            continue
        total = rows.get((place, "spending", "", period))
        before = rows.get((place, measure, "", "FY2024")) if period == "FY2025" else None
        if measure == "wages" and total and value > total[0]:
            note(place, measure, period, "Wages are larger than all spending in the same report. This looks wrong, and it is what was filed.")
        elif value == 0:
            note(place, measure, period, f"{names[measure]}: the report shows zero. This may be a blank in the filing.")
        elif before and before[0] and (value > 4 * before[0] or value * 4 < before[0]):
            note(place, measure, period, f"{names[measure]}: more than four times higher or lower than the year before, as filed.")
    (HERE / "notes.json").write_text(json.dumps(notes, indent=1) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
