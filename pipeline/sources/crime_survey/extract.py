"""National Crime Victimization Survey. Keep the two 2024 questionnaires separate."""
import csv
import io
import sys
import zipfile
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from state_operating_budget.fiscal import check, contract, fetch
from extract_revenue import parse_xlsx_rows

DASHBOARD = "https://ncvs.bjs.ojp.gov/"
URLS = {
    f"{kind}_{metric}": DASHBOARD + f"data/custom-graphics/{kind}/{filename}_all.csv"
    for kind in ("person", "property")
    for metric, filename in (("rate", "all"), ("percent", "reportingtothepolice"))
}
URLS.update(redesign="https://bjs.ojp.gov/document/verncvsi24.zip",
            preliminary="https://bjs.ojp.gov/document/pvencvs25.zip")
PERSON = ["Violent crime", "Rape or sexual assault", "Robbery", "Assault", "Aggravated assault",
          "Simple assault", "Violent crime excluding simple assault", "Personal theft"]
PROPERTY = ["Property crime", "Burglary or trespassing", "Burglary", "Trespassing", "Motor vehicle theft",
            "Other theft", "Vandalism"]
LABELS = {"Violent victimization": PERSON[0], "Property victimization": PROPERTY[0],
          "Rape/sexual assault": PERSON[1], "Personal theft/Larceny": PERSON[-1],
          "Burglary/trespassing": PROPERTY[1]}
MEASURES = {
    "ncvs_us_reported": ("US victimizations reported to police", "percent",
        "Percent of victimizations of each type that police learned about, according to respondents. "
        "Includes reports made by other people."),
    "ncvs_us_person_rate": ("US personal victimizations per 1,000 people age 12 and older", "offenses",
        "Victimizations per 1,000 US residents age 12 or older, including unreported incidents. "
        "Violent crime excludes homicide and personal theft. A person can experience more than one crime."),
    "ncvs_us_property_rate": ("US property victimizations per 1,000 households", "offenses",
        "Victimizations per 1,000 US households, including unreported incidents. A household can experience more than one crime."),
}


def legacy(files, add):
    for kind, labels in [("person", set(PERSON) - {"Assault"}), ("property", set(PROPERTY) - {"Vandalism"})]:
        for metric, level in [("percent", "Yes"), ("rate", "All")]:
            data = files[f"{kind}_{metric}"].decode("utf-8-sig")
            records = list(csv.DictReader(io.StringIO(data)))
            check("dashboard rows", len(records), 32 * len(labels) * (3 if metric == "percent" else 1))
            selected = [r for r in records if r["levelDesc1"] == level and r["levelDesc2"] == "All"]
            check("all years and types", {(int(r["year"]), LABELS.get(r["crimeType"], r["crimeType"])) for r in selected},
                  {(year, label) for year in range(1993, 2025) for label in labels})
            for r in selected:
                if metric == "percent":
                    check("police question", r["categoryDesc1"], "Reporting to the police")
                mid = "ncvs_us_reported" if metric == "percent" else f"ncvs_us_{kind}_rate"
                add(mid, int(r["year"]), LABELS.get(r["crimeType"], r["crimeType"]), r[metric], r[metric + "Flag"])


def redesigned(files, add):
    with zipfile.ZipFile(io.BytesIO(files["redesign"])) as book:
        check("redesign archive", len(book.namelist()), 19)
        report = parse_xlsx_rows(book.read("verncvsi24/verncvsi24t05.xlsx"), 100)
        check("reporting column", report[8][3], "NCVS-R")
        check("reporting denominator", "Denominators exclude victimizations where reporting to police was missing or unknown." in report[32][0], True)
        check("property definition", report[25][0], "Property crime with vandalism")
        for start, labels in [(9, PERSON), (25, PROPERTY)]:
            for index, label in enumerate(labels, start):
                add("ncvs_us_reported_redesign", 2024, label, report[index][3])
        # The preliminary two-year tables omit personal theft.
        theft = parse_xlsx_rows(book.read("verncvsi24/verncvsi24t01.xlsx"), 100)
        check("personal theft", theft[18][0], "Personal theftf")
        add("ncvs_us_person_rate_redesign", 2024, "Personal theft", theft[18][8])
    with zipfile.ZipFile(io.BytesIO(files["preliminary"])) as book:
        check("preliminary archive", len(book.namelist()), 4)
        for table, kind, labels in [(1, "person", PERSON[:-1]), (2, "property", PROPERTY)]:
            rows = parse_xlsx_rows(book.read(f"pvencvs25t0{table}.xlsx"), 100)
            check("rate columns", rows[10][7:10], ["2024", "", "2025*"])
            check("end of table", rows[18][0].startswith("Note:"), True)
            for index, label in enumerate(labels, 11):
                for year, col in [(2024, 7), (2025, 9)]:
                    add(f"ncvs_us_{kind}_rate_redesign", year, label, rows[index][col])


