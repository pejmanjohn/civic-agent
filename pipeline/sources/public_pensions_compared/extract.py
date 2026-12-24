"""Three city-run pension plans in Washington, and how many workers are offered a pension.

Set SSL_CERT_FILE. The Census Bureau's 2025 Annual Survey of Public Pensions has a file with every plan it asked. The
share set aside is a plan's net assets divided by the cost today of pensions already earned. We do not rank states with
this file, because fewer than half of the plans in it report both numbers. The Bureau of Labor Statistics asks
employers every March who has access to a pension that pays a set amount for life.
"""
import csv
import io
import sys
from collections import defaultdict
from datetime import date
from pathlib import Path
from urllib.request import Request, urlopen

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from state_operating_budget.fiscal import CLIENT, check, contract, fetch

SID = HERE.name
SURVEY = "https://www2.census.gov/programs-surveys/aspp/datasets/2025/aspp-historical-datasets/ASPP_Unit_File_2025.csv"
BENEFITS = "https://downloadt.bls.gov/pub/time.series/nb/nb.data.1.AllData"
HELD, PROMISED, PAID, PEOPLE, MEMBERS = "RP01", "RP15", "RX40", "RJ20", "RJ01"
CITIES = {"SEATTLE CITY EMPLOYEES RETIREMENT SYSTEM": "Seattle", "TACOMA EMPLOYEES RETIREMENT SYSTEM": "Tacoma", "SPOKANE CITY EMPLOYEES RETIREMENT SYSTEM": "Spokane"}
# Percent of all workers with access to a defined benefit plan.
OFFERED = {"NBU21900000000000028290": "Private employers", "NBU31900000000000028290": "State and local governments"}


def piece(start, end):
    with urlopen(Request(BENEFITS, headers={"User-Agent": CLIENT, "Range": f"bytes={start}-{end}"}), timeout=30) as reply:
        check("part of the file", reply.status, 206)
        return reply.read().decode(), int(reply.headers["Content-Range"].split("/")[1])


def series(name):
    """The file is 45 MB and sorted by series, so look for the place with a few small requests."""
    low, high = 0, piece(0, 9)[1]
    size = high
    while high - low > 20_000:
        middle = (low + high) // 2
        if piece(middle, middle + 400)[0].split("\n")[1].split("\t")[0].strip() < name:
            low = middle
        else:
            high = middle
    lines = piece(max(0, low - 500), min(size, high + 6_000) - 1)[0].split("\n")
    return {int(p[1]): float(p[3]) for p in (line.split("\t") for line in lines) if p[0].strip() == name}


def main():
    plans = defaultdict(dict)
    for row in csv.DictReader(io.StringIO(fetch(SURVEY).decode("utf-8-sig"))):
        check("survey year", row["SAMPLE_YEAR"], "2025")
        plans[row["PID6"], row["UNIT_NAME"], row["STATE"], float(row["FINAL_WEIGHT"])][row["ITEM_CODE"]] = float(row["ITEM_VALUE"] or 0)
    total = lambda code: sum(key[3] * plan.get(code, 0) for key, plan in plans.items())
    # The bureau's own report on the survey prints these two.
    check("pensions paid, billions", round(total(PAID) / 1e9), 418)
    check("members, millions", round(total(MEMBERS) / 1e6), 37)

    rows = []

    def add(measure, period, value, category, period_type="calendar_year"):
        rows.append(dict(government_id="wa", measure_id=measure, category=category, period_type=period_type, period=str(period),
                         value=value, status="final", data_through=""))

    for (_, name, _, _), plan in plans.items():
        if name in CITIES:
            add("pension_city_share", 2024, round(100 * plan[HELD] / plan[PROMISED], 2), CITIES[name])
    # The three plans' own audited reports print these.
    check("city plans", {r["category"]: r["value"] for r in rows}, {"Seattle": 75.99, "Tacoma": 93.95, "Spokane": 60.01})
    # The state's own report has the same numbers for its plans in June 2025.
    report = {(r["measure_id"], r["category"]): float(r["value"]) for r in contract.read_source(HERE.parent / "public_pensions")["figures"] if r["period"] == "FY2025"}
    for name, plan in {"WA PERS DB PORTION PLAN 2/3": "Public employees (PERS) Plan 2/3", "WA LEOFF DEFINED BENEFIT PLAN 1": "Law enforcement officers and firefighters (LEOFF) Plan 1"}.items():
        ours = next(p for key, p in plans.items() if key[1] == name)
        check(name, (ours[HELD], ours[PROMISED]), (report["pension_held", plan], report["pension_promised", plan]))

    for name, who in OFFERED.items():
        years = series(name)
        check(f"{who} newest", max(years), 2026)
        for year in range(2017, 2027):
            add("pension_offered", year, years[year], who)
    check("offered in 2026", [r["value"] for r in rows if r["measure_id"] == "pension_offered" and r["period"] == "2026"], [14.0, 86.0])

    census = "Census Bureau, 2025 Annual Survey of Public Pensions, file of individual plans. "
    measures = [dict(id=i, label=label, basis=basis, unit=unit, definition=text, source_id=SID) for i, label, basis, unit, text in (
        ("pension_city_share", "Cents set aside for every dollar promised by city-run plans", "context", "percent",
         census + "Plans for city workers in Seattle, Tacoma and Spokane on December 31, 2024. They assume returns of 6.75%, 6.75% and 7.5% a year. Most of their police and firefighters are in the state's plan."),
        ("pension_offered", "Workers with access to a pension at work", "context", "percent",
         "Bureau of Labor Statistics, National Compensation Survey, March of each year. Access to a defined benefit plan, which pays a set amount for life. A 401(k) is not one."),
    )]
    source = dict(
        id=SID, title="City pension plans, and who is offered a pension", publisher="U.S. Census Bureau and Bureau of Labor Statistics",
        url="https://www.census.gov/programs-surveys/aspp/data/tables.html", files={"pensions": SURVEY, "who is offered one": BENEFITS},
        retrieved_at=date.today().isoformat(), data_through="2026-03", update_cadence="Yearly",
        covers="How much three city-run pension plans in Washington had set aside at the end of 2024, and the share of private and government workers with access to a pension.",
        leaves_out="Other city plans, which are small and closed. Retirement savings accounts such as a 401(k), and Social Security.")
    folder = contract.write_source(source, measures, rows, [dict(id="wa", kind="state", name="Washington", county="")], [])
    check("contract", contract.problems([contract.read_source(folder)]), [])
    print(len(rows), "figures")


if __name__ == "__main__":
    main()
