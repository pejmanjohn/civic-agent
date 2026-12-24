---
case: school-levy-household-cost
surface: plugin
answer_mode: partial
session: fresh
---

Conclusion:

I can't put a dollar figure on the specific measure on your ballot, and I want to be straight about why. Pricing "the school levy on my ballot" takes three inputs: (1) the measure's proposed levy rate or amount, (2) your home's assessed value, and (3) which school district you live in. The accepted property-tax source (`washington.dor_property_tax_levies`, DOR's statewide levy detail) carries CERTIFIED levies already due (tax years 2024 and 2025) and explicitly has no ballot-measure linkage — no measure numbers, election dates, proposed rates, and no future-year levies before DOR certifies them. It also stops at the taxing-district level, so it never knows your parcel's assessed value.

What I CAN do, source-backed: show what your school district's CURRENT certified school levies cost per $1,000 of assessed value, and give you the one-step formula — so when you read the proposed rate off the ballot measure or voters' pamphlet, you can compute your own household cost immediately. You didn't name your district, so the numbers below use Seattle School District No. 1 as a validated illustration. Tell me your city or school district and I'll pull its actual certified levy lines.

Numbers:

Seattle School District No. 1 certified school levies (dollars per $1,000 of assessed value; certified levy amount due):

| Levy line                          | 2024 rate | 2025 rate | 2024 levy due  | 2025 levy due  | Change  |
|------------------------------------|-----------|-----------|----------------|----------------|---------|
| Enrichment (EP&O, voter-approved)  | 0.63479   | 0.65422   | $190,239,286   | $194,678,891   | +2.3%   |
| Capital projects (voter-approved)  | 1.21404   | 1.22694   | $363,831,756   | $365,103,496   | +0.3%   |
| Both school-district lines         | 1.84883   | 1.88116   | $554,071,042   | $559,782,387   | +1.0%   |

The household formula (works for the measure on your ballot too):

    annual cost ≈ (your home's assessed value ÷ 1,000) × levy rate per $1,000

Illustrative example — NOT your bill: a Seattle home assessed at $800,000 in 2025 paid about 800 × 0.65422 = $523/year toward the enrichment levy and 800 × 1.22694 = $982/year toward the capital levy — roughly $1,505/year for both school-district lines combined. Your figure scales with your assessed value: at $500,000 the combined lines are about $941/year; at $1,000,000 about $1,881/year.

Statewide context: school enrichment (EP&O) levies totaled $2,814,008,373 due in 2025, up 6.9% from $2,633,498,229 in 2024.

What the ballot-measure piece needs (the part I'm refusing to guess):

- The measure's proposed rate/amount: the levy resolution and local voters' pamphlet print the district's estimated levy rate per $1,000 for each collection year. Official path: your county elections office's local voters' pamphlet; statewide portal at https://www.sos.wa.gov/elections
- Your home's assessed value: your county assessor's parcel lookup (King County also publishes tax-code-area rate books; the parcel-level levy stack is county assessor data, not in the DOR district-level file).
- After a levy passes and is first collected, DOR certifies the actual rate and amount in the next levy-detail edition: https://dor.wa.gov/about/statistics-reports/data-statistics/local-taxing-district-levy-detail

How to read this:

- These are certified levy amounts due per taxing district — not tax bills, not collections, not budgets, and not what any single household pays.
- One row per LEVY: a school district's enrichment (EP&O) levy, capital-projects levy, and any bond levy are separate lines. Quoting only one line understates the district's total school-levy cost — the table above names both Seattle lines.
- Voter-approved levies are identifiable by levy type (enrichment, capital projects, bond), but the file carries no measure numbers or election results — so it can describe what voters previously approved and now pay, never what a pending measure would cost.
- The state school levy (the state's two-part rate, about $2.87/$1,000 combined in the 2024 Adams County rows) also appears on property-tax statements but is not voter-approved and is not "on your ballot."
- Rates apply per $1,000 of assessed value on the district's assessed-value base; every per-household figure here is illustrative, not a bill.
- Snapshot covers levies due 2024 and 2025 (latest available; DOR publishes the due-year tables each October–November, so the due-2026 tables are expected late 2026). A measure on a 2026 ballot would typically first be collected in 2027 — beyond any certified data today, which is exactly why the voters' pamphlet is the right source for its estimated rate.

Trace:

- **Source:** `washington.dor_property_tax_levies` — DOR Local Taxing District Levy Detail, snapshot `levies-due-2025`
- **Public source:** https://dor.wa.gov/about/statistics-reports/data-statistics/local-taxing-district-levy-detail (2025 workbook: https://dor.wa.gov/sites/default/files/2025-10/All_County_Levy_Detail_2025.xlsx)
- **Snapshot file:** `jurisdictions/washington/data/dor-property-tax-levies/levies-due-2025/normalized/levy-detail.jsonl` (4,593 rows)
- **Data-through:** tax year due 2025 (certified); due-2026 tables expected late 2026 — within this source's annual publication cadence
- **Grain:** one row per levy (district_key = TDCODE bytes 1–7 aggregates a district's lines)
- **Measure:** `levy_rate_per_1000`, `district_levy`
- **Filters/query logic:** rows where `district_name` contains "Seattle" and `district_type` = `local_school` (TDCODEs 170400110 enrichment, 170400120 capital projects), years due 2024 and 2025; statewide school-enrichment total = sum of `district_levy` where `levy_type` = `school_enrichment` per `year_due`
- **Check:** Seattle SD #1 enrichment 2025 = 0.65422 / $194,678,891 and 2024 = 0.63479 / $190,239,286; statewide 2025 school enrichment $2,814,008,373 — all match the snapshot's validation checks, which reconcile to DOR Tables 8/12/14 to the dollar (verified 2026-07-13)
- **Caveats:** certified levies due, not bills or collections; district-level rates only — household figures are illustrative and require your parcel's assessed value; no ballot-measure metadata (measure numbers, dates, proposed rates) in this source; your district is unknown — name it and I'll pull its certified lines
