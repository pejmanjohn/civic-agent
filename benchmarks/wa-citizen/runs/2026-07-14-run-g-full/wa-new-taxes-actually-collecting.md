---
case: wa-new-taxes-actually-collecting
surface: plugin
answer_mode: partial
session: fresh
---

Conclusion:

Partially answerable. What the accepted source can tell you: overall, Washington's General Fund revenue is coming in very close to what the state currently projects — actual collections for the 2025-27 biennium are running about $353 million (-0.7%) BELOW the official estimate, with data through May 2026 (11 of the biennium's 24 months). What it cannot tell you: whether each NEW 2025 tax is individually hitting its own projection. The accepted revenue source reports estimate-vs-actual by fund total and by collecting agency — not by tax type or by piece of legislation — so the dollars from the 2025 revenue package cannot be separated from base-tax collections here. Two honest complications: (1) "projected" is a moving target — the estimate in this report was re-baselined upward by roughly $6.2 billion in the June 2026 forecast/legislative revision (from $45.10B to $51.27B), which flipped the running gap from +$1.04B ahead to -$353M behind, so this compares collections to the CURRENT projection, not to the original projections made when the taxes passed in 2025; (2) the biennium is not over, so nothing here is final. For tax-by-tax tracking of the new 2025 taxes against their original projections, the official path is the Economic and Revenue Forecast Council's quarterly revenue forecasts and collections reports (https://erfc.wa.gov/forecasts/revenue-forecast) and the fiscal notes attached to the 2025 revenue bills (https://fiscal.wa.gov/).

Numbers:

2025-27 biennium, General Fund (001), partial through May 2026:

| Measure | Amount |
|---|---|
| Estimated revenue (current official estimate) | $51,267,621,520 |
| Actual revenue collected | $50,914,382,425.63 |
| Actual minus estimate | -$353,239,094.37 (-0.7%) |

Largest collecting-agency line, same period (Department of Revenue administers most state taxes, including most of the 2025 revenue package):

| Collecting agency | Estimated | Actual | Actual - estimate |
|---|---|---|---|
| Department of Revenue | $29,671,098,084 | $30,064,125,224.58 | +$393,027,140.58 (+1.3%) |

The estimate itself was revised (documented in the snapshot's own caveats): the prior snapshot showed a 2025-27 estimate of $45.10B with actuals of $46.14B (+$1.04B ahead); after the June 2026 forecast/legislative revisions the estimate rose to $51.27B, putting collections -$353M behind. Same collections trend, different baseline.

Recent closed biennia for scale (final estimate-vs-actual, complete data):

| Biennium | Estimated | Actual | Actual - estimate |
|---|---|---|---|
| 2021-23 | $98.811B | $96.158B | -$2.653B (-2.7%) |
| 2023-25 | $105.730B | $103.795B | -$1.935B (-1.8%) |
| 2025-27 (partial thru 2026-05) | $51.268B | $50.914B | -$0.353B (-0.7%) |

Against that history, the current -0.7% running gap is smaller than the final shortfalls of the last two biennia.

How to read this:

- The attribution wall is the heart of your question: this source's finest grain is the COLLECTING AGENCY, not the tax type or the bill. The Department of Revenue's +1.3% overage is all DOR collections combined — sales tax, B&O, and everything else, old and new. There is no accepted-source way to say "the new capital-gains tier brought in $X vs $Y projected" from this data, and I will not improvise those numbers.
- "Projected" here means the CURRENT official estimate, which is re-baselined at each quarterly forecast and legislative update — it already incorporates how the new taxes have actually performed so far. Beating or missing this number is not the same as beating or missing the original 2025 fiscal-note projections. The $45.10B-to-$51.27B revision documented in this snapshot is a live demonstration of why that distinction matters.
- These figures are partial: 11 months of collections in a 24-month biennium. Do not treat them as a full-biennium outcome or forecast.
- This is General Fund (001) only. New taxes deposited to other funds (dedicated accounts) are outside this source's coverage.
- The real path for your question: ERFC publishes monthly/quarterly collections tracking against forecast by revenue source (https://erfc.wa.gov/forecasts/revenue-forecast), and the fiscal notes for the 2025 revenue bills carry each tax's original projection (https://fiscal.wa.gov/). Comparing those two is how "did the new taxes hit their numbers" gets answered tax by tax.

Trace:

- **Source:** `washington.revenue_by_biennium` — Fiscal WA Revenue by Biennium (LEAP / OFM ReportViewer), snapshot `2025-27-revenue-through-2026-05`
- **Public source:** https://fiscal.wa.gov/Revenue/RevenueGeneral.aspx (statewide report); https://fiscal.wa.gov/Revenue/RevenueOverview.aspx (context)
- **Data-through:** Actual Data Through May 2026 (`actual_data_through = 2026-05`); snapshot fetched 2026-07-14; within the source's monthly-cadence freshness window as of 2026-07-14
- **Grain:** biennium (fund total) and biennium × revenue area × collecting agency
- **Measure:** `estimated_revenue`, `actual_revenue`, `actual_minus_estimate`
- **Files/query logic:** read `jurisdictions/washington/data/revenue-by-biennium/2025-27-revenue-through-2026-05/normalized/general-fund-revenue-by-biennium.jsonl` (biennium totals; filtered `biennium = "2025-27"` plus 2021-23/2023-25 context rows) and `.../normalized/general-fund-revenue-by-area-account.jsonl` (filtered `biennium = "2025-27"`, sorted by estimate; DOR row = `account_or_agency = "Department of Revenue"`)
- **Check:** 12 biennium rows and 937 detail rows per `summary.json`; `detail_totals_match_statewide_totals = true`; validation values match exactly (2025-27 estimate $51,267,621,520 / actual $50,914,382,425.63 / difference -$353,239,094.37, status `partial`)
- **Caveats:** General Fund (001) only; 2025-27 values are partial through May 2026 and are neither final actuals nor a full-biennium forecast; estimates REVISE within a data-through period (this snapshot documents the June 2026 revision that moved the 2025-27 estimate from $45.10B to $51.27B and flipped the gap from +$1.04B to -$353M); grain is collecting agency, not tax type — new-2025-tax attribution is not supported by any accepted source in this repo; identification of the specific 2025 revenue bills and their original projections is deferred to the named official path (ERFC and the bills' fiscal notes), not asserted here.
