---
case: wa-capital-budget-my-area
surface: plugin
answer_mode: partial
session: fresh
---

Conclusion:
Yes — the 2025-27 Washington state capital budget puts real money into King County: about **$1.13 billion** in new appropriations under the current enacted version (Enacted 4/1/2026, which includes the 2026 supplemental), up from about $1.01 billion in the original May 2025 enactment. But I have to be straight about the geography: the accepted state source attributes projects to **counties**, not neighborhoods, so "my part of Seattle" is finer than this data can go. What I can say: the largest named state capital projects in King County are concentrated at the **University of Washington's Seattle campus** (the top project list is dominated by UW buildings, and one line is explicitly titled "UW Seattle"). On school construction: the state budgets school-construction money statewide through the Public Schools agency — roughly **$1.06 billion** in new appropriations for 2025-27 — but which districts and school buildings get those grants is not in this snapshot, so I can't confirm a project "near you"; I name the official drill-down path below. This is a **partial** answer: the county-level facts and named projects are source-backed; the neighborhood-level and district-level pieces need the official project search.

Numbers:
All amounts are 2025-27 biennial **enacted new appropriations** (budget authority, not spending), published in thousands and converted here to full dollars.

Statewide and King County (version: Enacted 4/1/2026, includes the 2026 supplemental, unless noted):

| Figure | Amount |
|---|---|
| Statewide new appropriations (summary model, revised) | $8,459,039K = ~$8.46 billion |
| Statewide reappropriations (summary model, revised) | $10,085,604K = ~$10.09 billion |
| Statewide new appropriations (original enacted 5/20/2025) | $7,569,484K = ~$7.57 billion |
| King County new appropriations (county-map surface, revised) | $1,126,106K = ~$1.13 billion |
| King County new appropriations (county-map surface, original) | $1,007,037K = ~$1.01 billion |
| "Statewide" bucket — money not attributable to any county (revised) | $4,369,755K = ~$4.37 billion |
| Public Schools (agency 350) new appropriations, statewide, Total Budgeted (revised) | $1,064,258K = ~$1.06 billion |
| Public Schools (agency 350) reappropriations, statewide, Total Budgeted (revised) | $790,449K = ~$0.79 billion |

Top 10 named state capital projects in King County (Enacted 4/1/2026):

| Rank | Project | Agency | New approps |
|---|---|---|---|
| 1 | Ctr for Advanced Materials and Clean Energy Research Test Beds | University of Washington | $263,100K = ~$263.1M |
| 2 | Chemical Sciences & Bagley Hall | University of Washington | $185,000K = ~$185.0M |
| 3 | Power Plant Electrification & Campus Hot Water Loop - Phase 1 | University of Washington | $47,500K = ~$47.5M |
| 4 | Infrastructure Renewal 25-27 | University of Washington | $39,350K = ~$39.4M |
| 5 | Statewide: Communications Systems Condition Assessment | Social and Health Services | $33,426K = ~$33.4M |
| 6 | Preventive Facility Maintenance and Building System Repairs | University of Washington | $25,825K = ~$25.8M |
| 7 | Statewide - Infrastructure: Emergency Generator Replacement | Social and Health Services | $22,611K = ~$22.6M |
| 8 | UW Seattle - Asset Preservation (Minor Works) 25-27 | University of Washington | $22,080K = ~$22.1M |
| 9 | 2026 FIFA World Cup | Commerce | $19,500K = ~$19.5M |
| 10 | Open Doors Multicultural Village | Commerce | $13,800K = ~$13.8M |

A chart of these is available on request.

How to read this:
- **These are enacted appropriations — permission to spend — not construction status.** This source cannot tell you whether shovels are in the ground or a project finished; it tells you what the Legislature funded.
- **County is the floor of the geography.** The county figures come from the state's projects-by-county map surface, which runs 7.5-10.5% above the summary-model totals (the residual sits in State/Federal appropriation types), so never add the ~$1.13B King County figure to or subtract it from the ~$8.46B statewide figure. Also note the two DSHS lines above carry "Statewide" in their titles even though the map surface assigns them to King County — treat their King County placement cautiously.
- **~$4.37 billion is in a "Statewide" bucket** assigned to no county — grant pools and programs that can land anywhere, including near you. The county number understates what may ultimately reach King County.
- **School construction:** the state's school-construction money (the Public Schools agency line, which funds state assistance grants to districts) is appropriated statewide; district-by-district and building-by-building allocation is not a claim this snapshot supports. Seattle Public Schools' own construction program (BEX/BTA capital levies) is district money, separate from the state capital budget entirely.
- **To find projects at your address:** use the official capital budget project search and county/city map at `https://fiscal.wa.gov/statebudgets/capitalbudgetmain` (you can drill from King County to city-level project lists), and for school construction assistance, OSPI's School Construction Assistance Program pages at `https://www.k12.wa.us`. If you're also curious what the **City of Seattle** (as opposed to the state) is building in your neighborhood, that's a separate covered source (`seattle.capital_budget`) — ask and I can pull it.

Trace:
- Source: SOURCE CARD `washington.capital_budget` — WA State Capital Budget (LEAP interactive summary + projects-by-county), Power BI replay snapshot
- Public source: https://fiscal.wa.gov/statebudgets/Capitalsummarycomparisonsupp.aspx and https://fiscal.wa.gov/statebudgets/capitalbudgetmain
- Snapshot: `jurisdictions/washington/data/capital-budget/` (by-county.jsonl, top-projects-by-county.jsonl, by-agency.jsonl, summary.json), extracted and validated live 2026-07-14; hosted copies at https://raw.githubusercontent.com/pejmanjohn/civic-agent/main/jurisdictions/washington/data/capital-budget/by-county.jsonl , https://raw.githubusercontent.com/pejmanjohn/civic-agent/main/jurisdictions/washington/data/capital-budget/top-projects-by-county.jsonl , https://raw.githubusercontent.com/pejmanjohn/civic-agent/main/jurisdictions/washington/data/capital-budget/summary.json
- Data-through: 2025-27 biennium; versions Enacted (05-20-2025, original) and Enacted (04-01-2026, includes 2026 supplemental)
- Grain: county rollup and top named projects per county (county-map surface); agency rollup statewide (summary model)
- Measure: new_appropriations (reappropriations quoted where labeled); stored in thousands of dollars, converted to full dollars above
- Filters/query logic: by-county.jsonl filtered to county_code = "17" (King County) both versions; top-projects-by-county.jsonl filtered to county_code = "17", version_id = "enacted_supplemental", sorted by rank; by-agency.jsonl filtered to agency_code = "350" (Public Schools), fund_view = "Total Budgeted", supp_scope = "Biennial + Supplemental"; statewide bucket from county_code = "98"
- Check: summary.json validation_checks 22/22 passed, including king_county_enacted_new_approp ($1,007,037K original), county_rollup_crossfoot and project_rows_crossfoot for county 17 in both versions; statewide checks new_approps $8,459,039K / reapprops $10,085,604K (revised) and $7,569,484K (original derived)
- Caveats: enacted appropriations, never delivery or actual spending; county-map surface runs +7.5-10.5% above summary-model totals — the two must never be mixed in arithmetic; the ~$4.37B statewide bucket is attributable to no county; sub-county ("my part of Seattle") and district-level school-construction allocations are not supported by this source — official paths named above; this is the STATE capital budget only, not Seattle's or King County's own capital programs
