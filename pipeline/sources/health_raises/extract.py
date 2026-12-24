"""What the state's health and long-term care programs spend in all money, and what lawmakers' raises and new services cost in a year.

Spending is from Fiscal WA, one report at a time because the site is slow. The raises and services come from two places.
law_2025.tsv lists the ones the final 2023-25 budget law prices for the year ending June 2025, found by the law's own words.
items.tsv lists the rest, single items of $4 million or more in the Legislature's budget notes, with the months of the budget
each one covered. Dividing by the months gives a yearly amount. Left out: items that mix raises with something else, only pay
for more people, replace federal money or fines, were one-time, or opened in stages the notes don't price. A * in items.tsv
stands for the surname in a court case. Needs pdftotext.
"""
import csv
import html
import re
import sys
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from fnmatch import fnmatchcase
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from care_costs import extract as notes
from state_agency_detail import extract as fiscal
from state_operating_budget.fiscal import check, contract, fetch

SID = HERE.name
notes.PROGRAMS.update({p: "Department of Social and Health Services" for p in ("Developmental Disabilities", "Mental Health")})
HEALTH = {"Health Care Authority": {"Medical Assistance": "Medical care", "Mental Health": "Mental health treatment", "Alcohol And Substance Abuse": "Drug and alcohol treatment"},
          "Social and Health Services": {"Long-Term Care": "Long-term care", "Developmental Disabilities": "Care for people with developmental disabilities", "Mental Health": "State mental hospitals"}}
ALL_MONEY = "Total Budgeted (TOT-B)"
LAW = "https://lawfilesext.leg.wa.gov/biennium/2025-26/Htm/Bills/Session%20Laws/Senate/5167-S.SL.htm"
YEAR_AMOUNT = r"\$([\d,]+) of the general fund — state appropriation for fiscal year 2025"
# Programs the page names, each from one or more lines in the two lists: words from the law, or the year and title of an item.
PROGRAMS = {
    "Coverage for some immigrants": ["to implement a program with coverage comparable"],
    "72 beds at Olympic Heritage hospital": ["to operate 72 beds"],
    "More paid hours of home care": ["2021 Shared Benefit Adjustment"],
    "Letting people in home care keep more income": ["2022 Increase In-Home PNA"],
    "Recovery navigators": ["statewide recovery navigator program"],
    "38 more beds at the two state hospitals": ["an additional 30 beds", "an additional eight beds"],
    "Mental health crisis teams": ["mobile crisis response team capacity"],
}


def spending():
    """All-money spending by program and year. The programs must add up to the printed total for the agency."""
    for agency, wanted in HEALTH.items():
        found, _ = fiscal.programs(fiscal.export(fiscal.PROGRAMS, ALL_MONEY, agency, "Fiscal Year"), fiscal.YEARS, "Total")
        for program, name in wanted.items():
            yield name, [round(float(v) * 1000) for v in found[program]]


def listed_in(name):
    with open(HERE / name, newline="") as file:
        return list(csv.DictReader(file, delimiter="\t"))


def year_amounts(lines):
    """What the final budget law sets aside for each line in the year ending June 2025. The words must appear once in their section."""
    law = " ".join(html.unescape(re.sub(r"<[^>]+>", " ", fetch(LAW).decode("utf-8-sig"))).split())
    for line in lines:
        number = int(line["section"])
        section = law[law.index(f"Sec. {number}."):law.index(f"Sec. {number + 1}.")]
        check(line["words"], section.count(line["words"]), 1)
        start = section.index(line["words"])
        amount = re.findall(YEAR_AMOUNT, section[max(0, start - 230):start])
        check(f"{line['words']}: one amount", len(amount), 1)
        yield int(amount[0].replace(",", ""))


