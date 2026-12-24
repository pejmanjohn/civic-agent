# Source Probe Brief: WA State Capital + Transportation Budgets (fiscal.wa.gov)

Status: probed live 2026-07-14, accept-later (powerbi_replay, 2-4 days each). Every number below verified via anonymous querydata POSTs - no session, same `wabi-west-us-api.analysis.windows.net` host and X-PowerBI-ResourceKey pattern the existing operating-budget extractor already replays. Zero XLSX/CSV exists on either budget (probed, 404); LEAP docs are PDFs with yearly filename drift - human-inspection artifacts only.

## Capital budget

Summary model 12435677 (`Capitalsummarycomparisonsupp.aspx`, key 11832d10-...): FundingCap entity, dollars in thousands. Verified: 2025-27 ENACTED3 (Enacted 4/1/2026, incl. supplemental) new appropriations **$8,459,039K**, reappropriations $10,085,604K; original 5/20/2025 enacted derived as $7,569,484K (cumulative minus $889,555K supplemental changes - matches the publicly reported ~$7.6B). County model 10723624 (`CapitalCountyMap.aspx`): project grain with lat/long; King County 2025-27 ENACTED new approps $1,007,037K; largest named KC project UW Center for Advanced Materials and Clean Energy Research $263,100K. This model answers `wa-capital-budget-my-area`.

TRAPS: (1) rows duplicate across fund-view x supplemental-format slicers - unfiltered sums ~2x (14.7B vs correct 8.5B); always filter FundingCap.title AND FundingCap.Supp. (2) VersionCodes drift (ENACTED vs ENACTED3) - pin via VersionInfoCap date strings. (3) County view includes non-appropriated/alt-financing rows (statewide sum runs ~10.5% over the summary model) - reconcile by AppropType or attribute to the surface. (4) ProjectId is NOT unique across agencies - key on Agency+ProjectId.

## Transportation budget

Summary model 12435697 (`Transportationsummarycomparisonsupp.aspx`, key 21ed4a2b-...): Transpo_Funding entity. Verified 2025-27 ENACTED (revised 4/1/2026): total **$17,948,487K** = operating $6,732,571K + capital $11,215,916K (flag split cross-foots exactly). Ferries: WSDOT Marine operating (X00) $776,088K; WSF Capital (W0C) $1,166,000K - answers `wsf-ferries-funding-new-boats`. Highways: Improvements $5,852,420K, Preservation $1,713,424K. Projects model 5797011 retains all 24 versions and named projects by legislative district (largest ferries capital projects: Vessel Preservation $1,979,634K, Hybrid Electric Vessel Construction $1,268,921K).

TRAPS: (1) the summary model's ENACTED version is OVERWRITTEN IN PLACE on supplemental enactment (CreateDate is the tell) - original May-2025 totals survive only in the search models (25ENACTD); assert exactly one ENACTED per biennium and record CreateDate. (2) Projects-model Amount is the MULTI-BIENNIUM plan total, not the biennial appropriation (ferries Program W: $6.1B plan vs $1.17B biennial - 5.2x) - never mix models. (3) Program codes differ per model ('W' vs 'W0C') - map per model.

## Decision

```text
accept-later (Wave 2 build): two checked_in_snapshot sources
(washington.capital_budget, washington.transportation_budget) on the
proven Power BI replay pattern; minimal first claims = biennium totals +
agency/program rollups (capital adds county rollups). Resource keys
rotate on republish - re-scrape the ASPX embed URL to recover.
```
