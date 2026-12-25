"""Makes figures.csv again: python3 -I extract.py. Reads the state's table, and which name is which place from proof.json."""
import csv
import io
import json
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
proof = json.loads((HERE / "proof.json").read_text(encoding="utf-8"))
places = proof["replay"]["places"]
url = next(d["url"] for d in proof["documents"] if d["id"] == "results")
with urllib.request.urlopen(url, timeout=120) as answer:
    table = list(csv.DictReader(io.StringIO(answer.read().decode("utf-8"))))

rows = []
for row in table:
    place = places.get(row["governmentname"].strip())
    for measure in ("votes_for", "votes_against", "approved", "turned_down"):
        if place and row[measure] != "":
            rows.append([place, measure, row["proposition"].strip(), "month", row["month"], row[measure], "final", row["electiondate"][:10], "results"])

# The state's own totals, as its yearly reports print them.
days = {"2023-11": "2023-11-07", "2024-05": "2024-05-04", "2024-11": "2024-11-05", "2025-05": "2025-05-03"}
for total in proof["totals"]:
    about = total["adds_up"]
    if about.get("place") == "tx":
        value = total["as_printed"].replace(",", "").removesuffix(".00").removesuffix(".0")
        rows.append(["tx", about["measure"], "", "month", about["period"], value, "final", days[about["period"]], total["doc"]])

with (HERE / "figures.csv").open("w", encoding="utf-8", newline="") as stream:
    out = csv.writer(stream, lineterminator="\n")
    out.writerow("place,measure,category,period_type,period,value,status,through,doc".split(","))
    out.writerows(sorted(rows))
