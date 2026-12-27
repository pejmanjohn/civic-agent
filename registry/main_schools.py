"""The one school district (or the two) that a city or town pays, for its receipt: registry/main-schools.tsv.

    python3 registry/main_schools.py [folder with grf.zip, il-cities, elsd26.zip, scsd26.zip and unsd26.zip]

A district is named only when more than half of the town's people live in it. For a city in Illinois it is the one of the state's own rate table. One for the lower grades
and one for the upper are both named when each has that many. People decide, by town_districts.py, and not land: Wabash County's district had nine tenths of a township's land in
Indiana, and two thirds of its people live in the city's. Run that program first.
"""
import csv
import gzip
import io
import json
import re
import sys
import zipfile
from collections import defaultdict
from pathlib import Path
from xml.etree import ElementTree

HERE, MAIN = Path(__file__).resolve().parent, "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
CACHE = Path(sys.argv[1]) if len(sys.argv) > 1 else Path.home() / ".cache" / "government-roster"
MOST = 0.9
OFF = 2           # Cents of the dollar.
# The Bureau's map has the schools of these bases as districts, by their federal numbers: Rucker, Maxwell, Huachuca, Benning (with two for its upper grades), Stewart, Campbell,
# Knox, McGuire-Dix-Lakehurst, Bragg, Lejeune and Quantico. Nobody there pays a tax to them, so their land says nothing about who gets the tax of a town around them.
BASES = {"0100001", "0100003", "0403150", "1300002", "1313053", "1313215", "1300003", "2100078", "4700078", "2100079", "3434001", "3700148", "3700383", "5100023"}


def sheet(raw):
    """Rows of the first sheet, as {column letters: text}."""
    with zipfile.ZipFile(raw) as z:
        shared = []
        if "xl/sharedStrings.xml" in z.namelist():
            shared = ["".join(t.text or "" for t in i.iter(MAIN + "t")) for i in ElementTree.fromstring(z.read("xl/sharedStrings.xml")).iter(MAIN + "si")]
        for _, row in ElementTree.iterparse(z.open("xl/worksheets/sheet1.xml")):
            if row.tag == MAIN + "row":
                cells = [(re.match("[A-Z]+", c.get("r"))[0], c.get("t"), c.find(MAIN + "v")) for c in row]
                yield {column: shared[int(v.text)] if kind == "s" else v.text for column, kind, v in cells if v is not None}
                row.clear()


def places():
    """Every line of the lists here that is active, by id."""
    rows = {}
    for path in sorted(HERE.glob("??.csv")):
        with path.open(encoding="utf-8", newline="") as f:
            rows.update((r["id"], r) for r in csv.DictReader(f) if r["active"] != "N")
    return rows


def people(rows, folder):
    """{town: {a district for some grades: how many of the town's people live in it}}, the grades of each, and its id here, or none for one without a line."""
    from school_levels import gazetteer, level

    ours = {r["nces_id"]: r["id"] for r in rows.values() if r["kind"] == "school" and r["nces_id"]}
    levels = {r["GEOID"]: level(r["LOGRADE"], r["HIGRADE"]) for name in ("elsd26", "scsd26", "unsd26") for r in gazetteer(folder, name)}
    names = {r["GEOID"]: r["NAME"] for name in ("elsd26", "scsd26", "unsd26") for r in gazetteer(folder, name)}
    assert BASES <= set(levels), f"no such districts any more: {BASES - set(levels)}"
    several = json.loads((HERE / "town-districts.json").read_text(encoding="utf-8"))
    base = {names[b] for b in BASES}
    live, grades, ids = defaultdict(lambda: defaultdict(int)), {}, {}

    def put(town, id, name, one, n):
        """The same district can be there twice, for the lower and for the upper grades. Whoever has both of one office is in one district."""
        key = f"{id or name}|{one}"
        live[town][key] += n
        grades[key], ids[key] = one, id if id.count("/") == 2 else ""

    with (HERE / "evidence" / "town-districts.tsv").open(encoding="utf-8", newline="") as f:
        for r in csv.DictReader(f, delimiter="\t"):
            town = r["place"] if "place" in r else r["town"]
            for id, n, *more in several.get(town, []):
                if not id and more[0] in base:
                    continue        # Nobody there pays a tax to the schools of a base.
                put(town, id, more[0] if more else "", (more[1] if len(more) > 1 else "") or "all", n)
            if town not in several:
                for lea, n in (part.split(":") for part in r["districts"].split()):
                    if lea not in BASES:
                        put(town, ours.get(lea, ""), names.get(lea, lea), levels.get(lea, "all"), int(n))
    for here in live.values():
        for key in [k for k in here if k.endswith("|lower")]:
            who = key.rsplit("|", 1)[0]
            if both := min(here[key], here.get(f"{who}|upper", 0)):
                here[f"{who}|all"] = here.get(f"{who}|all", 0) + both
                grades[f"{who}|all"], ids[f"{who}|all"] = "all", ids[key]
                for one in ("lower", "upper"):
                    here[f"{who}|{one}"] -= both
                    if not here[f"{who}|{one}"]:
                        del here[f"{who}|{one}"]
    return live, grades, ids


