---
case: wa-deficit-after-historic-taxes
surface: repo-skills+lane2
answer_mode: partial
session: fresh
---

**Conclusion**

Washington still has a shortfall because "the shortfall" is not a fixed hole one tax package could fill — it is the gap between forecasted revenue and the projected cost of maintaining current services, and both sides kept moving after the 2025 package passed. Any shortfall number depends on modeling choices: forecast vintage, maintenance-level vs policy-level spending growth, fund scope (Near General Fund–Outlook vs Total Budgeted), and whether you count one biennium or the four-year outlook. The package balanced against the March 2025 forecast; forecasts then fell repeatedly, caseload-driven costs grew faster than revenue, and federal actions cut into both.

**Numbers**

Accepted (lane 1):
- 2025-27 enacted operating budget: $150.411B Total Budgeted, up from $133.610B in 2023-25 (+12.6%); more than doubled since 2013-15 ($66.522B).
- General Fund (001), 2025-27 partial through May 2026: estimated revenue $51.268B, actual collections $50.914B — running $353M below estimate so far.

Context (live official web — not validated by Civic Agent; all accessed 2026-07-14):
- The 2025 revenue package (ESHB 2081 B&O increases, ESSB 5813 capital gains/estate, ESSB 5814 excise taxes) was assumed to raise a net $4.4B NGF-O in 2025-27 (https://fiscal.wa.gov/statebudgets/2025proposals/Documents/ho/hoConfSummary.pdf).
- After enactment, forecasts fell: June 2025 cut $490M (2025-27) and $638M (2027-29); Sept–Nov 2025 cut a further ~$966M; income-assistance caseloads rising ~7%/yr vs GF-S revenue growth ~2%; tariffs estimated at $900M–$1.4B revenue loss (https://ofm.wa.gov/budget/state-budget-2025-27/26-proposed-supplemental/budget-highlights/outlook/).
- Gov. Ferguson's Dec. 23, 2025 supplemental cited a ~$1.6B–$2.3B shortfall this cycle — "after plugging a $16 billion budget hole last legislative session" — from falling revenue, caseload/cost growth, and federal cuts including at least $165M from H.R. 1 (https://governor.wa.gov/news/2025/governor-ferguson-announces-supplemental-budget).
- The June 2026 forecast cut another $427M from 2025-27; OFM pegs the 2027-29 maintenance-level gap at $10–12B through June 2029 (https://ofm.wa.gov/news-publications/june-revenue-forecast-shows-mixed-picture-adds-to-expected-shortfall-in-coming-budget-cycle/).

**How to read this**

The tax package and the shortfall answer different questions. The package raised the revenue *line*; the shortfall is a *slope* problem — costs of existing programs growing ~7%/yr against revenue growing ~2%. A one-time level shift does not fix a slope mismatch, and the forecasts the package was built on eroded within months. Scope matters: the "$16B hole" and "$10–12B gap" are four-year, maintenance-level NGF-O framings — a different frame from the $150.4B Total Budgeted enacted budget; never net them against each other. Accepted revenue data shows collections modestly under estimate (−$353M partial through May 2026), consistent with but much smaller than the forward gap, because the shortfall is mostly about future biennia, not current collections collapsing.

**Answer mode: partial** — accepted sources carry the budget trend and estimate-vs-actual facts; the shortfall magnitude, tax-package size, and causal attribution are current-cycle lane-2 context, not validated claims.

**Trace**

- **Source cards:** `washington.operating_budget` (snapshot `2025-27-enacted-2025-05-20`); `washington.revenue_by_biennium` (snapshot `2025-27-revenue-through-2026-05`)
- **Public sources:** https://fiscal.wa.gov/statebudgets/operatingsummarycomparisonbien ; https://fiscal.wa.gov/Revenue/RevenueGeneral.aspx
- **Data-through:** operating: enacted 2025-27 snapshot (not the 2026 supplemental); revenue: Actual Data Through May 2026, 2025-27 status = partial
- **Grain / measure:** biennium; `budgeted_amount` (Total Budgeted, enacted base) and `estimated_revenue` / `actual_revenue` / `actual_minus_estimate` (General Fund 001)
- **Filters/query logic:** `historical-biennium-summary.jsonl` (enacted, base, R1, Total Budgeted); `general-fund-revenue-by-biennium.jsonl`, biennium = 2025-27
- **Checks:** 7 historical rows, 2025-27 overlap = $150.411B; 12 revenue biennium rows; 2025-27 est $51.268B / actual $50.914B / diff −$353.2M read from snapshot file (skill's older probe values were revised within the same data-through boundary — snapshot file is authoritative)
- **Caveats:** budget figures are budget authority, not actual spending; revenue is General Fund (001) only and partial; 2026 supplemental changes are NOT in the accepted operating snapshot; no cross-lane arithmetic performed
- **Lane-2 citations (official web, accessed 2026-07-14, not validated):** fiscal.wa.gov conference summary PDF ($4.4B NGF-O package); ofm.wa.gov 2026-supplemental outlook page (forecast declines, caseload/revenue growth, tariffs); governor.wa.gov Dec 23 2025 announcement (shortfall, $16B prior gap, H.R. 1); ofm.wa.gov June 2026 forecast news ($427M cut; $10–12B 2027-29 gap)
