"""Fire department calls and firefighters in Washington, from the State Fire Marshal and the police and fire pension plan.

Needs pdftotext. The fire reports print a five-year table for each of nine regions. We add the regions up, and check that the
sum matches the printed state total for 2019. Run with SSL_CERT_FILE set to a current CA bundle.
"""
import html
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
REPORT_2019 = "https://wsp.wa.gov/wp-content/uploads/2020/04/2019-Fire-in-Washington.pdf"
REPORT_2024 = "https://wsp.wa.gov/wp-content/uploads/2025/07/2024-Fire-in-Washington-Report.pdf"
PENSION_2015 = "https://leoff.wa.gov/sites/default/files/2020-02/2015.LAVR_.pdf"
PENSION_2024 = "https://leoff.wa.gov/sites/default/files/2025-12/2024.LAVR_.pdf"
PENSION_NOW = "https://leoff.wa.gov/member-resources/demographics-faqs"
MEDICAL, OFFICERS, FIREFIGHTERS = "Rescue and medical", "Police officers and sheriff's deputies", "Firefighters"


def text(url):
    return subprocess.run(["pdftotext", "-layout", "-", "-"], input=fetch(url), capture_output=True, check=True).stdout.decode("utf-8", "replace")


def numbers(line):
    return [int(n.replace(",", "")) for n in re.findall(r"(?<![$\d,])\d[\d,]*", line)]


def found(pattern, words):
    match = re.search(pattern, words, re.S)
    if not match:
        raise ValueError(f"The document no longer says {pattern!r}")
    return [int(n.replace(",", "")) for n in match.groups()]


def regions(report):
    """Calls in every region from 2015 to 2019, added together."""
    lines = report.splitlines()
    starts = [i for i, line in enumerate(lines) if "Five-Year Incident Type Summary" in line]
    check("regions", len(starts), 9)
    medical, every = [0] * 5, [0] * 5
    for start in starts:
        block = lines[start:start + 52]
        at = next(i for i, line in enumerate(block) if "Rescue and Emergency Medical Service" in line)
        rows = [next(numbers(line) for line in block[at:at + 5] if "Inc" in line and len(numbers(line)) == 6),
                next(numbers(line) for line in block if "Total # of Incidents" in line)]
        for row, total in zip(rows, (medical, every)):
            check(f"region at line {start}", sum(row[:5]), row[5])
            total[:] = [a + b for a, b in zip(total, row)]
    return medical, every


