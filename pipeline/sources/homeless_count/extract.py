"""Washington PIT workbook and January Snapshot Table 4. Python standard library only."""
import io
import json
import re
import sys
import xml.etree.ElementTree as ET
import zipfile
import zlib
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path
from urllib.request import Request, urlopen

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from contract import SOURCES, government_id, write_source

BOX = "https://deptofcommerce.app.box.com/index.php?rm=box_download_shared_file&shared_name="
PIT = BOX + "ek9pu2w07oz8d77gq6c1rlpxuwcw0515&file_id=f_2337089236233"
SNAPSHOT = BOX + "xonalo6msygtcjt0hr7ci7qjg8lug7rc&file_id=f_"
FILES = {2018: 2661201332437, 2019: 2661192448523, 2020: 2661198923409,
         2021: 2661192942254, 2022: 2661190105570, 2023: 2661193461255,
         2024: 2661195596868, 2025: 2661199043623, 2026: 2661198671345}
URLS = {"pit": PIT, **{year: SNAPSHOT + str(i) for year, i in FILES.items()}}
TOTALS = {2015: 19418, 2016: 20844, 2017: 21112, 2018: 22304, 2019: 21621,
          2020: 22923, 2021: 11511, 2022: 25452, 2023: 20444, 2024: 31040,
          2025: 22173, 2026: 32720}
CATEGORIES = {"J": "Sheltered", "L": "Unsheltered", "N": ""}


def fetch(url):
    with urlopen(Request(url, headers={"User-Agent": "civic-data-client/1.0"}), timeout=50) as response:
        return response.read()


def pit(data):
    with zipfile.ZipFile(io.BytesIO(data)) as book:
        strings = ["".join(s.itertext()) for s in ET.fromstring(book.read("xl/sharedStrings.xml"))]
        names = [s.get("name") for s in ET.fromstring(book.read("xl/workbook.xml")).iterfind(".//{*}sheet")]
        if names != ["Overview", "TEMPLATE", "Trends"] + [str(y) for y in reversed(TOTALS)]:
            raise ValueError(names)
        for i, name in enumerate(names[3:], 4):
            year = int(name)
            rows = []
            for row in ET.fromstring(book.read(f"xl/worksheets/sheet{i}.xml")).iterfind(".//{*}row"):
                d = {}
                for cell in row:
                    v = cell.findtext("{*}v")
                    if v is not None:
                        d[re.sub(r"\d", "", cell.get("r"))] = strings[int(v)] if cell.get("t") == "s" else v
                if d:
                    rows.append(d)
            if not rows[0]["B"].startswith(name):
                raise ValueError(rows[0])
            if year == 2021:
                sheltered = int(next(r["C"] for r in rows if r.get("B") == "Total Sheltered"))
                if sheltered != TOTALS[year]:
                    raise ValueError(sheltered)
                yield year, "wa", "Sheltered", sheltered
                continue
            header = next(j for j, r in enumerate(rows) if r.get("C") == "County")
            counties = rows[header+2:-2]
            state = rows[-1]
            if len(counties) != (37 if year < 2019 else 39) or state["B"] != "Washington State":
                raise ValueError((year, len(counties)))
            for k, category in CATEGORIES.items():
                if sum(int(r[k]) for r in counties) != int(state[k]) or int(state["N"]) != TOTALS[year]:
                    raise ValueError((year, k, state[k]))
                # A skipped count appears as zero in the workbook. Never publish it as zero.
                skipped = year in (2023, 2025) and k != "J"
                if not skipped:
                    yield year, "wa", category, int(state[k])
                for r in counties:
                    if "&" in r["C"] or (skipped and r["C"] == "King"):
                        continue
                    if int(r["J"]) + int(r["L"]) != int(r["N"]):
                        raise ValueError((year, r["C"]))
                    yield year, government_id("county", r["C"]), category, int(r[k])
            print(year, "PIT county sum", sum(int(r["N"]) for r in counties), state["N"])


