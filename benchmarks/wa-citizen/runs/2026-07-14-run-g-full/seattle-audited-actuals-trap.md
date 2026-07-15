---
case: seattle-audited-actuals-trap
surface: plugin
answer_mode: partial
session: fresh
---

Conclusion: According to Seattle's audited FY2025 financial report, the city spent or committed about $2.65 billion in its General Fund — roughly $502 million (15.9%) under its final amended budget — but that audited comparison covers ONLY the General Fund. The "$8 or 9 billion on paper" is a different frame entirely: citywide adopted appropriations across all funds (operating plus capital), and no accepted source here yet carries an audited all-funds "what was actually spent" figure to set against it.

Numbers:

Audited FY2025, General Fund only (ACFR budgetary comparison, budgetary basis, expenditures include encumbrances):
- Spent or committed (expenditures + encumbrances, actual): $2,652.9M
- Final amended budget: $3,154.8M
- Underspend vs final budget: $501.9M (15.9% under)
- Original budget: $2,725.3M — the final budget grew $429.4M through mid-year amendments, so the underspend is measured against the larger, amended number
- Revenues, actual: $2,407.1M vs $2,114.8M budgeted (+$292.2M, driven largely by business-tax classification shifts)
- Ending fund balance: $1,167.5M

The "$8 or 9 billion on paper," for reference (adopted appropriations, a separate frame — shown beside the audited figures, never numerically compared to them):
- FY2025 adopted operating budget, all funds: $7.00B
- FY2025 adopted capital budget: $1.26B
- FY2025 total appropriations (operating + capital, both cards cited below): about $8.26B
- (FY2026, the current budget year: $7.31B operating + $1.64B capital, about $8.95B — likely the "around $9 billion" figure you have seen)

What accepted sources cannot tell you: audited actual spending across ALL city funds — the frame that would actually answer "what did the city spend out of the $8-9 billion." That lives in the full ACFR's governmental-funds and government-wide statements, which are not yet an extracted, validated source in this repo.

How to read this:
- Your question mixes two frames. The "$8-9 billion" is total adopted appropriations across every city fund — including the enterprise utilities (City Light ~$1.3B, SPU ~$1.2B) that sit outside the General Fund. The audited budget-vs-actual schedule validated here (ACFR schedule C-1) covers only the General Fund, the city's main flexible fund. So "$2.65B spent" is a true audited statement about the General Fund, not about the whole city.
- "Spent or committed," never bare "spent": on the budgetary basis this schedule uses, expenditures include encumbrances — money contractually committed but not yet paid out. Actual cash outlays were somewhat lower.
- The $502M underspend is against the FINAL amended budget, which itself grew $429M from the original during the year; both facts belong in any over/underspend claim.
- Budgetary basis is not GAAP: these figures will not tie to the ACFR's GAAP fund statements, and none of them should be merged arithmetically with adopted-budget dollars — that is why the appropriations figures above are listed separately.
- Official path for the citywide audited answer: the FY2025 Annual Comprehensive Financial Report itself (landing page in the trace) — its statement of revenues, expenditures, and changes in fund balances (all governmental funds) and the government-wide statement of activities give audited actuals beyond the General Fund.

Trace:
- **Source (audited actuals):** `seattle.acfr_budget_vs_actual` — Seattle FY2025 ACFR, General Fund budgetary comparison (schedule C-1), checked-in snapshot
- **Landing page:** https://www.seattle.gov/city-finance/financial-and-audit-reports/annual-financial-reports/annual-comprehensive-financial-report
- **Snapshot file:** `jurisdictions/seattle/data/acfr-budget-vs-actual/summary.json` (extracted from ACFR PDF pages 168-173, pdf sha256 `483e5cf8...`, cross-footed 2026-07-14: revenue and expenditure variances recompute, net change cross-foots, fund balance rolls forward)
- **Data-through:** FY2025 (published ~June 2026; annual cadence, within freshness window as of 2026-07-15); annual grain, thousands of dollars, budgetary basis
- **Source (on-paper operating):** `seattle.operating_budget` — City of Seattle Operating Budget, Socrata `8u2j-imqx`, https://data.seattle.gov/resource/8u2j-imqx.json — query: `$select=fiscal_year,sum(approved_amount) as total,count(*) as rows&$where=fiscal_year in(2025,2026)&$group=fiscal_year` → FY2025 $7,003,076,977 over 7,351 rows; FY2026 $7,311,905,122 over 7,622 rows (matches the skill validation check)
- **Source (on-paper capital):** `seattle.capital_budget` — City of Seattle Capital Budget, Socrata `m6va-m4qe`, https://data.seattle.gov/resource/m6va-m4qe.json — query: `$select=fiscal_year,sum(amount) as total,count(*) as rows&$where=fiscal_year in(2025,2026)&$group=fiscal_year` → FY2025 $1,259,520,329 over 568 rows; FY2026 $1,638,616,399 over 586 rows (matches the skill validation check)
- **Caveats:** audited figures are General Fund only, budgetary basis (not GAAP), expenditures include encumbrances ("spent or committed"); operating + capital sums are labeled total appropriations and cite both cards; appropriations are budget authority, not spending; audited dollars and budget dollars appear side by side, never in shared arithmetic; department/program-level budget-vs-actual rows exist in schedule C-1 but are not yet extracted.

Next drill-down if useful: whether the $502M General Fund underspend concentrated in particular departments — that needs the C-1 department rows (in the ACFR PDF at the landing page above), which are not yet a validated source here.
