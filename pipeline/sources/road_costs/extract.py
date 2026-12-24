"""Why road projects cost more: the federal highway construction cost index, and dated estimates, bids and plans.

Needs pdftotext. The index is a public data file. Everything else is one number from one official page or report,
listed in FACTS with the words that state it. The run stops when a document no longer says those words, so a revised
estimate gets a new line here with its own year. It never replaces an old one.
"""
import html
import json
import re
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path
from urllib.parse import urlsplit

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from state_operating_budget.fiscal import check, contract, fetch

SID = HERE.name
INDEX = "https://data.transportation.gov/resource/r94d-n4f9.json?$limit=500"
REPORTS = "https://app.leg.wa.gov/ReportsToTheLegislature/Home/GetPDF?fileName="
DOCS = {
    "bridge_2023": "https://www.interstatebridge.org/media/j3pn0513/ibr-cost-estimate-fact-sheet_04-21-2023_remediated.pdf",
    "bridge_2026": "https://www.interstatebridge.org/media/vtfdtrwx/20260317_esg_meeting_presentation_remediated.pdf",
    "bridge_money": "https://www.interstatebridge.org/media/40pfokny/interstatebridgereplacementprogram_quarterly_report_oct_2026.pdf",
    "sr520": "https://app.leg.wa.gov/committeeschedules/Home/Document/263055",
    "culverts_2023": "https://app.leg.wa.gov/committeeschedules/Home/Document/263056",
    "department_2026": "https://wsdot.wa.gov/sites/default/files/2026-03/2026-wa-state-of-transportation.pdf",
    "bids": REPORTS + "WSDOT-Construction-Program-Business-Plan-Update-2024_bd3866f0-7d97-4f4c-a8d4-8b4019e595ca.pdf",
    "finished": "https://wsdot.wa.gov/publications/fulltext/graynotebook/gray-notebook-Jun21.pdf",
    "ferries": "https://governor.wa.gov/news/2026/governor-ferguson-celebrates-start-construction-first-new-ferry-more-decade-exercises-option-build",
    "tax_2025": "https://fiscal.wa.gov/statebudgets/2025proposals/Documents/ct/ESSB5801RevenueSummary.pdf",
    "forecast": "https://ofm.wa.gov/news-publications/november-forecast-shows-little-change-in-state-revenue-projections/",
    "governor": "https://ofm.wa.gov/wp-content/uploads/2026/12/WA-Governors_2027-29_Proposed_Budget_Full.pdf",
    "governor_list": "https://ofm.wa.gov/wp-content/uploads/2026/12/OFM-Transportation-Document-2027-1.pdf",
    "enacted_list": "https://fiscal.wa.gov/statebudgets/2026proposals/Documents/ct/stLEAPTranspoDoc20262.pdf",
}
B, M, K = 10**9, 10**6, 10**3
# measure, category, period type, period, value, document, the words that state it
FACTS = [
    ("project_estimate", "Interstate Bridge", "calendar_year", "2022", 6 * B, "bridge_2026", r"The 2022 cost estimate was \$5 billion to \$7\.5 billion with a likely cost of \$6 billion"),
    ("project_estimate", "Interstate Bridge", "calendar_year", "2026", 14.4 * B, "bridge_2026", r"\$13\.5 to \$15\.2 billion with a likely cost of \$14\.4 billion"),
    ("project_estimate_low", "Interstate Bridge", "calendar_year", "2022", 5 * B, "bridge_2023", r"program is \$5 to \$7\.5 billion"),
    ("project_estimate_high", "Interstate Bridge", "calendar_year", "2022", 7.5 * B, "bridge_2023", r"program is \$5 to \$7\.5 billion"),
    ("project_estimate_low", "Interstate Bridge", "calendar_year", "2026", 13.5 * B, "bridge_2026", r"\$13\.5 to \$15\.2 billion"),
    ("project_estimate_high", "Interstate Bridge", "calendar_year", "2026", 15.2 * B, "bridge_2026", r"\$13\.5 to \$15\.2 billion"),
    ("project_estimate", "Culverts under the court order", "calendar_year", "2012", 2.4 * B, "culverts_2023", r"2012 - \$2\.4 B"),
    ("project_estimate", "Culverts under the court order", "calendar_year", "2018", 3.8 * B, "culverts_2023", r"2018 - \$3\.8 B"),
    ("project_estimate_low", "Culverts under the court order", "calendar_year", "2023", 7.3 * B, "culverts_2023", r"\$7\.3B -\$7\.8B"),
    ("project_estimate_high", "Culverts under the court order", "calendar_year", "2023", 7.8 * B, "culverts_2023", r"\$7\.3B -\$7\.8B"),
    ("project_estimate", "SR 520 Portage Bay Bridge, main contract", "calendar_year", "2022", 812 * M, "sr520", r"2022 Engineer.s estimate was \$812M"),
    ("winning_bid", "SR 520 Portage Bay Bridge, main contract", "calendar_year", "2023", 1.375 * B, "sr520", r"\$1\.375B"),
    ("bridge_money", "", "calendar_year", "2026", 5690 * M, "bridge_money", r"Committed Funding Available for a Funded Phase \$5,690 M"),
    ("bridge_money", "Tolls", "calendar_year", "2026", 1500 * M, "bridge_money", r"Projected Toll Funding Amount.{0,3}\$1,500 M"),
    ("bridge_money", "Federal grant for large bridges", "calendar_year", "2026", 1500 * M, "bridge_money", r"BIP \(FHWA Bridge Investment Program\) Grant \$1,500 M"),
    ("bridge_money", "Federal grant for the largest projects", "calendar_year", "2026", 600 * M, "bridge_money", r"Mega \(USDOT National Infrastructure Project Assistance Program\) Grant \$600 M"),
    ("bridge_money", "Washington's regular federal road money", "calendar_year", "2026", 650 * M, "bridge_money", r"Move Ahead Washington . Federal Formula Funding \$650 M"),
    ("bridge_money", "Washington", "calendar_year", "2026", 350 * M, "bridge_money", r"Move Ahead Washington . State Funding \$350 M"),
    ("bridge_money", "Oregon", "calendar_year", "2026", 1000 * M, "bridge_money", r"Oregon HB 5005 \(2023\) \$1,000 M"),
    ("bridge_money", "Earlier money from both states", "calendar_year", "2026", 90 * M, "bridge_money", r"Previous State Funding . \$90 M"),
    ("culverts_fixed", "", "calendar_year", "2025", 176, "department_2026", r"As of June 2025 o access improved to 55 percent of blocked habitat in injunction area o 176 barriers have been corrected"),
    ("habitat_open", "", "calendar_year", "2025", 55, "department_2026", r"access improved to 55 percent of blocked habitat"),
    ("bids_over_estimate", "Design-build contracts, 2023 and 2024", "calendar_year", "2024", 32.7, "bids", r"32\.7%"),
    ("bids_over_estimate", "Standard contracts, 2024", "calendar_year", "2024", 2.6, "bids", r"total bids only exceeded estimates by 2\.6%"),
    ("finished_projects", "", "calendar_year", "2021", 383, "finished", r"383 of the original Nickel and TPA construction projects since July 2003"),
    ("finished_on_budget", "", "calendar_year", "2021", 91, "finished", r"with 86% on time and 91% on budget"),
    ("new_ferries", "Shipyard's price for three", "calendar_year", "2026", 714.5 * M, "ferries", r"will build three ferries for \$714\.5 million"),
    ("new_ferries", "Expected total for three", "calendar_year", "2026", 1.15 * B, "ferries", r"total cost of the three vessels to \$1\.15 billion"),
    ("new_ferries", "Approved by lawmakers", "calendar_year", "2026", 1.3 * B, "ferries", r"less than the \$1\.3 billion appropriated by the legislature"),
    ("transportation_tax_package", "", "calendar_year", "2025", 3208 * M, "tax_2025", r"Total Revenue Raised Over 6 Years \$3,208"),
    ("gas_tax", "", "calendar_year", "2025", 0.554, "tax_2025", r"Imposes a 6 cent increase to the current 49\.4 cent rate"),
    ("transportation_revenue_drop", "", "calendar_year", "2026", 147 * M, "forecast", r"through 2029 are projected to be \$147 million lower than the February 2026 forecast"),
    ("governor_transportation", "", "biennium", "2027-29", 16493 * M, "governor", r"Total \$16,493\.0 100\.0%"),
    ("governor_transportation", "Payments on debt", "biennium", "2027-29", 2149.1 * M, "governor", r"Debt \$2,149\.1 13\.0%"),
    ("governor_transportation", "Projects put off", "biennium", "2027-29", 360.4 * M, "governor", r"Department of Transportation \(delayed projects\) . \$360\.4 million in project expenditures deferred"),
]
# Projects to look up in the governor's list. Its last column before the total is called Future and follows 2041-43.
LISTED = {"M00500R": "I-90 to Easton", "L1000199": "SR 18 widening"}