def shares(here, grades):
    """Each district's part of the people of a town, the largest first, for the lower grades and for the upper ones: a district for all grades is in both."""
    parts = {one: {lea: v for lea, v in here.items() if grades[lea] in (one, "all")} for one in ("lower", "upper")}
    whole = max(sum(p.values()) for p in parts.values())
    # Where hardly any of the town has a district for these grades on the map, the one that has it says nothing.
    return {one: sorted(((v / sum(p.values()), lea) for lea, v in p.items()), reverse=True) if sum(p.values()) > (1 - MOST) * whole else [] for one, p in parts.items()}


def plain(name):
    """A city's name as two offices write it: "Mt Olive", "E St Louis", "Arlington Hts", "Elk Grove" and "Springfield (Sangamon)". The same as in places/us/taxes-who-gets-it/extract.py."""
    name = re.sub(r"\(.*?\)", " ", name.lower())
    name = re.sub(r"^(?:no|so|[nsew])\.? ", lambda m: {"n": "north ", "s": "south ", "e": "east ", "w": "west "}[m[0][0]], name)
    name = re.sub(r"\bhts\b", "heights", re.sub(r"\bbch\b", "beach", re.sub(r"\bmount\b", "mt", name)))
    return re.sub(r"[^a-z]", "", re.sub(r"\b(?:city|village|of|the)\b", " ", name))


