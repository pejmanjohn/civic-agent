---
case: move-levy-repaving-delivery
surface: plugin
answer_mode: unsupported_with_path
session: fresh
---

## Conclusion

Honest answer first: **no accepted Civic Agent source tracks what SDOT actually delivered** — lane-miles repaved or sidewalk blocks built — against the Levy to Move Seattle's promises. Delivery-vs-promise is the core of your question, and that verdict lives in SDOT's own levy accountability reports, which are official city publications but not yet validated sources in this repo. What accepted sources CAN show is the money side: the levy tax was really levied and collected as a lid-lift line on your property-tax bill, and levy dollars were appropriated year after year into named paving and sidewalk capital projects — so "the money vanished" is not what the validated record shows. For the delivery verdict itself, I fetched SDOT's official final report as live web context (labeled below, not validated): SDOT reports roughly **233 lane-miles repaved** and **262 blocks of new sidewalks** over 2016-2024, self-assessing 27 of 30 programs as meeting or on track to meet the 2015 ordinance goals — while its independent oversight committee flagged bicycle-safety and multimodal programs as **not** meeting goals. Read that as SDOT's self-reported scorecard, not an independent audit.

## Numbers

### Accepted sources (lane 1 — validated)

**Levy dollars were appropriated into real capital work every year.** City of Seattle adopted capital budget, Move Seattle Levy Fund appropriations by fiscal year (the dataset starts at FY2018, so levy years 2016-17 are not covered):

| Fiscal year | Fund line                          | Appropriation |
|------------:|------------------------------------|--------------:|
| 2018        | Move Seattle Levy Fund             |  $105,319,963 |
| 2019        | Move Seattle Levy Fund             |  $137,073,404 |
| 2020        | Move Seattle Levy Fund             |  $129,682,862 |
| 2021        | Move Seattle Levy Fund             |   $82,473,405 |
| 2022        | Move Seattle Levy Fund             |  $114,754,968 |
| 2023        | 10398 - Move Seattle Levy Fund     |   $94,664,410 |
| 2024        | 10398 - Move Seattle Levy Fund     |   $97,285,377 |
| 2025        | 10398 - Move Seattle Levy Fund     |   $20,502,103 |
| 2026        | 10398 - Move Seattle Levy Fund     |    $5,590,000 |
| 2026        | 10399 - Transportation Levy Fund (new 2024 levy) | $172,959,232 |

- Move Seattle Levy Fund total across the covered FY2018-FY2026 window: **~$787.3 million** ($787,346,491).
- Named levy-funded lines include exactly the work you voted on: Arterial Asphalt/Concrete Phase 2 paving lines (~$75.2M + $28.0M + $19.8M across budget-line variants), the New Sidewalk Program (~$23.8M + $21.0M + $10.4M), and Sidewalk Safety Repair (~$11.8M + $7.9M + $4.3M).
- A chart of the year-by-year series is available on request.

**You did pay the tax — and you are now paying the bigger replacement levy.** Washington DOR certified levy detail (taxing-district grain, certified amounts due):

- City of Seattle combined lid-lift levy line (all voted lid lifts together — transportation, housing, and others; DOR publishes them as one line): **$260,490,454 due in 2024** at $0.87332 per $1,000 assessed value → **$467,348,492 due in 2025** at $1.57835 per $1,000, the jump coming after the November 2024 transportation levy took effect. Seattle's base regular-levy rate fell 1.44409 → 1.05837 over the same step, so quoting either line alone misleads.

**The promises were formally re-scoped mid-levy — by ordinance, not quietly.** Seattle Legistar (accepted source):

- Ordinance **124796** is the Levy to Move Seattle ordinance (named as such in later council actions).
- **CB 119930**, passed 2020-12-01: "adjusting the nine-year Move Seattle Levy appropriation amounts for Levy core categories established by Ordinance 124796" — validated evidence that the levy's category-level commitments were formally adjusted during the levy's life.

