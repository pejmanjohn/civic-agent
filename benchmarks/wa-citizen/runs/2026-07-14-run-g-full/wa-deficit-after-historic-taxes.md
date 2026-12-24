---
case: wa-deficit-after-historic-taxes
surface: plugin
answer_mode: partial
session: fresh
---

Conclusion:

The honest first answer is that "the shortfall" is not a single fact — it is the output of a model, and its size depends on three choices that are usually left unstated: which revenue-forecast vintage you use, whether future spending is projected at maintenance level (current services) or policy level (new commitments), and which fund scope you count (the narrow near-general-fund "Outlook" view is about half of the headline all-funds budget). Any deficit number you have heard was produced by one specific combination of those choices, and it changes when the forecast updates. What accepted sources CAN show is the arithmetic backdrop that lets a shortfall persist even after major new revenue: (1) the enacted operating budget has grown every biennium since 2013-15 — from $133.610B (2023-25) to $150.411B (2025-27), +12.6%, and 2.26x the 2013-15 level — so the base that any shortfall is measured against keeps rising; (2) General Fund actual collections this biennium are running slightly BELOW the current estimate (−$353M, partial through May 2026); and (3) the estimate itself is a moving target — this snapshot's own validation caveats document that the 2026-07-14 refresh raised the 2025-27 estimate from $45.10B to $51.27B after June 2026 forecast/legislative revisions, flipping actual-vs-estimate from +$1.04B to −$353M. Same biennium, different forecast vintage, opposite story — which is exactly why "the deficit" changes size depending on who quotes it and when. Two parts of your question are NOT supported by accepted sources and I will not fake them: whether the 2025 revenue package was "the biggest tax package in state history" (no accepted source sizes or ranks tax legislation), and the current official shortfall projection itself (it lives in the state's four-year budget outlook, which is not an accepted source here). Both official paths are named below, with labeled live-web context confirming where they live.

Numbers:

Enacted base operating budget, Total Budgeted fund view, by biennium (budget authority, not actual spending) — source card `washington.operating_budget`:

| Biennium | Enacted Total Budgeted | Change vs prior     |
|----------|-----------------------:|--------------------:|
| 2013-15  | $66.522B               | —                   |
| 2015-17  | $78.888B               | +$12.366B (+18.6%)  |
| 2017-19  | $88.274B               | +$9.386B (+11.9%)   |
| 2019-21  | $99.706B               | +$11.432B (+12.9%)  |
| 2021-23  | $121.733B              | +$22.027B (+22.1%)  |
| 2023-25  | $133.610B              | +$11.877B (+9.8%)   |
| 2025-27  | $150.411B              | +$16.801B (+12.6%)  |

(A chart of this trend is available on request.)

Fund scope matters to any shortfall claim: the same 2025-27 enacted budget is $150.411B on the Total Budgeted view but $77.858B on the narrower Outlook Funds (NGF-O) view — the near-general-fund scope where shortfall math usually runs is about half the headline number.

General Fund (001) revenue, 2025-27 biennium, PARTIAL through May 2026 — source card `washington.revenue_by_biennium`:

- Estimated revenue: $51,267,621,520
- Actual revenue collected: $50,914,382,425.63
- Actual minus estimate: −$353,239,094.37

