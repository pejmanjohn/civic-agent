"""Each state's own number for a school district, beside the one NCES gives it. Writes registry/codes/schools.csv.

  python3 -I registry/codes.py <folder with districts26.zip>

The file is one of the locked inputs in evidence/sources.tsv, so its fingerprint is checked first."""
import csv
import hashlib
import io
import re
import sys
import zipfile
from pathlib import Path

HERE = Path(__file__).resolve().parent


def main(folder):
    path = Path(folder) / "districts26.zip"
    with (HERE / "evidence/sources.tsv").open(encoding="utf-8", newline="") as stream:
        wanted = next(row[1] for row in csv.reader(stream, delimiter="\t") if row[0] == path.name)
    if hashlib.sha256(path.read_bytes()).hexdigest() != wanted:
        sys.exit(f"{path} isn't the file that evidence/sources.tsv names.")
    ours = {}
    for registry in sorted(HERE.glob("*.csv")):
        with registry.open(encoding="utf-8", newline="") as stream:
            ours.update((row["nces_id"], row["id"]) for row in csv.DictReader(stream) if row.get("nces_id"))
    with zipfile.ZipFile(path) as archive:
        name = next(n for n in archive.namelist() if n.endswith(".csv"))
        with archive.open(name) as raw:
            rows = [(ours[row["LEAID"]], re.sub(rf"^{row['ST']}-", "", row["ST_LEAID"]).strip()) for row in csv.DictReader(io.TextIOWrapper(raw, encoding="latin-1")) if row["LEAID"] in ours]
    out = HERE / "codes" / "schools.csv"
    out.parent.mkdir(exist_ok=True)
    with out.open("w", encoding="utf-8", newline="") as stream:
        csv.writer(stream, lineterminator="\n").writerows([("place", "state_number"), *sorted(set(rows))])
    print(f"{len(rows):,} districts")


if __name__ == "__main__":
    main(sys.argv[1])
