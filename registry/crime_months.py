"""In which years the FBI's count of a police department lacks months, into evidence/crime-months.tsv. Nobody is compared with such a count.

The FBI's yearly tables hold departments with "12 months of complete data". Its file of monthly reports says otherwise for some of them: Fairfax County, Virginia
has 1,400 crimes in each month of 2025, no report for December, and the sum of the other eleven in the yearly table. Each month in that file has a date and a mark
for each of its cards: 5 for a report, 4 for none. In a small town a month without a report is mostly one without a crime, so it counts only where so many in the
other months rule that out:

  no report    a month is marked as not reported, and the usual month has USUAL crimes or more
  none         a month was reported with no crime at all, and the usual month has MANY or more: Tucson from January to April 2022
  nothing      not one month was reported and the year counts none, and another year had MANY or more
  known        somebody else counted far more. By hand, in KNOWN, with the words that say so

A department that sends its whole year as one report is complete, and so is one whose yearly count is larger than its months: the FBI got the rest later.
What a department leaves out of a month that it did report has no mark. So this can't find another Jackson.

Change YEARS when a new file comes out.

    python3 -I registry/crime_months.py <folder for the downloads, outside the repository>
"""
import csv
import gzip
import json
import re
import statistics
import subprocess
import sys
import zipfile
from collections import defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
RECORD = HERE.parent / "places" / "us" / "results-crime"
SIGN = "https://cde.ucr.cjis.gov/LATEST/s3/signedurl?key="
FILE = "master_files/reta/reta-{}.zip"
YEARS = ("2022", "2023", "2024", "2025")
USUAL, MANY = 5, 12
KNOWN = {
    ("ms/jackson", "2025"): "26 murders in the FBI's file. \"The Jackson Police Department worked 63 homicides\": https://www.wlbt.com/2026/01/02/jackson-homicides-drop-32-2025-marking-fourth-consecutive-year-decline/",
}
DATE = re.compile(rb"(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])\d\d")


def fetch(year, folder):
    path = folder / f"reta-{year}.zip"
    if not path.exists():
        curl = ["curl", "-q", "-fsSL", "--proto", "=https", "--max-time", "300", "-A", "civic-data-client/1.0"]
        key = FILE.format(year)
        signed = json.loads(subprocess.run([*curl, SIGN + key], check=True, capture_output=True).stdout)[key]
        subprocess.run([*curl, "-o", path, signed], check=True)
    return path


def months(path, agencies):
    """An agency's place and its twelve months: whether each was reported, the month that it is counted in, and its violent and property crimes."""
    with zipfile.ZipFile(path) as z, z.open(z.namelist()[0]) as lines:
        for raw in lines:
            line = raw.rstrip(b"\r\n")
            place = agencies.get(line[3:10].decode("ascii") + "00")
            if place is None:
                continue
            assert len(line) == 7385, len(line)
            year = []
            for start in range(305, 7385, 590):
                # The same columns as in the record: all actual offenses, without unfounded ones.
                cells = [line[start + 157 + 5 * i:start + 162 + 5 * i] for i in (0, 2, 5, 10, 15, 16, 20, 21)]
                murder, rape, robbery, assault, simple, burglary, theft, auto = (int(c) if c.isdigit() else 0 for c in cells)
                reported = bool(DATE.fullmatch(line[start + 2:start + 8])) and line[start + 8:start + 13] == b"55555"
                year.append((reported, line[start:start + 2] != b"00", murder + rape + robbery + assault - simple, burglary + theft + auto))
            yield place, year


def told():
    """What our record says of each place and year: violent and property crimes."""
    got = defaultdict(dict)
    for path in sorted((RECORD / "figures").glob("*.csv.gz")):
        with gzip.open(path, "rt", encoding="utf-8", newline="") as lines:
            for r in csv.DictReader(lines):
                if r["measure"] in ("police_violent", "police_property", "county_police_violent", "county_police_property") and not r["category"] and r["period"] in YEARS:
                    got[r["place"], r["period"]][r["measure"].rsplit("_", 1)[1]] = int(float(r["value"]))
    return {k: (v["violent"], v["property"]) for k, v in got.items() if len(v) == 2}


def main(folder):
    folder.mkdir(parents=True, exist_ok=True)
    agencies = json.loads((RECORD / "proof.json").read_text(encoding="utf-8"))["agencies"]
    counts, found, seen = told(), {}, 0
    for year in YEARS:
        for place, all_ in months(fetch(year, folder), agencies):
            ours = counts.get((place, year))
            sums = [v + p for _, _, v, p in all_]
            # Only where the number that we tell is the sum of these months.
            if ours != (sum(m[2] for m in all_), sum(m[3] for m in all_)) or any(m[1] for m in all_):
                continue
            seen += 1
            missing = [i for i, m in enumerate(all_) if not m[0]]
            empty = [i for i, m in enumerate(all_) if m[0] and not sums[i]]
            if len(missing) == 12:
                if max((sum(counts.get((place, y), (0, 0))) for y in YEARS), default=0) >= MANY and not sum(ours):
                    found[place, year] = ("nothing", missing, 0)
                continue
            usual = statistics.median(s for i, s in enumerate(sums) if i not in missing)
            if missing and usual >= USUAL:
                found[place, year] = ("no report", missing, usual)
            elif empty and statistics.median(s for i, s in enumerate(sums) if i not in empty) >= MANY:
                found[place, year] = ("none", empty, statistics.median(s for i, s in enumerate(sums) if i not in empty))
    with (HERE / "evidence" / "crime-months.tsv").open("w", encoding="utf-8") as out:
        out.write("place\tyear\twhy\tmonths\tusual\n")
        for (place, year), (why, which, usual) in sorted({**found, **{k: ("known", [], v) for k, v in KNOWN.items()}}.items()):
            out.write(f"{place}\t{year}\t{why}\t{' '.join(str(i + 1) for i in which)}\t{usual if why == 'known' else f'{usual:g}'}\n")
    for why in ("no report", "none", "nothing"):
        print(why, {y: sum(1 for (_, year), f in found.items() if year == y and f[0] == why) for y in YEARS})
    print(f"{len(found)} of {seen:,} places and years whose months add up to the number that we tell")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
