"""What Washington households pay in taxes at different incomes, from three official models. Needs pdftotext.

No agency publishes this every year. Each table here is a model with its own year, its own list of taxes and its own
incomes, so never join two of them into one line.
"""
import re
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from state_operating_budget.fiscal import check, contract, fetch

SID = HERE.name
DOR = "https://dor.wa.gov/sites/default/files/2022-02/"
FILES = {
    "notes": DOR + "TaxStructureWorkGroupTechnicalNotes2020.pdf",
    "report": DOR + "TaxStructureWorkGroupPrelimReport2020.pdf",
    "model": DOR + "HouseholdTaxBurdenModelReview_20200220.pdf",
    "cities": "https://ora-cfo.dc.gov/sites/default/files/dc/sites/ora-cfo/documents/2023%2051City%20Study_FINAL.pdf",
}
LATER = [0, 17000, 30000, 44000, 58000, 74000, 92000, 115000, 146000, 208000]   # 2017 income, Exhibit 26
EARLIER = [0, 15000, 25000, 35000, 45000, 55000, 70000, 85000, 105000, 140000]   # 2014 income, Table A2
CITIES = [("Seattle", "WA"), ("Portland", "OR"), ("Boise", "ID")]
PARTS = {"income": "income tax", "property": "property tax, or part of rent", "sales": "sales tax", "car": "gas and car taxes"}
CITY = {25000: (7288, 29.2), 50000: (7862, 15.7), 75000: (5907, 7.9), 100000: (7173, 7.2), 150000: (9270, 6.2), 250000: (13799, 5.5)}


def text(name):
    return subprocess.run(["pdftotext", "-layout", "-", "-"], input=fetch(FILES[name]), capture_output=True, check=True).stdout.decode()


def numbers(line):
    return [float(n.replace(",", "")) for n in re.findall(r"\d[\d,]*\.?\d*", line)]


def groups(floors):
    """Income groups in words. The lowest one starts at zero and the highest has no top."""
    names = [f"${low:,} to ${high:,}" for low, high in zip(floors, floors[1:])]
    return [f"Under ${floors[1]:,}", *names[1:], f"Over ${floors[-1]:,}"]


