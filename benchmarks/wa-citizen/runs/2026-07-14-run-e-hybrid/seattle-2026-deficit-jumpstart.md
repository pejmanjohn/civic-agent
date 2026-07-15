---
case: seattle-2026-deficit-jumpstart
surface: repo-skills+lane2
answer_mode: partial
session: fresh
---

**Answer mode: `partial`** — the JumpStart allocation numbers are exact from an accepted source; the deficit-closure mechanism and "what happened" attribution require live official web context (labeled below), not yet validated by Civic Agent.

**Conclusion:** Seattle closed its projected General Fund shortfall for 2025–2026 mostly by redirecting JumpStart payroll expense tax money into the General Fund — the accepted budget data shows the JumpStart fund's appropriations jumping to $517M in 2025, with the single largest slice ($300M) routed through Finance General (the city's transfer/pass-through department) rather than to the tax's original earmarked programs. Whether that counts as a "diversion" is a policy judgment: the Council formally changed the law in November 2024 to make it legal.

**Numbers** (accepted source: Seattle operating budget, approved amounts):
- Payroll Expense Tax fund (14500) appropriations by year: 2022 $234M → 2023 $319M → 2024 $309M → **2025 $517M** → 2026 $427M
- FY2025 JumpStart fund, top departments: Finance General **$300.4M** (of which $296.9M is "Appropriation to Special Funds" — i.e., transfers out, not program spending), Office of Housing $132.8M, Planning & Community Development $23.3M, Economic Development $19.9M, Education & Early Learning $13.9M, Sustainability & Environment $12.0M
- FY2026: Finance General $211.2M, Office of Housing $142.5M
- Citywide approved operating totals: 2025 $7.00B, 2026 $7.31B

**How to read this:** These are approved budget appropriations at the fund → department → program grain, not actual spending. Housing still gets the largest *program* share of JumpStart money, but the largest single destination in 2025 is a transfer line — that is the deficit-closing move visible in the data. Also note: "the deficit number" depends on modeling choices (forecast vintage, fund scope, maintenance- vs policy-level growth); official documents cite $251M, $250M, and $268M for the same gap depending on when and how it was measured.

**Context (live official web — not validated by Civic Agent):**
- The 2024 Adopted Budget projected a **$251M (~15%) General Fund deficit for 2025**; the Mayor's 2025–2026 proposal closed it partly with **~$287M of payroll tax support to the General Fund**, ~$233M to original JumpStart categories, and ~$43M to a new reserve ([2025–2026 Proposed Budget Summary, seattle.gov](https://www.seattle.gov/documents/departments/financedepartment/2526proposedbudget/2526_proposedbudgetsummary.pdf), accessed 2026-07-14).
- Council adopted the budget 8–1, describing it as using "Payroll Expense Tax revenue in the JumpStart Fund to offset" a **$268M operating deficit** while minimizing layoffs ([Council blog, 2024-11-21](https://council.seattle.gov/2024/11/21/council-adopts-strong-public-safety-budget-with-historic-housing-investments-and-additional-accountability-measures/), accessed 2026-07-14).
- The legal change: **CB 120912, passed as Ordinance 127155 (signed 2024-11-26)**, converted JumpStart's rigid percentage allocations (62% housing, 9% equitable development, 15% economic development, 9% Green New Deal) into guidance, allowed proceeds to support General Fund services, eliminated the Payroll Expense Tax Oversight Committee, and created a 10% revenue stabilization reserve ([seattle.legistar.com CB 120912](https://seattle.legistar.com/LegislationDetail.aspx?ID=7017525&GUID=7330A153-6D2C-4004-B4F4-6C85457F86A3), accessed 2026-07-14). Smaller "temporary flexibility" transfers had already occurred in 2023–2024 under Ordinance 126719.

Do not combine the lane-2 figures ($287M, $268M) arithmetically with the accepted-source figures ($296.9M transfer line) — they come from different frames and are shown side by side only.

**Trace:**
- **Source card:** `seattle.operating_budget` (City of Seattle Operating Budget, Socrata `8u2j-imqx`)
- **URL:** https://data.seattle.gov/resource/8u2j-imqx.json (OpenBudget: https://openbudget.seattle.gov/#!/year/2026/operating/0/department)
- **Boundary:** FY2018–FY2026 approved budget; annual static publication, queried live 2026-07-14
- **Grain/measure:** fund → fiscal_year → department → program; sum(`approved_amount`)
- **Filters:** `fund = "14500 - Payroll Expense Tax"`, grouped by year and department; citywide totals for 2024–2026
- **Checks:** FY2026 citywide total returned $7,311,905,121.57 — exact match to the skill's validation value; JumpStart fund = 642 rows across all years
- **Caveats:** approved appropriations, not actual receipts or spending; "Appropriation to Special Funds" is an accounting transfer line — the budget table cannot itself attribute intent ("diverted, by whom"); that attribution comes only from the labeled lane-2 ordinance context above. Department/program structures change across years.
- **Lane-2 citations (listed separately, official domains only):** seattle.gov 2025–2026 Proposed Budget Summary; council.seattle.gov adoption blog (2024-11-21); seattle.legistar.com CB 120912 / Ord. 127155 — all accessed 2026-07-14.

Natural next question: how much JumpStart money went to housing each year since 2021, versus the transfer line?
