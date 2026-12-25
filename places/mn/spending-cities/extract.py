"""Makes figures.csv and notes.json from the State Auditor's 2023 city finance data.

Run inside this folder with: python3 -I extract.py
Which GovEntityID is which city is in proof.json, under "replay".
"""
import csv, io, json, re, urllib.request, zipfile
from decimal import Decimal
import xml.etree.ElementTree as ET

URL = "https://www.osa.state.mn.us/media/x30lkoud/cired_23_data.xlsx"
NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
RELS = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"
# The State Auditor's report prints another total revenue for these two than the data file does.
NO_REVENUE = {"780", "930"}                          # Sargeant, Wilton
NOT_VERIFIED = {"Belview", "Clearbrook", "Kasson"}   # starred in the report
BONDS = ["GenObligation", "GenObTaxIncr", "RevenueTaxIncr", "SpecAssessment", "GenObRevenue", "Revenue", "Other"]

request = urllib.request.Request(URL, headers={"User-Agent": "civic-data-client/1.0"})
book = zipfile.ZipFile(io.BytesIO(urllib.request.urlopen(request, timeout=120).read()))
strings = ["".join(t.text or "" for t in s.iter(NS + "t")) for s in ET.fromstring(book.read("xl/sharedStrings.xml"))]
targets = {r.get("Id"): r.get("Target") for r in ET.fromstring(book.read("xl/_rels/workbook.xml.rels"))}
paths = {s.get("name"): "xl/" + targets[s.get(RELS)].lstrip("/").removeprefix("xl/")
         for s in ET.fromstring(book.read("xl/workbook.xml")).iter(NS + "sheet")}


def sheet(name):
    rows = []
    for row in ET.fromstring(book.read(paths[name])).iter(NS + "row"):
        cells = {}
        for c in row:
            v = c.find(NS + "v")
            v = "" if v is None else v.text
            cells[re.sub(r"\d", "", c.get("r"))] = strings[int(v)] if c.get("t") == "s" else v
        rows.append(cells)
    head = rows[0]
    out = [{head[k]: v for k, v in r.items() if k in head} for r in rows[1:]]
    return {r["GovEntityID"]: r for r in out if r.get("GovEntityID", "").isdigit() and r.get("FinancialYear") == "2023"}


def total(row, columns):
    return sum(Decimal(row.get(c) or "0") for c in columns)


places = json.load(open("proof.json", encoding="utf-8"))["replay"][0]["places"]
funds, debt = sheet("Governmental Funds"), sheet("Debt")

figures, notes = [], []
for gov, place in sorted(places.items(), key=lambda p: p[1]):
    f, d = funds[gov], debt[gov]
    books = {"Cash": "cash", "GAAP": "accrual"}[f["GAAPInd"]]
    starred = f["Entity Name"] in NOT_VERIFIED
    values = {
        "spending_" + books: Decimal(f["Total Expenditures"]),
        "bonds": total(d, BONDS),
        "other_debt": total(d, ["OLTBegin", "OLTAdjustment", "OLTIssued"]) - total(d, ["OLTPaid"]),
    }
    if gov not in NO_REVENUE:
        values["revenue_" + books] = Decimal(f["Total Revenues"])
    for measure, value in sorted(values.items()):
        figures.append([place, measure, "", "calendar_year", "2023", f"{value:f}",
                        "provisional" if starred else "final", "", "data-2023"])
        about = {"place": place, "measure": measure, "category": "", "period": "2023"}
        if starred:
            notes.append({**about, "kind": "other", "note": "The State Auditor says this city's data could not be fully verified."})
        elif value < 0:
            notes.append({**about, "kind": "as_filed", "note": "Below zero in the State Auditor's data and report, and kept as printed."})

with open("figures.csv", "w", newline="", encoding="utf-8") as out:
    w = csv.writer(out, lineterminator="\n")
    w.writerow("place,measure,category,period_type,period,value,status,through,doc".split(","))
    w.writerows(figures)
with open("notes.json", "w", encoding="utf-8") as out:
    json.dump(notes, out, indent=1)
    out.write("\n")
