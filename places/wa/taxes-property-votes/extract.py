"""Makes figures.csv from the Department of Revenue's yearly lists of every property tax levy. Standard library only.

A levy counts as approved by voters only when the law asks for a vote on it, or when its own line says that it is an increase
voters approved. Counties enter many such increases inside a regular levy, so every sum for voters is a minimum.
The state's list of codes: https://dor.wa.gov/sites/default/files/2022-02/LevyDetailExplan.pdf, page 3."""
import csv, hashlib, os, re, sys, time, urllib.request, zipfile
import xml.etree.ElementTree as ET
from collections import Counter

HERE = os.path.dirname(os.path.abspath(__file__))
SITE, NS = "https://dor.wa.gov/sites/default/files/", "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
LEVIES = {
    2015: ("2022-02/All_County_Levy_Detail_2015.xlsx", "c4f59704f106113196970e280a589dec42d565ebee40c85c028da668393d3bf8"),
    2016: ("2022-02/All_County_Levy_Detail_2016.xlsx", "921655e5c88475536a5d27e0de881c62fb17c14f168509b06c8118357c393096"),
    2017: ("2022-02/All_County_Levy_Detail_2017.xlsx", "aabbdee9c747fa252c0dc6acb010180ace98e3e686227770055c0773f440389e"),
    2018: ("2022-02/All_County_Levy_Detail_2018.xlsx", "15553e6d72b95269345b82812aca3c5a45e090b18cadb49c88afaf22823a2b14"),
    2019: ("2022-02/All_County_Levy_Detail_2019.xlsx", "1346955d46361ac33d0633638155a67fc664ab14ef1cd973b45e9da8ecb36756"),
    2020: ("2022-02/All_County_Levy_Detail_2020.xlsx", "343f4f0bbd5f97a35c9a1a2148df0b65357bfcd7ae4bba43ef8714ce3572be06"),
    2021: ("2022-04/All_County_Levy_Detail_2021.xlsx", "76ad102290853d56b7c86b358fab71a5a2f912d454fa964276cd127ed4442e7b"),
    2022: ("2022-10/All_County_Levy_Detail_2022.xlsx", "8a96d79043e0000fa047f12a936bc2bbd442d4685697a58c7afd7fcef07aee0d"),
    2023: ("2023-10/All_County_Levy_Detail_2023.xlsx", "606223443ed7fad056fca4a283cdc473a1a79c0e8acf7ad2a84dcc197f94116e"),
    2024: ("2025-02/All_County_Levy_Detail_2024.xlsx", "5be5d7d90ac688cf18a67fa8a40a0d0987c19ac1099c4b3d9a1aec40cee1f850"),
    2025: ("2025-10/All_County_Levy_Detail_2025.xlsx", "893d2f6f3c347fb85e62372c643c5e1941a03b9cfa2c3677242bdd051f36544f"),
}
VALUES = {2015: ("2022-03/Table_22_5.xlsx", "57837cd07edc9e4de40bd0f56f500b416f7eeba9027694d49e391d732f384cd3"),
          2025: ("2025-10/Table_22_2025.xlsx", "feca2a59ab17f30bd7fc90dcf6f9276ae8d567ed276b04352e6aaa0a5d044b1d")}
RELIEF = {2015: ("2022-03/Table_18_5.xlsx", "3cee7a8b4a72dd4b69e7aa4a245f449cc8cd2c4b1769d5c3d06577a080a52fac"),
          2025: ("2025-10/Table_18_2025.xlsx", "82fbf37bdefdc3af9ea90df989bb40796e623fa5f16973682c4ea747e7c8f329")}
COUNTIES = ("Adams Asotin Benton Chelan Clallam Clark Columbia Cowlitz Douglas Ferry Franklin Garfield Grant Grays-Harbor Island Jefferson King Kitsap Kittitas Klickitat Lewis Lincoln Mason Okanogan "
            "Pacific Pend-Oreille Pierce San-Juan Skagit Skamania Snohomish Spokane Stevens Thurston Wahkiakum Walla-Walla Whatcom Whitman Yakima").lower().split()
# Six lines at the end of these two files are left over from an older one.
STALE = {2016: (6, "390900280"), 2017: (6, "390900280")}

SCHOOL, BONDS, AMBULANCE, TRANSIT, LIFTS, STATE, OTHER = (
    "Local school levies and bonds", "Bonds of other local governments", "Ambulance levies", "Sound Transit",
    "Other increases voters approved, billed on their own line", "State school tax", "Other local levies")
