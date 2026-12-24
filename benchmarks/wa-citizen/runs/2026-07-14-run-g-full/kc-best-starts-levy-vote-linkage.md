---
case: kc-best-starts-levy-vote-linkage
surface: plugin
answer_mode: partial
session: fresh
---

Conclusion:
Accepted sources answer two of your three questions exactly and the middle one not at all. The King County Council put the original Best Starts for Kids levy before voters at the November 3, 2015 special election (Ordinance 18088) and put its renewal before voters at the August 3, 2021 special election (Ordinance 19267) — and the levy is being collected today, which a lid lift can only be after voter approval. What it collects now: the Best Starts for Kids lid lift is certified at $154,576,856 countywide for tax year 2025 (the latest published levy year), at a rate of $0.17959 per $1,000 of assessed value. What no accepted source can tell you is the vote margin — "by how much did it pass" needs an elections source this repo does not yet carry. The official path is King County Elections' past-election results (November 3, 2015 general and August 3, 2021 primary/special, both "Proposition No. 1"): https://kingcounty.gov/en/dept/elections/results

Numbers:
- Original levy submission: Ordinance 18088 (file 2015-0177), council action completed 2015-07-20, submitting a six-year levy lid lift to voters on November 3, 2015, at a first-year rate of not more than $0.14 per $1,000 assessed value, with annual increases capped at 3%.
- Renewal submission: Ordinance 19267 (file 2021-0062), council action completed 2021-04-20, submitting a six-year renewal to voters on August 3, 2021, at a first-year rate of not more than $0.19 per $1,000, annual increases capped at 3%, adding a capital grants program and resident oversight.
- Vote margin: not supported by any accepted source (see path above).
- Certified levy, tax year due 2024: $148,254,232 at $0.17992 per $1,000 (King County assessed value $823.999B).
- Certified levy, tax year due 2025: $154,576,856 at $0.17959 per $1,000 (assessed value $860.687B). Year-over-year: +$6.3M (+4.3%) in dollars while the rate ticked down, because countywide assessed value grew faster than the levy.
- Illustrative only — your bill depends on your parcel's assessed value: a home assessed at $800,000 pays about $143.67/year to this levy in 2025 (0.17959 x 800). For your actual parcel, use the King County Assessor's records.

How to read this:
- The DOR figures are certified levy amounts due per taxing district — what the levy collects countywide — not your individual tax bill, not collections received, and not the BSK program budget.
- The rate is per $1,000 of assessed value and is district-level; per-household dollars are illustrative until you plug in your parcel's assessed value.
- Tax year due 2025 is the latest available levy detail; DOR publishes these tables annually in October–November of the tax-due year, so due-2026 tables are expected late 2026. Taxes you are paying in calendar 2026 are the due-2026 levy year, one year past this snapshot's boundary.
- The ordinance dates are council attribution context: they prove when the measure was placed on the ballot and under what terms, not the election outcome. The levy appearing in DOR's certified rolls confirms voters approved it (a chapter 84.55 RCW lid lift cannot be collected otherwise), but the approval percentage and vote counts live only with King County Elections. MatterPassedDate in Legistar is the council-action completion date, not the floor-vote date.
- The 2025 collection reflects the renewed levy authorized by Ordinance 19267 (six-year term approved at the August 3, 2021 election), not the original 2015 authorization, which was a six-year levy.

Trace:
- Source: `washington.dor_property_tax_levies` (DOR Local Taxing District Levy Detail), snapshot `levies-due-2025`, data through tax year due 2025 (observed 2026-07-13; annual cadence, due-2026 tables expected late 2026)
- Public source: https://dor.wa.gov/about/statistics-reports/data-statistics/local-taxing-district-levy-detail
- Grain: one row per levy; BSK is its own row under King County's county district key
- Measure: `district_levy` (dollars) and `levy_rate_per_1000`
- Filters/query logic: read `jurisdictions/washington/data/dor-property-tax-levies/levies-due-2025/normalized/levy-detail.jsonl`, filter `county = "King"`, `district_type = "county"`, `district_name = "County General - Best Start for Kids lid lift"` (tdcode 170100006), years due 2024 and 2025
- Check: King County 2025 all-district levy total in the same file = $7,724,787,822, matching the snapshot's validation check `year_2025_king_county_levy_total`; statewide 2025 total $18,450,110,007 also matches
- Source: `king_county.council_actions` (King County Legistar), live API queried 2026-07-15
- Public source: https://kingcounty.legistar.com (API: https://webapi.legistar.com/v1/kingcounty)
- Queries: `matters?$filter=MatterEnactmentNumber eq '18088'` and `matters?$filter=substringof('electors',MatterTitle) and substringof('levy',MatterTitle) and MatterIntroDate ge datetime'2021-01-01' and MatterIntroDate lt datetime'2021-12-31'` (both with `Accept: application/json`), returning Ordinance 18088 / file 2015-0177 (passed 2015-07-20, November 3, 2015 election) and Ordinance 19267 / file 2021-0062 (passed 2021-04-20, August 3, 2021 election)
- Caveats: certified levy amounts due, not tax bills, collections, or program spending; per-household figures are illustrative without a parcel assessed value; ordinance passage is attribution context, never an election-outcome claim; vote margins are not in any accepted source — official path: King County Elections past results, https://kingcounty.gov/en/dept/elections/results
