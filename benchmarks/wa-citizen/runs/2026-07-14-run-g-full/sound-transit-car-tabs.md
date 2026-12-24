---
case: sound-transit-car-tabs
surface: plugin
answer_mode: exact
session: fresh
---

Conclusion:
In 2024, the latest complete filed year, Sound Transit took in about **$2.60 billion** in total revenues and spent about **$1.39 billion** in total expenditures, as filed with the Washington State Auditor. Filed revenues have grown from about $910 million in 2015 to about $2.6 billion in 2024 (roughly 2.9x), and filed expenditures from about $354 million to about $1.39 billion over the same span. One thing this source cannot tell you: how much of that revenue comes specifically from your car tabs (the motor vehicle excise tax) versus sales tax, property tax, fares, grants, or bonds — that breakdown is not a reviewed claim here, and the official path for it is Sound Transit's own financial plan and annual report (soundtransit.org) or the revenue-category views on the FIT portal (https://portal.sao.wa.gov/FIT/).

Numbers:
Sound Transit filed annual actuals (FIT headline basis, dollars; Sound Transit files in round thousands):

| Year | Total revenues | Total expenditures |
|------|---------------:|-------------------:|
| 2015 | $910,463,197 | $353,958,000 |
| 2016 | $969,656,000 | $422,893,000 |
| 2017 | $1,674,157,000 | $738,247,000 |
| 2018 | $1,987,078,000 | $536,949,000 |
| 2019 | $2,149,583,000 | $595,504,000 |
| 2020 | $2,131,434,000 | $616,343,000 |
| 2021 | $2,398,956,000 | $698,896,000 |
| 2022 | $2,554,058,000 | $762,094,000 |
| 2023 | $2,616,474,000 | $1,219,143,000 |
| 2024 | $2,599,304,000 | $1,385,233,000 |
| 2025* | $2,918,164,000 | $1,481,881,000 |

\* 2025 is early-filing-cycle PARTIAL data and will change in later milestone revisions — do not treat it as final.

A chart of this trend is available on request.

How to read this:
- These are **actual revenues and expenditures as filed** with the State Auditor's Office — real money in and money out, not Sound Transit's adopted budget or its capital plan.
- The big jump in revenues starting 2017 coincides with the first full collection year after voters approved the ST3 measure in November 2016; this source states the totals, not the cause — the measure-level attribution comes from Sound Transit's own documents, not from these filed totals.
- Revenues have run well above expenditures on this basis every year. Do NOT read that gap as "profit" or as money unspent by choice: the FIT headline basis is a specific accounting view, and without the category detail (capital projects, debt service, operations — not a reviewed claim here) the gap is not a verdict on anything.
- The FIT headline basis **excludes internal service funds** and can differ up to ~16% from all-funds totals you might see in Sound Transit's own annual report.
- Your specific question about car tabs: the MVET is one of several Sound Transit revenue streams; how many of these dollars are car-tab dollars requires Sound Transit's financial plan / annual report or the FIT portal's revenue-category drill-down — neither is a reviewed claim in this source yet.

Trace:
- Source: `washington.fit_filed_actuals` — FIT Filed Annual Actuals (reviewed governments), Washington State Auditor's Office Financial Intelligence Tool
- Public source: https://portal.sao.wa.gov/FIT/ (Sound Transit, MCAG 0987; official bulk extracts at https://portal.sao.wa.gov/FIT/data-extracts)
- Snapshot: `milestone-2025-published-2026-06-30` (FIT milestone Snapshot 33, code MILE2025, published 2026-06-30)
- Data-through: filed year 2025 (early-cycle PARTIAL); filed years 2015-2024 complete. Snapshot age is within the source's quarterly-milestone cadence window, so no refresh is required.
- Grain: government x year (annual totals)
- Measure: `total_revenues`, `total_expenditures` (FIT headline basis, `filed_actuals_excl_internal_service`)
- Filters/query logic: read `jurisdictions/washington/data/fit-filed-actuals/milestone-2025-published-2026-06-30/normalized/government-annual-totals.jsonl`, filter `government = "Sound Transit"` (mcag `0987`) — executed as `grep -i "sound transit" .../government-annual-totals.jsonl`; 11 rows returned (2015-2025)
- Check: spot check passed — Sound Transit 2024 `total_revenues` = 2,599,304,000 matches the source card's `validation_checks.sound_transit_2024_revenues`; snapshot `summary.json` reports 110 government-annual rows with Sound Transit covered 2015-2025
- Caveats: filed actuals, NOT a budget; headline basis excludes internal service funds (up to ~16% different from all-funds totals); Sound Transit files in round thousands; 2025 is early-cycle partial; no revenue-category or spending-category breakdown is claimable from this source (car-tab/MVET share, capital vs operations, debt service) — official path is Sound Transit's financial plan and annual report or the FIT portal category views; totals alone support no service-quality or value-for-money conclusion
