"""What kinds of costs cities and counties report under homeless services, from the State Auditor's FIT data.

Objects 10 and 20 are the pay and benefits of the government's own staff. Object 40/50 is services it paid someone else for.
"""
import sys
from collections import Counter
from datetime import date
from decimal import Decimal
from pathlib import Path
from urllib.parse import quote

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1]))
from contract import write_source
from sources.local_account_detail.extract import fetch, read_local
from sources.sao_filings.extract import API, AMOUNT, CUBE, check

ACCOUNT = 9243
YEARS = (2019, 2024)
OBJECTS = {"10": "Pay of their own staff", "20": "Benefits of their own staff", "30": "Supplies", "40/50": "Services bought from others"}
QUERY = CUBE.replace("expenditureObjectId eq null", "expenditureObjectId ne null") + (
    f" and year in ({','.join(map(str, YEARS))}) and fsSectionId eq 30 and subAccountId eq {ACCOUNT} and elementId eq null"
    "&$select=mcag,year,expenditureObjectId,totalAmountExclIntlSrvc&$count=true")
URL = API + quote(QUERY, safe="()',$=&?")


def main():
    detail, result = fetch(API + "detail"), fetch(URL)
    check(detail["id"], 34, "FIT snapshot")
    check({a["id"]: a["logicalAccount"] for a in detail["accountDescriptors"]}[ACCOUNT], "56540", "homeless services account")
    rows = result["value"]
    check(len(rows), result["@odata.count"], "all rows")
    check(result.get("@odata.nextLink"), None, "unread page")
    sums = {year: Counter() for year in YEARS}
    for r in rows:
        sums[r["year"]][OBJECTS.get(r["expenditureObjectId"], "Other")] += r[AMOUNT]
    figures = []
    for year, parts in sums.items():
        total = sum(parts.values())
        filed = sum(Decimal(r["value"]) for r in read_local("figures.csv.gz")
                    if r["measure_id"] == "sao_spending" and r["category"] == "Homeless services" and r["period"] == str(year))
        check(total, filed, f"{year} total in sao_filings")
        for label, value in {"": total, **parts}.items():
            figures.append(dict(government_id="wa", measure_id="local_homeless_costs", category=label, period_type="calendar_year", period=str(year),
                                value=format(value, "f"), status="final", data_through=""))
            print(year, label or "total", value)
    source = dict(id=HERE.name, title="City and county homeless services by kind of cost", publisher="Washington State Auditor's Office", url=URL,
                  urls={"objects": URL, "detail": API + "detail"}, retrieved_at=date.today().isoformat(), data_through="2024-12-31", update_cadence="Annual filings with revisions",
                  covers="FIT snapshot 34, BARS account 565.40, homeless services, every city and county that filed an amount, by object of spending.",
                  leaves_out="Special districts and the regional homelessness authority. Money can be counted twice when one government pays another. It does not show what the paid groups spent on their own offices.")
    measures = [dict(id="local_homeless_costs", source_id=HERE.name, label="City and county homeless services by kind of cost", unit="usd", basis="filed_actual",
                     definition="BARS 565.40 in calendar years, cities and counties added together. Object 10 is salaries, 20 is benefits, 30 is supplies and 40/50 is services, "
                                "which includes contracts and payments to other governments. Not adjusted for payments between governments.")]
    write_source(source, measures, figures)


if __name__ == "__main__":
    main()
