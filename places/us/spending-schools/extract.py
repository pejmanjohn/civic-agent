"""Rebuild with python3 -I extract.py [cache-directory]."""
import csv
import io
import sys
import zipfile
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from legacy import tables
from schools import CACHE, CENSUS, NCES, PLACES, STATES, districts, file, save, sheet

measures = {
    "federal": ("Federal school revenue", "Money from federal sources, including money passed through the state."),
    "state": ("State school revenue", "Money from the state, including payments it makes for schools. Census counts some shared taxes here that federal education tables count as local."),
    "local": ("Local school revenue", "Taxes, fees and other local money. District figures can include payments from other districts. Do not add districts together."),
    "current": ("Day-to-day spending per student", "Operating costs divided by fall enrollment. Leaves out construction, equipment and debt payments. A few students can make this amount unusually high."),
    "instruction": ("Teaching costs per student", "Classroom instruction divided by fall enrollment. Includes pay, benefits and supplies. Part of day-to-day spending."),
    "construction": ("School construction spending", "Construction and major improvements during the year. This can change sharply when a project starts or ends."),
    "debt": ("School debt at year end", "Debt still owed at the end of the school system's financial year. For a state it is long-term and short-term debt. For one district it is only long-term debt, because the Census Bureau's district table leaves short-term notes out."),
    "pr_current": ("Day-to-day spending per student", "Puerto Rico's current spending from the national state survey divided by fall enrollment. Its accounting differs from the Census state tables."),
    "pr_instruction": ("Teaching costs per student", "Puerto Rico's instructional expenses from the national state survey divided by fall enrollment."),
    "pr_facilities": ("School buildings and land", "Puerto Rico's spending on facilities and land, excluding equipment. This includes more than construction."),
}
columns = {"federal": "TFEDREV", "state": "TSTREV", "local": "TLOCREV", "current": "PPCSTOT",
           "instruction": "PPITOTAL", "debt": "DEBTOUT"}
flags = {
    "federal": "C14 C15 C16 C17 C19 C22 C23 C26 C27 B11 C20 C25 C36 B10 B12 B13 B14",
    "state": "C01 C04 C05 C06 C07 C08 C09 C10 C11 C12 C13 C24 C35 C38 C39",
    "local": "T02 T06 T09 T15 T40 T99 D11 D23 A07 A08 A09 A11 A13 A15 A20 A40 U11 U22 U30 U50 U97",
    "current": "V33 E13 J13 J12 J14 E17 E07 E08 E09 V40 V45 V90 V85 J17 J07 J08 J09 J40 J45 J90 J11 J96 E11 V60 V65 J10 J97",
    "instruction": "V33 E13 J13 J12 J14", "debt": "41F 66V", "construction": "F12",
}
SHARE = "Percent of the named amount that the Census Bureau filled in itself, from its own mark on each part. Above 50% means most was estimated. 100% where it filled in the number of students."
figures, checks, totals = [], [], []
# The Bureau can keep an old district's number for the new one it merged into, and what the old one did isn't the new one's.
with (Path(__file__).resolve().parents[3] / "registry/evidence/district-starts.tsv").open(encoding="utf-8", newline="") as f:
    started = {r["place"]: r["started"] for r in csv.DictReader(f, delimiter="\t")}
latest = list(districts())
census_systems = {t for _, _, t in latest}


def filled_in(key, items, marks):
    """The percent of an amount that the Census Bureau filled in. The parts add up to the amount it prints, in every district."""
    if key in ("current", "instruction") and marks.get("FL_V33") == "I":
        return 100.0
    parts = {k: max(int(items.get(k) or items.get("_" + k) or 0), 0) for k in flags[key].split() if k != "V33"}
    return 100 * sum(v for k, v in parts.items() if marks.get("FL_" + k) == "I") / (sum(parts.values()) or 1)


def add(place, category, key, amount, doc, status="final", share=0):
    """`share` is the percent the publisher filled in. A number is only called estimated when that is more than half."""
    if place in started and through(place) < started[place]:
        return
    if share > 50:
        status = "estimated"
    if share and not category:
        figures.append((place, "estimated_share", measures[key][0], "school_year", period, round(share, 2), "estimated", through(place), doc))
    figures.append((place, key, category, "school_year", period, amount, status, through(place), doc))


def through(place):
    end = {"al": "09-30", "dc": "09-30", "ne": "08-31", "tx": "08-31", "wa": "08-31"}.get(place[:2], "06-30")
    return "" if place == "us" else f"20{year}-{end}"


