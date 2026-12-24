"""State troopers: how many jobs are filled, how many drivers they stop, and who gets a ticket. Also speeding tickets statewide.

Four short official documents. The numbers in two of them are pictures of charts, so they were read by eye from pinned editions.
"""
import hashlib
import re
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path
from urllib.request import Request, urlopen

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1]))
from contract import write_source

WSP, WTSC = "https://wsp.wa.gov/wp-content/uploads/", "https://wtsc.wa.gov/wp-content/uploads/dlm_uploads/"
DOCUMENTS = {
    "drivers": (WSP + "2026/10/Traffic-Demographic-Report_2026.pdf", "29553406ab7aceff5fdacad0f7ec85630437f86ba71a07ee728db31ace945398"),
    "earlier": (WSP + "2025/12/WSP_Traffic-Stop-Demographic-Report_2025.pdf", None),
    "vacant": (WSP + "2023/12/Transportation-recruitment_retention-report-2023-10.pdf", "a43e7407b6fe05bcf198e9e2ff8abc8b4e69e2bab30b1ce4fa6e7d360e93c868"),
    "filled": (WSP + "2026/10/Quarterly-Report-on-Field-Force-Attrition-Q1-FY27.pdf", "e28cd80e95862ca18566a0dfc1fcae8bfb2eff010959e36501224c615ecc5b98"),
    "speeding": (WTSC + "2026/09/20_Traffic-Safety-Case-Filings_Feb2025.pdf", "e151c3d71ad5575a9e5146a9549c91b6e96ffdca79b288e79a9e3414cae65918"),
}
CONTACTS_URL = "https://www.wsp.wa.gov/wp-content/uploads/2023/04/2022_Annual-Report_WSP.pdf"
CONTACTS = {2019: 791_247, 2020: 617_931, 2021: 538_645, 2022: 537_456}  # Page 10 of the 2022 annual report.
SPEEDING = {2019: 366_292, 2020: 288_635, 2021: 240_736, 2022: 222_841, 2023: 276_027, 2024: 297_683}
FOUR_KINDS = {2019: 484_278, 2020: 359_110, 2021: 307_665, 2022: 289_837, 2023: 354_643, 2024: 392_946}
JOBS = 683
VACANT = {2017: 95.5, 2018: 73.4, 2019: 76.4, 2020: 25.6, 2021: 91.4, 2022: 188.0, 2023: 146.6}
FILLED_2026 = 583  # Average for July to September 2026.
GROUPS = ["White", "Black", "Native", "Asian", "Pacific Islander", "Hispanic", "Other"]
MEASURES = {
    "trooper_jobs_filled": ("Trooper jobs filled", "fte", "Field troopers, out of 683 the state has approved. October 1 of each year, worked out from the State Patrol's vacancy count. 2026 is the average for July to September."),
    "trooper_contacts": ("Times troopers stopped or approached someone", "offenses", "Officer-initiated contacts in the State Patrol's 2022 annual report. It counted differently in later reports, so they are not joined."),
    "trooper_tickets": ("Tickets troopers wrote", "offenses", "Traffic infractions issued, 2022 to 2024, from the State Patrol's December 2025 report. Excludes warnings and arrests."),
    "trooper_tickets_by_group": ("Tickets and arrests by troopers, by race and ethnicity", "offenses", "Citations, infractions and arrests, which the source cannot separate. Race and ethnicity are what the officer saw, not what the driver said."),
    "residents_15_up": ("Residents age 15 and up, by race and ethnicity", "people", "The population the State Patrol sets its counts against."),
    "speeding_tickets": ("Speeding tickets filed in court", "offenses", "Case filings for speeding, counted by the Traffic Safety Commission from court records. The report does not say whether it has King County District Court."),
    "safety_tickets": ("Tickets and charges for four risky habits", "offenses", "Case filings for speeding, distracted driving, seat belts and driving under the influence, counted by the Traffic Safety Commission from court records."),
}


def check(actual, expected, label):
    if actual != expected:
        raise ValueError(f"{label}: {actual} vs {expected}")


def read(name):
    url, digest = DOCUMENTS[name]
    with urlopen(Request(url, headers={"User-Agent": "civic-data-client/1.0"}), timeout=60) as response:
        pdf = response.read()
    if digest:
        check(hashlib.sha256(pdf).hexdigest(), digest, f"{name} changed")
    with tempfile.NamedTemporaryFile(suffix=".pdf") as file:
        file.write(pdf)
        file.flush()
        return subprocess.run(["pdftotext", "-layout", file.name, "-"], check=True, capture_output=True, text=True).stdout


