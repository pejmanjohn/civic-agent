"""Rebuild the published November forecast and three distinct balance-sheet scenarios.

The PDF coordinates below are edition-specific. A changed PDF or ERFC index requires
checking the next edition and its printed totals before these tables can be reused.
"""
import hashlib
import re
import sys
import zlib
from decimal import Decimal
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from state_operating_budget.fiscal import check, fetch, figure, measure, parallel, save

ID = "state_outlook"
FORECAST = "https://erfc.wa.gov/forecasts/revenue-forecast"
OUTLOOK = "https://erfc.wa.gov/budget-outlook"
ERFC = "https://erfc.wa.gov/sites/default/files/"
COMMITTEE = "https://app.leg.wa.gov/committeeschedules/Home/Document/"
OFM = "https://ofm.wa.gov/wp-content/uploads/2026/12/"
# Complete file fingerprints pin page counts, cell positions and printed units.
DOCUMENTS = {
    "quarterly": (ERFC + "2026-12/nov26pub.pdf", 120, "a73539e7606dd60e7a23dcb68898315248b9d546c5cd7ac36c8bfab0a8f56633"),
    "first_payments": ("https://www.sos.wa.gov/sites/default/files/2026-07/FIS%20-%20Initiative%20645%20-%20FINAL.pdf", 4, "793a85b65aa25dbfc486a55dce50ea4821127037f6ac81ff4d35a4b2c84f001f"),
    "final_6346": ("https://fnspublic.ofm.wa.gov/FNSPublicSearch/GetPDF?packageID=77653", 149, "b425cf75c6b5e1686aea279bb0922bbefe82b5b8f477b5372fe07609734bbe0f"),
    "november": (ERFC + "2026-11/rev20261116.pdf", 57, "3a58643d401b568b70a033dcaa629dae30112c7e62148324d36416a3a20234ee"),
    "closed_2020": (ERFC + "2026-09/20210128_Outlook_Final.pdf", 1, "e51f513637a23d2361e64b3f516c421a6f4e3bd827c578e176f0b210518fe3e2"),
    "closed_2022": (ERFC + "2025-03/20230613%20FY2023-25EnactedOutlook.pdf", 1, "8ac64b2e703eca7fdacba77a5578cf730d5e2eaa30a2749fda1b944c59ecd862"),
    "outlook_2024": (ERFC + "2025-03/FY%202024%20Enacted%20Outlook_Final.pdf", 1, "eb03b9de0aeee2a9c21c8d84bde3c390367f765d5aa2b69a5b1faa9b315b79b2"),
    "closed_2024": (ERFC + "2025-06/2025%20Enacted%20Outlook%20Final.pdf", 1, "3f9d51f948c6cfecb8ad4e9f70c533cdd36b7f42f44ff8051490a3f3c4d71f97"),
    "april": (ERFC + "2026-04/20260422_Enacted_Sup_BO_Adopted.pdf", 1, "e08cbd6a3da18bf615b295f78ad07d174ba602684ff12c79d573134af1031fe2"),
    "house": (COMMITTEE + "301004", 29, "eb34a4e0edd1d8f7b0eb607706ca35f8133c988072b4df191f77528962762296"),
    "senate": (COMMITTEE + "300834", 1, "3a86811522a5e181eef6863fc803cbdb525b5f8093c01bc4dadbb82e4fa45736"),
    "proposal": (OFM + "2027-Supp-2027-29-Biennial-Highlights-Bal-Sheet.pdf", 1, "43932ca84d7f7040ad76015af2acf15b58853e5e62d222a6f88b7b48340be7c6"),
    "highlights": (OFM + "WA-Governors_2027-29_Proposed_Budget_Full.pdf", 126, "a8faf69564ea86c941aee0dc80e465a4f71047235028843bf109fffc2f6999b0"),
}
PERIODS = ["FY2026", "FY2027", "2025-27", "FY2028", "FY2029", "2027-29"]
LINES = {
    "opening": ("Opening balance", "Money carried into the period."),
    "revenue": ("Forecast revenue", "Revenue before transfers and other resource changes."),
    "changes": ("Other resource changes", "Includes transfers and adjustments."),
    "resources": ("Available resources", "Already includes the opening balance."),
    "base": ("Base appropriations", "Spending before changes to maintain services or set new policy."),
    "carryforward": ("Carryforward adjustments", "Changes to continue enacted programs in the next budget."),
    "maintenance": ("Cost changes to maintain services", "Additional costs or savings under current law."),
    "policy": ("Policy changes", "Net spending changes from policy decisions."),
    "reversions": ("Expected unspent amounts", "Reductions to spending for expected unused authority."),
    "spending": ("Net spending", "After expected unused authority."),
    "ending": ("Ending balance", "A negative amount is a projected gap before counting the rainy day fund."),
    "rainy_day": ("Rainy day fund", "Budget Stabilization Account ending balance, held separately."),
    "reserves": ("Total reserves", "Ending balance plus the rainy day fund, subject to rounding."),
}


