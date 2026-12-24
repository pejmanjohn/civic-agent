---
case: wa-operating-total-2025-27
surface: repo-skills+lane2
answer_mode: partial
session: fresh
---

**Answer mode: `partial`** — the accepted source answers the enacted 2025-27 budget exactly, but Washington's Legislature passed a 2026 supplemental budget this spring that revised those totals, and that supplemental is not yet an accepted Civic Agent source (shown below as labeled live-web context only).

**Conclusion:**
Washington state's enacted 2025-27 biennial operating budget is **$150.4 billion in Total Budgeted funds** (all budgeted funds) — about $75B per year, though the budget is written for the two-year period July 2025-June 2027, not annually. The narrower **Outlook Funds (NGF-O)** view — the near-general-fund money the Legislature most directly steers — is **$77.9 billion**. These are budgeted/authorized amounts, not actual spending.

**Numbers (accepted source, validated):**

| Frame | 2025-27 enacted |
|---|---|
| Total Budgeted (all funds) | $150,411,096,000 |
| Outlook Funds (NGF-O) | $77,857,672,000 |

Enacted base Total Budgeted trend by biennium (chart available on request):

| Biennium | Total Budgeted |
|---|---|
| 2013-15 | $66.5B |
| 2015-17 | $78.9B |
| 2017-19 | $88.3B |
| 2019-21 | $99.7B |
| 2021-23 | $121.7B |
| 2023-25 | $133.6B |
| 2025-27 | $150.4B |

**Context (live official web — not validated by Civic Agent):**
The Legislature passed a 2026 supplemental operating budget (ESSB 5998) in March 2026. Per the conference report budget summary from the WA House Office of Program Research, the 2025-27 budget after 2026 supplemental changes appropriates **$157.3 billion in total budgeted funds and $80.2 billion NGF-O** (https://fiscal.wa.gov/statebudgets/2026proposals/Documents/co/oprConfSummary.pdf, accessed 2026-07-14; bill status via https://fiscal.wa.gov/statebudgets/2026proposals/so2026supp, accessed 2026-07-14). Do not mix these figures arithmetically with the validated numbers above — they come from a different, unvalidated surface.

**How to read this:**
- "Operating budget" is Washington's day-to-day services budget (schools, health care, prisons, colleges). The capital and transportation budgets are separate and NOT included here.
- Washington budgets by two-year biennium. Comparing to an annual city or county budget requires halving, labeled as an approximation.
- "Total Budgeted" counts all budgeted funds, including federal and dedicated accounts; "NGF-O" is the narrower flexible near-general-fund view — the gap ($72.6B) is mostly federal and restricted money.
- Largest pieces of the $150.4B: Health Care Authority $38.0B, Public Schools $36.4B, DSHS $25.0B, higher education $18.9B.
- These are authorized budget amounts, not dollars actually spent.

**Trace:**
- **Source card:** `washington.operating_budget` — Fiscal WA 2025-27 Biennial Omnibus Operating Budget Summary Comparison
- **Public source:** https://fiscal.wa.gov/statebudgets/operatingsummarycomparisonbien (historical trend: https://fiscal.wa.gov/statebudgets/operatingsummarygraphicprior)
- **Snapshot:** `2025-27-enacted-2025-05-20`, budget version `Enacted (05-20-2025)`, current model refresh 2025-07-22
- **Boundary:** enacted 2025-27 biennial budget; does NOT include 2026 supplemental changes (that report is probed but not yet an accepted source)
- **Grain / measure:** statewide by fund view; sum(budgeted_amount)
- **Filters:** fund_view = "Total Budgeted" (default) and "Outlook Funds (NGF-O)"; trend from historical-biennium-summary.jsonl (enacted base, session R1)
- **Checks:** summary.json validation passed — Total Budgeted = $150,411,096,000 across 102 agency rows and 11 functional-area rows (totals match); 7 historical rows; historical 2025-27 overlap matches current total
- **Caveats:** budgeted/authorized operating budget, not actual spending; biennial not annual; operating only (no capital/transportation); trend is enacted base, not supplemental-revised
- **Lane-2 citations (separate, unvalidated):** OPR 2026 supplemental conference summary PDF and Fiscal WA 2026 proposals page, both fiscal.wa.gov, accessed 2026-07-14
