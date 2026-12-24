"""The five insurers that run most Apple Health plans: profit or loss, premiums, claims, members, and the hospital money they pass on.

Needs pdftotext. Profit, premiums and claims are for the whole company, so they include other insurance it sells.
The share spent on care is for Apple Health alone. Members come from two official counts, one for January 2014 and one for
January 2026. The state replaces the second file every month and it holds 13 months, so January 2026 leaves it in 2027.
"""
import io
import re
import subprocess
import sys
import zipfile
from datetime import date
from pathlib import Path
from xml.etree import ElementTree

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from state_operating_budget.fiscal import check, contract, fetch, parallel

SID = HERE.name
OIC = "https://www.insurance.wa.gov/sites/default/files/"
PAGE = "https://www.insurance.wa.gov/about-us/reports/market-information-reports"
MARKET = {
    "2021": OIC + "2024-10/2021-market-information-report.pdf", "2022": OIC + "2024-10/2022-market-information-report.pdf",
    "2023": OIC + "2024-10/full-2023-annual-market-report.pdf", "2024": OIC + "2024-09/full-market-report.pdf",
    "2025": OIC + "2026-07/2025-market-information-report.pdf",
}
HCA = "https://www.hca.wa.gov/assets/"
CARE = HCA + "program/mcpar-imc-2024-revised.pdf"
SURVEY = HCA + "billers-and-providers/eqr-technical-report-2026.pdf"
LIMIT = "https://www.cms.gov/files/document/washington-medicaid-managed-care-medical-loss-ratio-audit-report.pdf"
MEMBERS_2014 = HCA + "free-or-low-cost/RegionalAnalysis_20151215.pdf"
MEMBERS_2026 = HCA + "program/12monthsummary.xlsx"
LAW = "https://app.leg.wa.gov/rcw/default.aspx?cite=74.60.130"
MOLINA, CHPW, CCW, UHC, WLP = PLANS = (
    "Molina Healthcare", "Community Health Plan of Washington", "Coordinated Care", "UnitedHealthcare", "Wellpoint")
# Wellpoint was called Amerigroup until 2023.
FILED = {"Molina Hlthcare of WA Inc": MOLINA, "Community Hlth Plan of WA": CHPW, "Coordinated Care of WA Inc": CCW,
         "UnitedHealthCare of WA Inc": UHC, "Wellpoint WA Inc": WLP, "Amerigroup Washington Inc": WLP}
MONEY = re.compile(r"\(?\$?\(?[\d,]+\)?")


def text(url):
    return subprocess.run(["pdftotext", "-layout", "-", "-"], input=fetch(url), capture_output=True, check=True).stdout.decode()


def dollars(cell):
    return (-1000 if "(" in cell else 1000) * int(re.sub(r"\D", "", cell))


def market(year):
    page = text(MARKET[year])
    check(f"{year} report", all(w in page for w in (f"{year} Balance Sheet/Income Statement Summary", "All Dollars in Thousands")), True)
    money, claims = {}, {}
    for line in page.splitlines():
        name = next((n for n in FILED if line.strip().startswith(n)), None)
        rest = line.strip()[len(name):] if name else ""
        # Assets, liabilities, capital, net income, change in capital, premiums earned.
        whole = re.search(r"(?:HMO|HCSC)\s+((?:\(?\$\(?[\d,]+\)?\s*){6})$", rest)
        # Premiums written, share, premiums earned, claims, ratio, members. Only Washington business.
        local = re.search(r"\$([\d,]+)\s+[\d.]+%\s+\$([\d,]+)\s+\$([\d,]+)\s+([\d.]+)%", rest)
        if whole:
            cells = [dollars(c) for c in MONEY.findall(whole[1])]
            check(f"{year} {name} repeated row", money.setdefault(FILED[name], (cells[3], cells[5])), (cells[3], cells[5]))
        elif local and float(local[4]):
            row = (dollars(local[2]), dollars(local[3]))
            if abs(100 * row[1] / row[0] - float(local[4])) > 0.01:
                raise ValueError(f"{year} {name}: claims and premiums do not give the printed ratio")
            # Later tables repeat the row for one line of business, so keep the largest, which is all of them.
            claims[FILED[name]] = max(claims.get(FILED[name], row), row)
    check(f"{year} insurers", set(money), set(PLANS))
    return money, claims


def care_share():
    page = text(CARE)
    block = page[page.index("D1II.1a"):page.index("D1II.1b")]
    order = [w for w in re.findall(r"\((WLP|CHPW|CCW|MHW|UHC)\)", block)]
    check("order of the insurers", order, ["WLP", "CHPW", "CCW", "MHW", "UHC"])
    return dict(zip((WLP, CHPW, CCW, MOLINA, UHC), (float(n) for n in re.findall(r"(\d\d\.\d\d)%", block)), strict=True))


