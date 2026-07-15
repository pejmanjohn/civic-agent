---
case: walla-walla-city-budget
surface: plugin
answer_mode: partial
session: fresh
---

Conclusion:
No accepted source in Civic Agent carries the City of Walla Walla's adopted budget, so I can't quote "the budget" itself. What I can give you, from an accepted source, is what the city actually took in and spent as filed with the Washington State Auditor: in 2024 (the latest complete filed year), the City of Walla Walla reported total revenues of about $117.5 million and total expenditures of about $96.3 million. For the adopted budget document itself, the official path is the city's own published budget and the State Auditor's Financial Intelligence Tool (FIT).

Numbers:
Filed annual actuals, City of Walla Walla (FIT headline basis, excludes internal service funds):

| Filed year | Total revenues | Total expenditures |
|-----------:|---------------:|-------------------:|
| 2015 | $73,074,578 | $59,783,133 |
| 2016 | $76,705,134 | $62,765,086 |
| 2017 | $80,822,212 | $70,221,670 |
| 2018 | $85,460,459 | $67,583,394 |
| 2019 | $90,771,226 | $78,285,586 |
| 2020 | $93,359,534 | $76,222,498 |
| 2021 | $105,696,732 | $77,231,627 |
| 2022 | $107,634,845 | $84,647,347 |
| 2023 | $109,082,502 | $90,001,108 |
| 2024 | $117,546,221 | $96,284,787 |
| 2025 (partial, early filing cycle) | $119,402,111 | $100,136,521 |

Context: the City of Walla Walla's resident population is 34,850 (OFM April 1, 2025 official estimate). A chart of the 2015-2024 trend is available on request.

How to read this:
- These are actual revenues and expenditures as filed with the State Auditor — NOT a budget. An adopted budget is a plan (budget authority); filed actuals are what happened. The two frames must not be mixed numerically without an explicit alignment recipe.
- The figures use FIT's headline basis, which excludes internal service funds and can differ up to roughly 16% from all-funds totals; cities file on a calendar-year GAAP or cash basis.
- 2025 values are early-cycle partial (the June 2026 filing milestone) and will move in later revisions — treat 2024 as the latest solid year.
- These are government-wide totals only. Fund, department, and program breakdowns are not yet reviewed claims in this source; for that detail, use the city's budget book or the FIT portal's category views.
- For the actual adopted budget: the City of Walla Walla publishes its own budget documents, and FIT (https://portal.sao.wa.gov/FIT/) lets you explore the city's filed financials interactively.

Trace:
- **Source:** `washington.fit_filed_actuals` — FIT Filed Annual Actuals (reviewed governments), Washington State Auditor's Office Financial Intelligence Tool
- **Public source:** https://portal.sao.wa.gov/FIT/ (bulk extracts: https://portal.sao.wa.gov/FIT/data-extracts)
- **Snapshot:** `milestone-2025-published-2026-06-30` (FIT milestone Snapshot 33, published 2026-06-30)
- **Data-through:** filed year 2024 complete; filed year 2025 early-cycle partial
- **Grain:** government × filed year
- **Measure:** `total_revenues`, `total_expenditures` (FIT headline basis, excludes internal service funds)
- **Filters/query logic:** read `jurisdictions/washington/data/fit-filed-actuals/milestone-2025-published-2026-06-30/normalized/government-annual-totals.jsonl`, filter `government = "City of Walla Walla"` (mcag `0773`) — 11 rows, 2015-2025
- **Check:** snapshot carries 110 government-annual rows; snapshot spot check City of Spokane 2024 revenues = 729,876,646 matches the source card; freshness is within the quarterly-milestone cadence window (snapshot published 2026-06-30)
- **Population context source:** `washington.ofm_population`, snapshot `2025-04-01` — `jurisdictions/washington/data/ofm-population/2025-04-01/normalized/population-estimates.jsonl`, row `jurisdiction = "Walla Walla"`, `row_type = "city_town"`, April 1, 2025 estimate = 34,850
- **Caveats:** filed actuals, not adopted/proposed budget authority — the mode is `partial` because the budget half of the question has no accepted source yet; headline basis excludes internal service funds; no fund/department/program detail at this grain; 2025 is partial and will revise; per-resident math uses the OFM denominator only, never FIT's population field
