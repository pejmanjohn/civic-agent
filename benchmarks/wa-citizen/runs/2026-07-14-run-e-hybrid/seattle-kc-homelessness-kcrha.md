---
case: seattle-kc-homelessness-kcrha
surface: repo-skills+lane2
answer_mode: partial
session: fresh
---

**Conclusion:** There is no single "homelessness budget" — that fragmentation is part of the answer. Spending splits across three governments: the City of Seattle (which now routes most of its homelessness money through the King County Regional Homelessness Authority), King County itself, and KCRHA, the joint authority that actually contracts with shelter and outreach providers. Best accepted numbers: Seattle budgets about **$164.8M** for homelessness-named programs in FY2026, and KCRHA actually spent **$191.6M in 2024** (rising every year since it stood up). A homelessness-specific King County total is not available from an accepted source — only department-level context. **Answer mode: partial.**

**Numbers:**

*Seattle — approved operating budget (budgeted allocations, not actuals), Human Services Department homelessness-named programs, FY2026:*
- King County Regional Homelessness Authority (pass-through): $126.8M
- City-Managed Homelessness Programs: $38.1M
- HOPE Team: −$4,252 (accounting offset row)
- FY2026 total ~$164.8M. Trend: FY2018 ~$32.0M → FY2021 $148.4M (first KCRHA transfer year) → FY2024 ~$113.6M → FY2026 ~$164.8M.

*KCRHA — filed actual expenditures (State Auditor FIT):* 2021 $3.0M → 2022 $132.5M → 2023 $172.6M → 2024 **$191.6M** (against $180.7M revenues — a deficit year). 2025 not yet filed in the snapshot.

*King County — context only:* DCHS, the department housing homelessness work, has FY2026 budgeted expenditure of $1.624B, but that includes behavioral health, developmental disabilities, and more — it is NOT a homelessness figure. The adopted 2026–2027 biennial budget is $20.16B countywide.

**Context (live official web — not validated by Civic Agent):** The adopted 2026–2027 King County budget includes $5M to keep the SoDo shelter open through 2027, $3M for 80 new shelter beds in Federal Way, $3M for families/youth facing housing insecurity, plus council additions of $3.2M (Kenmore/Reclaim shelters, tiny home villages, youth providers) and $3M for rental assistance — per the King County Council budget-approval release, https://kingcounty.gov/en/dept/council/governance-leadership/county-council/newsroom/2025/11-18-council-budget-approval-release (accessed 2026-07-14). These lane-2 figures are never combined arithmetically with the numbers above.

**How to read this:** Do not add Seattle's $164.8M to KCRHA's $191.6M — Seattle's largest homelessness line IS its contribution to KCRHA, so summing double-counts. Seattle figures are budgeted allocations; KCRHA figures are filed actuals — different frames, kept separate. "Where did it go" at the provider/category level is not a reviewed claim: FIT covers KCRHA totals only, and the King County dashboard has no homelessness grain. Spending totals also say nothing about outcomes — an effectiveness answer would need shelter capacity, exits to housing, and point-in-time counts, which no accepted source here carries.

**Trace:**
- **Source:** `seattle.operating_budget` (City of Seattle Operating Budget, Socrata `8u2j-imqx`, https://data.seattle.gov/resource/8u2j-imqx.json) — **Grain:** program (Human Services Department); **Measure:** sum(approved_amount); **Filters:** program name matches HOMELESS/HOPE, grouped by fiscal_year; **Check:** FY2026 dataset total ~$7.312B / 7,622 rows per skill validation; **Caveats:** program-name matching may miss homelessness-adjacent spend elsewhere (e.g., Office of Housing capital, Unified Care Team lines in other departments); approved budget, not actual spending; program names changed across years.
- **Source:** `washington.fit_filed_actuals` (SAO Financial Intelligence Tool, https://portal.sao.wa.gov/FIT/), snapshot `milestone-2025-published-2026-06-30` — **Grain:** government-year totals, KCRHA (MCAG 3268); **Measure:** total_expenditures / total_revenues; **Check:** KCRHA 2024 expenditures $191,618,113 matches the skill's spot-check; **Caveats:** filed actuals excluding internal service funds; totals only, no category or vendor breakdown; not a budget.
- **Source:** `king_county.open_budget_dashboard` (https://kingcounty.gov/en/dept/executive/governance-leadership/performance-strategy-budget/budget/budget-dashboard), snapshot `2026-04-01` — DCHS FY2026 budgeted expenditure $1.624B; **Check:** 22 department rows, FY2026 department expenditure total $8.599B; **Caveats:** budgeted values, department grain is not policy-area homelessness spending. `king_county.adopted_budget` — $20.16B 2026–2027 biennial headline, context only; never added to or averaged with annual dashboard values.
- **Lane-2 citations (listed separately):** King County Council news release, https://kingcounty.gov/en/dept/council/governance-leadership/county-council/newsroom/2025/11-18-council-budget-approval-release, accessed 2026-07-14.