def table(text, title):
    """Rows for each group in 2022 to 2025, checked against the printed total."""
    part = text[text.index(title):]
    rows = {g: [int(x.replace(",", "")) for x in re.search(rf"^\s*{g}\s+((?:[\d,]+\s+){{3}}[\d,]+)\s*$", part, re.M)[1].split()] for g in GROUPS + ["Total"]}
    total = rows.pop("Total")
    return rows, total


def main():
    with ThreadPoolExecutor(3) as pool:
        text = dict(zip(DOCUMENTS, pool.map(read, DOCUMENTS)))
    figures = []

    def emit(mid, year, value, category="", status="final"):
        figures.append(dict(government_id="wa", measure_id=mid, category=category, period_type="calendar_year", period=str(year), value=value, status=status, data_through=""))

    trooper_line = re.search(r"Troopers\*\s+([\d. ]+)", text["vacant"])[1].split()[:7]
    check([float(x) for x in trooper_line], list(VACANT.values()), "vacancies")
    check(re.search(r"Quarterly Average of Filled Positions\s+(\d+)", text["filled"])[1], str(FILLED_2026), "filled")
    check(text["filled"].count(str(JOBS)) >= 4, True, "approved jobs")
    for year, vacant in VACANT.items():
        emit("trooper_jobs_filled", year, round(JOBS - vacant, 1))
    emit("trooper_jobs_filled", 2026, FILLED_2026)
    for year, n in CONTACTS.items():
        emit("trooper_contacts", year, n)
    issued = text["earlier"][text["earlier"].index("TOTAL TRAFFIC INFRACTION ISSUED"):]
    for year in (2022, 2023, 2024):
        row = [int(x.replace(",", "")) for x in re.search(rf"^\s*{year}\s+([\d, ]+)$", issued, re.M)[1].split()]
        check(sum(row[:-1]), row[-1], f"tickets {year}")
        emit("trooper_tickets", year, row[-1])
    for title, mid in [("Population data provide the baseline", "residents_15_up"), ("Citations/Infractions & Arrests\n", "trooper_tickets_by_group")]:
        rows, total = table(text["drivers"], title)
        for i, year in enumerate(range(2022, 2026)):
            added = sum(r[i] for r in rows.values())
            # The printed population total leaves out Native residents, and is up to 1,000 people off besides.
            missing = rows["Native"][i] if mid == "residents_15_up" else 0
            check(abs(added - total[i] - missing) <= (1_000 if missing else 1), True, (mid, year, added - total[i]))
            emit(mid, year, added if missing else total[i])
            for group, values in rows.items():
                emit(mid, year, values[i], group)
    for mid, values in (("speeding_tickets", SPEEDING), ("safety_tickets", FOUR_KINDS)):
        for year, n in values.items():
            emit(mid, year, n)
    check(round(100 * (1 - FOUR_KINDS[2022] / FOUR_KINDS[2019])), 40, "the report's 40 percent decrease")
    check([round(100 * (FOUR_KINDS[y] / FOUR_KINDS[y - 1] - 1)) for y in (2023, 2024)], [22, 11], "the report's 22 and 11 percent increases")
    write_source(
        dict(id=HERE.name, title="State troopers, traffic stops and speeding tickets", publisher="Washington State Patrol and Washington Traffic Safety Commission", url="https://wsp.wa.gov/legislative-reports/",
             urls={**{k: v[0] for k, v in DOCUMENTS.items()}, "contacts": CONTACTS_URL}, retrieved_at=date.today().isoformat(), data_through="2026-09-30", update_cadence="Annual and quarterly reports",
             covers="Trooper jobs filled, 2017 to 2023 and 2026. Stops and other contacts, 2019 to 2022. Trooper tickets, 2022 to 2025, by race and ethnicity. Speeding tickets statewide, 2019 to 2024.",
             leaves_out="City police and sheriffs, except in the statewide speeding count. Tickets for having no insurance or expired tabs are not published."),
        [dict(id=k, label=a, basis="count" if u != "fte" else "count", unit=u, definition=d, source_id=HERE.name) for k, (a, u, d) in MEASURES.items()], figures)
    print(len(figures), "figures")


if __name__ == "__main__":
    main()
