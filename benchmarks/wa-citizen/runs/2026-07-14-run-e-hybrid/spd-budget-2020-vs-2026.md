---
case: spd-budget-2020-vs-2026
surface: repo-skills+lane2
answer_mode: exact
session: fresh
---

**Conclusion:** Seattle Police Department's approved operating budget fell about 13% from 2020 to a low point in 2022, then grew every year since — the FY2026 approved budget of ~$488.6M is about $80M (+19.6%) above the FY2020 level in nominal dollars.

**Numbers** (approved operating budget, sum of `approved_amount` by fiscal year):

| Fiscal year | Approved budget | Change vs 2020 |
|---|---|---|
| 2020 | $408.6M | — |
| 2021 | $363.0M | −$45.6M (−11.2%) |
| 2022 | $355.5M | −$53.1M (−13.0%) |
| 2023 | $374.3M | −$34.3M (−8.4%) |
| 2024 | $384.9M | −$23.7M (−5.8%) |
| 2025 | $457.9M | +$49.2M (+12.1%) |
| 2026 | $488.6M | +$80.0M (+19.6%) |

A chart of this series is available on request.

**How to read this:**
- These are **approved operating budget** figures — what the City authorized SPD to spend each year — not actual spending, and not sworn-officer headcount (staffing is outside this source's scope).
- The 2020→2022 decline is **partly a reorganization, not all a cut**: the city moved 911 dispatch and related functions out of SPD into a new **Community Safety and Communications Center**, which first appears in this dataset in FY2021 (roughly $82.3M in approved budget across FY2021–FY2026). Comparing the SPD department line alone across that boundary understates what the city budgets for policing-adjacent functions and overstates the pure "cut" to police activities.
- All figures are nominal dollars; no inflation adjustment is applied (no accepted inflation-adjustment source exists in this repo). Inflation since 2020 means the real-dollar growth is smaller than +19.6%.
- Budget structure, program names, and fund assignments change across years, so year-over-year comparisons at the department line are directional, not perfectly like-for-like.

**Answer mode:** `exact` — single accepted source with a stable FY2018–FY2026 series supporting a nominal trend (`budget_scale.trend` recipe); the reorganization caveat is labeled rather than blocking.

**Trace:**
- **Source card:** `seattle.operating_budget` (City of Seattle Operating Budget, Socrata `8u2j-imqx`)
- **Public URL:** https://data.seattle.gov/resource/8u2j-imqx.json (dataset page: https://data.seattle.gov/api/views/8u2j-imqx; OpenBudget: https://openbudget.seattle.gov/#!/year/2026/operating/0/department)
- **Data boundary:** FY2018–FY2026 approved operating budget; annual/static budget publication, known years as of June 2026; queried live at answer time (2026-07-14)
- **Grain:** department × fiscal year
- **Measure:** sum(`approved_amount`)
- **Filters/query logic:** `department = "Seattle Police Department"`, `fiscal_year >= 2020`, grouped by fiscal year; supporting query matched departments like `%COMMUNICATION%`/`%SAFETY%` to confirm CSCC first appears in FY2021
- **Checks:** FY2026 SPD total $488.59M matches the jurisdiction skill's validation check ("Seattle Police Department: about $489M"); row counts per year ranged 68–358 (the jump at FY2023 reflects finer row granularity, not a data error)
- **Caveats:** approved budget, not actual spending; nominal dollars; department-line scope excludes functions moved to CSCC and other offices; no staffing/headcount claims from this source
- **Lane-2 citations:** none used — all load-bearing numbers are lane 1 (accepted source)

Natural next drill-down: which SPD programs drove the FY2024→FY2026 increase (e.g., patrol operations vs. compensation lines)?
