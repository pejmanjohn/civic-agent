---
case: move-levy-repaving-delivery
surface: plugin
answer_mode: partial
session: fresh
---

**Conclusion:** The accepted sources here can prove the money side — the Move Seattle levy fund carried about $787M of adopted capital appropriations across FY2018–FY2026, repaving and sidewalk lines were funded every cycle, and yes, Seattle's voter-approved property-tax lines jumped sharply in 2025 when the bigger 2024 Transportation Levy replaced Move Seattle — but they cannot prove the delivery side. Whether SDOT hit the promised lane-miles of repaving and blocks of new sidewalk is a delivery-outcome question that no accepted source in this repo answers, and I won't quote promised-vs-delivered mile counts from memory. The official scorekeepers are SDOT's own levy progress/close-out reports and the Levy Oversight Committee, and one accepted-source fact matters a lot when you read them: the council formally rebaselined the levy's nine-year spending plan by ordinance in 2020, so "what was promised" has two vintages.

## Numbers

**The money side — adopted capital appropriations from the Move Seattle levy funds** (`seattle.capital_budget`, live Socrata, queried 2026-07-15):

| Fiscal year | Move Seattle levy fund appropriations |
|---|---|
| 2018 | $105.3M |
| 2019 | $137.1M |
| 2020 | $129.7M |
| 2021 | $82.5M |
| 2022 | $114.8M |
| 2023 | $94.7M |
| 2024 | $97.3M |
| 2025 | $20.5M (wind-down) |
| 2026 | $5.6M (wind-down) |
| **Total FY2018–FY2026** | **$787.3M** |

(A chart of this trend is available on request.) The dataset starts at FY2018; Move Seattle collections ran 2016–2024, so the first two levy years' appropriations sit outside this dataset's coverage. The fund is named "Move Seattle Levy Fund" through FY2022 and "10398 - Move Seattle Levy Fund" from FY2023 — the totals above combine both spellings of the same fund.

**Repaving- and sidewalk-named project lines inside the Move Seattle funds, FY2018–FY2026** (floors, not complete program totals — paving and sidewalk work also hides inside broader corridor project lines, and many individual sidewalk/paving project rows carry $0 in adopted years):

- Arterial Asphalt & Concrete Ph 2 + pavement-named lines: ~$97.1M
- PMP – New Sidewalk Program: ~$34.2M
- Sidewalk Safety Repair: ~$19.7M

**The renewal is already in the budget:** fund "10399 - Transportation Levy Fund" (the levy voters approved in November 2024) first appears in FY2026 with **$173.0M** of adopted capital appropriations, including $28.0M for Arterial Asphalt/Concrete Ph 2, $21.0M for the PMP New Sidewalk Program, and $4.2M for Sidewalk Safety Repair.

**The "did we just pay more taxes" side — certified property-tax levies due** (`washington.dor_property_tax_levies`, checked-in DOR snapshot `levies-due-2025`; rates are dollars per $1,000 of assessed value):

| Seattle city levy line | 2024 rate / amount | 2025 rate / amount |
|---|---|---|
| Regular (base) levy | 1.44409 / $432.4M | 1.05837 / $315.4M |
| Lid lift (voter-approved, no senior) | 0.87332 / $260.5M | 1.57835 / $467.3M |
| Bond | 0.05418 / $16.2M | 0.05459 / $16.2M |
| **All city lines** | **$709.1M** | **$798.9M (+$89.8M, +12.7%)** |

The lid-lift line aggregates ALL of Seattle's voter-approved lid lifts, not just transportation — but its +$206.9M (+79%) jump lands exactly when the larger 2024 Transportation Levy replaced Move Seattle, and quoting only the falling base rate would mislead in the other direction. Your own bill depends on your parcel's assessed value.

**Council-action context** (`seattle.council_actions`, Legistar — attribution context, never outcome claims):

- **CB 119930**, completed 2020-12-01: "adjusting the nine-year Move Seattle Levy appropriation amounts for Levy core categories established by Ordinance 124796, the Levy to Move Seattle... by a ¾ vote." The council formally rebaselined the levy spending plan mid-course; whether SDOT met the ORIGINAL 2015 targets or the rebaselined ones is exactly what the levy reports adjudicate.
- **Res 32137**, 2024-07-10: accompanied the ordinance requesting the 2024 Transportation Levy for citywide maintenance and improvements.
- A **Transportation Levy Oversight Committee** is seated for the new levy: nine member appointments completed 2025-05-27, with more on 2025-06-10 and 2025-12-09. That committee is the standing public watchdog for delivery.

## How to read this

Budgeted dollars are not miles of asphalt. Everything above is adopted appropriations and certified levy amounts — it proves the money was raised and budgeted, not that projects were delivered. The capital budget source card explicitly does not support "project outcomes or delivery performance," and the levy's promised targets (the lane-mile and sidewalk-block numbers from the 2015 ballot measure) are not in any accepted source either, so this answer deliberately quotes neither promised nor delivered mile counts.