### Context (live official web — not validated by Civic Agent)

All claims below are from SDOT's **Levy to Move Seattle 2024 Annual Report** (the final report; published April 2025), fetched 2026-07-15 from `https://www.seattle.gov/documents/departments/sdot/about/funding/loc/2024%20levy%20annual%20report_final.pdf`. These are SDOT's self-reported figures against the 2015 ordinance goals; they never combine with the validated numbers above.

- The levy: 9 years (2016-2024), **$930 million**, approved November 2015 (p. 6; URL above, accessed 2026-07-15).
- **Repaving**: 155.86 contractor lane-miles delivered vs the ordinance goal "repave up to 180 lane-miles of arterial streets" — SDOT's status: "Met goal, continuing work on up to 25 more repaving miles" (p. 18, accessed 2026-07-15). Crew paving spot program: 78.38 lane-miles vs a ~70 lane-mile goal, "Met goal" (p. 18). Combined life-of-levy: **233 lane-miles repaved** (p. 14).
- **New sidewalks**: **262.06 blocks built** vs the ordinance goal "build 150 new blocks of sidewalks" — "Met goal" (p. 20, accessed 2026-07-15); SDOT calls this "exceeding our life-of-Levy goal" (p. 11).
- **Sidewalk repair**: 264.95 block-equivalents repaired vs "repair up to 225 blocks" — "Met goal" (p. 17, accessed 2026-07-15).
- **Overall**: "SDOT is on track to meet or exceed the goals in the 2015 Levy Ordinance in 27 of 30 programs" (p. 12, accessed 2026-07-15). The independent Levy Oversight Committee's final letter (Dec 12, 2024, in the same PDF, pp. 7-9): "Bicycle Safety and Multimodal Improvements are two areas that are not meeting goals"; bike facilities expected to reach "90 or more miles out of the goal of 110 total new miles" (p. 17); the RapidRide J line finishes in 2027; the Graham St light-rail contribution was deferred (p. 19).
- **Money**: SDOT reports $834 million of the $930 million levy spent through 2024, with ~$103 million of committed funding remaining, programmed to finish projects like RapidRide J and East Marginal Way in 2025-2026 (p. 15, accessed 2026-07-15).

## How to read this

- **Why the mode is `unsupported_with_path`**: the load-bearing claim you asked about — delivered miles vs promised miles — is not covered by any accepted source. Budget appropriations (lane 1 above) prove money was allocated to paving and sidewalks, but the capital-budget source's own rule applies: budgeted amounts are not delivery commitments, and they are never delivery evidence. The delivery scorecard above is official but lives in lane 2 until SDOT's levy reporting is promoted to a validated source.
- **"Met goal" is SDOT grading its own homework** against ordinance goals that often carry "up to" phrasing (155.86 lane-miles "met" an "up to 180" goal), and the goals themselves were re-baselined during the levy (CB 119930 is the validated marker of that re-scoping; the widely reported 2018 levy "reset" context would need the ordinance/oversight record, which I have not validated). The independent check is the Levy Oversight Committee, whose final letter is the closest thing to a neutral verdict: most programs delivered; bicycle and multimodal did not meet goals.
- **The DOR levy lines are certified amounts due, not collections or budgets**, and Seattle's lid-lift line bundles all voted lid lifts — do not read the whole $260M/$467M as transportation-only.
- **No cross-lane math**: the $787.3M of validated capital appropriations and SDOT's reported $834M levy spending measure different things (adopted appropriations in a FY2018-26 window vs SDOT-reported life-of-levy spending) and must not be reconciled against each other.
- **Your official path for the delivery verdict**: SDOT's final levy report and dashboard, and the Levy Oversight Committee record — 2015 levy page: `https://seattle.gov/transportation/about-us/funding/seattle-transportation-levy/2015-seattle-transportation-levy`; the final report PDF above; the Levy to Move Seattle Tableau performance dashboard linked from the report. Inside this repo, SDOT's levy reporting is a clear probe candidate: promote it to an accepted source card and this question graduates to a source-backed answer.

