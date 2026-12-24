"""Revised transportation budget. The prior versions report already includes supplemental changes."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from state_operating_budget.fiscal import Budget, NOTES, PUBLISHER, check, figure, measure, parallel, save

ID = "state_transportation_budget"
PERIOD = "2025-27"
# Legislative Budget Notes T-9 and T-10. The public model supplies program codes only.
WSDOT = {
    "B00": "Toll operations and maintenance", "C00": "Information technology",
    "D00": "Facilities operations", "D0C": "Facilities construction",
    "E00": "Transportation equipment fund", "F00": "Aviation",
    "H00": "Program delivery management and support", "I0C": "Highway improvements",
    "K00": "Public and private partnerships", "M00": "Highway maintenance",
    "P0C": "Highway preservation", "Q00": "Traffic operations",
    "Q0C": "Traffic operations capital projects", "S00": "Transportation management",
    "T00": "Planning, data and research", "U00": "Charges from other agencies",
    "V00": "Public transportation operations", "V0C": "Public transportation capital projects",
    "W0C": "Ferry capital projects", "X00": "Ferry operations", "Y00": "Rail operations",
    "Y0C": "Rail capital projects", "Z00": "Local programs operations", "Z0C": "Local capital projects",
}


def main():
    budget = Budget("Transportationsummarygraphicprior", "BudTranSummaryBudgetVersionsPrior")
    tables = dict(f="Transpo_Funding", v="Operating_VersionInfo")
    where = {"f.Biennium": [PERIOD], "v.Title35": ["Enacted"], "v.SessionType": ["S1"]}
    total, split, programs, titles = parallel(
        lambda: budget.rows(tables, ["v.Verttl", "f.TOTB"], ["Amount"], where),
        lambda: budget.rows(tables, ["f.CapitalFlag"], ["Amount"], where),
        lambda: budget.rows(tables, ["f.Agency", "f.Program", "f.CapitalFlag"], ["Amount"], where),
        lambda: budget.rows({"a": "Titles_Agency"}, ["a.Agency", "a.Title50"], filters={"a.Biennium": [PERIOD]}))
    check("version and total", total, [("Enacted - 4/1/2026", "Total Budgeted", 16778349)])
    check("operating and capital", sorted(split), [(0, 6545565), (1, 10232784)])
    check("program count", len(programs), 56)
    check("DOT program codes", {p for a, p, _, _ in programs if a == "405"}, set(WSDOT))
    agencies = dict(titles)
    agencies["020"] = "Legislative Evaluation and Accountability Program Committee"
    figures = [figure("transportation_budget", PERIOD, total[0][-1] * 1000)]
    for agency, program, capital, amount in programs:
        label = agencies[agency]
        if agency == "405":
            label = "WSDOT " + WSDOT[program][0].lower() + WSDOT[program][1:]
        elif agency == "010":
            label += f" (section {program})"
        elif program:
            label += " (capital)" if capital else " (operations)"
        figures.append(figure("transportation_budget", PERIOD, amount * 1000, label))
    for flag, amount in split:
        check("program sum", sum(v for _, _, c, v in programs if c == flag), amount)
        figures.append(figure("transportation_by_type", PERIOD, amount * 1000, "Capital" if flag else "Operations"))
    check("total dollars", sum(r["value"] for r in figures[1:] if r["measure_id"] == "transportation_budget"), 16778349000)
    measures = [
        measure(ID, "transportation_budget", "Transportation budget by program",
                "All budgeted funds. WSDOT is the Department of Transportation. Other entries show agencies, split by operations and capital where available. Includes debt service."),
        measure(ID, "transportation_by_type", "Transportation operations and capital",
                "The same transportation budget divided between operations and capital projects. Includes budgeted funds outside legislative appropriations."),
    ]
    save(dict(id=ID, title="Washington transportation budget", publisher=PUBLISHER,
              url=budget.url, checks_url=NOTES, data_through="2026-04-01",
              covers="2025-27 including the 2026 supplemental. Total budgeted funds, including nonappropriated funds.",
              leaves_out="No actual spending or future years in long-term project plans. The supplemental change is already included.",
              update_cadence="At enactment"), measures, figures)


if __name__ == "__main__":
    main()