def load_document(name):
    url, pages, digest = DOCUMENTS[name]
    data = fetch(url)
    check(f"review the {pages}-page {name} PDF", hashlib.sha256(data).hexdigest(), digest)
    return data


def literal(block):
    parts = re.findall(rb"\(((?:\\.|[^()\\])*)\)", block)
    return b"".join(parts).decode("latin1").replace(r"\(", "(").replace(r"\)", ")").strip()


def table(data, marker, count):
    # These tables use Flate streams with one literal text object per cell.
    for header in re.finditer(rb"\bstream\r?\n", data):
        try:
            stream = zlib.decompress(data[header.end():])
        except zlib.error:
            continue
        if b"BT" not in stream:
            continue
        blocks = re.findall(rb"BT\b(.*?)\bET\b", stream, re.S)
        cells = [literal(b) for b in blocks if b"(" in b]
        if any(marker in cell for cell in cells):
            check(marker, len(cells), count)
            return cells, blocks
    raise ValueError(f"Missing table {marker}")


def dollars(cell):
    return int(Decimal(cell.strip(")").replace("(", "-").replace("$", "").replace(",", "")) * 1000000)


def forecast(pdf, measures, rows):
    # November meeting book, printed p. 27. Use the published changes because of rounding.
    cells, _ = table(pdf, "Comparison of the November 2026 to the September 2026 Forecast", 103)
    for name, label, offset in [("erfc_revenue", "November 2026 revenue forecast", 4),
                                ("erfc_change", "Change from the September 2026 forecast", 5)]:
        measures.append(measure(ID, name, label, "Cash forecast for the five Outlook funds. November 16, 2026. Excludes federal receipts. Positive changes increase expected revenue.", "forecast"))
        for start, period in [(0, "2025-27"), (51, "2027-29")]:
            check("comparison period", cells[start + 3], period + " Biennium")
            for i in range(start + 15, start + 51, 6):
                category = "" if cells[i] == "Total" else cells[i]
                rows.append(figure(name, period, dollars(cells[i + offset]), category, status="provisional"))
    # The third biennium appears in the executive summary on printed page 8.
    summary, _ = table(pdf, "The forecasted total revenue for the 2025-27 biennium", 1)
    level = re.search(r"For the 2029-31 biennium it is \$([\d.]+) billion", summary[0])[1]
    change = re.search(r"increased by \$([\d.]+) million in the 2029-31 biennium", summary[0])[1]
    rows.append(figure("erfc_revenue", "2029-31", dollars(level) * 1000, status="provisional"))
    rows.append(figure("erfc_change", "2029-31", dollars(change), status="provisional"))
    check("November totals and changes", [r["value"] for r in rows if not r["category"]],
          [76453600000, 82519000000, 195400000, -75400000, 94208000000, 87300000])


