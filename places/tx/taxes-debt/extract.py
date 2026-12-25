"""Makes figures.csv.gz again from the Texas Bond Review Board's table. Run: python3 -I extract.py"""
import csv
import gzip
import io
import json
import pathlib
import urllib.request
from collections import defaultdict
from decimal import Decimal

HERE = pathlib.Path(__file__).resolve().parent
proof = json.loads((HERE / "proof.json").read_text(encoding="utf-8"))
url = next(d["url"] for d in proof["documents"] if d["id"] == "bonds")
places = proof["replay"][0]["places"]
kinds = proof["replay"][1]["categories"]

sums = defaultdict(Decimal)
with urllib.request.urlopen(url, timeout=300) as answer:
    lines = (line.decode("utf-8") for line in answer)
    for row in csv.DictReader(lines):
        place = places.get(row["govid"])
        if not place:
            continue
        year = "FY" + row["fiscalyear"]
        principal = Decimal(row["totalprincipaloutstanding"])
        sums[place, "owed", "", year] += principal
        sums[place, "owed", kinds[row["pledgetype"]], year] += principal
        sums[place, "interest", "", year] += Decimal(row["totalinterestoutstanding"])

out = io.StringIO()
write = csv.writer(out, lineterminator="\n")
write.writerow("place,measure,category,period_type,period,value,status,through,doc".split(","))
for (place, measure, category, year), value in sorted(sums.items()):
    write.writerow([place, measure, category, "fiscal_year", year, f"{value:f}", "final", "", "bonds"])
(HERE / "figures.csv.gz").write_bytes(gzip.compress(out.getvalue().encode("utf-8"), mtime=0))
