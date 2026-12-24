"""Drug crimes, vandalism, fraud and simple assault, by police agency, from 2016.

../crime holds the violent and property crimes that both ways of counting share. These are not among them.
Fraud and simple assault come from each agency's page in the yearly report. Drug crimes and vandalism come
from the state's download, which has the same counts, and the report's page checks them.
"""
import gzip
import json
import re
import sys
from collections import Counter
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent
CRIME = ROOT.parent / "crime"
sys.path[:0] = [str(ROOT.parents[1]), str(CRIME)]
from contract import SOURCES, write_source
import importlib.util

spec = importlib.util.spec_from_file_location("crime_extract", CRIME / "extract.py")
crime = importlib.util.module_from_spec(spec)
spec.loader.exec_module(crime)
key = crime.key

DOWNLOAD = {"Drug crimes": "drug_violations", "Vandalism": "destruction_of_property"}
REPORT = {"Fraud": ("Fraud Offenses",), "Simple assault": ("Simple Assault",),
          "Drug crimes": ("Drug/Narcotic Violations", "Drug Equipment Violations"), "Drug equipment": ("Drug Equipment Violations",),
          "Vandalism": ("Destruction of Property",)}
TABLE = {"Fraud": ("Fraud Offenses",), "Simple assault": ("Simple Assault",),
         "Drug crimes": ("Drug/Narcotic", "Drug Equipment"), "Drug equipment": ("Drug Equipment",), "Vandalism": ("Destruction",)}


# Years whose pages and statewide table were made at different times.
LOOSE = {"2018", "2024", "2025"}
# Granite Falls has no fraud line on its 2016 page. The table shows that it was one offense.
MISSING = {("2016", "Fraud"): 1}


def reported(row, label, change):
    """A line has last year's count and then this year's. An agency's first year has no last year."""
    return int(re.findall(r"\d[\d,]*", row[len(label):])[int(change)].replace(",", ""))


def main():
    kept = json.loads(gzip.decompress((ROOT / "reports.json.gz").read_bytes()))
    first = json.loads(gzip.decompress((CRIME / "reports.json.gz").read_bytes()))
    download = {(r["indexyear"], key(r["location"])): r for r in crime.fetch("nibrs")}
    known = {g["id"]: g for g in json.loads((CRIME / "governments.json").read_text())}
    places = {g["id"]: g for g in json.loads((SOURCES / "ofm_population/governments.json").read_text())}
    mapping = {key(g["name"].removesuffix(" County") + (" SO" if g["kind"] == "county" else " PD")): g["id"]
               for g in places.values() if g["kind"] != "state"}

    figures, notes, used, sums, differ = [], [], {}, Counter(), 0
    for year, report in kept.items():
        for p, seen in zip(report["profiles"], first[year]["profiles"], strict=True):
            if p["page"] != seen["page"]:
                raise ValueError((year, p["page"], seen["page"]))
            k = key(re.split("  +", p["title"])[0])
            gov = mapping.get(k, "special:police-" + k)
            used[gov] = known[gov]
            months = int(re.search(r"(?:Months Reported:|Reported NIBRS:)\s*(\d+)", seen["months"])[1])
            if not months:
                continue
            metric = "crime_other" + ("_sheriff" if gov.startswith("county:") else "")
            row = download.get((year, k))
            for category, labels in REPORT.items():
                lines = [p["rows"][label] for label in labels]
                page = sum(reported(s, label, p["change"]) for s, label in zip(lines, labels)) if all(lines) else None
                if page is not None:
                    sums[year, category] += page
                field = DOWNLOAD.get(category)
                value = int(row[field]) if field and row else page
                if value is None:
                    continue
                at = dict(government_id=gov, measure_id=metric, category=category, period=year)
                figures.append(dict(**at, period_type="calendar_year", value=value, status="final" if months == 12 else "partial",
                                    data_through="" if months == 12 else f"{year}-12"))
                if field and row and page is not None and page != value:
                    differ += 1
                    notes.append(dict(**at, kind="context", note=f"The yearly report's page {p['page']} shows {page:,}. The state's download shows {value:,}, which is used here."))
        for category, labels in TABLE.items():
            published = sum(int(re.findall(r"\d[\d,]*", report["state"][label][len(label):])[0].replace(",", "")) for label in labels)
            whole = sums[year, category]
            print(year, category, "pages add up to", whole, "statewide table", published)
            # Seven years match to the last offense. In 2018, 2024 and 2025 the table and the pages were made at
            # different times. The widest gaps are in 2025, 1.05% for drug crimes and 1.9% for the equipment in them.
            # There the state's download (19,798) sides with the pages (19,811) and not with the table (20,021).
            if whole + MISSING.get((year, category), 0) != published and (year not in LOOSE or abs(whole / published - 1) > 0.02):
                raise ValueError((year, category, whole, published))
    if differ > 12:
        raise ValueError(f"The report and the download disagree {differ} times")

    note = "Counts what police recorded, not what happened. Counts agencies as they reported. Compare only agencies with 12 months in every year."
    base = "Offenses reported by police agencies under incident reporting, from 2016. Drug crimes are drug and drug equipment violations. Drug equipment is the second of those by itself, so never add it to drug crimes. " \
           "Vandalism is destruction, damage or vandalism of property that the agency judged to be substantial. Fraud leaves out forgery and embezzlement. Simple assault is an attack in which the attacker shows no weapon and the victim has no obvious serious injury. " + note
    measures = [dict(id="crime_other", basis="context", unit="offenses", source_id="crime_other", label="Other reported offenses",
                     definition=base + " Cities represent police returns, sometimes under contract."),
                dict(id="crime_other_sheriff", basis="context", unit="offenses", source_id="crime_other", label="Other reported offenses, by sheriff",
                     definition=base + " Sheriff's return only. Includes unincorporated areas and may include contract cities.")]
    source = dict(id="crime_other", title="Drug crimes, vandalism, fraud and simple assault in Washington",
                  publisher="Washington Association of Sheriffs and Police Chiefs and Washington Office of Financial Management",
                  url="https://www.waspc.org/crime-statistics-reports", retrieved_at=date.today().isoformat(), data_through="2025", update_cadence="Annual",
                  files={"nibrs": crime.URLS["nibrs"]}, reports={y: crime.REPORTS[y]["url"] for y in kept},
                  covers="Each police agency's yearly count of drug crimes, vandalism, fraud and simple assault, from 2016 to 2025. Most agencies had moved to this way of counting by 2019.",
                  leaves_out="Crimes nobody reported. Years before 2016. Agencies that still used the older way of counting in 2016, 2017 or 2018. Agencies that sent less than 12 months are marked partial. For 2025 that was about 40, including 5 sheriffs.")
    print(len(figures), "figures", len(used), "agencies", differ, "differences")
    write_source(source, measures, figures, list(used.values()), notes)


if __name__ == "__main__":
    main()
