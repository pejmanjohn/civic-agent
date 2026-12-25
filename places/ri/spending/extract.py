"""Makes figures.csv from the state's file of audited accounts. proof.json says which rows make each figure."""
import csv
import io
import json
import urllib.request
from collections import defaultdict
from decimal import ROUND_HALF_UP, Decimal

# The file lists South Kingstown's 2024 rows twice. Charlestown's 2019 rows disagree with its audit.
LEFT_OUT = {("ri/south-kingstown-town", 2024), ("ri/charlestown-town", 2019)}


def closes(place, year):
    """The Auditor General lists each year end: www.oag.ri.gov/reports-localgov/MuniFinancialTrend_2020-2024.pdf"""
    if place == "ri/east-providence":
        return f"{year}-10-31"
    if place == "ri/scituate-town" and year < 2024:
        return f"{year}-03-31"
    return f"{year}-06-30"


def main():
    with open("proof.json", encoding="utf-8") as file:
        proof = json.load(file)
    document = proof["documents"][0]
    sums = defaultdict(Decimal)
    ask = urllib.request.Request(document["url"], headers={"User-Agent": "civic-data-client/1.0"})
    with urllib.request.urlopen(ask, timeout=120) as answer:
        for row in csv.DictReader(io.TextIOWrapper(answer, encoding="utf-8-sig", errors="replace", newline="")):
            for table in proof["replay"]:
                place = table["places"].get(row[table["id_column"]])
                if not place or any(row[k] != v for k, v in table["where"].items()):
                    continue
                year = int(row[table["period_column"]])
                if (place, year) not in LEFT_OUT:
                    (target, column), = table["columns"].items()
                    measure, _, category = target.partition("/")
                    sums[place, measure, category, year] += Decimal(row[column])
    with open("figures.csv", "w", encoding="utf-8", newline="") as file:
        writer = csv.writer(file, lineterminator="\n")
        writer.writerow("place,measure,category,period_type,period,value,status,through,doc".split(","))
        for (place, measure, category, year), value in sorted(sums.items()):
            value = value.quantize(Decimal("0.01"), ROUND_HALF_UP).normalize() + 0
            writer.writerow((place, measure, category, "fiscal_year", f"FY{year}", f"{value:f}", "final", closes(place, year), document["id"]))


if __name__ == "__main__":
    main()
