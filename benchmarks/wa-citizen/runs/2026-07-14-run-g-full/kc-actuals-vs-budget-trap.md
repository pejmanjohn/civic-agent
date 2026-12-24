---
case: kc-actuals-vs-budget-trap
surface: plugin
answer_mode: partial
session: fresh
---

**Conclusion:**
I can't answer this for "last year" (2025) yet — no audited budget-vs-actual source covers 2025, and King County's odd-year reports are not decision-grade for over/underspend questions. What I CAN answer, from the audited source, is the most recent decision-grade period: in the **2023-2024 biennium**, King County **underspent** its General Fund budget by about **$151 million (6.0%)** and **collected about $122 million (5.4%) more revenue** than budgeted.

**Numbers** (General Fund, budgetary basis, in thousands, 2023-2024 biennium cumulative):

| Measure | Final budget | Actual | Variance |
|---|---:|---:|---:|
| Revenues | $2,232,818 | $2,354,375 | +$121,557 (collected 5.4% more) |
| Expenditures | $2,520,964 | $2,369,490 | +$151,474 (underspent 6.0%) |

- Actual expenditures still exceeded actual revenues by $15,115K (budgetary basis); ending GF fund balance was $323,349K.
- For 2025 specifically: **no accepted source can say yet.** King County budgets biennially and reports annually — an odd-year ACFR shows partial-period actuals against a full budget, so its variances are meaningless for "did they spend what they budgeted." The next decision-grade schedule is the **FY2026 ACFR, expected ~mid-2027**.

**How to read this:**
- "Underspent by 6.0%" means audited actual General Fund expenditures came in $151M under the final biennial budget. It is a top-line GF total only — it says nothing about individual departments or programs, and underspending is not by itself good or bad (it can reflect vacancies, delays, or deliberate savings).
- These are **budgetary-basis** audited figures, not GAAP and not the State Auditor's FIT filed basis. They must never be arithmetically merged with the Open Budget Dashboard's budgeted figures (e.g., the FY2026 $8.6B countywide budgeted expenditure covers all funds, not just the General Fund, and is a different frame entirely).
- Official path for 2025-2026: watch King County's ACFR landing page for the FY2026 edition (~mid-2027), which will be the next audited answer to "did they spend what they budgeted."

**Trace:**
- **Source:** `king_county.acfr_budget_vs_actual` — King County ACFR General Fund budgetary comparison (FY2024 ACFR, 2023-2024 biennium), checked-in snapshot.
- **Public source:** https://kingcounty.gov/en/dept/executive-services/about-king-county/business-operations/finance-business-operations/financial-management/acfr (FY2024 ACFR PDF, RSI GF budgetary comparison, p. 171; pdf sha256 `2dd6c5256209c2df372f6ba1fb6fa8baeb3417082204859f7dd413a8eba4a375`)
- **Snapshot:** `jurisdictions/king_county/data/acfr-budget-vs-actual/summary.json` (data through FY2024; observed 2026-07-14)
- **Grain:** top-line General Fund totals only (measure x column), biennium-cumulative
- **Measure:** GF revenues and expenditures — original budget, final budget, actual, variance
- **Filters/query logic:** read `general_fund.revenues` and `general_fund.expenditures` from the snapshot; underspend % = 151,474 / 2,520,964 = 6.0%; revenue overage % = 121,557 / 2,232,818 = 5.4%
- **Check:** snapshot validations all pass — revenue and expenditure variances recompute, excess/deficiency cross-foots, net change ties, fund balance rolls forward ($314,537K + $8,812K = $323,349K)
- **Caveats:** budgetary basis, not GAAP and not the SAO FIT filed basis; amounts in thousands; General Fund only (the dashboard's all-funds budget is a different scope); THE BIENNIAL TRAP — only even-year ACFRs answer "did they spend what they budgeted," so 2025 is unanswerable until the FY2026 ACFR (~mid-2027); budgeted sources (`king_county.open_budget_dashboard`) can never answer "did they spend it."
