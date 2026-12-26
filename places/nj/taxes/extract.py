"""Makes figures.csv again from the Division of Taxation's county Abstract of Ratables spreadsheets.

Reads the addresses, fingerprints and district codes from proof.json. Downloads into memory only.
"""
import csv, hashlib, io, json, re, urllib.request, zipfile
from decimal import Decimal
from pathlib import Path
from xml.etree import ElementTree

HERE = Path(__file__).resolve().parent
RATES = {"": "CC", "County": "BS", "County library": "BT", "County health service": "BU", "County open space": "BV",
         "Schools: district school tax": "BW", "Schools: regional, consolidated and joint": "BX", "Schools: local school tax": "BY",
         "Town: local purpose": "BZ", "Town: open space": "CA", "Town: library": "CB"}
# X is V without the state aid that pays a part of the county tax in Newark and Secaucus. The state's total levy has X in it.
COUNTY = {"County tax": "X", "County library tax": "Y", "County health service tax": "Z", "County open space tax": "AA"}
NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"


def sheet(data):
    """{row number: {column letters: text}} of the first sheet."""
    book = zipfile.ZipFile(io.BytesIO(data))
    words = ["".join(t.text or "" for t in si.iter(NS + "t")) for si in ElementTree.fromstring(book.read("xl/sharedStrings.xml"))]
    rows = {}
    for row in ElementTree.fromstring(book.read("xl/worksheets/sheet1.xml")).iter(NS + "row"):
        cells = rows[int(row.get("r"))] = {}
        for c in row.iter(NS + "c"):
            v = c.find(NS + "v")
            if v is not None and v.text is not None:
                cells[re.match("[A-Z]+", c.get("r"))[0]] = words[int(v.text)] if c.get("t") == "s" else v.text
    return rows


def number(text, places):
    said = Decimal(text).quantize(Decimal(1).scaleb(-places))
    return str(said if said else abs(said))


def adds_up(row):
    """Is the total levy (AH) what the county, the schools and the towns charge together?"""
    parts = [*COUNTY.values(), "AB", "AC", "AD", "AE", "AF", "AG"]
    return abs(sum(Decimal(row.get(c, "0")) for c in parts) - Decimal(row["AH"])) <= 1


def main():
    proof = json.loads((HERE / "proof.json").read_text(encoding="utf-8"))
    documents = {d["id"]: d for d in proof["documents"]}
    out = []
    for spec in proof["replay"]:
        doc = documents[spec["doc"]]
        with urllib.request.urlopen(doc["url"], timeout=120) as answer:
            data = answer.read()
        if hashlib.sha256(data).hexdigest() != doc["sha256"]:
            raise SystemExit(f"{doc['url']} has changed since it was read")
        county, year = doc["id"].rsplit("-", 1)
        rows = sheet(data)
        districts = [n for n, r in sorted(rows.items()) if re.fullmatch(r"\d{4}", r.get("A", "").strip())]
        total = next(n for n in sorted(rows) if n > districts[-1] and "AH" in rows[n])

        def add(place, measure, category, value):
            out.append([place, measure, category, "tax_year", year, value, "final", "", doc["id"]])

        for n in districts:
            r = rows[n]
            place = spec["places"][r["A"].strip()]
            for category, column in RATES.items():
                if column in r:      # A blank cell is left out.
                    add(place, "rate", category, number(r[column], 3))
            if abs(sum(Decimal(r.get(c, "0")) for k, c in RATES.items() if k) - Decimal(r["CC"])) > Decimal("0.005"):
                raise SystemExit(f"{place} {year}: the parts don't make the general rate")
            add(place, "levy", "", number(r["AH"], 2))
        for column in ["AH", *COUNTY.values()]:
            if abs(sum(Decimal(rows[n].get(column, "0")) for n in districts) - Decimal(rows[total].get(column, "0"))) > 1:
                raise SystemExit(f"{county} {year} column {column}: the towns don't make the county total")
        if not adds_up(rows[total]):
            raise SystemExit(f"{county} {year}: the county's part and the towns' and schools' don't make the total levy")
        place = f"nj/{county}-county"
        add(place, "county_billed", "", number(rows[total]["AH"], 2))
        for category, column in COUNTY.items():
            if column in rows[total]:
                add(place, "county_levy", category, number(rows[total][column], 2))
    with (HERE / "figures.csv").open("w", encoding="utf-8", newline="") as stream:
        writer = csv.writer(stream, lineterminator="\n")
        writer.writerow("place,measure,category,period_type,period,value,status,through,doc".split(","))
        writer.writerows(out)


if __name__ == "__main__":
    main()
