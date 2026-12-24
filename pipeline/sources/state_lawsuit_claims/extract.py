"""Rebuild claim counts, large payouts and the age of the claims from the state's yearly tort payout reports.

The dollars paid each year are in state_lawsuit_payouts. This source answers what those totals cannot: how many
claims there are, how many cost a lot, and when the harm happened. Each report describes its largest payouts one by
one, sometimes with names. We keep only counts and sums. Never save a claimant's name, a claim number or a description.

    SSL_CERT_FILE=... python3 pipeline/sources/state_lawsuit_claims/extract.py
"""

from __future__ import annotations

import re
import sys
from datetime import date
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1]))
sys.path.insert(0, str(HERE.parent / "state_lawsuit_payouts"))
import contract  # noqa: E402
import extract as payouts  # noqa: E402  the reader for the same reports
import pdf_text  # noqa: E402

ID = "state_lawsuit_claims"
REPORTS = (2022, 2026)
DEPARTMENT = "Children, Youth, and Families"
PARTS = {"Children Admin": "Child welfare", "Non-Childen Admin": "Other parts of the department"}  # the report's spelling
UNDATED = "No date given"
check = payouts.check


def page_with(pages: list[list[str]], *words: str) -> list[str]:
    for page in pages:
        text = payouts.squash(page)
        if all(word in text for word in words):
            return page
    raise ValueError(f"no page with {words}")


def two_parts(page: list[str]) -> dict[str, dict[int, int]]:
    rows = payouts.yearly_table(page)
    return {name: next(v for k, v in rows.items() if payouts.squash([k]) == payouts.squash([row])) for row, name in PARTS.items()}


def large_events(page: list[str]) -> dict[int, dict[str, tuple[int, int]]]:
    """{year: {agency: (incidents over $100,000, dollars)}}"""
    result, year, names = {}, 0, []
    for line in page:
        header = re.match(r"(?:FY\s*)?(20\d\d)\s.*Amount", line)
        if header:
            year = int(header[1])
            names = [c for c in payouts.cells(line)[1:] if c not in ("Amount", "Percent") and not c.isdigit()]
        row = re.match(r"Events\s*>=?\s*\$100K\s+(.*)", line)
        if row and year:
            values = [payouts.dollars(c) for c in payouts.cells(row[1]) if payouts.NUMBER.fullmatch(c)]
            check(f"FY{year} large incidents", (len(names), len(values)), (5, 10))
            result[year] = dict(zip(names, zip(values[::2], values[1::2])))
    return result


LABEL = re.compile(r"(?:Claims?/Occurrences?|Claimants?|Datesofincidents|Dateofincident|Datesclaimsfiled|Dateclaimfiled|Indemnitypaid):", re.I)


def labels_first(page: list[str]) -> list[str]:
    """Two pages draw each value just above its label. Put it back after the label."""
    lines: list[str] = []
    for line in page:
        if LABEL.fullmatch(re.sub(r"\s", "", line)) and lines and not LABEL.match(re.sub(r"\s", "", lines[-1])):
            lines.append(line + "  " + lines.pop())
        else:
            lines.append(line)
    return lines


def listed(pages: list[list[str]]) -> list[dict]:
    """The payouts the report describes: which department, first year of harm, dollars, and whether it was sexual abuse."""
    start = next(i for i, page in enumerate(pages) if "highesttortindemnitypayouts" in payouts.squash(page) and i > 5)
    text = "\n".join("\n".join(line for line in labels_first(page) if not re.match(r"Page\s+\d+\s+of", line)) for page in pages[start:])
    text = text[:text.index("Large payouts") if "Large payouts" in text else None]
    claims = []
    agency = ""
    for block in re.split(r"(?=\n[^\n]*Claims\s+and\s+Litigation)|(?=\nClaims?/Occurrences?:)", text):
        flat = re.sub(r"\s", "", block)
        title = re.search(r"WashingtonState(.+?)ClaimsandLitigation", flat)
        if title:
            agency = title[1]
        paid = re.search(r"Indemnitypaid:\$([\d,]+)", flat)
        if not paid:
            continue
        dates = re.search(r"Dates?ofincidents?:(.*?)Dates?claims?filed", flat, re.I)
        years = [int(y) for y in re.findall(r"(?<!\d)(?:\d{1,2},)?((?:19|20)\d\d)(?!\d)", dates[1])] if dates else []
        words = flat[paid.end():].lower()
        claims.append(dict(agency=agency, year=min(years, default=0), paid=int(paid[1].replace(",", "")), sexual="sexual" in words))
    return claims