Forecast-vintage demonstration (documented in the snapshot's own validation caveats): the prior snapshot of this same official report showed the 2025-27 estimate at $45.10B with actuals running +$1.04B ABOVE it; the 2026-07-14 refresh, after June 2026 forecast/legislative revisions, raised the estimate to $51.27B and flipped the difference to −$353M — under an unchanged data-through label.

History points the same direction: in the current report, actual collections came in below the reported estimate in 10 of the last 11 closed biennia — 2023-25: actual $103.796B vs estimate $105.730B (−$1.935B); 2021-23: −$2.653B; 2019-21: −$3.933B (only 2003-05 finished above, by $1.9M).

Context (live official web — not validated by Civic Agent):

- The current official four-year shortfall/balance projection lives in the April 2026 Budget Outlook, prepared under the Economic and Revenue Forecast Council; the outlook page describes the framework and links the full documents but does not state the figure on the page itself. https://erfc.wa.gov/budget-outlook (accessed 2026-07-15)
- One of the 2025 session's revenue bills, ESSB 5814 ("Modifying the application and administration of certain excise taxes"), was signed May 20, 2025 (Chapter 422, Laws of 2025), effective July 27, 2025, after narrow votes (27-22 Senate, 50-47 House). Sizing the full package requires the bills' fiscal notes. https://app.leg.wa.gov/billsummary?BillNumber=5814&Year=2025 (accessed 2026-07-15)

Not supported by accepted sources (official paths):

- "Biggest tax package in state history": no accepted source card totals or ranks tax legislation. Official path: the Legislature's bill pages (https://app.leg.wa.gov/) and fiscal notes (https://fnspublic.ofm.wa.gov/), plus the Department of Revenue (https://dor.wa.gov/).
- The official shortfall number: a four-year outlook product built on forecast-vintage, maintenance-vs-policy-level, and fund-scope choices. Official path: https://erfc.wa.gov/budget-outlook and OFM's budget pages (https://ofm.wa.gov/budget/).
- WHY-attribution (which caseloads, programs, or cost drivers create the gap): budget tables show growth, not causes; that analysis lives in the outlook documents and OFM budget documents.

How to read this:

- "Budget" here means budgeted/authorized appropriations (2025-27 enacted, budget version Enacted 05-20-2025), not actual spending. The 2026 supplemental exists upstream and is not yet an accepted operating-budget slice, so the enacted totals above are the pre-supplemental base.
- Revenue rows are General Fund (001) only — the narrow fund shortfall talk usually centers on — and 2025-27 values cover roughly 11 of 24 months (through May 2026). Do not read them as a full-biennium forecast or final actual.
- The budget table (all budgeted funds, budget authority) and the revenue table (General Fund 001 collections) use different frames and must NOT be subtracted from each other to compute a "deficit." That subtraction — projected revenue minus projected spending on a chosen fund scope — is exactly the modeling exercise the official four-year outlook performs, with choices this answer cannot reproduce from accepted sources.
- A shortfall after new taxes is arithmetically unremarkable when the spending base grows faster than revenue arrives: the enacted budget rose 12.6% biennium-over-biennium while current-biennium collections run slightly below even the revised (higher) estimate. But that is backdrop, not causal proof — this answer does not claim which side of the ledger "caused" the gap.
- Per the labeling wall, the two live-web context items above are official-domain facts fetched today, cited per claim, and never combined arithmetically with the accepted-source numbers.
- Freshness: revenue was observed 2026-07-14 with data through May 2026, inside its monthly-cadence window (this source publishes monthly actuals with a ~2.5-month lag, and values REVISE within an unchanged data-through label — the snapshot version matters as much as the label). The operating snapshot is the enacted budget; its card notes it is "probably behind by design" until the 2026 supplemental is accepted, which is why the enacted-base framing is stated explicitly.

Trace:

- **Source:** `washington.operating_budget` — Fiscal WA Operating Budget Summary Reports, snapshot `2025-27-enacted-2025-05-20`
- **Public source:** https://fiscal.wa.gov/statebudgets/operatingsummarycomparisonbien (current) and https://fiscal.wa.gov/statebudgets/operatingsummarygraphicprior (historical)
- **Files:** `jurisdictions/washington/data/operating-budget/2025-27-enacted-2025-05-20/normalized/historical-biennium-summary.jsonl` (trend, 7 rows) and `jurisdictions/washington/data/operating-budget/2025-27-enacted-2025-05-20/summary.json` (fund-view totals, validation checks)
- **Filters/query logic:** trend rows use period_type=biennium, budget_state=enacted, revision_scope=base, session_type=R1, budget_version=Enacted, fund_view="Total Budgeted"; fund-view comparison from summary.json `totals_by_fund_view`
- **Check:** 7 trend rows covering 2013-15 through 2025-27; historical 2025-27 overlap matches the current Total Budgeted total $150,411,096,000; Outlook Funds (NGF-O) $77,857,672,000; agency and functional-area totals reconcile per summary.json checks
- **Data-through:** 2025-27 enacted (05-20-2025); card freshness notes the 2026 supplemental exists upstream and is not an accepted slice
- **Source:** `washington.revenue_by_biennium` — Fiscal WA Revenue by Biennium (General Fund 001), snapshot `2025-27-revenue-through-2026-05`
- **Public source:** https://fiscal.wa.gov/Revenue/RevenueGeneral.aspx
- **File:** `jurisdictions/washington/data/revenue-by-biennium/2025-27-revenue-through-2026-05/normalized/general-fund-revenue-by-biennium.jsonl` (12 rows) and `.../summary.json` (validation checks, revision caveat)
- **Filters/query logic:** fund="General Fund (001)"; measures estimated_revenue, actual_revenue, actual_minus_estimate; 2025-27 row flagged actual_data_status=partial
- **Check:** 12 biennium rows, 2003-05 through 2025-27; detail totals reconcile to statewide totals (`detail_totals_match_statewide_totals: true`); summary.json caveats document the $45.10B → $51.27B estimate revision (difference +$1.04B → −$353M) at the 2026-07-14 refresh
- **Data-through:** Actual Data Through May 2026; snapshot fetched 2026-07-14; card cadence ~monthly with ~75-day lag — current as of 2026-07-15
- **Grain:** biennium (both sources); **Measures:** budgeted_amount (operating); estimated_revenue, actual_revenue, actual_minus_estimate (revenue)
- **Live web context (lane 2, official domains, not validated):** https://erfc.wa.gov/budget-outlook (accessed 2026-07-15); https://app.leg.wa.gov/billsummary?BillNumber=5814&Year=2025 (accessed 2026-07-15)
- **Caveats:** budget authority is not actual spending; revenue is General Fund (001) only and 2025-27 is partial through May 2026; report estimates REVISE within an unchanged data-through label, so cite the snapshot version, not just the label; the budget and revenue tables use incompatible frames and were never subtracted; no accepted source covers the four-year outlook projection, tax-package totals or rankings, or causal attribution — official paths named above
