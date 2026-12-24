"""What the state expects claims to cost, the money lawmakers added in 2026, and what the governor's plan would save.

The amounts are copied from pinned official PDFs. The extractor downloads each file, stops if it changed, and, where the
file has readable text, checks that every amount is printed on the page named here.

    SSL_CERT_FILE=... python3 pipeline/sources/state_lawsuit_costs_ahead/extract.py
"""

from __future__ import annotations

import hashlib
import re
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path
from urllib.request import Request, urlopen

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1]))
sys.path.insert(0, str(HERE.parent / "state_lawsuit_payouts"))
import contract  # noqa: E402
import pdf_text  # noqa: E402

ID = "state_lawsuit_costs_ahead"
OFM = "https://ofm.wa.gov/wp-content/uploads/"
REPORT = OFM + "sites/default/files/public/accounting/report/CAFR/{0}/ACFR{1}.pdf"
# name: (address, SHA-256, PDF page, amounts printed there)
FILES = {
    "2021": (REPORT.format(2021, 21), "063a65a8159ac2769c5c60fffc5129c88817421d87a6db01dba28e4b5a0c2833", 133, ("649,095", "1,194,078", "1,194,462")),
    "2022": (REPORT.format(2022, 22), "08824123fa011bd8dbceae2dc405c94d582472127806bf375a3d95197da52e0b", 136, ("1,194,462", "1,556,098")),
    "2024": (REPORT.format(2024, 24), "5b123e5ac408e53b8f4c6e0d5fa5f3880c0346898ba5e30b09bb3b71cdee5a7b", 140, ("1,518,162", "2,490,543")),
    "2026": (OFM + "2026/12/2026_ACFR_State_of_Washington.pdf", "8414616c59158c8a3d053dc2dfdc5f66c28ffff5cb740751435b6dc9a68b2151", 155,
             ("2,490,543", "2,509,885", "4,420,610")),
    "plan": (OFM + "2026/12/WA-Governors_2027-29_Proposed_Budget_Full.pdf", "a8faf69564ea86c941aee0dc80e465a4f71047235028843bf109fffc2f6999b0", 0,
             ("$870million", "$387million", "$46million", "$71million", "$366million", "$172millionin2020", "$627millionin2026")),
    # The text in this file cannot be read by pdf_text, so its fingerprint is the only check. Pages O-231 and O-233.
    "notes": ("https://fiscal.wa.gov/statebudgets/2026proposals/Documents/co/2026LBNo.pdf", "1f2c5e2159ca94b7e30c1ebc6b1ce2ffaabde7fe2e5b3ead761b98ffbb8f831b", 0, ()),
}
# June 30 balances, in thousands. Each report prints two years, and neighbors agree.
EXPECTED = {2020: 1_194_078, 2021: 1_194_462, 2022: 1_556_098, 2023: 1_518_162, 2024: 2_490_543, 2025: 2_509_885, 2026: 4_420_610}
# Self-Insurance Liability Premium added to the children's department, in thousands. NGF-O is the main account. The notes list only General Fund-State and General Fund-Federal.
ADDED = {"The state's main account": 952_027, "Federal money": 142_258}
ADDED_TOTAL = 1_094_285
PLAN = {
    "Pay most of any judgment over $5 million later": 387_000_000,
    "Decide older claims outside court first": 366_000_000,
    "Ask for more proof in some claims filed after age 40": 71_000_000,
    "Settle more claims before a lawsuit": 46_000_000,
}
PLAN_TOTAL = 870_000_000


def fetch(url: str) -> bytes:
    with urlopen(Request(url, headers={"User-Agent": "civic-data-client/1.0"}), timeout=90) as response:
        return response.read()


def review(name: str) -> None:
    url, digest, page, amounts = FILES[name]
    data = fetch(url)
    found = hashlib.sha256(data).hexdigest()
    if found != digest:
        raise ValueError(f"{name}: the file changed. Read it again before using these amounts. {found}")
    if amounts:
        pages = [re.sub(r"\s", "", "".join(lines)) for lines in pdf_text.read(data)]
        text = pages[page - 1] if page else "".join(pages)
        missing = [a for a in amounts if a not in text]
        if missing:
            raise ValueError(f"{name}: page {page} no longer prints {missing}")


