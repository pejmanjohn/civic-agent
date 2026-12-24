"""ERDC, the share of each high school graduating class that enrolled in college within a year."""
import csv
import io
import sys
from datetime import date
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from contract import write_source

LINK = "https://data.wa.gov/resource/7ma7-qs6m.csv?" + urlencode({
    "$where": "districtttl='Statewide' AND demotype='All Students' AND cohorttype='1yr' AND fallfirstyearflg='N'", "$limit": 1000})
KINDS = {"4 Year": "Four-year college", "2 Year / CTC": "Two-year college"}


def main():
    with urlopen(Request(LINK, headers={"User-Agent": "civic-data-client/1.0"}), timeout=55) as response:
        rows = list(csv.DictReader(io.TextIOWrapper(response, encoding="utf-8-sig")))
    classes = {}
    for r in rows:
        classes.setdefault(r["cohortyearttl"], {})[r["psenrolllevel"]] = round(100 * float(r["pct"]))
    if sorted(classes) != [str(y) for y in range(2005, 2025)]:
        raise ValueError(sorted(classes))
    figures = []
    for year, shares in classes.items():
        if set(shares) != {*KINDS, "Not Enrolled"} or abs(sum(shares.values()) - 100) > 1:
            raise ValueError((year, shares))
        for category, value in {"": 100 - shares["Not Enrolled"], **{KINDS[k]: shares[k] for k in KINDS}}.items():
            figures.append(dict(government_id="wa", measure_id="college_within_year", category=category, period_type="calendar_year",
                                period=year, value=value, status="final", data_through=""))
    write_source(dict(
        id="college_enrollment", title="High School Graduate Outcomes, First Year Enrollment", publisher="Washington Education Research and Data Center",
        url="https://data.wa.gov/d/7ma7-qs6m", urls=[LINK], retrieved_at=date.today().isoformat(), data_through="2024", update_cadence="Annual",
        covers="The share of each Washington public high school graduating class that enrolled in any college, in or out of state, within a year. Classes of 2005 to 2024.",
        leaves_out="The class of 2025, which has only fall records so far. Students who left school without a diploma. Published as whole percents."),
        [dict(id="college_within_year", source_id="college_enrollment", basis="context", unit="percent", label="Enrolled in college within a year of high school",
              definition="Graduates with an enrollment record at any two-year or four-year college between the summer after graduation and the next spring. "
                         "The period is the year the class graduated. The state revises older classes when it finds new records.")], figures)
    print(len(figures), classes["2018"], classes["2024"])


if __name__ == "__main__":
    main()
