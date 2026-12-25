"""When each school district started, from the yearly federal directories, into evidence/district-starts.tsv.

When districts merge, the Census Bureau can keep the number of one old district for the new one. Then that district's spending
of the years before would stand as the new one's own. Henry Hudson, New Jersey is three districts that became one in July 2024.
The federal school directory closes the old ones and gives the new one a number, so a number's first year is the day it started.
A district that isn't in the table is older than the first directory. Add next year's directory to FILES and run it after build.py.

    python3 -I registry/district_starts.py --cache ~/.cache/government-roster
"""
import argparse
import csv
import hashlib
import io
import runpy
import subprocess
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent
BUILD = runpy.run_path(str(ROOT / "build.py"))
SITE = "https://nces.ed.gov/ccd/"
# The directory of the school year that ends in this year.
FILES = {
    2015: ("data/zip/ccd_lea_029_1415_w_0216161ar_txt.zip", "236f49acc0d3158166e553f1ab6eed2d233b8ee75bbbdc2b95708e5825b20c68"),
    2016: ("data/zip/ccd_lea_029_1516_w_1a_011717_csv.zip", "123e19d793dc47d7e1d887af4b8dd4abea8fe1686d3ee234f680a5e828402615"),
    2017: ("data/zip/ccd_lea_029_1617_w_1a_11212017_csv.zip", "62115fc6ed3cbd2750ccbd2f61452c9cac1b7a3d29a6e22144826a0da36c807a"),
    2018: ("Data/zip/ccd_lea_029_1718_w_1a_083118.zip", "711d5d122124de42d23617bcae1a604ba45679919f28eaf5569813d74bccd739"),
    2019: ("Data/zip/ccd_lea_029_1819_l_1a_091019.zip", "f86fe2c40a3f8dca5e49c446b36a414fe2db08a648cb78cee2590e4e8ad23d03"),
    2020: ("Data/zip/ccd_lea_029_1920_w_1a_082120.zip", "3efbcb5bb04962f5120b544e172010858d166eefbf26803121a3c1ce4d1ad420"),
    2021: ("Data/zip/ccd_lea_029_2021_w_1a_080621.zip", "875e715a4bf842b0c325d8150cb8fe33cdb7a97e7036e515790b0c562a0afba6"),
    2022: ("Data/zip/ccd_lea_029_2122_w_1a_071722.zip", "810559a0ee15705cd486f874ff0ba5d58f96e914f2e95b1fec60dd90fd39749a"),
    2023: ("data/zip/ccd_lea_029_2223_w_1a_083023.zip", "3f417db2c5f362504e6c1ce35d92ebae7b53373fb9a1dc2057eebb1941ff38fd"),
    2024: ("Data/zip/ccd_lea_029_2324_w_1a_073124.zip", "f6b87458dbffc68bf94ac2633f8b4b6dcaa68171912aed77d828d18e5581d6e8"),
    2025: ("Data/zip/ccd_lea_029_2425_w_1a_073025.zip", "2745169e4bc7cd53adff179830c3d4b9bb035ac79580ecea01ef389a161936a9"),
    2026: ("Data/zip/ccd_lea_029_2526_w_1a_072926.zip", "5afa6aa09d0dd6c2d5086e1913354fa7768af6a820ad56b2ac207dbc8a190383"),
}
WORKING = {"Open", "New", "Added", "Reopened", "Changed Boundary", "Changed Boundary/Agency"}


def directory(cache, year):
    """Every working district of one school year, and whether it was new: {federal number: is it new}."""
    address, wanted = FILES[year]
    file = cache / f"directory{year}.zip"
    if not file.exists():
        subprocess.run(["curl", "-sSf", "--retry", "3", "-A", "civic-data-client/1.0", "-o", str(file), SITE + address], check=True)
    if hashlib.sha256(file.read_bytes()).hexdigest() != wanted:
        raise ValueError(f"The directory of {year} changed. Look at what is new, then update its hash.")
    with zipfile.ZipFile(file) as archive:
        table = max((n for n in archive.namelist() if n.lower().endswith((".csv", ".txt"))), key=lambda n: archive.getinfo(n).file_size)
        raw = archive.read(table)
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = raw.decode("latin1")
    rows = csv.DictReader(io.StringIO(text), delimiter="\t" if "\t" in text[:2000] else ",")
    return {r["LEAID"].zfill(7): r["SY_STATUS_TEXT"] == "New" for r in rows if r["SY_STATUS_TEXT"] in WORKING}


def starts(cache):
    first = {}
    for year in sorted(FILES):
        for number, new in directory(cache, year).items():
            # In the oldest directory only a district that is marked as new started then. The others are older.
            first.setdefault(number, year if new or year != min(FILES) else 0)
    return {number: f"{year - 1}-07-01" for number, year in first.items() if year}


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--cache", type=Path, required=True)
    started = starts(parser.parse_args().cache)
    rows = [(r["id"], r["nces_id"], started[r["nces_id"]]) for file in sorted(ROOT.glob("??.csv")) for r in BUILD["text_rows"](file) if r["nces_id"] in started]
    BUILD["evidence"]("district-starts.tsv", "place nces_id started", rows)
    print(f"{len(rows)} of our school districts started since July {min(FILES) - 1}.")