def income_tax(pdf, measures, rows):
    current, _ = table(pdf["quarterly"], "Table 3.5", 153)
    following, _ = table(pdf["quarterly"], "Table 3.7", 156)
    baseline, _ = table(pdf["quarterly"], "Table 3.14", 105)
    name = "erfc_individual_income_tax"
    measures.append(measure(ID, name, "November revenue forecast for the tax on income over $1 million",
        "ERFC November 2026, tables 3.5 and 3.7. General Fund cash before other tax changes. "
        "The first payments are due in April 2029 (OFM Initiative 645 statement, page 2), so all 2027-29 receipts fall in FY2029. "
        "Do not add fiscal years to biennia. Table 3.9 combines later receipts with other taxes.", "forecast"))
    for cells, period in [(current, "2025-27"), (following, "2027-29")]:
        check("cash forecast", cells[2], period + " biennium; cash basis")
        check("tax line", cells[43], "Individual Income Tax")
        rows.append(figure(name, period, dollars(cells[47]), status="provisional"))
    check("November income tax", [r["value"] for r in rows if r["measure_id"] == name], [0, 3455600000])
    check("alternative forecasts, baseline", (baseline[28], baseline[30]), (following[43], following[47]))
    rows.append(figure(name, "FY2029", dollars(following[47]), status="provisional"))

    # The PDF prints the B&O and sales subtotals in reverse order in the content stream.
    book = pdf["final_6346"]
    cells, _ = table(book, "Total Retail sales tax", 32)
    years = list(range(2027, 2036))
    check("fiscal note years", cells[4:13], [f"Fiscal Year {y}" for y in years])

    def amounts(text):
        return [int(v.replace(",", "")) for v in re.findall(r"\d{1,3}(?:,\d{3})+", text)]

    business = amounts(cells[14].split("Total Business")[0])[-10:][::-1]
    sales = amounts(" ".join(cells[14:17]).split("Total Retail")[0])[-10:][::-1]
    income = amounts(" ".join(cells[16:23]).split("Tax on Income001")[1])[:8]
    for line, expected in [(business, 926600000), (sales, 6076286000), (income, 23677000000)]:
        check("DOR ten-year totals", (sum(line[:-1]), line[-1]), (expected, expected))
    detail = " Department of Revenue fiscal note for ESSB 6346 as passed, March 2026, ten-year analysis page 1. State funds only. These estimates predate the November forecast."
    measures.append(measure(ID, "dor_income_tax", "Income tax receipts in the March fiscal note",
                            "Tax on income over $1 million before the accompanying changes." + detail, "forecast"))
    measures.append(measure(ID, "dor_tax_relief", "Net state revenue lost to other tax changes in ESSB 6346",
                            "Sales tax losses less net business and occupation tax gains. Positive amounts cost the state revenue. "
                            "Excludes local taxes and Working Families Tax Credit payments. This does not estimate the effect of a court ruling." + detail, "forecast"))
    measures.append(measure(ID, "dor_working_families_credit", "Additional Working Families Tax Credit payments",
                            "DOR fiscal note for ESSB 6346, part II.C. Additional payments to eligible applicants. Excludes administration. "
                            "The state counts these as spending, separate from lost tax revenue.", "forecast"))
    receipts = dict(zip(years[2:], income[:-1], strict=True))
    for year, value in receipts.items():
        rows.append(figure("dor_income_tax", f"FY{year}", value, status="provisional"))
    net = []
    for year, loss, gain in zip(years, sales[:-1], business[:-1], strict=True):
        for label, cost in [("Sales tax cuts", loss), ("Net business and occupation tax changes", -gain), ("", loss - gain)]:
            rows.append(figure("dor_tax_relief", f"FY{year}", cost, label, status="provisional"))
        net.append(receipts.get(year, 0) - loss + gain)
    check("DOR published net revenue FY2027 to FY2031", net[:5],
          [-46478000, -52338000, 2353348000, 2902265000, 2440364000])
    check("DOR ten-year net revenue", sum(net), 18527314000)
    payments = []
    for marker in ("$226", "$231"):
        page, _ = table(book, "WFTC payments to qualifying applicants of " + marker, 3)
        payments.extend(amounts(v)[0] for v in re.findall(r"WFTC payments to qualifying applicants of \$[\d,]+", " ".join(page)))
    check("credit payments", payments, [226000000, 231000000, 236000000])
    for year, amount in enumerate(payments, 2029):
        rows.append(figure("dor_working_families_credit", f"FY{year}", amount, status="provisional"))


