"""Rebuild figures.csv.gz: what cities, schools, counties and special districts each spent in every county in 2022.

    python3 extract.py [folder with the downloads] [folder to write to]

Money that one body passes on to another is left out, so it is counted once, where it is spent. So are the 190 lines below
zero. The Bureau's own totals leave them out too: without them every body adds up to its state's totals, line by line. A city
or a school district that crosses a county line is divided by registry/county-shares.tsv. A body that has closed or changed
since 2022 isn't in our registry, and then the county comes from the Bureau's own number, whose digits 4 to 6 are its code.
What no county government has in its area, such as all of Connecticut and Baltimore, is on the state's own row.
"""
import csv
import gzip
import io
import os
import sys
import urllib.request
import zipfile
from collections import Counter, defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
REGISTRY = HERE.parents[2] / "registry"
KEPT = Path(os.environ.get("CIVIC_CACHE") or Path.home() / ".cache" / "civic")
CACHE = Path(sys.argv[1]) if len(sys.argv) > 1 else KEPT / "downloads" / HERE.name
OUT = Path(sys.argv[2]) if len(sys.argv) > 2 else HERE
UNITS = "https://www2.census.gov/programs-surveys/gov-finances/tables/2022/2022_Individual_Unit_File.zip"
KIND = {"1": "Counties", "2": "Cities", "3": "Towns and townships", "4": "Special districts", "5": "School and college districts"}
# Running costs, building, interest and aid to people. L, M, Q and S are passed on to somebody else, and from 2022 the
# Bureau keeps insurance funds (27) apart.
SPENT, APART = "EFGIJ", {"E27", "F27"}


def fetch():
    CACHE.mkdir(mode=0o700, parents=True, exist_ok=True)
    path = CACHE / "units.zip"
    if not path.exists():
        request = urllib.request.Request(UNITS, headers={"User-Agent": "civic-data-client/1.0"})
        with urllib.request.urlopen(request, timeout=180) as response:
            path.write_bytes(response.read())
    return path


def register():
    places, states, shares, counties = {}, {}, defaultdict(dict), {}
    for path in sorted(REGISTRY.glob("??.csv")):
        with path.open(encoding="utf-8", newline="") as f:
            for r in csv.DictReader(f):
                if r["census_id"]:
                    places[r["census_id"]] = r
                if r["kind"] == "state":
                    states[r["geoid"]] = r["id"]
                if r["kind"] == "county" and r["active"] == "Y":
                    counties[r["geoid"]] = r["id"]
    with (REGISTRY / "county-shares.tsv").open(encoding="utf-8", newline="") as f:
        for r in csv.DictReader(f, delimiter="\t"):
            shares[r["place"]][r["county"]] = float(r["share"])
    return places, states, shares, counties


def main():
    places, states, shares, counties = register()
    spent = defaultdict(lambda: [0, 0])
    with zipfile.ZipFile(fetch()) as z:
        with z.open(next(n for n in z.namelist() if "modp" in n)) as f:
            for line in f:
                code, amount = line[12:15].decode(), int(line[15:27]) * 1000
                if line[:2] != b"00" and line[2:3] != b"0" and code[0] in SPENT and code not in APART and amount > 0:
                    unit = spent[line[:12]]
                    unit[0] += amount
                    unit[1] += amount if line[31:32] == b"I" else 0
    totals, filled, bodies = defaultdict(Counter), Counter(), Counter()
    for unit, (amount, imputed) in spent.items():
        place = places.get(unit[6:].decode())
        home = place["id"] if place and place["kind"] == "county" else place["county"].split("|")[0] if place else counties.get((unit[:2] + unit[3:6]).decode(), "")
        parts = shares.get(place["id"]) if place else None
        # Whole dollars. What rounding leaves goes to the first county.
        divided = {c: round(amount * s / sum(parts.values())) for c, s in parts.items()} if parts else {home or states[unit[:2].decode()]: amount}
        divided[next(iter(divided))] += amount - sum(divided.values())
        for where, part in divided.items():
            totals[where][KIND[unit[2:3].decode()]] += part
            filled[where] += imputed * part / amount
            bodies[where] += 1
    OUT.mkdir(parents=True, exist_ok=True)
    with (OUT / "figures.csv.gz").open("wb") as raw, gzip.GzipFile(filename="", fileobj=raw, mode="wb", mtime=0, compresslevel=9) as gz:
        with io.TextIOWrapper(gz, encoding="utf-8", newline="") as text:
            writer = csv.writer(text, lineterminator="\n")
            writer.writerow("place,measure,category,period_type,period,value,status,through,doc".split(","))
            for where in sorted(totals):
                whole = sum(totals[where].values())
                rows = [("bodies", "", bodies[where]), ("filled_in", "", f"{100 * filled[where] / whole:.1f}")]
                rows += [("spent", kind, value) for kind, value in sorted(totals[where].items()) if value]
                writer.writerows([where, measure, category, "fiscal_year", "FY2022", value, "estimated", "2022-06-30", "units"] for measure, category, value in rows)
    print(sum("/" in w for w in totals), "counties and", sum("/" not in w for w in totals), "states with a row of their own,", f"${sum(sum(t.values()) for t in totals.values()):,}")


if __name__ == "__main__":
    main()