def state_totals():
    doc = f"sum{year}"
    if year == 24:
        path = file(doc, CENSUS + "elsec24_sumtables.xlsx")
        tabs = [dict(sheet(path, n)) for n in (2, 9, 10)]
    else:
        suffix = "sumtables" if year == 19 else "sttables"
        path = file(doc, base + f"elsec{year}_{suffix}.xls")
        tabs = tables(path, ["1", "8", "9"], 57)
    fields = [{"federal": "D", "state": "E", "local": "F", "debt": "K"},
              {"current": "C", "instruction": "F"}, {"construction": "D"}]
    for tab, keys, title in zip(tabs, fields, ["1", "8", "9"]):
        count = 0
        for i, row in tab.items():
            if year != 24:
                row = {chr(65 + k): v for k, v in row.items()}
            name = row.get("A", "").strip(" .")
            if name not in STATES:
                continue
            place = STATES[name]
            count += 1
            for key, col in keys.items():
                if place == "dc" and key == "state" and row.get(col) in (None, "(X)"):
                    continue
                value = round(float(row[col]), 2)
                scale = 1 if title == "8" else 1000
                add(place, "", key, value if scale == 1 else int(value * scale), doc)
                target = dict(place=place, measure=key, period=period)
                proof = dict(doc=doc, sheet=title, cell=f"{col}{i}", as_printed=str(value), times=scale)
                if place == "us" and key in ("federal", "local"):
                    totals.append(dict(says="United States, " + measures[key][0], adds_up=target, **proof))
                if (place, key) in {("wa", "current"), ("ak", "debt"), ("hi", "state"), ("ca", "construction")}:
                    checks.append(dict(**target, category="", **proof))
        assert count == (51 if year < 24 and title == "9" else 52), (year, title, count)


def inputs():
    if year == 24:
        rows = sheet(file("flags24", CENSUS + "elsec24f.xlsx"))
        names = next(rows)[1]
        codes = {row["B"]: {names[k]: v for k, v in row.items()} for _, row in rows}
        raw = sheet(file("schools24.xlsx", CENSUS + "elsec24.xlsx"))
        head = next(raw)[1]
        build = next(k for k, v in head.items() if v == "F12")
        wanted = {k: v for k, v in head.items() if v.lstrip("_") in {part for parts in flags.values() for part in parts.split()}}
        costs = {r["B"]: (i, {name: r.get(k) for k, name in wanted.items()}) for i, r in raw}
        for i, r, target in latest:
            pid = r["B"]
            values = dict(zip(columns, (r["N"], r["S"], r["X"], r["BI"], r["BL"], r["AW"])))
            line, items = costs[pid]
            cost = items["F12"]
            if target[0] == "wa/schools/seattle":
                checks.append(dict(place=target[0], measure="construction", category="", period=period,
                                   doc="schools24.xlsx", sheet="elsec24", cell=f"{build}{line}", as_printed=cost, times=1000))
            yield i, target, values, codes[pid], items, int(cost) * 1000, float(r["L"])
    else:
        old = "Data/zip/sdf19_2a.zip" if year == 19 else "data/zip/sdf14_1a_flat.zip"
        with zipfile.ZipFile(file(f"sdf{year}", NCES + old)) as z:
            data = csv.DictReader(io.TextIOWrapper(z.open(z.namelist()[0]), encoding="latin1"), delimiter="\t")
            codes = {r["LEAID"]: r for r in data if r["CENFILE"] == "1"}
        path = file(f"tab{year}", base + f"elsec{year}t.xls")
        rows = next(tables(path, [f"elsec{year}t"]))
        names = {v: k for k, v in rows.pop(1).items()}
        for i, r in rows.items():
            lea = r[names["NCESID"]]
            if lea not in PLACES or lea not in codes:
                continue
            flag = codes[lea]
            if flag["CENSUSID"] != r[names["IDCENSUS"]]:
                continue
            if lea == "5307710":
                checks.append(dict(place=PLACES[lea][0], measure="construction", category="", period=period,
                                   doc=f"sdf{year}", row=lea, column="F12", as_printed=flag["F12"]))
            values = {key: r.get(names[col]) for key, col in columns.items()}
            yield i, PLACES[lea], values, flag, flag, int(flag["F12"]), r[names["ENROLL"]]


def puerto_rico():
    doc = f"pr{year}"
    path = file(doc, NCES + {14: "data/zip/stfis14_1a.zip", 19: "Data/zip/Stfis19_2a.zip", 24: "Data/txt/stfis24_1a.txt"}[year])
    body = path.read_bytes() if year == 24 else zipfile.ZipFile(path).read(f"stfis{year}_{'2a' if year == 19 else '1a'}.txt")
    rows = csv.DictReader(io.StringIO(body.decode("latin1")), delimiter="\t")
    row, = [r for r in rows if r["STABR"] == "PR"]
    students = f"MEMBR{year-1}"
    for col in ("STR4", "R3", "STR1", "STE1", "TE5", "E61", "E62", students):
        assert row["I" + col] == "R" and int(row[col]) >= 0
    for key, col in (("federal", "STR4"), ("state", "R3"), ("local", "STR1")):
        add("pr", "", key, int(row[col]), doc, "provisional")
        checks.append(dict(place="pr", measure=key, category="", period=period, doc=doc,
                           row="Puerto Rico", column=col, as_printed=row[col]))
    for key, col in (("pr_current", "TE5"), ("pr_instruction", "STE1")):
        add("pr", "", key, round(int(row[col]) / int(row[students]), 2), doc, "provisional")
    add("pr", "", "pr_facilities", int(row["E61"]) + int(row["E62"]), doc, "provisional")