LIFT = re.compile(r"lid ?lift|led lift|temp lid|no senior|sr\.? exempt", re.I)
# King County's voters approved it on April 25, 2023, for 2024 to 2032. Its line doesn't say so. The county assessor's list does.
CRISIS = "170100007"
# Parks and recreation (RCW 36.69.145), mosquito control and affordable housing (RCW 84.52.105). The state's list marks them with a V.
VOTED = ("13", "18", "21")
CITY, FIRE = "03", ("07", "28", "12")


class Changed(Exception):
    """The files don't say what they said when these rules were made."""


def approved_by(code, name, share=1.0):
    """Who approved a levy, by the state's code and the line's own name. `share` is how much of the city's value it is charged on."""
    kind, levy_type = code[2:4], code[7]
    if kind == "00":
        return STATE
    if kind == "04":
        return SCHOOL
    if levy_type in "346":
        return BONDS
    if kind == "12":
        return AMBULANCE
    if kind == "30":
        return TRANSIT
    # An extra levy above the limits, for one to six years: RCW 84.52.052 and 84.52.130. The state calls it "Local Special".
    if levy_type in "17" or kind in VOTED or code == CRISIS:
        return LIFTS
    # 00 at the end is the regular levy, whatever it is called. Bellevue's whole tax has the name "Bellevue temp lid lift".
    # A line on 1% of a city is no increase. It is what homes pay that are exempt from one.
    if LIFT.search(name) and code[7:] != "00" and share >= .5:
        return LIFTS
    return OTHER


def sort(rows):
    """[(who approved it, line)] for all lines of one year. Stops at what can't be."""
    most = Counter()
    for code, _, value, *_ in rows:
        if code[2:4] == CITY:
            most[code[:7]] = max(most[code[:7]], value)
    out = [(approved_by(row[0], row[1], row[2] / most[row[0][:7]] if most[row[0][:7]] else 1.0), row) for row in rows]
    # An increase raises something. Bellevue had nothing but an "increase" for eight years, and that was its whole tax.
    regular = {code[:7] for who, (code, _, _, levy, *_) in out if who == OTHER and code[7:] == "00" and levy}
    for who, (code, name, _, levy, *_) in out:
        if who == LIFTS and code[2:4] == CITY and code[7] not in "17" and levy and code[:7] not in regular:
            raise Changed(f"{name} ({code}) counts as an increase, and the city has no regular levy beside it")
    return out


def fetch(path, sha256):
    """One file at a time, to be gentle with the site. LEVY_FILES can name a folder that has them."""
    saved = os.path.join(os.environ.get("LEVY_FILES", ""), os.path.basename(path))
    if os.environ.get("LEVY_FILES") and os.path.exists(saved):
        body = open(saved, "rb").read()
    else:
        with urllib.request.urlopen(urllib.request.Request(SITE + path, headers={"User-Agent": "civic-data-client/1.0"}), timeout=60) as answer:
            body = answer.read()
        time.sleep(.3)
    if hashlib.sha256(body).hexdigest() != sha256:
        raise Changed(f"{path} isn't the file that these rules were made for")
    return body


def sheets(body):
    """Each sheet as a list of rows, and each row as a list of cells: numbers, words or None."""
    import io
    book = zipfile.ZipFile(io.BytesIO(body))
    shared = ["".join(t.text or "" for t in s.iter(NS + "t")) for s in ET.fromstring(book.read("xl/sharedStrings.xml"))]
    targets = {r.get("Id"): r.get("Target") for r in ET.fromstring(book.read("xl/_rels/workbook.xml.rels"))}
    out = []
    for sheet in ET.fromstring(book.read("xl/workbook.xml")).iter(NS + "sheet"):
        path = targets[sheet.get("{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id")]
        rows = []
        for row in ET.fromstring(book.read("xl/" + path.lstrip("/").replace("xl/", ""))).iter(NS + "row"):
            cells = []
            for cell in row.findall(NS + "c"):
                at = 0
                for letter in re.match("[A-Z]+", cell.get("r")).group():
                    at = at * 26 + ord(letter) - 64
                cells += [None] * (at - len(cells))
                value = cell.find(NS + "v")
                if value is not None and value.text is not None:
                    cells[at - 1] = shared[int(value.text)] if cell.get("t") == "s" else value.text if cell.get("t") in ("str", "e") else float(value.text)
            rows.append(cells)
        out.append(rows)
    return out


