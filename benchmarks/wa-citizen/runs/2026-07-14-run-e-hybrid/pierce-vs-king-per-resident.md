---
case: pierce-vs-king-per-resident
surface: repo-skills+lane2
answer_mode: exact
session: fresh
---

**Conclusion**

King County spends substantially more per resident than Pierce County — roughly 2.4 times more. For 2024, the latest complete filed year, King County's actual expenditures worked out to about **$2,234 per resident**, versus about **$928 per resident** for Pierce County. Early-cycle 2025 filings show the same pattern (~$2,430 vs ~$974, partial). This is one of the rare cross-county comparisons Civic Agent can make as `exact`, because both counties' numbers come from the same filed-actuals source on the same accounting basis.

**Numbers** (filed actual expenditures, FIT headline basis, excludes internal service funds)

| Year | King County expenditures | King pop (OFM Apr 1) | King $/resident | Pierce County expenditures | Pierce pop (OFM Apr 1) | Pierce $/resident |
|---|---|---|---|---|---|---|
| 2024 | $5,312,711,000 | 2,378,100 | **$2,234** | $883,659,316 | 952,600 | **$928** |
| 2025 (partial) | $5,860,085,000 | 2,411,700 | ~$2,430 | $935,060,631 | 959,900 | ~$974 |

**How to read this**

- These are **actual expenditures as filed** with the Washington State Auditor — real money spent, not adopted budgets. (King County's adopted 2026–2027 biennial budget is $20.16B and Pierce County's is $3.50B, but those are budget-authority frames and are not used in this per-resident math.)
- The gap does not mean Pierce County is "cheaper government" for the same services. King County runs large regional operations most counties don't — Metro Transit (~$1.5B budgeted in FY2026 alone), regional wastewater, Public Health – Seattle & King County. Per-resident spending reflects **different service responsibilities**, not efficiency.
- Denominators are official OFM April 1 resident population estimates matched to the filed year (2024 estimates for 2024 actuals). They are residents, not service population.
- 2025 filed values are early-filing-cycle **partial** and may be revised; the 2024 comparison is the reliable one.
- King County files in round thousands, so its figures are slightly less precise than Pierce County's.

**Trace**

- **Source cards:** `washington.fit_filed_actuals` (numerators, both counties); `washington.ofm_population` (denominators). Context only, no math: `king_county.adopted_budget`, `pierce_county.open_budget` (2026–2027 biennial total $3,500,588,070, verified 2026-07-13).
- **Public sources:** https://portal.sao.wa.gov/FIT/ (SAO Financial Intelligence Tool); https://ofm.wa.gov/data-research/population-demographics/estimates/april-1-official/
- **Snapshots:** FIT `milestone-2025-published-2026-06-30` (Snapshot 33, MILE2025, created 2026-06-30); OFM `2025-04-01`.
- **Data-through:** filed years 2015–2024 complete; 2025 partial (early filing cycle). OFM estimates through April 1, 2025.
- **Grain / measure:** government × year, `total_expenditures`; population: county × estimate year.
- **Query logic:** `government-annual-totals.jsonl` filtered to "King County, Washington" (mcag 0127) and "Pierce County, Washington" (mcag 0152), years 2024–2025; `population-estimates.jsonl` filtered to county rows, estimate dates 2024-04-01 / 2025-04-01. Per-resident = expenditures ÷ same-year OFM population.
- **Checks:** both counties present with complete 2015–2025 year coverage in snapshot `summary.json`; King County 2025 pop 2,411,700 and Pierce County 2025 pop 959,900 match the router's known OFM denominator checks. Per-recipe denominator wall: OFM used, never the FIT `fit_population` field.
- **Caveats:** amount basis is FIT headline (excludes internal service funds), identical for both counties; not budgets, not checkbook transactions; 2025 partial; King County files in round thousands; service-scope differences (Metro Transit, regional wastewater, public health) mean per-resident values measure spending scale, not comparable value-for-money.
- **Lane 2 citations:** none used — the answer stays within accepted-source boundaries.

**Answer mode: `exact`** — both claims come from one accepted source with compatible amount basis, period type, government scope, and geography basis, plus an accepted matching-year population denominator.
