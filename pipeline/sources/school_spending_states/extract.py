"""Census Bureau, day-to-day school spending per student by state, for the years beside the national test."""
import csv
import io
import re
import sys
import xml.etree.ElementTree as ET
import zipfile
from datetime import date
from pathlib import Path
from urllib.request import Request, urlopen

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from contract import write_source

BASE = "https://www2.census.gov/programs-surveys/school-finances/tables/"
TEXT_2013 = BASE + "2013/secondary-education-finance/elsec13.txt"
TABLES_2024 = BASE + "2024/secondary-education-finance/elsec24_sumtables.xlsx"
# Table 8 of the 2013 report, which Census offers only as an old spreadsheet. We rebuild it from the text file.
PRINTED_2013 = {"Washington": ("48", 9671.66), "Mississippi": ("25", 8130.33), "Louisiana": ("19", 10489.97)}
PLACES = ["United States", *PRINTED_2013]
X = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"


def fetch(link):
    with urlopen(Request(link, headers={"User-Agent": "civic-data-client/1.0"}), timeout=55) as response:
        return response.read()


def table_8(content):
    book = zipfile.ZipFile(io.BytesIO(content))
    strings = ["".join(t.text or "" for t in item.iter(X + "t")) for item in ET.fromstring(book.read("xl/sharedStrings.xml"))]
    names = [s.get("name") for s in ET.fromstring(book.read("xl/workbook.xml")).find(X + "sheets")]
    files = sorted((f for f in book.namelist() if re.fullmatch(r"xl/worksheets/sheet\d+\.xml", f)), key=lambda f: int(re.search(r"\d+", f)[0]))
    out, title = {}, ""
    for row in ET.fromstring(book.read(files[names.index("8")])).iter(X + "row"):
        cells = []
        for c in row.findall(X + "c"):
            v = c.find(X + "v")
            if v is not None and v.text:
                cells.append(strings[int(v.text)] if c.get("t") == "s" else v.text)
        if cells:
            title += " ".join(cells) if len(title) < 400 else ""
            name = cells[0].strip(" .")
            if name in PLACES and len(cells) > 2:
                out[name] = float(cells[1])
    if "Per Pupil Amounts for Current Spending" not in title or set(out) != set(PLACES):
        raise ValueError((title[:120], out))
    return out


def main():
    totals = {}
    for r in csv.DictReader(io.StringIO(fetch(TEXT_2013).decode("latin-1"))):
        spent, students = totals.setdefault(r["STATE"], [0, 0])
        totals[r["STATE"]] = [spent + float(r["TCURELSC"]), students + float(r["V33"])]
    figures = []

    def add(name, period, value):
        figures.append(dict(government_id="wa", measure_id="states_school_spending", category=name, period_type="school_year",
                            period=period, value=round(value, 2), status="final", data_through=""))

    for name, (code, printed) in PRINTED_2013.items():
        value = 1000 * totals[code][0] / totals[code][1]
        if round(value, 2) != printed:
            raise ValueError((name, value, printed))
        add(name, "2012-13", value)
    for name, value in table_8(fetch(TABLES_2024)).items():
        add(name, "2023-24", value)
    if round(next(f["value"] for f in figures if f["category"] == "Washington" and f["period"] == "2023-24")) != 18564:
        raise ValueError("Washington's 2024 figure changed")
    write_source(dict(
        id="school_spending_states", title="Annual Survey of School System Finances", publisher="U.S. Census Bureau",
        url="https://www.census.gov/programs-surveys/school-finances.html", files=dict(spending_2013=TEXT_2013, tables_2024=TABLES_2024),
        retrieved_at=date.today().isoformat(), data_through="2023-24", update_cadence="Annual",
        covers="Day-to-day public school spending per student in Washington, Mississippi and Louisiana in 2012-13 and 2023-24, and the national figure for 2023-24.",
        leaves_out="Construction, debt and payments to other school systems. Charter schools run by groups outside government. "
                   "Costs differ between states, and these figures do not adjust for that."),
        [dict(id="states_school_spending", source_id="school_spending_states", basis="filed_actual", unit="usd",
              label="School spending per student, by state",
              definition="Current spending on elementary and secondary schools divided by fall enrollment. Students are counted by head, so this "
                         "does not match OSPI's figure, which counts full-time students.")], figures)
    for f in figures:
        print(f["category"], f["period"], f["value"])


if __name__ == "__main__":
    main()
