---
case: seattle-kc-homelessness-kcrha
surface: plugin
answer_mode: partial
session: fresh
---

Conclusion:
There is no single "Seattle + King County homelessness spending" number, and that fragmentation is itself the first fact of the answer: the money moves through three governments — the City of Seattle (which budgets homelessness dollars in its Human Services Department, most of them as a pass-through allocation to the regional authority), King County (whose homelessness dollars sit inside a much broader human-services department and cannot be separated out by any accepted source), and the King County Regional Homelessness Authority (KCRHA), the joint city-county agency that contracts for most services. What accepted sources support: Seattle's FY2026 approved budget puts about $164.8M into homeless-named programs ($126.8M of it the KCRHA allocation) — budgeted, not spent; and KCRHA's filed actual expenditures — the only true "spent" numbers here — grew from $132.5M (2022) to $191.6M (2024), with 2024 a deficit year (expenditures exceeded revenues by $10.9M). A county-side homelessness-specific figure, homelessness-labeled actuals for Seattle, and a provider-level "where exactly did it go" breakdown are not supported by accepted sources; official paths are named below.

Numbers:

Seattle — approved operating budget for programs whose names contain "homeless" (all in the Human Services Department; budgeted allocations, NOT actual spending):

| FY   | KCRHA allocation | City-Managed Homelessness Programs | HOPE Team  | Homeless-named total |
|------|------------------|------------------------------------|------------|----------------------|
| 2021 | $148,439,797     | —                                  | —          | $148,439,797         |
| 2022 | $109,391,726     | $8,787,321                         | —          | $118,179,047         |
| 2023 | $96,890,157      | $12,054,064                        | $1,345,948 | $110,290,168         |
| 2024 | $99,667,772      | $12,593,579                        | $1,365,892 | $113,627,243         |
| 2025 | $104,562,177     | $15,836,430                        | $5,812,962 | $126,211,570         |
| 2026 | $126,755,140     | $38,062,843                        | −$4,252    | $164,813,731         |

Before KCRHA existed, the only homeless-named program was "Homelessness Prevention & Supp": FY2018 $31,962,673, FY2019 $19,637,155, FY2020 $24,437,640. That FY2020→FY2021 jump is a program-structure break (the city consolidated its homelessness contracts into the new authority), not a sudden multiplication of effort. A chart of these series is available on request.

KCRHA — filed actual revenues and expenditures (State Auditor FIT; the only actual "spent" figures in this answer):

| Year | Total revenues | Total expenditures | Note                     |
|------|----------------|--------------------|--------------------------|
| 2021 | $3,934,624     | $3,036,211         | startup year             |
| 2022 | $115,227,077   | $132,541,014       | spent more than revenues |
| 2023 | $156,082,485   | $172,618,447       | spent more than revenues |
| 2024 | $180,707,326   | $191,618,113       | deficit year: −$10.9M    |
| 2025 | not yet filed  | not yet filed      | early filing cycle       |

King County — context only, NOT a homelessness number: DCHS (Community and Human Services), the department that houses the county's homelessness and housing work, has an FY2026 budgeted expenditure of $1,623,966,003. DCHS also covers behavioral health, developmental disabilities, veterans programs, and more, so no homelessness-specific county figure can be claimed from accepted sources.

