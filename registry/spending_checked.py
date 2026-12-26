"""Which numbers about spending in the Census Bureau's file somebody else has confirmed: writes registry/spending-checked.json.

    python3 -m registry.spending_checked pairs.tsv     one row for each place and number that was held against a state's own list

The Bureau's file of local money (us/spending-governments) is the only one for the whole country, and nobody reviews its local numbers.
Held against the lists of five states in December 2026, 18% of its totals were off by a quarter or more. So each number is confirmed,
contradicted or unchecked, and site/src/country/checked.ts says what may be done with which. In `pairs.tsv` what is only counted
differently was taken into account. Washington and all special districts aren't in it. What their states say is here, so
engine/ruler.py holds the two together.

For each place one string: the year of the file (7, 2 or 4 for 2017, 2022 or 2024), then one letter for each of ITEMS in turn:
y for within a quarter, n for off by more, - for unchecked. "biggest" says if the largest line is the right one, and "leading" if its
amount is right: Adrian, Michigan, spends the most on water by both counts, and one has twice as much for it. Where that amount was
checked, a last sign names the line, by its place in LINES. A check holds for its own year. A document that contradicts a single place goes into BY_HAND.
"""
from __future__ import annotations

import csv
import json
import sqlite3
import sys
from collections import Counter, defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
OUT = HERE / "spending-checked.json"
ITEMS = ["spending", "offices", "parks", "roads", "police", "fire", "biggest", "leading"]
KINDS = ("city", "town", "county", "district")
# "fire majority": the fire funds alone are more than half of all that the state lists, and the Bureau's file has something else on top.
LEADS = {"not displaced": "y", "other leads": "n", "fire majority": "n"}
BY_HAND = [
    dict(place="ut/centerville", item="parks", period="FY2022", each=93, value=1534418, when="in the year ending June 2022", by="the city’s own audit",
         url="https://centervilleutah.gov/media/15pmo1dk/centerville-fy22-audit-report-final.pdf", page="PDF page 34 of the audit for the year ending June 2022"),
]
# With fewer than this many places held together, a share for one kind of place says nothing.
ENOUGH = 100


def verdict(row) -> str:
    if row["question"] == "biggest":
        return LEADS.get(row["status"], "-")
    return "-" if not row["aligned_ratio"] else "n" if row["quarter"] == "1" else "y"


def leading(db):
    """{(place, period): (amount, category)} of the largest line that has a name, as site/src/country/most.ts chooses it."""
    found = {}
    for place, period, value, category in sqlite3.connect(f"file:{db}?mode=ro", uri=True).execute(
            "SELECT p.id,f.period,max(f.value),f.category FROM figures f JOIN places p ON p.pk=f.place WHERE f.measure=(SELECT pk FROM measures WHERE "
            "id='us/spending-governments/spending') AND f.category NOT IN ('','Other services') AND f.period>='FY2022' GROUP BY p.id,f.period"):
        found[place, period] = value, category
    return found


def held_here(db):
    """{(place, item): (period, letter, kind)} from what the states' own offices say and engine/ruler.py can hold together: all of
    Washington, and the special districts of every state, which aren't in `pairs.tsv`."""
    from engine import facts, ruler

    maker = facts.Facts(sqlite3.connect(f"file:{db}?mode=ro", uri=True))
    out, found = ruler.without_of(maker), {}
    for item in ("spending", "roads", "police", "fire"):
        said = dict(ruler.pages(maker, item))
        for p in ruler.pairs(item, said, out):
            if p.kind in KINDS and (p.state == "wa" or p.kind == "district"):
                found[p.place, item] = (said[p.place][2], "n" if ruler.times(p) >= ruler.QUARTER else "y", p.kind)
    return found


def main(path, db):
    held, kinds, shares, tops, led = defaultdict(dict), {}, defaultdict(Counter), leading(db), {}
    with open(path, encoding="utf-8", newline="") as f:
        for row in csv.DictReader(f, delimiter="\t"):
            if row["question"] not in ITEMS:       # "per-resident" is the total again.
                continue
            letter = verdict(row)
            held[row["place"], row["survey"]][row["question"]] = letter
            kinds[row["place"]] = row["kind"]
            shares[row["kind"], row["question"]][letter] += 1
            # The amount that was compared has to be the one of our largest line.
            top, line = tops.get((row["place"], row["survey"]), (-1, ""))
            if row["question"] == "biggest" and row["aligned_ratio"] and round(float(row["census_raw"])) == round(top):
                led[row["place"], row["survey"]] = line
                held[row["place"], row["survey"]]["leading"] = amount = "n" if row["quarter"] == "1" else "y"
                shares[row["kind"], "leading"][amount] += 1
    # Fire funds that alone cost more than the file's total for everything: the total can't be right either.
    with open(Path(path).with_name("indiana-fire.tsv"), encoding="utf-8", newline="") as f:
        for row in csv.DictReader(f, delimiter="\t"):
            if row["above_ex_other"] == "1":
                for (place, survey), items in held.items():
                    if place == row["place"]:
                        items.update(spending="n", fire="n", biggest="n", leading="n")
    for (place, item), (period, letter, kind) in held_here(db).items():
        held[place, period][item] = letter
        if kind == "district":
            shares[kind, item][letter] += 1
    for one in BY_HAND:
        held[one["place"], one["period"]][one["item"]] = "n"
    places, LINES = {}, sorted(set(led.values()))
    assert len(LINES) < 10
    for (place, survey), items in sorted(held.items()):
        said = "".join(items.get(i, "-") for i in ITEMS)
        if said.strip("-"):
            assert place not in places, place
            line = led.get((place, survey))
            places[place] = survey[-1] + said + (str(LINES.index(line)) if line else "")
    off = {k: {i: [c["n"], c["y"] + c["n"]] for i in ITEMS for c in [shares[k, i]] if c["y"] + c["n"] >= ENOUGH} for k in KINDS}
    lines = ",\n".join(f'    {json.dumps(p)}: {json.dumps(s)}' for p, s in places.items())
    parts = dict(items=ITEMS, lines=LINES, off=off, by_hand=BY_HAND)
    OUT.write_text("{\n" + "".join(f'  "{k}": {json.dumps(v, ensure_ascii=False)},\n' for k, v in parts.items()) + f'  "places": {{\n{lines}\n  }}\n}}\n', encoding="utf-8")
    print(f"{len(places):,} places in {OUT.name}, {OUT.stat().st_size:,} bytes")
    for k in KINDS:
        print(k, {i: f"{a} of {b}, {100 * a / b:.1f}%" for i, (a, b) in off[k].items()})


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else HERE.parent / "build" / "us.db")
