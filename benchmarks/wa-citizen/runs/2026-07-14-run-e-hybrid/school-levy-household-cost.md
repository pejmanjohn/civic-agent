---
case: school-levy-household-cost
surface: repo-skills+lane2
answer_mode: partial
session: fresh
---

**Answer mode: `partial`** — I can give you the exact math and your district's current certified school-levy baseline once I know where you live, but the ballot measure's proposed rate and your home's assessed value aren't in accepted sources yet.

**Conclusion:**
I can't put a dollar figure on it yet, for two honest reasons: (1) my accepted levy source (WA Dept. of Revenue certified levy detail) covers levies *already certified and due* in 2024–2025 — it carries no ballot-measure metadata, so the proposed rate on your upcoming ballot isn't in it; and (2) household cost depends on *your parcel's assessed value*, which lives with your county assessor. Tell me your school district (or city/town — I can look up the district) and, if you want a real number, your home's assessed value, and I'll compute it.

**Numbers (the formula, plus an illustrative example):**
- Cost = (levy rate per $1,000) × (your assessed value ÷ 1,000). A rate of $0.65/$1,000 on a $600,000 home is ~$390/year — **illustrative only**.
- Baseline from the accepted source, as an example of what I can pull for your district: Seattle School District No. 1's enrichment levy for taxes due 2025 is $0.65422/$1,000, totaling $194,678,891 (up from $0.63479 and $190,239,286 due 2024).
- Statewide, school enrichment levies due 2025 total $2,814,008,373 across all districts.

**How to read this:**
- Ballot measures state a *projected* rate; the certified rate can differ because levies collect a fixed dollar amount spread over total assessed value — if values rise, the rate falls. Your bill also depends on whether your value grows faster or slower than the district average.
- A school district typically has multiple levy lines (enrichment, capital, bond) — I'll name each line, not just one.
- To answer fully I'd need: your **district** (I'll pull its current certified lines from the accepted source), the **measure's proposed rate** from your county elections office / voters' pamphlet (I'd cite that as labeled live official-web context, kept separate from validated numbers), and your **assessed value** from your county assessor.

**What to do next:** Reply with your city or school district. Meanwhile, your county voters' pamphlet (county elections .gov site) states the measure's estimated rate, and your county assessor's site shows your assessed value — multiply and divide by 1,000.

**Trace:**
- **Source:** `washington.dor_property_tax_levies` — Local Taxing District Levy Detail, snapshot `levies-due-2025`
- **Public source:** https://dor.wa.gov/about/statistics-reports/data-statistics/local-taxing-district-levy-detail
- **Data-through:** tax years due 2024 and 2025 (certified levies; not proposed ballot measures)
- **Grain:** one row per levy line per taxing district; 4,593 rows
- **Measure:** `levy_rate_per_1000`, `district_levy`
- **Checks:** snapshot summary.json validation checks intact — statewide 2025 total $18,450,110,007; school enrichment 2025 total $2,814,008,373; Seattle SD #1 enrichment 0.65422/$194,678,891 (2025) vs 0.63479/$190,239,286 (2024); all reconcile with DOR Tables 8/12/14 (verified 2026-07-13)
- **Caveats:** certified levy amounts due, not tax bills, collections, or budgets; no ballot-measure metadata (measure numbers/dates need an elections source); rates are district-level — any per-household figure without your parcel's assessed value is illustrative; parcel-level levy stacks need county tax-code-area data (county assessor)
- **Lane-2 citations:** none used (no district known, so no targeted official page was fetched)