The official path for the delivery half: SDOT publishes annual Levy to Move Seattle progress reports and a close-out report with lane-miles repaved and blocks of sidewalk built against targets, reviewed by the Levy Oversight Committee — start at https://www.seattle.gov/transportation/about-us/funding/levy-to-move-seattle (Move Seattle, 2016–2024) and https://www.seattle.gov/transportation/about-us/funding/funding-and-grants/seattle-transportation-levy (the 2024 renewal). The original targets live in Ordinance 124796, as amended by CB 119930 — so when you read the reports, check performance against both vintages of "promised."

On the tax half: yes, the certified amounts show Seattle's voter-approved levy lines grew materially in 2025 under the new, larger levy. But "paid more taxes" and "got nothing for it" are separate claims — the second is precisely what the delivery reports exist to test, and this repo won't pre-judge it in either direction.

## Trace

- **Source:** `seattle.capital_budget` (City of Seattle Capital Budget, Socrata `m6va-m4qe`) — live tier, queried at answer time 2026-07-15
  - **URL:** https://data.seattle.gov/resource/m6va-m4qe.json (dataset page: https://data.seattle.gov/City-Administration/City-of-Seattle-Capital-Budget/m6va-m4qe)
  - **Grain:** fiscal_year × fundname (levy-fund totals); fundname × projecttitle (repaving/sidewalk lines)
  - **Measure:** sum(`amount`) — adopted capital appropriations
  - **Queries:**
    - `$select=fiscal_year,fundname,sum(amount) as total&$where=upper(fundname) like '%MOVE SEATTLE%' OR upper(fundname) like '%TRANSPORTATION LEVY%'&$group=fiscal_year,fundname&$order=fiscal_year,fundname`
    - `$select=fundname,projecttitle,sum(amount) as total&$where=(upper(fundname) like '%MOVE SEATTLE%' OR upper(fundname) like '%TRANSPORTATION LEVY%') AND (upper(projecttitle) like '%ASPHALT%' OR upper(projecttitle) like '%SIDEWALK%' OR upper(projecttitle) like '%PAVEMENT%' OR upper(projecttitle) like '%PAVING%')&$group=fundname,projecttitle&$order=total desc`
  - **Check:** FY2026 all-capital validation query returned $1,638,616,398.71 over 586 rows — matches the source card exactly. Move Seattle fund totals: $569,304,602 ("Move Seattle Levy Fund", FY2018–22) + $218,041,889.40 ("10398 - Move Seattle Levy Fund", FY2023–26) = $787,346,491. Line floors: pavement $75,162,309 + $19,798,165 + $400,000 + $1,732,500 = $97,092,974; New Sidewalk Program $23,800,620 + $10,383,765 = $34,184,385; Sidewalk Safety Repair $11,769,048 + $7,924,141 + $41,831 = $19,735,020. 10399 fund FY2026 total $172,959,232.
  - **Caveats:** adopted amounts, not actual spending; the card explicitly excludes completion status and delivery performance; dataset coverage FY2018+ misses levy years 2016–17; project naming changed around FY2023 (BUD suffixes, MC-TR codes), and BCL grain ("Major Maintenance/Replacement") is too coarse to isolate paving — project-title floors used instead.
- **Source:** `washington.dor_property_tax_levies` (DOR Local Taxing District Levy Detail) — checked-in snapshot `levies-due-2025` (4,593 rows, tax years due 2024–2025)
  - **URL:** https://dor.wa.gov/about/statistics-reports/data-statistics/local-taxing-district-levy-detail
  - **File:** `jurisdictions/washington/data/dor-property-tax-levies/levies-due-2025/normalized/levy-detail.jsonl`, filtered to `district_type` = city and `district_name` containing "Seattle", years due 2024 and 2025
  - **Check:** base rate 1.44409 → 1.05837 and lid-lift 0.87332 → 1.57835 match the Washington skill's verified-trap values exactly; city-line totals $709,074,276 (2024) and $798,865,540 (2025).
  - **Caveats:** certified levy amounts due, not tax bills or collections; the lid-lift line aggregates all city lid lifts (transportation is not broken out); household math needs the parcel's assessed value; parcel-level stacks need county assessor data.
- **Source:** `seattle.council_actions` (Seattle Legistar API) — live tier, queried 2026-07-15
  - **URL:** https://webapi.legistar.com/v1/seattle/matters (header `Accept: application/json`)
  - **Queries:** `$filter=substringof('Move Seattle', MatterTitle) and MatterTypeName eq 'Ordinance (Ord)'` → CB 119822 (2020-08-21), CB 119930 (2020-12-01); `$filter=substringof('transportation levy', MatterTitle) and MatterPassedDate ge datetime'2024-01-01'` → Res 32137 (2024-07-10) plus Transportation Levy Oversight Committee appointments (nine on 2025-05-27; more 2025-06-10, 2025-12-09)
  - **Caveats:** ordinances are attribution context, never outcome claims; MatterPassedDate is completion (signature/attestation), not the floor-vote date.
- **Not supported by accepted sources (why this answer is `partial`):** delivered lane-miles of repaving and blocks of sidewalk versus the levy's promised targets — and the promised targets themselves. **Official path:** SDOT levy progress/close-out reports and oversight-committee materials at https://www.seattle.gov/transportation/about-us/funding/levy-to-move-seattle and https://www.seattle.gov/transportation/about-us/funding/funding-and-grants/seattle-transportation-levy; original targets in Ordinance 124796 as amended by CB 119930.
