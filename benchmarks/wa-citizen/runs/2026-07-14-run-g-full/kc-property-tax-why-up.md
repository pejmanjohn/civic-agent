---
case: kc-property-tax-why-up
surface: plugin
answer_mode: partial
session: fresh
---

Conclusion:
Your bill going up ~10% is almost certainly NOT because King County as a whole raised taxes 10% — countywide certified levies rose only +1.6% for tax year 2025 ($7.603B due 2024 → $7.725B due 2025). Washington property tax is budget-based: each taxing district certifies a dollar amount, and the regular (base) levy can grow only ~1% per year plus new construction (the 101% levy lid). Double-digit bill jumps come from the two things the lid does NOT cap: (1) voter-approved lid lifts and bonds in YOUR specific districts, and (2) your parcel's assessed value rising faster than your district's average, which shifts a bigger share of a fixed levy onto you. In the most recent year my accepted source covers (due 2024 → due 2025), the biggest adders in King County were Seattle's lid-lift line (+79% after the November 2024 transportation levy vote), a brand-new countywide hospital regular levy ($86.7M at $0.10/$1,000), the countywide flood district (+44.6%), and several school bond and fire-authority lines. Two honest limits: this source is district-level, so it cannot see YOUR parcel's bill, and it covers through tax year due 2025 — if "this year" means your 2026 bill, DOR's due-2026 tables publish late 2026 and the official path today is the King County Assessor.

Numbers:
All figures are certified levy amounts due (not collections, not budgets), King County, tax year due 2024 → due 2025.

| Levy line (district level)                        | Due 2024        | Due 2025        | Change   |
|---------------------------------------------------|-----------------|-----------------|----------|
| King County — all certified levies                 | $7,603,197,998  | $7,724,787,822  | +1.6%    |
| Seattle city — all 3 lines combined                | $709,074,276    | $798,865,540    | +12.7%   |
| — Seattle regular (base) line                      | $432,423,159    | $315,353,614    | −27.1%   |
| — Seattle Lid Lift (no senior) line                | $260,490,454    | $467,348,492    | +79.4%   |
| "Hospital County" regular levy (new code in 2025)  | —               | $86,680,830     | new      |
| Flood Zone County-wide                             | $58,489,902     | $84,575,928     | +44.6%   |
| Kent Regional Fire Authority #62                   | $34,868,817     | $45,241,826     | +29.7%   |
| Port G.O. Bonds                                    | $34,676,189     | $45,544,927     | +31.3%   |
| Northshore #417 school bond                        | $90,137,388     | $103,206,904    | +14.5%   |
| Tahoma #409 school bond                            | $41,648,148     | $47,923,637     | +15.1%   |
| County General (base, 101%-limited)                | $432,433,109    | $442,333,379    | +2.3%    |
| State School levy, King County share (Parts 1+2)   | $2,080,363,585  | $1,942,573,413  | −6.6%    |

Rate mechanics (dollars per $1,000 of assessed value, district level):
- Seattle base rate fell 1.44409 → 1.05837 while its lid-lift rate rose 0.87332 → 1.57835 — quoting only the base line would falsely suggest Seattle taxes fell.
- County General's rate FELL 0.52250 → 0.51029 even as its levy rose 2.3%, because countywide assessed value rose ~4.7% ($827.6B → $866.8B): budget-based levies mean rising values push rates down when the dollar levy is capped.
- Seattle's assessed value was roughly flat ($299.4B → $297.9B), so the Seattle increase is levy-driven (voter-approved), not valuation-driven.

A chart of these movers is available on request.

How to read this:
- Why your bill can rise 10% while the county total rises 1.6%: your bill is the sum, across only the districts that overlap your parcel, of (your assessed value ÷ 1,000) × each district's rate. If your districts passed lid lifts or bonds (Seattle transportation levy, a school bond, a fire authority), or your parcel's value rose faster than your district's average, your bill outruns the countywide average. Conversely, the state school levy's King County share fell 6.6%, which cushioned bills in districts with no new voter-approved measures.
- The 101% lid caps only the regular base levy (~1% growth + new construction). Lid lifts and bonds are voter-approved additions on top — they are where double-digit jumps come from, and the data shows them as separate lines per district.
- What this source cannot tell you: your parcel's actual bill or levy stack (that needs county tax-code-area data — the King County Assessor publishes parcel lookups and annual rate books), which ballot measure created a levy line (no measure numbers or election data here), and your 2026 bill (DOR's due-2026 levy detail publishes late 2026; this snapshot is the latest available and DOR publishes annually in October–November of the tax-due year).
- Attribution caveat: I can show that Seattle's lid-lift line jumped after November 2024 and that a new countywide hospital levy code appeared in 2025, but linking lines to specific ballot measures needs an elections source — I name the pattern, not the measure.
- Want the specific answer for YOUR districts? Tell me your city (or that you're unincorporated) and your school district, and I can pull the exact levy lines that changed for those districts from this same source. For your parcel's own bill: King County Assessor eReal Property lookup and the Assessor's annual rate books at https://kingcounty.gov/en/legacy/depts/assessor.

Trace:
- **Source card:** `washington.dor_property_tax_levies` — Local Taxing District Levy Detail, WA Department of Revenue, Research and Fiscal Analysis
- **Public source:** https://dor.wa.gov/about/statistics-reports/data-statistics/local-taxing-district-levy-detail (2025 statistics: https://dor.wa.gov/about/statistics-reports/data-statistics/property-tax-statistics/property-tax-statistics-2025)
- **Snapshot:** `levies-due-2025` (checked-in), file `jurisdictions/washington/data/dor-property-tax-levies/levies-due-2025/normalized/levy-detail.jsonl`
- **Data-through:** tax year due 2025 (latest available; DOR publishes annually October–November of the tax-due year, so due-2026 tables are expected late 2026 — within the source's normal cadence)
- **Grain:** one row per LEVY (base, lid-lift, and bond lines are separate); district aggregation on `district_key`
- **Measure:** `district_levy` (certified dollars due), `levy_rate_per_1000`, `assessed_value`
- **Filters/query logic:** filter `county = "King"` (374 rows), group by `district_key`/`district_name` per `year_due` in {2024, 2025}, compute year-over-year deltas; Seattle/County/hospital/flood lines read individually by `district_name` and `levy_type`
- **Check:** King County totals reconcile to source-card validation checks to the dollar — due 2024 $7,603,197,998, due 2025 $7,724,787,822; statewide due-2025 $18,450,110,007; snapshot totals verified against DOR Tables 8/12/14 on 2026-07-13
- **Caveats:** certified levies due per taxing district — not tax bills, not collections, not budgets; one row per levy, so district statements aggregate lines and name them; rates are district-level ($ per $1,000 AV) — any per-household figure would need your parcel's assessed value and be illustrative only; 51 new and 68 dropped levy codes between 2024 and 2025 (the "Hospital County" line is a 2025 birth; the county's AFIS and Radio Communication lid lifts expired); no ballot-measure metadata; parcel-level levy stacks require county tax-code-area data (King County Assessor)
