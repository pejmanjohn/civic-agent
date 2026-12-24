---
case: spokane-police-vs-housing
surface: plugin
answer_mode: partial
session: fresh
---

## Conclusion

I can't give you a source-backed police-vs-housing dollar comparison for the City of Spokane yet. The accepted source for Spokane (the State Auditor's Financial Intelligence Tool, filed annual actuals) is reviewed at the whole-government TOTALS level only — department and category breakdowns (police, housing, homelessness) are not yet reviewed claims in this repo, and I won't improvise those numbers. What I can give you: Spokane's total filed actual spending and revenue (below), plus the exact official path to the police-vs-housing breakdown.

One more thing worth knowing before you follow that path: "housing and homelessness" spending is rarely one line in any city's books. It typically spans multiple city funds and federal grant programs (e.g., CDBG/HOME/Continuum of Care pass-throughs), and city spending alone doesn't capture what the county or state spends in Spokane. A police line item vs a single "homelessness" line item will almost always undercount the housing side. And even a clean dollar comparison can't tell you whether either dollar is well spent — that's an outcomes question these financial filings can't answer.

## Numbers

City of Spokane, filed annual actuals (FIT headline basis, excludes internal service funds):

| Year | Total revenues | Total expenditures |
|---|---|---|
| 2024 (most recent complete filed year) | $729,876,646 | $648,638,448 |
| 2025 (early-cycle PARTIAL filing) | $752,751,790 | $673,269,718 |

- These are whole-government totals — police, housing, and everything else combined. No category split is claimable from this source yet.
- 2025 values come from the June 2026 filing-milestone snapshot and will move in later revisions; treat them as partial.

## How to read this

- **Filed actuals, not a budget.** These are actual revenues and expenditures as filed with the Washington State Auditor, not Spokane's adopted budget. Don't mix them numerically with adopted-budget figures.
- **Basis caveat.** The FIT headline basis excludes internal service funds and can differ up to ~16% from all-funds totals.
- **The breakdown you actually want — official path:**
  1. **FIT portal category views**: https://portal.sao.wa.gov/FIT/ — search "City of Spokane" and open its financial profile; FIT displays filed expenditures by BARS category (public safety, housing/community services, etc.). Those category views exist officially but are not yet reviewed claims in this repo.
  2. **City of Spokane's own adopted budget book**: the city's official budget pages at https://my.spokanecity.org/budget/ carry the department-level (Police Department) and program-level (housing/homeless services, CDBG/HOME) detail, for both adopted and actual figures.
- **Fragmentation warning for the homelessness side:** city police spending is one department in one government; homelessness/housing spending in the Spokane area splits across city funds, federal grants administered by the city, and county/state programs. Compare like with like, and expect the housing number to depend heavily on what you count.
- **No outcome claims:** spending totals — whichever side is bigger — say nothing about effectiveness of policing or of housing programs. That would need service-level and outcome data neither this source nor a budget book provides.

## Trace

- **Source:** `washington.fit_filed_actuals` — FIT Filed Annual Actuals (reviewed governments), Washington State Auditor's Office Financial Intelligence Tool
- **Public source:** https://portal.sao.wa.gov/FIT/ (bulk extracts: https://portal.sao.wa.gov/FIT/data-extracts)
- **Snapshot:** `milestone-2025-published-2026-06-30` (FIT milestone Snapshot 33, MILE2025, created 2026-06-30)
- **Data-through:** filed year 2024 complete; filed year 2025 early-cycle partial
- **Grain:** government × year (whole-government totals only)
- **Measure:** `total_revenues`, `total_expenditures` (FIT headline basis, `filed_actuals_excl_internal_service`)
- **Filters/query logic:** read `jurisdictions/washington/data/fit-filed-actuals/milestone-2025-published-2026-06-30/normalized/government-annual-totals.jsonl`, filter `government = "City of Spokane"` (mcag 0724), years 2024 and 2025
- **Check:** snapshot `summary.json` spot checks match the source card — Spokane 2024 revenues 729,876,646 and expenditures 648,638,448; 110 government-annual-totals rows
- **Caveats:** filed actuals, not budget authority; headline basis excludes internal service funds; 2025 is early-cycle partial and will revise; department/category (police vs housing) breakdowns are not reviewed claims in this source — official drill-down path is the FIT portal category views and the City of Spokane budget book (https://my.spokanecity.org/budget/); no outcome or effectiveness conclusions from raw totals
