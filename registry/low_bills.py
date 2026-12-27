"""Where the typical property tax bill is below $200, into evidence/bills-below-200.tsv.

The Census Bureau prints no amount for such a place, only "199" with a margin that says "or less". Our records leave it out. But it is there: of 212 cities in
Louisiana with an answer, 109 lie below $200, and the middle one of the 103 others isn't the middle one of Louisiana. Whoever says what is usual counts them in.
Change TABLE when a new survey comes out.

    python3 -I registry/low_bills.py <folder for the download, outside the repository>
"""
import csv
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
TABLE = "https://www2.census.gov/programs-surveys/acs/summary_file/2024/table-based-SF/data/5YRData/acsdt5y2024-b25103.dat"
# How the summary file says that the middle lies in the lowest class: its limit as the estimate, and this for the margin.
LOWEST, OR_LESS = "199", "-333333333"
# A municipio of Puerto Rico is a county to the Census Bureau, and a city here.
LEVELS = {"1600000US": ("city",), "0600000US": ("town",), "0500000US": ("county", "city")}


def main(folder):
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / TABLE.rsplit("/", 1)[1]
    if not path.exists():
        subprocess.run(["curl", "-q", "-fsSL", "--proto", "=https", "--max-time", "300", "-A", "civic-data-client/1.0", "-o", path, TABLE], check=True)
    places = {}
    for file in sorted(HERE.glob("??.csv")):
        for p in csv.DictReader(file.open(encoding="utf-8")):
            if p["active"] != "N" and p["geoid"] and p["kind"] in ("city", "town", "county"):
                places[p["kind"], p["geoid"]] = p["id"]
    with path.open(encoding="utf-8") as lines:
        head = next(lines).rstrip("\n").split("|")
        assert head[:3] == ["GEO_ID", "B25103_E001", "B25103_M001"], head
        rows = [line.rstrip("\n").split("|")[:3] for line in lines if line.strip()]
    low = sorted(places[kind, g[9:]] for g, amount, margin in rows if amount == LOWEST and margin == OR_LESS for kind in LEVELS.get(g[:9], ()) if (kind, g[9:]) in places)
    (HERE / "evidence" / "bills-below-200.tsv").write_text("place\n" + "".join(f"{p}\n" for p in low), encoding="utf-8")
    print(f"{len(low)} of {len(rows):,} places")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
