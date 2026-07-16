---
case: kc-best-starts-levy-vote-linkage
surface: plugin
answer_mode: partial
session: fresh
---

Conclusion:
King County voters approved the Best Starts for Kids levy twice. The original levy passed at the November 3, 2015 general election with 56.24% approval (a 56,279-vote margin), and voters renewed it at the August 3, 2021 primary with 62.77% approval (a 120,192-vote margin). What it collects now: for tax year 2025 — the latest DOR-certified year — the "County General - Best Start for Kids lid lift" line is certified at $154,576,856 countywide, at a rate of $0.17959 per $1,000 of assessed value. What that means for YOUR tax bill depends on your parcel's assessed value, which no accepted source carries — so the vote and countywide levy facts are exact, but your personal dollar amount can only be shown illustratively (mode: partial).

Numbers:
- 2015 original (race "King County Proposition No. 1", Nov 3, 2015 general, certified Final): Approved 253,495 (56.24%) vs Rejected 197,216 (43.76%) — passed by 56,279 votes (~12.5 points).
- 2021 renewal (race "King County Proposition No. 1", Aug 3, 2021 primary, certified Final): Approved 295,477 (62.77%) vs Rejected 175,285 (37.23%) — passed by 120,192 votes (~25.5 points).
- Certified levy line "County General - Best Start for Kids lid lift" (King County, DOR levy detail):

  | Tax year due | Rate per $1,000 AV | Certified levy amount |
  |---|---|---|
  | 2024 | $0.17992 | $148,254,232 |
  | 2025 | $0.17959 | $154,576,856 |

- Illustrative household math (labeled illustrative, not your bill): a home assessed at $800,000 pays about $800,000 / 1,000 × $0.17959 ≈ $143.67/year to this levy. At $600,000 assessed value, ≈ $107.75/year.

How to read this:
- The vote result and the levy amounts are SEPARATE labeled facts from two different sources. A vote result never proves what the money later did, and the DOR line carries no ballot-measure metadata — the binding between "Best Starts for Kids" and the certified lid-lift line comes from the curated measure map, presented side by side, never merged.
- Approval percentages use ballot responses only (Approved + Rejected), never blanks or undervotes. The 2015 vote was a November general and the 2021 vote an August primary — turnout profiles differ, so don't read 56.24% vs 62.77% as the same electorate warming up by 6.5 points.
- The DOR figures are CERTIFIED LEVY AMOUNTS DUE at district level — not collections, not budgets, and not your tax bill. Your exact dollar amount requires your parcel's assessed value; look it up via the King County Assessor (https://kingcounty.gov/en/dept/assessor) and multiply: (assessed value / 1,000) × 0.17959.
- "Now" = tax year 2025, the latest certified year. DOR publishes annual levy tables October–November of the tax-due year, so the due-2026 tables are expected late 2026; the 2025 figures are the latest available.
- The support varied a lot by area: the 2021 renewal's approval spans 42.9% (Council District 7) to 78.5% (Council District 2). If you name your precinct or council district, "how did my area vote" is answerable at that grain from the same certified dataset.

Trace:
- **Source 1:** `king_county.election_results` (KC ballot-measure results: curated measure map + certified Final precinct datasets)
- **Snapshot:** `jurisdictions/king_county/data/election-results/measure-map.json`, verified 2026-07-15; both measures re-verified live via SoQL on 2026-07-15
- **Public source (2015 Final dataset):** https://data.kingcounty.gov/resource/kncv-f6kh.json?$select=countertype,sum(sumofcount)&$where=race='King County Proposition No. 1'&$group=countertype
- **Public source (2021 Final dataset):** https://data.kingcounty.gov/resource/qcmx-yn3v.json?$select=countertype,sum(sumofcount)&$where=race='King County Proposition No. 1'&$group=countertype
- **Human-inspectable archive:** https://kingcounty.gov/en/dept/elections/results
- **Grain:** measure x election (countertype totals; precinct/council-district drill-down available)
- **Check:** live SoQL returned Approved 253,495 / Rejected 197,216 (2015) and Approved 295,477 / Rejected 175,285 (2021) — exact match to source-card checks bsk_2015_approved_pct = 56.24 and bsk_2021_approved_pct = 62.77
- **Caveats:** certified Final results only; the curated map is the ONLY binding from the common name to the race string (proposition numbers are reused every election); the 2015 measure exists on no Secretary of State machine surface (local measures excluded pre-Nov-2016), so KC eCanvass is authoritative.
- **Source 2:** `washington.dor_property_tax_levies` (DOR Local Taxing District Levy Detail, statewide)
- **Snapshot:** `levies-due-2025` at `jurisdictions/washington/data/dor-property-tax-levies/levies-due-2025/normalized/levy-detail.jsonl` (4,593 rows, tax years due 2024–2025; data_through 2025)
- **Public source:** https://dor.wa.gov/about/statistics-reports/data-statistics/local-taxing-district-levy-detail (2025 workbook: https://dor.wa.gov/sites/default/files/2025-10/All_County_Levy_Detail_2025.xlsx — file URLs move on silent re-uploads; the landing page is the stable path)
- **Grain:** one row per LEVY (county district, levy line)
- **Measure:** `district_levy` and `levy_rate_per_1000`
- **Filters/query logic:** county = King, district_type = county, district_name = "County General - Best Start for Kids lid lift", years due 2024 and 2025
- **Check:** King County 2025 all-district levy total from the snapshot = $7,724,787,822, exact match to source-card check year_2025_king_county_levy_total
- **Caveats:** certified amounts due, not collections and not tax bills; the BSK lid lift is a separate levy line from King County's base levy — quoting one line is not the county's whole property tax; rates are per $1,000 of assessed value at district level only, so any per-household figure is illustrative; per-parcel levy stacks need county assessor tax-code-area data.
- **Mode rationale:** `partial` — approval dates/margins and the countywide certified levy are exact from accepted sources, but the question's "from my property taxes" claim needs your parcel's assessed value (missing denominator); the official path is the King County Assessor lookup plus the rate math above.
