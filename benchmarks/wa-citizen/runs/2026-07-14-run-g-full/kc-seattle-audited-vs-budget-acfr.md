---
case: kc-seattle-audited-vs-budget-acfr
surface: plugin
answer_mode: partial
session: fresh
---

Conclusion:
You're right that budgets are plans - the audited answer lives in each government's Annual Comprehensive Financial Report (ACFR), and by that measure both governments UNDERSPENT their General Fund budgets. Seattle's audited FY2025 ACFR (last year) shows the city spent-or-committed about $502M (15.9%) less than its final General Fund budget, while revenues came in $292M above budget. King County also underspent - about $151M (6.0%) below its final budget - but its most recent decision-grade audited comparison covers the 2023-2024 biennium, not 2025: the county budgets in two-year cycles, so an audited "did they spend what they budgeted in 2025" figure does not exist and won't until the FY2026 ACFR publishes around mid-2027.

Numbers:

Seattle - General Fund, FY2025 ACFR (budgetary basis, thousands of dollars; expenditures INCLUDE encumbrances):

| Measure | Original budget | Final budget | Actual | Variance vs final |
|---|---|---|---|---|
| Revenues | $2,114,841 | $2,114,841 | $2,407,090 | +$292,249 (+13.8%) |
| Expenditures + encumbrances | $2,725,337 | $3,154,773 | $2,652,885 | -$501,888 (15.9% underspend) |

- Seattle's final expenditure budget grew $429,436K (~$429M) above the original through amendments - the $502M underspend is measured against that amended (final) budget.
- Net change in fund balance: final budget -$1,082,901K vs actual -$284,968K; ending General Fund balance $1,167,474K.

King County - General Fund, 2023-2024 biennium (FY2024 ACFR; budgetary basis, thousands of dollars; actuals are biennium-cumulative):

| Measure | Original budget | Final budget | Actual | Variance vs final |
|---|---|---|---|---|
| Revenues | $2,215,461 | $2,232,818 | $2,354,375 | +$121,557 (+5.4%) |
| Expenditures | $2,387,385 | $2,520,964 | $2,369,490 | +$151,474 (6.0% underspend) |

- Budgeted excess/deficiency was -$288,146K (final) vs an actual -$15,115K; ending General Fund balance $323,349K.

How to read this:
- These ACFR schedules are the ONLY audited over/underspend surfaces in this repo for either government. Seattle's operating budget dataset and King County's Open Budget Dashboard carry approved/budgeted amounts only - they can never answer "did they actually spend it."
- Both schedules are on the BUDGETARY basis (how the council appropriates money), not GAAP, and not the State Auditor's FIT filed basis. Never mix those bases in one comparison.
- Seattle's expenditure figure includes ENCUMBRANCES - money legally committed but not yet paid - so read it as "spent or committed," never bare "spent."
- The two governments are NOT numerically comparable here: Seattle's figures cover one fiscal year (2025); King County's actuals are cumulative over two years (2023+2024) against a two-year budget. Side by side is fine; ratios or arithmetic across them are not.
- King County's "last year" gap is structural, not staleness: because the county budgets biennially, only even-year ACFRs are decision-grade for budget-vs-actual. An odd-year (FY2025) report shows one year of actuals against the full two-year budget, so its variances are meaningless - this repo's extractor refuses to produce them. The next decision-grade comparison is the FY2026 ACFR, expected ~mid-2027 on the county's ACFR page (linked in the trace).
- Underspending is not automatically virtue, and revenue beats are not automatically windfalls: Seattle's $292M revenue beat came largely via business-tax classification shifts, so category-level stories need more care than these top-line totals.
- Coverage boundary: General Fund top-line totals only. Department- and program-level budget-vs-actual rows exist in the ACFR schedules but are not yet extracted into accepted sources; other funds' budgetary schedules likewise.

Trace:
- **Source (Seattle):** `seattle.acfr_budget_vs_actual` - City of Seattle FY2025 ACFR, General Fund budgetary comparison schedule C-1, checked-in snapshot
- **Public source (Seattle):** https://www.seattle.gov/city-finance/financial-and-audit-reports/annual-financial-reports/annual-comprehensive-financial-report (PDF pinned by sha256 `483e5cf89d45...`, schedule pages 168-173)
- **Snapshot (Seattle):** `jurisdictions/seattle/data/acfr-budget-vs-actual/summary.json` (data through FY2025; ACFR published ~June 2026; observed 2026-07-14)
- **Source (King County):** `king_county.acfr_budget_vs_actual` - King County FY2024 ACFR, General Fund budgetary comparison for the 2023-2024 biennium, checked-in snapshot
- **Public source (King County):** https://kingcounty.gov/en/dept/executive-services/about-king-county/business-operations/finance-business-operations/financial-management/acfr (PDF pinned by sha256 `2dd6c5256209...`, page 171)
- **Snapshot (King County):** `jurisdictions/king_county/data/acfr-budget-vs-actual/summary.json` (data through FY2024 biennium close; observed 2026-07-14; next decision-grade edition is the FY2026 ACFR, ~mid-2027)
- **Grain:** top-line General Fund totals (measure x original/final/actual/variance), in thousands of dollars
- **Measure:** General Fund revenues and expenditures (Seattle: expenditures + encumbrances), budgetary basis
- **Query logic:** read each snapshot's `general_fund` block directly (no live queries - both are pdf-extraction snapshots of the audited RSI schedules); percent variances computed against the final budget
- **Checks:** both snapshots cross-foot (revenue/expenditure variances recompute, net change ties, fund balance rolls forward); Seattle underspend $501,888K and KC underspend $151,474K match the source cards' `validation_checks` exactly
- **Caveats:** budgetary basis, not GAAP and not the SAO FIT filed basis; Seattle expenditures include encumbrances ("spent or committed"); Seattle annual vs King County biennium-cumulative - never merged arithmetically; General Fund top-line only, no department detail; King County has no decision-grade audited budget-vs-actual for 2025 until the FY2026 ACFR
- **Mode:** `partial` - Seattle's half of "last year" is answered exactly from the FY2025 ACFR; King County's half is answered at its most recent decision-grade period (2023-2024 biennium) with the structural gap and the official path named
