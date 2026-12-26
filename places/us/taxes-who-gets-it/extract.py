"""Rebuild the figures: how each state's own table divides property tax among the bodies that charge it.

    python3 extract.py [folder with the downloads] [folder to write to]

Three states only publish PDFs, so this needs pdftotext. A row is kept only when its parts add up to the total its state prints.
"""
import csv
import gzip
import hashlib
import html
import io
import json
import os
import re
import struct
import subprocess
import sys
import unicodedata
import urllib.parse
import urllib.request
import zipfile
from collections import Counter, defaultdict
from pathlib import Path
from xml.etree import ElementTree

HERE = Path(__file__).resolve().parent
REGISTRY = HERE.parents[2] / "registry"
KEPT = Path(os.environ.get("CIVIC_CACHE") or Path.home() / ".cache" / "civic")
CACHE = Path(sys.argv[1]) if len(sys.argv) > 1 else KEPT / "downloads" / HERE.name
OUT = Path(sys.argv[2]) if len(sys.argv) > 2 else HERE
HEADER = "place,measure,category,period_type,period,value,status,through,doc".split(",")
HALL_SCHOOLS = "City or town, which runs the schools"
SCHOOLS, COLLEGE, COUNTY, HALL, TOWNSHIP, SPECIAL, STATE = (
    "Schools", "Community college", "County", "City or town", "Townships", "Special districts", "State")
COUNTY_AND = "County, with fire and water districts"
SPECIAL_TIF = "Special districts and city development areas"
SPECIAL_AND = "Special districts, and county taxes for some areas"
IL = "https://tax.illinois.gov/content/dam/soi/en/web/taxarchive/research/statistics/local-government/property-tax/property-tax-statistics/2025/"
TX = "https://comptroller.texas.gov/taxes/property-tax/docs/"
DOCS = {
    "nj": "https://www.nj.gov/dca/dlgs/resources/Property_Tax/25_data/25taxes.xls",
    "ny-towns": "https://www.osc.ny.gov/files/local-government/data/excel/2026-local-governments.xlsx",
    "il-cities": IL + "y2025tbl10.xlsx",
    "il-counties": IL + "y2025tbl13.xlsx",
    "wi": "https://www.revenue.wi.gov/SLFReportscotvc/tvc25.xlsx",
    "mn": "https://www.revenue.state.mn.us/property-tax-history-data/All-PTX-Data-History-Excel",
    "nc": "https://www.ncdor.gov/2026-2027taxratesxlsx-0/open",
    "md": "https://dat.maryland.gov/media/542",
    "tn": "https://comptroller.tn.gov/office-functions/pa/tax-resources/assessment-information-for-each-county/property-tax-rates/2025/_jcr_content/content/tn_complex_datatable.apidriven.2025.json",
    "sd": "https://dor.sd.gov/media/3xhlmxbl/2024property-tax-statistical-report.pdf",
    "fl": "https://floridarevenue.com/property/Documents/2025_County_Profiles.pdf",
    "wv": "https://tax.wv.gov/Documents/PropertyTax/Classified-Assessed-Valuations-Taxes-Levied-2026.pdf",
    "or": "https://www.oregonlegislature.gov/lro/Documents/Basic%20Facts%202025.pdf",
    "ne": "https://revenue.nebraska.gov/sites/default/files/doc/pad/assessor/2025%20annrpt%20Full%20Set.pdf",
    "nd": "https://www.tax.nd.gov/sites/default/files/documents/property-tax/2025-property-tax-statistical-report.pdf",
    "ut": "https://files.tax.utah.gov/propertytax/annual-reports/2025annual.pdf",
    "nv": "https://tax.nv.gov/wp-content/uploads/2026/06/FY-2026-2027-Tax-Levied-Revised-page-iii.pdf",
    "co": "https://spl.cde.state.co.us/artemis/locserials/loc81internet/loc812025internet.pdf",
    "mt": "https://revenue.mt.gov/files/DOR-Publications/Biennial-Reports/2024-2026/biennial-report-2024-2026-complete.pdf",
    "ny-schools": "https://www.osc.ny.gov/files/local-government/data/excel/2026-school-districts.xlsx",
    "sd-counties": "https://sdproptax.info/DataLink/4/Download?filename=2025%20Recap.pdf",
}
DOCS.update({f"tx-{kind}": f"{TX}2024-{name}-rates-levies.xlsx" for kind, name in (
    ("counties", "county"), ("cities", "city"), ("schools", "school-district"), ("districts", "special-district"))})
NM_SITE = "https://www.nmdfa.state.nm.us/"
NM_LIST = NM_SITE + "local-government/budget-finance-bureau/property-taxes/certificates-of-property-tax-rates/"


def fetch(doc, url=None):
    """A document, downloaded once. An address found on a page has to stay on New Mexico's own site, also after a redirect."""
    CACHE.mkdir(mode=0o700, parents=True, exist_ok=True)
    path = CACHE / doc
    if not path.exists():
        if url and not url.startswith(NM_SITE):
            raise ValueError(f"{url} is not on {NM_SITE}")
        request = urllib.request.Request(url or DOCS[doc], headers={"User-Agent": "civic-data-client/1.0"})
        with urllib.request.urlopen(request, timeout=180) as response:
            if url and not response.geturl().startswith(NM_SITE):
                raise ValueError(f"{url} led to {response.geturl()}")
            path.write_bytes(response.read())
    return path


