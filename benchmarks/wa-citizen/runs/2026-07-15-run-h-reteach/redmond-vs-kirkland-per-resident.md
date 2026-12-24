---
case: redmond-vs-kirkland-per-resident
surface: plugin
answer_mode: partial
session: fresh
---

## Conclusion

**Redmond spends more per resident — about $2,842 vs Kirkland's $2,387 in 2024, roughly 19% more.** The twist: the two city governments spend almost exactly the same in total (Redmond $227.5M, Kirkland $230.8M in filed 2024 actuals). The per-resident gap comes almost entirely from population — Kirkland has about 21% more residents (96,710 vs 80,040 on April 1, 2024) spread over a nearly identical spending base.

The second half of your question — **what does each city spend it on** — is not yet a reviewed claim in this source. The accepted FIT filed-actuals source supports government-level totals only; department/fund/category breakdowns are not validated here, and I won't improvise them. The official drill-down path: each city's own adopted budget book (redmond.gov and kirklandwa.gov budget pages) and the category views on each city's page at the State Auditor's FIT portal, https://portal.sao.wa.gov/FIT/.

## Numbers

Filed 2024 actuals (last complete filed year), FIT headline basis:

| | City of Redmond | City of Kirkland |
|---|---|---|
| Total expenditures (2024, filed) | $227,454,593 | $230,808,061 |
| Total revenues (2024, filed) | $290,245,671 | $294,511,388 |
| Residents (OFM April 1, 2024) | 80,040 | 96,710 |
| **Spending per resident** | **~$2,842** | **~$2,387** |
| Revenue per resident | ~$3,626 | ~$3,045 |

- Per-resident gap: ~$455 per resident, Redmond ~19.1% higher.
- Using the latest OFM April 1, 2025 denominators instead (Redmond 82,380; Kirkland 97,850) the figures become ~$2,761 vs ~$2,359 — Redmond still ~17% higher. The conclusion does not depend on the denominator year.
- Early look at 2025 (PARTIAL, early filing cycle — these will move in later FIT milestone revisions): Redmond expenditures $244.6M, Kirkland $257.6M.

## How to read this

- **These are filed actuals, not budgets.** They are total revenues and expenditures as filed with the State Auditor, on FIT's headline basis, which excludes internal service funds and can differ up to ~16% from all-funds totals. Neither figure is an adopted budget number.
- **The comparison is unusually clean by cross-jurisdiction standards**: both are King County cities filing on the same basis for the same calendar year. Still, service mixes differ — which utilities each city runs as enterprises, fire/contract arrangements, and capital timing all shape a single year's total — so a per-resident gap measures spending scale, not efficiency or service quality.
- **Per-resident math uses OFM April 1 estimates, never FIT's own population field** (that field is context only). I matched 2024 spending to April 1, 2024 estimates because that date falls inside the 2024 filing year; the fiscal-year/estimate-date pairing is still an approximation, which is part of why this answer is `partial`.
- **Category breakdown is the uncovered half.** FIT publishes category views, but only government-level totals are reviewed claims in this repo. For "what does each spend it on," use each city's adopted budget book or the FIT portal's expenditure category pages for Redmond (MCAG 0425) and Kirkland (MCAG 0406).

## Trace

- **Source (spending totals):** `washington.fit_filed_actuals` — FIT Filed Annual Actuals (reviewed governments), Washington State Auditor's Office
- **Public source:** https://portal.sao.wa.gov/FIT/ (bulk extracts: https://portal.sao.wa.gov/FIT/data-extracts)
- **Snapshot:** `milestone-2025-published-2026-06-30` (FIT milestone Snapshot 33, published 2026-06-30)
- **File:** `jurisdictions/washington/data/fit-filed-actuals/milestone-2025-published-2026-06-30/normalized/government-annual-totals.jsonl`
- **Query logic:** filter rows `government = "City of Redmond"` (mcag 0425) and `government = "City of Kirkland"` (mcag 0406), `year = 2024`; measures `total_expenditures`, `total_revenues` (e.g. `grep -iE 'redmond|kirkland' government-annual-totals.jsonl`)
- **Data-through:** filed years 2015–2024 complete; 2025 early-cycle partial
- **Grain:** government × year; **Measure:** total_expenditures, total_revenues (`amount_basis = filed_actuals_excl_internal_service`)
- **Check:** snapshot rows match source-card validation values exactly — redmond_2024_revenues = 290,245,671; kirkland_2024_revenues = 294,511,388; 143 government-annual rows total
- **Source (denominator):** `washington.ofm_population` — OFM April 1 Official Population Estimates, snapshot `2025-04-01`
- **Public source:** https://ofm.wa.gov/data-research/population-demographics/estimates/april-1-official/
- **File:** `jurisdictions/washington/data/ofm-population/2025-04-01/normalized/population-estimates.jsonl`
- **Query logic:** `row_type = "city_town"`, `jurisdiction in ("Redmond", "Kirkland")`; headline uses `estimate_date = "2024-04-01"` (Redmond 80,040; Kirkland 96,710); sensitivity check uses `estimate_date = "2025-04-01"` (Redmond 82,380; Kirkland 97,850)
- **Check:** known OFM denominator checks pass (Seattle 2025 = 816,600; King County 2025 = 2,411,700; State Total 2025 = 8,115,100)
- **Derived:** per-resident = total_expenditures ÷ OFM resident estimate (computed, not published): 227,454,593 ÷ 80,040 ≈ $2,841.76; 230,808,061 ÷ 96,710 ≈ $2,386.60
- **Mode rationale:** `partial` — the per-resident comparison core claim is fully covered with compatible semantics (same government type, basis, year, unit), but (a) the "what does each spend it on" category breakdown is not a reviewed claim in `washington.fit_filed_actuals`, and (b) the fiscal-year vs estimate-date pairing is an approximation per the `budget_scale.per_capita` recipe
- **Caveats:** filed actuals, not budget authority; headline basis excludes internal service funds; residents ≠ service population; per-resident scale ≠ efficiency or service quality; 2025 figures early-cycle partial; category drill-down path is each city's budget book (redmond.gov / kirklandwa.gov) and the FIT portal category views
