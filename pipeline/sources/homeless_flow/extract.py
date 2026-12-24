"""People arriving in Washington's homeless programs, leaving for housing and coming back, from HUD's yearly performance file.

The file has one sheet a year and one row for each of the six areas that report for Washington. Standard library only.
"""
import io
import string
import sys
import xml.etree.ElementTree as ET
import zipfile
from datetime import date
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1]))
from contract import write_source
from sources.homeless_spending.extract import check, fetch

SID = HERE.name
URL = "https://files.hudexchange.info/resources/documents/System-Performance-Measures-Data-Since-FY-2015.xlsx"
AREAS = {"WA-500", "WA-501", "WA-502", "WA-503", "WA-504", "WA-508"}
# Federal columns, found by their full heading. The name says what we call each one.
FLOWS = {
    "homeless_first_time": "ES-SH-TH-PH 1st Time Homeless",
    "homeless_left_programs": "Total Persons Exiting ES, TH, SH, PH-RRH",
    "homeless_left_for_housing": "Total Persons Exiting ES, TH, SH, PH-RRH to Permanent Housing",
    "homeless_housed_earlier": "Total Persons Exited (SO+ES+TH+SH+PH)",
    "homeless_returned": "Total Persons Returns in 24 mths (should include both the 6- and 12-month cohort)",
    "homeless_lasting_homes": "Total Persons Exiting PH or Remaining in PH at end of reporting period (measure excludes PH-RRH)",
    "homeless_lasting_homes_kept": "Total Persons Exited PH to permanent destinations or Remained in PH for 6+ mos (measure excludes PH-RRH)",
}
MEASURES = {
    "homeless_first_time": ("People who came into homeless programs for the first time", "people",
        "HUD System Performance Measure 5.2. People who entered emergency shelter, safe haven, transitional or permanent housing with no record in those programs in the 24 months before. "
        "Federal years run October to September. Counted once in each of six areas, then added. Not everyone who becomes homeless enters a program."),
    "homeless_left_programs": ("People who left shelters and short-term housing programs", "people",
        "HUD measure 7b.1. People who left emergency shelter, safe haven, transitional housing or rapid rehousing, or other permanent housing before moving in. Federal years."),
    "homeless_left_for_housing": ("People who left those programs for permanent housing", "people",
        "HUD measure 7b.1, exits to a permanent destination, such as a rental, a subsidized home or living with family for good. Leaves out prevention, intake and street outreach. Federal years."),
    "homeless_housed_earlier": ("People who had left for permanent housing two years before", "people",
        "HUD measure 2, all project types with street outreach. The group followed to see who came back."),
    "homeless_returned": ("People back in a homeless program within two years", "people",
        "HUD measure 2. Of the group above, those with a new record in a homeless program within 24 months. Someone who becomes homeless again but uses no program, or moves to another area, is missed."),
    "homeless_lasting_homes": ("People in long-term housing programs", "people",
        "HUD measure 7b.2. People in permanent housing programs other than rapid rehousing, mostly permanent supportive housing, who stayed or left during the year."),
    "homeless_lasting_homes_kept": ("People who kept a home through those programs", "people",
        "HUD measure 7b.2. Of the group above, those who stayed or left for another permanent home."),
}


def workbook(data):
    """Every sheet of the federal file as rows of {column letters: text}."""
    with zipfile.ZipFile(io.BytesIO(data)) as book:
        strings = ["".join(s.itertext()) for s in ET.fromstring(book.read("xl/sharedStrings.xml"))]
        names = [s.get("name") for s in ET.fromstring(book.read("xl/workbook.xml")).iterfind(".//{*}sheet")]
        for number, name in enumerate(names, 1):
            rows = []
            for row in ET.fromstring(book.read(f"xl/worksheets/sheet{number}.xml")).iterfind(".//{*}row"):
                rows.append({c.get("r").rstrip(string.digits): strings[int(v)] if c.get("t") == "s" else v
                             for c in row if (v := c.findtext("{*}v")) is not None})
            yield name, rows


def federal(data, add):
    for year, rows in workbook(data):
        if int(year) < 2018:
            continue
        header = next(r for r in rows if FLOWS["homeless_first_time"] in r.values())
        columns = {v: k for k, v in header.items()}
        areas = {code: r for r in rows for code in r.values() if str(code).startswith("WA-")}
        check(set(areas), AREAS, (year, "areas"))
        # The file repeats the return columns for each program type and ends with everyone together, which is the one kept here.
        share = columns["Percent Returns in 24 mths (should include both the 6- and 12-month cohort)"]
        for code, r in areas.items():
            back, group = (float(r[columns[FLOWS[k]]]) for k in ("homeless_returned", "homeless_housed_earlier"))
            check(abs(back / group - float(r[share])) < 0.0051, True, (year, code, "share who returned"))
        for measure, heading in FLOWS.items():
            values = {code: int(float(r[columns[heading]])) for code, r in areas.items()}
            add("wa", measure, "", f"FY{year}", sum(values.values()))
            add("county:king", measure, "", f"FY{year}", values["WA-500"])


def main():
    figures = []

    def add(gov, measure, category, period, value):
        figures.append(dict(government_id=gov, measure_id=measure, category=category, period_type="fiscal_year", period=period, value=value, status="final", data_through=""))

    federal(fetch(URL), add)
    found = {(r["measure_id"], r["period"]): r["value"] for r in figures if r["government_id"] == "wa"}
    check((min(p for _, p in found), max(p for _, p in found)), ("FY2018", "FY2024"), "years")
    for key, expected in {("homeless_first_time", "FY2024"): 37342, ("homeless_left_for_housing", "FY2024"): 15267, ("homeless_left_for_housing", "FY2019"): 17029}.items():
        check(found[key], expected, key)
    notes = [dict(government_id="wa", measure_id="homeless_first_time", category="", period="FY2018", kind="context",
                  note="About as high as in FY2024. The rise since FY2019 starts from a low year.")]
    source = dict(id=SID, title="People entering and leaving homeless programs", publisher="U.S. Department of Housing and Urban Development", url=URL,
                  retrieved_at=date.today().isoformat(), data_through="2024-09-30", update_cadence="Annual",
                  covers="System Performance Measures for the six areas that report for Washington, in federal years that run from October to September. FY2018 to FY2024.",
                  leaves_out="People who never come to a program. Each area counts a person once, so someone served in two areas counts twice. Prevention and intake programs are not in the exits.")
    measures = [dict(id=k, label=label, definition=words, unit=unit, source_id=SID, basis="count") for k, (label, unit, words) in MEASURES.items()]
    write_source(source, measures, figures, notes=notes)
    print(len(figures), "figures")


if __name__ == "__main__":
    main()