def shortfall(pdf, measures, rows):
    chart, _ = table(pdf, "Budget solution includes ~$355M for reserves", 38)
    check("OFM chart title", chart[5], "$4 billion shortfall")
    measures.append(measure(ID, "ofm_shortfall", "Governor's approximate operating gap through FY2028",
                            "Rounded estimate before the proposed changes. Includes costs OFM considers necessary. Shown as a positive funding need.", "forecast"))
    rows.append(figure("ofm_shortfall", "FY2028", 4000000000, status="provisional"))
    # The two bars use embedded font codes. Transcribed from the fingerprinted chart on page 11.
    costs = {"Starting deficit": 499, "Other agency costs to maintain services": 987,
             "Other necessary cost increases": 1100, "Caseload changes and mandatory costs": 1600}
    actions = {"Spending reductions": 1700, "Efficiencies and adjustments": 1200,
               "Revenue and resources": 566, "Other funds": 547, "Temporary pauses, cuts and delays": 341}
    measures.append(measure(ID, "ofm_shortfall_costs", "Governor's estimated costs through FY2028",
                            "Rounded chart amounts total $4.186 billion. They do not reconcile exactly to the $4 billion headline. They can overlap the legislative staff estimate.", "forecast"))
    measures.append(measure(ID, "ofm_shortfall_actions", "Governor's proposed response through FY2028",
                            "Rounded savings and resources on page 11. Includes about $355 million for reserves.", "proposed_budget"))
    measures.append(measure(ID, "ofm_shortfall_covered", "Governor's approximate total response through FY2028",
                            "The rounded total above the second bar on page 11. It covers the shortfall and about $355 million for reserves.", "proposed_budget"))
    rows.append(figure("ofm_shortfall_covered", "FY2028", 4300000000, status="proposed"))
    for category, amount in costs.items():
        rows.append(figure("ofm_shortfall_costs", "FY2028", amount * 1000000, category, status="provisional"))
    for category, amount in actions.items():
        rows.append(figure("ofm_shortfall_actions", "FY2028", amount * 1000000, category, status="proposed"))


