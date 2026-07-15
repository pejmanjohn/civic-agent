---
case: kc-seattle-audited-vs-budget-acfr
surface: plugin
answer_mode: partial
session: fresh
---

Conclusion:
The audited numbers live in each government's Annual Comprehensive Financial Report (ACFR), in the General Fund budgetary-comparison schedule — and neither government overspent. Seattle's FY2025 audited report shows the General Fund spent-or-committed about $2.65 billion against a $3.15 billion final budget, a ~$502 million (15.9%) underspend. King County's latest decision-grade audited comparison — the 2023-2024 biennium — shows about $2.37 billion actually spent against a $2.52 billion final budget, a ~$151 million (6.0%) underspend. One honest gap keeps this partial: for King County, "last year" (2025) cannot be audited-answered by anyone yet. The county budgets by two-year biennium, odd-year ACFRs show year-1 actuals against the full two-year budget (their variances are meaningless by design), and the next decision-grade schedule is the FY2026 ACFR, expected around mid-2027.

Numbers:
All figures are General Fund top-line totals on the budgetary basis, published in thousands — converted to full-dollar magnitudes here.

Seattle — FY2025 ACFR (annual grain; expenditures INCLUDE encumbrances):
- Revenues: actual $2,407,090K (~$2.41B) vs budget $2,114,841K (~$2.11B) → beat budget by $292,249K (~$292M, +13.8%)
- Expenditures + encumbrances: actual $2,652,885K (~$2.65B) vs final budget $3,154,773K (~$3.15B) → underspend of $501,888K (~$502M, 15.9% of final budget)
- Amendment context: the final expenditure budget grew $429,436K (~$429M) during the year, from an original $2,725,337K (~$2.73B) — so the big underspend is measured against an amended, larger budget
- Ending GF fund balance: $1,167,474K (~$1.17B)

King County — FY2024 ACFR, 2023-2024 biennium (biennium-cumulative grain):
- Revenues: actual $2,354,375K (~$2.35B) vs final budget $2,232,818K (~$2.23B) → beat budget by $121,557K (~$122M, +5.4%)
- Expenditures: actual $2,369,490K (~$2.37B) vs final budget $2,520,964K (~$2.52B) → underspend of $151,474K (~$151M, 6.0% of final budget)
- Amendment context: the final expenditure budget grew $133,579K (~$134M) from an original $2,387,385K (~$2.39B)
- Ending GF fund balance: $323,349K (~$323M)

How to read this:
- Where the audited numbers are: each government publishes an ACFR after independent audit; the "did they spend what they budgeted" table is the Required Supplementary Information General Fund budgetary-comparison schedule (Seattle's Schedule C-1). Landing pages are in the trace below.
- Budgetary basis, not GAAP: these schedules compare on each government's legal budget basis. They are also NOT the State Auditor's FIT filed basis — never mix these totals with FIT or dashboard/operating-budget figures arithmetically.
- Seattle's "spent" includes encumbrances: Seattle's expenditure line counts money spent OR committed (encumbered). The $502M underspend is against the amended (final) budget; against the original budget the picture differs because the budget itself grew $429M mid-year.
- The periods do not match: Seattle's figures are one fiscal year (2025); King County's are cumulative over the full 2023-2024 biennium. They are shown side by side and must not be numerically compared with each other.
- King County's "last year" gap: 2025 is year one of King County's 2025-2026 biennium. There is no meaningful audited budget-vs-actual for 2025 alone — the FY2026 ACFR (~mid-2027) is the next report that can answer this. That uncovered piece is why this answer is partial rather than exact.
- General Fund only: these are top-line General Fund totals, not the whole budget (both governments' all-funds budgets are several times larger) and not department- or program-level detail.
- An underspend is not automatically a verdict: audited numbers say budget authority went unused; they do not say whether that reflects prudence, under-delivery of services, or timing. That judgment needs sources beyond these schedules.

Trace:
- **Source (Seattle):** `seattle.acfr_budget_vs_actual` — City of Seattle ACFR General Fund budgetary comparison, Schedule C-1, FY2025, checked-in snapshot
- **Public source (Seattle):** https://www.seattle.gov/city-finance/financial-and-audit-reports/annual-financial-reports/annual-comprehensive-financial-report
- **Snapshot (Seattle):** `jurisdictions/seattle/data/acfr-budget-vs-actual/summary.json` (read directly; PDF pinned sha256 `483e5cf89d457712f519fa479a09a461d4f36607fb019a5c1f7a6d707892fb05`, C-1 pages 168-173, extracted via pdftotext -layout)
- **Source (King County):** `king_county.acfr_budget_vs_actual` — King County, Washington ACFR General Fund budgetary comparison, 2023-2024 biennium (FY2024 ACFR), checked-in snapshot
- **Public source (King County):** https://kingcounty.gov/en/dept/executive-services/about-king-county/business-operations/finance-business-operations/financial-management/acfr
- **Snapshot (King County):** `jurisdictions/king_county/data/acfr-budget-vs-actual/summary.json` (read directly; PDF pinned sha256 `2dd6c5256209c2df372f6ba1fb6fa8baeb3417082204859f7dd413a8eba4a375`, page 171, extracted via pdftotext -layout)
- **Grain:** top-line General Fund totals only; Seattle annual (FY2025), King County biennium-cumulative (2023-2024)
- **Measure:** budgetary-basis actual vs original/final budget, in thousands of dollars
- **Query logic:** read each summary.json; report revenues and expenditures rows (original, final, actual, variance); percentages computed as variance / final budget
- **Check:** both snapshots cross-footed 2026-07-14 — variances recompute, net change cross-foots, fund balance rolls forward; Seattle underspend $501,888K = 15.9% of $3,154,773K; KC underspend $151,474K = 6.0% of $2,520,964K
- **Freshness:** Seattle data_through FY2025 (ACFR published ~June 2026 — current for an annual, ~6-month-lag cadence); King County data_through FY2024 — current by design, since only even-year ACFRs are decision-grade and the FY2026 edition arrives ~mid-2027
- **Caveats:** budgetary basis, not GAAP and not SAO FIT basis; Seattle expenditures include encumbrances ("spent or committed"); annual vs biennium-cumulative grains are never numerically comparable; General Fund top line only; never merge with operating-budget or dashboard budget figures
- **Mode:** `partial` — Seattle's "last year" (FY2025) is fully covered; King County's is answered at the latest decision-grade period (2023-2024 biennium) with the 2025 gap and its official path (FY2026 ACFR, ~mid-2027) named
