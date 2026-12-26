"""Makes figures.csv from the state's User-Friendly Budget database. Standard library only.

The state's file gives some towns another town's numbers, counts some twice, and repeats some rows for a second year. The same
file says in other columns, and in the next year's sheet, what a number should be close to. `wrong` finds those and leaves them out."""
import csv, hashlib, json, os, re, tempfile, time, urllib.request, zipfile
from decimal import Decimal, ROUND_HALF_UP
from statistics import median
import xml.etree.ElementTree as ET

HERE = os.path.dirname(os.path.abspath(__file__))
NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
proof = json.load(open(os.path.join(HERE, "proof.json")))
doc = proof["documents"][0]


def download(path):
    """The server is slow, so go on from where the last try stopped."""
    for attempt in range(10):
        have = os.path.getsize(path) if os.path.exists(path) else 0
        head = {"User-Agent": "civic-data-client/1.0"}
        if have:
            head["Range"] = "bytes=%d-" % have
        try:
            with urllib.request.urlopen(urllib.request.Request(doc["url"], headers=head), timeout=300) as got:
                with open(path, "ab" if got.status == 206 else "wb") as out:
                    while True:
                        part = got.read(1 << 16)
                        if not part:
                            break
                        out.write(part)
        except OSError:
            time.sleep(5)
        if os.path.exists(path) and hashlib.sha256(open(path, "rb").read()).hexdigest() == doc["sha256"]:
            return
    raise SystemExit("Could not get the same file that proof.json names.")


def sheets(path):
    book = zipfile.ZipFile(path)
    shared = ["".join(t.text or "" for t in s.iter(NS + "t")) for s in ET.fromstring(book.read("xl/sharedStrings.xml"))]
    rels = {r.get("Id"): r.get("Target") for r in ET.fromstring(book.read("xl/_rels/workbook.xml.rels"))}
    where = {}
    for s in ET.fromstring(book.read("xl/workbook.xml")).iter(NS + "sheet"):
        target = rels[s.get("{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id")]
        where[s.get("name")] = "xl/" + target.lstrip("/").replace("xl/", "")

    def rows(name):
        for r in ET.fromstring(book.read(where[name])).iter(NS + "row"):
            cells = {}
            for c in r.findall(NS + "c"):
                v = c.find(NS + "v")
                if v is not None and v.text is not None:
                    cells[re.match("[A-Z]+", c.get("r")).group()] = shared[int(v.text)] if c.get("t") == "s" else v.text
            yield cells
    return rows


# The sheet has the heading "Local Tax for Municipal Purposes" twice for the budget year. BH is in the general budget, and the state
# treasury has the same tax for the town. AR is in the total of every fund, and in 57 towns it holds other money too, such as Piscataway's.
MAIN = {"approved": "DK", "levy": "BH", "staff": "GG", "debt": "LU"}
FAR = {"approved": 1.25, "levy": 1.3, "staff": 1.5, "debt": 1.5}


def number(row, column):
    try:
        return float(row.get(column, ""))
    except ValueError:
        return None


def apart(a, b):
    """How many times one is the other, whichever is larger."""
    return max(a / b, b / a) if a and b and a * b > 0 else None