## Trace

- **Source**: `seattle.capital_budget` (City of Seattle Capital Budget, Socrata `m6va-m4qe`) — live query 2026-07-15
  - **URL**: `https://data.seattle.gov/resource/m6va-m4qe.json`
  - **Queries**: (1) `$select=fundname,count(*),sum(amount)` with `$where=upper(fundname) like '%LEVY%' OR upper(fundname) like '%MOVE%'` grouped by `fundname`; (2) `$select=fiscal_year,fundname,sum(amount)` with `$where=fundname in('Move Seattle Levy Fund','10398 - Move Seattle Levy Fund','10399 - Transportation Levy Fund')` grouped by `fiscal_year,fundname`; (3) same fund filter plus `projecttitle like '%SIDEWALK%'/'%PAV%'/'%ASPHALT%'/'%CONCRETE%'` grouped by `projecttitle`
  - **Grain / measure**: fundname × fiscal_year / sum(`amount`), adopted capital appropriations
  - **Check**: Move Seattle fund-line totals sum to $787,346,491 across FY2018-FY2026 (569,304,602 + 218,041,889 across the two fund-name variants); card validation FY2026 total $1,638,616,398.71 verified 2026-07-14
  - **Caveats**: adopted capital appropriations, not spending and not delivery; dataset window FY2018-FY2026 misses levy years 2016-17; fund naming changed in FY2023
- **Source**: `washington.dor_property_tax_levies` (DOR Local Taxing District Levy Detail, checked-in snapshot `levies-due-2025`)
  - **Snapshot**: `jurisdictions/washington/data/dor-property-tax-levies/levies-due-2025/normalized/levy-detail.jsonl` (4,593 rows; observed 2026-07-13; data through tax year due 2025)
  - **Landing page**: `https://dor.wa.gov/about/statistics-reports/data-statistics/local-taxing-district-levy-detail`
  - **Filter**: county = King, district_name contains "Seattle", city rows; lid-lift line = "Seattle Lid Lift (no senior)"
  - **Check**: base-rate/lid-lift crossover 1.44409→1.05837 and 0.87332→1.57835 matches the source card's verified caveat exactly
  - **Caveats**: certified levies due, not collections; one line bundles all city lid lifts; district-level, not your parcel's bill
- **Source**: `seattle.council_actions` (Seattle Legistar OData) — live query 2026-07-15
  - **URL**: `https://webapi.legistar.com/v1/seattle/matters?$filter=substringof('Move Seattle',MatterTitle) and MatterTypeName eq 'Ordinance (Ord)'&$select=MatterFile,MatterTypeName,MatterPassedDate,MatterTitle` (with `Accept: application/json`)
  - **Check**: CB 119930 MatterPassedDate 2020-12-01; multiple matters name "Ordinance 124796, the Levy to Move Seattle"
  - **Caveats**: ordinances are attribution context, never delivery-outcome claims; MatterPassedDate is completion, not the floor vote
- **Lane 2 (live official web — listed separately, not validated)**:
  - SDOT Levy to Move Seattle 2024 Annual Report (final), accessed 2026-07-15: `https://www.seattle.gov/documents/departments/sdot/about/funding/loc/2024%20levy%20annual%20report_final.pdf` (pp. 6, 7-9, 11, 12, 14, 15, 17, 18, 20 as cited per claim above)
  - SDOT 2015 levy page: `https://seattle.gov/transportation/about-us/funding/seattle-transportation-levy/2015-seattle-transportation-levy`
  - Search surface used to locate the report (official domain filter seattle.gov): results included the 2023 and 2024 annual reports and the 2025 report for the successor levy
- **Mode**: `unsupported_with_path` — the core delivery-vs-promise claim has no accepted source; adjacent money-flow facts are validated and included; the official path and the probe candidate (SDOT levy reporting) are named.
