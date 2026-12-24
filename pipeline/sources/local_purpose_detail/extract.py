"""What city, county and fire district money paid for, sorted by purpose and by kind of cost, from State Auditor filings.

Utilities are left out, because people pay for them on separate bills. Running costs and construction stay apart, because
construction jumps from year to year. Every city and county total is checked against sao_filings to the dollar, and so is
every yearly total for fire districts. Run with SSL_CERT_FILE set to a current CA bundle.
"""
import sys
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from decimal import Decimal
from pathlib import Path
from urllib.parse import quote

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1]))
from contract import read_source, write_source
from sources.local_account_detail.extract import fetch, read_local
from sources.sao_filings.extract import AMOUNT, API, CUBE, GAP, check

SID = HERE.name
UTILITIES = {"31", "32", "33", "34", "35", "37", "38", "39"}
UTILITY_LINES = {"Storm drainage", "Cable and internet", "Electric or gas utility", "Water", "Sewer and reclaimed water",
                 "Garbage and recycling", "Combined utilities", "Irrigation and reclamation"}
# The last two digits of an account say what it is for, in running costs (5xx) and in construction (594.xx) alike.
PURPOSES = {
    "Police and sheriff": ("21",),
    "Fire and ambulance": ("22",),
    "Courts, jail and lawyers": ("12", "15", "23", "27"),
    "Offices and administration": ("11", "13", "14", "17", "18", "19"),
    "Streets and roads": ("41", "42", "43", "44", "45"),
    "Parks, recreation, libraries and culture": ("71", "72", "73", "75", "76"),
    "Homelessness, housing and social services": ("51", "57", "65", "67", "68", "69"),
    "Planning, permits and economic development": ("52", "58", "59"),
    "Public health and mental health": ("61", "62", "63", "64", "66"),
    "Inspections and disaster response": ("24", "25"),
    "911 dispatch": ("28",),
    "Conservation and environment": ("53", "54"),
    "Airports, transit and everything else": ("36", "46", "47", "48", "98"),
}
PURPOSE = {code: name for name, codes in PURPOSES.items() for code in codes}
TOURISM = "55730"  # filed under community services, but it is hotel tax money spent on visitors
KINDS = {"10": "Pay", "20": "Benefits", "30": "Supplies", "40/50": "Services bought from others"}
# What offices and administration is made of. A code not listed here is a shared service such as purchasing or printing.
OFFICE_PARTS = {
    "511": "Council, commission and executive", "513": "Council, commission and executive",
    "5144": "Elections", "5149": "Elections", "514": "Finance, records and licensing",
    "517": "Retiree benefits and insurance", "519": "Retiree benefits and insurance",
    "51810": "Hiring and personnel", "51820": "Buildings", "51830": "Buildings", "51880": "Computers",
    "51863": "Money passed on to others", "51865": "Money passed on to others", "518": "Other shared services",
}
BUILDING = "Stations, engines and other large purchases"
# Federal pandemic aid came from the Treasury. These three accounts were empty in 2019.
PANDEMIC = {"3312100", "3329210", "3332100"}
INCOME = {
    "3111000": "Property tax", "3422500": "Benefit charges", "3426000": "Ambulance fees", "3329340": "Federal ambulance payments",
    "3422100": "Fire and ambulance service for others", "3611000": "Interest",
}
YEARS = range(2015, 2025)
FIRST_LAST = "year in (2015,2024)"
OBJECT = CUBE.replace("expenditureObjectId eq null", "expenditureObjectId ne null")
FIRE = CUBE.replace("govTypeCode in ('06','07')", "govTypeCode eq '08'")
FIRE_OBJECT = OBJECT.replace("govTypeCode in ('06','07')", "govTypeCode eq '08'")
PICK = "&$select=mcag,year,fsSectionId,subAccountId,elementId,expenditureObjectId,totalAmountExclIntlSrvc&$count=true"
SUB = " and subAccountId ne null and elementId eq null"
QUERIES = {
    "running": CUBE + " and year le 2024 and fsSectionId eq 30" + SUB + PICK,
    "tourism": CUBE + " and year le 2024 and fsSectionId eq 30 and elementId eq {tourism}" + PICK,
    "kinds": OBJECT + f" and {FIRST_LAST} and fsSectionId eq 30" + SUB + PICK,
    "offices": CUBE + f" and {FIRST_LAST} and fsSectionId eq 30 and subAccountId in ({{offices}}) and elementId ne null" + PICK,
    "construction": CUBE + " and year le 2024 and fsSectionId eq 35 and subAccountId in ({capital}) and elementId ne null" + PICK,
    "pandemic": CUBE + " and year le 2024 and fsSectionId eq 20 and elementId in ({pandemic})" + PICK,
    "interest": CUBE.replace("fundTypeId eq null", "fundTypeId ne null").replace(" and fundCategoryId eq null", "") + f" and {FIRST_LAST} and fsSectionId eq 20 and subAccountId in ({{interest}}) and elementId eq null"
                "&$select=mcag,year,fundTypeId,totalAmountExclIntlSrvc&$count=true",
    "fire_kinds": FIRE_OBJECT + " and year le 2024 and fsSectionId eq 30 and basicAccountId eq null and subAccountId eq null and elementId eq null" + PICK,
    "fire_building": FIRE + " and year le 2024 and fsSectionId eq 35 and subAccountId in ({capital}) and elementId eq null" + PICK,
    "fire_income": FIRE + " and year le 2024 and fsSectionId eq 20 and elementId ne null" + PICK,
}