def levies(body, year):
    rows, out = sheets(body)[0], []
    for column, words in {2: "ASSESSED VALUE", 4: "DISTRICT LEVY", 5: "HIGHEST PRIOR", 6: "NEW CONSTRUCTION", 7: "LEVY RATE", 15: "PERCENT INCREASE"}.items():
        heading = " ".join(" ".join(str(r[column]) for r in rows[:10] if len(r) > column and r[column] is not None).upper().split())
        if words not in heading:
            raise Changed(f"{year}: column {column} should be {words}, not {heading}")
    for row in rows:
        if not row or row[0] is None:
            continue
        code = f"{int(row[0]):09d}" if isinstance(row[0], float) else str(row[0]).strip()
        if re.fullmatch(r"\d{9}", code):
            cells = [c if isinstance(c, float) else 0.0 for c in (row + [None] * 16)[:16]]
            out.append((code, re.sub(r"\s+", " ", str(row[1])).strip(), cells[2], cells[4], cells[5], cells[6], cells[7], cells[15]))
    if year in STALE:
        count, first = STALE[year]
        if out[-count][0] != first:
            raise Changed(f"{year}: the leftover lines changed")
        out = out[:-count]
    return out


def last_numbers(rows, label):
    found = [n for row in rows if any(isinstance(c, str) and c.strip().upper() == label for c in row) and (n := [c for c in row if isinstance(c, float)])]
    if len(found) != 1:
        raise Changed(f"expected one row {label}, found {len(found)}")
    return found[0]


def property_values(book, year):
    """What houses and other real property are worth. The two editions lay out the same table differently."""
    if year == 2015:
        first, second = last_numbers(book[0], "STATE TOTAL"), last_numbers(book[1], "STATE TOTAL")
        houses, apartments, factories, commercial, total = first[1], first[3], first[5], second[1], second[7]
    else:
        homes, business, whole = last_numbers(book[0], "TOTAL"), last_numbers(book[1], "TOTAL"), last_numbers(book[3], "STATE TOTAL")
        houses, apartments, factories, commercial, total = homes[1], homes[4], business[1], business[4], whole[1]
    named = {"Houses": houses, "Apartments": apartments, "Stores, offices and other commercial property": commercial, "Factories": factories}
    return {**named, "Farms, land and other property": total - sum(named.values()), "": total}


def main(out=os.path.join(HERE, "figures.csv")):
    figures = {}

    def add(place, measure, category, year, value):
        if value:
            figures[place, measure, category, str(year)] = round(value, 2)

    for year, file in LEVIES.items():
        approved, room, lifted = Counter(), Counter(), 0.0
        for who, (code, name, _, levy, highest, building, rate, limit) in sort(levies(fetch(*file), year)):
            for area in ("wa", f"wa/{COUNTIES[int(code[:2]) - 1]}-county"):
                approved[area, who] += levy
                approved[area, ""] += levy
            if code[2:4] in FIRE and code[7] in "08" and .0101 < limit < .5:
                lifted += levy
            # A line for exempt homes repeats the whole city's earlier levy, so the limit would count twice.
            if who == OTHER and highest and rate and not (code[7:] != "00" and LIFT.search(name)):
                room["The yearly 1%"] += highest * min(max(limit, 0), .01)
                room["New construction"] += building * rate / 1000
        for (area, who), amount in approved.items():
            add(area, "property_tax_by_approval", who, year, amount)
        add("wa", "fire_tax_above_limit", "", year, lifted)
        for cause, amount in room.items() if year > min(LEVIES) else ():
            add("wa", "property_tax_growth_room", cause, year, amount)
    for year in VALUES:
        for use, amount in property_values(sheets(fetch(*VALUES[year])), year).items():
            add("wa", "real_property_value", use, year, amount)
        relief = last_numbers(sheets(fetch(*RELIEF[year]))[0], "TOTAL")
        add("wa", "senior_relief_households", "", year, relief[0])
        add("wa", "senior_relief_saved", "", year, round(relief[-1]))
    with open(out, "w", newline="", encoding="utf-8") as stream:
        table = csv.writer(stream, lineterminator="\n")
        table.writerow("place,measure,category,period_type,period,value,status,through,doc".split(","))
        for (place, measure, category, year), value in sorted(figures.items()):
            table.writerow([place, measure, category, "tax_year", year, value, "final", "", ""])
    print(f"{len(figures):,} figures")


if __name__ == "__main__":
    main(*sys.argv[1:])
