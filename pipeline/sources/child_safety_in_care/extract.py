"""Children counted as abused or neglected while in the state's care, from the state's own assessment for federal reviewers.

    SSL_CERT_FILE=... python3 pipeline/sources/child_safety_in_care/extract.py
"""

from __future__ import annotations

import re
import sys
from datetime import date
from pathlib import Path
from urllib.request import Request, urlopen

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1]))
sys.path.insert(0, str(HERE.parent / "state_lawsuit_payouts"))
import contract  # noqa: E402
import pdf_text  # noqa: E402

ID = "child_safety_in_care"
URL = "https://www.dcyf.wa.gov/sites/default/files/pdf/reports/washington-statewide-assessment-cfsr-round-4-pac-wcag-report.pdf"
SETTINGS = {"Kinship Care": "With relatives or family friends", "Foster Care licensed": "Licensed foster homes",
            "Congregate Care": "Group care", "Mixed Settings": "More than one kind of placement"}


def main() -> None:
    with urlopen(Request(URL, headers={"User-Agent": "civic-data-client/1.0"}), timeout=90) as response:
        pages = pdf_text.read(response.read())
    page = next(p for p in pages if any("Number of victims" in line for line in p))
    if "Apr2024-Mar2025" not in re.sub(r"\s", "", "".join(page)):
        raise ValueError("the table covers other months now")
    figures = []

    def add(measure: str, value: float, category: str = "") -> None:
        figures.append(dict(government_id="wa", measure_id=measure, category=category, period_type="fiscal_year",
                            period="FY2025", value=value, status="final", data_through=""))

    children = days = 0
    for line in page:
        row = re.fullmatch(r"(\D+?)\s+([\d.]+)  (\d+)  ([\d,]{5,})", line.strip())
        if not row:
            continue
        name = SETTINGS[re.sub(r"\W+", " ", row[1]).strip()]
        rate, count, time = float(row[2]), int(row[3]), int(row[4].replace(",", ""))
        if abs(count / time * 100_000 - rate) > 0.06:
            raise ValueError(f"{name}: {count} children in {time} days is not {rate}")
        add("children_harmed_in_care", count, name)
        children, days = children + count, days + time
    if len(figures) != len(SETTINGS):
        raise ValueError("the table no longer has four placement settings")
    summary = re.search(r"MaltreatmentinCareState:([\d.]+)\|FederalTarget:([\d.]+)orless", re.sub(r"\s", "", "".join("".join(p) for p in pages)))
    rate = children / days * 100_000
    # The report prints this rate with the months of the year before. The table gives the same rate for these months.
    if round(rate, 1) != float(summary[1]):
        raise ValueError(f"the table gives {rate:.1f} and the summary prints {summary[1]}")
    add("child_harm_rate_in_care", rate)
    add("child_harm_rate_target", float(summary[2]))

    who = "Counts harm by anyone, including parents during visits, relatives, caregivers and other children."
    months = "April 2024 to March 2025, stored under fiscal year 2025."
    late = "Some harm may have happened before the child came into care, because the date recorded can be the date it was reported."

    def measure(name, label, unit, basis, definition):
        return dict(id=name, label=label, basis=basis, unit=unit, definition=definition, source_id=ID)

    measures = [
        measure("children_harmed_in_care", "Children abused or neglected while in state care", "people", "count",
                f"By where the child spent at least three quarters of their time in care. {months} {who} {late}"),
        measure("child_harm_rate_in_care", "Children abused or neglected for every 100,000 days in state care", "index", "context",
                f"Worked out from the state's table. {months} {who} {late}"),
        measure("child_harm_rate_target", "Federal target for children abused or neglected in state care", "index", "context",
                "For every 100,000 days in care, or less."),
    ]
    source = {
        "id": ID,
        "title": "Child and Family Services Review, Round 4, Statewide Assessment",
        "publisher": "Washington Department of Children, Youth, and Families",
        "url": URL,
        "retrieved_at": date.today().isoformat(),
        "data_through": "2025-03",
        "covers": "Children in the state's care for more than seven days whom the department counts as abused or neglected in that time, April 2024 to March 2025.",
        "leaves_out": "Harm that nobody reported. Young people in the state's juvenile rehabilitation centers who are not foster children.",
        "update_cadence": "Once for each federal review. The department also publishes a yearly progress report.",
    }
    folder = contract.write_source(source, measures, figures)
    for item in contract.read_source(folder)["figures"]:
        print(item["measure_id"], item["category"], item["value"])


if __name__ == "__main__":
    main()
