# Source Probe Brief: Seattle/KC Non-Finance Civic Data Sweep

Status: probed live 2026-07-14 (five areas). Verdicts: ACCEPT-LIVE Seattle crime + Seattle 311 (cards built same day); ACCEPT-LIVE-LATER Legistar (Seattle + KC, open APIs, medium effort - new OData pattern) and KC portal (KCSO crime, property-tax receivables, per-election precinct results); PROBE-LATER Bellevue budget (frozen at FY2021-22); REJECT levy-delivery as a dataset family (does not exist on any portal - answer via budget + ordinances + lane-2 official reports).

## Accepted now

**SPD Crime Data 2008-Present** (`tazs-3rd5`, data.seattle.gov, daily refresh, 1,547,543 rows). Grain = OFFENSE (offense_id; one report can carry several). Verified: 2025 offenses by offense_date 77,875 (by report_date_time 78,382 - the two clocks differ); PROPERTY 36,627 / ALL OTHER 36,134 / VIOLENT 5,114. TRAPS (all must be vocabulary walls): NIBRS restatement (May 2019 RMS change; never compare to UCR-era stats); offense_date vs report_date_time; finalized-only + RETROACTIVE reclassification (recent counts undercount, history mutates); no clearance/arrest fields (arrests = 9bjs-7a7w); offense_category has only 3 buckets (~46% is ALL OTHER - use sub_category); 14.5% of rows have location REDACTED (person/society crimes); lat/long typed TEXT.

**Seattle Customer Service Requests / 311** (`5ngg-rpne`, daily, 2,431,755 rows, 2013-present). Verified: 2025 requests 337,937 (+14% vs 2024); top types Unauthorized Encampment 76,790, Abandoned Vehicle 60,690, Graffiti 35,367. TRAPS: duplicates flagged not removed (~3.6%); NO closed-date field - closure-latency questions need the companion tracking dataset (43nw-pkdq, probed but not yet accepted); channel taxonomy reflects system migrations; report volume measures reporting propensity, not conditions (76,790 encampment reports is not 76,790 encampments); standalone per-type datasets overlap - never sum with this one.

## Accepted later (probes verified, cards not yet built)

- **Legistar Web APIs** (webapi.legistar.com/v1/seattle and /v1/kingcounty): open, no key, per-member roll-call votes verified end-to-end. THE TRAP: passed Council Bills are RE-TYPED to Ordinance - "council bills passed in 2025" = type Ordinance + MatterPassedDate (211 for Seattle 2025; a naive CB query returns 3). OData v3, $top max 1000, no $count. This is the attribution source the JumpStart-class questions need.
- **KC Socrata portal** (data.kingcounty.gov, 265 datasets): KCSO offenses 2020+ (4kmt-kfqf; Sheriff jurisdiction only - NOT county-wide, never additive with SPD), Real Property Tax Receivables (dkna-i698, 3M rows), per-election precinct results (new ids per election - discovery required). NO budget/checkbook data exists on it (verified exhaustively).
- **Bellevue ArcGIS budget**: mechanically working query endpoints, but data frozen at adopted FY2021-22 (verified distinct years) - reject for current-budget answers; FIT remains Bellevue's path.

Catalog gotcha for future probes: the central Socrata catalog API returns 0 for these domains; use the domain-local catalog endpoint and filter on metadata.domain.
