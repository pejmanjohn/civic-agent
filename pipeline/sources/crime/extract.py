"""Washington crime. A county rollup and the sheriff's own return are different series."""
import csv
import gzip
import io
import json
import re
import sys
import xml.etree.ElementTree as ET
import zipfile
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT.parents[1]))
from contract import SOURCES, government_id, write_source

URLS = {
    "history": "https://www.waspc.org/assets/CJIS/1984-2011.xlsx",
    "officers": "https://www.waspc.org/assets/1980-2025%20FTLEE%20Total.xlsx",
    "srs": "https://data.wa.gov/resource/6njs-53y5.csv?%24limit=500000",
    "nibrs": "https://data.wa.gov/resource/vvfu-ry7f.csv?%24limit=500000",
}
REPORTS = json.loads((ROOT / "reports.json").read_text())
CATEGORIES = ("Violent crime", "Property crime", "Murder", "Robbery", "Aggravated assault",
              "Burglary", "Larceny", "Motor vehicle theft", "Arson")
ALIASES = {
    "moxeecitypd": "moxeepd", "sedrowooleypd": "sedrowoolleypd", "beauxartspd": "beauxartsvillagepd",
    "centralwashingtonuniversity": "centralwashingtonuniversitypd",
    "westernwauniversitypd": "westernwashingtonuniversitypd",
    "centralwauniversitypd": "centralwashingtonuniversitypd",
    "easternwauniversitypd": "easternwashingtonuniversitypd",
    "evergreenstcollegepd": "evergreenstatecollegepd", "universityofwapd": "universityofwashingtonpd",
    "wastateuniversitypd": "washingtonstateuniversitypd", "washingtonstateuniversity": "washingtonstateuniversitypd",
    "wastateuniversitypdpullman": "washingtonstateuniversitypd",
    "wsuvancouverpd": "wsupdvancouver", "wastateuniversitypdvancouver": "wsupdvancouver",
    "wastateunivvancouverpd": "wsupdvancouver", "washingtonstateuniversitypdvancouver": "wsupdvancouver",
    "lumminationpd": "lummitribalpd", "lumminationtribalpd": "lummitribalpd",
    "nooksaktribalpd": "nooksacktribalpd", "skokomishpd": "skokomishtribalpd",
    "wastinsurancecomm": "officeofinsurancecommissioner", "wainsurancecomm": "officeofinsurancecommissioner",
    "wastateofficeofinsurancecommissioner": "officeofinsurancecommissioner",
    "wagamblingcomm": "wastategamblingcommission", "wastgamblingcomm": "wastategamblingcommission",
    "waparksrecreation": "wastateparksandrecreationcommission", "wastparksreccomm": "wastateparksandrecreationcommission",
    "skagitcountyinterlocaldrugtaskforce": "skagitdrugtaskforce", "snohomishautothefttask": "snohomishcountyautotheft",
}


def key(name):
    k = re.sub("[^a-z0-9]", "", name.lower()).replace("covered", "")
    k = k.replace("policedepartment", "pd").replace("countysheriffsoffice", "so").replace("marshalsoffice", "pd")
    return ALIASES.get(k, k)


def fetch(name):
    with urlopen(Request(URLS[name], headers={"User-Agent": "civic-data-client/1.0"}), timeout=55) as response:
        data = response.read()
    if name in ("srs", "nibrs"):
        rows = list(csv.DictReader(io.StringIO(data.decode("utf-8-sig"))))
    else:
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            sheets = [n for n in z.namelist() if re.fullmatch(r"xl/worksheets/sheet\d+.xml", n)]
            if len(sheets) != 1:
                raise ValueError(sheets)
            strings = ["".join(s.itertext()) for s in ET.fromstring(z.read("xl/sharedStrings.xml"))]
            rows = []
            for row in ET.fromstring(z.read(sheets[0])).iterfind(".//{*}row"):
                d = {}
                for c in row:
                    v = c.findtext("{*}v")
                    if v is not None:
                        d[re.sub(r"\d", "", c.get("r"))] = strings[int(v)] if c.get("t") == "s" else v
                if d.get("A", "").isdigit():
                    rows.append(d)
    if len(rows) != {"history": 6302, "officers": 12331, "srs": 5283, "nibrs": 3756}[name]:
        raise ValueError((name, len(rows)))
    return rows


