"""Makes figures.csv from the State Controller's property tax allocations. Which row is which government is in proof.json."""
import csv
import io
import json
import urllib.request
from collections import defaultdict
from decimal import Decimal
from pathlib import Path

here = Path(__file__).resolve().parent
proof = json.loads((here / "proof.json").read_text(encoding="utf-8"))
url = next(d["url"] for d in proof["documents"] if d["id"] == "lines")
request = urllib.request.Request(url, headers={"User-Agent": "civic-data-client/1.0"})
with urllib.request.urlopen(request, timeout=600) as answer:
    text = answer.read().decode("utf-8-sig")

sums = defaultdict(Decimal)
for row in csv.DictReader(io.StringIO(text)):
    for table in proof["replay"]:
        place = table["places"].get(row["unit"])
        if place and row["line_description"] in table["categories"] and row["value"]:
            measure = next(iter(table["columns"]))
            sums[place, measure, "FY" + row["fiscal_year"]] += Decimal(row["value"])

# A government whose every year is zero for a measure has nothing to show for it.
some = {(place, measure) for (place, measure, _), value in sums.items() if value}
with open(here / "figures.csv", "w", encoding="utf-8", newline="") as out:
    write = csv.writer(out, lineterminator="\n")
    write.writerow("place,measure,category,period_type,period,value,status,through,doc".split(","))
    for (place, measure, period), value in sorted(sums.items()):
        if (place, measure) in some:
            write.writerow([place, measure, "", "fiscal_year", period, f"{value:f}", "final", "", "lines"])
