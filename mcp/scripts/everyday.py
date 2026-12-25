"""Writes src/everyday.ts: which names of places are also everyday words or names of people, and which everyday words look like a
misspelled town. Run it when many places are added. It needs a Hunspell dictionary, which most computers have in some app.

    python3 -I scripts/everyday.py FOLDER_WITH_en_US.dic_AND_en_US.aff [../build/us.db]
"""
import collections
import csv
import re
import sqlite3
import sys
from pathlib import Path

folder = Path(sys.argv[1])
db = sqlite3.connect(f"file:{Path(sys.argv[2] if len(sys.argv) > 2 else '../build/us.db').resolve()}?mode=ro", uri=True)
# A word that is close to the name of a smaller place is never taken for it, so it needs no list.
LARGE = 10_000


def dictionary():
    """Every form of every word: those written small, and those written with a capital."""
    rules = collections.defaultdict(list)
    for line in (folder / "en_US.aff").read_text("latin-1").splitlines():
        p = line.split()
        if len(p) >= 5 and p[0] in ("PFX", "SFX"):
            strip, add = "" if p[2] == "0" else p[2], "" if p[3] == "0" else p[3].split("/")[0]
            rules[p[1]].append((p[0], strip, add, re.compile("^" + p[4] if p[0] == "PFX" else p[4] + "$")))
    small, large = set(), set()
    for line in (folder / "en_US.dic").read_text("latin-1").splitlines()[1:]:
        word, _, flags = line.strip().partition("/")
        ends = [word] + [word[: len(word) - len(s)] + a for f in flags for k, s, a, c in rules[f] if k == "SFX" and c.search(word)]
        starts = [a + e[len(s):] for f in flags for k, s, a, c in rules[f] if k == "PFX" and c.search(word) for e in ends]
        for w in ends + starts:
            if w and "'" not in w:
                (small if w.islower() else large).add(w.lower())
    return small, large


def plain(name):
    return re.sub(r"[^a-z0-9]+", " ", name.lower().replace("'", "").replace("’", "")).strip()


def terms(name, kind):
    """The short names that names() in lookup.ts makes. Only the words matter here."""
    whole = plain(name)
    yield whole
    if kind in ("city", "area"):
        yield re.sub(r" (?:city|town|village)$", "", whole)
    if kind == "town":
        yield re.sub(r" (?:charter )?township$", "", whole)
    if kind == "school":
        base = re.sub(r" (?:public |unified |independent |community |elementary |high |central )*schools?\b.*$", "", whole)
        yield from (base, base + " schools", base + " school district")


def distance(a, b, most):
    if abs(len(a) - len(b)) > most:
        return most + 1
    row = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        last, row = row, [i]
        for j, y in enumerate(b, 1):
            row.append(min(row[-1] + 1, last[j] + 1, last[j - 1] + (x != y)))
    return row[-1]


small, large = dictionary()
first = {w.strip().lower() for w in Path("/usr/share/dict/propernames").read_text().split()} if Path("/usr/share/dict/propernames").exists() else set()
# People ask about them in the news or use them as words, and hardly anybody means the town of that name.
ABROAD = set("""athens assyria bangkok belgium berlin bolivia brazil cairo canada chile china cuba delhi denmark dublin egypt england geneva genoa
greece holland india ireland israel italy jerusalem jordan lebanon lima lisbon london madrid mexico milan montreal moscow naples norway palestine
panama paris persia peru poland rome russia santiago scotland sparta spain sweden toledo toronto trinidad turin turkey ukraine venice vienna wales
cisco dell ford oracle tesla target amazon yale harvard cornell oxford cambridge
christmas american indian english french german arab canadian norwegian aztec midwest broadway disney cadillac firestone gillette cessna""".split()) - {"toledo", "cambridge", "naples"}
senators = {plain(r[0]).split()[-1] for r in db.execute("SELECT e.text FROM entries e JOIN sources s ON s.pk=e.source WHERE s.id='us/officials-congress' AND e.text<>''")}
everyday, people, towns = set(), set(), {}
areas = csv.DictReader(Path("../registry/evidence/named-places.tsv").open(encoding="utf-8"), delimiter="\t")
for name, kind, population in [*db.execute("SELECT name,kind,coalesce(population,0) FROM places WHERE active=1 AND kind NOT IN ('state','country')"),
                               *((r["name"], "area", int(r["residents"] or 0)) for r in areas)]:
    for term in terms(name, kind):
        everyday.update(w for w in term.split() if w in small)
        if " " not in term and term not in small and (term in first or term in senators or term in ABROAD):
            people.add(term)
        if kind in ("city", "town") and " " not in term and population >= LARGE:
            towns[term] = max(towns.get(term, 0), population)
near = collections.defaultdict(list)
for town in towns:
    near[town[:2]].append(town)
almost = {
    w for w in small if len(w) >= 5 and w not in towns
    and any(distance(w, t, 2) <= (2 if len(w) >= 7 or t.startswith(w) else 1) for t in near[w[:2]])
}


def block(words):
    out, line = [], ""
    for w in sorted(words):
        if len(line) + len(w) > 116:
            out.append(line)
            line = ""
        line += ("," if line else "") + w
    return ",\n".join(out + [line])


Path("src/everyday.ts").write_text(f"""// Written by scripts/everyday.py from an English dictionary and the names in registry/. Don't edit it by hand.
const words = (text: string) => new Set(text.replaceAll("\\n", "").split(","));
/** The words in the names of places that are also everyday words, as in Marathon, Bridge City and Clear Lake. */
export const everyday = words(`{block(everyday)}`);
/** Names of places that are also names of people, of brands or of places abroad: Duncan, Cisco, Peru. */
export const people = words(`{block(people)}`);
/** Everyday words that look like a misspelled town: august and Augusta, summer and Sumner. */
export const almost = words(`{block(almost)}`);
""", "utf-8")
print(len(small), "words.", len(everyday), "everyday names,", len(people), "names of people,", len(almost), "near misses.", Path("src/everyday.ts").stat().st_size, "bytes")
