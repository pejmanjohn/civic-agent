"""Writes evidence/water-areas.tsv: how much of a town's area is water, for towns where that is a lot.

The page of a town draws water in front of its street only then. The numbers are the land and water areas in the Census Bureau's
Gazetteer Files of 2024, for places and for county subdivisions:
https://www2.census.gov/geo/docs/maps-data/data/gazetteer/2024_Gazetteer/2024_Gaz_place_national.zip
https://www2.census.gov/geo/docs/maps-data/data/gazetteer/2024_Gazetteer/2024_Gaz_cousubs_national.zip

    python3 -I registry/water_areas.py 2024_Gaz_place_national.zip 2024_Gaz_cousubs_national.zip
"""

import csv
import io
import sys
import zipfile
from pathlib import Path

A_LOT = 0.15
OUT = Path(__file__).resolve().parent / "evidence" / "water-areas.tsv"


def shares(path):
    with zipfile.ZipFile(path) as folder:
        [name] = [n for n in folder.namelist() if n.endswith(".txt")]
        text = folder.read(name).decode("latin1")
    for row in csv.DictReader(io.StringIO(text), delimiter="\t"):
        row = {key.strip(): (value or "").strip() for key, value in row.items() if key}
        land, water = float(row["ALAND"]), float(row["AWATER"])
        if land and water / (land + water) >= A_LOT:
            yield row["GEOID"], round(water / (land + water), 2)


if __name__ == "__main__":
    found = dict(pair for path in sorted(sys.argv[1:], reverse=True) for pair in shares(path))
    if len(found) < 1000:
        sys.exit(f"Only {len(found)} towns with a lot of water. Give both files.")
    OUT.write_text("geoid\twater\n" + "".join(f"{geoid}\t{share}\n" for geoid, share in sorted(found.items())), encoding="utf-8")
    print(f"{len(found):,} towns with a lot of water")