def other_schools():
    # Some agencies in the NCES edition of F-33 have no Census government code.
    if year == 24:
        path = file("sdf24", NCES + "Data/txt/sdf24_1a.txt")
        data = path.open(encoding="latin1")
    else:
        z = zipfile.ZipFile(CACHE / f"sdf{year}")
        data = io.TextIOWrapper(z.open(z.namelist()[0]), encoding="latin1")
    with data:
        for r in csv.DictReader(data, delimiter="\t"):
            target = PLACES.get(r["LEAID"])
            if not target or target in census_systems or r["CENFILE"] != "0":
                continue
            assert target[0][:2] == r["STABBR"].lower()
            values = {k: int(r[columns[k]]) for k in ("federal", "state", "local")}
            if int(r["C24"]) > 0:
                values["state"] += int(r["C24"])
                values["local"] -= int(r["C24"])
            if year == 24 and r["LEAID"] == "5300333":
                checks.append(dict(place=target[0], measure="federal", category="", period=period,
                                   doc="sdf24", row=r["LEAID"], column="TFEDREV", as_printed=r["TFEDREV"]))
            values["construction"] = int(r["F12"])
            if min(int(r["_41F"]), int(r["_66V"])) >= 0:
                values["debt"] = int(r["_41F"]) + int(r["_66V"])
            if int(r["V33"]) > 0:
                for key, col in (("current", "TCURELSC"), ("instruction", "TCURINST")):
                    if int(r[col]) >= 0:
                        values[key] = round(int(r[col]) / int(r["V33"]), 2)
            for key, value in values.items():
                if value >= 0:
                    add(*target, key, value, f"sdf{year}", "provisional", filled_in(key, r, r))


for year in (14, 19, 24):
    period = f"20{year-1}-{year}"
    base = CENSUS.replace("2024", f"20{year}")
    state_totals()
    puerto_rico()
    for i, (place, category), values, codes, items, construction, enrollment in inputs():
        values["construction"] = construction
        for key, value in values.items():
            evidence = {codes.get("FL_" + k) for k in flags[key].split()}
            if key in ("current", "instruction") and (not enrollment or codes["FL_V33"] in ("M", "N")):
                continue
            if key == "construction" and codes["FL_F12"] in ("M", "N", "A"):
                continue
            if key == "debt" and ("M" in evidence or evidence <= {"N", "A", None}):
                continue
            if value is None or value in ("X", "N", "M") or float(value) < 0:
                continue
            scale = 1000 if key in ("federal", "state", "local", "debt") else 1
            doc = f"tab{year}"
            status = "final"
            if key == "construction":
                doc = "schools24.xlsx" if year == 24 else f"sdf{year}"
                status = "final" if year == 24 else "provisional"
            add(place, category, key, int(float(value) * scale), doc, status, filled_in(key, items, codes))
            if key == "federal" and place in ("ct/andover-town", "wa/schools/seattle", "ma/boston", "md/baltimore-county"):
                col = "N" if year == 24 else "I"
                checks.append(dict(place=place, measure=key, category=category, period=period, doc=doc,
                                   sheet=f"elsec{year}t", cell=f"{col}{i}", as_printed=str(value), times=scale))
    other_schools()

save(dict(title="Public school revenue, spending and debt",
          publisher="U.S. Census Bureau and National Center for Education Statistics",
          url="https://www.census.gov/data/tables/2024/econ/school-finances/secondary-education-finance.html",
          records=["spending", "taxes"], updates="Yearly in spring", next="2027-05-31",
          beside="School accounts only. See us/spending-governments for all government services.",
          covers="School finances in 2013-14, 2018-19 and 2023-24. Census state tables and the federal district survey cover the states and DC. Puerto Rico comes from the National Public Education Financial Survey. Dollars do not account for inflation.",
          leaves_out="No Puerto Rico debt balance or systems without matching IDs. Estimated means Census filled in more than half. State totals can include estimates. District and state accounting can differ. Small enrollments can make costs per student very high.",
          measures={key: dict(record="taxes" if key == "debt" else "spending", label=label,
                              unit="usd", basis="filed_actual", definition=text,
                              **({"same_as": "spending/per_student"} if key == "current" else {}))
                    for key, (label, text) in measures.items()} | {
                        "estimated_share": dict(record="spending", label="Share Census estimated", unit="percent", basis="context", definition=SHARE)}),
     figures, totals, checks)
