---
case: evergreen-schools-cuts
surface: repo-skills+lane2
answer_mode: partial
session: fresh
---

**Answer mode: `partial`** — the district's filed revenue trend is answerable exactly in nominal dollars, but the frames that usually drive "less money" claims (inflation-adjusted and per-pupil revenue) and any verification of the teacher-cut premise are not yet covered by accepted sources.

**Conclusion**

No — in nominal dollars, Evergreen School District (Clark County) is taking in substantially *more* total revenue than it did five years ago. But it is taking in *less than its 2023 peak*: filed revenues fell about $36M (-6.9%) from school year 2022-23 to 2024-25, while expenditures kept climbing. A district can be cutting staff even with revenue above historic levels when a temporary peak (notably federal pandemic aid) recedes and costs keep growing.

**Numbers** (total revenues / total expenditures as filed, school fiscal years ending Aug 31)

| School year ending | Total revenues | Total expenditures |
|---|---|---|
| 2020 | $419.2M | $362.9M |
| 2021 | $430.4M | $362.7M |
| 2022 | $482.6M | $398.1M |
| 2023 | $524.9M (peak) | $404.7M |
| 2024 | $489.6M | $410.6M |
| 2025 | $488.8M | $431.1M |

- 2020 → 2025 revenues: **+$69.5M (+16.6%)**
- 2023 → 2025 revenues: **-$36.2M (-6.9%)**
- 2020 → 2025 expenditures: **+$68.2M (+18.8%)**; expenditures rose every year in the series.

**How to read this**

- These are **filed actual revenues and expenditures** (all funds, OSPI modified accrual), not budgets, and not the General Fund alone — so a revenue-over-expenditure gap here does not mean the operating fund is in surplus; capital and bond activity sits in the same totals.
- The shape matters more than any single year: revenues surged into 2023 and then stepped down ~$36M while spending kept rising ~$20M/yr. That squeeze — not an absolute revenue decline versus history — is the typical arithmetic behind staffing reductions.
- Commonly cited causal factors for districts in this position — the expiration of federal ESSER pandemic aid, enrollment changes (state funding follows enrollment), and levy limits — are named here as **context only**; this source cannot attribute Evergreen's teacher cuts to any of them.
- What this source **cannot** answer: teacher/staff FTE counts (no accepted staffing source exists — I cannot verify "keeps cutting teachers"), per-pupil revenue (enrollment is not an accepted claim), inflation-adjusted trend, or fund-level/category detail. For those, the official paths are OSPI's district financial reporting (F-196) and apportionment/enrollment reports, the district's adopted budget documents, and the State Auditor's FIT portal (https://portal.sao.wa.gov/FIT/).
- Pre-2020 school years are outside the accepted snapshot, so "than it used to" is answered against the 2019-20 school year at the earliest.

**Trace**

- **Source card:** `washington.fit_filed_actuals` (FIT Filed Annual Actuals, reviewed governments; school data as reported to OSPI)
- **Public source:** https://portal.sao.wa.gov/FIT/
- **Snapshot:** `milestone-2025-published-2026-06-30` (FIT milestone Snapshot 33, published 2026-06-30)
- **Data-through:** school fiscal year ending 2025-08-31 (school district coverage 2020-2025)
- **Grain:** government × school fiscal year, totals only
- **Measure:** `total_revenues`, `total_expenditures` (`amount_basis = ospi_modified_accrual_f196`)
- **Filters/query logic:** read `jurisdictions/washington/data/fit-filed-actuals/milestone-2025-published-2026-06-30/normalized/school-district-annual-totals.jsonl`, filter `government = "Evergreen School District (Clark County)"` (mcag 1841), sort by year
- **Check:** 6 Evergreen rows of 12 school-district rows (matches `summary.json` row count); snapshot spot-check Seattle SD No. 1 SY2024-25 revenues = $1,518,641,110.55 reconciles
- **Recipe:** `budget_scale.trend` — nominal trend only; no accepted inflation or enrollment companion source
- **Caveats:** filed actuals, not budgets; all-funds totals, not General Fund; school fiscal years end Aug 31 on OSPI modified accrual basis (not comparable to city/county rows); staffing, per-pupil, and category breakdowns are not reviewed claims; causal factors are context, not conclusions
- **Lane-2 citations:** none used (no live-web numbers in this answer)

A chart of the 2020-2025 revenue/expenditure trend is available on request.