def main():
    old, new = text(REPORT_2019), text(REPORT_2024)
    medical, every = regions(old)
    printed = next(numbers(line) for line in old.splitlines() if re.match(r"Total +821,105", line))
    check("2019 calls", every[-1], printed[0])
    check("2019 medical calls", medical[-1], next(numbers(line)[0] for line in old.splitlines() if line.startswith("Rescue and Emergency Medical Service  ")))
    calls = {str(2015 + i): (m, e) for i, (m, e) in enumerate(zip(medical, every))}
    total, doctor = found(r"reported ([\d,]+) incidents in 2024, including ([\d,]+) emergency medical", new)
    calls["2024"] = doctor, total
    table = {}
    for name, start in (("active", "Total Active Agencies"), ("reporting", "Agencies Reporting  ")):
        table[name] = numbers(next(line for line in new.splitlines() if start in line and len(numbers(line)) == 10))

    early, late = text(PENSION_2015), text(PENSION_2024)
    totals = [numbers(line)[-1] for line in early.splitlines() if re.match(r" +Total +\d+ +\d+ ", line)][:2]
    officers, firefighters = totals
    members_2015, pay_2015 = found(r"2015 Actives +([\d,]+)", early)[0], found(r"Average Annual Salary +\$([\d,]+)", early)[0]
    check("2015 members", officers + firefighters, members_2015)
    pay_2024 = found(r"Average Annual Salary +\$([\d,]+)", late)[0]
    page = re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", fetch(PENSION_NOW).decode("utf-8", "replace"))))
    firefighters_2023, officers_2023, members_2023 = found(
        r"Active Membership by Profession - June 30, 2023 Firefighters ([\d,]+) 53% Law Enforcement Officers ([\d,]+) 47% TOTAL ([\d,]+)", page)
    check("2023 members", firefighters_2023 + officers_2023, members_2023)
    check("2023 members in the 2024 report", found(r"2023 Actives +([\d,]+)", late)[0], members_2023)

    figures = []
    add = lambda measure, category, period, value: figures.append(dict(
        government_id="wa", measure_id=measure, category=category, period_type="calendar_year", period=period, value=value, status="final", data_through=""))
    for year, (medical_calls, all_calls) in calls.items():
        add("fire_calls", "", year, all_calls)
        add("fire_calls", MEDICAL, year, medical_calls)
        add("fire_calls", "Everything else", year, all_calls - medical_calls)
    for i, year in enumerate(range(2015, 2025)):
        add("fire_agencies", "", str(year), table["active"][i])
        add("fire_agencies", "Reported their calls", str(year), table["reporting"][i])
    for year, fire, police in (("2015", firefighters, officers), ("2023", firefighters_2023, officers_2023)):
        add("police_fire_pension_members", FIREFIGHTERS, year, fire)
        add("police_fire_pension_members", OFFICERS, year, police)
    for year, pay in (("2015", pay_2015), ("2024", pay_2024)):
        add("police_fire_pension_pay", "", year, pay)
    source = dict(
        id=SID, title="Fire department calls and firefighters", publisher="Washington State Patrol and LEOFF Plan 2 Retirement Board",
        url="https://wsp.wa.gov/prevention-data-collection/", retrieved_at=date.today().isoformat(), data_through="2024", update_cadence="Yearly",
        files=dict(calls_2019=REPORT_2019, calls_2024=REPORT_2024, pension_2015=PENSION_2015, pension_2024=PENSION_2024, pension_members=PENSION_NOW),
        covers="Calls that fire departments reported to the State Fire Marshal, 2015 to 2019 and 2024. Active members of the pension plan for police officers, "
               "sheriff's deputies and firefighters by job on June 30 of 2015 and 2023, the newest split, and their average pay in 2015 and 2024.",
        leaves_out="About a third of fire departments report no calls, and some report only fires. Volunteers and part-time firefighters are not in the pension plan. "
                   "The plan's police count includes a few hundred state, university and port officers.")
    measures = [
        dict(id="fire_calls", source_id=SID, label="Calls reported by fire departments", unit="index", basis="count",
             definition="A count of calls in the National Fire Incident Reporting System. 2015 to 2019 are the nine regions added together. "
                        "Rescue and medical is its own incident type. Not every department reports, so these are not all calls."),
        dict(id="fire_agencies", source_id=SID, label="Fire departments and how many reported their calls", unit="index", basis="count",
             definition="A count of active fire departments and districts, and of those that sent the state any calls that year."),
        dict(id="police_fire_pension_members", source_id=SID, label="Police officers and firefighters in the state pension plan", unit="people", basis="count",
             definition="Active members of the Law Enforcement Officers' and Fire Fighters' Retirement System Plan 2 on June 30. Firefighters include emergency medical technicians."),
        dict(id="police_fire_pension_pay", source_id=SID, label="Average pay of police officers and firefighters in the state pension plan", unit="usd", basis="filed_actual",
             definition="Average yearly pay of all active members on June 30, police and fire together. The reports do not split it by job for 2024."),
    ]
    notes = [dict(government_id="wa", measure_id="fire_calls", category="", period="2018", kind="series_break",
                  note="Calls jumped 18% in 2018, the year the State Fire Marshal took over the records and asked departments for missing reports. "
                       "Part of the rise is better reporting. Compare 2019 with later years.")]
    write_source(source, measures, figures, notes=notes)
    for f in figures:
        print(f["measure_id"], f["category"] or "total", f["period"], f["value"])


if __name__ == "__main__":
    main()
