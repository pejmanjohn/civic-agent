"""Police officers and their pay in every state, from the Census Bureau's March survey of public payrolls.

The survey covers a sample of governments, so each one counts for one divided by its chance of being picked. That is
simpler than the method behind the printed tables, and lands within 2% of the printed average pay for Washington. The
printed tables for 2024 are not posted as files. Run with SSL_CERT_FILE set to a current CA bundle.
"""
import csv
import io
import sys
import zipfile
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from state_operating_budget.fiscal import check, contract, fetch

SID = HERE.name
APES = "https://www2.census.gov/programs-surveys/apes/datasets/"
PEOPLE = "https://www2.census.gov/programs-surveys/popest/datasets/"
FILES = {
    "2015": APES + "2015/annual-apes/2015_downloadable_data.zip",
    "2023": APES + "2023/2023_individual_unit_files.zip",
    "2024": APES + "2024/2024_individual_unit_files.zip",
}
POPULATION = {
    "2015": PEOPLE + "2010-2020/state/totals/nst-est2020-alldata.csv",
    "2024": PEOPLE + "2020-2024/state/totals/NST-EST2024-ALLDATA.csv",
}
# Washington's printed local officers and their March pay, full time, from 2015_local.xls and 2023_local.xlsx.
PRINTED = {"2015": (9059, 72255721), "2023": (8832, 93086626)}
OFFICER, EVERYONE = "062", "000"
US = "United States"


def survey(year):
    files = zipfile.ZipFile(io.BytesIO(fetch(FILES[year])))
    short = year[2:]
    lines = {kind: files.read(f"{short}emp{kind}.txt").decode("latin1").splitlines() for kind in ("id", "st")}
    chance = {line[:14]: float(line[145:151]) for line in lines["id"]}
    states = {line[:2]: line[14:78].strip().title() for line in lines["id"] if line[2:14] == "0" * 12} | {"09": "District of Columbia"}
    totals = Counter()
    for line in lines["st"]:
        unit, job, workers, pay = line[:14], line[17:20], int(line[20:30] or 0), int(line[32:44] or 0)
        if job not in (OFFICER, EVERYONE) or not 0 < chance[unit] <= 1:
            continue
        level = "state" if unit[2] == "0" else "local"
        for place in (states[unit[:2]], US):
            totals[place, level, job, "workers"] += workers / chance[unit]
            totals[place, level, job, "pay"] += pay / chance[unit]
    return totals


def population(year):
    rows = csv.DictReader(io.StringIO(fetch(POPULATION[year]).decode("latin1")))
    return {r["NAME"]: int(r[f"POPESTIMATE{year}"]) for r in rows if r["SUMLEV"] in ("010", "040") and r["NAME"] != "Puerto Rico"}


def main():
    with ThreadPoolExecutor(max_workers=2) as pool:
        found, people = dict(zip(FILES, pool.map(survey, FILES))), dict(zip(POPULATION, pool.map(population, POPULATION)))
    for year, (officers, pay) in PRINTED.items():
        ours = [found[year]["Washington", "local", OFFICER, part] for part in ("workers", "pay")]
        if abs(ours[0] / officers - 1) > 0.07 or abs(ours[1] / ours[0] / (pay / officers) - 1) > 0.02:
            raise ValueError(f"{year}: {ours} is too far from the printed {officers}, {pay}")
    rows = []
    for year, counted in people.items():
        totals = found[year]
        check(f"{year} places", {place for place, *_ in totals}, set(counted))
        for (place, level, job, part), value in list(totals.items()):
            if level == "local" or job == OFFICER and part == "workers":
                measure = {(OFFICER, "workers"): "police_officers_by_state", (OFFICER, "pay"): "local_officer_pay_march",
                           (EVERYONE, "workers"): "local_workers", (EVERYONE, "pay"): "local_worker_pay_march"}[job, part]
                rows.append([place, measure, year, value])
                if (level, job, part) == ("local", OFFICER, "workers"):
                    rows.append([place, "local_officers_by_state", year, value])
        rows += [[place, "census_population", year, value] for place, value in counted.items()]
    figures = Counter()
    for place, measure, year, value in rows:
        figures[place, measure, year] += value
    figures = [dict(government_id="wa", measure_id=measure, category=place, period_type="calendar_year", period=year,
                    value=round(value), status="final", data_through="") for (place, measure, year), value in figures.items()]
    survey_words = "Full-time workers in March, Census Annual Survey of Public Employment & Payroll. Each category is a state or the United States. " \
                   "Our estimate from the unit files, each government weighted by its chance of being picked. "
    measure = lambda id, label, unit, basis, words: dict(id=id, source_id=SID, label=label, unit=unit, basis=basis, definition=words)
    measures = [
        measure("police_officers_by_state", "Police officers in state and local government", "people", "count",
                survey_words + "People with power of arrest, item 062. Leaves out tribal and federal officers."),
        measure("local_officers_by_state", "Local police officers", "people", "count", survey_words + "Item 062, local governments only."),
        measure("local_officer_pay_march", "Pay of local police officers for the month of March", "usd", "filed_actual",
                survey_words + "Item 062, local governments only. Gross pay including overtime, before deductions. Leaves out benefits."),
        measure("local_workers", "Local government workers", "people", "count", survey_words + "All jobs, including schools."),
        measure("local_worker_pay_march", "Pay of local government workers for the month of March", "usd", "filed_actual",
                survey_words + "All jobs, including schools. Gross pay including overtime."),
        measure("census_population", "Residents on July 1", "people", "count", "Census Bureau population estimate for the same year. Each category is a state or the United States."),
    ]
    source = dict(
        id=SID, title="Police officers and their pay by state", publisher="US Census Bureau",
        url="https://www.census.gov/programs-surveys/apes.html", files={**FILES, **{f"population_{y}": u for y, u in POPULATION.items()}},
        retrieved_at=date.today().isoformat(), data_through="2024", update_cadence="Yearly, about a year after the March it covers",
        covers="Full-time police officers and local government workers in every state, and what they were paid in March 2015 and March 2024.",
        leaves_out="Benefits, tribal police and pay by city. 2015 and 2024 are samples of governments, so small differences between states mean little.")
    folder = contract.write_source(source, measures, figures, [dict(id="wa", kind="state", name="Washington", county="")], [])
    check("contract", contract.problems([contract.read_source(folder)]), [])
    value = {(f["category"], f["measure_id"], f["period"]): f["value"] for f in figures}
    for year in people:
        rank = sorted(people[year], key=lambda p: value[p, "police_officers_by_state", year] / people[year][p] if p != US else 9)[:4]
        for place in ("Washington", US):
            print(year, place, round(value[place, "local_officer_pay_march", year] / value[place, "local_officers_by_state", year]),
                  round(1e4 * value[place, "police_officers_by_state", year] / people[year][place], 2))
        print("   fewest:", rank)


if __name__ == "__main__":
    main()
