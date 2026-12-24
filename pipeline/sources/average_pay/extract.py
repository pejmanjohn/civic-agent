"""Published annual pay and covered jobs, plus ESD's separate hourly median."""
import csv
import struct
import xml.etree.ElementTree as ET
import zipfile
import zlib
import io
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path
from urllib.request import Request, urlopen

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from contract import government_id, write_source

STATE = dict(id="wa", name="Washington", kind="state", county="")

BLS = "https://data.bls.gov/cew/data/"
ESD = "https://esd.wa.gov/jobs-and-training/labor-market-information/employment-and-wages/median-and-average-hourly-wages"
MEDIAN = "https://esd.wa.gov/media/xlsx/4638/2024-hourly-wage-rates-state-and-county-historicalxlsx"
YEARS = range(2002, 2026)
COUNTIES = """Adams,Asotin,Benton,Chelan,Clallam,Clark,Columbia,Cowlitz,Douglas,Ferry,Franklin,
Garfield,Grant,Grays Harbor,Island,Jefferson,King,Kitsap,Kittitas,Klickitat,Lewis,Lincoln,
Mason,Okanogan,Pacific,Pend Oreille,Pierce,San Juan,Skagit,Skamania,Snohomish,Spokane,
Stevens,Thurston,Wahkiakum,Walla Walla,Whatcom,Whitman,Yakima""".replace("\n", "").split(",")
FIPS = {f"53{i*2+1:03}": government_id("county", name) for i, name in enumerate(COUNTIES)}
FIPS["53000"] = "wa"


def url(year):
    if year >= 2014:
        return f"{BLS}api/{year}/a/industry/10.csv"
    return f"{BLS}files/{year}/csv/{year}_annual_by_industry.zip"


def fetch(link, **headers):
    req = Request(link, headers={"User-Agent": "civic-data-client/1.0", **headers})
    with urlopen(req, timeout=35) as response:
        return response.read(2_000_000 if headers else -1)


def industry_file(year):
    if year >= 2014:
        return fetch(url(year))
    # The first CSV is industry 10. Read only its ZIP local header and payload
    # to avoid downloading over a gigabyte of unrelated industries.
    data = fetch(url(year), Range="bytes=0-1999999")
    offset = 0
    while True:
        magic, flags, method, crc, size, length, namesize, extra = struct.unpack_from(
            "<4s2xHH4xIIIHH", data, offset)
        if magic != b"PK\x03\x04" or flags & 8:
            raise ValueError(f"{year}: unexpected archive header")
        offset += 30
        name = data[offset:offset + namesize].decode()
        offset += namesize + extra
        if not name.endswith("/"):
            break
        offset += size
    if not name.endswith(f"/{year}.annual 10 Total, all industries.csv") or method != 8:
        raise ValueError(name)
    csv_bytes = zlib.decompress(data[offset:offset + size], -15)
    if len(csv_bytes) != length or zlib.crc32(csv_bytes) != crc:
        raise ValueError(f"{year}: incomplete industry file")
    return csv_bytes


def annual(year):
    values = {}
    for r in csv.DictReader(io.StringIO(industry_file(year).decode("latin1"))):
        code = r["area_fips"]
        if code not in FIPS or (r["own_code"], r["industry_code"], r["size_code"]) != ("0", "10", "0"):
            continue
        place = FIPS[code]
        if (place in values or r["year"] != str(year) or r["qtr"] != "A" or r["disclosure_code"]
                or r["agglvl_code"] != ("50" if place == "wa" else "70")):
            raise ValueError((year, code))
        if "area_title" in r and place != "wa":
            if government_id("county", r["area_title"].split(",")[0]) != place:
                raise ValueError((code, r["area_title"]))
        values[place] = int(r["avg_annual_pay"]), int(r["annual_avg_emplvl"])
    if set(values) != set(FIPS.values()):
        raise ValueError((year, set(FIPS.values()) - values.keys()))
    return year, values


