"""Tickets from Seattle's school zone cameras, 2013 to 2025, from the city's yearly camera reports.

The first eight cameras began in December 2012 and still run, so the same eight can be followed for 13 years. The police
wrote the reports through 2023 and the transportation department wrote the one for 2024 and 2025. Every report prints a total
for all of its school cameras, and the rows have to add up to it. The crash counts in these reports are left out: some cover three
years and some cover one, and the way crashes are counted changed.
"""
import re
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path
from urllib.request import Request, urlopen

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1]))
from contract import write_source

SID = HERE.name
PAGE = "https://www.seattle.gov/police/community-policing/community-programs/red-light-cameras"
FILES = "https://www.seattle.gov/documents/Departments/"
POLICE = {**{y: f"Police/Reports/{y}_Automated_Enforcement.pdf" for y in range(2013, 2017)},
          **{y: f"Police/Reports/{y}_RCW_Report.pdf" for y in range(2017, 2020)},
          **{y: f"Police/Reports/{y}%20RCW%20Report.pdf" for y in range(2020, 2024)}}
NEWEST = FILES + "SDOT/VisionZero/ATSC/2024_2025_ATSC_Annual_Report.pdf"
RESTART = "http://clerk.seattle.gov/~CFS/CF_322496.pdf"
SCHOOLS = {"Olympic View": r"5TH AVE NE @ OLYMPIC VIEW", "Gatewood": r"FAUNTLEROY AVE SW @ GATEWO", "Broadview-Thomson": r"GREENWOOD AVE N @ BROADVIEW",
           "Thurgood Marshall": r"MARTIN LUTHER KING JR WAY S(?: @ THURGOOD| )"}
WAYS = {"NB": "northbound", "SB": "southbound"}
# The same eight cameras in the 2024 and 2025 report.
IDS = {f"SE{43 + i}": f"{school}, {way}" for i, (school, way) in enumerate((s, w) for s in SCHOOLS for w in WAYS.values())}
# Printed for all school cameras, and the 2013 total, when these eight were the only ones.
KNOWN = {2013: 47_620, 2016: 81_911, 2019: 53_811, 2022: 56_630, 2023: 61_667, 2024: 46_149, 2025: 36_539}
# Printed totals that differ from the rows above them. 2024 is three tickets off. 2025 leaves out the eleven new cameras, and with
# them the rows match the state's own count for Seattle.
GAP = {2022: 60_484 - 56_630, 2024: -3, 2025: 2_275}
STATE_2025 = 38_814
# The total printed for 2022 leaves out the first four rows of its own table. We add up all of the rows.
SKIPPED = {2022: 4}
MEASURES = {
    "first_school_camera_tickets": ("Tickets from Seattle's first eight school zone cameras", "offenses", "Tickets from the eight school zone cameras that began in December 2012. The city turned them off from mid-March 2020 to April 5, 2021, while schools were closed. One of the eight sent none in 2023."),
    "school_camera_tickets": ("Tickets from all of Seattle's school zone cameras", "offenses", "Tickets from fixed school zone cameras. The number of cameras grew from 8 to 46. Leaves out cameras in vans."),
    "school_camera_fines_paid": ("Fines paid for Seattle's school zone camera tickets", "usd", "Fines collected during the year, before costs, including some from earlier years' tickets. Through 2020 it includes cameras in vans."),
    "camera_fines_paid_share": ("Camera tickets that have been paid", "percent", "Share of the year's camera fines of every kind paid by April 22, 2026."),
    "first_school_camera_tickets_month": ("Tickets a month from Seattle's first eight school zone cameras", "offenses", "The month in 2021, after the cameras came back on, and the usual number: the average for the same month in 2018 and 2019. The city's table doesn't name the cameras. Its months add up to the 2021 total for these eight."),
}


def check(actual, expected, label):
    if actual != expected:
        raise ValueError(f"{label}: {actual} vs {expected}")


def number(text):
    return int(text.replace(",", ""))


def read(url):
    with urlopen(Request(url, headers={"User-Agent": "civic-data-client/1.0"}), timeout=50) as response:
        return subprocess.run(["pdftotext", "-layout", "-", "-"], input=response.read(), capture_output=True, check=True).stdout.decode()


def police_year(year, text):
    """Tickets at each of the eight, at every school camera, and the fines paid. Some reports have older crash columns first."""
    rows, found, total = [], {}, None
    for line in text.split("\n"):
        cells = re.findall(r"(?<![\w,])\d[\d,]*(?!\S)", line)
        if m := re.search(r"\b(NB|SB|EB|WB) (.*)", line):
            if len(cells) < 2:
                raise ValueError(f"{year}: no numbers in {line!r}")
            rows.append(number(cells[-2]))
            for school, place in SCHOOLS.items():
                if m[1] in WAYS and re.match(place, m[2]):
                    found[f"{school}, {WAYS[m[1]]}"] = rows[-1]
        elif re.fullmatch(r"[\s\d,]+", line) and len(cells) >= 2:
            if found and total is None:
                printed, total = number(cells[-2]), sum(rows)
                check(sum(rows[SKIPPED.get(year, 0):]), printed, f"{year} school cameras")
            rows = []
    check(sorted(found), sorted(IDS.values()), f"{year} first eight cameras")
    fines = re.findall(r"ACTUAL FINES PAID[^\n]*?\$([\d,]+)", text)
    check(len(fines), 2 if year >= 2016 else 0, f"{year} fines")
    return found, total, number(fines[1]) if fines else None