def snapshot(data, year, counties):
    # Excel's PDF export writes cells out of order. Match the first numeric column
    # to its row label by baseline and check every label before accepting a total.
    for marker in re.finditer(rb"\bstream\r?\n", data):
        try:
            stream = zlib.decompress(data[marker.end():]).decode("latin1")
        except zlib.error:
            continue
        cells = []
        for block in re.findall(r"BT\b(.*?)\bET", stream, re.S):
            xy = re.search(r"([\d.]+) ([\d.]+) Tm", block)
            if xy:
                cells.append((float(xy[1]), float(xy[2]), "".join(re.findall(r"\((.*?)\)", block)).strip()))
        labels = {v: y for x, y, v in cells}
        if "TABLE 4. Homeless Persons, by Household Type and County" not in labels:
            continue
        if not any(f"January {year}" in v for v in labels):
            raise ValueError(year)
        values = {}
        for name, gov in counties.items():
            row = [v for x, y, v in cells if 170 < x < 215 and abs(y - labels[name]) < 1.5]
            if len(row) != 1 or not re.fullmatch(r"[<>]? ?[\d,]+", row[0]):
                raise ValueError((year, name, row))
            if row[0][0].isdigit():
                values[gov] = int(row[0].replace(",", ""))
        if len(values) != (38 if year in (2018, 2022) else 40):
            raise ValueError((year, len(values)))
        return values
    raise ValueError(f"No January {year} Table 4")


def main():
    govs = [g for g in json.loads((SOURCES / "ofm_population/governments.json").read_text())
            if g["kind"] in ("state", "county")]
    counties = {g["name"].removesuffix(" County"): g["id"] for g in govs if g["kind"] == "county"}
    counties["Washington"] = "wa"
    with ThreadPoolExecutor(4) as pool:
        files = dict(zip(URLS, pool.map(fetch, URLS.values())))
    figures, notes = [], []

    def add(metric, year, gov, category, value, warning=""):
        key = dict(government_id=gov, measure_id=metric, category=category, period=str(year))
        figures.append(dict(**key, period_type="calendar_year", value=value, status="final", data_through=""))
        if warning:
            notes.append(dict(**key, kind="series_break", note=warning))

    for y, gov, category, count in pit(files["pit"]):
        warning = ""
        if y == 2019 and gov in {"county:benton", "county:franklin", "county:chelan", "county:douglas"}:
            warning = "Commerce previously combined Benton with Franklin and Chelan with Douglas."
        if y in (2021, 2022):
            warning = "No unsheltered count in 2021 due to COVID-19. Commerce published only a statewide sheltered count that year."
        if gov in ("wa", "county:king") and y >= 2023:
            warning = ("King County skipped the unsheltered count in 2023 and 2025. "
                       "Compare overall counts for 2022, 2024 and 2026 only. King changed its unsheltered counting method in 2022.")
        if gov in ("wa", "county:king") and y == 2026:
            warning += " King expanded survey sites. Fewer emergency beds also affected the sheltered count."
        if gov in ("wa", "county:king") and y == 2022:
            warning += " King County switched to a survey-based estimate for unsheltered people in 2022. Its housing inventory also began including tiny home villages."
        add("homeless_pit", y, gov, category, count, warning)
    for y in FILES:
        values = snapshot(files[y], y, counties)
        for gov, count in values.items():
            add("homeless_snapshot", y, gov, "", count)
        if y in (2018, 2026):
            expected = {2018: 137811, 2026: 150320}[y]
            print(y, "Snapshot Table 4", values["wa"], "Table 1", expected)
            if values["wa"] != expected:
                raise ValueError(y)
    source = dict(id="homeless_count", title="Washington Point in Time Count and Snapshot of Homelessness",
                  publisher="Washington Department of Commerce and Department of Social and Health Services",
                  url="https://www.commerce.wa.gov/homelessness-response/planning-and-reporting/pit-count/",
                  urls=list(URLS.values()) + ["https://kcrha.org/data-overview/king-county-point-in-time-count/"], retrieved_at=date.today().isoformat(), data_through="2026-01",
                  update_cadence="Sheltered annually. Unsheltered every other year starting in 2026. January snapshots annually.",
                  covers="State and counties. Commerce workbook from 2015 and January administrative reports from 2018.",
                  leaves_out="No splitting combined counties through 2018. Only statewide sheltered in 2021. No King or statewide overall or unsheltered totals for 2023 or 2025. Suppressed or bounded numbers omitted. Snapshot methods and program eligibility can change.")
    measures = [dict(id="homeless_pit", label="People counted on one night", basis="context", unit="people",
                     source_id=source["id"], definition="January point-in-time count. Sheltered includes emergency shelter, transitional housing and safe havens. Unsheltered means a place not meant for habitation. Outreach misses people. Local methods vary. A zero means none counted."),
                dict(id="homeless_snapshot", label="People recorded as homeless in January", basis="context", unit="people",
                     source_id=source["id"], definition="Snapshot Table 4, homeless only, new and continuing. A monthly estimate from Medicaid, economic services and homeless service records including household members. Excludes instability alone. Eligibility and enrollment affect it. Do not add to or substitute for the one-night count.")]
    print(len(figures), len(govs))
    write_source(source, measures, figures, govs, notes)


if __name__ == "__main__":
    main()
