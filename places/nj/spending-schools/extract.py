"""Makes figures.csv from the Department of Education's three budget files. Places are in proof.json."""
import collections, csv, hashlib, io, json, urllib.request

proof = json.load(open("proof.json"))
places = proof["replay"][0]["places"]


def read(doc):
    d = next(d for d in proof["documents"] if d["id"] == doc)
    raw = urllib.request.urlopen(urllib.request.Request(d["url"], headers={"User-Agent": "civic-data-client/1.0"}), timeout=300).read()
    if hashlib.sha256(raw).hexdigest() != d["sha256"]:
        raise SystemExit(d["url"] + " has changed")
    for r in csv.DictReader(io.StringIO(raw.decode("cp1252"))):
        if r["district_id"] in places:
            yield places[r["district_id"]], r


FUNDS = {'General Fund Grand Total': 'Main school budget (general fund)', 'Total Special Revenue Funds': 'Grants and other set-aside money (special revenue funds)', 'Total Debt Service Funds': 'Debt payments'}
OUT = []


def add(place, measure, category, year, value, kind="fiscal_year", doc="approp"):
    period = "FY%d" % year if kind == "fiscal_year" else "%d-%02d" % (year - 1, year % 100)
    OUT.append([place, measure, category, kind, period, value, "final", "" if kind == "fiscal_year" else "2024-10-15", doc])


lines = collections.defaultdict(dict)
for place, r in read("approp"):
    lines[place][r["line_desc"]] = r
for place, rows in lines.items():
    for col, measure, year in (("amount_1", "spent", 2025), ("amount_2", "budget", 2026), ("amount_3", "budget", 2027)):
        net = int(rows["Total Expenditures Net of Transfers"][col])
        add(place, measure, "", year, net)
        parts = 0
        for line, name in FUNDS.items():
            if line in rows:
                parts += int(rows[line][col])
                add(place, measure, name, year, int(rows[line][col]))
        moved = sum(int(r[col]) for line, r in rows.items() if line.startswith("Deduct Transfer"))
        if parts - moved != net:
            raise SystemExit("%s %s: the parts do not add up" % (place, year))
        if moved:
            add(place, measure, "Money moved between funds, taken out so it counts once", year, -moved)

COST = "Total Budgetary Comparative Per Pupil Cost"
PARTS = ("Total Classroom Instruction", "Total Support Services", "Total Administrative Costs", "Total Operations and Maintenance of Plant",
         "Board Contribution to Food Services", "Total Extracurricular Costs")
costs = collections.defaultdict(dict)
for place, r in read("pupcst"):
    costs[place][r["line_desc"]] = r
for place, rows in costs.items():
    if COST in rows:
        r = rows[COST]
        for col, measure, year in (("year_1", "per_student", 2024), ("year_2", "per_student", 2025),
                                   ("year_4", "per_student_budget", 2026), ("year_5", "per_student_budget", 2027)):
            if r[col] in ("", "0"):
                continue
            parts = sum(int(rows[line][col] or 0) for line in PARTS if line in rows)
            if abs(int(r[col]) - parts) > int(r[col]) / 4:      # Elsewhere the two are within 9%. Upper Freehold's 2025 total is 60% over its parts.
                print("left out, the total does not fit its parts:", place, year, r[col], parts)
                continue
            add(place, measure, "", year, int(r[col]), doc="pupcst")

students = collections.Counter()
for place, r in read("enroll"):
    if r["enroll_cat"] in ("Onroll (Full)", "Onroll (SpEd Full)"):
        students[place] += float(r["amount_1"])
for place, n in students.items():
    if n:
        add(place, "students", "", 2025, int(n) if n == int(n) else n, "school_year", "enroll")

with open("figures.csv", "w", newline="") as f:
    w = csv.writer(f, lineterminator="\n")
    w.writerow("place,measure,category,period_type,period,value,status,through,doc".split(","))
    w.writerows(sorted(OUT, key=lambda r: (r[0], r[1], r[4], r[2])))
