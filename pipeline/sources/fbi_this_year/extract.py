"""Crime so far this year in Washington's nine largest cities whose police have reported every month to the FBI.

Early statewide totals mislead, because each month some departments are missing. Renton, Kent and others had not
sent every month of 2026 when this was written. So this adds up the same nine police departments in both years.
Change LAST when more months are complete, then check the list of cities again.
"""
import json
import sys
from datetime import date
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parent), str(HERE.parents[1])]
from contract import read_source, write_source
from fbi_crime.extract import fetch

SID = HERE.name
API = "https://cde.ucr.cjis.gov/LATEST/"
YEAR, LAST = 2026, 8
CITIES, MOST = 9, 13  # look at up to MOST of the largest cities to find enough that are complete
KINDS = {"P": ("property_crime", "Property crime"), "V": ("violent_crime", "Violent crime")}


def main():
    people = {r["government_id"]: float(r["value"]) for r in read_source(HERE.parent / "ofm_population")["figures"]
              if r["measure_id"] == "population" and not r["category"] and r["period"] == str(YEAR - 1) and r["government_id"].startswith("city:")}
    agencies = {a["agency_name"]: a["ori"] for county in json.loads(fetch(API + "agency/byStateAbbr/WA")).values() for a in county}
    names = {g["id"]: g["name"] for g in json.loads((HERE.parent / "ofm_population/governments.json").read_text())}
    figures, kept, dropped = [], [], []
    for gid in sorted(people, key=people.get, reverse=True)[:MOST]:
        if len(kept) == CITIES:
            break
        found = []
        for code, (field, _) in KINDS.items():
            link = f"{API}summarized/agency/{agencies[names[gid] + ' Police Department']}/{code}?from=01-{YEAR - 1}&to={LAST:02d}-{YEAR}"
            actual = json.loads(fetch(link))["offenses"]["actuals"]
            months = next(v for k, v in actual.items() if k.endswith("Offenses"))
            for year in (YEAR - 1, YEAR):
                counts = [months.get(f"{m:02d}-{year}") for m in range(1, LAST + 1)]
                # A large city never has a month without a property crime, so a zero there means no report.
                if None in counts or (code == "P" and 0 in counts):
                    found = None
                    break
                # A month far below the same month a year earlier is a report that is still coming in, such as Bellingham's for June 2026.
                if code == "P" and year == YEAR and any(3 * n < months[f"{m:02d}-{YEAR - 1}"] for m, n in enumerate(counts, 1)):
                    found = None
                    break
                found.append(dict(government_id=gid, measure_id=f"fbi_to_date_{field}", category="", period_type="calendar_year", period=str(year),
                                  value=sum(counts), status="partial", data_through=f"{year}-{LAST:02d}"))
            if found is None:
                break
        if found is None:
            dropped.append(names[gid])
        else:
            kept.append(names[gid])
            figures += found
    print("complete:", kept, "\nnot complete:", dropped)
    if len(kept) != CITIES:
        raise ValueError("Too few large cities are complete. Lower LAST or raise MOST")
    measures = [dict(id=f"fbi_to_date_{field}", source_id=SID, basis="context", unit="offenses", label=f"{label} from January to August",
                     definition=f"Offenses that city police reported to the FBI for January through August, before the FBI's yearly estimates. Counts can still change. "
                                "Compare only the same cities in both years.") for field, label in KINDS.values()]
    write_source(dict(id=SID, title="Crime so far this year in Washington's largest cities", publisher="Federal Bureau of Investigation",
                      url="https://cde.ucr.cjis.gov/LATEST/webapp/#/pages/explorer/crime/crime-trend", retrieved_at=date.today().isoformat(),
                      data_through=f"{YEAR}-{LAST:02d}", update_cadence="Monthly",
                      covers=f"January to August of {YEAR - 1} and {YEAR} in the nine largest cities whose police reported every month: {', '.join(kept)}.",
                      leaves_out=f"The rest of the state, including {' and '.join(dropped)}, where at least one month was missing or far too low. Not a full year."), measures, figures)


if __name__ == "__main__":
    main()
