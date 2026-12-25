"""Rebuild the figures: who gets the property tax on a home in each Indiana city, town and township.

    python3 -I extract.py [folder with the downloads] [folder to write to]

The state lists the rate of every body in every tax district, fund by fund. A receipt is one tax district: the one with the most
homes of the town. "places" in proof.json says which one, by the district's name, or by county and number where a name is used twice.
"""
import csv
import json
import re
import sys
import urllib.request
import zipfile
from collections import defaultdict
from pathlib import Path
from xml.etree import ElementTree

HERE = Path(__file__).resolve().parent
CACHE = Path(sys.argv[1]) if len(sys.argv) > 1 else Path.home() / ".cache" / "civic" / "downloads" / "in-taxes-who-gets-it"
OUT = Path(sys.argv[2]) if len(sys.argv) > 2 else HERE
PROOF = json.loads((HERE / "proof.json").read_text(encoding="utf-8"))
DOC = "rates-2024"
COUNTY, TOWNSHIP, HALL, SCHOOLS, SPECIAL = "County", "Townships", "City or town", "Schools", "Special districts"
KINDS = {"1": COUNTY, "2": TOWNSHIP, "3": HALL, "4": SCHOOLS}
MARION, GENERAL = "49", "0101"
# Indianapolis charges its tax through these: sanitation, police, fire, and the consolidated city and county.
INDIANAPOLIS, CONSOLIDATED_CITY = {"0820", "0821", "0822", "0938", "0939"}, "0938"


def table():
    CACHE.mkdir(mode=0o700, parents=True, exist_ok=True)
    path = CACHE / f"{DOC}.xlsx"
    if not path.exists():
        request = urllib.request.Request(next(d["url"] for d in PROOF["documents"] if d["id"] == DOC), headers={"User-Agent": "civic-data-client/1.0"})
        with urllib.request.urlopen(request, timeout=180) as response:
            path.write_bytes(response.read())
    main = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
    with zipfile.ZipFile(path) as z:
        shared = ["".join(t.text or "" for t in item.iter(main + "t")) for item in ElementTree.fromstring(z.read("xl/sharedStrings.xml")).iter(main + "si")]
        head = None
        for _, row in ElementTree.iterparse(z.open("xl/worksheets/sheet1.xml")):
            if row.tag != main + "row":
                continue
            cells = {}
            for c in row:
                value = c.find(main + "v")
                if value is not None:
                    cells[re.match("[A-Z]+", c.get("r"))[0]] = shared[int(value.text)] if c.get("t") == "s" else value.text
            row.clear()
            if head is None:
                head = cells
            else:
                yield {name: cells.get(column, "") for column, name in head.items()}


def plain(name):
    name = re.sub(r"\bmt\b", "mount", re.sub(r"\bst\b\.?", "saint", re.sub(r"['’.]", "", name.lower())))
    return re.sub(r"[^a-z]", "", re.sub(r"\b(civil|city|town|township|twp|of|the|county|corporation|consolidated)\b", " ", name))


def inside(bodies, general, title, kind):
    """The township or the city a district is in. Another one can charge there for its fire service, without its general tax."""
    held = [b for b in bodies if b[0] == kind]
    found = [b for b in held if general[b[1]] > 0]
    if kind == "2":
        # Without a general tax, it is the one the district is named for.
        return found or (held if len(held) == 1 else [b for b in held if plain(b[2]) == plain(title)])
    if not found:
        found = [b for b in held if bodies[b] > 0 and plain(b[2]) in plain(title)]
    named = [b for b in found if plain(b[2]) in plain(title)]
    return named if len(found) > 1 and named else found


def split(county, bodies, general, title, for_township):
    ours = {b[1] for kind in "23" for b in inside(bodies, general, title, kind)}
    in_indianapolis = any(code == CONSOLIDATED_CITY for _, code, _ in bodies)
    parts = defaultdict(float)
    for (kind, code, _), rate in bodies.items():
        category = KINDS.get(kind, SPECIAL)
        if county == MARION and code in INDIANAPOLIS:
            category = HALL if in_indianapolis and not any(b[0] == "3" for b in bodies) else COUNTY
        elif kind in "23" and code not in ours:
            category = SPECIAL
        elif kind == "2" and for_township:
            category = HALL
        parts[category] += rate
    return parts


def export():
    bodies, general, titles = defaultdict(lambda: defaultdict(float)), defaultdict(lambda: defaultdict(float)), {}
    for r in table():
        district, rate = f"{r['CNTY_CD']}-{r['TAX_DIST_CD']}", float(r["CERTD_TAX_RATE_PCNT"] or 0)
        bodies[district][r["UNIT_TYPE_CD"], r["UNIT_CD"], r["UNIT_NAME"].strip()] += rate
        titles[district] = r["TAX_DIST_NAME"].strip()
        if r["FUND_CD"] == GENERAL:
            general[district][r["UNIT_CD"]] += rate
    by_name = {title: district for district, title in titles.items()}
    by_county = {(district[:2], title): district for district, title in titles.items()}
    rows = []
    for part in PROOF["replay"]:
        where = part.get("where", {})
        for key, place in part["places"].items():
            if "CNTY_CD" in where:
                district = f"{where['CNTY_CD']}-{key}"
            elif "TAX_DIST_CD" in where:
                district = f"{key}-{where['TAX_DIST_CD']}"
            else:
                district = by_county[key, where["TAX_DIST_NAME"]] if where else by_name[key]
            for category, rate in split(district[:2], bodies[district], general[district], titles[district], "township" in place).items():
                if rate > 0.00005 or category == HALL:          # A printed zero is a number, too.
                    rows.append([place, "rate", category, "tax_year", 2024, f"{rate:.4f}".rstrip("0").rstrip("."), "final", "", DOC])
    with (OUT / "figures.csv").open("w", encoding="utf-8", newline="") as f:
        writer = csv.writer(f, lineterminator="\n")
        writer.writerow("place,measure,category,period_type,period,value,status,through,doc".split(","))
        writer.writerows(sorted(rows))
    return rows


if __name__ == "__main__":
    print(len({row[0] for row in export()}), "places")