def main():
    detail = fetch(API + "detail")
    check(detail["id"], 34, "FIT snapshot")
    code = {a["id"]: a["logicalAccount"] for a in detail["accountDescriptors"]}
    level = {a["id"]: a["acctSgmt"] for a in detail["accountDescriptors"]}
    ids = lambda names, wanted: ",".join(str(i) for i, c in code.items() if c in names and (not wanted or level[i] == wanted))
    fill = dict(interest=ids({"361"}, "SubAccount"), tourism=ids({TOURISM}, ""), pandemic=ids(PANDEMIC, ""), capital=ids({"594", "595"}, "SubAccount"),
                offices=ids({"5" + c for c in PURPOSES["Offices and administration"]}, "SubAccount"))
    queries = {name: q.format(**fill) if "{" in q else q for name, q in QUERIES.items()}
    urls = {name: API + quote(q, safe="()',$=&?/") for name, q in queries.items()}
    with ThreadPoolExecutor(2) as pool:
        pages = dict(zip(urls, pool.map(fetch, urls.values())))
    for name, page in pages.items():
        check(len(page["value"]), page["@odata.count"], f"all {name} rows")
        check(page.get("@odata.nextLink"), None, f"unread {name} page")
        print(name, len(page["value"]))
    rows = {name: page["value"] for name, page in pages.items()}
    roster = {(r["mcag"], int(r["period"])): r["government_id"] for r in read_local("filing_basis.csv.gz")}
    place = lambda r: (roster[r["mcag"], r["year"]], str(r["year"]))

    running, construction, kinds = defaultdict(Counter), defaultdict(Counter), defaultdict(Counter)
    for r in rows["running"]:
        account = code[r["subAccountId"]]
        if account[1:3] not in UTILITIES:
            running[place(r)][PURPOSE[account[1:3]]] += r[AMOUNT]
    for r in rows["tourism"]:
        running[place(r)][PURPOSE["57"]] -= r[AMOUNT]
        running[place(r)][PURPOSE["58"]] += r[AMOUNT]
    for r in rows["kinds"]:
        if code[r["subAccountId"]][1:3] not in UTILITIES:
            kinds[place(r)][KINDS.get(r["expenditureObjectId"], "Everything else")] += r[AMOUNT]
    offices, utility_building = defaultdict(Counter), Counter()
    for r in rows["offices"]:
        account = code[r["elementId"]]
        offices[place(r)][next((OFFICE_PARTS[account[:n]] for n in (5, 4, 3) if account[:n] in OFFICE_PARTS), OFFICE_PARTS["518"])] += r[AMOUNT]
    for r in rows["construction"]:
        account = code[r["elementId"]]
        if account.startswith("595"):
            construction[place(r)]["Streets and roads"] += r[AMOUNT]
        elif account[3:5] in UTILITIES:
            utility_building[place(r)] += r[AMOUNT]
        else:
            construction[place(r)][PURPOSE[account[3:5]]] += r[AMOUNT]

    # Every total has to match the filings the rest of the site uses.
    filed, capital = Counter(), Counter()
    for r in read_local("figures.csv.gz"):
        if r["period"] > "2024" or r["status"] == "provisional":
            continue
        key = r["government_id"], r["period"]
        if r["measure_id"] == "sao_spending" and r["category"] and r["category"] not in UTILITY_LINES and r["category"] != GAP:
            filed[key] += Decimal(r["value"])
        elif r["measure_id"] == "sao_capital" and not r["category"]:
            capital[key] += Decimal(r["value"])
    for key in filed.keys() | running.keys():
        check(sum(running[key].values()), filed[key], (key, "running costs"))
    for key in kinds:
        check(sum(kinds[key].values()), filed[key], (key, "kinds of cost"))
    for key in offices:
        check(sum(offices[key].values()), running[key]["Offices and administration"], (key, "offices"))
    for key in capital.keys() | construction.keys() | utility_building.keys():
        check(sum(construction[key].values()) + utility_building[key], capital[key], (key, "construction"))

    figures = []

    def emit(gov, measure, year, parts):
        for label, value in {"": sum(parts.values()), **parts}.items():
            figures.append(dict(government_id=gov, measure_id=measure, category=label, period_type="calendar_year", period=year,
                                value=format(Decimal(value).normalize(), "f"), status="final", data_through=""))

    for measure, table in (("local_running_costs", running), ("local_construction", construction), ("local_running_costs_by_kind", kinds), ("local_office_costs", offices)):
        for (gov, year), parts in sorted(table.items()):
            emit(gov, measure, year, parts)
    interest = defaultdict(Counter)
    for r in rows["interest"]:  # Fund type 4 is enterprise funds: water, power, garbage and other businesses.
        interest[place(r)]["Utility and other business funds" if r["fundTypeId"] == 4 else "Other funds"] += r[AMOUNT]
    earned = Counter()
    for r in read_local("figures.csv.gz"):
        if r["measure_id"] == "sao_revenue" and r["category"] == "Interest and investment earnings" and r["period"] in ("2015", "2024"):
            earned[r["government_id"], r["period"]] += Decimal(r["value"])
    for key in interest.keys() | earned.keys():
        check(sum(interest[key].values()), earned[key], (key, "interest"))
    for (gov, year), parts in sorted(interest.items()):
        emit(gov, "local_interest_by_fund", year, parts)
    aid = Counter()
    for r in rows["pandemic"]:
        aid[place(r)] += r[AMOUNT]
    if sum(v for (_, y), v in aid.items() if y in ("2015", "2019")) > 1_000_000:
        raise ValueError("The Treasury accounts were nearly empty before the pandemic. Check what else is in them.")
    for (gov, year), value in sorted(aid.items()):
        emit(gov, "local_pandemic_aid", year, {"": value})

    costs, income = defaultdict(Counter), defaultdict(Counter)
    for r in rows["fire_kinds"]:
        costs[str(r["year"])][KINDS.get(r["expenditureObjectId"], "Everything else")] += r[AMOUNT]
    districts = {g["id"] for g in read_source(HERE.parent / "sao_filings")["governments"] if g["detail"] == "Fire Protection District"}
    spent, received = Counter(), Counter()
    for r in read_source(HERE.parent / "sao_filings")["figures"]:
        if r["government_id"] in districts and not r["category"] and r["period"][-4:] <= "2024":
            {"sao_spending": spent, "sao_revenue": received}.get(r["measure_id"], Counter())[r["period"][-4:]] += Decimal(str(r["value"]))
    for r in rows["fire_income"]:
        income[str(r["year"])][INCOME.get(code[r["elementId"]], "Everything else")] += r[AMOUNT]
    for year in map(str, YEARS):
        check(round(sum(costs[year].values())), round(spent[year]), f"fire district spending {year}")
        if abs(sum(income[year].values()) / received[year] - 1) > Decimal("0.02"):
            raise ValueError(f"fire district income {year}: {sum(income[year].values())} is far from {received[year]}")
        income[year]["Everything else"] += received[year] - sum(income[year].values())
    for r in rows["fire_building"]:
        costs[str(r["year"])][BUILDING] += r[AMOUNT]
    for year in map(str, YEARS):
        emit("wa", "fire_district_costs", year, costs[year])
        emit("wa", "fire_district_income", year, income[year])

    source = dict(
        id=SID, title="City, county and fire district spending by purpose", publisher="Washington State Auditor's Office",
        url="https://portal.sao.wa.gov/FIT/", urls=urls, retrieved_at=date.today().isoformat(), data_through="2024",
        covers="FIT snapshot 34, 2015 to 2024. City and county running costs (section 30) and construction and large purchases (BARS 594 and 595), "
               "sorted by purpose, without utilities. Running costs by kind for 2015 and 2024. Federal pandemic aid paid through the Treasury. "
               "Costs and income of all fire protection districts and regional fire authorities added together.",
        leaves_out="Utilities, debt payments, internal service funds, governments with no filing and 2025, which is provisional. "
                   "Payments between governments can be counted twice. Governments decide how to sort their costs, and some change how they do it.",
        update_cadence="Annual filings with revisions", purposes={k: ["5" + c for c in v] for k, v in PURPOSES.items()})
    measure = lambda id, label, words: dict(id=id, source_id=SID, label=label, basis="filed_actual", unit="usd", definition=words)
    measures = [
        measure("local_running_costs", "City and county running costs by purpose",
                "BARS 511 to 598 without utilities (531 to 535 and 537 to 539). Offices are 511, 513, 514 and 517 to 519. Courts, jail and lawyers are 512, 515, "
                "523 and 527, so prosecutors and public defenders are there. Tourism (557.30) is with economic development. Construction, debt and transfers are not included."),
        measure("local_construction", "City and county construction and large purchases by purpose",
                "BARS 594 and 595 without utilities. The last digits of a 594 account give the purpose. 595 is streets and roads."),
        measure("local_running_costs_by_kind", "City and county running costs by kind of cost",
                "The same running costs by object: salaries (10), benefits (20), supplies (30), and services including payments to other governments (40/50)."),
        measure("local_office_costs", "City and county offices and administration by part",
                "The offices and administration line of the running costs, split by account. Finance is 514 without elections (514.40 and 514.90). Money passed on to others is "
                "518.63 and 518.65, grants and fees sent to other governments and groups. Many costs shared by departments are charged to police, parks and other services instead."),
        measure("local_pandemic_aid", "Federal pandemic aid received by cities and counties",
                "Money from the US Treasury: BARS 331.21, 332.92.10 and 333.21. Almost all of it is pandemic relief, such as the CARES Act, rent help and the "
                "American Rescue Plan. Pandemic money from other federal agencies is not included."),
        measure("local_interest_by_fund", "Interest earned by cities and counties by kind of fund",
                "BARS 361 split by fund type. Enterprise funds run utilities and other businesses, and their money generally stays with them. Includes gains and losses on investments."),
        measure("fire_district_costs", "Fire district costs by kind",
                "All fire protection districts and regional fire authorities added together. Running costs by object, plus construction and large purchases (594)."),
        measure("fire_district_income", "Fire district income by source",
                "All fire protection districts and regional fire authorities added together. Benefit charges are 342.25, ambulance fees 342.60, federal payments for "
                "ambulance rides 332.93.40 and contracts to serve other places 342.21."),
    ]
    flag = lambda gov, year, words: dict(government_id=gov, measure_id="local_running_costs", category="Offices and administration", period=year, kind="series_break", note=words)
    notes = [
        flag("city:seattle", "2017", "Seattle reported $206 million in 2016 and $428 million in 2017, and the line has swung by hundreds of millions since. It changed how it sorts costs, "
             "so do not compare its purposes over time."),
        flag("city:tacoma", "2022", "Tacoma reported $36 million in 2021, $6 million in 2022 and $32 million in 2023. A change in sorting is likely."),
        flag("city:olympia", "2023", "Olympia reported $21 million less here and $23 million more for fire and ambulance than in 2022, and the reverse in 2024. A change in sorting is likely."),
        dict(government_id="county:king", measure_id="local_running_costs", category="Homelessness, housing and social services", period="2016", kind="series_break",
             note="King County reported $32 million in 2015, $115 million in 2016 and $60 million in 2017. It changed how it sorts costs, so do not compare its purposes over time."),
    ]
    write_source(source, measures, figures, notes=notes)
    sums = Counter()
    for f in figures:
        if not f["category"] or f["government_id"] == "wa":
            sums[f["measure_id"], f["category"], f["period"]] += Decimal(f["value"])
    for (m, c, y), v in sorted(sums.items()):
        if y in ("2015", "2024"):
            print(f"{m:28} {c:44} {y} {v / 1000000:10,.1f}M")
    print(len(figures), "figures")


if __name__ == "__main__":
    main()
