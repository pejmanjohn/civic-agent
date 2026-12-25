"""Makes figures.csv from the Texas Comptroller's own files. Which name is which place is in proof.json."""
import csv
import io
import json
import urllib.request
from decimal import Decimal

proof = json.load(open("proof.json", encoding="utf-8"))
HEAD = ["place", "measure", "category", "period_type", "period", "value", "status", "through", "doc"]


def get(doc):
    url = next(d["url"] for d in proof["documents"] if d["id"] == doc)
    with urllib.request.urlopen(url.replace("$", "%24"), timeout=120) as answer:
        return answer.read()


rows = []

# Payments to date on the December report are the whole calendar year.
for table in proof["replay"]:
    for row in csv.DictReader(io.StringIO(get(table["doc"]).decode("utf-8"))):
        if any(row[k] != v for k, v in table.get("where", {}).items()):
            continue
        place = table["places"].get(row[table["id_column"]])
        if place and row["payments_to_date"]:
            rows.append([place, "sent", "", "calendar_year", row["report_year"], row["payments_to_date"], "final", "", table["doc"]])

# The state's own total for all cities. Its website turns this kind of script away, so the totals come from proof.json,
# which says the cell of the state's workbook each one is in.
for total in proof["totals"]:
    dollars = (Decimal(total["as_printed"]) * total["times"]).quantize(Decimal("0.01"))
    rows.append(["tx", "all_cities", "", "calendar_year", total["adds_up"]["period"], f"{dollars:f}", "final", "", "field-guide"])

rows.sort(key=lambda r: (r[0], r[4]))
with open("figures.csv", "w", newline="", encoding="utf-8") as out:
    writer = csv.writer(out, lineterminator="\n")
    writer.writerow(HEAD)
    writer.writerows(rows)
