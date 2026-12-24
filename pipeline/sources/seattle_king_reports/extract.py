"""What Seattle and King County spent by function, from the ten-year tables in their audited annual reports.

The State Auditor's filings can't show this for these two. Both changed how they sort costs, and Seattle added large employee
benefit costs to its filing. Their audited reports sort ten years in one table. Both tables leave out businesses such as power,
water, sewer and Metro buses. Needs pdftotext. Run with SSL_CERT_FILE set to a current CA bundle.
"""
import re
import subprocess
import sys
from datetime import date
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parents[1]), str(HERE.parent)]
from contract import write_source
from state_operating_budget.fiscal import check, fetch

SID = HERE.name
SEATTLE = "https://seattle.gov/documents/departments/cityfinance/financialservices/cafr/2024%20annual%20rep%20-%20city%20of%20seattle.pdf"
# The ten-year table in Seattle's 2023 and 2024 reports is a year off from 2021 back. It shows 2020 spending under 2021, and 2012 under 2015.
# Each year here comes from a report whose table agrees with its own audited statement for the year on its cover. None has a sound 2021.
CAFR = "https://www.seattle.gov/documents/Departments/CityFinance/FinancialServices/CAFR/comprehensive-annual-financial-report-"
SEATTLE_REPORTS = [
    # report, first page to read, the years its first table page covers, the years to keep, and total spending in thousands from its audited statements
    (SEATTLE, 280, range(2024, 2019, -1), (2024, 2023, 2022), {2024: 3_735_929}),
    (CAFR + "2020.pdf", 200, range(2020, 2015, -1), (2020, 2019, 2018, 2017, 2016), {2020: 2_746_311}),
    (CAFR + "2016.pdf", 200, range(2016, 2011, -1), (2015,), {2016: 2_142_936, 2015: 1_939_721}),
]
KING = ("https://cdn.kingcounty.gov/-/media/king-county/depts/executive-services/finance-business-operations/financial-management/"
        "financial-reports/acfr/2024-acfr-en.pdf?rev=2d1410c497ab417495239b50e0bd94f1&hash=EE9FA4868252CBB05DBEFCA7DFDFD87D")
FUNCTIONS = ["General government", "Judicial", "Public safety", "Law, safety and justice", "Physical environment", "Transportation",
             "Economic environment", "Health and human services", "Culture and recreation"]
DEBT = ("Principal", "Interest", "Bond issuance cost", "Other", "Redemption of long-term debt", "Other debt service costs")
CONSTRUCTION = "Construction and large purchases"


def pages(url, first):
    pdf = fetch(url)
    return subprocess.run(["pdftotext", "-layout", "-f", str(first), "-", "-"], input=pdf, capture_output=True, check=True).stdout.decode("utf-8", "replace")


def amounts(line, count):
    """Thousands of dollars at the end of a line. A dash is zero."""
    found = [0 if n == "—" or n == "-" else int(n.replace(",", "")) for n in re.findall(r"(?<=\s)(?:[\d,]+|—|-)(?=\s|$)", line)]
    return found if len(found) == count else None


def seattle():
    out = {}
    for url, first, years, keep, audited in SEATTLE_REPORTS:
        table = seattle_table(pages(url, first), years, audited)
        out |= {key: value for key, value in table.items() if int(key[0]) in keep}
    return out


def seattle_table(words, years, audited):
    out, section, sums = {}, "", {y: 0 for y in years}
    block = re.search(r"CHANGES IN FUND BALANCES OF GOVERNMENTAL FUNDS\s*\nPage 1 of 2.*?Total Expenditures[^\n]*", words, re.S)[0]
    for line in block[block.index("EXPENDITURES"):].splitlines():
        name = re.split(r"\s{2,}|\$", line.strip())[0]
        if name in ("Current", "Capital Outlay", "Debt Service"):
            section = name
            continue
        row = amounts(line, 5)
        if not row:
            continue
        if name == "Total Expenditures":
            check("Seattle totals", row, [sums[y] for y in years])
            check("Seattle audited totals", {y: row[list(years).index(y)] for y in audited}, audited)
            continue
        for year, value in zip(years, row):
            sums[year] += value
            if section != "Debt Service":
                label = CONSTRUCTION if section == "Capital Outlay" else name.capitalize()
                out[str(year), label] = out.get((str(year), label), 0) + value
    return out


def king():
    words = pages(KING, 285)
    block = re.search(r"CHANGES IN FUND BALANCES[^\n]*\n.*?\n(Expenditures\s*\n.*?Total expenditures[^\n]*)", words, re.S)[1]
    years, out, sums = range(2015, 2025), {}, {y: 0 for y in range(2015, 2025)}
    for line in block.splitlines():
        name = re.split(r"\s{2,}|\$", line.strip())[0]
        row = amounts(line, 10)
        if not row:
            continue
        if name == "Total expenditures":
            check("King County total", row, [sums[y] for y in years])
            continue
        for year, value in zip(years, row):
            sums[year] += value
            if name not in DEBT:
                out[str(year), CONSTRUCTION if name == "Capital outlay" else name] = value
    return out


def main():
    figures = []
    for gov, table in (("city:seattle", seattle()), ("county:king", king())):
        labels = {label for _, label in table}
        if labels - set(FUNCTIONS) - {CONSTRUCTION}:
            raise ValueError(f"{gov}: new lines {labels}")
        for year in sorted({year for year, _ in table}):
            parts = {label: table[year, label] * 1000 for label in sorted(labels)}
            for label, value in {"": sum(parts.values()), **parts}.items():
                figures.append(dict(government_id=gov, measure_id="audited_spending_by_function", category=label, period_type="calendar_year",
                                    period=year, value=value, status="final", data_through=""))
    source = dict(
        id=SID, title="Seattle and King County audited yearly reports", publisher="City of Seattle and King County", url="https://seattle.gov/city-finance/financial-and-audit-reports/annual-financial-reports/annual-comprehensive-financial-report",
        files=dict(seattle=SEATTLE, seattle_2020=CAFR + "2020.pdf", seattle_2016=CAFR + "2016.pdf", king=KING), retrieved_at=date.today().isoformat(), data_through="2024", update_cadence="Yearly",
        covers="Ten-year tables of spending from governmental funds by function, 2015 to 2024, in the 2024 annual reports: Table S-4 for Seattle and Changes in Fund Balances for King County. Seattle's 2015 is from its 2016 report and 2016 to 2020 from its 2020 report, because the table in its 2024 report is a year off from 2021 back. Seattle has no 2021.",
        leaves_out="Businesses such as power, water, sewer, garbage, the airport and Metro buses, and debt payments. Some lines moved between functions around 2016.")
    measures = [dict(id="audited_spending_by_function", source_id=SID, label="Audited spending by function", basis="filed_actual", unit="usd",
                     definition="Current spending from governmental funds by function, with construction and large purchases on a line of its own. Economic environment is mostly "
                                "housing, jobs and community development. Debt payments are left out.")]
    write_source(source, measures, figures)
    for f in figures:
        if f["period"] in ("2015", "2024"):
            print(f["government_id"], f["category"] or "total", f["period"], f["value"] // 1000)


if __name__ == "__main__":
    main()