def main():
    with ThreadPoolExecutor(6) as pool:
        files = dict(zip(URLS, pool.map(fetch, URLS.values())))
    figures, notes, values = [], [], {}

    def add(mid, year, label, raw, flag="0"):
        value = round(float(raw), 1)
        if flag not in ("0", "1") or not 0 <= value <= (100 if "reported" in mid else 1000):
            raise ValueError((mid, year, label, raw, flag))
        key = dict(government_id="wa", measure_id=mid, category=label, period=str(year))
        values[mid, year, label] = value
        figures.append(dict(**key, period_type="calendar_year", value=value, data_through="",
                            status="provisional" if year == 2025 else "final"))
        if year == 2006:
            notes.append(dict(**key, kind="series_break", note="BJS says 2006 cannot be compared with any other year."))
        if flag == "1":
            notes.append(dict(**key, kind="context", note="BJS flags this estimate for caution because of limited precision."))

    legacy(files, add)
    redesigned(files, add)
    # Criminal Victimization 2024, tables 1, 3 and 4. Redesigned survey tables 1, 3 and 5.
    for suffix, expected in [("", (23.3, 97.6, 47.9, 30.5, 75)), ("_redesign", (28.7, 138, 33.8, 25.4, 72.1))]:
        check("BJS 2024" + suffix, (values["ncvs_us_person_rate" + suffix, 2024, PERSON[0]],
              values["ncvs_us_property_rate" + suffix, 2024, PROPERTY[0]],
              *(values["ncvs_us_reported" + suffix, 2024, label] for label in (PERSON[0], PROPERTY[0], PROPERTY[4]))),
              expected)
    check("preliminary 2025 tables 1 and 2", (values["ncvs_us_person_rate_redesign", 2025, PERSON[0]],
          values["ncvs_us_property_rate_redesign", 2025, PROPERTY[0]]), (25.7, 111.2))
    check("unique estimates", (len(figures), len(values)), (876, 876))
    measures = []
    for suffix, edition, scope in [
        ("", "original survey", "1993 to 2024. Property crime excludes vandalism."),
        ("_redesign", "redesigned survey", "From 2024. Property crime includes vandalism. Rates for 2025 are preliminary."),
    ]:
        for mid, (label, unit, definition) in MEASURES.items():
            if unit == "percent":
                definition += (" Excludes cases where reporting status was missing or unknown." if suffix else
                               " Includes cases with unknown reporting status in the denominator.")
            measures.append(dict(id=mid + suffix, source_id=HERE.name, label=f"{label}, {edition}",
                basis="context", unit=unit, definition=f"{definition} {scope} Do not combine survey versions or add overlapping categories."))
    source = dict(id=HERE.name, title="National Crime Victimization Survey", publisher="US Bureau of Justice Statistics",
        url=DASHBOARD, files={**URLS, "legacy_tables": "https://bjs.ojp.gov/document/cv24.zip"},
        retrieved_at=date.today().isoformat(), data_through="2025", update_cadence="Annual",
        covers="US household survey. Includes crimes unknown to police, attempts and threats. "
               "Both survey versions ran in 2024. Their estimates are not comparable. Rates count incidents per 1,000.",
        leaves_out="No Washington estimates, homicide or victims under 12. The preliminary 2025 release omits reporting shares and personal theft. "
                   "The original survey dashboard and annual report use all victimizations in the reporting denominator.")
    folder = contract.write_source(source, measures, figures, [dict(id="wa", name="Washington", kind="state", county="")], notes)
    check("crime survey contract", contract.problems([contract.read_source(folder)]), [])
    print(len(figures), "national figures,", len(notes), "notes")


if __name__ == "__main__":
    main()
