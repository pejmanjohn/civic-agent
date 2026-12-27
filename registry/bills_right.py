"""The answers about a town's tax bill that were published with a wrong school district or with its cents, and what they say instead: registry/bills-right.json

    git show 448867f5:registry/main-schools.tsv > <old list>
    python3 registry/bills_right.py <folder of main_schools.py> <old list>          # needs build/us.db as it was published on December 25, 2026

Until December 2026 main_schools.py found a district by its number in the county, and Barrington's 220 was Reavis Township's. The data in the databases was made with that list and
stays until the next publish. So mcp/src/bills.ts puts these parts in front of it, and only where the published part is still the one that stands here. After that publish it does
nothing any more, and then this program, its file and that one can go.

Only what was wrong or half is in here: see wrong(). What the new list adds for other towns comes with the data."""
import csv
import json
import sqlite3
import sys
from collections import Counter
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parent)]
from main_schools import lands, places, shares  # noqa: E402

from engine import receipts, rise, source  # noqa: E402


def listed(path):
    with open(path, encoding="utf-8", newline="") as f:
        return {r["place"]: (r["schools"].split("|"), r["others"]) for r in csv.DictReader(f, delimiter="\t")}


def wrong(leas, some, here, grades):
    """What is wrong with these districts as the ones that a town pays. `some`: it was said that some homes have another one."""
    if any(lea not in here for lea in leas):
        return "a district without any land in the town"
    parts = shares(here, grades)
    if any(2 * v < one[0][0] for one in parts.values() for v, lea in one if lea in leas):
        return "a district with a corner of the town"
    theirs = [sum(v for v, lea in one if lea in leas) for one in parts.values() if one]
    if not all(theirs):
        return "one of the two districts that every home has"
    if len(leas) == 2 and all(grades[lea] == "all" for lea in leas):
        return "two districts that divide the town, as if every home had both"
    return "a district with much less than the town, as if every home had it" if min(theirs) < 0.85 and not some else None


def differ(was, now, path=()):
    """[(where, what it was, what it is)] of two facts. Nothing stands for a part that isn't there, and a list of rows is one part."""
    if isinstance(was, dict) and isinstance(now, dict):
        return [d for k in {**was, **now} for d in differ(was.get(k), now.get(k), (*path, k))]
    if path[-1:] == ("lines",) and len(was) == len(now):
        return [d for i, (a, b) in enumerate(zip(was, now)) for d in differ(a, b, (*path, i))]
    # How many towns like it there are is the same for all of them, and changes with the receipts that go: COUNTED in mcp/src/bills.ts.
    return [] if was == now or "beside" in path else [[list(path), was, now]]


def main(folder, old):
    rows = places()
    land, grades = lands(rows, Path(folder))
    with sqlite3.connect(f"file:{HERE.parent}/build/us.db?mode=ro", uri=True) as db:
        published = {i: {f["id"]: f for f in json.loads(facts)} for i, facts in
                     db.execute("SELECT p.id, f.json FROM facts f JOIN places p ON p.pk = f.place WHERE p.kind IN ('city', 'town') AND p.active = 1")}
        folders = [f for f in source.folders() if source.source_id(f).split("/")[1].startswith("taxes")]
        made = receipts.Receipts(db, folders)
        bills = {p["id"]: f for p in made.places.values() if p["active"] and p["id"] in made.splits for f in [made.fact(p)] if f}
        receipts.beside(made, bills)
        rising = rise.Rise(db, folders, made)
        rising.folders = folders
        found, why, new = {}, Counter(), listed(HERE / "main-schools.tsv")
        before = listed(old)
        for town in {**before, **receipts.wrong_cents()}:
            schools, some = before.get(town, ([], ""))
            bad = "cents of another district" if town in receipts.wrong_cents() else town in land and wrong([rows[s]["nces_id"] for s in schools], some, land[town], grades)
            if not bad and new.get(town, ("", ""))[1] in ("corner", "stranger"):
                bad = "the right district beside the amounts of another one"
            if not bad or town not in made.places:
                continue
            now = {"receipt": bills.get(town), "tax-up": rising.fact(made.places[town])}
            held = published.get(town, {})
            # A receipt with another district's cents goes, as long as it says what it said. Then the page has the county's.
            gone = "receipt" in held and town in receipts.wrong_cents()
            parts = {k: held[k]["say"] if gone and k == "receipt" else d for k, f in now.items() if gone and k == "receipt" or (d := differ(held.get(k), f))}
            assert all(path for d in parts.values() if isinstance(d, list) for path, _, _ in d), f"{town}: an answer comes or goes"
            if parts:
                found[town] = parts
                why[bad] += 1
    out = ",\n".join(f" {json.dumps(town)}: {json.dumps(found[town], ensure_ascii=False, separators=(',', ':'))}" for town in sorted(found))
    (HERE / "bills-right.json").write_text(f"{{\n{out}\n}}\n", encoding="utf-8")
    print(len(found), "towns with", f"{sum(int(rows[t]['population'] or 0) for t in found):,} people:", dict(why))
    print({k: sum(k in f for f in found.values()) for k in ("receipt", "tax-up")})


if __name__ == "__main__":
    main(*sys.argv[1:])