def survey():
    """Adults asked in 2025, against the national average for Medicaid plans in 2024."""
    page = re.sub(r"\s+", " ", text(SURVEY))
    page = page[page.index("CAHPS 5.1H Adult Medicaid Survey The following 2025 Washington"):]
    asked = {"Rated their plan highly": "Rating of Health Plan: ", "Usually or always got the care they needed": "Getting Needed Care: "}
    return {name: tuple(float(n) for n in re.search(re.escape(start) + r"([\d.]+)%.*?national average of ([\d.]+)%", page).groups()) for name, start in asked.items()}


def minimum():
    """The least an insurer has to spend on care, as federal auditors describe the state's rule."""
    page = re.sub(r"\s+", " ", text(LIMIT))
    return float(re.search(r"required to remit the difference to the state if the MCP reports an MLR under the (\d+) percent threshold", page)[1])


def members_2014():
    page = text(MEMBERS_2014)
    table = page[page.rindex("Table 3: MCO Enrollment Growth, January to December 2014"):][:2500]
    names = {"Amerigroup": WLP, "Coordinated Care": CCW, "Community Health Plan": CHPW, "Molina": MOLINA, "United Health Care": UHC}
    found = {plan: int(re.search(name + r"[^\n]*?\s([\d,]{6,})\s", table)[1].replace(",", "")) for name, plan in names.items()}
    # The printed total, 920,158, is ten more than its own rows add up to. We use the rows.
    check("January 2014 rows and printed total", (sum(found.values()), int(re.search(r"Total\s+([\d,]+)", table)[1].replace(",", ""))), (920148, 920158))
    return found


def members_2026():
    ns = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
    book = zipfile.ZipFile(io.BytesIO(fetch(MEMBERS_2026)))
    words = ["".join(t.text or "" for t in s.iter(ns + "t")) for s in ElementTree.fromstring(book.read("xl/sharedStrings.xml"))]
    names = {"Molina": MOLINA, "Community Health Plan": CHPW, "Coordinated Care": CCW, "United Health Care": UHC, "Wellpoint": WLP}
    found, column = dict.fromkeys(PLANS, 0), None
    for row in ElementTree.fromstring(book.read("xl/worksheets/sheet1.xml")).iter(ns + "row"):
        cells = {re.sub(r"\d", "", c.get("r")): (words[int(c.find(ns + "v").text)] if c.get("t") == "s" else c.find(ns + "v").text)
                 for c in row if c.find(ns + "v") is not None}
        if column is None:
            column = next((k for k, v in cells.items() if v == "202601"), None)
            continue
        plan = next((p for v in cells.values() for n, p in names.items() if str(v).startswith(n)), None)
        if plan:
            found[plan] += int(float(cells.get(column) or 0))
    check("January 2026 is in the file", column is not None, True)
    return found


def hospital_money():
    law = re.sub(r"<[^>]+>|\s+", " ", fetch(LAW).decode())
    law = law[law.index("the authority shall make quarterly payments to medicaid managed care organizations"):]
    parts = [int(n.replace(",", "")) for n in re.findall(r"[Ff]or calendar year 2025, \$([\d,]+)", law)[:3]]
    both = int(re.search(r"For calendar years 2024 and 2025, \$([\d,]+)", law)[1].replace(",", ""))
    check("hospital payments in the law for 2025", (parts, both), ([365000000, 228000000, 18600000], 400000))
    return sum(parts) + both


