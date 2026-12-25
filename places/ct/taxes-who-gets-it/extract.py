"""Rebuild figures.csv: what each Connecticut town and the fire and other districts inside it charge in property tax."""
import csv
import io
import json
import urllib.request
from collections import defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
PROOF = json.loads((HERE / "proof.json").read_text(encoding="utf-8"))
YEAR, TOWN, DISTRICTS = "2025", "City or town, which runs the schools", "Special districts"
# In these three the "districts" are the zones in which the city charges its own tax, by the services each zone gets.
ZONES = {"Stamford": "ct/stamford", "Norwalk": "ct/norwalk", "Meriden": "ct/meriden"}
# Listed at $46.3 million. The state has $114,299 for the year before and $139,382 for the year after.
WRONG = {"Stonington - Latimer Point Fire District"}


def main():
    document = next(d for d in PROOF["documents"] if d["id"] == "levies")
    request = urllib.request.Request(document["url"], headers={"User-Agent": "civic-data-client/1.0"})
    with urllib.request.urlopen(request, timeout=60) as response:
        rows = list(csv.DictReader(io.TextIOWrapper(response, encoding="utf-8")))
    levied = defaultdict(lambda: defaultdict(float))
    for r in rows:
        town, dash, _ = r["municipality_district"].partition(" - ")
        if r["fiscal_year"] == YEAR and r["municipality_district"] not in WRONG:
            levied[town][DISTRICTS if dash and town not in ZONES else TOWN] += float(r["total_tax_levy"] or 0)
    with (HERE / "figures.csv").open("w", encoding="utf-8", newline="") as f:
        writer = csv.writer(f, lineterminator="\n")
        writer.writerow("place,measure,category,period_type,period,value,status,through,doc".split(","))
        for town, place in sorted({**PROOF["replay"]["places"], **ZONES}.items(), key=lambda x: x[1]):
            for part, value in sorted(levied[town].items()):
                if value:
                    writer.writerow([place, "levied", part, "fiscal_year", f"FY{YEAR}", round(value, 2), "final", "", "levies"])


if __name__ == "__main__":
    main()
