"""US Census state finance archive. Keep state and local columns separate."""

import csv
import hashlib
import io
import re
import zipfile
from pathlib import Path
from xml.etree import ElementTree as ET

from state_operating_budget.fiscal import check, figure
from extract_revenue import parse_xlsx_rows

HERE = Path(__file__).resolve().parent
BASE = "https://www2.census.gov/programs-surveys/"
# Binary Excel editions use the Washington amount column transcribed in census_xls.csv.
XLS = {
    1999: "2d37f3462a6041216eb4047e2a0efce0307508d9ee206235f9418fea25dc0689",
    2007: "223d360d365a4460bec5cf95c0edebef7503171af0907144e0942806ccd1e16b",
    2008: "c08fe45cf57557457701648814c1da6e3bfbd6ae2b14ba6d98c380f898304012",
    2009: "5939320c08533178657fa85c21485561af27ba11434d4bce6a97b9bca3c7d086",
    2010: "320bb55aa42b6abee44a2e8ff3e4310ac37e7d474a18683c40c8383bd1805e95",
    2011: "c98634b4687bccfe68746e34a1c9d14b44e1cfc93a8c3dd0e9faf8806c9dcaa9",
}
DEFS = {
    "census_state_revenue": (
        "State general revenue, Census definition",
        "State government only. Includes taxes, charges, other general revenue and money from other governments. Excludes insurance trusts, utilities and liquor stores. Different from the state General Fund.",
    ),
    "census_state_spending": (
        "State expenditures including insurance trusts",
        "Census total expenditure, including benefits and payments to other governments. Ends in 2021 because the 2022 total excludes insurance trust payments. Do not splice to state fund reports.",
    ),
    "census_general_spending": (
        "State general spending by function, including transfers",
        "Census state general expenditure through 2011. Includes payments to local governments. Excludes liquor stores, utilities and insurance trusts.",
    ),
    "census_direct_spending": (
        "State general spending by function, excluding transfers",
        "Census direct general expenditure from 2012. Excludes payments to other governments, including most school district funding. Do not join to the earlier series that includes those payments.",
    ),
}
EARLY = [
    "education",
    "public welfare",
    "hospitals",
    "health",
    "highways",
    "police protection",
    "correction",
    "natural resources",
    "parks and recreation",
    "governmental administration",
    "interest on general debt",
    "other and unallocable",
]
LATE = [k for k in EARLY if k != "governmental administration"] + [
    "libraries",
    "employment security administration",
    "veterans' services",
    "air transportation (airports)",
    "parking facilities",
    "sea and inland port facilities",
    "fire protection",
    "protective inspection and regulation",
    "housing and community development",
    "sewerage",
    "solid waste management",
    "financial administration",
    "judicial and legal",
    "general public buildings",
    "other governmental administration",
    "miscellaneous commercial activities",
]
REVENUE = ["intergovernmental revenue", "taxes", "current charges", "miscellaneous general revenue"]


def url(y):
    if y <= 2011:
        name = (
            "statess.xls"
            if y in XLS
            else "stwa.txt" if y < 1999 else "st48wa.csv" if y == 2000 else "48wast.csv"
        )
        return BASE + f"state/tables/{y}/historical-tables/{y%100:02}{name}"
    folder = "datasets" if y == 2018 else "tables"
    subdir = "summary-tables/" if y <= 2017 else ""
    part = "b" if y <= 2020 else ""
    revision = "_revised" if y in (2017, 2019) else "%20Revised" if y == 2021 else ""
    return BASE + f"gov-finances/{folder}/{y}/{subdir}{y%100}slsstab1{part}{revision}.xlsx"


def early(y, data):
    if y in XLS:
        check(y, hashlib.sha256(data).hexdigest(), XLS[y])
        raw = (HERE / "census_xls.csv").read_bytes()
        check(
            "WA columns",
            hashlib.sha256(raw).hexdigest(),
            "c1624969db7445e5eb8d25d87791df4af0e995bba6e13efd2dd28f8881ecd649",
        )
        items = [
            (name, val)
            for year, name, val in list(csv.reader(io.StringIO(raw.decode())))[1:]
            if year == str(y)
        ]
    else:
        text = data.decode("latin1")
        if "WASHINGTON" not in text.upper() or str(y) not in text or "thousand" not in text.lower():
            raise ValueError(f"Census header {y}")
        if y < 1999:
            items = re.findall(r"^ *([A-Za-z ]+?) {2,}([\d,]+) ", text, re.M)
        else:
            items = [
                (row[0], row[1])
                for row in csv.reader(io.StringIO(text))
                if len(row) > 1 and re.fullmatch(r"[\d,]+", row[1])
            ]
    # Direct expenditure is printed twice, once for general expenditure alone.
    # Keep the first entry, which covers the same scope as total spending.
    values = {}
    for name, val in items:
        key = name.strip().lower().replace("government administration", "governmental administration")
        values.setdefault(key, int(val.replace(",", "")))
    return values


def late(y, data):
    with zipfile.ZipFile(io.BytesIO(data)) as book:
        sheets = ET.fromstring(book.read("xl/workbook.xml")).findall(".//{*}sheet")
        check(y, [s.get("name") for s in sheets], [f"{y}_{'US' if y>=2021 else 'MO'}_WY"])
    rows = parse_xlsx_rows(data, 1000)
    check(y, len(rows), [173, 171, 171, 171, 171, 199, 171, 197, 197, 202, 186][y - 2012])
    i, j = next((i, r.index("Washington")) for i, r in enumerate(rows) if "Washington" in r)
    col = rows[i + 1].index(" State", j)
    check(y, (col - j, rows[i + 3][col].strip()), (1 if y in (2012, 2017) else 2, "amount"))
    values = {}
    for r in rows[i + 5 :]:
        if len(r) > col and r[col].lstrip("-").isdigit():
            key = r[1].strip().lower().rstrip("12").strip()
            # Some charge rows repeat as expenses. The expense block comes last.
            values[key] = int(r[col])
    values["total expenditure"] = values["expenditure"]
    check(
        y,
        values["direct expenditure"] + values["intergovernmental expenditure"],
        values["total expenditure"],
    )
    return values


def records(y, data):
    v = early(y, data) if y <= 2011 else late(y, data)
    groups = [("census_state_revenue", "general revenue", REVENUE)]
    if y <= 2011:
        groups.append(("census_general_spending", "general expenditure", EARLY))
    else:
        groups.append(("census_direct_spending", "direct general expenditure", LATE))
    if y <= 2021:
        groups.append(
            (
                "census_state_spending",
                "total expenditure",
                ["intergovernmental expenditure", "direct expenditure"],
            )
        )
    labels = {
        "intergovernmental expenditure": "Payments to other governments",
        "intergovernmental revenue": "From other governments",
        "current charges": "Charges for services",
        "other and unallocable": "Other and unallocated spending",
        "correction": "Corrections",
    }
    for mid, total, keys in groups:
        yield figure(mid, f"FY{y}", v[total] * 1000)
        for key in keys:
            yield figure(mid, f"FY{y}", v[key] * 1000, labels.get(key, key.capitalize()))
        check((y, mid), sum(v[key] for key in keys), v[total])
