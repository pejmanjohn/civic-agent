"""Reconcile FIT revenue elements and police spending objects to the filed totals."""
import csv
import gzip
import json
import sys
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from decimal import Decimal
from pathlib import Path
from urllib.parse import quote
from urllib.request import Request, urlopen

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1]))
from contract import write_source
from sources.sao_filings.extract import API, AMOUNT, CUBE, check

SID = HERE.name
PARENTS = {
    "local_shared_state": ("Shared state revenue", ("335", "336")),
    "local_fines": ("Fines and penalties", ("35",)),
    "local_utilities": ("Utility charges", ("343",)),
}
LABELS = {
    "3360087": "Gas tax for city streets", "3360089": "Gas tax for county roads",
    "3360071": "Multimodal transportation for cities", "3360075": "Multimodal transportation for counties",
    "3431000": "Storm drainage", "3432000": "Cable and internet", "3433000": "Electricity and gas",
    "3434000": "Water", "3435000": "Sewer and reclaimed water", "3436000": "Cemeteries",
    "3437000": "Garbage and recycling", "3438000": "Combined utilities", "3439000": "Irrigation and reclamation",
    "351": "Superior court criminal fees and penalties", "352": "Other civil penalties",
    "3531000": "Traffic infractions", "3537000": "Nontraffic infractions",
    "354": "Parking and red-light cameras", "355": "Criminal traffic fines",
    "356": "Other criminal fines and assessments", "357": "Criminal court costs",
    "359": "Non-court fines and penalties",
}
DEFINITIONS = {
    "local_shared_state": "BARS 335 and 336. Fuel tax shares for city streets (336.00.87) and county roads "
                          "(336.00.89) are separate from multimodal distributions (336.00.71 and 336.00.75). "
                          "These are receipts. Their use cannot be traced to individual projects.",
    "local_fines": "BARS 35, local revenue only. Traffic infractions (353.10) exclude criminal traffic fines "
                   "(355). Civil parking (354) includes red-light photo tickets. No separate camera account. "
                   "Includes criminal costs (357) and non-court penalties (359), such as late utility payments. "
                   "Excludes the state share. Receipts do not count tickets.",
    "local_utilities": "BARS 343 sales and services. Electricity and gas share 343.30. Combined systems "
                       "use 343.80. Includes cemetery services. Excludes utility taxes and separate districts.",
}
FILTER = CUBE + (" and fsSectionId eq 20 and subAccountId in "
                 "(1307,1318,1519,1679,1691,1696,1701,1702,1706,1713,1738) and elementId ne null"
                 "&$select=mcag,year,subAccountId,elementId,totalAmountExclIntlSrvc&$count=true")
# FIT stores 359.00.00 as its own subaccount with no element beneath it.
NONCOURT = CUBE + (" and fsSectionId eq 20 and subAccountId eq 6300 and elementId eq null"
                   "&$select=mcag,year,subAccountId,totalAmountExclIntlSrvc&$count=true")
POLICE = CUBE.replace("expenditureObjectId eq null", "expenditureObjectId ne null") + (
    " and year le 2024 and fsSectionId eq 30 and subAccountId eq 2083 and elementId eq null"
    "&$select=mcag,year,expenditureObjectId,totalAmountExclIntlSrvc&$count=true")
OBJECTS = {"10": "Salaries", "20": "Benefits", "30": "Supplies", "40/50": "Services"}
URLS = {"elements": API + quote(FILTER, safe="()',$=&?"), "detail": API + "detail",
        "noncourt": API + quote(NONCOURT, safe="()',$=&?"), "police": API + quote(POLICE, safe="()',$=&?")}
CHECKS = {1519: 2419510425, 1696: 691352, 1701: 27601961, 1318: 35887234}


def fetch(url):
    req = Request(url, headers={"User-Agent": "civic-data-client/1.0", "Accept-Encoding": "gzip"})
    with urlopen(req, timeout=60) as response:
        data = response.read()
        if response.headers.get("Content-Encoding") == "gzip":
            data = gzip.decompress(data)
        return json.loads(data, parse_float=Decimal)


def read_local(file):
    with gzip.open(HERE.parent / "sao_filings" / file, "rt", newline="") as f:
        for row in csv.DictReader(f):
            if row["government_id"].startswith(("city:", "county:")):
                yield row


