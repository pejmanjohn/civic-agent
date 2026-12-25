"""Makes figures.csv from the state's User-Friendly Budget database. Standard library only."""
import csv, hashlib, json, os, re, tempfile, time, urllib.request, zipfile
from decimal import Decimal, ROUND_HALF_UP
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


def main():
    with tempfile.TemporaryDirectory() as folder:
        path = os.path.join(folder, "ufb.xlsm")
        download(path)
        rows = sheets(path)
        out = []
        for table in proof["replay"]:
            for row in rows(table["sheet"]):
                place = table["places"].get(row.get("A"))
                if not place or row.get("F", "").strip():
                    continue
                for target, column in table["columns"].items():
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


main()