def main() -> None:
    with ThreadPoolExecutor(max_workers=6) as pool:
        list(pool.map(review, FILES))
    if sum(ADDED.values()) != ADDED_TOTAL or sum(PLAN.values()) != PLAN_TOTAL:
        raise ValueError("the parts do not add up to the printed totals")

    def row(measure, category, kind, period, value, status="final"):
        return dict(government_id="wa", measure_id=measure, category=category, period_type=kind, period=period,
                    value=value, status=status, data_through="")

    figures = [row("lawsuit_expected_costs", "", "fiscal_year", f"FY{year}", value * 1000) for year, value in EXPECTED.items()]
    figures += [row("lawsuit_money_added", name, "biennium", "2025-27", value * 1000) for name, value in ADDED.items()]
    figures += [row("lawsuit_money_added", "", "biennium", "2025-27", ADDED_TOTAL * 1000)]
    figures += [row("lawsuit_plan_savings", name, "biennium", "2027-29", value, "proposed") for name, value in PLAN.items()]
    figures += [row("lawsuit_plan_savings", "", "biennium", "2027-29", PLAN_TOTAL, "proposed")]
    figures += [row("lawsuit_program_spending", "", "fiscal_year", "FY2020", 172_000_000),
                row("lawsuit_program_spending", "", "fiscal_year", "FY2026", 627_000_000)]

    def measure(name, label, basis, definition):
        return dict(id=name, label=label, basis=basis, unit="usd", definition=definition, source_id=ID)

    measures = [
        measure("lawsuit_expected_costs", "Expected cost of claims for harm that already happened", "forecast",
                "What the state had recorded on June 30 as owed on tort claims: claims waiting to be settled, an estimate for harm that has "
                "happened but has not been reported, and the cost of defending them. An actuary's estimate, which the report says could be "
                "well off. Do not add years. Leaves out the University of Washington."),
        measure("lawsuit_money_added", "Money added for lawsuit costs in 2026", "enacted_budget",
                "Self-insurance liability premium that the 2026 supplemental budget added to the Department of Children, Youth, and Families for "
                "July 2025 to June 2027. The main account is what the budget notes call NGF-O. This is money going into the account that pays "
                "claims. Do not add it to payouts."),
        measure("lawsuit_plan_savings", "What the governor's 2026 proposals on claims would save", "proposed_budget",
                "Estimates in the governor's proposed 2027-29 budget. Paying part of a judgment later moves the cost and does not end it."),
        measure("lawsuit_program_spending", "Spending of the state's self-insurance liability program", "filed_actual",
                "As the governor's budget office rounds it. Includes payouts and legal defense."),
    ]
    source = {
        "id": ID,
        "title": "Annual Comprehensive Financial Reports 2021 to 2026, 2026 Legislative Budget Notes, and the governor's proposed 2027-29 budget: claims against the state",
        "publisher": "Washington Office of Financial Management and the Legislature's budget staff",
        "url": FILES["2026"][0],
        "files": [spec[0] for spec in FILES.values()],
        "retrieved_at": date.today().isoformat(),
        "data_through": "2026-12",
        "covers": "The recorded cost of claims against state agencies each June 30 from 2020 to 2026, the money the 2026 budget added to pay "
                  "claims, and the savings the governor's office expects from its proposals.",
        "leaves_out": "The University of Washington. A year-by-year forecast of payouts, which these reports do not give.",
        "update_cadence": "Yearly. The financial report comes out in the fall and the governor's budget in December.",
    }
    folder = contract.write_source(source, measures, figures)
    for item in contract.read_source(folder)["figures"]:
        print(item["measure_id"], item["period"], item["category"], item["value"])


if __name__ == "__main__":
    main()
