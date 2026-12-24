"""Kinds of theft, and the share of cases police solved, from the statewide pages of the yearly police report.

Needs pdftotext. ../crime and ../crime_other hold the counts by agency. The report splits theft into kinds,
such as shoplifting, only for the whole state. Statewide totals cover whichever agencies reported that year.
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
YEARS = [str(y) for y in range(2019, 2026)]
KINDS = {"Shoplifting": "Shoplifting", "From Motor Vehicle": "From cars", "Motor Vehicle Parts/Accessories": "Car parts", "From Building": "From buildings",
         "Pocket Picking": "Pickpocketing", "Purse Snatching": "Purse snatching", "From Coin-Operated Machines": "From coin machines", "All Other Larceny-Theft": "Other theft"}
SOLVED = {"Murder": "Murder", "Aggravated Assault": "Serious assault", "Robbery": "Robbery", "Burglary/Breaking & Entering": "Burglary",
          "Larceny/Theft Offenses": "Theft", "Motor Vehicle Theft": "Car theft", "Crimes Against Property Total": "All crimes against property"}


def number(text):
    return float(text.replace(",", ""))


def read(year, url):
    text = subprocess.run(["pdftotext", "-layout", "-", "-"], input=fetch(url), capture_output=True, check=True).stdout.decode()
    pages = text.split("\f")
    theft = next(p for p in pages if "Larceny-Theft Offenses Category Distribution" in p or re.search(r"Shoplifting\s+[\d,]+\s", p))
    table = next(p for p in pages if "Offense by Category" in p and re.search(r"Larceny/Theft Offenses\s+[\d,]+\s", p) and re.search(r"Murder\s+\d", p))
    kinds = {ours: number(re.search(re.escape(theirs) + r"\s+([\d,]+)\s", theft)[1]) for theirs, ours in KINDS.items()}
    whole = number(re.search(r"Offenses Reported\s+([\d,]+)", theft)[1])
    check(f"{year} kinds of theft add up", sum(kinds.values()), whole)
    solved = {}
    for theirs, ours in SOLVED.items():
        reported, cleared, printed = re.search(r"^\s*\*?" + re.escape(theirs) + r"\s+([\d,]+)\s+[\d.]+%\s+([\d,]+)\s+([\d.]+)%", table, re.M).groups()
        share = 100 * number(cleared) / number(reported)
        check(f"{year} {ours} share solved", abs(share - float(printed)) < 0.06, True)
        solved[ours] = share
        if ours == "Theft":
            check(f"{year} the two pages agree on theft", number(reported), whole)
    return {"": whole, **kinds}, solved


def main():
    reports = contract.read_source(HERE.parent / "crime_other")["source"]["reports"]
    figures = []
    for year in YEARS:
        kinds, solved = read(year, reports[year])
        for mid, found in (("crime_state_theft", kinds), ("crime_state_solved", solved)):
            figures += [dict(government_id="wa", measure_id=mid, category=c, period_type="calendar_year", period=year, value=v, status="final", data_through="")
                        for c, v in found.items()]
    where = "From the statewide pages of the yearly report. They cover the agencies that reported, and some sent less than a full year. "
    measures = [dict(id="crime_state_theft", source_id=SID, basis="context", unit="offenses", label="Thefts reported in Washington, by kind", definition=where + "Theft leaves out burglary and stolen cars."),
                dict(id="crime_state_solved", source_id=SID, basis="context", unit="percent", label="Share of reported crimes that police solved",
                     definition=where + "The report says cleared. Police made an arrest, or knew who did it but could not arrest them for a reason outside their control. "
                     "Crimes against property include vandalism and fraud. A case solved now can be from an earlier year.")]
    contract.write_source(dict(id=SID, title="Crime in Washington, statewide pages", publisher="Washington Association of Sheriffs and Police Chiefs",
                               url="https://www.waspc.org/crime-statistics-reports", retrieved_at=date.today().isoformat(), data_through="2025", update_cadence="Annual",
                               reports={y: reports[y] for y in YEARS}, covers="Kinds of theft, and the share of reported crimes that police solved, for the whole state from 2019 to 2025.",
                               leaves_out="Single cities. Thefts nobody reported, including shoplifting that stores did not report."), measures, figures)
    print({y: (f["value"]) for y in YEARS for f in figures if f["period"] == y and f["category"] == "Shoplifting"})


if __name__ == "__main__":
    main()