def main():
    with ThreadPoolExecutor(max_workers=2) as pool:   # three of the four files are on one site
        pages = dict(zip(FILES, pool.map(text, FILES)))
    rows = []

    def add(measure, category, period_type, period, value):
        rows.append(dict(government_id="wa", measure_id=measure, category=category, period_type=period_type, period=period, value=value,
                         status="final", data_through=""))

    # Exhibit 26: state taxes, averages for the two years of the 2017-19 budget.
    table = pages["notes"][pages["notes"].rindex("EXHIBIT 26."):][:3000]
    check("income groups", numbers(re.search(r"2017 Household Income([^\n]*)", table)[1]), [float(n) for n in LATER])
    amounts, shares = [numbers(line) for line in re.findall(r"Current Law([^\n]*)", table)[:2]]
    check("printed amounts", (len(amounts), amounts[1], amounts[-1]), (10, 4041.0, 17876.0))
    check("printed shares", shares, [0.0, 8.2, 6.5, 5.7, 5.1, 4.7, 4.2, 3.7, 3.3, 1.8])
    check("Exhibit 17 says these are state taxes", "estimates are inclusive of state taxes only" in " ".join(pages["report"].split()), True)
    # The report never says so, but the dollars are totals for the two-year budget. Only then do they fit the printed shares:
    # half of the amount, divided by the share, has to be an income inside the group.
    for low, high, amount, share in list(zip(LATER, [*LATER[1:], 10**9], amounts, shares))[1:]:
        if not low <= amount / 2 / (share / 100) <= high:
            raise ValueError(f"the amount for incomes from ${low:,} is not a two-year total")
    for name, amount, share in list(zip(groups(LATER), amounts, shares))[1:]:   # the lowest group's share is not measured
        add("household_state_taxes", name, "biennium", "2017-19", amount)
        add("household_state_tax_share", name, "biennium", "2017-19", share)

    # Table A2: state and local taxes together, 2014.
    table = pages["model"][pages["model"].rindex("Table A2: Output of the 2014"):]
    check("Table A2 covers state and local taxes", "Major State and Local Taxes" in table, True)
    totals = numbers(re.search(r"Total Tax ([^\n]*)", table)[1])
    shares = numbers(re.search(r"Tax as % of Income([^\n]*)", table)[1])
    check("2014 shares", shares, [26.5, 14.2, 11.5, 10.0, 9.5, 8.9, 8.3, 7.8, 7.3, 5.9])
    parts = [numbers(re.search(name + r"([^\n]*)", table)[1]) for name in (
        "Retail Sales Tax", "Alcoholic Beverages Taxes", "Cigarette & Tobacco Taxes", "Insurance Premiums Tax", "Gasoline Tax", "Public Utility Taxes",
        "Property Tax")]
    for i, name in enumerate(groups(EARLIER)):
        if abs(sum(part[i] for part in parts) - totals[i]) > 3:
            raise ValueError(f"2014 taxes do not add up for {name}")
        add("household_all_taxes", name, "calendar_year", "2014", totals[i])
        add("household_all_tax_share", name, "calendar_year", "2014", shares[i])

    # Tables 1a to 1f: a made-up family of three in Seattle, 2023.
    lines = [numbers(line) for line in re.findall(r"\n\s*\d+\s+Seattle\s+WA\s+-([^\n]*%)", pages["cities"])]
    for (income, printed), line in zip(CITY.items(), lines, strict=True):
        check(f"Seattle at {income}", (line[-2], line[-1]), tuple(map(float, printed)))
        if abs(sum(line[:-2]) - line[-2]) > 2 or abs(100 * line[-2] / income - line[-1]) > 0.06:
            raise ValueError(f"Seattle at {income}: the columns moved")
        add("seattle_family_tax_share", f"${income:,}", "calendar_year", "2023", line[-1])

    # The same tables for the largest city in each state next door. Dashes mean the state has no such tax. Parentheses are refunds.
    for city, state in CITIES:
        lines = re.findall(rf"\n\s*\d+\s+{city}\s+{state}\s([^\n]*%)[ ]*(?=\n)", pages["cities"])
        for income, line in zip(CITY, lines, strict=True):
            cells = [-float(c.strip("()").replace(",", "")) if "(" in c else 0.0 if c == "-" else float(c.replace(",", ""))
                     for c in re.findall(r"\([\d,]+\)|[\d,]+(?:\.\d+)?(?=%|\s)|(?<=\s)-(?=\s)", " " + line)]
            check(f"{city} at {income}: columns", len(cells), 6)
            if abs(sum(cells[:4]) - cells[4]) > 2 or abs(100 * cells[4] / income - cells[5]) > 0.06:
                raise ValueError(f"{city} at {income}: the columns do not add up")
            add("city_family_tax", f"{city}, ${income:,}", "calendar_year", "2023", cells[4])
            for part, value in zip(PARTS, cells):
                add(f"city_family_tax_{part}", f"{city}, ${income:,}", "calendar_year", "2023", value)

    dor = "Washington Department of Revenue model for the Tax Structure Work Group. "
    left_out = "It counts sales, property, gas, alcohol, tobacco, insurance and utility taxes. It leaves out taxes that businesses pay and pass on, and property tax that landlords pass on in rent. "
    measures = [
        dict(id="household_state_taxes", source_id=SID, label="State taxes the average household pays in two years, by income", unit="usd", basis="context",
             definition=dor + "Technical notes, Exhibit 26, current law. State taxes only. " + left_out + "By 2017 income. "
                        "These are totals for the two years of the 2017-19 budget. Halve them for one year. The report does not say this in so many words, but only two-year "
                        "totals fit the shares it prints beside them, in all nine groups."),
        dict(id="household_state_tax_share", source_id=SID, label="State taxes as a share of household income, by income", unit="percent", basis="context",
             definition=dor + "Technical notes, Exhibit 26, current law. State taxes only. " + left_out +
                        "Yearly average for the 2017-19 budget, by 2017 income. There is no share for the lowest group, whose incomes the model cannot measure well."),
        dict(id="household_all_taxes", source_id=SID, label="State and local taxes the average household pays, by income", unit="usd", basis="context",
             definition=dor + "Model review, February 2020, Table A2. State and local taxes together. " + left_out + "For 2014, by 2014 income."),
        dict(id="household_all_tax_share", source_id=SID, label="State and local taxes as a share of household income, by income", unit="percent", basis="context",
             definition=dor + "Model review, February 2020, Table A2. State and local taxes together. " + left_out + "For 2014, by 2014 income."),
        dict(id="seattle_family_tax_share", source_id=SID, label="State and local taxes for an example family in Seattle, by income", unit="percent", basis="context",
             definition="District of Columbia, Office of Revenue Analysis, 2023 Tax Rates and Tax Burdens, Tables 1a to 1f. A made-up family of three. Counts property, "
                        "sales and car taxes. The study treats part of rent as property tax and assumes the families with $25,000 and $50,000 rent. "
                        "It is not an average of real households."),
    ]
    family = ("District of Columbia, Office of Revenue Analysis, 2023 Tax Rates and Tax Burdens, Tables 1a to 1f. A made-up family of three, two of them earning wages in the city "
              "where they live. State and local income, property, sales, gas and car taxes. Families with $25,000 and $50,000 are assumed to rent, and 20 percent of the "
              "median rent is counted as property tax. Families with more are assumed to own a home worth more as their income rises. The study does not count alcohol, tobacco, "
              "utility or business taxes, or Washington's yearly refund for working families. The study says not to compare its years. ")
    measures.append(dict(id="city_family_tax", source_id=SID, label="State and local taxes for an example family in Seattle, Portland and Boise", unit="usd", basis="context",
                         definition=family + "The category is the city and the family's yearly income."))
    measures += [dict(id=f"city_family_tax_{part}", source_id=SID, label=f"Example family in Seattle, Portland and Boise: {words}", unit="usd", basis="context",
                      definition=family + f"This is the {words}. Below zero is a refund.") for part, words in PARTS.items()]
    source = dict(
        id=SID, title="What households pay in taxes, by income", publisher="Washington Department of Revenue and District of Columbia Office of Revenue Analysis",
        url="https://dor.wa.gov/about/tax-structure-work-group-archives", files=FILES, retrieved_at=date.today().isoformat(), data_through="2023",
        update_cadence="Not regular. The state has published no newer table with its method",
        covers="Estimated state and local taxes at different household incomes: the state's models for 2014 and 2017-19, and a 2023 example family in Seattle, Portland and Boise.",
        leaves_out="Federal taxes, taxes that businesses pass on in what they charge, the tax on capital gains, and the yearly credit for working families.")
    folder = contract.write_source(source, measures, rows, [dict(id="wa", kind="state", name="Washington", county="")], [])
    check("contract", contract.problems([contract.read_source(folder)]), [])
    print(len(rows), "figures")


if __name__ == "__main__":
    main()
