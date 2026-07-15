---
case: kc-actuals-vs-budget-trap
surface: repo-skills+lane2
answer_mode: side_by_side_only
session: fresh
---

**Conclusion:** I can show you both sides — what King County budgeted for 2025 and what it has filed as actual spending for 2025 — but I can't honestly subtract one from the other to say "it underspent by $X." The two accepted sources measure different things: the county's dashboard shows budgeted (authorized) expenditure across all funds, while the State Auditor's filed actuals use a headline basis that excludes internal service funds, are reported by King County in round thousands, and are still **partial** for 2025 (early filing cycle). So the answer mode here is **side_by_side_only**, not a numeric verdict.

**Numbers:**

| Year | Budgeted expenditure (dashboard) | Filed actual expenditures (SAO FIT) |
|---|---|---|
| 2025 | $8,626,613,762 | $5,860,085,000 *(partial, early filing cycle)* |
| 2024 (last complete filed year) | $7,441,147,541 | $5,312,711,000 |

Filed actual revenues: 2025 = $6,476,448,000 (partial); 2024 = $6,204,971,000. Dashboard 2025 budgeted revenue = $8,194,751,522.

**How to read this:** The persistent ~$2B gap — visible even in complete years like 2024 — is mostly a *measurement* difference, not evidence of massive underspending. The dashboard counts budget authority across all funds; the FIT headline excludes internal service funds and uses filed-actuals accounting. Governments also routinely spend less than full authority (capital timing, vacancies, contingencies), but this pair of sources can't tell you how much of the gap is which. The document that answers your question apples-to-apples is King County's audited Annual Comprehensive Financial Report, which contains budget-to-actual comparison schedules on a matched basis.

*Context (live official web — not validated by Civic Agent):* King County publishes its ACFR at [kingcounty.gov ACFR page](https://kingcounty.gov/en/dept/executive-services/about-king-county/business-operations/finance-business-operations/financial-management/acfr) (accessed 2026-07-14); the 2025 ACFR is where the audited budget-vs-actual schedules will appear once published.

**Trace:**
- **Source 1:** `king_county.open_budget_dashboard` (King County Open Budget Dashboard), snapshot 2026-04-01, model refresh 2026-04-01T21:37:44.693
- **Public source:** https://kingcounty.gov/en/dept/executive/governance-leadership/performance-strategy-budget/budget/budget-dashboard
- **Grain/measure:** countywide year; `budgeted_expenditure`, `budgeted_revenue` from `overview-by-year.jsonl` (years 2017–2027)
- **Check:** 11 overview rows, 2017–2027; FY2026 budgeted expenditure = $8,598,795,612 matches skill validation check
- **Boundary:** budgeted/authorized dashboard values only — this source explicitly cannot answer actual spending
- **Source 2:** `washington.fit_filed_actuals` (SAO Financial Intelligence Tool, filed annual actuals), snapshot milestone-2025-published-2026-06-30 (FIT Snapshot 33, published 2026-06-30)
- **Public source:** https://portal.sao.wa.gov/FIT/
- **Grain/measure:** government-year; `total_expenditures`, `total_revenues`; filter `government = "King County, Washington"` (MCAG 0127) in `government-annual-totals.jsonl`
- **Check:** spot check passed — City of Spokane 2024 revenues 729,876,646 / expenditures 648,638,448 match reviewed values
- **Boundaries:** `amount_basis = filed_actuals_excl_internal_service`; King County files in round thousands; 2025 is early-cycle partial; filed years 2015–2024 complete
- **Compatibility check (scale recipe):** amount basis and budget frame incompatible (all-funds budget authority vs. excl-internal-service filed actuals; partial 2025) → no cross-source arithmetic; side-by-side with labels only
- **Caveats:** budgets are authority, not spending; the budget-vs-actual gap here mixes accounting-basis differences with genuine underspend and cannot be decomposed from these sources
- **Lane-2 citations (listed separately):** King County ACFR page, https://kingcounty.gov/en/dept/executive-services/about-king-county/business-operations/finance-business-operations/financial-management/acfr, accessed 2026-07-14