def main():
    # One site at a time for each worker.
    years, (share, old, new, asked), hospitals, least = parallel(
        lambda: {y: market(y) for y in MARKET}, lambda: (care_share(), members_2014(), members_2026(), survey()), hospital_money, minimum)
    check("Molina, 2025 printed values", years["2025"][0][MOLINA], (-31048000, 4934769000))
    check("Molina, 2025 claims", years["2025"][1][MOLINA], (4934769000, 4476725000))
    check("share spent on care, 2024", share, {WLP: 95.73, CHPW: 96.95, CCW: 94.11, MOLINA: 93.09, UHC: 99.03})
    check("least spent on care", least, 85.0)
    check("member survey, 2025", asked, {"Rated their plan highly": (69.1, 77.7), "Usually or always got the care they needed": (74.8, 81.5)})
    if not 1_500_000 < sum(new.values()) < 1_700_000:
        raise ValueError(f"January 2026 members look wrong: {new}")

    def row(measure, year, value, plan=""):
        return dict(government_id="wa", measure_id=measure, category=plan, period_type="calendar_year", period=year, value=value,
                    status="final", data_through="")

    rows = [row("plan_hospital_money", "2025", hospitals)]
    for year, (money, claims) in years.items():
        rows += [r for plan, (profit, premiums) in money.items()
                 for r in (row("plan_profit", year, profit, plan), row("plan_premiums", year, premiums, plan))]
        if set(claims) == set(PLANS):
            rows += [r for plan, (earned, paid) in claims.items()
                     for r in (row("plan_wa_premiums", year, earned, plan), row("plan_claims", year, paid, plan))]
    rows.append(row("plan_minimum", "2024", least))
    rows += [row("plan_care_share", "2024", v, plan) for plan, v in share.items()]
    rows += [row("plan_members", y, v, plan) for y, group in (("2014", old), ("2026", new)) for plan, v in group.items()]

    rows += [row(measure, "2025", v, name) for name, pair in asked.items() for measure, v in zip(("plan_survey", "plan_survey_us"), pair)]

    report = "Insurance Commissioner, yearly Market Information Report, from the insurers' own financial statements. Calendar year. Whole company, so it includes other insurance the company sells, such as plans on the state's insurance exchange. "
    measures = [
        dict(id="plan_profit", source_id=SID, label="Profit or loss of the insurers that run Apple Health plans", unit="usd", basis="filed_actual",
             definition=report + "Net income after all costs and taxes. Below zero is a loss."),
        dict(id="plan_premiums", source_id=SID, label="Premiums of the insurers that run Apple Health plans", unit="usd", basis="filed_actual",
             definition=report + "Premiums earned."),
        dict(id="plan_wa_premiums", source_id=SID, label="Premiums earned in Washington by the same insurers", unit="usd", basis="filed_actual",
             definition=report + "Washington business only, all lines. Use with plan_claims."),
        dict(id="plan_claims", source_id=SID, label="Medical claims of the same insurers", unit="usd", basis="filed_actual",
             definition=report + "Washington business only, all lines. Losses incurred, which is the cost of members' care."),
        dict(id="plan_care_share", source_id=SID, label="Share of Apple Health money spent on care", unit="percent", basis="filed_actual",
             definition="Health Care Authority, Managed Care Program Annual Report 2024, revised, item D1II.1a. Federal medical loss ratio, as the insurers reported it. "
                        "Spending on care and on improving care, divided by premiums after taxes and fees. Coordinated Care's figure is for one program only."),
        dict(id="plan_minimum", source_id=SID, label="Least an insurer must spend on Apple Health care", unit="percent", basis="context",
             definition="Centers for Medicare and Medicaid Services, Washington Medicaid Managed Care Medical Loss Ratio Audit, August 2025, page 10. An insurer below this share pays the difference back to the state. Measured the same way as plan_care_share."),
        dict(id="plan_members", source_id=SID, label="People in the five insurers' Apple Health plans", unit="people", basis="count",
             definition="Health Care Authority enrollment. January of each year. 2014 is from the 2015 Regional Analysis Report, Table 3. 2026 adds every program and county in the 12-month summary."),
        dict(id="plan_survey", source_id=SID, label="What adults in Apple Health plans said about them", unit="percent", basis="context",
             definition="Health Care Authority, 2025 External Quality Review technical report, page 124. CAHPS survey of adults in the five plans in 2025."),
        dict(id="plan_survey_us", source_id=SID, label="What adults in Medicaid plans nationwide said about them", unit="percent", basis="context",
             definition="Same report. National average for Medicaid plans in 2024, which the report compares with Washington in 2025."),
        dict(id="plan_hospital_money", source_id=SID, label="Hospital money the law sends through the insurers", unit="usd", basis="enacted_budget",
             definition="RCW 74.60.130(1), amounts for calendar year 2025 from the hospital safety net fund. Leaves out the federal money added to it and the separate program for public hospitals."),
    ]
    source = dict(
        id=SID, title="Insurers that run Apple Health plans", publisher="Washington Office of the Insurance Commissioner and Health Care Authority", url=PAGE,
        reports={**MARKET, "share spent on care": CARE, "least spent on care": LIMIT, "member survey": SURVEY, "members, 2014": MEMBERS_2014, "members, 2026": MEMBERS_2026, "hospital money": LAW},
        retrieved_at=date.today().isoformat(), data_through="2026-01", update_cadence="Yearly. The member count is monthly",
        covers="Profit or loss, premiums and claims of the five insurers from 2021 to 2025, how many people were in their Apple Health plans in January 2014 and January 2026, the share of Apple Health money each spent on care in 2024, and what members said in 2025.",
        leaves_out="What each insurer spent to run its business or paid its parent company, and profit from Apple Health alone.")
    folder = contract.write_source(source, measures, rows, [dict(id="wa", kind="state", name="Washington", county="")], [])
    check("contract", contract.problems([contract.read_source(folder)]), [])
    for year, (money, claims) in years.items():
        print(year, f"profit {sum(p for p, _ in money.values()) / 1e6:,.1f} million, premiums {sum(p for _, p in money.values()) / 1e9:.2f} billion,",
              f"claims {100 * sum(c for _, c in claims.values()) / sum(e for e, _ in claims.values()):.1f}% of premiums ({len(claims)} insurers)")
    print("members", sum(old.values()), sum(new.values()), "hospital money", hospitals)


if __name__ == "__main__":
    main()