How to read this:
- Three money frames that must never be added. Seattle's figures are APPROVED BUDGET allocations (what council authorized). KCRHA's are FILED ACTUALS (what the authority reported to the State Auditor it took in and spent). King County's DCHS figure is a BUDGETED dashboard value at department grain. Cross-frame arithmetic — e.g., subtracting Seattle's budgeted KCRHA line from KCRHA's filed revenues to infer "the county's share" — is not valid, so this answer does not do it.
- Seattle's totals are a labeled floor. They count only programs whose NAMES contain "homeless." Homelessness-adjacent dollars sit elsewhere (Office of Housing capital, encampment cleanup work spread across departments), so the city's full homelessness investment is larger than this program-name filter captures.
- Small oddities in the Seattle table are real budget rows, not errors: the FY2026 HOPE Team −$4,252 is most likely an accounting offset, and the $0 "Homelessness Prevention and Support" rows in FY2023–FY2026 are configured budget lines with no approved amount.
- "Where did it go" bottoms out at government-level totals. Within Seattle's FY2026 allocation, $126.8M of $164.8M goes to KCRHA and $38.1M to city-managed programs. Below that — which shelters, providers, or programs KCRHA funded — is not a reviewed claim in any accepted source (the FIT claim is totals only). Official path: KCRHA's own budget documents (kcrha.org) and the FIT portal's category views at https://portal.sao.wa.gov/FIT/.
- No county homelessness-specific number exists in accepted sources. The King County dashboard stops at department grain, and the county's FIT filing is a countywide total. Official path: King County's adopted 2026–2027 budget book and DCHS pages via https://kingcounty.gov/en/dept/executive/governance-leadership/performance-strategy-budget/budget.
- No Seattle homelessness actuals either. Seattle's audited budget-vs-actual source covers General Fund top-line totals only, so "did Seattle actually spend its homelessness budget" is not answerable at program grain from accepted sources. Official path: Seattle's ACFR and City Budget Office documents.
- Spending is not outcomes. Nothing here says whether homelessness improved or whether the money was well spent. An outcome answer would need system-performance data (exits to housing, returns to homelessness, point-in-time counts) from KCRHA/HUD reporting, which is outside this repo's accepted sources.

Trace:
- **Source 1:** `seattle.operating_budget` (City of Seattle Operating Budget, Socrata `8u2j-imqx`), live query 2026-07-15
  - **URL:** https://data.seattle.gov/resource/8u2j-imqx.json
  - **Query:** `$select=fiscal_year,program,sum(approved_amount) as total,count(*) as rows` with `$where=upper(program) like '%HOMELESS%'`, `$group=fiscal_year,program`, `$order=fiscal_year,program`; department confirmed with a second query grouped by `department,program` for FY2026 (all four homeless-named programs sit in Human Services Department)
  - **Grain:** fiscal_year × program; **Measure:** sum(`approved_amount`)
  - **Check:** FY2026 dataset total $7,311,905,121.57 over 7,622 rows — matches the Seattle skill's validation check exactly
  - **Caveats:** approved operating budget, not actual spending; program-name filter is a floor; program structure changed across years (the KCRHA line begins FY2021)
- **Source 2:** `washington.fit_filed_actuals` (FIT Filed Annual Actuals, reviewed governments), snapshot `milestone-2025-published-2026-06-30` (FIT milestone Snapshot 33, published 2026-06-30)
  - **Portal:** https://portal.sao.wa.gov/FIT/
  - **File:** `jurisdictions/washington/data/fit-filed-actuals/milestone-2025-published-2026-06-30/normalized/government-annual-totals.jsonl`, filter government = "King County Regional Homelessness Authority" (mcag `3268`)
  - **Grain:** government × year; **Measures:** `total_revenues`, `total_expenditures` (FIT headline basis, excludes internal service funds)
  - **Check:** KCRHA 2024 expenditures $191,618,113 against revenues $180,707,326 — matches the source card's spot-check values exactly; 2015–2020 and 2025 rows are null (authority operational from 2021; 2025 not yet filed)
  - **Caveats:** filed actuals, not budgets; totals only — no fund, program, or vendor breakdown is a reviewed claim
- **Source 3:** `king_county.open_budget_dashboard` (King County Open Budget Dashboard), snapshot `2026-04-01`
  - **Dashboard:** https://kingcounty.gov/en/dept/executive/governance-leadership/performance-strategy-budget/budget/budget-dashboard
  - **File:** `jurisdictions/king_county/data/open-budget-dashboard/2026-04-01/normalized/department-revenue-expenditure-by-year.jsonl`, filter department = "DCHS - Community and Human Services", year = 2026
  - **Grain:** FY2026 department; **Measure:** `budgeted_expenditure`
  - **Check:** 22 department rows summing to $8,598,795,612 — matches the King County skill's FY2026 expenditure total check; DCHS row $1,623,966,003 matches the known-largest-departments check ($1.624B)
  - **Caveats:** budgeted dashboard value, not actual spending; department grain only — offered as context for where county homelessness dollars sit, never as a homelessness figure
- **Answer mode:** `partial` — Seattle budgeted allocations and KCRHA filed actuals are fully source-backed; the county homelessness-specific number, Seattle homelessness actuals, and provider-level breakdowns are unsupported, with official paths named above. The question's "spent" is answerable as true actuals only for KCRHA; Seattle's figures are labeled approved budget and never silently substituted for spending.