def main():
    with ThreadPoolExecutor(4) as pool:
        result, detail, noncourt, police = pool.map(fetch, URLS.values())
    check(detail["id"], 34, "FIT snapshot")
    check(detail["includedYears"], list(range(2015, 2026)), "FIT years")
    accounts = {a["id"]: a["logicalAccount"] for a in detail["accountDescriptors"]}
    roster = {(r["mcag"], int(r["period"])): r["government_id"] for r in read_local("filing_basis.csv.gz")}
    check(len(roster), 3440, "filings")
    check(len(set(roster.values())), 320, "cities and counties")
    measures = {label: mid for mid, (label, _) in PARENTS.items()}
    parents = {(r["government_id"], r["period"], measures[r["category"]]): r
               for r in read_local("figures.csv.gz")
               if r["measure_id"] == "sao_revenue" and r["category"] in measures}
    rows = result["value"]
    check(len(rows), result["@odata.count"], "all FIT elements")
    check(result.get("@odata.nextLink"), None, "unread page")
    check(len(rows), 65220, "snapshot 34 element count")
    check(noncourt["@odata.count"], 2337, "non-court subaccounts")
    check(len(noncourt["value"]), 2337, "complete non-court subaccounts")
    check(noncourt.get("@odata.nextLink"), None, "unread non-court page")
    rows.extend(dict(r, elementId=r["subAccountId"]) for r in noncourt["value"])
    check(len({(r["mcag"], r["year"], r["elementId"]) for r in rows}), len(rows), "unique elements")
    sums = defaultdict(Counter)
    seattle = Counter()
    for r in rows:
        code = accounts[r["elementId"]]
        check(code.startswith(accounts[r["subAccountId"]]), True, code)
        [mid] = [m for m, (_, prefixes) in PARENTS.items() if code.startswith(prefixes)]
        label = LABELS.get(code, LABELS.get(code[:3]))
        if not label and mid == "local_shared_state":
            label = "Other shared state revenue"
        if not label:
            raise ValueError(code)
        gov = roster[r["mcag"], r["year"]]
        sums[gov, str(r["year"]), mid][label] += r[AMOUNT]
        if gov == "city:seattle" and r["year"] == 2024:
            seattle[r["subAccountId"]] += r[AMOUNT]
    check(accounts[2083], "521", "law enforcement")
    check(police["@odata.count"], 9783, "police objects")
    check(len(police["value"]), police["@odata.count"], "complete police objects")
    check(police.get("@odata.nextLink"), None, "unread police page")
    check(len({(r["mcag"], r["year"], r["expenditureObjectId"]) for r in police["value"]}),
          9783, "unique police objects")
    police_parents = {(r["government_id"], r["period"], "local_police_spending"): r
                      for r in read_local("figures.csv.gz") if r["measure_id"] == "sao_spending"
                      and r["category"] == "Police and sheriff" and r["period"] <= "2024"}
    check(len(police_parents), 3035, "police filings")
    parents.update(police_parents)
    annual = defaultdict(Counter)
    for r in police["value"]:
        gov = roster[r["mcag"], r["year"]]
        label = OBJECTS.get(r["expenditureObjectId"], "Other")
        sums[gov, str(r["year"]), "local_police_spending"][label] += r[AMOUNT]
        annual[r["year"]][label] += r[AMOUNT]
    check(sorted(annual), list(range(2015, 2025)), "police years")
    for year, expected in [(2015, (1025, 352, 41, 406)), (2024, (1663, 591, 78, 752))]:
        check(tuple(round(annual[year][obj] / 1000000) for obj in OBJECTS.values()), expected, year)
    check(sums.keys() ^ parents.keys(), set(), "parent coverage")
    figures = []
    for key, parts in sums.items():
        row = parents[key]
        total = sum(parts.values())
        check(total, Decimal(row["value"]), key)
        for label, value in {"": total, **parts}.items():
            figures.append(dict(row, measure_id=key[2], category=label, value=format(value, "f")))
    for sub, expected in CHECKS.items():
        check(seattle[sub], expected, accounts[sub])
        print("Seattle 2024", accounts[sub], seattle[sub], "vs FIT", expected)
    source = dict(id=SID, title="City and county revenue and police spending by account", publisher="Washington State Auditor's Office",
                  url=URLS["elements"], urls={**URLS, "subtotals": json.loads(
                      (HERE.parent / "sao_filings/source.json").read_text())["urls"]["accounts"]},
                  retrieved_at=date.today().isoformat(), data_through="2025-12-31",
                  covers="FIT snapshot 34. Schedule 1 revenue and police spending (sections 20 and 30), excluding internal service and agency funds. "
                         "Each total repeats one local filing category. Do not add the two.",
                  leaves_out="No special districts or missing accounts. 2025 filings are provisional. "
                             "Camera tickets and electricity alone cannot be isolated.",
                  update_cadence="Annual filings with revisions", bars=LABELS,
                  reconciliation={"parents": len(parents), "unmatched": 0, "difference_usd": 0})
    definitions = [dict(id=mid, label=label + " by account", basis="filed_actual", unit="usd",
                        definition=DEFINITIONS[mid], source_id=SID) for mid, (label, _) in PARENTS.items()]
    definitions.append(dict(id="local_police_spending", label="Police and sheriff spending by type",
                            basis="filed_actual", unit="usd", source_id=SID,
                            definition="BARS 521, 2015 to 2024. Salaries include wages (10), benefits are personnel benefits (20), "
                            "supplies are object 30 and services are 40/50. Other covers any remaining objects. "
                            "Only filed amounts appear. Contract payments can also appear in another government's spending."))
    notes = [
        dict(government_id="county:grant", measure_id="local_shared_state", category="Multimodal transportation for counties",
             period="2024", kind="series_break",
             note="Grant reported $6.54 million here and no county fuel tax line. In 2023 it reported $307,175 here and $6.38 million in fuel tax. A coding change is possible. The amounts remain as filed."),
        *[dict(government_id=gov, measure_id="local_shared_state", category="Multimodal transportation for cities",
               period=year, kind="context", note=message) for gov, year, message in [
            ("city:olympia", "2023", "Olympia reported $3.32 million, between years with less than $74,000 each. The reason is unknown."),
            ("city:sumner", "2021", "Sumner reported $1.47 million, between years with less than $21,000 each. The reason is unknown."),
        ]],
    ]
    write_source(source, definitions, figures, notes=notes)
    print(len(figures), "figures,", len(parents), "parents, $0 difference")


if __name__ == "__main__":
    main()