def profile_counts(y, p):
    values = []
    for line in p["rows"]:
        if y == 2012:
            # The first edition right-aligns counts, printing blanks for zero.
            # Require the displayed zero rate too. Transitional pages have a cleared column.
            h = p["columns"][0]
            end = h.index("2012") + 4 if "2012" in h else h.index("Reported") + 8
            digits = [m[0] for m in re.finditer(r"[\d,]+", line) if -3 <= m.end() - end <= 6]
            if not digits and "0.0" not in line and p["population"].strip().endswith(": 0"):
                values.append(None)
                continue
            if len(digits) > 1 or (not digits and "0.0" not in line):
                raise ValueError((y, p["page"], line))
            v = int(digits[0].replace(",", "")) if digits else 0
        else:
            # First-year forms have reported and cleared, others have last and current year.
            fields = re.findall(r"\d[\d,]*(?:\.\d+)?", line)
            index = int(any("Change" in h for h in p["columns"]))
            if y == 2020 and p["page"] == 365 and line.startswith("Motor Vehicle Theft"):
                # Raymond's adjacent 4 and 0 run together in the text export.
                if "40" not in line or "-100.0%" not in line:
                    raise ValueError(line)
                v = 0
            else:
                v = int(fields[index].replace(",", ""))
        values.append(v)
    return nibrs_counts(values)


def nibrs_counts(values):
    murder, rape, sodomy, obj, fondling, robbery, assault, burglary, theft, motor, arson = values
    return [sum(values[:7]) if None not in values[:7] else None, sum(values[7:]) if None not in values[7:] else None,
            murder, robbery, assault, burglary, theft, motor, arson]


