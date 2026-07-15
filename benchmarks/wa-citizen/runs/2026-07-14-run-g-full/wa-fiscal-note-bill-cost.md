---
case: wa-fiscal-note-bill-cost
surface: plugin
answer_mode: partial
session: fresh
---

Conclusion:
No accepted source can tell you what a specific pending bill would cost or raise — that number lives in the bill's official fiscal note, which depends entirely on the bill's parameters (which levies it touches, the new growth percentage, phase-in, whether the state school levy is included). What accepted sources CAN pin down is what the current cap is and how many dollars it governs: Washington's revenue growth limit (the "1%/101% cap") applies to regular, non-voted property tax levies, and in tax year 2025 those regular levies totaled $10.94 billion statewide — $6.15 billion levied by local districts plus $4.79 billion of state school levy — out of $18.45 billion in total certified levies. The other ~$7.5 billion (voter-approved enrichment levies, bonds, lid lifts, capital levies) already sits outside the base cap, which is why any honest cost estimate depends on exactly which slice the bill changes. For the bill's actual dollar impact, ask for the bill number and read its fiscal note.

Numbers:
All figures are certified property tax levies due, from the DOR levy detail snapshot (tax years due 2024 and 2025):

| Slice (statewide) | Due 2024 | Due 2025 | Change |
|---|---|---|---|
| Total certified levies, all districts and levy types | $17,630,395,363 | $18,450,110,007 | +4.6% |
| Regular (non-voted) levies — the slice the growth limit governs | $10,702,814,098 | $10,937,258,090 | +2.2% |
| — of which: state school levy (Parts 1 + 2) | $4,692,708,992 | $4,785,827,023 | +2.0% |
| — of which: local regular levies (cities, counties, fire, etc.) | $6,010,105,106 | $6,151,431,067 | +2.4% |
| Voter-approved / other levy lines outside the base cap (residual) | $6,927,581,265 | $7,512,851,917 | +8.4% |
| — example: school enrichment (EP&O) levies | $2,633,498,229 | $2,814,008,373 | +6.9% |
| — example: school bond levies | $1,602,280,093 | $1,616,044,758 | +0.9% |

Illustrative scale only — NOT a fiscal note estimate: each additional percentage point of annual growth capacity, if applied to the 2025 regular levy base and used in full by every district, would be on the order of $109 million per year statewide ($62 million per year if a bill covered only local regular levies and left the state school levy alone). Real fiscal notes come in lower and more nuanced: many districts levy below their maximum, banked capacity and new-construction add-ons interact with the limit, and impacts compound over the standard ten-year fiscal-note window.

How to read this:
- The "1% cap" is a limit on the growth of each district's regular levy (101% of its highest prior levy, plus add-ons for new construction), not a cap on your individual tax bill and not a cap on total property tax growth. That is visible in the data: total levies grew 4.6% in 2025 and even the capped regular slice grew 2.2%, because of new construction add-ons and voted measures.
- A bill "changing the cap" therefore changes district taxing CAPACITY, not automatically your bill. Whether your taxes rise depends on whether your districts use the new capacity — and which districts levy on your parcel.
- What it would "cost or raise" has one authoritative answer path: the bill's fiscal note, prepared by DOR/OFM, which models the specific bill text with ten-year estimates. Look the bill up at https://app.leg.wa.gov/billinfo/ and its fiscal note at https://fnspublic.ofm.wa.gov/FNSPublicSearch/. If you give me the bill number, I can tell you what the fiscal note would need to cover; the note itself is the official cost/raise estimate.
- Per-household math is not supported at this grain: rates are dollars per $1,000 of assessed value at district level, so any household figure needs your parcel's assessed value and would be illustrative only.
- If you tell me your city or county, I can show exactly which districts levy on you and how each of their levy lines changed from 2024 to 2025.

Trace:
- **Source:** SOURCE CARD `washington.dor_property_tax_levies` — DOR Local Taxing District Levy Detail, snapshot `levies-due-2025`
- **Public source:** https://dor.wa.gov/about/statistics-reports/data-statistics/local-taxing-district-levy-detail
- **Snapshot files:** `jurisdictions/washington/data/dor-property-tax-levies/levies-due-2025/normalized/levy-detail.jsonl` (hosted: https://raw.githubusercontent.com/pejmanjohn/civic-agent/main/jurisdictions/washington/data/dor-property-tax-levies/levies-due-2025/normalized/levy-detail.jsonl), validated against `summary.json` in the same directory
- **Data-through:** tax years due 2024 and 2025 (latest available; DOR publishes annual tables October–November of the tax-due year, so due-2026 tables are expected late 2026 — within the source's normal cadence as of 2026-07-15)
- **Grain:** one row per levy (4,593 rows; 2,305 due-2024 + 2,288 due-2025); district aggregation by `district_key`
- **Measure:** `district_levy` (certified dollars due), summed by `year_due`, `levy_type`, and `district_type`
- **Filters/query logic:** regular slice = `levy_type = "regular"`; state school slice = `district_type = "state_school"` (levy_type regular, names "State School Part 1/2"); local regular = regular minus state school; residual = total minus regular; enrichment = `levy_type = "school_enrichment"`; school bonds = `levy_type = "school_bond"`. Reproducible with: `python3 -c "..."` grouping `district_levy` over `jurisdictions/washington/data/dor-property-tax-levies/levies-due-2025/normalized/levy-detail.jsonl`
- **Check:** statewide 2025 total $18,450,110,007 and 2024 total $17,630,395,363 match the source card's validation checks; school enrichment 2025 $2,814,008,373 matches; card records exact reconciliation with DOR Tables 8/12/14 (verified 2026-07-13)
- **Not supported (the honest gap):** the pending bill's actual fiscal impact. No accepted source covers bill text, pending legislation, or fiscal notes. Official path: bill page at https://app.leg.wa.gov/billinfo/ and the fiscal note at https://fnspublic.ofm.wa.gov/FNSPublicSearch/
- **Caveats:** certified levy amounts due — not collections, not budgets, not individual tax bills; the "each percentage point ≈ $109M/$62M per year" figures are labeled illustrative ceilings derived by arithmetic on the 2025 base, not fiscal-note modeling; one row per levy, so base levies, lid lifts, and bonds are separate lines (Seattle city 2025: regular line $315.4M at 1.05837 plus a lid-lift line $467.3M at 1.57835 — quoting only the base line misleads); which levy lines a cap bill would actually reach is a bill-text question, not derivable from this data
