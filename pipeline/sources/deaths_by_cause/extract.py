"""Killings and drug overdose deaths of Washington residents, counted from death certificates.

The homicide count does not come from police, so it checks theirs. It will never match exactly: it counts
residents wherever they died and includes manslaughter and some killings that police do not call murder.
"""
import json
import sys
from datetime import date, datetime
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from state_operating_budget.fiscal import check, contract, fetch

SID = HERE.name
DATA = "https://data.cdc.gov/resource/fpsi-y8tj.json?name=Washington&$limit=2000"
CAUSES = {"All_Homicide": ("deaths_homicide", "Deaths by homicide"), "Drug_OD": ("deaths_overdose", "Drug overdose deaths")}


def main():
    rows, figures = json.loads(fetch(DATA)), []
    for intent, (mid, _) in CAUSES.items():
        found = {r["period"]: r for r in rows if r["intent"] == intent}
        check(f"{intent} periods", sorted(found), [*map(str, range(2019, 2025)), "TTM"])
        for period, r in found.items():
            latest = period == "TTM"
            end = datetime.strptime(r["ttm_date_range"].split(" to ")[1], "%B, %Y") if latest else None
            figures.append(dict(government_id="wa", measure_id=mid + ("_latest" if latest else ""), category="", period_type="calendar_year",
                                period=str(end.year) if latest else period, value=int(r["count_sup"]), status="provisional" if latest else "final",
                                data_through=end.strftime("%Y-%m") if latest else ""))
    same = "Washington residents, from death certificates. "
    measures = []
    for mid, label in CAUSES.values():
        measures += [dict(id=mid, source_id=SID, basis="context", unit="people", label=label, definition=same + "Calendar years."),
                     dict(id=mid + "_latest", source_id=SID, basis="context", unit="people", label=label + " in the latest 12 months",
                          definition=same + "The 12 months ending with the month in data_through. Provisional, and usually revised upward. Never put it on a line with calendar years.")]
    contract.write_source(dict(id=SID, title="Mapping Injury, Overdose, and Violence, by state", publisher="US Centers for Disease Control and Prevention",
                               url="https://data.cdc.gov/d/fpsi-y8tj", retrieved_at=date.today().isoformat(),
                               data_through=max(f["data_through"] for f in figures), update_cadence="Monthly",
                               covers="Homicide and drug overdose deaths of Washington residents from 2019 to 2024, and in the latest 12 months.",
                               leaves_out="Overdoses that people survived, and visitors who died here. The calendar year 2025 is not in this file yet."), measures, figures)
    print([(f["measure_id"], f["period"], f["value"], f["data_through"]) for f in figures])


if __name__ == "__main__":
    main()