def wrong(rows, places):
    """{(town's code, year, measure): why it can't be this town's number for this year}, for the four totals."""
    town = {y: {r["A"]: r for r in rows("%d Summary" % y) if r.get("A", "").isdigit() and not r.get("F", "").strip()} for y in range(2018, 2027)}
    get = lambda k, y, c: number(town.get(y, {}).get(k, {}), c)

    def name(k, y):
        """Franklin township is the name of seven, so its county goes with it."""
        called = town[y][k]["C"]
        alike = sum(r.get("C") == called for r in town[y].values())
        return called + (", %s County," % town[y][k]["D"] if alike > 1 else "")

    out = {}

    def beside(k, y, m):
        """The two years before and the two after that nothing is wrong with, no more than three years away."""
        ok = [z for z in range(y - 3, y + 4) if z != y and (k, z, m) not in out and get(k, z, MAIN[m])]
        return [get(k, z, MAIN[m]) for z in sorted((z for z in ok if z < y), reverse=True)[:2] + [z for z in ok if z > y][:2]]

    # The budget of the year before, down to what it says about the year before that. What the next sheet says the tax was tells which year it is.
    for y in range(2019, 2027):
        for k in town[y]:
            again = lambda *columns: all(get(k, y, c) is not None and get(k, y, c) == get(k, y - 1, c) for c in columns)
            if k in town[y - 1] and get(k, y, "DK") and again("DK", "CM"):
                bad = y - 1 if again("AR") and get(k, y, "AR") and get(k, y + 1, "AB") == get(k, y, "AR") else y
                costs = "GI" if get(k, y, "GI") is not None or get(k, y - 1, "GI") is not None else "FH"     # Deerfield's say "No data" in both.
                for m, columns in (("approved", ()), ("levy", ("AR", "AB")), ("staff", ("GG", costs)), ("debt", ("LU",))):
                    if again(*columns):
                        out.setdefault((k, bad, m), "The state's file has the same budget for this town in %d and %d, to the cent. It is the one for %d" % (y - 1, y, 2 * y - 1 - bad))

            # A budget from longer ago, such as Cape May Point's of 2021 in the row for 2026.
            for z in range(2018, y - 1):
                if get(k, y, "DK") and all(get(k, y, c) is not None and get(k, y, c) == get(k, z, c) for c in ("DK", "CM", "AR", "AX")):
                    for m in MAIN:
                        out.setdefault((k, y, m), "The state's file has the same budget for this town in %d and %d, to the cent" % (z, y))

    # Another town's numbers. The one it belongs to is the one whose other years are like it.
    for y in range(2022, 2027):
        for measures, columns in ((("approved", "levy"), ("DK", MAIN["levy"])), (("staff",), ("GG", "GJ", "GL")), (("debt",), ("LU",))):
            same = {}
            for k in town[y]:
                held = tuple(get(k, y, c) for c in columns)
                if all(held) and held[0] % 1000:
                    same.setdefault(held, []).append(k)
            if columns[0] == "GG":
                same = {held: ks for held, ks in same.items() if held[1] > 100000}
            for ks in same.values():
                for m in measures if len(ks) > 1 else ():
                    odd = {k: min([apart(get(k, y, MAIN[m]), v) for v in beside(k, y, m)] or [1]) for k in ks}
                    if m == "staff":        # Two towns can have as many people. How they are split by kind of job tells them apart.
                        kinds = ("GW", "HE", "HM", "HU", "IC")
                        odd = {k: min(sum(abs((get(k, y, c) or 0) - (get(k, z, c) or 0)) for c in kinds) for z in (y - 1, y + 1)) for k in ks}
                    owner = min(odd, key=odd.get)
                    for k in ks:
                        if k != owner:
                            out[k, y, m] = "The state's file has the number of %s here, the same to the cent" % name(owner, y)
        for k in town[y]:       # When two of the four are another town's, so is the row.
            theirs = [out[k, y, m] for m in MAIN if "the number of" in out.get((k, y, m), "")]
            for m in MAIN if len(theirs) > 1 and "debt" in [m for m in MAIN if out.get((k, y, m)) in theirs] else ():
                out.setdefault((k, y, m), "The state's file has the row of %s here" % theirs[0].partition("the number of ")[2].partition(" here")[0])

    # Twice the staff costs and twice the debt of the years on both sides.
    for y in range(2022, 2026):
        for k in town[y]:
            grew = [apart(get(k, y, c), get(k, z, c)) if (get(k, y, c) or 0) > (get(k, z, c) or 0) else 0 for c in ("GG", "GI", "LU") for z in (y - 1, y + 1)]
            if all(g and 1.5 < g < 2.6 for g in grew):
                for m in ("staff", "debt"):
                    out.setdefault((k, y, m), "The state's file counted this town's staff and debt twice for %d" % y)

    # Far from the town's own other years, and the state's own other number for the same thing says so too.
    for _ in range(2):
        for y in range(2022, 2027):
            for k in town[y]:
                people, each = get(k, y, "I"), get(k, y, "LV")
                others = {"approved": (("the money to pay for it was", get(k, y, "AX")), ("a year later that the budget was", get(k, y + 1, "CM"))),
                          "levy": (("a year later that the tax was", get(k, y + 1, "AB")),), "staff": (("counted by service there were", get(k, y, "FH")),),
                          "debt": (("the debt for each resident comes to", people * each if people and each else None),)}
                for m, second in others.items():
                    v, near = get(k, y, MAIN[m]), beside(k, y, m)
                    if (k, y, m) in out or not v or len(near) < 2 or m == "staff" and abs(v - median(near)) < 3 or not (apart(v, median(near)) or 0) > FAR[m]:
                        continue
                    alone = not any((apart(v, x) or 99) < FAR[m] or m == "staff" and abs(v - x) < 3 for x in near)
                    # Two wrong years side by side look alike. Then the other number has to be close to half the years around it, or more.
                    around = [get(k, z, MAIN[m]) for z in range(y - 3, y + 4) if z != y and (k, z, m) not in out and get(k, z, MAIN[m])]
                    says = [(what, x) for what, x in second if x and (apart(v, x) or 0) > (FAR[m] if alone else 2) and (x > v) == (median(near) > v)
                            and (apart(x, median(near)) < apart(v, median(near)) if alone else sum((apart(x, a) or 99) < 1.25 for a in around) * 2 >= len(around))]
                    if says:
                        out[k, y, m] = "The state's file says %s. It also says %s. The town's other years are closer to that" % (
                            shown(m, v), " and ".join("%s %s" % (what, shown(m, x)) for what, x in says))
    return {key: why for key, why in out.items() if key[0] in places and key[1] >= 2022 and get(key[0], key[1], MAIN[key[2]])}


def shown(measure, value):
    return "{:,.0f}".format(value) if measure == "staff" else "${:,.0f}".format(value)


def main():
    with tempfile.TemporaryDirectory() as folder:
        path = os.path.join(folder, "ufb.xlsm")
        download(path)
        rows = sheets(path)
        out = []
        gone = wrong(rows, proof["replay"][0]["places"])
        for (town, year, measure), why in sorted(gone.items()):
            print("left out:", proof["replay"][0]["places"][town], year, measure + ".", why)
        for table in proof["replay"]:
            for row in rows(table["sheet"]):
                place = table["places"].get(row.get("A"))
                if not place or row.get("F", "").strip():
                    continue
                for target, column in table["columns"].items():
                    if (row["A"], int(table["period"][2:]), target.partition("/")[0]) in gone:
                        continue
                    try:
                        value = Decimal(row.get(column, "")).quantize(Decimal("0.01"), ROUND_HALF_UP)
                    except ArithmeticError:
                        continue
                    if value == 0:
                        continue
                    measure, _, category = target.partition("/")
                    text = format(value, "f").rstrip("0").rstrip(".")
                    out.append([place, measure, category, "fiscal_year", table["period"], text, "final", "", "ufb"])
    with open(os.path.join(HERE, "figures.csv"), "w", newline="") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow("place,measure,category,period_type,period,value,status,through,doc".split(","))
        w.writerows(sorted(out))


if __name__ == "__main__":
    main()