def words(name):
    raw = fetch(DOCS[name])
    if raw.startswith(b"%PDF"):
        return subprocess.run(["pdftotext", "-layout", "-", "-"], input=raw, capture_output=True, check=True).stdout.decode()
    page = re.sub(r"<(script|style|svg).*?</\1>", " ", raw.decode(errors="replace"), flags=re.S)
    return html.unescape(re.sub(r"<[^>]+>", " ", page))


def printed(text, pin):
    """The dollar columns at the end of a project's line, in dollars."""
    line = next(l for l in text.split("\n") if re.search(rf"\b{pin}\b", l))
    return [int(n.replace(",", "")) * K for n in re.search(r"((?:\s+-?[\d,]+)+)\s*$", line)[1].split()]


def main():
    # One request at a time to each site.
    sites = {}
    for name, url in DOCS.items():
        sites.setdefault(urlsplit(url).hostname, []).append(name)
    with ThreadPoolExecutor(max_workers=len(sites) + 1) as pool:
        quarters = pool.submit(lambda: json.loads(fetch(INDEX)))
        text = dict(pair for found in pool.map(lambda names: [(n, words(n)) for n in names], sites.values()) for pair in found)
    flat = {name: re.sub(r"\s+", " ", re.sub(r"[▶▸•]", " ", t)) for name, t in text.items()}
    rows = []

    def add(measure, category, kind, period, value, status="final"):
        rows.append(dict(government_id="wa", measure_id=measure, category=category, period_type=kind, period=period,
                         value=round(value, 6), status=status, data_through=""))

    for measure, category, kind, period, value, name, proof in FACTS:
        if not re.search(proof, flat[name]):
            raise ValueError(f"{name} no longer says {proof!r}")
        add(measure, category, kind, period, value, "proposed" if measure == "governor_transportation" else "final")
    parts = [r["value"] for r in rows if r["measure_id"] == "bridge_money"]
    check("bridge money adds up", sum(parts[1:]), parts[0])

    years = {}
    for q in quarters.result():
        years.setdefault(q["quarter"][:4], []).append(float(q["nhcci"]))
    check("the index starts at one", round(float(quarters.result()[0]["nhcci"]), 6), 1.0)
    for year, values in years.items():
        if len(values) == 4:
            add("highway_cost_index", "", "calendar_year", year, sum(values) / 4)
    check("full years of the index", min(y for y in years if len(years[y]) == 4) + " " + max(y for y in years if len(years[y]) == 4), "2003 2025")

    enacted = {r["category"].rsplit("(", 1)[-1].rstrip(")"): float(r["value"]) for r in contract.read_source(HERE.parent / "road_projects")["figures"]
               if r["measure_id"] == "road_project_list" and r["period"] == "2026"}
    for pin, name in LISTED.items():
        now, plan = printed(text["enacted_list"], pin), printed(text["governor_list"], pin)
        check(f"{pin} columns", (len(now), len(plan)), (5, 11))
        check(f"{pin} total in the enacted list", now[-1], enacted[pin])
        if pin == "M00500R" and sum(now[2:4]) < 0.9 * plan[-2]:
            raise ValueError("most of the I-90 money without a date was no longer planned for after June 2029")
        add("governor_no_date", name, "biennium", "2027-29", plan[-2], "proposed")

    def measure(mid, label, unit, basis, definition):
        return dict(id=mid, source_id=SID, label=label, unit=unit, basis=basis, definition=definition)

    measures = [
        measure("highway_cost_index", "What highway construction costs in the US", "index", "context",
                "Federal Highway Administration, National Highway Construction Cost Index. It follows what state transportation departments pay for the same kinds of road work, from winning bids. Average of four quarters. The first quarter of 2003 is 1. It covers the whole country, with no figure for Washington."),
        measure("project_estimate", "Estimated cost of a project or program", "usd", "forecast",
                "The likely cost the agency gave that year, with future inflation. The Interstate Bridge is for both states. Its 2022 figure had a 60% chance of being enough and the 2026 one a 70% chance. The 2012 and 2018 culvert estimates are for the program as a whole and the 2023 one is the first built up site by site."),
        measure("project_estimate_low", "Estimated cost, low end", "usd", "forecast", "Low end of the range published with the estimate."),
        measure("project_estimate_high", "Estimated cost, high end", "usd", "forecast", "High end of the range published with the estimate."),
        measure("winning_bid", "Price from the best proposal", "usd", "forecast", "Contract price only. Sales tax, supervision and money held for surprises come on top."),
        measure("bridge_money", "Money lined up for the Interstate Bridge", "usd", "forecast", "What the program calls committed funding in October 2026, including money already spent. Tolls are a projection."),
        measure("culverts_fixed", "Culverts fixed under the court order", "people", "count", "State highway culverts corrected in the area the federal court order covers, as of June."),
        measure("habitat_open", "Blocked habitat reopened", "percent", "context", "Share of the blocked salmon and steelhead habitat in the court order that fish can reach again, as of June. The order requires 90% by 2030."),
        measure("bids_over_estimate", "How far winning bids came in over the state's estimates", "percent", "context", "All bids of that kind added up, against all of the state's own estimates added up."),
        measure("finished_projects", "Projects finished since 2003", "people", "count", "Construction projects paid for by the 2003 and 2005 gas tax increases and finished by June 2021."),
        measure("finished_on_budget", "Finished projects the state counts as on budget", "percent", "context", "On budget means within 5% of the last budget lawmakers approved. It does not compare with the first budget."),
        measure("new_ferries", "Three new ferries", "usd", "forecast", "The total adds equipment the state buys itself, supervision, crew training and money held for surprises."),
        measure("transportation_tax_package", "Taxes and fees raised for transportation", "usd", "forecast", "Six-year estimate for the taxes and fees in ESSB 5801, passed in 2025."),
        measure("gas_tax", "State gas tax for each gallon", "usd", "context", "49.4 cents plus the 6 cents added on July 1, 2025. From July 2026 the rate rises 2% a year."),
        measure("transportation_revenue_drop", "Drop in expected transportation revenue", "usd", "forecast", "November 2026 forecast through June 2029, against the February 2026 forecast behind the current budget."),
        measure("governor_transportation", "Governor's transportation plan", "usd", "proposed_budget", "Governor's proposal of December 18, 2026. Lawmakers write the budget."),
        measure("governor_no_date", "Project money the governor lists after June 2043", "usd", "proposed_budget", "The Future column of the governor's 16-year list, after the column for 2041-43."),
    ]
    source = dict(
        id=SID, title="Highway construction costs and dated project estimates",
        publisher="Federal Highway Administration, Washington State Department of Transportation, Interstate Bridge Replacement Program, Office of Financial Management and Washington Legislature",
        url="https://data.transportation.gov/Research-and-Statistics/NHCCI/r94d-n4f9", documents=DOCS,
        retrieved_at=date.today().isoformat(), data_through="2026",
        update_cadence="The index comes out every three months. Review the other documents when a new estimate or budget is published",
        covers="A yearly index of what highway construction costs in the US since 2003, and selected official estimates, bids, funding and plans for Washington road, bridge, culvert and ferry work.",
        leaves_out="A construction cost index for Washington alone. The estimates are a hand-picked set, not every project. They do not split an increase into causes.")
    folder = contract.write_source(source, measures, rows, [dict(id="wa", kind="state", name="Washington", county="")], [])
    check("contract", contract.problems([contract.read_source(folder)]), [])
    for r in rows:
        if r["measure_id"] != "highway_cost_index" or r["period"] in ("2015", "2021", "2025"):
            print(r["measure_id"], "|", r["category"], "|", r["period"], "|", r["value"])


if __name__ == "__main__":
    main()
