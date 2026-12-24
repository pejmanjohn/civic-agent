"""Lines from the year-end reports school districts file: special education, outside services, state levy help and technology levies.

The totals must match school_finance, which reads the same reports in another way.
"""
import csv
import io
import sys
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from state_operating_budget.fiscal import check, contract, fetch

SID, YEAR = HERE.name, "2025-26"
FILES = "https://ospi.k12.wa.us/sites/default/files/"
SPENT = FILES + "2026-12/actualsgeneralfundexpenditures2526.csv"
TOOK_IN = FILES + "2026-12/actualsgeneralfundrevenues2526.csv"
MANUAL = FILES + "2025-08/000_sd_accounting_manual_2025.pdf"
ADDENDUM = FILES + "2026-04/2526_sdam_addendum3_260331_0.pdf"
# OSPI's accounting manual: programs 21 to 29 are special education, 3300 is Local Effort Assistance, and
# 9902 is money moved in from a technology and maintenance levy.
# Activities 11 to 15 are the district office, 21 is supervision and 23 is the principal's office. Object 3 is the pay of staff in jobs that need no
# education certificate.
OFFICES = {"11", "12", "13", "14", "15", "21", "23"}
SPECIAL = {"21", "22", "24", "25", "26", "29"}
LINES = {"3300": "school_levy_help", "9902": "school_technology_levy_moved"}


def table(link):
    return list(csv.DictReader(io.StringIO(fetch(link).decode("utf-8-sig"))))


def main():
    with ThreadPoolExecutor(2) as pool:
        spent, took_in = pool.map(table, (SPENT, TOOK_IN))
    totals = defaultdict(float)
    everything = {"school_spending": 0.0, "school_revenue": 0.0}
    for r in spent:
        gov, amount = "school:" + r["County District Code"].zfill(5), float(r["Amount"])
        everything["school_spending"] += amount
        if r["Program Code"][:1] == "2":
            check("a special education program we know", r["Program Code"] in SPECIAL, True)
            totals[gov, "school_special_education", ""] += amount
        if r["Object Code"] == "3" and r["Activity Code"] in OFFICES:
            totals[gov, "school_office_staff_pay", ""] += amount
        # Object 7 is purchased services. Program 99 is getting students to school.
        if r["Object Code"] == "7" and (r["Program Code"] == "99" or r["Program Code"][:1] == "2"):
            totals[gov, "school_outside_services", "Student transportation" if r["Program Code"] == "99" else "Special education"] += amount
    for r in took_in:
        gov, code, amount = "school:" + r["County District Code"].zfill(5), r["Revenue Code"], float(r["Amount"])
        if code.endswith("000"):  # the total of its group
            everything["school_revenue"] += amount
        if code in LINES:
            totals[gov, LINES[code], ""] += amount
    finance = contract.read_source(HERE.parent / "school_finance")
    for measure, total in everything.items():
        printed = next(float(r["value"]) for r in finance["figures"]
                       if (r["government_id"], r["measure_id"], r["category"], r["period"]) == ("wa", measure, "", YEAR))
        if abs(total - printed) > 5:
            raise ValueError((measure, total, printed))
    known = {g["id"] for g in finance["governments"]}
    check("districts we do not know", {gov for gov, _, _ in totals} - known, set())
    for measure, part in {key[1:] for key in totals}:
        totals["wa", measure, part] = sum(v for (_, m, c), v in totals.items() if (m, c) == (measure, part))
    rows = [dict(government_id=gov, measure_id=measure, category=part, period_type="school_year", period=YEAR, value=round(value, 2),
                 status="final", data_through="") for (gov, measure, part), value in totals.items()]

    def measure(id, label, definition):
        return dict(id=id, source_id=SID, label=label, unit="usd", basis="filed_actual", definition=definition)

    measures = [
        measure("school_special_education", "School spending on special education",
                "General fund spending in programs 21 to 29 of OSPI's accounting manual, from state, federal and local money. It is on top of what "
                "a district spends on these students in regular classes."),
        measure("school_office_staff_pay", "Pay of office staff in school administration",
                "Salaries of classified staff (object 3) in the district office, supervision and principals' offices (activities 11 to 15, 21 and 23). These are jobs that do not "
                "require a state education certificate, such as office workers and business managers. Leaves out benefits."),
        measure("school_outside_services", "School spending on outside services, by what they were for",
                "General fund purchased services (object 7), which are mostly work done by outside companies. Student transportation is program 99 and special education is programs 21 to 29. "
                "Other purchased services are in school_spending_by_type."),
        measure("school_levy_help", "State levy help for school districts",
                "Revenue code 3300, Local Effort Assistance. The state pays it to districts where property is worth less for each student. It is part of State in school_revenue."),
        measure("school_technology_levy_moved", "Technology and maintenance levy money used to run schools",
                "Revenue code 9902. Money moved into the general fund from a technology and maintenance levy that voters approved. "
                "It is part of Loans, asset sales and transfers in school_revenue. The code was new in 2025-26."),
    ]
    source = dict(
        id=SID, title="School district year-end reports (F-196), detail", publisher="Washington Office of Superintendent of Public Instruction (OSPI)",
        url="https://ospi.k12.wa.us/safs-data-files", files=dict(spending=SPENT, revenue=TOOK_IN, accounting_manual=MANUAL, code_9902=ADDENDUM),
        retrieved_at=date.today().isoformat(), data_through=YEAR, update_cadence="Yearly, in December",
        covers="What each district paid office staff in administration, spent on special education and spent on outside services for it and for student transportation, and got in state levy help and from technology levies, in 2025-26.",
        leaves_out="Other programs and earlier years. Districts can differ in how they split a student's cost between regular and special education.")
    folder = contract.write_source(source, measures, rows)
    for r in rows:
        if r["government_id"] in ("wa", "school:17001", "school:39007"):
            print(r["government_id"], r["measure_id"], r["category"], r["value"])
    print(len(rows), "figures in", folder.name)


if __name__ == "__main__":
    main()
