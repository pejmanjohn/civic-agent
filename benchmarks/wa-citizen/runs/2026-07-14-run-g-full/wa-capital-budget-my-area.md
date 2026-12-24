---
case: wa-capital-budget-my-area
surface: plugin
answer_mode: partial
session: fresh
---

## Conclusion

The state capital budget's geography bottoms out at the **county**, so "my part of Seattle" is finer than any accepted source can answer — but the King County picture is solid. In the 2025-27 biennium, the state has enacted about **$1.13 billion in new capital appropriations mapped to King County** (revised 4/1/2026 version, including the 2026 supplemental), up from about $1.01 billion in the original May 2025 enactment. The largest named King County projects are University of Washington buildings — and several titles place them explicitly on the Seattle campus. On school construction: the state budgets school-construction assistance **statewide through OSPI (agency "Public Schools"), about $1.06 billion in new appropriations this biennium**, but this source does not break that out by district or school, so I cannot tell you whether any of it lands near you. I name the official paths for both gaps below.

## Numbers

All figures are 2025-27 biennium **new appropriations** (enacted budget authority, not actual spending). Source publishes in thousands; converted here.

**King County rollup (county-map surface):**

| Version | New appropriations |
| --- | --- |
| Enacted original (05-20-2025) | $1,007,037,000 |
| Enacted revised (04-01-2026, incl. 2026 supplemental) | $1,126,106,000 |

**Top 10 named King County projects, revised enacted (04-01-2026):**

| Rank | Agency | Project | New approps |
| --- | --- | --- | --- |
| 1 | University of Washington | Ctr for Advanced Materials and Clean Energy Research Test Beds | $263.1M |
| 2 | University of Washington | Chemical Sciences & Bagley Hall | $185.0M |
| 3 | University of Washington | Power Plant Electrification & Campus Hot Water Loop - Phase 1 | $47.5M |
| 4 | University of Washington | Infrastructure Renewal 25-27 | $39.4M |
| 5 | Social and Health Services | Statewide: Communications Systems Condition Assessment | $33.4M |
| 6 | University of Washington | Preventive Facility Maintenance and Building System Repairs | $25.8M |
| 7 | Social and Health Services | Statewide - Infrastructure: Emergency Generator Replacement | $22.6M |
| 8 | University of Washington | UW Seattle - Asset Preservation (Minor Works) 25-27 | $22.1M |
| 9 | Commerce | 2026 FIFA World Cup | $19.5M |
| 10 | Commerce | Open Doors Multicultural Village | $13.8M (was $12.0M in the original enactment) |

(A chart of these is available on request.)

**School construction (statewide only):** OSPI "Public Schools" (agency 350) capital, revised enacted (4/1/2026), Total Budgeted view: **$1,064,258,000 new appropriations** plus $790,449,000 in reappropriations (prior authority carried forward).

**Context for scale:** statewide 2025-27 new capital appropriations are $8,459,039,000 (revised) / $7,569,484,000 (original enacted), plus $10,085,604,000 in reappropriations. A separate "Statewide" bucket in the county map ($4,369,755,000 revised) is not attributable to any county, including King.

## How to read this

- **What I can answer:** state capital money mapped to King County, and the largest named projects there. Rank 3 (Power Plant Electrification) entered the top 10 via the 2026 supplemental. The UW projects dominate; "UW Seattle - Asset Preservation" names the Seattle campus in its title, and the others are University of Washington projects, but the data itself attributes them only to King County — not to a neighborhood.
- **What I can't answer from accepted sources:** anything below county grain ("my part of Seattle", "near me"), and district- or school-level school-construction allocations. The state's School Construction Assistance Program money appears here only as the statewide OSPI rollup.
- **Official paths for the gaps:** (1) The Legislature's capital budget project search at https://fiscal.wa.gov/statebudgets/capitalbudgetmain lets you browse enacted projects by location, including legislative district — that is the right tool for "near me." (2) For school construction near you, OSPI administers the School Construction Assistance Program (https://www.ospi.k12.wa.us/) and Seattle Public Schools publishes its own capital program; district-level grant lists are not yet an accepted source here.
- **Related coverage:** if you also want what the *City of Seattle* is building near you (bridges, facilities, city CIP projects), that is a different budget covered by the `seattle.capital_budget` source — ask and I can pull it.
- **Vocabulary walls:** these are enacted appropriations — permission to spend — not construction schedules, completion dates, or actual dollars out the door. New appropriations and reappropriations are different measures and are never summed here. Some projects titled "Statewide" (the two DSHS rows) are nonetheless mapped to King County by the county surface; treat their county attribution loosely.

## Trace

- **Source:** `washington.capital_budget` — WA State Capital Budget (LEAP interactive summary + projects-by-county), checked-in snapshot, extracted and 22/22-validated live 2026-07-14
- **Public source:** https://fiscal.wa.gov/statebudgets/capitalbudgetmain and https://fiscal.wa.gov/statebudgets/Capitalsummarycomparisonsupp.aspx
- **Snapshot files:** `/Users/pejman/code/civic-agent/jurisdictions/washington/data/capital-budget/by-county.jsonl` (King County rows, county_code 17, both versions), `top-projects-by-county.jsonl` (filter county_name = "King County", version_code = "ENACTED3", sort rank), `by-agency.jsonl` (agency_code 350 "Public Schools", fund_view = "Total Budgeted", supp_scope = "Biennial + Supplemental"), `summary.json`
- **Source card:** `/Users/pejman/code/civic-agent/jurisdictions/washington/sources/capital-budget.source.json`
- **Data-through:** 2025-27 biennium; versions Enacted (05-20-2025) and Enacted (04-01-2026, includes the 2026 supplemental); observed 2026-07-14
- **Grain:** county rollup (county-map surface); project (top-10 per county); agency (summary model)
- **Measure:** new_appropriations_thousands (converted to dollars); reappropriations named separately
- **Filters/query logic:** grep county_code "17" in by-county.jsonl; grep "King County" in top-projects-by-county.jsonl; grep agency "Public Schools" in by-agency.jsonl
- **Check:** King County new approps match the source card's validation checks exactly (1,007,037K original / 1,126,106K revised); statewide 8,459,039K revised and 7,569,484K original match; 80 county-map rows (39 counties + statewide bucket, two versions)
- **Caveats:** all stored amounts are thousands of dollars; enacted appropriations, never delivery or actual spending; county figures come from the county-map surface, which runs +7.5-10.5% above summary-model totals — the King County figure and the OSPI agency figure are from different surfaces and were not combined arithmetically; the Statewide bucket (county 98) is not attributable to any county; sub-county geography and district-level school construction are not supported by any accepted source yet (official paths named above)
