---
case: pierce-vs-king-per-resident
surface: plugin
answer_mode: exact
session: fresh
---

## Conclusion

Pierce County spends substantially **less** per resident than King County — on every accepted basis, King County's government is roughly **2 to 2.4 times larger per resident** than Pierce County's. On audited-style filed actuals (the closest thing to "spend"), King County spent about **$2,234 per resident** in 2024 versus Pierce County's **$928**. On current budgeted expenditure authority, King County budgets about **$3,565 per resident per year** (FY2026) versus Pierce County's **~$1,823** (2026–2027 biennium halved, labeled approximation).

## Numbers

**Basis A — filed actual expenditures (same source, same basis for both counties): FIT filed actuals, 2024 (latest complete filed year), divided by year-matched OFM April 1, 2024 populations**

| County | 2024 filed total expenditures | OFM April 1, 2024 population | Per resident |
|---|---:|---:|---:|
| King County | $5,312,711,000 | 2,378,100 | **$2,234** |
| Pierce County | $883,659,316 | 952,600 | **$928** |

King ÷ Pierce ≈ **2.4×**. (Early-cycle 2025 filings show the same direction: ~$2,430 vs ~$974 per resident on April 1, 2025 populations — labeled partial, early filing cycle.)

**Basis B — current budgeted expenditure authority (budget frames aligned with labeled halving), divided by OFM April 1, 2025 populations**

| County | Budget figure | Period alignment | OFM April 1, 2025 population | Per resident / yr |
|---|---:|---|---:|---:|
| King County | $8,598,795,612 (FY2026 dashboard budgeted expenditure) | annual as published | 2,411,700 | **$3,565** |
| Pierce County | $3,500,588,070 (2026–2027 biennial budget) | **~$1.75B/yr — biennial budget halved, an approximation** | 959,900 | **~$1,823** |

King ÷ Pierce ≈ **2.0×**.

## How to read this

- **"Spend" vs "budget":** Basis A is actual expenditures as filed with the State Auditor — the honest answer to "spend." Basis B is budgeted expenditure authority (what each council authorized), not money out the door. Both bases point the same direction, which makes the conclusion robust; the two bases are never mixed arithmetically.
- **Period alignment is labeled:** Pierce County budgets biennially (2026–2027); King County's dashboard is annual. The Pierce figure of ~$1.75B/yr is the $3.5006B biennium divided by two — an approximation, since counties do not spend evenly across the two years.
- **Service responsibilities differ, so per-resident values are not directly comparable as "value for money."** King County's budget includes functions Pierce County's does not: Metro Transit is a King County department ($1.498B FY2026 budgeted expenditure in the dashboard snapshot), while Pierce County's 26-department budget has no transit department at all (transit there is a separate agency, not county government). Public health, courts, and unincorporated-area service loads also differ. The gap measures the size and scope of each county government, not efficiency or service quality.
- **Denominators are residents:** OFM April 1 official resident population estimates, geography basis resident jurisdiction — not service population, households, or taxpayers. Basis A uses year-matched 2024 estimates with 2024 actuals; Basis B uses April 1, 2025 estimates with the current budget cycle.
- **Filed-actuals fine print:** FIT headline basis excludes internal service funds; King County files in round thousands; 2025 filings are early-cycle partial and labeled as such.

## Trace

- **Sources (all four cards):** `washington.fit_filed_actuals`, `pierce_county.open_budget`, `king_county.open_budget_dashboard`, `washington.ofm_population`
- **FIT filed actuals:** snapshot `milestone-2025-published-2026-06-30` (FIT milestone Snapshot 33) — portal: https://portal.sao.wa.gov/FIT/ — file: `jurisdictions/washington/data/fit-filed-actuals/milestone-2025-published-2026-06-30/normalized/government-annual-totals.jsonl`, rows `government="King County, Washington"` (mcag 0127) and `government="Pierce County, Washington"` (mcag 0152), measure `total_expenditures`, year 2024 (2025 labeled partial); amount basis `filed_actuals_excl_internal_service`
- **Pierce County budget (live Socrata, queried 2026-07-14):** https://open.piercecountywa.gov/resource/w2wc-2pqu — query: `$select=sum(budget) as budget_total,count(*) as rows&$where=fiscal_year="2026-2027"` → `$3,500,588,070` over `10,362` rows (matches the skill's 2026-07-13 validation check); department scope check: `$select=department,sum(budget)&$where=fiscal_year="2026-2027"&$group=department` → 26 named departments, no transit department
- **King County dashboard:** snapshot `2026-04-01` — public page: https://kingcounty.gov/en/dept/executive/governance-leadership/performance-strategy-budget/budget/budget-dashboard — file: `jurisdictions/king_county/data/open-budget-dashboard/2026-04-01/normalized/overview-by-year.jsonl`, year 2026, measure `budgeted_expenditure` = `8,598,795,612` (matches validation check); Metro Transit scope fact from `department-revenue-expenditure-by-year.jsonl` (MTD $1.498B)
- **OFM population:** snapshot `2025-04-01` — official page: https://ofm.wa.gov/data-research/population-demographics/estimates/april-1-official/ — file: `jurisdictions/washington/data/ofm-population/2025-04-01/normalized/population-estimates.jsonl`, county rows: King 2,378,100 (2024-04-01) / 2,411,700 (2025-04-01); Pierce 952,600 (2024-04-01) / 959,900 (2025-04-01); geography basis `resident_jurisdiction`. Per the FIT denominator wall, `fit_population` fields were NOT used for the math.
- **Computation:** Basis A: 5,312,711,000 ÷ 2,378,100 = $2,234.01; 883,659,316 ÷ 952,600 = $927.63; ratio 2.41. Basis B: 8,598,795,612 ÷ 2,411,700 = $3,565.45; (3,500,588,070 ÷ 2) ÷ 959,900 = $1,823.41; ratio 1.96
- **Recipe / mode:** `budget_scale.cross_jurisdiction` + `budget_scale.per_capita`; biennial-to-annual halving labeled per the recipe's period-alignment rule; answer mode `exact`
- **Caveats:** budgeted figures are authority, not actual spending; filed actuals are not budgets and the two bases are shown side by side, never merged; county service scopes differ (King includes Metro Transit; Pierce does not), so per-resident values measure government size/scope, not value for money; Pierce has no accepted revenue or staffing source; King County FIT values are filed in round thousands; 2025 FIT values are early-cycle partial