def hourly():
    book = zipfile.ZipFile(io.BytesIO(fetch(MEDIAN)))
    sheets = ET.fromstring(book.read("xl/workbook.xml")).find("{*}sheets")
    if [s.get("name") for s in sheets] != ["Index", "Average", "Inflation-adjusted average",
                                          "Median", "Inflation-adjusted median", "All data"]:
        raise ValueError("Check ESD worksheet order")
    strings = ["".join(s.itertext()) for s in ET.fromstring(book.read("xl/sharedStrings.xml"))]

    def table(i, label):
        rows = ET.fromstring(book.read(f"xl/worksheets/sheet{i}.xml")).findall(".//{*}row")
        years = [int(c.findtext("{*}v")) for c in rows[0][2:]]
        if years != list(range(2015, 2025)) or len(rows) != 40:
            raise ValueError("Check hourly wage coverage")
        result = {}
        for row in rows[1:]:
            name = strings[int(row[0].findtext("{*}v"))]
            if strings[int(row[1].findtext("{*}v"))] != f"{label} annual hourly earnings":
                raise ValueError(name)
            place = "wa" if name == "Washington state" else government_id("county", name)
            result[place] = {y: float(c.findtext("{*}v")) for y, c in zip(years, row[2:], strict=True)}
        if set(result) != set(FIPS.values()) - {"county:lincoln"}:
            raise ValueError("Check counties in ESD workbook")
        return result

    averages, medians = table(2, "Average"), table(4, "Median")
    suspect = {p for p in medians if medians[p] == averages[p]}
    if suspect != {FIPS[f"5300{i}"] for i in (1, 3, 5, 7, 9)}:
        raise ValueError("Review county medians that duplicate averages")
    return medians, suspect


def main():
    with ThreadPoolExecutor(6) as pool:
        extra = pool.submit(hourly)
        data = dict(pool.map(annual, YEARS))
        medians, suspect = extra.result()
    measures = [
        dict(id="average_annual_pay", label="Average annual pay per covered job", basis="context",
             unit="usd", definition="BLS QCEW avg_annual_pay. Total annual wages including bonuses and overtime "
             "divided by annual average employment, in current dollars. All industries and owners by workplace. "
             "Part-time jobs count. High pay can pull up the average.", source_id="average_pay"),
        dict(id="covered_jobs", label="Average number of covered jobs", basis="count", unit="people",
             definition="QCEW annual_avg_emplvl. Average monthly count of jobs covered by state or federal "
             "unemployment insurance, by workplace. People with two jobs count twice. A part-time job counts "
             "as one. State totals include jobs without an assigned county.", source_id="average_pay"),
        dict(id="median_hourly_wage", label="Median hourly wage for jobs of at least 30 hours a week",
             basis="context", unit="usd", definition="Washington ESD. Middle hourly rate among nonfederal "
             "unemployment insurance records for jobs of 30 or more hours a week paying at least minimum wage. "
             "Quarterly wages divided by hours worked. Each job counts separately. Current dollars per hour.",
             source_id="average_pay"),
    ]
    figures, notes = [], []
    for year, places in data.items():
        for place, (pay, jobs) in places.items():
            values = {"average_annual_pay": pay, "covered_jobs": jobs}
            if year in medians.get(place, {}):
                values["median_hourly_wage"] = medians[place][year]
                if place in suspect:
                    notes.append(dict(government_id=place, measure_id="median_hourly_wage", period=str(year),
                                      category="", kind="likely_error", note="ESD publishes identical averages "
                                      "and medians to full precision for all ten years. Exclude from comparisons."))
            for key, value in values.items():
                figures.append(dict(government_id=place, measure_id=key, period_type="calendar_year",
                                    period=str(year), category="", value=value, status="final", data_through=""))
    for year, published in [(2002, (38242, 2643754)), (2025, (99675, 3601662))]:
        if data[year]["wa"] != published:
            raise ValueError((year, data[year]["wa"], published))
    if [round(medians["wa"][y], 2) for y in (2015, 2024)] != [19.82, 30.17] or len(figures) != 2310:
        raise ValueError("Review ESD totals or coverage")
    source = dict(id="average_pay", title="Pay per job, covered jobs and median hourly wages",
                  publisher="US Bureau of Labor Statistics and Washington Employment Security Department",
                  url=url(2025), retrieved_at=date.today().isoformat(), data_through="2025",
                  files={**{str(y): url(y) for y in YEARS}, "median": MEDIAN, "method": ESD},
                  covers="Quarterly Census of Employment and Wages, 2002 to 2025. Washington and all counties. "
                  "ESD hourly medians cover 2015 to 2024 in Washington and 38 counties.",
                  leaves_out="Self-employment and other uncovered jobs. No benefits or household income. "
                  "Hourly medians exclude federal jobs, shorter hours, below-minimum rates and Lincoln County. "
                  "Five counties repeat the average as the median. See notes.",
                  update_cadence="Annual")
    governments = [STATE] + [dict(id=government_id("county", name), name=name + " County",
                                  kind="county", county=name) for name in COUNTIES]
    write_source(source, measures, figures, governments, notes)
    print(len(figures), "figures. WA pay and jobs", data[2002]["wa"], data[2025]["wa"])


if __name__ == "__main__":
    main()
