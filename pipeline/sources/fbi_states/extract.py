"""Crime in every state from 2019, from the same FBI file that ../fbi_crime uses for Washington.

It answers one question: was Washington's jump unusual? Category is the name of the state.
"""
import sys
from datetime import date
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parent), str(HERE.parents[1])]
from contract import read_source, write_source
from fbi_crime.extract import DOWNLOAD, METHOD_TEXT, STATES, workbook

SID = HERE.name
YEARS = range(2019, 2026)
FIELDS = {"population": "Population used by the FBI", "property_crime": "Property crime", "violent_crime": "Violent crime",
          "homicide": "Murder and nonnegligent manslaughter", "motor_vehicle_theft": "Motor vehicle theft"}


def main():
    rows = workbook(STATES)
    header, figures, places = rows[1], [], {}
    for index, cells in rows.items():
        row = {header[c]: v.strip() for c, v in cells.items() if c in header}
        if index == 1 or not row.get("state_abbr") or int(row["year"]) not in YEARS:
            continue
        if row["state_abbr"] == "DC":  # a city, so its rates are no guide to a state's
            continue
        name = row["state_name"].rstrip("0123456789, ")  # some names carry footnote numbers
        places.setdefault(name, set()).add(int(row["year"]))
        for field in FIELDS:
            figures.append(dict(government_id="wa", measure_id=f"fbi_state_{field}", category=name, period_type="calendar_year",
                                period=row["year"], value=int(row[field]), status="final", data_through=""))
    short = {name: sorted(set(YEARS) - years) for name, years in places.items() if years != set(YEARS)}
    print(len(places), "states. Missing years:", short)
    if len(places) != 50 or short:
        raise ValueError("Review the list of states")
    ours = {(r["measure_id"], r["period"]): float(r["value"]) for r in read_source(HERE.parent / "fbi_crime")["figures"]}
    for f in figures:
        if f["category"] == "Washington" and ours[f["measure_id"].replace("fbi_state_", "fbi_wa_"), f["period"]] != f["value"]:
            raise ValueError(f"Washington differs from fbi_crime: {f}")
    measures = [dict(id=f"fbi_state_{field}", source_id=SID, basis="context", unit="people" if field == "population" else "offenses",
                     label=f"{label}, by state", definition="FBI estimate for each state. The category is the state. " +
                     ("Use this to work out rates." if field == "population" else METHOD_TEXT)) for field, label in FIELDS.items()]
    write_source(dict(id=SID, title="Estimated crime in every state", publisher="Federal Bureau of Investigation", url=DOWNLOAD + STATES,
                      retrieved_at=date.today().isoformat(), data_through="2025", update_cadence="Annual",
                      covers="Property crime, violent crime, murder and car theft in the 50 states from 2019 to 2025.",
                      leaves_out="The District of Columbia, and crime that nobody reported."),
                 measures, figures)


if __name__ == "__main__":
    main()