def newest(text):
    table = text[text.index("Table 6 "):text.index("Table 7 ")]
    rows = re.findall(r"^\s*(SE\w+)\s.*?\d+/\d+/\d{4}\s+(N/A|[\d,]+)\s+([\d,]+)", table, re.M)
    paid = re.search(r"Total\s+14%\s+(\d+)%\s+8%\s+(\d+)%", text)
    out = {}
    for i, year in enumerate((2024, 2025)):
        tickets = {site: 0 if row[i] == "N/A" else number(row[i]) for site, *row in rows}
        fines = re.search(rf"{year} Revenues by Camera Type.*?School Speed Zone\s+\$([\d,]+)", text, re.S)[1]
        out[year] = ({name: tickets[site] for site, name in IDS.items()}, sum(tickets.values()), number(fines), int(paid[i + 1]))
    return out


def main():
    urls = {**{y: FILES + p for y, p in POLICE.items()}, "newest": NEWEST, "restart": RESTART}
    with ThreadPoolExecutor(max_workers=2) as pool:
        texts = dict(zip(urls, pool.map(read, urls.values())))
    years = {y: (*police_year(y, texts[y]), None) for y in POLICE} | newest(texts["newest"])
    for year, printed in KNOWN.items():
        check(years[year][1], printed + GAP.get(year, 0), f"{year} printed total")
    check(sum(years[2013][0].values()), KNOWN[2013], "the eight were the only ones in 2013")
    check(years[2025][1], STATE_2025, "the state's count for Seattle's school zone cameras")

    figures = []

    def emit(mid, period, value, category=""):
        figures.append(dict(government_id="city:seattle", measure_id=mid, category=category, period_type="calendar_year", period=str(period), value=value, status="final", data_through=""))
    for year, (eight, total, fines, paid) in years.items():
        emit("first_school_camera_tickets", year, sum(eight.values()))
        for camera, n in eight.items():
            emit("first_school_camera_tickets", year, n, camera)
        emit("school_camera_tickets", year, total)
        if fines:
            emit("school_camera_fines_paid", year, fines)
        if paid:
            emit("camera_fines_paid_share", year, paid)
    months = re.findall(r"^ *([A-Z][a-z]+)\s+([\d,]+)\s+([\d,]+)\s+\d+% *$", texts["restart"], re.M)
    check([m[0] for m in months], ["April", "May", "June", "September", "October", "November", "December"], "months after the cameras came back on")
    check(sum(number(m[2]) for m in months), sum(years[2021][0].values()), "the months against the first eight cameras")
    for month, usual, back in months:
        emit("first_school_camera_tickets_month", 2021, number(back), month)
        emit("first_school_camera_tickets_month", 2021, number(usual), f"{month}, usual")
    notes = [dict(government_id="city:seattle", measure_id="school_camera_tickets", category="", period="2022", kind="context",
                  note="The report prints 56,630, which leaves out the first four cameras in its table. All of the rows add up to 60,484."),
             dict(government_id="city:seattle", measure_id="school_camera_tickets", category="", period="2024", kind="context", note="The rows add up to 46,146. The report prints 46,149."),
             dict(government_id="city:seattle", measure_id="school_camera_tickets", category="", period="2025", kind="context", note="The report prints 36,539, which leaves out eleven new cameras. With them it matches the 38,814 in the state report.")]
    notes += [dict(government_id="city:seattle", measure_id="first_school_camera_tickets", category="", period=p, kind="context", note=n) for p, n in (
        ("2020", "The cameras were off from mid-March, when schools closed."), ("2021", "The cameras came back on April 5."),
        ("2023", "The northbound camera at Olympic View sent no tickets."),
        ("2025", "8% of what school zone cameras caught was not reviewed within the 14 days the law allows, up from 4% in 2024, so part of the fall may not be safer driving."))]
    write_source(
        dict(id=SID, title="Automated enforcement reports, 2013 to 2025", publisher="City of Seattle", url=PAGE, retrieved_at=date.today().isoformat(), data_through="2025-12-31",
             update_cadence="Yearly", covers="Tickets from each of Seattle's school zone cameras, and the fines paid for them.",
             leaves_out="Red-light, bus lane and intersection cameras, warnings, and crash counts, which the reports count in different ways from year to year."),
        [dict(id=k, label=a, basis="filed_actual" if u == "usd" else "count" if u == "offenses" else "context", unit=u, definition=d, source_id=SID) for k, (a, u, d) in MEASURES.items()], figures, notes=notes)
    print(len(figures), "figures.", {y: sum(v[0].values()) for y, v in sorted(years.items())}, {y: v[2] for y, v in sorted(years.items())})


if __name__ == "__main__":
    main()
