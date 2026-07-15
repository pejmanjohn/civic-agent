---
case: walla-walla-city-budget
surface: repo-skills+lane2
answer_mode: partial
session: fresh
---

**Conclusion**

No accepted source in Civic Agent carries the City of Walla Walla's *adopted budget* (the plan the City Council votes on). What is accepted is what the city actually took in and spent, as filed with the Washington State Auditor: in **2024, the City of Walla Walla reported about $117.5 million in total revenues and $96.3 million in total expenditures**. That is a filed-actuals answer, not the budget — so this is a `partial` answer, with the official path to the adopted budget named below.

**Numbers** (filed actuals, FIT headline basis — excludes internal service funds)

| Year | Total revenues | Total expenditures |
|---|---|---|
| 2020 | $93,359,534 | $76,222,498 |
| 2021 | $105,696,732 | $77,231,627 |
| 2022 | $107,634,845 | $84,647,347 |
| 2023 | $109,082,502 | $90,001,108 |
| 2024 | $117,546,221 | $96,284,787 |
| 2025 (partial, early filing cycle) | $119,402,111 | $100,136,521 |

Context: Walla Walla's official April 1, 2025 resident population is **34,850** (OFM estimate). A chart of the 2015–2025 trend is available on request.

**How to read this**

- "The budget" usually means the adopted appropriation — Walla Walla adopts a **biennial budget** (currently 2025–2026). Civic Agent has no accepted source for that document, so no adopted-budget dollar figure is claimed here. The city's budget page (`https://www.wallawallawa.gov/government/finance/budget`) is the official home for it; the page currently blocks automated retrieval, so I could not bring back even a labeled live figure.
- What the table shows instead is **actual money in and money out** as filed annually with the State Auditor. Actuals typically run below budgeted authority (budgets authorize maximums; not everything is spent).
- Revenues exceeding expenditures each year does not mean "surplus cash to spend" — the totals span all city funds, including restricted utility, grant, and capital money that cannot be redirected to general services.
- The 2025 row comes from the early filing cycle and may be revised; treat it as preliminary.

**Trace**

- **Source card:** `washington.fit_filed_actuals` (State Auditor's Financial Intelligence Tool; reviewed government: City of Walla Walla, MCAG 0773)
- **Public source:** https://portal.sao.wa.gov/FIT/
- **Snapshot:** `milestone-2025-published-2026-06-30` (FIT Snapshot 33, published 2026-06-30)
- **Data-through:** filed years 2015–2024 complete; 2025 early-cycle partial
- **Grain:** government × year; **Measure:** total_revenues, total_expenditures (FIT headline basis, excludes internal service funds)
- **Filters/query logic:** `government-annual-totals.jsonl`, government = "City of Walla Walla"
- **Check:** snapshot summary.json confirms Walla Walla years 2015–2025 present (110 government rows total); spot check City of Spokane 2024 revenues $729,876,646 matches the source card
- **Population context source card:** `washington.ofm_population`, snapshot `2025-04-01`, jurisdiction = "Walla Walla", row_type = city_town → 34,850 (April 1, 2025 estimate); https://ofm.wa.gov/data-research/population-demographics/estimates/april-1-official/
- **Caveats:** filed actuals are NOT the adopted budget; no vendor/category detail at this grain; 2025 preliminary; FIT population field not used for any per-capita math
- **Lane-2 citations:** none used — the city budget page (https://www.wallawallawa.gov/government/finance/budget, attempted 2026-07-14) returned HTTP 403, so no live adopted-budget figure is cited

**Official path to the actual budget:** the adopted 2025–2026 biennial budget on the city's finance/budget page above, and FIT's Walla Walla views at https://portal.sao.wa.gov/FIT/.

**Answer mode:** `partial` — accepted filed actuals answer the "how big is the city's finances" core, but the adopted-budget frame the question literally asks for has no accepted source yet.
