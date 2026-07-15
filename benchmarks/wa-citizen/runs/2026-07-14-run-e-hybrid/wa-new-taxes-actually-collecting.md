---
case: wa-new-taxes-actually-collecting
surface: repo-skills+lane2
answer_mode: partial
session: fresh
---

**Conclusion:** Roughly, yes — but slightly under. Washington's accepted revenue source can't isolate the new 2025 taxes (the services sales-tax expansion, B&O surcharges, and capital-gains/estate changes) as their own line, so the answerable question is: is total General Fund revenue tracking the projections that *include* those new taxes? Partial-biennium data through May 2026 shows actual collections running about **$353 million (0.7%) below** the estimate — close, but on the low side. This is a **partial** answer: total-fund tracking is source-backed; tax-by-tax "did SB 5814 hit its number" attribution is not yet a reviewed claim.

**Numbers (accepted source, General Fund 001, 2025-27 biennium, partial through May 2026):**
- Estimated revenue: **$51.268B**
- Actual revenue: **$50.914B**
- Actual minus estimate: **−$353.2M (−0.69%)**

One vintage warning matters a lot here: "the projection" moved. The snapshot documents that the estimate line was revised from **$45.10B to $51.27B** after the June 2026 forecast and legislative revisions — that revision is where the 2025 tax package got baked into the estimate. Against the *old* estimate, collections looked $1.04B ahead; against the current one, they're $353M behind. Which projection you pick changes the verdict.

For scale, actuals have finished below estimate in every closed biennium since 2005-07 (e.g., 2023-25: −$1.93B; 2019-21: −$3.93B), so a 0.7% partial-cycle shortfall is small by historical standards.

**Context (live official web — not validated by Civic Agent):**
- ERFC's June 2026 monthly update: major GF-State collections for May 11–June 10, 2026 came in **$103.6M (2.4%) below** the February forecast; cumulatively **$135.4M (1.2%) below**. Revenue Act collections (sales, use, B&O, utility, tobacco — the family carrying the biggest new 2025 measures) are cumulatively **$106.8M (1.3%) below** forecast, though adjusted collections still grew 9.5% year over year. (https://erfc.wa.gov/sites/default/files/2026-06/jun26.pdf, accessed 2026-07-14)
- OFM's February 2026 forecast overview: projected 2025-27 Near General Fund collections were revised **up** to $75.3B (+~$827M since November 2025). (https://ofm.wa.gov/news-publications/projected-state-revenue-through-2029-up-from-november-forecast/, accessed 2026-07-14)

**How to read this:** "Bringing in what was projected" has no single scoreboard for the new taxes alone — the accepted source reports the whole General Fund, and ERFC's tracking reports tax *families*, not "new 2025 measures" as a bucket. The honest read: total collections that assume the new taxes are performing are running slightly (about 1%) behind the latest forecast, not dramatically off in either direction, and the biennium doesn't close until June 2027. A definitive per-measure verdict would need DOR/ERFC's fiscal-note-level tracking of each new tax — that's the missing source path.

**Trace:**
- **Source card:** `washington.revenue_by_biennium` (Fiscal WA Revenue by Biennium, General Fund 001)
- **Public source:** https://fiscal.wa.gov/Revenue/RevenueGeneral.aspx
- **Snapshot:** `2025-27-revenue-through-2026-05` (fetched 2026-07-14)
- **Data-through:** Actual Data Through May 2026; 2025-27 status = partial
- **Grain:** biennium (agency-level detail checked; no per-tax grain)
- **Measure:** estimated_revenue, actual_revenue, actual_minus_estimate
- **Filters/query logic:** read `general-fund-revenue-by-biennium.jsonl`, fund = General Fund (001), biennium = 2025-27; historical rows for context
- **Check:** 12 biennium rows; detail totals (937 rows) reconcile to statewide totals; summary.json validation matches quoted values to the cent
- **Caveats:** partial biennium — not a final actual or full-biennium forecast; General Fund (001) only (some new-tax proceeds flow to other funds, e.g., capital gains to education accounts, not visible here); estimate line was revised mid-cycle ($45.10B → $51.27B), so estimate-vs-actual verdicts are vintage-dependent; no per-tax breakout for the 2025 measures
- **Lane-2 citations (live official web, listed separately):** ERFC June 2026 Monthly Economic and Revenue Update, https://erfc.wa.gov/sites/default/files/2026-06/jun26.pdf (accessed 2026-07-14); OFM revenue forecast news, https://ofm.wa.gov/news-publications/projected-state-revenue-through-2029-up-from-november-forecast/ (accessed 2026-07-14). No lane-2 number was combined arithmetically with accepted-source numbers.

**Answer mode: `partial`** — total General Fund estimate-vs-actual is exact and source-backed, but the question's specific frame (each new 2025 tax vs its own projection) lacks an accepted per-measure source.
