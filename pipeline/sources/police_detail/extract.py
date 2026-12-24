"""Police spending by activity, police work done for others and large police purchases, from State Auditor filings.

The activity lines add up to the police totals in sao_filings to the dollar. Run with SSL_CERT_FILE set to a current
CA bundle.
"""
import sys
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from decimal import Decimal
from pathlib import Path
from urllib.parse import quote

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1]))
from contract import write_source
from sources.local_account_detail.extract import fetch, read_local
from sources.sao_filings.extract import AMOUNT, API, CUBE, check

SID = HERE.name
ACTIVITIES = {"52110": "Administration", "52120": "Police operations", "52130": "Crime prevention", "52140": "Training",
              "52150": "Facilities", "52170": "Traffic policing", "52180": "Property and evidence room"}
PICK = "&$select=mcag,year,elementId,totalAmountExclIntlSrvc&$count=true"
QUERIES = {
    "activity": CUBE + " and year le 2024 and fsSectionId eq 30 and subAccountId eq 2083 and elementId ne null" + PICK,
    "for_others": CUBE + " and year le 2024 and fsSectionId eq 20 and elementId eq 6121" + PICK,
    "large": CUBE + " and year le 2024 and fsSectionId eq 35 and elementId eq 2921" + PICK,
}
URLS = {name: API + quote(query, safe="()',$=&?") for name, query in QUERIES.items()} | {"detail": API + "detail"}


def main():
    with ThreadPoolExecutor(3) as pool:
        result = dict(zip(URLS, pool.map(fetch, URLS.values())))
    detail = result.pop("detail")
    check(detail["id"], 34, "FIT snapshot")
    codes = {a["id"]: a["logicalAccount"] for a in detail["accountDescriptors"]}
    check((codes[6121], codes[2921], codes[2083]), ("3421000", "59421", "521"), "account codes")
    for name, page in result.items():
        check(len(page["value"]), page["@odata.count"], f"all {name} rows")
        check(page.get("@odata.nextLink"), None, f"unread {name} page")
    roster = {(r["mcag"], int(r["period"])): r["government_id"] for r in read_local("filing_basis.csv.gz")}
    parents = {(r["government_id"], r["period"]): r for r in read_local("figures.csv.gz")
               if r["measure_id"] == "sao_spending" and r["category"] == "Police and sheriff" and r["period"] <= "2024"}
    check(len(parents), 3035, "police filings")
    figures, sums, spent = [], Counter(), Counter()

    def add(row, measure, category):
        gov, year = roster[row["mcag"], row["year"]], str(row["year"])
        figures.append(dict(government_id=gov, measure_id=measure, category=category, period_type="calendar_year", period=year,
                            value=format(row[AMOUNT], "f"), status="final", data_through=""))
        sums[measure, year] += row[AMOUNT]
        return gov, year

    for row in result["activity"]["value"]:
        spent[add(row, "local_police_activity", ACTIVITIES[codes[row["elementId"]]])] += row[AMOUNT]
    check(spent.keys() ^ parents.keys(), set(), "the same filings")
    for key, total in spent.items():
        check(total, Decimal(parents[key]["value"]), key)
    for name, measure in (("for_others", "local_police_for_others"), ("large", "local_police_large_purchases")):
        for row in result[name]["value"]:
            add(row, measure, "")
    check({p["period_type"] for p in parents.values()}, {"calendar_year"}, "period type")
    # Rounded to a million, as first read from snapshot 34.
    for measure, year, millions in (("local_police_activity", "2024", 3084), ("local_police_for_others", "2017", 170),
                                    ("local_police_for_others", "2024", 275), ("local_police_large_purchases", "2024", 73)):
        check(round(sums[measure, year] / 1_000_000), millions, f"{measure} {year}")
    source = dict(
        id=SID, title="City and county police spending by activity", publisher="Washington State Auditor's Office",
        url="https://portal.sao.wa.gov/FIT/", urls=URLS, retrieved_at=date.today().isoformat(), data_through="2024",
        covers="FIT snapshot 34, 2015 to 2024. Police and sheriff spending (BARS 521) by activity, what governments were paid for "
               "police work (342.10), and large police purchases (594.21).",
        leaves_out="Special districts and missing filings. Departments decide what counts as administration. 2025 filings are provisional.",
        update_cadence="Annual filings with revisions")
    measures = [
        dict(id="local_police_activity", source_id=SID, label="Police and sheriff spending by activity", basis="filed_actual", unit="usd",
             definition="BARS 521 by element. Administration (521.10) is general costs not tied to one police service, including civil service "
                        "and disability programs. Police operations (521.20) includes payments to dispatch vendors. Adds up to the police total."),
        dict(id="local_police_for_others", source_id=SID, label="Money received for police work", basis="filed_actual", unit="usd",
             definition="BARS 342.10. Payments from cities that hire the sheriff or a neighbor, and fees from the public such as event security. "
                        "The two cannot be separated. King County first reported its city contracts here in 2017."),
        dict(id="local_police_large_purchases", source_id=SID, label="Large police purchases", basis="filed_actual", unit="usd",
             definition="BARS 594.21. Vehicles, buildings and other long-lasting purchases, outside police spending in sao_filings."),
    ]
    notes = [dict(government_id="county:king", measure_id="local_police_for_others", category="", period="2017", kind="series_break",
                  note="King County reported $6.6 million in 2016 and $72.1 million in 2017. It appears to have moved its police contracts to this account.")]
    write_source(source, measures, figures, notes=notes)
    print(len(figures), "figures.", *(f"{m} {y}: {v:,.0f}" for (m, y), v in sorted(sums.items()) if y in ("2015", "2024")), sep="\n  ")


if __name__ == "__main__":
    main()
