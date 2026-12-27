"""In which cities a sales tax changes in one part and not in another, into evidence/sales-parts.tsv.

Missouri and Illinois list each part of a city that lies in another district with a rate of its own. When a fire or an ambulance district asks for more, only
its part of the city pays it, and "the sales tax here goes up" isn't so for the rest. Reads the two quarters of each state's own list. Which code is which place
comes from places/<state>/taxes-sales-rates/proof.json, as data. No program of a record is run.

    python3 -I registry/sales_parts.py <folder for the downloads, outside the repository>
"""
import json
import subprocess
import sys
from collections import defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.dont_write_bytecode = True
sys.path.insert(0, str(HERE))
from school_areas import sheet  # noqa: E402

MISSOURI = "https://dor.mo.gov/pdf/rates/"
ILLINOIS = "https://tax.illinois.gov/content/dam/soi/en/web/tax/research/taxrates/documents/salestaxrates/"
# The last quarter, and the one that comes. Change them with the records of the two states.
FILES = {
    "mo": {"2026-Q4": [MISSOURI + "2026/october2026.xlsx"], "2027-Q1": [MISSOURI + "2027/jan2027.xlsx"]},
    "il": {"2026-Q4": [ILLINOIS + "ordmache-prior.txt", ILLINOIS + "ordmacha-prior.txt"], "2027-Q1": [ILLINOIS + "ordmache-current.txt", ILLINOIS + "ordmacha-current.txt"]},
}


def fetch(url, folder):
    path = folder / url.removeprefix("https://").replace("/", "_")
    if not path.exists():
        subprocess.run(["curl", "-q", "-fsSL", "--proto", "=https", "--max-time", "120", "-A", "civic-data-client/1.0", "-o", path, url], check=True)
    return path


def missouri(path):
    """49988-201-000 and 49988-201-001 are parts of one city. Some rates stand there as 7.7250%, and some as 0.07725."""
    names = {}
    for row in sheet(path):
        if not names and "Jurisdiction Code" in row.values():
            names = {" ".join(name.split()): column for column, name in row.items()}
        elif names:
            code, rate = row.get(names["Jurisdiction Code"], "").strip(), row.get(names["Sales Tax Rate (0000)"], "").strip()
            if code and rate.rstrip("%").replace(".", "", 1).isdigit():
                yield code, code.rsplit("-", 1)[0], float(rate[:-1]) if rate.endswith("%") else 100 * float(rate)


def illinois(path):
    """016-0103-2R00 and 016-0103-2R01 are parts of one city. The list of cities without parts has no such letter, and its rate stands elsewhere."""
    parts = "ordmacha" in path.name
    for line in path.read_text("utf-8", "replace").splitlines():
        code, rate = line[:13 if parts else 10].strip(), line[106:111] if parts else line[69:74]
        if code and rate.strip().isdigit():
            yield code, line[:10], int(rate) / 1000


def main(folder):
    folder.mkdir(parents=True, exist_ok=True)
    found = []
    for state, read in (("mo", missouri), ("il", illinois)):
        proof = json.loads((HERE.parent / "places" / state / "taxes-sales-rates" / "proof.json").read_text(encoding="utf-8"))
        places = {code + spec.get("where", {}).get("sub", ""): place for spec in proof["replay"] for code, place in spec["places"].items()}
        quarters, cities, part_of = [], defaultdict(set), {}
        for _, urls in sorted(FILES[state].items()):
            rates = {}
            for url in urls:
                for code, city, rate in read(fetch(url, folder)):
                    # A rate of nothing says that the place stands in the other list.
                    if rate:
                        rates[code], part_of[code] = rate, city
                        cities[city].add(code)
            quarters.append(rates)
        (before, now), moved = quarters, 0
        for code, place in sorted(places.items()):
            if code not in before or code not in now or abs(now[code] - before[code]) < 1e-9:
                continue
            moved += 1
            others = sorted(c for c in cities[part_of[code]] if c in before and c in now and abs((now[c] - before[c]) - (now[code] - before[code])) > 1e-6)
            if others:
                found.append(f"{place}\t{code}\t{before[code]:g}\t{now[code]:g}\t{' '.join(f'{c}:{before[c]:g}>{now[c]:g}' for c in others)}\n")
        print(f"{state}: the rate changes in {moved} of {len(places):,}")
    with (HERE / "evidence" / "sales-parts.tsv").open("w", encoding="utf-8") as out:
        out.write("place\tcode\tbefore\tnow\tother_parts\n")
        out.writelines(sorted(set(found)))
    print(f"In {len(set(found))} of them another part doesn't change as much")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
