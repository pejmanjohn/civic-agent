"""FBI summary estimates. Use the national trend table where it is available."""
import json
import xml.etree.ElementTree as ET
import zipfile
import io
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path
from urllib.request import Request, urlopen

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from contract import write_source

STATE = dict(id="wa", name="Washington", kind="state", county="")

DOWNLOAD = "https://cde.ucr.cjis.gov/LATEST/s3/signedurl?key="
STATES = "additional-datasets/srs/estimated_crimes_1979_2025.csv"
NATION = "rcn/CIUS_Table_1_Crime_in_the_United_States_by_Volume_and_Rate_per_100000_Inhabitants_2006-2025.xlsx"
METHOD = "rcn/methodology/cius/CIUS_Methodology.pdf"
YEARS = range(1979, 2026)
FIELDS = {
    "population": "Population used by the FBI",
    "violent_crime": "Violent crime",
    "homicide": "Murder and nonnegligent manslaughter",
    "rape": "Rape",
    "robbery": "Robbery",
    "aggravated_assault": "Aggravated assault",
    "property_crime": "Property crime",
    "burglary": "Burglary",
    "larceny": "Larceny and theft",
    "motor_vehicle_theft": "Motor vehicle theft",
}
METHOD_TEXT = ("The FBI converts incident reports to summary rules, generally counting the most serious "
               "offense in each incident. With 3 to 11 months of reports it estimates missing months from "
               "the agency's data. With fewer than 3 it uses similar areas in the state, considering size, "
               "agency type and location.")


def fetch(url):
    with urlopen(Request(url, headers={"User-Agent": "civic-data-client/1.0"}), timeout=35) as response:
        return response.read()


def workbook(key):
    # Resolve the public download on each run. The state file has an .xlsx body.
    link = json.loads(fetch(DOWNLOAD + key))[key]
    book = zipfile.ZipFile(io.BytesIO(fetch(link)))
    if [n for n in book.namelist() if n.startswith("xl/worksheets/sheet")] != ["xl/worksheets/sheet1.xml"]:
        raise ValueError(f"Review worksheets in {key}")
    strings = ["".join(s.itertext()) for s in ET.fromstring(book.read("xl/sharedStrings.xml"))]
    rows = {}
    for row in ET.fromstring(book.read("xl/worksheets/sheet1.xml")).findall(".//{*}row"):
        cells = {}
        for cell in row:
            v = cell.findtext("{*}v")
            if v is not None:
                cells[cell.get("r").rstrip("0123456789")] = strings[int(v)] if cell.get("t") == "s" else v
        rows[int(row.get("r"))] = cells
    return rows


def estimates(states, nation):
    columns = list(FIELDS)
    expected = ["year", "state_abbr", "state_name", *columns[:3], "rape_legacy",
                "rape_revised", *columns[4:], "caveats"]
    if len(states) != 2441 or list(states[1].values()) != expected:
        raise ValueError("Review estimated crime columns or row count")
    data, paired = {}, {}
    for index, cells in states.items():
        if index == 1:
            continue
        row = {states[1][col]: v.strip() for col, v in cells.items()}
        place = row.get("state_abbr") or "US"
        if place not in {"WA", "US"}:
            continue
        year = int(row["year"])
        if year in range(2013, 2017):
            paired[place, year] = int(row["rape_legacy"]), int(row["rape_revised"])
        if place == "US" and year >= 2006:
            continue
        if (place, year) in data or row.get("state_name", "") != ("Washington" if place == "WA" else ""):
            raise ValueError((place, year))
        row["rape"] = row["rape_legacy" if year < 2013 else "rape_revised"]
        data[place, year] = {k: int(row[k]) for k in FIELDS}

    # Table 1 consistently uses the revised definition from 2013. The state
    # download's US total uses the older one in 2013-15 and skips 2017-20.
    if nation[1]["A"] != "Table 1" or "not comparable" not in nation[28]["A"]:
        raise ValueError("Review Table 1 and its comparability note")
    for year in range(2006, 2026):
        row = nation[year - 2001]
        if row["A"][:4] != str(year):
            raise ValueError(row)
        data["US", year] = {k: int(row[col]) for k, col in zip(FIELDS, "BCEGIKMOQS", strict=True)}
        for name, col in zip(columns[1:], "DFHJLNPRT", strict=True):
            rate = data["US", year][name] * 100000 / data["US", year]["population"]
            if abs(rate - float(row[col])) > 0.05001:
                raise ValueError((year, name, rate, row[col]))
    if set(data) != {(p, y) for p in ("WA", "US") for y in YEARS}:
        raise ValueError("Missing FBI year")
    return data, paired