def main():
    with ThreadPoolExecutor(4) as pool:
        files = dict(zip(URLS, pool.map(fetch, URLS)))
    govs = {g["id"]: g for g in json.loads((SOURCES / "ofm_population/governments.json").read_text())}
    mapping = {key(g["name"].removesuffix(" County") + (" SO" if g["kind"] == "county" else " PD")): g["id"]
               for g in govs.values() if g["kind"] != "state"}

    def agency(name, county):
        k = key(name)
        if k in mapping:
            return mapping[k]
        gid = "special:police-" + k
        govs.setdefault(gid, dict(id=gid, kind="special", name=name.strip(), county=county, detail="Law enforcement agency"))
        return gid

    figures, notes = [], []
    annual = {}
    membership = defaultdict(set)
    counties = defaultdict(Counter)
    pops = Counter()
    short = Counter()
    last = {}
    checks = {}

    def put(gov, metric, year, values, warnings=(), partial=False):
        prior = last.get((gov, metric))
        messages = list(warnings)
        if prior and prior < year - 1:
            messages.append(f"No continuous return since {prior}. Do not bridge the gap.")
        last[gov, metric] = year
        for cat, value in values.items():
            key_fields = dict(government_id=gov, measure_id=metric, category=cat, period=str(year))
            figures.append(dict(**key_fields, period_type="calendar_year", value=value,
                                status="partial" if partial else "final", data_through=f"{year}-12" if partial else ""))
            if messages:
                notes.append(dict(**key_fields, kind="series_break", note=" ".join(messages)))
            if value < 0:
                notes.append(dict(**key_fields, kind="likely_error", note="The source reports a negative offense count. Exclude it from comparisons."))
            if gov == "wa":
                checks[metric, year, cat] = value

    def record(system, y, gov, county, values, months, pop, warnings=()):
        if months == 0:
            return
        if gov.startswith("county:"):
            gov = gov.replace("county:", "sheriff:")
        if (system, y, gov) in annual:
            raise ValueError(("duplicate agency", system, y, gov))
        annual[system, y, gov] = ({c: v for c, v in zip(CATEGORIES, values, strict=True) if v is not None}, months, pop, list(warnings))
        for group in (county, "wa"):
            if group not in govs:
                continue
            k = system, y, group
            membership[k].add(gov)
            counties[k].update(annual[system, y, gov][0])
            pops[k] += pop
            short[k] += months != 12

    early = list(csv.DictReader((ROOT / "early.csv").read_text().splitlines()))
    for row in early:
        vals = [int(row[k]) for k in ("murder", "rape", "robbery", "aggravated", "burglary", "larceny", "motor")]
        if sum(vals) != int(row["index"]):
            raise ValueError(row)
        counts = [sum(vals[:4]), sum(vals[4:]), vals[0], *vals[2:]]
        put("wa", "crime_srs_early", int(row["year"]), dict(zip(CATEGORIES[:-1], counts, strict=True)),
            ["Statewide summary excludes arson. Reporting coverage changed. Keep this series separate from 1984 onward."])
    for r in files["officers"]:
        agency(r["D"].replace(" (Covered)", ""), r["B"].strip().title() if r["B"] != "STATE AGENCY" else "")
    for r in files["history"]:
        county = government_id("county", r["B"])
        record("srs", int(r["A"]), agency(r["C"], r["B"].title()), county,
               [int(r[k]) for k in "GMIKLPQRO"], int(r["S"]), int(r["D"] or 0))
    for r in files["srs"]:
        y = int(r["indexyear"])
        if y <= 2011 or r["location"] in ("COUNTY TOTAL", "STATEWIDE TOTALS"):
            continue
        record("srs", y, agency(r["location"], r["county"].title()), government_id("county", r["county"]),
               [int(r[k]) if r[k] else None for k in ("vtotal", "ptotal", "murder", "robbery", "assault", "burglary", "theft", "mvtheft", "arson")],
               None, int(r["population"] or 0))

    # Use OFM's agency assignments, never its broad "assault" or "theft" fields for subtypes.
    geography = {(int(r["indexyear"]), key(r["location"])): r["county"].title() for r in files["nibrs"]}
    reports = json.loads(gzip.decompress((ROOT / "reports.json.gz").read_bytes()))
    if set(reports) != set(REPORTS):
        raise ValueError("Missing report")
    state = {}
    for year, report in reports.items():
        y = int(year)
        if len(report["profiles"]) != REPORTS[year]["profiles"]:
            raise ValueError(year)
        state[y] = nibrs_counts([int(re.search(r"[\d,]+", s)[0].replace(",", "")) for s in report["state"]])
        for p in report["profiles"]:
            name = re.split("  +", p["title"].strip())[0]
            gov = agency(name, "")
            county = geography.get((y, key(name)), govs[gov]["county"].split(",")[0])
            months = int(re.search(r"(?:Months Reported:|Reported NIBRS:)\s*(\d+)", p["months"])[1])
            pop = int(re.sub(r"\D", "", p["population"].split("Population:")[1]))
            warnings = []
            if y == 2016 and gov == "city:wilbur":
                warnings.append("Wilbur contracted with Lincoln County starting in September 2016.")
            if y == 2019 and p["correction"] and county == "King" and gov != "city:auburn":
                warnings.append("A records system bug affected returns to WASPC. King County says under 1% of offenses were affected.")
            if y == 2020 and gov == "city:raymond":
                warnings.append("The PDF shows a 100% decline in motor vehicle theft. Its prior and current columns touch. Check the original table.")
            if p["correction"]:
                warnings.append(f"WASPC flags this agency's return or a revision on PDF page {p['page']}. Check before comparing.")
            if y in (2024, 2025) and name.lower().split(" pd")[0] in {
                    "beaux arts", "burien", "carnation", "covington", "kenmore", "maple valley",
                    "newcastle", "sammamish", "seatac", "shoreline", "skykomish", "woodinville"}:
                warnings.append("King County and its contract agencies submitted updates after publication.")
            if y == 2012 and gov == "city:tukwila":
                warnings.append("The report shows 22 negligent manslaughters. OFM instead shows 22 more sex offenses. Exclude this violent total from trends.")
            record("nibrs", y, gov, government_id("county", county), profile_counts(y, p), months, pop, warnings)

    for (system, y, gov), counts in counties.items():
        k = system, y, gov
        warnings = []
        prior = membership.get((system, y-1, gov))
        if prior and prior != membership[k]:
            warnings.append(f"Agencies reporting changed from {len(prior)} to {len(membership[k])}. Compare a fixed set of full years.")
        if short[k] and not (system == "srs" and y >= 2012):
            warnings.append(f"{short[k]} of {len(membership[k])} agency records lack a confirmed 12 months.")
        if gov == "wa" and system == "srs" and y >= 1994:
            official = next(r for r in files["srs"] if r["county"] == "STATEWIDE" and r["indexyear"] == str(y))
            if counts["Violent crime"] != int(official["vtotal"]) or counts["Property crime"] != int(official["ptotal"]):
                warnings.append("The agency sum differs from OFM's state table. Review reporting coverage before comparing.")
        if gov == "wa" and system == "nibrs":
            published = dict(zip(CATEGORIES, state[y]))
            if published != counts:
                warnings.append("The state table differs from the agency sum. This is the published state table.")
            counts = published
        annual[k] = counts, 12, pops[k], warnings

    for (system, y, gov), (counts, months, pop, warnings) in sorted(annual.items()):
        sheriff = gov.startswith("sheriff:")
        metric = "crime_" + system + ("_sheriff" if sheriff else "")
        if gov == "wa" and y == 2025 and system == "nibrs":
            warnings.append("WASPC page 24 reports 25,231 violent offenses, consistent with the category table. The highlights instead say 24,913.")
        if y == 2025 and gov == "county:king" and not sheriff:
            warnings.append("King County and contract agencies reported updates after the cutoff.")
        if months is not None and months != 12:
            warnings.append(f"The source lists {months} reporting months. Do not annualize or compare.")
        if system == "srs" and y == 1984 and gov == "wa":
            warnings.append("Property now includes arson. The printed earlier series excludes it.")
        if system == "nibrs" and y == 2012:
            warnings.append("First incident reporting year in this series. Never connect to summary reports.")
        if 2012 <= y <= 2018:
            warnings.append("Agencies switched systems at different times. Summary and incident totals cover different returns. Never join them.")
        if system == "nibrs" and y == 2015:
            warnings.append("The report changed forcible sex offense labels. Violent crime here includes all four types throughout.")
        if system == "nibrs" and y == 2019:
            warnings.append("First year after summary reporting ended. Verify the same agencies reported 12 months.")
        prior = annual.get((system, y-1, gov))
        if prior and prior[1] != 12 and months == 12:
            warnings.append("The previous year lacks 12 verified months.")
        if pop and prior and prior[2] and abs(pop / prior[2] - 1) > .1:
            warnings.append("Reported population changed more than 10%. Check annexations or policing contracts.")
        partial = months != 12 or (system == "srs" and y >= 2012)
        gov = gov.replace("sheriff:", "county:")
        put(gov, metric, y, counts, warnings, partial)
        if gov == "wa" and system == "srs" and y >= 1994:
            pop = int(next(r["population"] for r in files["srs"] if r["indexyear"] == str(y) and r["county"] == "STATEWIDE"))
        if pop and (gov != "wa" or system == "srs" and y >= 1994):
            put(gov, metric + "_population", y, {"": pop}, warnings, partial)

    staff = defaultdict(Counter)
    for r in files["officers"]:
        if not r.get("H"):
            continue
        y, n = int(r["A"]), int(r["H"])
        staff[y]["wa"] += n
        if not n or "covered" in r["D"].lower():
            continue
        gov = agency(r["D"], "")
        if gov in staff[y]:
            raise ValueError((y, gov))
        staff[y][gov] = n
    for y, agencies in sorted(staff.items()):
        for gov, n in agencies.items():
            warning = []
            if (y, gov) in ((1988, "city:harrington"), (2008, "city:coulee-dam")):
                warning = ["The same agency also has an all-zero row. This shows the staffed return."]
            put(gov, "police_officers", y, {"": n}, warning)

    measures = [dict(id="police_officers", basis="context", unit="people", source_id="crime",
                     label="Full-time commissioned officers",
                     definition="WASPC full-time commissioned employees. County means the sheriff only. State includes state, local, tribal and campus agencies. Contract officers may appear under the provider. No civilians, vacancies or zero-staff returns.")]
    measures.append(dict(id="crime_srs_early", label="Early statewide summary offenses", basis="context",
                         unit="offenses", source_id="crime",
                         definition="Statewide returns in the printed 1980, 1982 and 1983 reports. Violent includes murder, rape, robbery and aggravated assault. Property covers burglary, larceny and motor vehicle theft. Excludes arson. Agencies and months varied."))
    for system, label, definition in (
        ("srs", "Summary reporting", "Violent includes murder, rape, robbery and aggravated assault. The hierarchy rule generally counts the most serious offense per incident. From 2012 through 2018 this covers only remaining summary returns."),
        ("nibrs", "Incident reporting", "Violent follows the WASPC grouping of murder, all four forcible sex offenses, robbery and aggravated assault. Multiple offenses can count per incident. The 2012 to 2018 rollout changed coverage.")):
        for suffix in ("", "_sheriff"):
            scope = ("Sheriff's return only. Includes unincorporated areas and may include contract cities. Never add it to the county figure."
                     if suffix else "County sums reporting agencies assigned to the county, including cities and sheriff. Cross-county departments count once. Cities represent police returns, sometimes under contract.")
            m = "crime_" + system + suffix
            name = label + (" by sheriff" if suffix else "")
            measures.append(dict(id=m, basis="context", unit="offenses", source_id="crime",
                                 label="Reported offenses, " + name.lower(),
                                 definition=definition + " Property here is burglary, larceny, motor vehicle theft and arson. Categories overlap. " + scope))
            measures.append(dict(id=m+"_population", basis="context", unit="people", source_id="crime",
                                 label="Population reported, " + name.lower(),
                                 definition="Population listed in the corresponding police returns. County sums available figures and is not a census. " + scope))

    for metric, y, cat, expected in [
            ("crime_srs", 1994, "Violent crime", 26548), ("crime_srs", 2011, "Property crime", 239428),
            ("crime_nibrs", 2025, "Violent crime", 25231), ("crime_nibrs", 2025, "Motor vehicle theft", 20002),
            ("police_officers", 2024, "", 11070), ("police_officers", 2025, "", 11138)]:
        actual = checks[metric, y, cat]
        print(metric, y, cat, actual, expected)
        if actual != expected:
            raise ValueError((actual, expected))
    for metric, start, end in [("crime_srs_early", 1979, 1983), ("crime_srs", 1984, 2018),
                               ("crime_nibrs", 2012, 2025), ("police_officers", 1980, 2025)]:
        if {y for m, y, cat in checks if m == metric} != set(range(start, end+1)):
            raise ValueError(metric)
    for y in (2016, 2017, 2021, 2022):
        if list(counties["nibrs", y, "wa"].values()) != state[y]:
            raise ValueError((y, counties["nibrs", y, "wa"], state[y]))
    source = dict(id="crime", title="Crime in Washington and full-time law enforcement employees",
                  publisher="Washington Association of Sheriffs and Police Chiefs and Washington Office of Financial Management",
                  url="https://www.waspc.org/crime-statistics-reports", files=URLS, reports=REPORTS, early_reports=sorted({r["report"] for r in early}),
                  retrieved_at=date.today().isoformat(), data_through="2025", update_cadence="Annual",
                  covers="Early statewide summaries for 1979 to 1983. Full-time commissioned employees from 1980. Part One summary offenses from 1984 to 2011 and remaining SRS returns through 2018. NIBRS from 2012. State NIBRS uses the annual Offense by Category table. Other counts use agency returns.",
                  leaves_out="Unreported crime and absent returns. No apportionment to contract cities. A partial agency return covers fewer or unknown months within the stated calendar year. December marks the annual cutoff, not the last month reported. County and state totals can include these. Never splice systems. Compare 1984 to 2011 or 2019 onward with stable agencies and 12 months each. Earlier agency reports can be compared within a single system after checking coverage.")
    print(len(figures), len(govs), len(notes))
    write_source(source, measures, figures, list(govs.values()), notes)


if __name__ == "__main__":
    main()
