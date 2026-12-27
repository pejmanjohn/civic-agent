"""The answers about a town's tax bill that were published with a wrong school district or with its cents, and what they say instead: registry/bills-right.json

    git show 448867f5:registry/main-schools.tsv > <old list>
    python3 registry/bills_right.py <folder of main_schools.py> <old list>          # needs build/us.db as it was published on December 25, 2026

Until December 2026 main_schools.py found a district by its number in the county, and Barrington's 220 was Reavis Township's. The data in the databases was made with that list and
stays until the next publish. So mcp/src/bills.ts puts these parts in front of it, and only where the published part is still the one that stands here. After that publish it does
nothing any more, and then this program, its file and that one can go.

Only towns whose published answers named a district are in here, and only where they say something else by who lives in it. What the new list adds for other towns comes with the data."""
import csv
import json
import sqlite3
import sys
from collections import Counter
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parent)]
from main_schools import people, places, shares  # noqa: E402

from engine import receipts, rise, source  # noqa: E402


def listed(path):
    with open(path, encoding="utf-8", newline="") as f:
        return {r["place"]: (r["schools"].split("|"), r["others"]) for r in csv.DictReader(f, delimiter="\t")}


def wrong(schools, here, grades, ids):
    """What is wrong with these districts as the ones that a town pays, by who lives in them."""
    parts = [one for one in shares(here, grades).values() if one]
    theirs = [sum(v for v, lea in one if ids[lea] in schools) for one in parts]
    if not any(theirs):
        return "a district where nobody of the town lives"
    if not all(theirs):
        return "one of the two districts that most homes have"
    if min(theirs) <= 0.5 or any(2 * v <= 1 for one in parts for v, lea in one if ids[lea] in schools):
        return "a district that isn't most people's"
    return "the others weren't mentioned" if min(theirs) < 1 else "a district for everybody"


def differ(was, now, path=()):
    """[(where, what it was, what it is)] of two facts. Nothing stands for a part that isn't there, and a list of rows is one part."""
    if isinstance(was, dict) and isinstance(now, dict):
        return [d for k in {**was, **now} for d in differ(was.get(k), now.get(k), (*path, k))]
    if path[-1:] == ("lines",) and len(was) == len(now) or path[-1:] == ("rows",) and was and now and [{**r, "some": 0} for r in was] == [{**r, "some": 0} for r in now]:
        return [d for i, (a, b) in enumerate(zip(was, now)) for d in differ(a, b, (*path, i))]
    # How many towns like it there are is the same for all of them, and changes with the receipts that go: COUNTED in mcp/src/bills.ts.
    return [] if was == now or "beside" in path else [[list(path), was, now]]


def named_anew(part):
    """Whether the Schools line of a receipt has another name. That some homes are in another district, and the words for a homeowner's tax, are rules in mcp/src/bills.ts."""
    path, was, now = part
    return path[-1] == "who" and now != f"{was}. Some homes are in another district"


def main(folder, old):
    rows = places()
    live, grades, ids = people(rows, Path(folder))
    with sqlite3.connect(f"file:{HERE.parent}/build/us.db?mode=ro", uri=True) as db:
        published = {i: {f["id"]: f for f in json.loads(facts)} for i, facts in
                     db.execute("SELECT p.id, f.json FROM facts f JOIN places p ON p.pk = f.place WHERE p.kind IN ('city', 'town') AND p.active = 1")}
        folders = [f for f in source.folders() if source.source_id(f).split("/")[1].startswith("taxes")]
        made = receipts.Receipts(db, folders)
        bills = {p["id"]: f for p in made.places.values() if p["active"] and p["id"] in made.splits for f in [made.fact(p)] if f}
        receipts.beside(made, bills)
        rising = rise.Rise(db, folders, made)
        rising.folders = folders
        found, why = {}, Counter()
        before = listed(old)
        for town in {**before, **receipts.wrong_cents()}:
            schools, some = before.get(town, ([], ""))
            bad = "cents of another district" if town in receipts.wrong_cents() else wrong(schools, live[town], grades, ids) if schools and live.get(town) else None
            if not bad or town not in made.places:
                continue
            now = {"receipt": bills.get(town), "tax-up": rising.fact(made.places[town])}
            held = published.get(town, {})
            # A receipt with another district's cents goes, as long as it says what it said. Then the page has the county's.
            gone = "receipt" in held and town in receipts.wrong_cents()
            parts = {k: held[k]["say"] if gone and k == "receipt" else d for k, f in now.items() if gone and k == "receipt" or (d := [x for x in differ(held.get(k), f) if k != "receipt" or named_anew(x)])}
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
