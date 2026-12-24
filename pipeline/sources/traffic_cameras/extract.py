"""Tickets from traffic cameras in 2025, from the first statewide report on them."""
import hashlib
import re
import subprocess
import sys
import tempfile
from collections import defaultdict
from datetime import date
from pathlib import Path
from urllib.request import Request, urlopen

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1]))
from contract import government_id, write_source

URL = "https://wtsc.wa.gov/wp-content/uploads/dlm_uploads/2026/06/2026-Automated-Safety-Enforcement-Report_WTSC.pdf"
DIGEST = "6ea0e2d9ecdc1f9cafc9288c9e61e653c18e16df044458561c2be1f1dbf7e85f"
KINDS = {"Red-light": ("Red-light cameras", 381_298), "School zone": ("School zone cameras", 218_834),
         "Speed": ("Speed cameras", 165_004), "Other": ("Bus lane and intersection cameras", 80_997)}
CITIES, CAMERAS, NEW, ISSUED = 29, 416, 50, 846_133
# Page 29. Sixteen cities whose 228 cameras all ran for the whole year and that reported every cost.
MONEY = {"Collected": 172_458.84, "Cost": 77_334.35}
MEASURES = {
    "camera_tickets": ("Tickets from traffic cameras", "offenses", "Infractions issued from fixed city cameras in 2025. Excludes warnings, school bus cameras and the state's work zone cameras."),
    "traffic_cameras": ("Traffic cameras in use", "index", "Fixed city cameras operating on December 31, 2025. The category New in 2025 is part of the total."),
    "camera_program_start": ("Year a city's camera program began", "index", "Only programs still running at the end of 2025."),
    "camera_money": ("Money for each traffic camera", "usd", "Average for each of 228 cameras in 16 cities that ran them all year and reported all costs. The report calls it a rough estimate."),
}


def check(actual, expected, label):
    if actual != expected:
        raise ValueError(f"{label}: {actual} vs {expected}")


def main():
    with urlopen(Request(URL, headers={"User-Agent": "civic-data-client/1.0"}), timeout=60) as response:
        pdf = response.read()
    check(hashlib.sha256(pdf).hexdigest(), DIGEST, "the report changed")
    with tempfile.NamedTemporaryFile(suffix=".pdf") as file:
        file.write(pdf)
        file.flush()
        text = subprocess.run(["pdftotext", "-layout", file.name, "-"], check=True, capture_output=True, text=True).stdout
    number = lambda s: int(s.replace(",", ""))

    # Table 1: start year, cameras, new cameras, then cameras by kind.
    table = text[text.index("Table 1: Summary of Automated Safety Enforcement by City"):text.index("Other camera: transit lane")]
    programs = {m[1]: [number(x) for x in m[2].split()] for m in re.finditer(r"^ +([A-Z][A-Za-z ]*?) {2,}((?:\d+ +){7}\d+) *$", table, re.M)}
    check(len(programs), CITIES, "cities")
    check([sum(p[1] for p in programs.values()), sum(p[2] for p in programs.values())], [CAMERAS, NEW], "cameras")
    check([p for p in programs.values() if sum(p[3:]) != p[1]], [], "cameras by kind")

    # Supplemental Tables 1 to 3: sent for review, tickets issued, warnings.
    appendix = text[text.index("Supplemental Table 1: Red-light"):text.index("Supplemental Table 4: Events")]
    issued, kind = defaultdict(dict), None
    for line in appendix.split("\n"):
        if m := re.match(r"\s*(Red-light|School zone|Speed|Other) cameras\s*$", line):
            kind = m[1]
        elif m := re.match(r"\s*([A-Z][A-Za-z ]*?)\s{2,}([\d,]+)\s+([\d,]+)\s+([\d,]+)\s*$", line):
            if m[1] == "Total":
                check(sum(issued[kind].values()), number(m[3]), f"{kind} tickets")
            else:
                issued[kind][m[1]] = number(m[3])
    check({k: sum(v.values()) for k, v in issued.items()}, {k: n for k, (_, n) in KINDS.items()}, "tickets by kind")
    check(sum(map(sum, (v.values() for v in issued.values()))), ISSUED, "all tickets")
    check({c for v in issued.values() for c in v}, set(programs), "cities with tickets")

    figures = []

    def emit(mid, value, category="", area="wa"):
        figures.append(dict(government_id=area, measure_id=mid, category=category, period_type="calendar_year", period="2025", value=value, status="final", data_through=""))
    emit("camera_tickets", ISSUED)
    emit("traffic_cameras", CAMERAS)
    emit("traffic_cameras", NEW, "New in 2025")
    for kind, (label, total) in KINDS.items():
        emit("camera_tickets", total, label)
    for city, (start, cameras, new, *_) in programs.items():
        area = government_id("city", city)
        emit("camera_program_start", start, area=area)
        emit("traffic_cameras", cameras, area=area)
        emit("traffic_cameras", new, "New in 2025", area)
        emit("camera_tickets", sum(v.get(city, 0) for v in issued.values()), area=area)
        for kind, cities in issued.items():
            if city in cities:
                emit("camera_tickets", cities[city], KINDS[kind][0], area)
    for label, dollars in MONEY.items():
        check(f"${dollars:,.2f}" in text, True, label)
        emit("camera_money", dollars, label)
    notes = [
        dict(government_id="city:kent", measure_id="camera_tickets", category="", period="2025", kind="context",
             note="The text of the report says 63,354 red-light tickets. Both of its tables say 62,354, and only that adds up to the printed total."),
        dict(government_id="city:lake-forest-park", measure_id="camera_tickets", category="", period="2025", kind="context",
             note="The text says 38,041 speed tickets. Both tables say 30,841, and only that adds up to the printed total."),
    ]
    write_source(
        dict(id=HERE.name, title="Automated Safety Enforcement, 2025", publisher="Washington Traffic Safety Commission", url=URL, retrieved_at=date.today().isoformat(),
             data_through="2025-12-31", update_cadence="Annual, since July 2026",
             covers="City red-light, school zone, speed, bus lane and intersection cameras in 2025: how many, where, tickets issued, and the average cost and income of a camera in 16 cities.",
             leaves_out="Earlier years, school bus cameras, the state's work zone cameras, tickets that were dismissed or never paid, and city programs that ended."),
        [dict(id=k, label=a, basis="count" if u == "offenses" else "context", unit=u, definition=d, source_id=HERE.name) for k, (a, u, d) in MEASURES.items()], figures, notes=notes)
    print(len(figures), "figures.", ISSUED, "tickets in", len(programs), "cities")


if __name__ == "__main__":
    main()
