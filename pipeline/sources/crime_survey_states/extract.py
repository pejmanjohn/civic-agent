"""The national survey of crime victims, for the 22 largest states. Washington is one of them.

Needs pdftotext. The survey asks too few people to say anything about one state in one year, so each figure is
an average of three years. Period 2019 means 2017 to 2019, and 2022 means 2020 to 2022.
"""
import re
import subprocess
import sys
from datetime import date
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from state_operating_budget.fiscal import check, contract, fetch

SID = HERE.name
REPORT = "https://bjs.ojp.gov/document/cv22luss2022.pdf"
TABLES = {
    2: ("ncvs_state_property_rate", "Rate of property victimization per 1,000 households", "offenses", "Property crimes for every 1,000 households, reported or not",
        "Burglary or trespassing, car theft and other household theft. Includes crimes nobody reported."),
    5: ("ncvs_state_violent_reported", "Percent of violent victimizations reported to police", "percent", "Share of violent crimes that police heard about",
        "Rape or sexual assault, robbery, aggravated assault and simple assault, so it is mostly simple assault. Leaves out murder."),
    6: ("ncvs_state_property_reported", "Percent of property victimizations reported to police", "percent", "Share of property crimes that police heard about",
        "Burglary or trespassing, car theft and other household theft, according to the people surveyed."),
}


def main():
    text = subprocess.run(["pdftotext", "-layout", "-", "-"], input=fetch(REPORT), capture_output=True, check=True).stdout.decode()
    figures = []
    for number, (mid, title, *_) in TABLES.items():
        page = next(p for p in text.split("\f") if re.search(rf"APPENDIX TABLE {number}\n", p))
        check(f"table {number}", title in page, True)
        states = []
        for line in page.splitlines():
            row = re.match(r"\s*([A-Z][A-Za-z]+(?: [A-Z][a-z]+)?)\s+([\d.]+)%?\s*[†‡]?\s+([\d.]+)%?\s+([\d.]+)%?\s*[†‡]?\s+([\d.]+)%?\s", line)
            if not row:
                continue
            states.append(row[1])
            for period, value in (("2019", row[2]), ("2022", row[4])):
                figures.append(dict(government_id="wa", measure_id=mid, category=row[1], period_type="calendar_year", period=period,
                                    value=float(value), status="final", data_through=""))
        check(f"places in table {number}", (len(states), states[0], "Washington" in states), (23, "United States", True))
    ours = {(f["measure_id"], f["period"]): f["value"] for f in figures if f["category"] == "Washington"}
    check("Washington as printed", [ours[m, "2022"] for m, *_ in TABLES.values()], [195.8, 31.1, 31.1])
    measures = [dict(id=mid, source_id=SID, basis="context", unit=unit, label=label, definition=f"{detail} The category is the state. "
                     "Each figure is an average of three years: 2019 is 2017 to 2019, and 2022 is 2020 to 2022.") for mid, _, unit, label, detail in TABLES.values()]
    contract.write_source(dict(id=SID, title="Criminal Victimization in the 22 Largest U.S. States, 2020 to 2022", publisher="US Bureau of Justice Statistics",
                               url=REPORT, retrieved_at=date.today().isoformat(), data_through="2022", update_cadence="Every three years",
                               covers="What households in the 22 largest states told a federal survey about crimes against them, and whether police heard about them. Three-year averages for 2017 to 2019 and 2020 to 2022.",
                               leaves_out="Single years, smaller states, murder, and crimes against businesses."), measures, figures)
    print(len(figures), "figures")


if __name__ == "__main__":
    main()
