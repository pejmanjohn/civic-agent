"""What teachers are paid, from the statewide line of OSPI's yearly personnel reports.

Needs pdftotext. Table 19 covers classroom teachers (duty roots 31 to 34) and ends with a State Summary. Its amounts
are averages for a full-time job. Use total pay to compare years. In 2018-19 districts moved much of what they
paid through extra contracts into base pay, so base pay jumps that year by far more than teachers' pay did.
"""
import re
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from decimal import Decimal
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from state_operating_budget.fiscal import check, contract, fetch

SID = HERE.name
PAGE = "https://ospi.k12.wa.us/policy-funding/school-apportionment/school-publications/personnel-summary-reports"
FILES = "https://ospi.k12.wa.us/sites/default/files/"
REPORTS = {
    "2017-18": "2023-10/allpersonnelsummaryreport2017-18.pdf",
    "2018-19": "2023-10/allpersonnelsummaryreport2018-19.pdf",
    "2019-20": "2023-10/allpersonnelsummaryreport2019-20_0_0.pdf",
    "2020-21": "2023-10/allpersonnelsummaryreport2020-21.pdf",
    "2021-22": "2022-12/AllPersonnelSummaryReport2021-22.pdf",
    "2022-23": "2023-10/allpersonnelsummaryreport2022-23.pdf",
    "2023-24": "2024-02/allpersonnelsummaryreport2023-24.pdf",
    "2024-25": "2025-02/allpersonnelsummaryreport2024-25.pdf",
    "2025-26": "2026-02/allpersonnelsummaryreport2025-26.pdf",
}
# Printed values that the parsed ones must match.
KNOWN = {"2018-19": (62393.06, 73101, 84187), "2024-25": (61686.8, 96560, 109904)}
TITLE = re.compile(r"Table 19[^\n]*Certificated Teacher[^\n]*31, 32, 33, 34")


def statewide(year):
    text = subprocess.run(["pdftotext", "-layout", "-", "-"], input=fetch(FILES + REPORTS[year]), capture_output=True, check=True).stdout.decode()
    pages = [m.start() for m in TITLE.finditer(text)]
    check(f"{year} is the final edition", "Final" in text[pages[-1] - 400:pages[-1]], True)
    line = re.search(r"State Summary([^\n]*)", text[pages[-1]:])[1]
    # Individuals, extra pay for each, jobs, an experience index until 2019-20, base, total, insurance, required benefits, days.
    cells = [Decimal(c.replace(",", "")) for c in line.replace("$", "").split()]
    check(f"{year} columns", len(cells), 9 if year <= "2019-20" else 8)
    if len(cells) == 9:
        del cells[3]
    return cells[2:7]


def main():
    with ThreadPoolExecutor(max_workers=3) as pool:
        found = dict(zip(REPORTS, pool.map(statewide, REPORTS)))
    for year, printed in KNOWN.items():
        check(f"{year} printed values", tuple(float(v) for v in found[year][:3]), printed)
    staff = {r["period"]: float(r["value"]) for r in contract.read_source(HERE.parent / "school_finance")["figures"]
             if r["measure_id"] == "school_staff" and r["category"] == "Teachers" and r["government_id"] == "wa"}
    rows = []
    for year, (jobs, base, total, insurance, required) in found.items():
        if not 40000 < base < total < 200000 or not 180 >= insurance / 100 > 80:
            raise ValueError(f"{year}: the columns moved")
        if year in staff and abs(staff[year] - float(jobs)) > 1:
            raise ValueError(f"{year}: the number of teachers does not match school_finance")
        for name, value in (("teacher_jobs", jobs), ("teacher_base_pay", base), ("teacher_pay", total), ("teacher_benefits", insurance + required)):
            rows.append(dict(government_id="wa", measure_id=name, category="", period_type="school_year", period=year, value=value,
                             status="final", data_through=""))
    same = "OSPI personnel summary, Table 19, State Summary. Classroom teachers, duty roots 31 to 34. Average for a full-time job. Current dollars. "
    measures = [
        dict(id="teacher_pay", source_id=SID, label="Average teacher pay, including extra contracts", unit="usd", basis="filed_actual",
             definition=same + "Total final salary, which adds contracts for extra days and duties such as coaching. Leaves out benefits. "
                               "OSPI says the average can be overstated for part-time teachers with extra contracts."),
        dict(id="teacher_base_pay", source_id=SID, label="Average teacher base pay", unit="usd", basis="filed_actual",
             definition=same + "Do not compare years before 2018-19 with later ones. Districts moved extra pay into base pay that year."),
        dict(id="teacher_benefits", source_id=SID, label="Average cost of a teacher's benefits", unit="usd", basis="filed_actual",
             definition=same + "What the district pays for health insurance, pensions, Social Security and other required benefits."),
        dict(id="teacher_jobs", source_id=SID, label="Teaching jobs", unit="fte", basis="count",
             definition="Full-time equivalent classroom teachers in the same table. Matches the teachers in school_staff."),
    ]
    source = dict(
        id=SID, title="Washington teacher pay", publisher="Washington Office of Superintendent of Public Instruction (OSPI)",
        url=PAGE, reports={year: FILES + path for year, path in REPORTS.items()},
        retrieved_at=date.today().isoformat(), data_through="2025-26", update_cadence="Yearly. A preliminary edition comes out first and is replaced by the final one",
        covers="Average pay, benefits and number of full-time classroom teaching jobs statewide since 2017-18.",
        leaves_out="Pay by district, by years of experience or by degree. Averages change when the mix of teachers changes, even if no one gets a raise.")
    folder = contract.write_source(source, measures, rows, [dict(id="wa", kind="state", name="Washington", county="")], [])
    check("contract", contract.problems([contract.read_source(folder)]), [])
    for year, values in found.items():
        print(year, *values)


if __name__ == "__main__":
    main()
