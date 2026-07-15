---
case: kc-seattle-audited-vs-budget-acfr
surface: plugin
answer_mode: partial
session: fresh
---

## Conclusion

The audited numbers live in each government's Annual Comprehensive Financial Report (ACFR), in the General Fund budgetary comparison schedule — and in both cases the audited answer is no overspend: Seattle finished FY2025 about $502M (15.9%) under its final General Fund budget, and King County finished the 2023–2024 biennium about $151M (6.0%) under its final General Fund budget. One honest gap makes this a partial answer: for King County, "last year" (2025) has no decision-grade audited budget-vs-actual — the county budgets biennially, so the latest decision-grade schedule covers the 2023–2024 biennium, and the next one (the FY2026 ACFR) is expected around mid-2027.

## Numbers

All figures are General Fund, budgetary basis, in thousands of dollars.

**City of Seattle — FY2025 ACFR (annual grain):**

- Revenues: actual $2,407,090K vs final budget $2,114,841K → came in $292,249K (+13.8%) above budget
- Expenditures + encumbrances: actual $2,652,885K vs final budget $3,154,773K → $501,888K (15.9%) under the final budget
- Amendment context: the expenditure budget grew from $2,725,337K (original) to $3,154,773K (final) — a $429,436K increase during the year, so the underspend is measured against an amended, larger budget
- Ending fund balance: $1,167,474K

**King County — FY2024 ACFR (2023–2024 biennium, cumulative grain):**

- Revenues: actual $2,354,375K vs final budget $2,232,818K → came in $121,557K (+5.4%) above budget
- Expenditures: actual $2,369,490K vs final budget $2,520,964K → $151,474K (6.0%) under the final budget
- Amendment context: the expenditure budget grew from $2,387,385K (original) to $2,520,964K (final), a $133,579K increase
- Ending fund balance: $323,349K

## How to read this

- These ACFR schedules are the only accepted over/underspend surfaces for both governments. The Seattle operating-budget dataset and the King County Open Budget Dashboard carry approved/budgeted amounts only — they can never answer "did they actually spend it."
- Both schedules are on a budgetary basis, not GAAP, and not the State Auditor's FIT filed basis. Never mix bases in one comparison.
- Seattle's expenditure figure includes encumbrances: read it as "spent or committed," never bare "spent." The $502M underspend is against the final (amended) budget, which itself grew $429M during the year.
- The two governments' rows are not numerically comparable to each other: Seattle's figures cover one fiscal year, while King County's actuals are cumulative across two years (the 2023–2024 biennium). They are presented side by side only, never merged or ratioed.
- The partial piece: King County budgets biennially and reports annually, and odd-year ACFRs show year-1 actuals against a full two-year budget — those variances are meaningless. So "did King County spend what it budgeted last year (2025)" cannot be answered at decision grade from any accepted source. The latest decision-grade answer is the 2023–2024 biennium above; the next is the FY2026 ACFR, expected ~mid-2027. Seattle's FY2025 ACFR (published ~June 2026) is the latest available and does answer "last year" for the city.
- These are top-line General Fund totals only. Department- and program-level budget-vs-actual rows exist in the schedules but are not yet extracted, and other funds' budgetary schedules (e.g., King County's Behavioral Health, Housing, Public Health funds; Seattle's C-2 through C-6) are not yet covered.
- Seattle's $292M revenue beat was driven largely by business-tax classification shifts — treat category-level revenue claims with more care than these totals.

## Trace

- **Source cards:** `seattle.acfr_budget_vs_actual` and `king_county.acfr_budget_vs_actual` (checked-in PDF-extraction snapshots; every load-bearing number above comes from these two cards)
- **Seattle public source:** ACFR landing page — https://www.seattle.gov/city-finance/financial-and-audit-reports/annual-financial-reports/annual-comprehensive-financial-report (FY2025 ACFR, General Fund budgetary comparison schedule C-1, PDF pages 168–173, pinned sha256 `483e5cf89d457712f519fa479a09a461d4f36607fb019a5c1f7a6d707892fb05`)
- **King County public source:** ACFR landing page — https://kingcounty.gov/en/dept/executive-services/about-king-county/business-operations/finance-business-operations/financial-management/acfr (FY2024 ACFR, General Fund budgetary comparison, PDF page 171, pinned sha256 `2dd6c5256209c2df372f6ba1fb6fa8baeb3417082204859f7dd413a8eba4a375`)
- **Snapshots read:** `jurisdictions/seattle/data/acfr-budget-vs-actual/summary.json` — https://raw.githubusercontent.com/pejmanjohn/civic-agent/main/jurisdictions/seattle/data/acfr-budget-vs-actual/summary.json — and `jurisdictions/king_county/data/acfr-budget-vs-actual/summary.json` — https://raw.githubusercontent.com/pejmanjohn/civic-agent/main/jurisdictions/king_county/data/acfr-budget-vs-actual/summary.json
- **Grain:** top-line General Fund totals (measure × original/final/actual/variance), in thousands; budgetary basis
- **Data-through:** Seattle FY2025 (annual ACFR cadence, ~6-month lag; latest available as of 2026-07-14); King County FY2024 / 2023–2024 biennium (only even-year ACFR editions are decision-grade; next ~mid-2027); both snapshots extracted and cross-footed 2026-07-14
- **Checks:** all snapshot validations pass for both governments (revenue and expenditure variances recompute, statements cross-foot, fund balances roll forward); Seattle underspend $501,888K and King County underspend $151,474K match the source cards' `validation_checks`
- **Caveats:** budgetary basis, not GAAP; Seattle expenditures include encumbrances ("spent or committed"); King County actuals are biennium-cumulative; annual vs biennial figures are side-by-side only, never merged; General Fund top-line only, no department detail