def main():
    tagged, priced = listed_in("items.tsv"), listed_in("law_2025.tsv")
    years = sorted({int(r["notes"]) for r in tagged})

    def read():
        """The spending reports and the budget notes are on one site, so ask for one thing at a time."""
        listed = {year: notes.items(notes.text(notes.NOTES.format(year)), year) for year in years}
        return listed, list(spending())

    with ThreadPoolExecutor(max_workers=2) as pool:
        reading, law = pool.submit(read), pool.submit(lambda: list(year_amounts(priced)))
        (listed, spent), amounts = reading.result(), law.result()

    def figure(measure, name, period, value):
        return dict(government_id="wa", measure_id=measure, category=name, period_type="fiscal_year", period=period, value=value, status="final", data_through="")

    rows = [figure("health_all_money", name, year.replace(" ", ""), v) for name, values in spent for year, v in zip(fiscal.YEARS, values)]

    totals, programs = defaultdict(float), defaultdict(float)

    def count(r, words, amount):
        totals[f"{r['kind']} / {r['care']}"] += amount
        for name, wanted in PROGRAMS.items():
            if any(w in words for w in wanted):
                programs[name] += amount

    for r, amount in zip(priced, amounts):
        count(r, r["words"], amount)
    for r in tagged:
        title, (state, _) = listed[int(r["notes"])][r["program"], int(r["item"])]
        check(f"{r['notes']} {r['program']} item {r['item']}", fnmatchcase(title.replace("’", "'"), r["name"].replace("’", "'")), True)
        if abs(state) < 4_000:
            raise ValueError(f"{r['name']} is too small to list")
        count(r, f"{r['notes']} {title}", state * 1000 * 12 / int(r["months"]))
    check("groups", len(totals), 10)
    rows += [figure("health_added", name, "FY2025", round(v)) for name, v in sorted(totals.items())]
    check("programs", (len(programs), programs["Coverage for some immigrants"], programs["38 more beds at the two state hospitals"]), (len(PROGRAMS), 70_400_000, 19_698_000))
    rows += [figure("health_programs", name, "FY2025", round(v)) for name, v in programs.items()]
    raises, services = (sum(v for k, v in totals.items() if k.startswith(kind)) for kind in ("Raises", "New or bigger services"))
    if not (1.1e9 < raises < 1.2e9 and 5.2e8 < services < 5.9e8):
        raise ValueError(f"raises {raises} and services {services} moved; read the items again")

    measures = [
        dict(id="health_all_money", source_id=SID, label="Health and long-term care spending, all money", unit="usd", basis="filed_actual",
             definition="Fiscal WA Expenditure History by Agency, Total Budgeted (TOT-B). Includes federal money and other accounts. Leaves out the cost of running the Health Care Authority."),
        dict(id="health_added", source_id=SID, label="Raises and new services in one year's budget, added since 2019", unit="usd", basis="enacted_budget",
             definition="Our estimate, for a year at 2025 levels. State money from the main accounts. Where the final 2023-25 budget law, chapter 424, Laws of 2025, sets an amount for the year ending June 2025, we use it. For the rest we "
                        "add up single items of $4 million or more in the Legislative Budget Notes from 2019 to 2025 and divide each by the months it covered. It leaves out lines that mix raises with other things, lines that only pay for more "
                        "people, lines that replace federal money or fines, one-time money, and openings in stages. Some raises for state workers include one-time bonuses. These are amounts set aside, not spending. They overlap with growth in the number of people."),
        dict(id="health_programs", source_id=SID, label="What some new or bigger health programs were budgeted for a year", unit="usd", basis="enacted_budget",
             definition="From the same lines. Coverage for some immigrants, Olympic Heritage, recovery navigators, state hospital beds and crisis teams are what the final law set aside for the year ending June 2025. "
                        "More paid hours of home care is the yearly average in the 2021-23 budget. Letting people in home care keep more income is the year ending June 2023."),
    ]
    source = dict(
        id=SID, title="Health and long-term care: spending, raises and new services", publisher=fiscal_publisher(), url=fiscal.SITE + fiscal.PROGRAMS,
        reports={**{f"budget notes {y}": notes.NOTES.format(y) for y in years}, "final 2023-25 budget law": LAW}, retrieved_at=date.today().isoformat(), data_through="2025-06",
        update_cadence="Each year for spending, each spring for the budget notes",
        covers="All-money spending on six health and long-term care programs since 2014, and what the bigger raises and services added since 2019 were budgeted for a year.",
        leaves_out="Items under $4 million, lines that mix raises with other things, the cost of running the programs, and how much of the money set aside was spent.")
    folder = contract.write_source(source, measures, rows, [dict(id="wa", kind="state", name="Washington", county="")])
    check("contract", contract.problems([contract.read_source(folder)]), [])
    for r in rows:
        if r["period"] in ("FY2019", "FY2025"):
            print(r["measure_id"], r["category"], r["period"], round(r["value"] / 1e6, 1))
    print("raises", round(raises / 1e6), "services", round(services / 1e6))


def fiscal_publisher():
    return "Washington Legislature (LEAP) and Office of Financial Management"


if __name__ == "__main__":
    main()
