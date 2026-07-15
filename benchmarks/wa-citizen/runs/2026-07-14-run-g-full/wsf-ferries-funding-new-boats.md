---
case: wsf-ferries-funding-new-boats
surface: plugin
answer_mode: partial
session: fresh
---

Conclusion:

The state has appropriated about $1.94 billion to Washington State Ferries for the current 2025-27 budget (as revised April 1, 2026, including the 2026 supplemental): $776.1 million for Marine (ferry) operations plus $1.166 billion for the WSF capital program. That is roughly 11% of the $17.95 billion total transportation budget. And yes, the new hybrid-electric boats are a named, funded line in the enacted plan: "Hybrid Electric Vessel Construction" carries a $1.269 billion multi-biennium plan total — the second-largest ferries capital project — with a further $500 million "Clean Fuel Ferry Reserve" and $288 million for terminal electrification behind it.

Two honest limits. First, these are enacted appropriations (budget authority), not dollars actually spent — no accepted source here isolates actual ferries-program spending, and appropriations can never prove the boats will be delivered on time. Second, the triangle-route cancellations you're experiencing are a service-reliability question this budget data cannot answer; WSDOT/WSF's own service and vessel-status reporting is the official path for that.

Numbers:

2025-27 transportation budget, enacted as revised 4/1/2026 (includes the 2026 supplemental); dollars converted from published thousands:

| Item | 2025-27 appropriation |
|---|---|
| Total transportation budget | $17,948,487,000 |
| — Operating share | $6,732,571,000 |
| — Capital share | $11,215,916,000 |
| WSF Marine operating (program X00) | $776,088,000 |
| WSF capital (program W0C) | $1,166,000,000 |
| **Ferries combined (operating + capital)** | **$1,942,088,000 (~10.8% of total)** |

Named ferries capital projects — these are MULTI-BIENNIUM LEAP plan totals (whole-project cost across biennia, version Enacted 05-20-2025), NOT 2025-27 appropriations:

| Ferries project (top 5 of 15) | Plan total |
|---|---|
| Vessel Preservation | $1,979,634,000 |
| **Hybrid Electric Vessel Construction** | **$1,268,921,000** |
| Terminal Preservation | $787,588,000 |
| Clean Fuel Ferry Reserve | $500,000,000 |
| Terminal Electrification MAW | $288,099,000 |

The entire WSF capital Program W plan totals $6.119 billion across biennia — about 5.25x the $1.166 billion appropriated for 2025-27, which is why plan totals and biennial appropriations must never be mixed in one figure.

How to read this:

- "Actually spending" vs. what this source measures: these are enacted appropriations — what the Legislature authorized — not actual outlays. The accepted Washington checkbook source only reaches WSDOT as a whole agency, not the ferries program, so a ferries-specific actual-spending figure is not claimable from accepted sources. The appropriation is the closest official answer, and it is labeled as such.
- "Really funded" has two parts. Funded on paper: yes — hybrid-electric vessel construction is a named project in the enacted plan with a $1.269B plan total, and the 2025-27 budget appropriates $1.166B to the WSF capital program that carries it. But the project-level 2025-27 slice is not in this snapshot, and appropriations say nothing about shipyard contracts, construction progress, or delivery dates. Whether boats arrive is a delivery question the budget cannot settle.
- The two models disagree on purpose: the summary model's ENACTED version is overwritten in place by supplementals (this snapshot is the 4/1/2026 revision), while the projects model retains the original Enacted (05-20-2025) version. Ferries appropriation figures here are supplemental-revised; project plan totals are original-enacted.
- Triangle-route cancellations (Fauntleroy/Vashon/Southworth): no accepted source covers sailing cancellations, vessel availability, or crewing. Official path: WSDOT's Washington State Ferries pages (service alerts, vessel watch, and WSF performance reports) at https://wsdot.wa.gov/travel/washington-state-ferries.

Trace:

- **Source card:** `washington.transportation_budget` (checked-in snapshot, verified live 2026-07-14; snapshot extracted 2026-07-15)
- **Public sources:** https://fiscal.wa.gov/statebudgets/Transportationsummarycomparisonsupp.aspx (summary dashboard) · https://fiscal.wa.gov/Search/TransportationProjectsDataSearch.aspx (projects search) · https://fiscal.wa.gov/statebudgets/transportationbudgetmain (landing)
- **Snapshot files:** `jurisdictions/washington/data/transportation-budget/agency-program-rollup.jsonl`, `projects-top15.jsonl`, `summary.json` (hosted: https://raw.githubusercontent.com/pejmanjohn/civic-agent/main/jurisdictions/washington/data/transportation-budget/summary.json)
- **Data-through:** 2025-27 biennium, enacted as revised 4/1/2026 (2026 supplemental included); summary-model CreateDate 2026-04-01 recorded as the revision tell; projects model retains version 25ENACTD (Enacted 05-20-2025)
- **Grain:** biennium x version x agency-program (rollup); project (top-15 per category, projects model)
- **Measure:** `amount_thousands` (all published amounts in thousands of dollars; converted to dollars above)
- **Filters/query logic:** rollup — filter `program_code in ("X00","W0C")`, `budget_version_code = "ENACTED"`, biennium 2025-27; projects — filter `category = "ferries"`, program code W, sort by rank; shares computed against `total_budgeted_2025_27_thousands = 17,948,487`
- **Checks:** 12/12 builder checks passed, including `operating_plus_capital_equals_total_budgeted` (6,732,571 + 11,215,916 = 17,948,487 exact), `ferries_marine_operating_x00_within_0p1pct` (776,088), `ferries_capital_w0c_within_0p1pct` (1,166,000), and `projects_ferries_plan_total_dwarfs_biennial` (Program W plan 6,118,703 vs W0C 1,166,000)
- **Caveats:** enacted appropriations, never actual spending, delivery, ridership, or service levels; project amounts are multi-biennium plan totals under the original-enacted version, never 2025-27 appropriations, and the two models' amounts are never mixed in arithmetic; program codes differ per model (W vs W0C); triangle-route cancellation data is outside all accepted sources — official path is WSDOT/WSF service reporting