def main():
    rows = places()
    live, grades, ids = people(rows, CACHE)
    ours = {lea: id for lea, id in ids.items() if id}
    found, unsure, mostly = {}, set(), set()
    for town in live:
        lower, upper = shares(live[town], grades).values()
        first = {one[0][1] for one in (lower, upper) if one}
        if first and all(one[0][0] >= MOST for one in (lower, upper) if one):
            found[town] = [one[0][1] for one in (lower, upper) if one]
        # Two for all grades that divide the town. A home has one of them.
        elif len(first) == 1 and len(lower) > 1 and lower[:2] == upper[:2] and lower[1][0] >= MOST / 2:
            found[town] = [lea for _, lea in lower[:2]]
            unsure.add(town)
        # More than half have these. The receipt can name them, and says that some homes are in another one. What they charge isn't what everybody here pays.
        elif first and all(2 * one[0][0] > 1 for one in (lower, upper) if one):
            found[town] = [one[0][1] for one in (lower, upper) if one]
            mostly.add(town)
        found[town] = list(dict.fromkeys(found.get(town, [])))
    # A city in two counties is looked for in the one where most of its people live.
    most = {}
    with (HERE / "county-shares.tsv").open(encoding="utf-8", newline="") as f:
        for r in csv.DictReader(f, delimiter="\t"):
            most[r["place"]] = max(most.get(r["place"], (0, "")), (float(r["share"]), r["county"]))
    county = lambda r: most[r["id"]][1] if r["id"] in most else r["county"].split("|")[0]
    named = [((plain(r["name"]), plain(rows[county(r)]["name"].removesuffix(" County"))), r) for r in rows.values() if r["kind"] == "city" and r["id"].startswith("il/") and r["county"]]
    cities = dict(named)
    assert len(cities) == len(named), "two cities of one county have the same plain name"
    # A city has a row for each township and school district it reaches into. Its own is the one whose districts have the most of its
    # people: a corner of Waukegan lies in Libertyville Township, where the tax on a home is three times as high. The receipt takes its
    # numbers from a row with these districts. See illinois() in places/us/taxes-who-gets-it/extract.py.
    held = defaultdict(list)
    for r in list(sheet(CACHE / "il-cities"))[4:]:
        city = cities.get((plain(r.get("A", "")), plain(r.get("B", ""))))
        if city and float(r.get("I") or 0):
            held[city["id"]].append(r)
    # The number at the end of a name: "365U", "201U" of "201-U", and "46" of "U-46".
    number = lambda lea: (re.search(r"\d+(?:-?[A-Z])?$", rows[ours[lea]]["name"]) or [""])[0].replace("-", "") if lea in ours else ""
    with (HERE.parent / "places/il/taxes/figures.csv").open(encoding="utf-8", newline="") as f:
        listed = [r for r in csv.DictReader(f) if r["measure"] == "rate" and not r.get("category") and r["place"].startswith("il/schools/")]
    year = max(r["period"] for r in listed)
    rates = {r["place"]: float(r["value"]) for r in listed if r["period"] == year}
    corner, stranger, tabled = set(), set(), defaultdict(set)
    for city, several in held.items():
        # The table has a district only by its number, and many counties have two of one number, or a city lies in a district of the next county. So it is the one with
        # that number where people of the city live: Barrington's 220, and not Reavis Township's.
        # The table leaves out the letter of 365U, and writes 5M for the 5 of Madison County. But 88 and 88A are two neighbors, so a letter only gives way when nobody here has
        # exactly this number. And the rate has to be the district's own, where the state's list of rates has it: Bethalto's row says 8M, and has the rate of another 8.
        near = sorted(live[city], key=live[city].get, reverse=True)
        bare = lambda n: re.sub(r"[A-Z]$", "", n or "")
        fits = lambda lea, now: lea not in ours or abs(rates.get(ours[lea], now) - now) < 0.02
        here = lambda n, now: next((lea for same in (str, bare) for lea in near if n and same(number(lea)) == same(n) and fits(lea, now)), None)
        # What the table says that each of them charges, for those that aren't in the list of rates: Bloom Township's, under Chicago Heights.
        for by, c, r in ((by, c, r) for r in several for by, c in ("MN", "OP")):
            for lea in near:
                if r.get(c) and bare(number(lea)) == bare(r[c]) and float(r.get(by) or 0):
                    tabled[lea].add(round(float(r[by]), 3))
        # Bluford's one district has a rate for its lower grades and one for its upper, as 318E and 318H.
        named = [list(dict.fromkeys(n)) for r in several if (n := [here(r.get(c), float(r.get(by) or 0)) for by, c in ("MN", "OP") if (r.get(c) or "0") != "0"]) and all(n)]
        if not named:
            # The table has the rate of a district where nobody of the city lives: Virden is in North Mac's, and its row has Southwestern's. The map says whose the schools are,
            # and the amounts are another one's.
            stranger.add(city)
        else:
            unsure.discard(city)
            mostly.discard(city)
            found[city] = max(named, key=lambda leas: sum(live[city][s] for s in leas) / len(leas))
            # For some cities the state has only the rates of a part. Menominee's are for the 2% that are in Galena's district, and Aurora's for a quarter. No name is better than one
            # that isn't most people's. Cornell's row has the grade school district, and everybody there pays the one for the upper grades, too.
            layers = [one for one in shares(live[city], grades).values() if one]
            if any(2 * v <= 1 for one in layers for v, lea in one if lea in found[city]) or not all(any(lea in found[city] for _, lea in one) for one in layers):
                corner.add(city)
    with (HERE / "main-schools.tsv").open("w", encoding="utf-8", newline="") as f:
        writer = csv.writer(f, delimiter="\t", lineterminator="\n")
        writer.writerow(["place", "schools", "others"])
        # "Y" when somebody in the town lives in another district, "most" when more than a tenth do, "or" when a home has one of the two, "corner" when Illinois's rate is one of a district where no more than half live,
        # and "stranger" when it is one of a district that isn't in the town.
        def others(town, leas):
            if town in corner or town in stranger:
                return "corner" if town in corner else "stranger"
            if town in unsure:
                return "or"
            if town in mostly:
                return "most"
            return "Y" if any(one and any(lea not in leas for _, lea in one) for one in shares(live[town], grades).values()) else ""
        told = {town: leas for town, leas in found.items() if leas and all(lea in ours for lea in leas)}
        writer.writerows([town, "|".join(ours[lea] for lea in leas), others(town, leas)] for town, leas in sorted(told.items()))
    # The receipt says cents. Where the state's row has another district's rate, the schools' part is worked out again with the rate of the one where most of the city lives, and a
    # receipt that is off by two cents or more isn't shown: engine/receipts.py, and mcp/src/bills.ts for the ones that are published. Where a stranger's rate stands and nobody has the
    # right one, it isn't shown either: null.
    charges = lambda lea: rates.get(ours.get(lea)) or (next(iter(tabled[lea])) if len(tabled[lea]) == 1 else None)
    amounts = defaultdict(dict)
    with gzip.open(HERE.parent / "places/us/taxes-who-gets-it/figures/il.csv.gz", "rt", encoding="utf-8", newline="") as f:
        for r in csv.DictReader(f):
            if r["measure"] == "rate":
                amounts[r["place"]][r["category"]] = float(r["value"])
    off = {}
    for city in sorted(set(amounts) & set(live)):
        theirs = found[city] if city in told and city not in corner | stranger else [one[0][1] for one in shares(live[city], grades).values() if one]
        theirs, whole, printed = list(dict.fromkeys(theirs)), sum(amounts[city].values()), amounts[city].get("Schools", 0)
        if not all(map(charges, theirs)) or len(theirs) == 2 and "all" in {grades[lea] for lea in theirs}:
            if city in corner | stranger or city not in told:
                off[city] = [round(100 * printed / whole, 1), None]
            continue
        own = sum(map(charges, theirs))
        was, now = 100 * printed / whole, 100 * own / (whole - printed + own)
        if abs(was - now) >= OFF:
            off[city] = [round(was, 1), round(now, 1)]
    lines = ",\n".join(f' {json.dumps(city)}: {json.dumps(cents)}' for city, cents in off.items())
    (HERE / "receipts-off.json").write_text(f"{{\n{lines}\n}}\n", encoding="utf-8")
    print(len(off), "receipts with another district's cents, and nobody has the right ones for", [city for city, (_, now) in off.items() if now is None])
    print(len(told), "towns with a named district,", len(unsure), "that two divide,", len(corner), "where Illinois has a rate only for a part, and", len(stranger), "where it has a stranger's")


if __name__ == "__main__":
    main()
