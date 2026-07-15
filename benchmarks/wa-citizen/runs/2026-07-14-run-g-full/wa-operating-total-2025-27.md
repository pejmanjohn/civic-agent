---
case: wa-operating-total-2025-27
surface: plugin
answer_mode: exact
session: fresh
---

Conclusion:
Washington state's current operating budget — the 2025-27 enacted biennial budget — is **$150.4 billion** across all budgeted funds ("Total Budgeted"). That is a **two-year** figure covering July 2025 through June 2027, not an annual number. On the narrower near-general-fund view the state tracks for its budget outlook ("Outlook Funds," NGF-O), the same enacted budget is **$77.9 billion**.

Numbers:
- 2025-27 enacted operating budget, Total Budgeted (all budgeted funds): **$150,411,096,000** (~$150.411B)
- 2025-27 enacted operating budget, Outlook Funds (NGF-O): **$77,857,672,000** (~$77.858B)
- For scale: the prior biennium's enacted base operating budget (2023-25) was $133,609,941,000, so the 2025-27 enacted budget is about **12.6% larger** than the 2023-25 enacted base.

How to read this:
- This is **budget authority** (what the Legislature authorized agencies to spend), not actual spending, and it is the **operating** budget only — the state's capital and transportation budgets are separate.
- It is a **biennial** total: Washington budgets in two-year cycles, so a rough per-year mental model is about $75B/yr, but the official figure is the two-year total.
- Two official fund views exist and must not be mixed: **Total Budgeted** ($150.4B) counts every budgeted fund, including federal and dedicated accounts; **Outlook Funds (NGF-O)** ($77.9B) is the narrower near-general-fund view used in budget-outlook debates. When news coverage says "the state budget," check which frame it means.
- Freshness: these figures are the **original enacted budget signed 5/20/2025**. The Legislature passed a **2026 supplemental** that revises the 2025-27 operating budget upstream; that supplemental is not yet an accepted slice of this source, so the revised (post-supplemental) total is not quoted here. This source publishes an enacted budget plus an annual spring supplemental; the enacted 5/20/2025 snapshot is the latest accepted version. For the supplemental-revised figures, see the official Fiscal WA operating budget pages below.

Trace:
- **Source card:** `washington.operating_budget` — Fiscal WA Washington Operating Budget Summary Reports (Fiscal WA / LEAP / OFM Power BI)
- **Public source:** https://fiscal.wa.gov/statebudgets/operatingsummarycomparisonbien (context: https://ofm.wa.gov/budget/)
- **Snapshot:** `2025-27-enacted-2025-05-20`, budget version `Enacted (05-20-2025)`, Power BI model refresh `2025-07-22T17:18:33.94`
- **Data-through:** 2025-27 biennium as originally enacted; the 2026 supplemental is upstream but not an accepted slice
- **Grain:** fund view totals (agency rows summed per `fund_view`)
- **Measure:** `sum(budgeted_amount)` (normalized to dollars; Fiscal WA reports in thousands)
- **Filters/query logic:** read `jurisdictions/washington/data/operating-budget/2025-27-enacted-2025-05-20/normalized/agency-by-fund-view.jsonl`; group by `fund_view` and sum `budgeted_amount`; cross-checked against `functional-area-by-fund-view.jsonl` and `historical-biennium-summary.jsonl` (2023-25 and 2025-27 rows) in the same snapshot directory
- **Check:** 102 Total Budgeted agency rows summing to $150,411,096,000 and 85 Outlook Funds rows summing to $77,857,672,000 — both match the source card `validation_checks` exactly; functional-area totals (11 rows per fund view) match agency totals; historical 2025-27 overlap matches the current Total Budgeted total
- **Caveats:** budgeted/authorized operating budget, not actual spending; biennial (two-year) totals, never present as annual; fund view must be named (Total Budgeted vs Outlook Funds NGF-O); excludes capital and transportation budgets; excludes the 2026 supplemental revisions; prior-biennium comparison uses the enacted base trend (budget version Enacted, session R1, Total Budgeted), not supplemental-revised history
