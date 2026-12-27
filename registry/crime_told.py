"""What /ask, the lists and the pages need to know of the years in evidence/crime-months.tsv, into registry/crime-months.json (mcp/src/months.ts reads it).

For each place and year: how many of the twelve months the FBI's file has, the violent and the property crimes that we published for it, and "none" where the other
months are in the file with no crime in them. Nothing for the months where somebody else counted far more, as in Jackson, Mississippi. The two counts are the ones
that a caution belongs to: when a new file brings others, it ends by itself. Run it after crime_months.py.

    python3 -I registry/crime_told.py
"""
import csv
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.dont_write_bytecode = True
sys.path.insert(0, str(HERE))
from crime_months import told  # noqa: E402

OUT = HERE / "crime-months.json"


def made():
    counts, years = told(), {}
    with (HERE / "evidence" / "crime-months.tsv").open(encoding="utf-8") as lines:
        for r in csv.DictReader(lines, delimiter="\t", quoting=csv.QUOTE_NONE):
            months = None if r["why"] == "known" else 12 - len(r["months"].split())
            row = [months, *counts[r["place"], r["year"]], *(["none"] if r["why"] == "none" else [])]
            years.setdefault(r["place"], {})[r["year"]] = row
    return "{\n" + ",\n".join(f'"{place}": {json.dumps(y)}' for place, y in sorted(years.items())) + "\n}\n"


if __name__ == "__main__":
    OUT.write_text(made(), encoding="utf-8")
    print(sum(len(y) for y in json.loads(OUT.read_text(encoding="utf-8")).values()), "years")
