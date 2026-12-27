"""Which towns and townships have a city or a village inside where people live, into evidence/places-inside-towns.tsv.

Michigan, Indiana and Vermont print what a town charges on a home outside of them. Inside, somebody pays the village, too, and the town's share is
another one: 29 cents of a dollar in Brookfield Township, Michigan, and 17 cents in its village of Owendale. Whoever tells the share has to say so.
The Census Bureau's estimates count each part of a city or a village by the town it lies in. Change TABLE when new ones come out.

    python3 -I registry/towns_with_places.py <folder for the download, outside the repository>
"""
import csv
import re
import subprocess
import sys
from collections import defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
TABLE = "https://www2.census.gov/programs-surveys/popest/datasets/2020-2025/cities/totals/sub-est2025.csv"
STATES = ("in", "mi", "vt")
# The file's number for the part of a place that lies in one town.
PART = "071"


def main(folder):
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / TABLE.rsplit("/", 1)[1]
    if not path.exists():
        subprocess.run(["curl", "-q", "-fsSL", "--proto", "=https", "--max-time", "300", "-A", "civic-data-client/1.0", "-o", path, TABLE], check=True)
    towns = {}
    for state in STATES:
        for p in csv.DictReader((HERE / f"{state}.csv").open(encoding="utf-8")):
            if p["active"] != "N" and p["geoid"] and p["kind"] == "town":
                towns[p["geoid"]] = p["id"]
    inside = defaultdict(list)
    with path.open(encoding="latin-1") as lines:
        for r in csv.DictReader(lines):
            town = towns.get(r["STATE"] + r["COUNTY"] + r["COUSUB"])
            # "Balance of" is what is left of the town, and a place of 99990 is none.
            if town and r["SUMLEV"] == PART and r["PLACE"] != "99990" and int(r["POPESTIMATE2025"]) > 0:
                inside[town].append(re.findall(r"\b(city|town|village)\b", r["NAME"])[-1])
    with (HERE / "evidence" / "places-inside-towns.tsv").open("w", encoding="utf-8") as out:
        out.write("town\tinside\n")
        out.writelines(f"{town}\t{' '.join(sorted(kinds))}\n" for town, kinds in sorted(inside.items()))
    print(f"{len(inside)} of {len(towns):,} towns and townships")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