def money(text):
    """The number in a cell. Words such as "none" or "nan", and an empty cell, are 0."""
    try:
        value = float(re.sub(r"[$,%\s]", "", str(text or "")) or 0)
    except ValueError:
        return 0.0
    return value if abs(value) < 1e15 else 0.0


def zero(*cells):
    """Whether the state itself prints a zero. An empty cell isn't one: then nobody has said what the town charges."""
    return all(re.fullmatch(r"\s*-?0*\.?0*\s*", str(c)) and "0" in str(c) for c in cells)


def numbers(line):
    return [0.0 if n == "-" else money(n) for n in re.findall(r"(?<![\w.,])\$? ?-?\d[\d,]*(?:\.\d+)?%?|(?<=\s)-(?=\s|$)", line)]


def pages(doc, layout="-layout"):
    done = subprocess.run(["pdftotext", layout, "-enc", "UTF-8", str(fetch(doc)), "-"], check=True, capture_output=True)
    return [page.split("\n") for page in done.stdout.decode("utf-8", "replace").split("\f")]


def table(doc, title, rows=1):
    """The lines of every page with this title."""
    return [line for page in pages(doc) if any(re.search(title, line) for line in page) for line in page]


def sheet(doc, name=None, number=1, only=""):
    """Rows of a spreadsheet as {column letters: text}. `only` skips rows without a cell that says so, unread: one sheet is 400 MB."""
    main = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
    with zipfile.ZipFile(fetch(doc)) as z:
        if name:
            number = re.findall(r'<sheet [^>]*name="([^"]*)"', z.read("xl/workbook.xml").decode()).index(name) + 1
        shared = []
        if "xl/sharedStrings.xml" in z.namelist():
            for item in ElementTree.fromstring(z.read("xl/sharedStrings.xml")).iter(main + "si"):
                shared.append("".join(t.text or "" for t in item.iter(main + "t")))
        wanted = [f"<v>{only}</v>".encode()] + [f't="s"><v>{i}</v>'.encode() for i, text in enumerate(shared) if text == only]
        with z.open(f"xl/worksheets/sheet{number}.xml") as f:
            rest, seen = b"", 0
            while block := f.read(1 << 20):
                *rows, rest = (rest + block).split(b"</row>")
                for row in rows:
                    seen += 1
                    if not only or seen < 4 or any(w in row for w in wanted):
                        cells = {}
                        for column, about, value in re.findall(rb'<c r="([A-Z]+)\d+"([^>]*)>(?:<f[^>]*>[^<]*</f>|<f[^>]*/>)?<v>([^<]*)</v>', row):
                            cells[column.decode()] = shared[int(value)] if b't="s"' in about else html.unescape(value.decode())
                        yield cells


