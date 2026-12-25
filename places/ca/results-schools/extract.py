"""Makes figures.csv from the five yearly files. proof.json says which of the state's codes is which place."""
import csv
import json
import urllib.request
from pathlib import Path

HERE = Path(__file__).parent


def main():
    proof = json.loads((HERE / "proof.json").read_text())
    rows = []
    for doc in proof["documents"]:
        if not any(spec["doc"] == doc["id"] for spec in proof["replay"]):
            continue        # Only the definition comes from this one.
        with urllib.request.urlopen(doc["url"], timeout=300) as answer:
            lines = answer.read().decode("utf-8-sig").splitlines()
        table = [{k: (v or "").strip() for k, v in row.items() if k}
                 for row in csv.DictReader(lines, delimiter="\t", quoting=csv.QUOTE_NONE)]
        for spec in proof["replay"]:
            if spec["doc"] != doc["id"]:
                continue
            (measure, column), = spec["columns"].items()
            for row in table:
                code = row[spec["id_column"]]
                place, category = spec["places"].get(code), spec.get("categories", {}).get(code, "")
                same = all(row[k] == v for k, v in spec["where"].items())
                # A star means the state hid the number because the class had 10 students or fewer.
                if place and same and row[column] != "*":
                    rows.append((place, measure, category, "school_year", row["AcademicYear"], row[column], "final", "", doc["id"]))
    with open(HERE / "figures.csv", "w", newline="") as out:
        write = csv.writer(out, lineterminator="\n")
        write.writerow("place,measure,category,period_type,period,value,status,through,doc".split(","))
        write.writerows(sorted(rows))


if __name__ == "__main__":
    main()