def closed_years(pdf, april, staff, measures, rows):
    """What was left each June, from the first outlook published after each two-year period had closed."""
    # The January 2021 file prints the row as one run of digits: 1,981 then 1,378.
    cells, _ = table(pdf["closed_2020"], "NGF-O = GF-S", 35)
    check("June 2019 and June 2020", "2023-251,9811,3781,981" in cells[0], True)
    cells, _ = table(pdf["closed_2022"], "4,161", 72)
    check("June 2021 and June 2022", cells[9:11], ["4,161", "6,310"])
    # The June 2025 file uses embedded font codes. Transcribed from its first and last lines, FY 2024:
    # beginning balance 5,287 and projected ending balance 4,884. The April 2024 outlook also opens at 5,287.
    left = {2019: 1981, 2020: 1378, 2021: 4161, 2022: 6310, 2023: 5287, 2024: 4884,
            2025: april["opening"][0] // 1000000, 2026: staff["ending"][0] // 1000000}
    check("House and April opening balances", left[2025], 2536)
    name = "june_balance"
    measures.append(measure(ID, name, "Money left in the state's main accounts each June",
        "Ending balance of the funds in the four-year budget outlook, after transfers in and out. Excludes the rainy day fund and the "
        "Washington Rescue Plan Transition Account, which held $1.0 billion in June 2022, $2.1 billion in June 2023 and $798 million in June 2024. "
        "Each year is taken from an outlook published after that year closed. The list of funds grew in 2020 and 2022.", "filed_actual"))
    measures.append(measure(ID, "rescue_plan_reserve", "Money in the separate pandemic reserve each June",
        "Washington Rescue Plan Transition Account ending balance. Set aside from the main accounts in 2021 and 2023 and moved back in 2024 and 2025. "
        "Add it to neither the June balance nor the rainy day fund.", "filed_actual"))
    for year, amount in {2022: 1000, 2023: 2100, 2024: 798}.items():
        rows.append(figure("rescue_plan_reserve", f"FY{year}", amount * 1000000))
    for year, amount in left.items():
        rows.append(figure(name, f"FY{year}", amount * 1000000, status="provisional" if year == 2026 else "final"))


def plan_of_2023(measures, rows):
    """What the outlook for the 2023-25 budget, June 13, 2023, expected for the next four years. The file uses embedded
    font codes, so this is transcribed. Each year has to follow from the one before it: money at the start, plus what
    comes in, less what goes out. The outlook rounds each line, so a step may miss by 1 million."""
    years = {  # start, revenue, other changes, spending, left, rainy day fund, pandemic reserve
        2024: (4168, 32250, 1032, 33877, 3573, 984, 798), 2025: (3573, 33452, -229, 35434, 1362, 1345, 798),
        2026: (1362, 34957, -255, 35807, 256, 1727, 798), 2027: (256, 36530, -266, 36498, 23, 2131, 798),
    }
    detail = " Economic and Revenue Forecast Council, June 13, 2023, outlook for the budget lawmakers passed that spring (Chapter 475, Laws of 2023). Near General Fund, the same accounts as the June balance. An outlook covers what had been approved by then."
    for name, label, words in [("plan_2023_ending", "Money the 2023 outlook expected to be left each June", "Projected ending balance."),
                               ("plan_2023_spending", "Spending the 2023 outlook expected", "Revised appropriations, after money agencies were expected not to spend."),
                               ("plan_2023_revenue", "Money coming in that the 2023 outlook expected", "Forecast revenue before separate budget adjustments, mostly taxes, with the 4.5% yearly growth that state law assumed after 2025."),
                               ("plan_2023_reserves", "Separate reserves the 2023 outlook expected each June", "The rainy day fund and the pandemic reserve together. Not part of the ending balance.")]:
        measures.append(measure(ID, name, label, words + detail, "forecast"))
    for year, (start, revenue, changes, spending, left, rainy, pandemic) in years.items():
        check(f"the 2023 outlook adds up in {year}", abs(start + revenue + changes - spending - left) <= 1, True)
        check(f"the 2023 outlook carries over into {year}", start, years[year - 1][4] if year > 2024 else 4168)
        for name, value in [("plan_2023_ending", left), ("plan_2023_spending", spending), ("plan_2023_revenue", revenue), ("plan_2023_reserves", rainy + pandemic)]:
            rows.append(figure(name, f"FY{year}", value * 1000000, status="provisional"))
    measures.append(measure(ID, "plan_2023_growth_rule", "Money the 2023 outlook added by assuming 4.5% growth",
        "State law then assumed that revenue would grow 4.5% a year in the last two years when the forecast was lower. The row Additional Revenue Based on 4.5% Growth Rate Assumption." + detail, "forecast"))
    for year, value in {2026: 393, 2027: 752}.items():
        rows.append(figure("plan_2023_growth_rule", f"FY{year}", value * 1000000, status="provisional"))
    # Why the year ending June 2025 went past that plan. Each later outlook starts from the one before it and lists what it
    # added for FY 2025: the 2024 outlook, then the June 2025 one, in the maintenance, policy and reversion rows.
    planned, spent = years[2025][3], 37731
    more = {"The same services cost more than expected": 538 + 855, "New decisions by lawmakers": 1105 - 57, "More money left unspent": 198 - 342}
    check("why FY 2025 went past the plan", planned + sum(more.values()), spent)
    name = "over_plan_2025"
    measures.append(measure(ID, name, "Why spending in the year ending June 2025 was above the 2023 plan",
        "Changes to FY 2025 in the outlooks for the 2024 and 2025 budgets, which start from the June 2023 outlook. Maintenance level is the cost of continuing "
        "current services under current law. Policy level is new decisions. Money left unspent is the change in expected reversions. The parts add up to the spending "
        "expected in June 2025, $37,731 million. The final figure was $37,728 million.", "forecast"))
    for category, value in more.items():
        rows.append(figure(name, "FY2025", value * 1000000, category, status="provisional"))
    # The same two outlooks say which services cost more. Corrections fell by $273 million and is in the last line.
    services = {"Health care": 193 + 301, "Social and health services": 180 + 530, "Public schools": 104 + 145, "Children, Youth, and Families (2025 update only)": 131}
    services["Other changes, net"] = more["The same services cost more than expected"] - sum(services.values())
    name = "over_plan_2025_services"
    measures.append(measure(ID, name, "Which services cost more than the 2023 plan expected in the year ending June 2025",
        "Maintenance level changes to FY 2025 in the outlooks for the 2024 and 2025 budgets. Health care is low income health care and community behavioral health. "
        "Social and health services is the Department of Social and Health Services: long-term care, developmental disabilities, cash aid and state hospitals. "
        "The 2024 outlook has no separate line for the Department of Children, Youth, and Families.", "forecast"))
    for category, value in services.items():
        rows.append(figure(name, "FY2025", value * 1000000, category, status="provisional"))


def sheet(cells, times, offsets):
    return {key: [dollars(x) for x in cells[i:i + len(times)]] for key, i in offsets.items()}


def add_sheet(prefix, label, detail, times, data, measures, rows):
    proposed = prefix == "governor"
    for key, values in data.items():
        title, definition = LINES[key]
        name = prefix + "_" + key
        measures.append(measure(ID, name, f"{title} ({label})", f"{definition} {detail}",
                                "proposed_budget" if proposed else "forecast"))
        for period, value in zip(times, values, strict=True):
            rows.append(figure(name, period, value, status="proposed" if proposed else "provisional"))
    for resources, spending, ending in zip(data["resources"], data["spending"], data["ending"]):
        if abs(resources - spending - ending) > 1000000:
            raise ValueError(f"{label} exceeds $1 million rounding allowance")


def main():
    index, outlook, *downloads = parallel(lambda: fetch(FORECAST), lambda: fetch(OUTLOOK),
                                           *[lambda n=n: load_document(n) for n in DOCUMENTS])
    pdf = dict(zip(DOCUMENTS, downloads))
    for page, name in [(index, "november"), (outlook, "april")]:
        if DOCUMENTS[name][0].split("/")[-1].encode() not in page:
            raise ValueError("Review the latest ERFC publication")
    measures, rows = [], []
    forecast(pdf["november"], measures, rows)
    income_tax(pdf, measures, rows)
    shortfall(pdf["highlights"], measures, rows)

    cells, _ = table(pdf["april"], "April 22, 2026", 377)
    april = sheet(cells, PERIODS, dict(opening=9, revenue=15, changes=42, resources=111, base=117,
                  maintenance=123, policy=185, reversions=261, spending=267, ending=273, rainy_day=321, reserves=327))
    add_sheet("outlook", "April 2026 official outlook",
              "ERFC's adopted four-year outlook for the 2026 supplemental, using February revenue projections. Covers Outlook funds.",
              PERIODS, april, measures, rows)

    # House slide 10 groups all 54 amounts in one text object, one text operation per cell.
    _, blocks = table(pdf["house"], "Preliminary Maintenance Level Estimate", 20)
    block, = [b for b in blocks if "includes beginning balance" in literal(b)]
    amounts = [dollars(literal(line)) for line in block.splitlines() if re.fullmatch(r"-?[\d,]+", literal(line))]
    check("House numeric cells", len(amounts), 54)
    keys = ["opening", "resources", "base", "maintenance", "reversions", "spending", "ending", "rainy_day", "reserves"]
    staff = {key: amounts[i*6:i*6+6] for i, key in enumerate(keys)}
    add_sheet("staff", "December 2026 legislative preview",
              "Preliminary Outlook funds scenario. Uses the November forecast and includes carryforward in the base. Excludes new policy.",
              [f"FY{y}" for y in range(2026, 2032)], staff, measures, rows)

    closed_years(pdf, april, staff, measures, rows)
    plan_of_2023(measures, rows)

    cells, _ = table(pdf["proposal"], "November 2026 Revenue Forecast", 376)
    periods = PERIODS + ["FY2030", "FY2031", "2029-31"]
    governor = sheet(cells, periods, dict(opening=12, revenue=21, resources=171, base=180, carryforward=189,
                     maintenance=198, policy=208, reversions=218, spending=227, ending=236, rainy_day=315, reserves=324))
    add_sheet("governor", "December 2026 proposal",
              "Governor's Outlook funds balance sheet after proposed changes. Includes projections beyond the proposed budget.",
              periods, governor, measures, rows)

    # The same balance sheet lists money moved into the main accounts in the current budget.
    name = "moved_into_main_accounts"
    measures.append(measure(ID, name, "Money moved into the state's main accounts",
        "Transfers in the 2025-27 budget, from the governor's December 2026 balance sheet, lines BSA Transfers and Enacted Fund Transfers. "
        "Leaves out the yearly deposit to the rainy day fund and proposed transfers.", "enacted_budget"))
    for start, line, category in [(101, "BSA Transfers", "From the rainy day fund"), (111, "Enacted Fund Transfers", "From other state accounts")]:
        check(line, cells[start], line)
        for i, period in enumerate(("FY2026", "FY2027", "2025-27"), start + 1):
            rows.append(figure(name, period, dollars(cells[i]), category, status="provisional"))

    check("April biennial balances", april["ending"][2::3], [277000000, 653000000])
    check("April biennial reserves", april["reserves"][2::3], [1308000000, 3425000000])
    # Senate Ways and Means, December 7, p. 1, lines 4 and 5, independently of House slide 10.
    check("Senate ending balances", staff["ending"][1:], [440000000, -1527000000, 94000000, 3610000000, 6837000000])
    check("Senate FY28 rainy day fund", staff["rainy_day"][2], 1459000000)
    check("OFM highlights pp. 16-17", (governor["ending"][3], governor["reserves"][3]), (355000000, 1582000000))
    save(dict(id=ID, title="Washington revenue forecast and budget outlooks",
              publisher="Economic and Revenue Forecast Council, Department of Revenue, legislative fiscal staff and Office of Financial Management",
              url=FORECAST, outlook_url=OUTLOOK, documents={k: v[0] for k, v in DOCUMENTS.items()},
              memo_url="https://ofm.wa.gov/wp-content/uploads/2026/11/Budget-Reductions-Instructions-for-FY27-and-27-29.pdf",
              data_through="2026-12-18", update_cadence="Quarterly forecasts, adopted outlooks after enactment and dated budget proposals",
              covers="Outlook funds. Money left each June from 2019 to 2026, from earlier outlooks. What the June 2023 outlook expected for 2024 to 2027. April 22 adopted outlook, November 16 cash forecast, December 7 and 10 staff previews, and December 18 proposal. Separate March fiscal note for ESSB 6346. Fiscal years overlap biennia.",
              leaves_out="These scenarios use different assumptions. Only the April table is the adopted outlook. No final spending. Tables in millions may differ by rounding."),
         measures, rows)


if __name__ == "__main__":
    main()