def old_sheet(doc, name):
    """Rows of one sheet of an Excel file from before 2007, as {column number: value}."""
    raw = fetch(doc).read_bytes()
    size = 1 << struct.unpack_from("<H", raw, 30)[0]
    sector = lambda n: raw[(n + 1) * size:(n + 2) * size]
    index = [n for n in struct.unpack_from("<109I", raw, 76) if n < 0xFFFFFFFA]
    more = struct.unpack_from("<I", raw, 68)[0]
    while more < 0xFFFFFFFA:
        *found, more = struct.unpack(f"<{size // 4}I", sector(more))
        index += [n for n in found if n < 0xFFFFFFFA]
    chain = [n for i in index for n in struct.unpack(f"<{size // 4}I", sector(i))]

    def stream(n):
        parts = []
        while n < 0xFFFFFFFA:
            parts.append(sector(n))
            n = chain[n]
        return b"".join(parts)

    folder = stream(struct.unpack_from("<I", raw, 48)[0])
    entry = next(folder[i:i + 128] for i in range(0, len(folder), 128)
                 if folder[i:i + struct.unpack_from("<H", folder, i + 64)[0]].decode("utf-16-le", "replace").strip("\0") == "Workbook")
    book = stream(struct.unpack_from("<I", entry, 116)[0])

    def records(at):
        while at + 4 <= len(book):
            kind, length = struct.unpack_from("<HH", book, at)
            yield kind, book[at + 4:at + 4 + length]
            at += 4 + length
            if kind == 0x0A:
                return

    strings, starts, blocks = [], {}, []
    for kind, data in records(0):
        if kind == 0x85:
            wide = data[7] & 1
            starts[data[8:8 + data[6] * (1 + wide)].decode("utf-16-le" if wide else "latin-1")] = struct.unpack_from("<I", data)[0]
        if kind == 0xFC:
            blocks = [data]
        elif kind == 0x3C and blocks and not strings:
            blocks.append(data)
        elif blocks and not strings:
            strings = shared_strings(blocks)

    def short(n):
        value = (n >> 2) - (1 << 30 if n >> 31 else 0) if n & 2 else struct.unpack("<d", struct.pack("<Q", (n & 0xFFFFFFFC) << 32))[0]
        return value / 100 if n & 1 else value

    rows = defaultdict(dict)
    for kind, data in records(starts[name]):
        if kind == 0xFD:
            r, c, _, n = struct.unpack("<HHHI", data)
            rows[r][c] = strings[n]
        elif kind == 0x203 or (kind == 0x06 and data[12:14] != b"\xff\xff"):
            r, c = struct.unpack_from("<HH", data)
            rows[r][c] = struct.unpack_from("<d", data, 6)[0]
        elif kind == 0x27E:
            r, c, _, n = struct.unpack("<HHHI", data)
            rows[r][c] = short(n)
        elif kind == 0xBD:
            r, c = struct.unpack_from("<HH", data)
            for i in range((len(data) - 6) // 6):
                rows[r][c + i] = short(struct.unpack_from("<I", data, 6 + 6 * i)[0])
    return [rows[r] for r in sorted(rows)]


def shared_strings(blocks):
    """The text table of an old Excel file. A string can run on into the next block, which then starts with its own width flag."""
    out, block, at = [], 0, 8
    for _ in range(struct.unpack_from("<I", blocks[0], 4)[0]):
        if at >= len(blocks[block]):
            block, at = block + 1, 0
        length, flag = struct.unpack_from("<HB", blocks[block], at)
        at += 3
        runs = extra = 0
        if flag & 8:
            runs = struct.unpack_from("<H", blocks[block], at)[0]
            at += 2
        if flag & 4:
            extra = struct.unpack_from("<I", blocks[block], at)[0]
            at += 4
        text = ""
        while len(text) < length:
            if at >= len(blocks[block]):
                block, at = block + 1, 1
                flag = blocks[block][0]
            width = 1 + (flag & 1)
            piece = blocks[block][at:at + width * (length - len(text))]
            text += piece.decode("utf-16-le" if width == 2 else "latin-1")
            at += len(piece)
        at += 4 * runs + extra
        while block < len(blocks) - 1 and at > len(blocks[block]):
            at -= len(blocks[block])
            block += 1
        out.append(text)
    return out


# One function for each state. Each gives: which places it is about (city, town or county), the name, its county, the year,
# the parts, and the total its state prints for them, or None when it prints none.
def new_jersey():
    for r in old_sheet("nj", "Municipal Tax Summary")[2:]:
        if r.get(2) and r.get(17):
            name = str(r[1])
            yield dict(kind="town" if re.search(r"Township$|Twp\.?$", name) else "city", name=name, county=r[2], year=2025, doc="nj",
                       measure="levied", parts={COUNTY: r[8], SCHOOLS: r[12], HALL: r[16]}, total=r[17], bill=r[30], zero=r.get(16) == 0)


def new_york():
    """The comptroller has what each town, its districts and the county charge there, and each school district's tax by town."""
    place = lambda name: re.sub("^(City|Town) of ", "", name or "")
    schools = Counter()
    for r in sheet("ny-schools"):
        # A row without a kind is a school district's own total.
        if r.get("G") in ("City", "Town"):
            schools[r["G"].lower(), plain(place(r.get("E"))), plain(r.get("F", ""))] += money(r.get("J"))
    for name, kind, own, county, districts in (("City", "city", "D", "G", ""), ("Town", "town", "D", "M", "EFKL")):
        for r in sheet("ny-towns", name=name):
            school = schools[kind, plain(place(r.get("B"))), plain(r.get("C", ""))]
            if money(r.get(own)) and money(r.get(county)) and school:
                yield dict(kind=kind, name=place(r["B"]), county=r["C"], year=2026, doc="ny-towns", measure="levied", total=None,
                           parts={HALL: money(r[own]), COUNTY: money(r[county]), SCHOOLS: school, SPECIAL: sum(money(r.get(c)) for c in districts)})


# What each column of districts in Illinois's table is for.
IL_JOBS = {"S": "fire", "T": "parks", "U": "sewers", "V": "forest preserve", "W": "airport", "X": "library", "Y": "nature", "Z": "health", "AA": "mosquito control", "AB": "hospital",
           "AC": "health", "AD": "cemeteries", "AE": "assessor", "AF": "buses and trains", "AG": "water", "AH": "water"}
# The third part of a Texas district's number says what it is: 044-201-11 is a hospital district. Its name says less: Collingsworth General
# Hospital District has "Coll" in it, and Memorial MUD is a water district. The ones without a word do several jobs, or something else.
TX_KINDS = {**dict.fromkeys("04 05 06 13 14 19 20 21 23 24 25 26 27".split(), "water"), **dict.fromkeys("07 08 12".split(), "flood control"), "10": "roads", "11": "hospitals", "15": "college",
            "18": "ports", "22": "irrigation", "33": "schools", "40": "emergency services", **dict.fromkeys("09 28 30 48 50 51 52".split(), "")}


def most_live():
    """{place: the county where most of its people live}, for places in more than one. From registry/county-shares.tsv."""
    most = {}
    with (REGISTRY / "county-shares.tsv").open(encoding="utf-8", newline="") as f:
        for r in csv.DictReader(f, delimiter="\t"):
            most[r["place"]] = max(most.get(r["place"], (0, "")), (float(r["share"]), r["county"]))
    return {place: county for place, (_, county) in most.items()}


def main_districts(state):
    """{(plain city, plain county): the numbers of the school districts with the most of its land}, from registry/main-schools.tsv."""
    with (REGISTRY / f"{state}.csv").open(encoding="utf-8", newline="") as f:
        rows = {r["id"]: r for r in csv.DictReader(f)}
    with (REGISTRY / "main-schools.tsv").open(encoding="utf-8", newline="") as f:
        main = {r["place"]: r["schools"].split("|") for r in csv.DictReader(f, delimiter="\t") if r["place"] in rows}
    most = most_live()
    number = lambda school: (re.search(r"\d+$", rows[school]["name"]) or [""])[0]
    return {(plain(rows[city]["name"]), plain(rows[county]["name"])): {number(s) for s in schools}
            for city, schools in main.items() for county in [most.get(city) or rows[city]["county"].split("|")[0]] if county in rows}


def illinois():
    # The state's own tables contradict these. Roseville's row for 2025 is Rosiclare's, and Galesburg's rate has 1.5 in it that only a special area pays.
    # The last four have a zero here, and il/taxes has $23,000 to $108,000 that they billed for the same year.
    wrong = {("Roseville", "Warren"), ("Galesburg", "Knox"), ("Big Rock", "Kane"), ("Lily Lake", "Kane"), ("Deer Park", "Lake"), ("Loves Park", "Winnebago"), ("Loves Park", "Boone")}
    cities, main = defaultdict(list), main_districts("il")
    for r in list(sheet("il-cities"))[4:]:
        if money(r.get("I")):
            name = re.sub(r"^(No|So) ", lambda m: dict(No="North ", So="South ")[m[1]], r["A"])
            cities[name, r["B"]].append(r)
    for (name, county), rows in cities.items():
        if (name, county) in wrong:
            continue
        # A city has a row for each township and school district it reaches into. Only those of its main districts count. Of several, this
        # is the one in the middle, or the lower of two.
        ours = main.get((plain(name), plain(county)))
        rows = [r for r in rows if ours and {r.get(c) for c in "NP" if r.get(c, "0") != "0"} == ours] or rows
        r = sorted(rows, key=lambda r: money(r["I"]))[(len(rows) - 1) // 2]
        # Each township has an average home of its own. When they are far apart, none of them is the city's.
        bills = [money(x.get("G")) for x in rows]
        bill = money(r.get("G")) if min(bills) and max(bills) <= 1.25 * min(bills) else None
        add = lambda *columns: sum(money(r.get(c)) for c in columns)
        # The Town of Cicero is its township, so its tax is in the township's column.
        township, hall = ((), "K") if name == "Cicero" else ("K", "L")
        boards = Counter()
        for column, job in IL_JOBS.items():
            boards[f"{SPECIAL}: {job}"] += money(r.get(column))
        yield dict(kind="city", name=name, county=county, year=2025, doc="il-cities", measure="rate", total=money(r["I"]), bill=bill, zero=zero(r.get("K" if name == "Cicero" else "L")),
                   parts={COUNTY: add("J"), TOWNSHIP: add(*township), HALL: add(hall), SCHOOLS: add("M", "O"), COLLEGE: add("Q"), **boards})
    for r in list(sheet("il-counties"))[9:]:
        if re.match(r"[<\d]", r.get("B", "")):
            part = lambda c: 0.0 if r.get(c, "").startswith("<") else money(r.get(c))
            yield dict(kind="county", name=r["A"], year=2025, doc="il-counties", measure="part", total=100,
                       parts={COUNTY: part("B"), TOWNSHIP: part("C"), HALL: part("D"), SCHOOLS: part("E"), SPECIAL: part("F")})


def wisconsin():
    towns = defaultdict(Counter)
    for r in list(sheet("wi"))[5:]:
        m = re.match(r"([TVC]) (.+?) *$", r.get("D", ""))
        if m and money(r.get("K")):
            town = towns[m[1], m[2], r["A"].strip()]
            town["blank"] += not zero(r.get("R")) and not money(r.get("R"))
            for part, column in ((SCHOOLS, "O"), (COLLEGE, "P"), (COUNTY, "Q"), (HALL, "R"), (SPECIAL_TIF, "S"), ("total", "K")):
                town[part] += money(r.get(column))
    for (letter, name, county), parts in towns.items():
        total, blank = parts.pop("total"), parts.pop("blank")
        yield dict(kind="town" if letter == "T" else "city", name=name, county=county, year=2025, doc="wi", measure="levied", parts=dict(parts), total=total, zero=not blank)


def minnesota():
    for name in ("CityTown", "County"):
        rows = sheet("mn", name=name, only="2026")
        head = next(r for r in rows if "Year" in r.values())
        columns = {title: column for column, title in head.items()}
        for r in rows:
            if r.get(columns["Year"]) != "2026":
                continue
            value = lambda title: money(r.get(columns[title]))
            # "Other local" is the tax that development areas keep, and a little on power lines. In 285 places it is more than the districts get.
            other = value("Other Local Levies Total")
            parts = {COUNTY: value("County Levies Total"), HALL: value("City/Town Levies Total"), SCHOOLS: value("School District Levies Total"),
                     SPECIAL_TIF if other else SPECIAL: value("Special Taxing District Levies Total") + other}
            row = dict(year=2026, doc="mn", measure="levied", parts=parts, total=None)
            if name == "County":
                yield dict(row, kind="county", name=r.get(columns["County"], ""))
            else:
                town = r.get(columns["City/Town"], "")
                if "(UNORG" in town:          # Land around a city that has no town of its own. Baudette's was once added to the city's.
                    continue
                yield dict(row, kind="town" if re.search(r" TOWN(SHIP)? OF$| TWP$| TOWNSHIP$", town) else "city",
                           name=re.sub(r" (TOWN|CITY|TOWNSHIP) OF$| CITY$| TWP$", "", town), county=r.get(columns["Home County"]), zero=zero(r.get(columns["City/Town Levies Total"])))


def north_carolina():
    for r in list(sheet("nc", number=2))[2:]:
        if r.get("A") == r.get("C") and money(r.get("F")) and money(r.get("G")):
            yield dict(kind="city", name=r["B"], county=r["A"], year=2026, doc="nc", measure="rate", total=money(r.get("H")),
                       parts={COUNTY: money(r["F"]), HALL: money(r["G"])})


def maryland():
    """Rates on real property. Where homes have their own rate, its row says "Residential", "Non Commercial", or "H" beside "N" for the others."""
    county = None
    for line in (line for page in pages("md") for line in page):
        m = re.match(r"^ *([A-Z][A-Za-z'. ]+?(?: \d [A-Za-z ]+?)?(?: - [A-Za-z ]+?)?) {2,}(?:\d+%|N/A) +([\d.]+(?: +[\d.]+){8}) *$", line)
        if not m:
            continue
        name, (own, countywide, state, *_) = re.sub(r" - (Residential|Non Commercial)$| H$", "", m[1]), numbers(m[2])
        if name == "Baltimore City":
            yield dict(kind="city", name=name, county="", year=2026, doc="md", measure="rate", parts={STATE: state, HALL_SCHOOLS: countywide}, total=None)
        elif not own and re.search(r" County$|^Worcester$", name):
            county = name
        elif county and not re.search(r" - | N$", name):
            yield dict(kind="city", name=name, county=county, year=2026, doc="md", measure="rate", parts={STATE: state, COUNTY: countywide, HALL: own}, total=None)


def tennessee():
    """A city that is only partly in a special school district has two rates, so it stays out."""
    short = {"RED BOILING SPG": "RED BOILING SPRINGS", "TENN RIDGE": "TENNESSEE RIDGE"}
    cities = defaultdict(list)
    for r in json.loads(fetch("tn").read_text(encoding="utf-8"))["data"]:
        if r["City"]:
            cities[short.get(r["City"], r["City"]), r["County"]].append(r)
    for (name, county), (r, *others) in cities.items():
        if others:
            continue
        rate = lambda column: money(r.get(column))
        row = dict(kind="city", name=name, year=2025, doc="tn", measure="rate", total=rate("Total"))
        if name == "NASHVILLE":
            # One government. This is the rate in its Urban Services District: the general rate and the extra for city services.
            yield dict(row, county="", parts={HALL_SCHOOLS: rate("CountyRate") + rate("CityRate")})
        elif rate("CityRate"):
            yield dict(row, county=county, parts={COUNTY: rate("CountyRate"), HALL: rate("CityRate"), SCHOOLS: rate("SpecialSchoolDistrictRate")})


def south_dakota():
    """Towns are in the yearly report. The counties' newer amounts are in the state's own property tax portal."""
    for line in table("sd", r"MUNICIPALITIES - VALUATIONS, LEVIES, AND TAXES - 2023 PAY 2024"):
        m = re.match(r"^ *([A-Z][A-Za-z'. ]+?) {2,}([A-Z][A-Za-z ]+?) +\d+-\d+ +(?:[\d,]+|\*) +([\d,]+) +(.*)$", line)
        rates = numbers(m[4]) if m else []
        if len(rates) == 9:
            yield dict(kind="city", name=m[1], county=m[2], year=2023, doc="sd", measure="rate", total=rates[6] / 10, size=money(m[3]),
                       parts={HALL: rates[0] / 10, COUNTY_AND: rates[1] / 10, SCHOOLS: rates[3] / 10})
    counties, name = defaultdict(Counter), None
    for page in pages("sd-counties"):
        for line in page:
            m = re.search(r"2025 Recap Information - Taxes Payable 2026 +County: *(.+?) *$", line)
            name = m[1] if m else name
            m = re.match(r"^ *(TOTAL TAXES - COUNTY PURPOSE|TOTAL OF TOWNSHIPS|TOTAL OF CITIES|TOTAL OF SCHOOLS|TOTAL TAXES IN COUNTY|Subtotal)(?: .*\$([\d,]+))? *$", line)
            if m:
                counties[name][m[1]] = money(m[2])
    for name, a in counties.items():
        # The last subtotal is the one of "Other Entities": water, fire, ambulance and sewer districts and development areas.
        yield dict(kind="county", name=name, year=2025, doc="sd-counties", measure="levied", total=a["TOTAL TAXES IN COUNTY"],
                   parts={COUNTY: a["TOTAL TAXES - COUNTY PURPOSE"], SCHOOLS: a["TOTAL OF SCHOOLS"], HALL: a["TOTAL OF CITIES"],
                          TOWNSHIP: a["TOTAL OF TOWNSHIPS"], SPECIAL: a["Subtotal"]})


def new_mexico():
    """The rate on homes where most of a town's home value is. Business property has its own, higher rate.

    Flood, conservancy, soil and water districts reach only part of a town. In 2021 the state printed them under its grand total, "where
    applicable". The 2026 grand total adds them all up, so the total here is the one the state prints just before them."""
    listing = fetch("nm-list", NM_LIST).read_text(encoding="utf-8", errors="replace")
    for url in sorted(set(re.findall(r'href="([^"]*/(?:certificate_TY2026_([A-Za-z-]+)|([A-Za-z-]+)_County_TY2026_Certificate_updated)\.xlsx)"', listing))):
        county = url[1] or url[2]
        doc = "nm-" + county.lower()
        NM[doc] = urllib.parse.urljoin(NM_LIST, url[0])
        fetch(doc, NM[doc])
        rows, best = {r["A"].strip(): r for r in sheet(doc) if r.get("A", "").strip()}, {}
        if "Tax Year 2026" not in rows:
            raise ValueError(f"{NM[doc]} is not for 2026")
        for c, area in rows["Tax District"].items():
            if c != "A" and re.search(r"\bIN\b.* R$", area.strip()):
                rate = lambda title: money(rows[title].get(c))
                parts = {STATE: rate("Total State"), COUNTY: rate("Total County"), HALL: rate("Total Municipal"), SCHOOLS: rate("Total School District"),
                         COLLEGE: rate("Total Higher Education"), SPECIAL: rate("Total Hospital")}
                name, value = rows["Municipality"][c], rate("Taxable Value")
                if name not in best or value > best[name][0]:
                    best[name] = value, parts, rate("Grand Total State, County, Municipal, Public School, College, Hospital"), zero(rows["Total Municipal"].get(c))
        for name, (_, parts, total, none) in best.items():
            yield dict(kind="city", name=name, county=county.replace("-", " "), year=2026, doc=doc, measure="rate",
                       parts={k: v / 10 for k, v in parts.items()}, total=total / 10, zero=none)


def texas():
    # The state's own files for 2023 and 2025, or two rates in the same row, contradict one line of each of these for 2024.
    wrong = {"Delta", "Fort Bend", "Hockley", "Lampasas", "Mason", "Palo Pinto", "Polk", "Sabine", "Starr", "Van Zandt", "Zavala"}
    counties = defaultdict(Counter)
    for doc, part in (("tx-counties", COUNTY), ("tx-cities", HALL), ("tx-schools", SCHOOLS), ("tx-districts", SPECIAL)):
        rows = [r for r in sheet(doc)]
        head = next(i for i, r in enumerate(rows) if r.get("A") == "CAD ID")
        levy = [c for c, v in rows[head].items() if v.upper().endswith("LEVY")][-1]
        for r in rows[head + 1:]:
            if r.get("D"):
                kind = part
                if part == SPECIAL:
                    code = r["E"].split("-")[2]
                    if code not in TX_KINDS:
                        raise SystemExit(f"Texas has a kind of district that has no word here: {code}, such as {r['F']}")
                    kind = COLLEGE if TX_KINDS[code] == "college" else f"{SPECIAL}: {TX_KINDS[code]}" if TX_KINDS[code] else SPECIAL
                counties[re.sub(" County$", "", r["D"])][kind] += money(r.get(levy))
    for name, parts in counties.items():
        if name in wrong:
            continue
        # The county, city and district files say "Working" in every year.
        yield dict(kind="county", name=name, year=2024, doc="tx-counties", measure="levied", parts=dict(parts), total=None, status="provisional")


def florida():
    """Each amount stands to the right of its label. The size of the page and the place of the table differ from county to county."""
    done = subprocess.run(["pdftotext", "-bbox", str(fetch("fl")), "-"], check=True, capture_output=True).stdout.decode("utf-8", "replace")
    for page in done.split("<page ")[1:]:
        scale = 792 / float(re.match(r'width="([\d.]+)"', page)[1])
        words = [(float(x) * scale, float(y) * scale, t) for x, y, t in re.findall(r'xMin="([\d.]+)" yMin="([\d.]+)"[^>]*>([^<]*)<', page)]
        title = re.search(r"([A-Z][A-Za-z.\- ]+?) County Property Tax Overview \(2025\)", " ".join(t for _, y, t in sorted(words, key=lambda w: (round(w[1]), w[0])) if y < 60))
        amounts = []
        for label in ("County", "School", "Municipal", "Other", "Total"):
            for x, y, t in words:
                if t == label and any(a == "Ad" and 0 < x2 - x < 20 and abs(y2 - y) < 1 for x2, y2, a in words):
                    beside = [(abs(y2 - y), a) for x2, y2, a in words if a.startswith("$") and x < x2 < x + 120 and abs(y2 - y) < 6]
                    amounts += [min(beside)[1]] if beside else []
        if title and len(amounts) == 5:
            county, school, city, other, total = map(money, amounts)
            yield dict(kind="county", name=title[1], year=2025, doc="fl", measure="levied", total=total,
                       parts={COUNTY: county, SCHOOLS: school, HALL: city, SPECIAL_AND: other})


def west_virginia():
    purpose, counties = None, defaultdict(dict)
    for line in table("wv", r"DISTRIBUTION BY PURPOSE +2026-2027|^ +DISTRIBUTION BY PURPOSE *$"):
        m = re.match(r"^[ ']+(STATE|COUNTY|SCHOOL|MUNICIPAL|ALL) PURPOSES *$", line)
        purpose = {"STATE": STATE, "COUNTY": COUNTY, "SCHOOL": SCHOOLS, "MUNICIPAL": HALL, "ALL": "total"}[m[1]] if m else purpose
        m = re.match(r"^[ .]*([A-Z][A-Zc ]+?) {2,}(\d.*)$", line)
        if m and purpose and "TOTAL" not in m[1]:
            counties[m[1].upper()][purpose] = numbers(m[2])[-1]
    for name, parts in counties.items():
        yield dict(kind="county", name=name, year=2026, doc="wv", measure="levied", total=parts.pop("total", None) or -1, parts=parts)


def oregon():
    for line in table("or", r"Tax Imposed by County and District Type, FY 2023-24"):
        m = re.match(r"^ {0,4}([A-Z][A-Za-z ]+?) +(\d.*)$", line)
        n = numbers(re.sub(r"\(?-?\d+\.\d%\)?|N/A", "", m[2])) if m else []
        if len(n) == 7:
            yield dict(kind="county", name=m[1], year=2023, doc="or", measure="levied", total=n[6],
                       parts={COUNTY: n[0], HALL: n[1], SCHOOLS: n[3], COLLEGE: n[4], SPECIAL_TIF: n[2] + n[5]})


def nebraska():
    for line in table("ne", r"^ +Table 9 2025 Property Taxes Levied by Local Governments"):
        m = re.match(r"^ ?\d{1,2} ([A-Z ]+?) {2,}(.*)$", line)
        n = numbers(m[2]) if m else []
        if len(n) == 10:
            yield dict(kind="county", name=m[1], year=2025, doc="ne", measure="levied", total=n[9],
                       parts={COUNTY: n[0], HALL: n[1], TOWNSHIP: n[2], SPECIAL: n[3] + n[4] + n[5], SCHOOLS: n[6] + n[7], COLLEGE: n[8]})


def north_dakota():
    counties = defaultdict(list)
    for line in table("nd", r"TABLE 3 \([123] of 3\)"):
        m = re.match(r"^([A-Z][A-Z .]+?) *\*? {2,}(.*)$", line)
        if m:
            counties[m[1]].append(numbers(m[2]))
    for name, rows in counties.items():
        if [len(r) for r in rows] == [5, 6, 5]:
            a, b, c = rows
            yield dict(kind="county", name=name, year=2025, doc="nd", measure="levied", total=c[2],
                       parts={STATE: a[0], COUNTY: a[2], TOWNSHIP: a[3], HALL: a[4], SCHOOLS: b[4], SPECIAL: a[1] + sum(b[:4]) + b[5] + c[0] + c[1]})


def utah():
    for line in table("ut", r"PROPERTY TAXES CHARGED BY ENTITY AND COUNTY FOR 2025"):
        m = re.match(r"^([A-Z][A-Z ]+?) {2,}(.*)$", line)
        n = numbers(re.sub(r"[\d.]+%", "", m[2])) if m else []
        if len(n) == 5:
            yield dict(kind="county", name=m[1], year=2025, doc="ut", measure="levied", total=n[4],
                       parts={COUNTY: n[0], SCHOOLS: n[1], HALL: n[2], SPECIAL: n[3]})


def nevada():
    """Carson City is a city and a county in one."""
    for line in table("nv", r"PROPERTY TAX REVENUE DOLLARS PROJECTED"):
        m = re.match(r"^([A-Z][A-Za-z ]+?) {2,}(.*)$", line[:178])
        n = numbers(m[2]) if m else []
        if len(n) >= 8:
            both = m[1] == "Carson City"
            yield dict(kind="city" if both else "county", name=m[1], year=2026, doc="nv", measure="levied", total=n[7],
                       parts={SCHOOLS: n[1], COUNTY: 0 if both else n[2], HALL: n[3] + n[4] + (n[2] if both else 0), SPECIAL_TIF: n[5], STATE: n[6]})


def colorado():
    """Denver and Broomfield are a city and a county in one."""
    for line in table("co", r"Tax Year 2025 Property Tax Revenues by Taxing Classification"):
        m = re.match(r"^ +([A-Z][A-Za-z ]+?) {2,}(.*)$", line)
        n = numbers(m[2]) if m else []
        if len(n) == 6:
            both = m[1] in ("Denver", "Broomfield")
            yield dict(kind="city" if both else "county", name=m[1], year=2025, doc="co", measure="levied", total=n[5],
                       parts={SCHOOLS: n[0], COLLEGE: n[1], COUNTY: 0 if both else n[2], HALL: n[3] + (n[2] if both else 0), SPECIAL: n[4]})


def montana():
    for line in table("mt", r"^ *Table 5\.13 Property Taxes by Jurisdiction by County for Tax Year 2026"):
        m = re.match(r"^ *([A-Z][A-Za-z&' ]+?) {2,}(\d.*)$", line)
        n = numbers(m[2]) if m else []
        if len(n) == 12 and m[1] != "Statewide Total":
            yield dict(kind="county", name=m[1], year=2026, doc="mt", measure="levied", total=n[11] - n[10],
                       parts={STATE: n[1], COUNTY: n[3], SCHOOLS: n[5], SPECIAL: n[7], HALL: n[9]})


NM = {}
STATES = dict(nj=new_jersey, ny=new_york, il=illinois, wi=wisconsin, mn=minnesota, nc=north_carolina, md=maryland, tn=tennessee,
              sd=south_dakota, nm=new_mexico, tx=texas, fl=florida, wv=west_virginia, ne=nebraska, nd=north_dakota, ut=utah, nv=nevada, co=colorado, mt=montana)
STATES["or"] = oregon
SAME = {"clackama": "clackamas", "deschute": "deschutes", "hoodrive": "hoodriver", "multnoma": "multnomah", "washingt": "washington",
        "lewisclark": "lewisandclark", "torc": "truthorconsequences"}


def plain(name):
    name = unicodedata.normalize("NFKD", re.sub(r"\(.*?\)", " ", name)).encode("ascii", "ignore").decode().lower()
    name = re.sub(r"\bsaint\b", "st", re.sub(r"^([nsew])\.? ", lambda m: dict(n="north ", s="south ", e="east ", w="west ")[m[1]], name))
    name = re.sub(r"\bhts\b", "heights", re.sub(r"\bmount\b", "mt", name))
    name = re.sub(r"[^a-z]", "", re.sub(r"\b(city|town|village|borough|boro|twp|township|county|parish|of|the)\b", " ", name))
    return SAME.get(name, name)


def register():
    """Places by state, kind, plain name and plain county name, and each one's main county. A city in two counties is under both."""
    found, first, rows, most = defaultdict(set), {}, {}, most_live()
    for path in sorted(REGISTRY.glob("??.csv")):
        with path.open(encoding="utf-8", newline="") as f:
            rows.update((r["id"], r) for r in csv.DictReader(f) if r["kind"] in ("city", "town", "county"))
    for r in rows.values():
        if r["active"] == "N":
            continue
        main = most.get(r["id"]) or r["county"].split("|")[0]
        if main in rows:
            first[r["id"]] = plain(rows[main]["name"])
        for county in r["county"].split("|") if r["kind"] != "county" else [""]:
            found[r["id"][:2], r["kind"], plain(r["name"]), plain(rows[county]["name"]) if county in rows else ""].add(r["id"])
    return found, first


def export():
    (known, first), rows, left, most = register(), {}, Counter(), most_live()
    for state, read in STATES.items():
        for r in read():
            town = r["kind"] != "county"
            printed, parts = r["total"], {k: v for k, v in r["parts"].items() if v or town and k == HALL}
            whole = sum(parts.values())
            if not whole or printed is not None and abs(whole - printed) > max(0.002 * abs(printed), 0.0015 if r["measure"] == "rate" else 0.31 if r["measure"] == "part" else 5):
                left[state, "parts don't add up to the total"] += 1
                continue
            county = plain(r.get("county") or "")
            kinds = (r["kind"],) if r["kind"] != "any" else ("city", "town") if r["name"].endswith(" City") else ("town", "city")
            ids = next((found for kind in kinds if (found := known.get((state, kind, plain(r["name"]), county)))), set())
            if len(ids) != 1:
                left[state, "no single match" if r["kind"] != "county" else "no county of that name"] += 1
                continue
            place = next(iter(ids))
            before = rows.get(place)
            if before and r["measure"] == "levied":
                parts = {k: parts.get(k, 0) + before["parts"].get(k, 0) for k in {**parts, **before["parts"]}}
                r["zero"] = r.get("zero") and before.get("zero")
            elif before and (county != first.get(place) or r.get("size", 1) < before.get("size", 0)):
                left[state, "the rate in a smaller part"] += 1
                continue
            rows[place] = dict(r, parts=parts)
        # A town's own line is a number the state prints, or the town stays out. In Wisconsin a few have a tax below zero.
        for place, r in list(rows.items()):
            if place.startswith(state + "/") and r["measure"] == "rate" and place in most and r.get("county") and plain(r["county"]) != first.get(place):
                left[state, "only its smaller side is in the file"] += 1
                del rows[place]
                continue
            own = r["parts"].get(HALL, 1)
            if place.startswith(state + "/") and r["kind"] != "county" and (own < 0 or own == 0 and not r.get("zero")):
                left[state, "its own tax is below zero" if own else "nothing is printed for its own tax"] += 1
                del rows[place]
        print(state, sum(p.startswith(state + "/") for p in rows), {k[1]: v for k, v in left.items() if k[0] == state}, flush=True)
    folder = OUT / "figures"
    folder.mkdir(parents=True, exist_ok=True)
    for state in STATES:
        with (folder / f"{state}.csv.gz").open("wb") as raw, gzip.GzipFile(filename="", fileobj=raw, mode="wb", mtime=0, compresslevel=9) as gz:
            with io.TextIOWrapper(gz, encoding="utf-8", newline="") as text:
                writer = csv.writer(text, lineterminator="\n")
                writer.writerow(HEADER)
                for place, r in sorted(rows.items()):
                    if place.startswith(state + "/"):
                        for part, value in sorted(r["parts"].items()):
                            writer.writerow([place, r["measure"], part, "tax_year", r["year"], f"{value:.6f}".rstrip("0").rstrip("."), r.get("status", "final"), "", r["doc"]])
                        if r.get("bill"):
                            writer.writerow([place, "average_bill", "", "tax_year", r["year"], round(r["bill"], 2), r.get("status", "final"), "", r["doc"]])
    return rows


if __name__ == "__main__":
    export()