def measure(place, field, label):
    scope = "United States" if place == "US" else "Washington"
    detail = {
        "population": "Use this denominator for rates per 100,000 in this series.",
        "violent_crime": "Includes murder and nonnegligent manslaughter, rape, robbery and aggravated assault.",
        "property_crime": "Includes burglary, larceny and motor vehicle theft. Excludes arson.",
        "rape": "The FBI broadened the definition in 2013. See the series break.",
        "larceny": "Excludes motor vehicle theft.",
    }.get(field, "")
    return dict(id=f"fbi_{place.lower()}_{field}", label=f"{scope} {label.lower()}" if field != "population"
                else f"{scope} population used by the FBI", unit="people" if field == "population" else "offenses",
                basis="context", source_id="fbi_crime",
                definition=f"{scope}. {detail}" if field == "population" else
                f"{scope} estimated offenses known to police under FBI summary rules. {detail}".strip())


def main():
    with ThreadPoolExecutor(2) as pool:
        data, paired = estimates(*pool.map(workbook, [STATES, NATION]))
    measures, figures, notes = [], [], []
    for place in ("WA", "US"):
        old, new = paired[place, 2013]
        change = ("In 2013 the FBI expanded rape to include victims of any sex and more forms of penetration "
                  "without consent. In the same 2013 state download, the old and new counts are "
                  f"{old:,} and {new:,}, a difference of {new-old:,} ({(new/old-1):.1%}).")
        if place == "US":
            change += (" These paired national counts are from the historical file. The national trend table "
                       "uses a different vintage and reports 115,482 under the new definition.")
        for field, label in FIELDS.items():
            m = measure(place, field, label)
            measures.append(m)
            for year in YEARS:
                key = dict(government_id="wa", measure_id=m["id"], category="", period=str(year))
                figures.append(dict(**key, period_type="calendar_year", value=data[place, year][field],
                                    status="final", data_through=""))
                if year == 2013 and field in {"rape", "violent_crime"}:
                    notes.append(dict(**key, kind="series_break", note=change))
                if place == "US" and year == 2021 and field != "population":
                    notes.append(dict(**key, kind="series_break", note="The switch to incident reporting "
                                      "left too few agencies for a nationally representative estimate. "
                                      "The FBI says not to compare 2021 with any other year."))
                if place == "US" and year == 2001 and field in {"violent_crime", "homicide"}:
                    notes.append(dict(**key, kind="context", note="Excludes the September 11 attacks."))
                if field in {"violent_crime", "property_crime"}:
                    parts = list(FIELDS)[2:6] if field == "violent_crime" else list(FIELDS)[7:]
                    diff = data[place, year][field] - sum(data[place, year][k] for k in parts)
                    if diff:
                        notes.append(dict(**key, kind="context", note=f"The published total differs from "
                                          f"the sum of offenses by {abs(diff):,}. Both are shown as published."))
    for key, expected in [(("WA", 1979), (17064, 239285)), (("WA", 2025), (22715, 158005)),
                          (("US", 2025), (1119768, 5245768))]:
        actual = data[key]["violent_crime"], data[key]["property_crime"]
        if actual != expected:
            raise ValueError((key, actual, expected))
        print(key, actual)
    if data["US", 2013]["rape"] != 115482 or len(figures) != 940:
        raise ValueError("Review Table 1 coverage")
    source = dict(id="fbi_crime", title="Estimated crime in Washington and the United States",
                  publisher="Federal Bureau of Investigation", url=DOWNLOAD + STATES,
                  files={"states": DOWNLOAD + STATES, "table1": DOWNLOAD + NATION, "method": DOWNLOAD + METHOD},
                  retrieved_at=date.today().isoformat(), data_through="2025",
                  covers="Washington from 1979 to 2025 and US through 2005 use the state download. US from "
                  "2006 uses the 2025 Crime in the United States national trend table, including 2017 to 2020 "
                  "which the download omits. Revisions can differ. " + METHOD_TEXT,
                  leaves_out="Unreported crime and arson. Do not add these estimates to agency reports. "
                  "US 2021 is not comparable. Rape and violent crime change definition in 2013.",
                  update_cadence="Annual")
    write_source(source, measures, figures, [STATE], notes)


if __name__ == "__main__":
    main()
