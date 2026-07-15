---
case: bellevue-budget-vs-seattle-per-resident
surface: plugin
answer_mode: partial
session: fresh
---

## Conclusion

I can't tell you how big Bellevue's city budget is: no accepted Civic Agent source covers the City of Bellevue's budget yet, so the Bellevue half of your question — and therefore the per-resident comparison — can't be answered with source-backed numbers. What I can give you exactly is the Seattle side: Seattle's FY2026 approved operating budget is about $7.31 billion, which works out to roughly $8,954 per resident on the official April 1, 2025 population estimate. I can also give you Bellevue's official population (158,000) and the official path to Bellevue's budget numbers — but I won't substitute a peer city's or the state's numbers for Bellevue's.

## Numbers

- Seattle FY2026 approved operating budget: **$7,311,905,121.57** (all funds, all departments)
- Seattle resident population (OFM April 1, 2025 estimate): **816,600**
- Seattle approved operating budget per resident: **~$8,954** ($7,311,905,121.57 / 816,600)
- Bellevue resident population (OFM April 1, 2025 estimate): **158,000**
- Bellevue city budget: **not covered by an accepted source** — no per-resident figure, and no more/less verdict
- Context for why a raw comparison would mislead: Seattle City Light ($1,295,394,511.91) + Seattle Public Utilities ($1,205,002,379.52) = **$2.50B, about 34% of Seattle's operating budget**, is city-run utility spending largely paid by ratepayers

## How to read this

- **The Seattle figure is an approved operating budget, not actual spending.** It says what the city authorized for FY2026, not what it will actually spend.
- **The per-resident math divides an FY2026 budget by an April 1, 2025 population estimate** — the fiscal year and the estimate date don't align perfectly, and the denominator is residents (not households, taxpayers, or daytime/service population).
- **Even once you have Bellevue's budget number, don't just divide and compare.** Cities package different service responsibilities into their budgets: Seattle runs its own electric and water/sewer/drainage utilities (over a third of its budget), and budget frames differ (annual vs biennial, all-funds vs General Fund, adopted vs proposed). A fair per-resident comparison needs matching frames, periods, and service scopes — otherwise the honest presentation is side by side with labels.
- **Your official path to Bellevue's numbers:**
  1. The City of Bellevue's own adopted budget documents (published by the city's Finance Department) — that's the authoritative statement of the city's budget size and frame.
  2. The Washington State Auditor's Financial Intelligence Tool, https://portal.sao.wa.gov/FIT/ — it publishes filed actual revenues and expenditures for every Washington local government, Bellevue included. If what you ultimately want is a same-basis comparison of what the two cities actually take in and spend, FIT's filed actuals are the closest apples-to-apples surface.
- One adjacent thing that IS covered: if your interest extends to schools, Bellevue School District's finances and per-pupil spending are answerable from accepted OSPI sources — just ask.

## Trace

Lane 1 (accepted sources only; no live-web context used):

- **Source (Seattle budget):** `seattle.operating_budget` (City of Seattle Operating Budget, Socrata `8u2j-imqx`, live query at answer time)
- **Public source URL:** https://data.seattle.gov/resource/8u2j-imqx.json (OpenBudget: https://openbudget.seattle.gov/#!/year/2026/operating/0/department)
- **Queries:**
  - Total: `curl -sS --get 'https://data.seattle.gov/resource/8u2j-imqx.json' --data-urlencode '$select=sum(approved_amount) as total,count(*) as rows' --data-urlencode '$where=fiscal_year=2026'` → total 7311905121.57, rows 7622
  - Utility context: `curl -sS --get 'https://data.seattle.gov/resource/8u2j-imqx.json' --data-urlencode '$select=department,sum(approved_amount) as total' --data-urlencode '$where=fiscal_year=2026 AND department in("Seattle City Light","Seattle Public Utilities")' --data-urlencode '$group=department'`
- **Grain / measure:** fiscal year total and department totals; sum(`approved_amount`)
- **Check:** FY2026 total ≈ $7.312B over 7,622 rows and City Light ≈ $1.30B / SPU ≈ $1.21B all match the skill's known validation checks (as of June 2026)
- **Source (populations):** `washington.ofm_population` (OFM April 1 Official Population Estimates, snapshot `2025-04-01`)
- **Public source URL:** https://ofm.wa.gov/data-research/population-demographics/estimates/april-1-official/
- **File / filter:** `jurisdictions/washington/data/ofm-population/2025-04-01/normalized/population-estimates.jsonl`, filter `value_kind="estimate"`, `estimate_date="2025-04-01"`, `row_type="city_town"`, jurisdiction in (Seattle, Bellevue) → Seattle 816,600 (known check passes), Bellevue 158,000
- **Bellevue budget coverage check:** Bellevue is not among the reviewed governments in `washington.fit_filed_actuals` (Spokane, Tacoma, Walla Walla, Vancouver, Everett, King/Pierce/Snohomish counties, Sound Transit, KCRHA, Seattle SD No. 1, Evergreen SD), and no Bellevue jurisdiction skill exists in this repo — hence no Bellevue budget claim
- **Official path for the missing half:** City of Bellevue adopted budget documents; SAO FIT portal https://portal.sao.wa.gov/FIT/
- **Caveats:** approved operating budget, not actual spending; FY2026 budget divided by an April 1, 2025 resident estimate; per-resident values across cities are not directly comparable where service responsibilities and budget frames differ; population figures are resident denominators only
