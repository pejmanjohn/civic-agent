"""What state and local governments owe in every state, and which governments owe it in Washington.

Set SSL_CERT_FILE. From the Census Bureau's 2024 Annual Survey of State and Local Government Finances, item 49U,
long-term debt at the end of the year. Government accounts end on different days in 2024. The local totals are
estimates from a survey, so each comes with a margin of error.
"""
import io
import re
import sys
import zipfile
from datetime import date
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from state_operating_budget.fiscal import check, contract, fetch

SID = HERE.name
PAGE = "https://www.census.gov/data/datasets/2024/econ/local/public-use-datasets.html"
FILES = "https://www2.census.gov/programs-surveys/gov-finances/tables/2024/2024_Individual_Unit_Files.zip"
DEBT, YEAR, WASHINGTON = "49U", "FY2024", "53"
CODES = dict(zip("01 02 04 05 06 08 09 10 11 12 13 15 16 17 18 19 20 21 22 23 24 25 26 27 28 29 30 31 32 33 34 35 36 37 38 39 40 41 42 44 45 46 47 48 49 50 51 53 54 55 56".split(),
    "Alabama,Alaska,Arizona,Arkansas,California,Colorado,Connecticut,Delaware,District of Columbia,Florida,Georgia,Hawaii,Idaho,Illinois,Indiana,Iowa,Kansas,Kentucky,Louisiana,Maine,Maryland,Massachusetts,Michigan,Minnesota,Mississippi,Missouri,Montana,Nebraska,Nevada,New Hampshire,New Jersey,New Mexico,New York,North Carolina,North Dakota,Ohio,Oklahoma,Oregon,Pennsylvania,Rhode Island,South Carolina,South Dakota,Tennessee,Texas,Utah,Vermont,Virginia,Washington,West Virginia,Wisconsin,Wyoming".split(",")))
KINDS = {"1": "Counties", "2": "Cities and towns", "4": "Ports, utilities, transit and other special districts", "5": "School districts"}
SMALL = "Small governments the survey estimated"
# The five that owe the most, with the names people know them by.
LARGEST = {
    "SEATTLE CITY": "City of Seattle",
    "ENERGY NORTHWEST": "Energy Northwest",
    "KING COUNTY": "King County",
    "PORT OF SEATTLE": "Port of Seattle",
    "CENTRAL PUGET SOUND REGIONAL TRANSIT AUTHORITY": "Sound Transit",
}


def main():
    archive = zipfile.ZipFile(io.BytesIO(fetch(FILES)))
    read = lambda ending: next(archive.read(n).decode("latin-1") for n in archive.namelist() if n.endswith(ending))
    owed = {}
    for line in read("24statetypepu.txt").splitlines():
        if line[4:7] == DEBT:
            check("survey year", line[33:35], YEAR[-2:])
            owed[line[:2], line[2]] = 1000 * int(line[8:20])
    # The file prints its own totals: the whole country, and state plus local in each state.
    for level in "123":
        states = sum(owed.get((code, level), 0) for code in CODES)
        if abs(states - owed["00", level]) > 1e6:
            raise ValueError(f"level {level}: the states add up to {states:,} and the country is {owed['00', level]:,}")
    for code in CODES:
        if abs(owed[code, "1"] - owed.get((code, "2"), 0) - owed[code, "3"]) > 1e4:
            raise ValueError(f"{CODES[code]}: state plus local is not the total")

    people = {r["category"]: float(r["value"]) for r in contract.read_source(HERE.parent / "police_pay")["figures"]
              if r["measure_id"] == "census_population" and r["period"] == YEAR[2:]}
    names = {line[:12]: line[12:76].strip() for line in read("Fin_PID_2024.txt").splitlines()}
    units, by_kind = {}, dict.fromkeys(KINDS, 0)
    for line in read("modp.txt").splitlines():
        if line[:2] == WASHINGTON and line[2] != "0" and line[12:15] == DEBT:
            units[names[line[:12]]] = 1000 * int(line[15:27])
            by_kind[line[2]] += 1000 * int(line[15:27])
    # The survey asks every large government and a sample of the small ones, then estimates the rest.
    small = owed[WASHINGTON, "3"] - sum(by_kind.values())
    if not 0 < small < 0.08 * owed[WASHINGTON, "3"]:
        raise ValueError(f"the governments that answered do not cover most of Washington's local debt: {small:,} is missing")
    top = sorted(units, key=units.get, reverse=True)[:len(LARGEST)]
    check("the largest local borrowers", sorted(top), sorted(LARGEST))

    rows = []

    def add(measure, category, value):
        rows.append(dict(government_id="wa", measure_id=measure, category=category, period_type="fiscal_year", period=YEAR, value=value,
                         status="final", data_through=""))

    for code, name in CODES.items():
        for level, measure in (("2", "census_state_debt"), ("3", "census_local_debt")):
            if (code, level) in owed:
                add(measure, name, owed[code, level])
                add(measure + "_per_person", name, round(owed[code, level] / people[name], 2))
    for kind, name in KINDS.items():
        add("census_local_debt_by_kind", name, by_kind[kind])
    add("census_local_debt_by_kind", SMALL, small)
    add("census_local_debt_by_kind", "", owed[WASHINGTON, "3"])
    for unit in top:
        add("census_largest_borrowers", LARGEST[unit], units[unit])

    same = "Census Bureau, 2024 Annual Survey of State and Local Government Finances, item 49U. Long-term debt at the end of the government's 2024 budget year. "
    each = "Divided by the Census Bureau's July 2024 population. "
    counts = "Counts bonds that are repaid from tolls, tuition and utility bills as well as from taxes. "
    measures = [dict(id=i, label=label, basis="filed_actual", unit="usd", definition=same + text, source_id=SID) for i, label, text in (
        ("census_state_debt", "What each state government owes", counts + "Category is the state."),
        ("census_state_debt_per_person", "What each state government owes per resident", each + counts + "The District of Columbia has no state government."),
        ("census_local_debt", "What local governments owe in each state", counts + "An estimate from a survey. Category is the state."),
        ("census_local_debt_per_person", "What local governments owe per resident in each state", each + counts + "An estimate from a survey."),
        ("census_local_debt_by_kind", "What Washington's local governments owe, by kind", "The sum of what the governments in the survey reported. The survey takes in every large government and a sample of small ones. The rest is the bureau's estimate for those it did not ask."),
        ("census_largest_borrowers", "The local governments in Washington that owe the most", "As each one reported it. City totals include city-owned power, water and sewer utilities. Part of the local total."),
    )]
    source = dict(
        id=SID, title="State and local government debt in every state", publisher="U.S. Census Bureau", url=PAGE, files={"2024": FILES},
        retrieved_at=date.today().isoformat(), data_through="2024", update_cadence="Yearly, about two years later",
        covers="Long-term debt of state and local governments in all 50 states and the District of Columbia in 2024, and the largest local borrowers in Washington.",
        leaves_out="Pensions and retiree health care. The bureau counts debt in its own way, so its total for the state differs from the one in the state's annual report.")
    folder = contract.write_source(source, measures, rows, [dict(id="wa", kind="state", name="Washington", county="")], [])
    check("contract", contract.problems([contract.read_source(folder)]), [])
    ranked = sorted((r for r in rows if r["measure_id"] == "census_state_debt_per_person"), key=lambda r: -r["value"])
    print(len(rows), "figures.", "Washington's state government ranks", [r["category"] for r in ranked].index("Washington") + 1, "of", len(ranked))


if __name__ == "__main__":
    main()