def main() -> None:
    documents = {year: pdf_text.read(payouts.fetch(payouts.FILES + payouts.REPORTS[year])) for year in REPORTS}
    new, old = documents[2026], documents[2022]
    figures = []

    def add(measure: str, period: int, value: int, category: str = "") -> None:
        figures.append(dict(government_id="wa", measure_id=measure, category=category, period_type="fiscal_year",
                            period=f"FY{period}", value=value, status="final", data_through=""))

    # Claims filed. The reports overlap by four years, and must agree there.
    filed = payouts.yearly_table(page_with(new, "statewidetortclaimfiling"))
    printed = {payouts.dollars(m) for line in page_with(new, "statewidetortclaimfiling") for m in re.findall(r"([\d,]+)\s+Total", line)}
    check("agencies in the claim table", len(filed), 5)
    for year in range(2019, 2027):
        total = sum(row[year] for row in filed.values())
        if total not in printed:
            raise ValueError(f"FY{year}: agencies add to {total}, which the report does not print")
        add("lawsuit_claims_filed", year, total)
    before = two_parts(page_with(old, "distributionofdcyfclaims"))
    now = two_parts(page_with(new, "distributionofdcyfclaims"))
    for name in PARTS.values():
        check(f"{name}, FY2019 to FY2022", [now[name][y] for y in range(2019, 2023)], [before[name][y] for y in range(2019, 2023)])
        for year, value in (before[name] | now[name]).items():
            add("lawsuit_claims_children", year, value, name)
    for year in sorted(before["Child welfare"] | now["Child welfare"]):
        total = sum((before[n] | now[n])[year] for n in PARTS.values())
        add("lawsuit_claims_children", year, total)
        if year >= 2020:  # before that, one table counts juvenile rehabilitation under Social and Health Services
            check(f"children's department claims, FY{year}", total, filed["DCYF"][year])

    # What was paid about each part of the department.
    paid = two_parts(page_with(new, "dcyfindemnitypayouts", "admin"))
    for name, row in paid.items():
        for year, value in row.items():
            add("lawsuit_payouts_children", year, value, name)

    # Large incidents.
    events = large_events(page_with(new, "largepayoutsresultfromasmallnumberofevents", "severity=high"))
    check("years with large incidents", sorted(events), list(range(2019, 2027)))
    for year, row in events.items():
        add("lawsuit_large_incidents", year, sum(count for count, _ in row.values()))
        count, dollars = row["DCYF"]
        add("lawsuit_large_incidents", year, count, DEPARTMENT)
        add("lawsuit_large_payouts", year, dollars, DEPARTMENT)
        add("lawsuit_large_payouts", year, sum(value for _, value in row.values()))
    check("incidents over $100,000 in FY2026", sum(count for count, _ in events[2026].values()), 286)

    outside = next(v for k, v in payouts.yearly_table(page_with(new, "agodefensecosts", "saagcosts")).items() if k.startswith("SAAG"))
    for year, value in outside.items():
        add("lawsuit_outside_lawyers", year, value)

    # When the harm happened, for the largest payouts of the newest year.
    described = listed(new)
    claims = [c for c in described if c["agency"].startswith("DepartmentofChildren")]
    check("payouts the report describes for the department", (len(claims), sum(c["paid"] for c in claims)), (79, 321_072_965))
    check("smallest payout described", min(c["paid"] for c in claims), 1_000_000)
    for claim in claims:
        if claim["year"] and not 1950 <= claim["year"] <= 2026:
            raise ValueError(f"a claim is dated {claim['year']}")
    decades = sorted({c["year"] // 10 * 10 for c in claims})
    for decade in decades:
        group = [c for c in claims if c["year"] // 10 * 10 == decade]
        name = f"{decade}s" if decade else UNDATED
        add("lawsuit_big_children_count", 2026, len(group), name)
        add("lawsuit_big_children_paid", 2026, sum(c["paid"] for c in group), name)
    add("lawsuit_big_children_count", 2026, len(claims))
    add("lawsuit_big_children_paid", 2026, sum(c["paid"] for c in claims))
    for name, wanted in (("Include sexual abuse", True), ("Other harm", False)):
        group = [c for c in claims if c["sexual"] == wanted]
        add("lawsuit_big_children_kind", 2026, len(group), name)
        add("lawsuit_big_children_kind_paid", 2026, sum(c["paid"] for c in group), name)
    three = sorted(claims, key=lambda c: -c["paid"])[:3]
    if min(c["year"] for c in three) < 2019 or any(c["sexual"] for c in three):
        raise ValueError("the three largest payouts are no longer about recent harm of other kinds")
    add("lawsuit_big_children_paid", 2026, sum(c["paid"] for c in three), "Three largest")
    check("largest payout about any agency", max(c["paid"] for c in described), three[0]["paid"])
    add("lawsuit_largest_payout", 2026, three[0]["paid"])

    apart = "Counts claims or incidents, not lawsuits. Many claims are settled or denied before anyone sues."
    big = "Payouts of $1 million or more about this department in fiscal year 2026, which the report describes one by one."

    def measure(name: str, label: str, definition: str, unit: str = "usd") -> dict:
        return dict(id=name, label=label, basis="payment" if unit == "usd" else "count", unit=unit, definition=definition, source_id=ID)

    # The contract has no unit for claims. "offenses" is the plain count that court filings already use.
    measures = [
        measure("lawsuit_claims_filed", "Claims filed against the state",
                f"Tort claims filed with the Office of Risk Management in the fiscal year. {apart}", "offenses"),
        measure("lawsuit_claims_children", "Claims filed about the children's department",
                "Claims about the Department of Children, Youth, and Families, and about the same programs before it was formed in July 2018. "
                f"Child welfare includes foster care. Other parts include juvenile rehabilitation. {apart}", "offenses"),
        measure("lawsuit_payouts_children", "Settlements and judgments about each part of the children's department",
                "Already included in settlements and judgments paid. Juvenile rehabilitation is in the other parts."),
        measure("lawsuit_large_incidents", "Incidents that cost the state more than $100,000",
                "Incidents with settlements or judgments over $100,000 paid in the year. One incident can lead to several claims.", "offenses"),
        measure("lawsuit_large_payouts", "Paid on incidents that cost more than $100,000", "Already included in settlements and judgments paid."),
        measure("lawsuit_outside_lawyers", "Outside lawyers defending the state",
                "Private lawyers appointed as special assistant attorneys general. Already included in the cost of defending the state."),
        measure("lawsuit_big_children_count", "Large payouts about the children's department, by decade of the harm",
                f"{big} Sorted by the first date of harm the report gives.", "offenses"),
        measure("lawsuit_big_children_paid", "Dollars in large payouts about the children's department, by decade of the harm",
                f"{big} Sorted by the first date of harm the report gives. Three largest is part of the 2010s and 2020s."),
        measure("lawsuit_largest_payout", "Largest single payout of the year", "The largest settlement or judgment the report describes, about any agency."),
        measure("lawsuit_big_children_kind", "Large payouts about the children's department, by kind of harm",
                f"{big} A payout counts as including sexual abuse when the report's description says so.", "offenses"),
        measure("lawsuit_big_children_kind_paid", "Dollars in large payouts about the children's department, by kind of harm",
                f"{big} A payout counts as including sexual abuse when the report's description says so."),
    ]
    notes = [
        dict(government_id="wa", measure_id="lawsuit_claims_filed", category="", period="FY2023", kind="context",
             note="The report says the increase this year was primarily due to the governor's vaccine mandate for employees."),
        dict(government_id="wa", measure_id="lawsuit_claims_filed", category="", period="FY2026", kind="context",
             note="Includes 534 claims about the agency the report calls DOE, up from 5 the year before. The report does not say why."),
    ]
    source = {
        "id": ID,
        "title": "Tort Claim Indemnity Payout Analysis, fiscal years 2022 and 2026: claims filed and large payouts",
        "publisher": "Washington Department of Enterprise Services, Office of Risk Management",
        "url": payouts.FILES + payouts.REPORTS[2026],
        "index_url": payouts.INDEX,
        "files": [payouts.FILES + payouts.REPORTS[y] for y in REPORTS],
        "retrieved_at": date.today().isoformat(),
        "data_through": "2026-06",
        "covers": "Claims filed against state agencies, incidents that cost more than $100,000, and when the harm happened in the largest "
                  "payouts of fiscal year 2026 about the Department of Children, Youth, and Families.",
        "leaves_out": "The University of Washington, cities, counties and school districts. How many claims the state won or had dismissed. "
                      "Names and descriptions of claims, which the reports print and we do not save.",
        "update_cadence": "Yearly, in October.",
    }
    folder = contract.write_source(source, measures, figures, notes=notes)
    for row in contract.read_source(folder)["figures"]:
        print(row["measure_id"], row["period"], row["category"], row["value"])


if __name__ == "__main__":
    main()
