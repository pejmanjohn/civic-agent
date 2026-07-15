---
case: kc-property-tax-why-up
surface: repo-skills+lane2
answer_mode: partial
session: fresh
---

**Conclusion:** Your 2026 bill likely rose ~10% mostly because of **voter-approved levy measures** in your taxing districts — not because home values alone went up. Washington's levy lid holds each district's *regular* levy to roughly 1% growth (the "101% limit") plus new construction, so double-digit bill jumps almost always come from (a) new or renewed voted lid lifts and bonds in your stack of districts, and/or (b) your parcel's assessed value rising faster than your district's average, which shifts share onto you. The accepted levy data covers bills due 2024–2025; your 2026 bill is beyond that boundary, so the 2026 specifics below are labeled live official context.

**Numbers (accepted source, tax years due 2024→2025):**
- King County certified levies due: **$7,603,197,998 (2024) → $7,724,787,822 (2025), +1.6%** — the aggregate grows slowly because of the levy lid.
- But individual district types moved very differently: cities +8.2%, regional fire authorities +19.2%, hospital districts +162% (new voted levy lines), while the state school levy fell −6.6% and county base levies −1.5%. Which lines YOU pay depends on your address's district stack.
- Verified trap showing how voted measures drive bills: Seattle's city *base* rate fell 1.44409 → 1.05837 per $1,000 from 2024 to 2025 while its *lid-lift* line rose 0.87332 → 1.57835 after the November 2024 transportation levy.

**Context (live official web — not validated by Civic Agent):**
- The King County Assessor reports 2026 property taxes total **$8.4 billion, up ~$770 million or 10%** from $7.7 billion, while total assessed value rose ~5.4% ($873B → $920B). The Assessor states that "voter-approved measures, and not increasing property values, are responsible for increases in property taxes." Named 2026 drivers include Seattle's renewed Families & Education levy ($0.72/$1,000), Seattle School District's replacement capital and operations levies, a new Shoreline Regional Fire Authority levy ($0.70/$1,000), and King County's parks and AFIS lid lifts. ([kingcounty.gov 2026 Property Taxes](https://kingcounty.gov/en/dept/assessor/buildings-and-property/property-taxes/property-tax-overview/2026-taxes), accessed 2026-07-14.) So if your bill rose ~10%, it matches the countywide 2026 pattern — a heavy voted-measure year.

**How to read this:** Your bill = your parcel's assessed value × the sum of rates for every district taxing your address (state school, local school, city, county, port, fire/EMS, library, transit, etc.). The 1%/101% lid applies per district's regular levy — not to your bill — and voted lid lifts and bonds sit outside it. Certified levies are amounts due, not collections or budgets; parcel-level "which districts tax MY address" needs the county assessor's tax-code-area rate books. **Tell me your city and school district and I can show exactly which levy lines changed for your districts in the accepted 2024→2025 data.** The due-2026 DOR tables publish late 2026, at which point the 2026 story becomes fully source-backed.

**Answer mode: `partial`** — the levy mechanics and 2024→2025 district numbers are exact from the accepted source; the 2026 bill-year facts are lane-2 official context only, and your parcel's specific stack is unknown.

---

**Trace:**
- **Source card:** `washington.dor_property_tax_levies` — DOR Local Taxing District Levy Detail
- **Public source:** https://dor.wa.gov/about/statistics-reports/data-statistics/local-taxing-district-levy-detail
- **Snapshot:** `levies-due-2025` (tax years due 2024 and 2025; 4,593 levy rows)
- **Data-through:** 2025 (due-2026 tables expected late 2026; within cadence window, so not `needs_refresh`)
- **Grain:** one row per levy; aggregated to county and district type by `year_due`
- **Measure:** `district_levy` (certified amounts due)
- **Filters/query logic:** filter `county = King`, sum by `year_due` and by `district_type`
- **Checks:** King County 2025 total $7,724,787,822 and 2024 total $7,603,197,998 match source-card checks; statewide 2025 $18,450,110,007 matches DOR Table 8/12/14 reconciliation (verified 2026-07-13)
- **Caveats:** certified levies due, not bills, collections, or budgets; one row per levy (base, lid-lift, bond are separate lines); 51 new / 68 dropped levy codes 2024→2025; household math needs the parcel's assessed value and is illustrative only
- **Lane-2 citations (live official web, listed separately):** King County Assessor, "2026 Property Taxes," https://kingcounty.gov/en/dept/assessor/buildings-and-property/property-taxes/property-tax-overview/2026-taxes (accessed 2026-07-14). No lane-2 number was combined arithmetically with accepted-source numbers.
