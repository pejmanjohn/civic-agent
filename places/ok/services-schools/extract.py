"""Make figures.csv from the state's enrollment workbook. Places come from proof.json."""
import csv, hashlib, io, json, re, urllib.request, zipfile
import xml.etree.ElementTree as E

proof = json.load(open("proof.json"))
doc = proof["documents"][0]
places = proof["replay"][0]["places"]
ask = urllib.request.Request(doc["url"], headers={"User-Agent": "civic-data-client/1.0"})
raw = urllib.request.urlopen(ask, timeout=120).read()
if hashlib.sha256(raw).hexdigest() != doc["sha256"]:
    raise SystemExit("The state's file has changed.")

N = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
R = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"
book = zipfile.ZipFile(io.BytesIO(raw))
words = [""]
if "xl/sharedStrings.xml" in book.namelist():
    words = ["".join(t.text or "" for t in s.iter(N + "t")) for s in E.fromstring(book.read("xl/sharedStrings.xml"))]
links = {r.get("Id"): r.get("Target") for r in E.fromstring(book.read("xl/_rels/workbook.xml.rels"))}


def table(name):
    sheet = next(s for s in E.fromstring(book.read("xl/workbook.xml")).iter(N + "sheet") if s.get("name") == name)
    path = links[sheet.get(R)].lstrip("/")
    path = path if path.startswith("xl/") else "xl/" + path
    rows = []
    for row in E.fromstring(book.read(path)).iter(N + "row"):
        cells = {}
        for c in row.findall(N + "c"):
            kind, v = c.get("t"), c.find(N + "v")
            if kind == "inlineStr":
                value = "".join(t.text or "" for t in c.iter(N + "t"))
            elif v is None:
                continue
            else:
                value = words[int(v.text)] if kind == "s" else v.text
            cells[re.sub(r"\d", "", c.get("r"))] = value
        rows.append(cells)
    head = rows[0]
    return [{head[k]: v for k, v in r.items() if k in head} for r in rows[1:]]


def school_year(y):
    return f"{int(y) - 1}-{y[2:]}"


years = ("2023", "2024", "2025", "2026")
found = []
for row in table("State Total Comparison"):
    if row["School Year"] in years:
        found.append(("ok", school_year(row["School Year"]), row["Current Year Enrollment"]))
for row in table("District Enrollment"):
    if row["School Year"] in years and row["District Code"] in places:
        found.append((places[row["District Code"]], school_year(row["School Year"]), row["Total"]))

with open("figures.csv", "w", newline="") as out:
    w = csv.writer(out, lineterminator="\n")
    w.writerow("place,measure,category,period_type,period,value,status,through,doc".split(","))
    for place, period, value in sorted(found):
        w.writerow([place, "students", "", "school_year", period, value, "final", "", "enrollment"])
