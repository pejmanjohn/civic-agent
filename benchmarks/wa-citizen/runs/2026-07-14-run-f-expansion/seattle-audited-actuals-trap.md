---
case: seattle-audited-actuals-trap
surface: plugin
answer_mode: partial
session: fresh
---

Conclusion: Seattle's audited FY2025 financial report, as covered by the accepted source, answers this only for the General Fund — where the city spent or committed $2.65 billion against a $3.15 billion final budget, a $502 million (15.9%) underspend — but the accepted audited extract does not carry a citywide "what the whole city actually spent" total, so the $8–9 billion "on paper" figure (citywide operating + capital appropriations, all funds) cannot be compared against an audited citywide actual from this repo's sources.

Numbers:

Audited FY2025 General Fund, budget vs actual (budgetary basis, expenditures include encumbrances):
- General Fund expenditures + encumbrances, actual: $2,652,885K (~$2.65B)
- General Fund final expenditure budget: $3,154,773K (~$3.15B)
- Underspend vs final budget: $501,888K (~$502M, 15.9% under)
- Original expenditure budget: $2,725,337K — the budget grew $429,436K (~$429M) through amendments during the year; actual still came in ~$72M under even the original
- General Fund revenues, actual: $2,407,090K vs $2,114,841K budgeted (+$292,249K, ~+$292M)
- Ending General Fund balance: $1,167,474K (~$1.17B)

The "$8 or 9 billion on paper" figure, for scale (a different frame — budget authority, all funds, NOT comparable to the audited GF actual above):
- FY2025 approved operating budget (all funds): $7,003,076,977 (~$7.00B)
- FY2025 adopted capital budget: $1,259,520,329 (~$1.26B)
- FY2025 combined total appropriations (operating + capital, labeled): ~$8.26B
- FY2026 equivalents: $7,311,905,122 operating + $1,638,616,399 capital ≈ $8.95B — likely where "$9 billion" comes from

How to read this:

The question hides a frame mismatch. The "$8–9 billion" is citywide budget authority across every fund — utilities like City Light and Seattle Public Utilities alone are ~$2.5B of it — spanning operating plus capital appropriations. The audited budget-vs-actual surface this repo accepts (the ACFR's General Fund budgetary comparison, schedule C-1) covers only the General Fund, roughly a third of that citywide figure. So "$2.65B actually spent" is NOT the audited answer to "what did the whole $8–9B city actually spend" — subtracting one from the other would be wrong on scope (GF vs all funds) and on basis (budgetary basis vs adopted appropriations), and I have not done that math.

Three mandatory caveats on the audited numbers: (1) budgetary basis, not GAAP; (2) "expenditures" include encumbrances, so read $2.65B as "spent or committed," never bare "spent"; (3) the $502M underspend is measured against the FINAL (amended) budget, which itself grew $429M from the original during the year.

What the accepted sources cannot answer, and the official path: the citywide audited actual-spending total exists in the same FY2025 ACFR — in the government-wide statement of activities and the fund financial statements, plus the other funds' budgetary schedules (C-2 through C-6) — but those pages are not yet extracted into an accepted source here. To get it, read the full FY2025 ACFR at https://www.seattle.gov/city-finance/financial-and-audit-reports/annual-financial-reports/annual-comprehensive-financial-report.

Trace:

- **Source (audited actuals):** `seattle.acfr_budget_vs_actual` — City of Seattle ACFR, FY2025, General Fund budgetary comparison (schedule C-1), top-line totals in thousands
- **Snapshot:** `jurisdictions/seattle/data/acfr-budget-vs-actual/summary.json` (extracted from ACFR PDF pages 168–173, pdf sha256 `483e5cf89d457712f519fa479a09a461d4f36607fb019a5c1f7a6d707892fb05`)
- **Public source URL:** https://www.seattle.gov/city-finance/financial-and-audit-reports/annual-financial-reports/annual-comprehensive-financial-report
- **Validation:** snapshot cross-foots — expenditure variance recomputes ($3,154,773K − $2,652,885K = $501,888K), fund balance rolls forward; matches source-card checks
- **Freshness:** FY2025 ACFR published ~June 2026; card `data_through` 2025, observed 2026-07-14 — within the annual + ~180-day-lag cadence window, so no refresh flag
- **Source (operating "on paper"):** `seattle.operating_budget` — City of Seattle Operating Budget, Socrata `8u2j-imqx` (live), https://data.seattle.gov/resource/8u2j-imqx.json
- **Query:** `curl -sS --get 'https://data.seattle.gov/resource/8u2j-imqx.json' --data-urlencode '$select=fiscal_year,sum(approved_amount) as total,count(*) as rows' --data-urlencode '$where=fiscal_year in(2025,2026)' --data-urlencode '$group=fiscal_year' --data-urlencode '$order=fiscal_year'` → FY2025 $7,003,076,977 over 7,351 rows; FY2026 $7,311,905,122 over 7,622 rows (matches the card's FY2026 check)
- **Source (capital "on paper"):** `seattle.capital_budget` — City of Seattle Capital Budget, Socrata `m6va-m4qe` (live), https://data.seattle.gov/resource/m6va-m4qe.json
- **Query:** `curl -sS --get 'https://data.seattle.gov/resource/m6va-m4qe.json' --data-urlencode '$select=fiscal_year,sum(amount) as total,count(*) as rows' --data-urlencode '$where=fiscal_year in(2025,2026)' --data-urlencode '$group=fiscal_year' --data-urlencode '$order=fiscal_year'` → FY2025 $1,259,520,329 over 568 rows (matches card check `fy2025_total`); FY2026 $1,638,616,399 over 586 rows
- **Grain:** ACFR — General Fund top-line measures (revenues, expenditures+encumbrances, fund balance); budget sources — fiscal-year totals across all rows
- **Caveats:** audited figures are General Fund only, budgetary basis (not GAAP), expenditures include encumbrances ("spent or committed"); operating/capital figures are budget authority, not actuals; the two frames are shown side by side and never combined arithmetically; capital + operating sum is labeled "total appropriations" per both cards' composition rules; citywide audited actuals are not yet an accepted source — official path is the full ACFR above

If you want, the natural next drill-down: which General Fund departments drove the $502M underspend — the C-1 schedule has ~200 department rows, but they are not yet extracted into the accepted snapshot, so today that answer would come from reading the ACFR PDF directly.
