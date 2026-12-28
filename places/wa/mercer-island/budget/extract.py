"""Build the annual rows from the complete transcription of the two budget tables in proof.json."""
import csv
import json
from pathlib import Path


def main():
    proof = json.loads(Path("proof.json").read_text(encoding="utf-8"))
    with open("figures.csv", "w", encoding="utf-8", newline="") as output:
        writer = csv.writer(output, lineterminator="\n")
        writer.writerow(["place", "measure", "category", "period_type", "period", "value", "status", "through", "doc"])
        for row in proof["checks"]:
            dollars = int(row["as_printed"].replace(",", ""))
            writer.writerow(["wa/mercer-island", row["measure"], row.get("category", ""), "fiscal_year",
                             row["period"], dollars, "final", "", row["doc"]])


if __name__ == "__main__":
    main()
