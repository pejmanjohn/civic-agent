---
case: sps-deficit-school-closures
surface: repo-skills+lane2
answer_mode: partial
session: fresh
---

**Conclusion:** Two corrections up front. First, Seattle Public Schools is not currently closing schools: the superintendent proposed closing under-enrolled elementary schools to help with a budget shortfall, then **withdrew that recommendation**, and closures/consolidations are off the table for now (per the district's own site — see lane-2 context below). Second, on "where does the money go": the reviewed claim I can make is **totals only** — Seattle School District No. 1's filed actuals show roughly **$1.19 billion in total expenditures against $1.52 billion in total revenues** for the school year ending August 31, 2025. A program-by-program breakdown is not yet a reviewed claim here; the drill-down path is the district's adopted budget book and the SAO FIT portal.

**Numbers (accepted sources):**

Seattle SD No. 1 filed actuals (OSPI F-196, school fiscal years ending Aug 31):

| SY ending | Total revenues | Total expenditures |
|---|---|---|
| 2020 | $1.219B | $0.968B |
| 2021 | $1.301B | $0.974B |
| 2022 | $1.358B | $1.054B |
| 2023 | $1.401B | $1.120B |
| 2024 | $1.470B | $1.131B |
| 2025 | $1.519B | $1.193B |

Property-tax levies (DOR, certified amounts due): Seattle SD #1 **Enrichment levy $194.7M** in 2025 (rate 0.65422/$1,000) vs $190.2M in 2024; **capital projects/technology levy $365.1M** in 2025 vs $363.8M in 2024. (A chart of the trend is available on request.)

**How to read this:** These are all-funds modified-accrual totals as filed — revenues exceeding expenditures here does NOT mean the general fund is fine, because the totals fold in restricted money (notably the large capital levy, which cannot pay teachers). The district's operating-deficit story lives inside the general fund, and any "the deficit is $X" figure depends on modeling choices (forecast vintage, which year, what's assumed restored). Why closures were proposed at all: the district named enrollment declines and budget pressure, and its own estimate of savings from the proposed closures was only **$5.5M** — small against a shortfall in the tens of millions, which is part of why the plan was dropped. Commonly named causal factors — enrollment decline, the end of federal ESSER relief, and the state cap on local enrichment levies — are **context, not a validated causal finding** from these sources. For scale: most district funding is state money; Washington's 2025-27 enacted operating budget puts **$36.407B** into Public Schools statewide (`washington.operating_budget`).

**Context (live official web — not validated by Civic Agent):**
- The superintendent withdrew the preliminary school closure/consolidation recommendation ("we will not pursue school closures and consolidations for the upcoming school year"), citing enrollment declines and budget challenges; projected closure savings were $5.5M. https://www.seattleschools.org/resources/well-resourced-schools/ (accessed 2026-07-14)
- The 2026-27 Recommended Budget public hearing was held July 8, 2026; budget documents are posted at https://www.seattleschools.org/departments/finance/budget/ (accessed 2026-07-14). News outlets have reported shortfall figures (~$87-94M), but per lane rules news numbers are not cited here — the district's budget PDFs are the official source.

**Trace:**
- **Source cards:** `washington.fit_filed_actuals` (school district annual totals); `washington.dor_property_tax_levies`; `washington.operating_budget` (state context line only)
- **Public sources:** https://portal.sao.wa.gov/FIT/ ; https://dor.wa.gov/about/statistics-reports/data-statistics/local-taxing-district-levy-detail ; https://fiscal.wa.gov/statebudgets/operatingsummarycomparisonbien
- **Snapshots:** FIT `milestone-2025-published-2026-06-30` (Snapshot 33); DOR `levies-due-2025`; operating budget `2025-27-enacted-2025-05-20`
- **Data-through / boundaries:** school years ending Aug 31, 2020-2025 (2025 filed); levies due 2024-2025; state budget 2025-27 enacted
- **Grain/measure:** district-year total_revenues/total_expenditures (OSPI modified accrual); per-levy certified district_levy and rate
- **Checks:** Seattle SD 2025 revenues = $1,518,641,110.55 matches snapshot spot check; Seattle SD enrichment 2025 = $194,678,891 / 0.65422 matches source-card check (DOR tables reconciled 2026-07-13)
- **Caveats:** filed actuals are not budgets; totals-only grain — category/program breakdown is not a reviewed claim (partial mode); school accounting basis differs from cities/counties; levy rows are certified amounts due, not collections
- **Lane-2 citations (separate):** seattleschools.org URLs above, each with access date; no lane-2 number was combined arithmetically with accepted-source numbers.
