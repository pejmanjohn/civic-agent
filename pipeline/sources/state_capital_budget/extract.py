"""New spending authority, reappropriations and separate county map amounts."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from state_operating_budget.fiscal import Budget, NOTES, PUBLISHER, check, contract, figure, measure, parallel, save

ID = "state_capital_budget"
PERIOD = "2025-27"


def main():
    budget, locations = parallel(
        lambda: Budget("Capitalsummarygraphicprior", "BudCapitalSummaryBudgetVersionsPrior"),
        lambda: Budget("CapitalCountyMap", "CapitalProjectMapCounty"))
    tables = dict(f="FundingCap", v="VersionInfoCap")
    where = {"f.Biennium": [PERIOD], "v.Title35": ["Enacted"], "f.title": ["Total Budgeted"]}
    amounts = ["NewAproppAmt", "AmountReapprop"]
    totals, agencies, counties, mapped = parallel(
        lambda: budget.rows(tables, ["v.VerTtlDate", "f.VersionCode", "f.Supp"], amounts, where),
        lambda: budget.rows(dict(**tables, a="Agency"), ["a.Title35"], amounts,
                            {**where, "v.VerTtlDate": ["Enacted - 4/1/2026"]}),
        lambda: map_rows(locations, ["c.Title35"]),
        lambda: map_rows(locations, ["f.VersionDate"]))
    check("enactments", len(totals), 2)
    enacted, = [r for r in totals if r[1] == "ENACTED3"]
    check("new and carried over, thousands", enacted,
          ("Enacted - 4/1/2026", "ENACTED3", "Biennial + Supplemental = Revised Changes", 8459039, 11313347))
    check("agency count", len(agencies), 37)
    figures = []
    for index, name in enumerate(["capital_new", "capital_reappropriated"], 1):
        expected = enacted[index + 2]
        check(name, sum(row[index] for row in agencies), expected)
        figures.append(figure(name, PERIOD, expected * 1000))
        figures.extend(figure(name, PERIOD, row[index] * 1000, row[0]) for row in agencies)
    check("map total", mapped, [("04-01-2026", 9094454)])
    check("all map entries", sum(v for _, v in counties), mapped[0][1])
    check("statewide and King County", (dict(counties)["Statewide"], dict(counties)["King County"]), (4369755, 1126106))
    for county, value in counties:
        if county != "Statewide":
            figures.append(figure("capital_county_map", PERIOD, value * 1000,
                                  government=contract.government_id("county", county)))
    check("counties", len({r["government_id"] for r in figures} - {"wa"}), 39)
    measures = [
        measure(ID, "capital_new", "Capital budget, new funding by agency",
                "Total budgeted new authority after the April 2026 supplemental. Includes $76 million in certificates of participation. Excludes prior funding renewed for unfinished projects."),
        measure(ID, "capital_reappropriated", "Capital budget, renewed funding by agency",
                "Previously approved authority renewed for unfinished work, across all budgeted funds. Excludes new funding."),
        measure(ID, "capital_county_map", "State capital projects shown in this county",
                "New authority on Fiscal WA's project map. A project can appear in full at several locations, even within one county. Do not sum counties or treat this as money paid to county government."),
    ]
    save(dict(id=ID, title="Washington capital budget and project locations", publisher=PUBLISHER,
              url=budget.url, county_url=locations.url, checks_url=NOTES, data_through="2026-04-01",
              covers="2025-27 capital budget including the enacted 2026 supplemental. New and renewed funding by agency. Separate project map for 39 counties.",
              leaves_out="No actual payments. Map entries total $9.094454 billion with repeated locations, including $4.369755 billion tagged statewide, excluded from county figures. New budget authority totals $8.459039 billion.",
              update_cadence="At enactment"), measures, figures)


def map_rows(report, dimensions):
    return report.rows(dict(f="CapitalProjectsCountyView", c="Titles_County"), dimensions, ["NewApprop"],
                       {"f.Biennium": [PERIOD], "f.SessionType": ["S1"], "f.VersionCode": ["ENACTED3"]})


if __name__ == "__main__":
    main()
