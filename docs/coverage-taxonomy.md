# Civic Coverage Taxonomy

This taxonomy describes the civic data coverage Civic Agent wants to understand over time. It is not a promise that every jurisdiction already has every category. It separates three ideas:

1. Full civic coverage map: the broad set of resident-relevant public data families that governments commonly publish.
2. Active source-card categories: the narrow categories that current source cards may claim in `coverage_claims`.
3. Reviewed source coverage: what one official source supports, partially supports, or does not support.

Source cards remain the source of truth for current capabilities. A category appearing here does not make any jurisdiction supported until a reviewed source card says so.

## Status Semantics

| status | Applies to | Meaning |
|---|---|---|
| `supported` | Source card claim | The reviewed source can answer the category at the listed measures, grains, and time or version boundary. |
| `partial` | Source card claim | The reviewed source can answer a constrained slice of the category, but important expected grains, measures, years, or source surfaces are missing. |
| `unsupported` | Source card claim | The reviewed source has been checked and should not be used for the category. Use source-level wording: unsupported by this source. |
| `unsupported-by-reviewed-source` | Derived jurisdiction rollup | Reviewed source cards for the jurisdiction explicitly say the category is unsupported by those sources. This is not a claim that the jurisdiction lacks the data elsewhere. |
| `not-yet-probed` | Derived jurisdiction rollup | No reviewed source card currently carries a claim for the category. A separate source probe may exist; the matrix status means no accepted source-card claim has been promoted yet. |

## Active Source-Card Categories

These are the only category keys that may appear in `coverage_claims` for this round.

| category_key | tier | label | Current focus |
|---|---|---|---|
| `budget_finance.operating_budget` | active | Operating budget | Authorized or approved budget amounts by government budget grain. |
| `budget_finance.revenue_budget` | active | Revenue budget | Budgeted or projected revenue amounts, not actual revenue collected. |
| `workforce.budgeted_fte` | active | Budgeted FTE | Authorized or budgeted full-time-equivalent staffing totals. |
| `budget_finance.actual_spending_checkbook` | active | Actual spending/checkbook | Actual spending, vendor payments, invoices, or checkbook-style transactions. |
| `budget_finance.filed_annual_actuals` | active | Filed annual actuals | Annual total revenues and expenditures as filed with the State Auditor (BARS Schedule 01) or OSPI (F-196), at government-year grain. Filed actuals are not budget authority and not transaction-grain checkbook data. |
| `budget_finance.property_tax_levies` | active | Property tax levies | Certified property-tax levy amounts and rates per taxing district and year, as published by DOR. District-level only: never parcel-level bills, collections, or ballot-measure metadata. |
| `budget_finance.capital_budget` | active | Capital budget | Adopted capital/CIP budget amounts by project, program, and fund. Budgeted amounts, never delivery, schedules, or actual capital spending. |
| `workforce.employee_wages` | active | Employee wages | Published government pay rates by department/title (public records). Base rates, never total compensation or budgeted FTE; aggregate answer grain by default. |
| `budget_finance.audited_budget_vs_actual` | active | Audited budget vs actual | ACFR budgetary-comparison top-line totals (General Fund): original/final budget vs actual on the government's own budgetary basis. Never GAAP, never FIT filed basis; Seattle actuals include encumbrances; King County is decision-grade in even years only. |
| `public_safety_crime.offenses` | active | Reported crime offenses | Reported NIBRS offense counts and trends by category, geography, and time. Reported offenses only: never victimization, incidents, clearance, arrests, or outcomes. |
| `service_requests_311.requests` | active | 311 service requests | Resident service-request volumes and types by channel, geography, and time. Reporting propensity, never underlying conditions. |
| `service_requests_311.status_tracking` | active | 311 status tracking | Closure-time (days-to-close) analysis for the tracked pilot request types, 2023-present. Closure is a workflow state, never resolution quality; pre-2023 and untracked types are out of scope. |
| `governance_meetings.legislation` | active | Council legislation | What councils passed, legislative history, and per-member roll-call votes (Legistar, 2015-present). Legislative throughput and attribution context, never policy outcomes. |
| `budget_finance.fiscal_notes` | active | Fiscal notes | What a bill or initiative is ESTIMATED to cost or raise, from OFM Final fiscal-note packages (2001-present, on-demand lookup). Estimates only - never appropriations, actuals, or certainty framing. |
| `elections_campaigns.ballot_measures` | active | Ballot measures | Certified ballot-measure results with precinct/district drill-down, via a curated measure map. Certified Final only; a vote result never proves what the money later did. |
| `housing_permitting_land.building_permits` | active | Building permits | SDCI permit counts and method-pinned housing-unit slices by issued year (1986-present, daily). Permits are permission, never construction; unit answers are method-pinned or wrong. |
| `transportation_infrastructure.service_levels` | active | Transit service levels | Scheduled route-level trips from GTFS snapshots across service-change periods. Scheduled supply only - never delivered service, ridership, or 'cut' claims for renamed routes. |
| `transportation_infrastructure.budget` | active | Transportation budget | Enacted state transportation appropriations by agency/program (ferries, highways, transit grants). Appropriations only, never delivery, ridership, or service levels; LEAP plan totals are a separate measure from biennial appropriations. |
| `population_demographics.enrollment` | active | School enrollment | OSPI district K-12 enrollment (P-223 FTE basis). District-year totals only, never headcounts, demographics, or school-building grain; every answer names its basis (P-223 K-12 FTE vs F-196 Total Full Enrollment differ ~4%). |
| `population_demographics.population_denominator` | active | Population denominator | Official point-in-time resident population estimates used only as per-resident denominators. |

## Backlog Civic Coverage Families

Backlog families guide source probes and jurisdiction gap views. They must not appear in source-card `coverage_claims` until deliberately promoted to active categories after a probe proves the category can be supported or rejected by a reviewed source.

| family_key | tier | Resident questions | Common source types |
|---|---|---|---|
| `population_demographics` | backlog | Who lives here, how is the population changing, and what demographic context matters? | Census ACS API, official population estimates, local demographic dashboards, planning data portals. |
| `public_safety_crime` | backlog | What crimes, incidents, response patterns, and safety outcomes are reported? | Police open data, 911/CAD datasets, FBI Crime Data API, public safety dashboards. |
| `transportation_infrastructure` | backlog | What streets, transit, traffic, collisions, projects, and infrastructure assets are tracked? | DOT dashboards, ArcGIS services, traffic counts, capital project portals. |
| `housing_permitting_land` | backlog | What permits, housing units, parcels, zoning, inspections, and land records are public? | Planning/permitting portals, assessor data, building inspection data, GIS. |
| `procurement_contracts` | backlog | Who gets public contracts, for what amounts, and under what procurement process? | Contract search portals, procurement systems, vendor payment data. |
| `economic_labor_context` | backlog | What is the local economic and labor-market context? | BLS LAUS, Census, state labor data, economic development dashboards. |
| `health_human_services` | backlog | What health, social-service, homelessness, public-health, or benefit metrics are reported? | Health department dashboards, City Health Dashboard, human-services datasets. |
| `environment_climate_utilities` | backlog | What environmental, energy, climate, utility, and resilience indicators are available? | Environment dashboards, utility open data, energy benchmarking, climate plans. |
| `service_requests_311` | backlog | What residents request or report, where, and how quickly government responds? | 311/service request portals, case-management dashboards, open-data datasets. |
| `performance_outcomes` | backlog | What goals, outcome measures, service levels, and performance trends does government publish? | Performance dashboards, strategic plans, What Works Cities-style reporting. |
| `governance_meetings` | backlog | What elected bodies discussed, voted on, or scheduled? | Meeting agendas, minutes, legislative systems, ordinance databases. |
| `elections_campaigns` | backlog | What election, campaign finance, ethics, or voting data is public? | Election offices, campaign-finance portals, ethics datasets. |

## Promotion Rule

A backlog family becomes an active source-card category only after a source probe documents:

- The official owner and public inspection URL.
- The machine or snapshot access path.
- The exact measures, grains, geography, time coverage, and update cadence.
- At least one validation check or reproducible source fact.
- What the reviewed source does not support.
- Any comparability caveats if the category might be compared across sources or jurisdictions.

Promotion should add the new active category here, update coverage tests, and add source-card claims only for reviewed sources. Do not add unsupported rows just to fill the matrix.

Probe note: `docs/source-probes/washington-ofm-population.md` evaluates Washington OFM April 1 population estimates. The accepted source-card category is intentionally narrow: `population_demographics.population_denominator` supports resident denominators for Scale recipes, not broad demographic composition.

Probe note: `docs/source-probes/washington-fit-filed-actuals.md` promoted `budget_finance.filed_annual_actuals` (2026-07-13). The category is deliberately scoped to government-year total revenues and expenditures as filed; fund/account/object breakdowns stay out of claims until a reviewed drill-down surface is accepted.

Probe note: `docs/source-probes/washington-dor-property-tax-levies.md` promoted `budget_finance.property_tax_levies` (2026-07-14). Scoped to taxing-district levy amounts and rates; parcel-level bills and ballot-measure linkage are explicitly out of scope.

Probe note: `docs/source-probes/seattle-capital-and-wage.md` promoted `budget_finance.capital_budget` and `workforce.employee_wages` (2026-07-14) from the two verified Seattle Socrata datasets. Capital is budget authority only; wages are point-in-time public-record base rates with an aggregate-by-default answer posture.

Probe note: `docs/source-probes/kcso-fiscalnotes-elections.md` (2026-07-15) promoted `budget_finance.fiscal_notes` (OFM on-demand lookup, version-selection wall) and `elections_campaigns.ballot_measures` (curated measure map + Final precinct drill-down), and added King County as a PARTIAL `public_safety_crime.offenses` claim (KCSO: Tier-1 offenses only - the two-tier suppression whitelist makes homicide/burglary counts open-case-censored and unclaimable; never additive with SPD).

Probe note: `docs/source-probes/metro-permits-kcdept.md` also promoted `transportation_infrastructure.service_levels` (2026-07-16, PARTIAL by design - scheduled GTFS trips, never delivered hours or ridership) and extended king_county.open_budget_dashboard with the restated-history department x year grain.

Probe note: `docs/source-probes/metro-permits-kcdept.md` promoted `housing_permitting_land.building_permits` (2026-07-16): the first housing category, deliberately method-pinned (the demolition phantom-add and phased-duplication traps make a single 'homes permitted' number impossible to claim honestly).

Probe note: `docs/source-probes/seattle-311-status-tracking.md` promoted `service_requests_311.status_tracking` (2026-07-14): closure-time computation verified end-to-end (Illegal Dumping medians 5/6/7 days, 2023-2025). Scope walls: pilot types only, nothing before 2023, closure != resolution (25.4% transfer pseudo-closures).

Probe note: `docs/source-probes/legistar-council-actions.md` promoted `governance_meetings.legislation` (2026-07-14) for Seattle AND King County via the Legistar Web API: passage counts, roll-call chains, and roster recipes verified; the CB-to-Ordinance retyping trap is the load-bearing wall. `governance_meetings.budget_actions` stays proposed (narrower scope, unprobed).

Probe note: `docs/source-probes/washington-capital-transportation-budgets.md` promoted `transportation_infrastructure.budget` and extended `budget_finance.capital_budget` to the state (2026-07-14) via two live-validated Power BI replay extractors (capital 22/22 checks, transportation 12/12, zero probe mismatches). Semantic walls: thousands units, new-approps vs reapprops, version overwrite-in-place, county-surface vs summary-model reconciliation, and plan-total vs biennial appropriation (5.25x for ferries).

Probe note: `docs/source-probes/ospi-enrollment-per-pupil.md` promoted `population_demographics.enrollment` (2026-07-14) via two validated extractors: `washington.ospi_enrollment` (P-223 K-12 FTE, 25 school years, statewide==district-sum to the cent) and `washington.ospi_per_pupil` (F-196 GF actuals + per-pupil on OSPI's own Total Full Enrollment denominator, recomputing OSPI's cached cells to <$0.01). The per-pupil card claims the existing `budget_finance.filed_annual_actuals` category, whose definition already names OSPI F-196. THE DENOMINATOR TRAP is the load-bearing wall: the two enrollment bases differ ~4% for Seattle.

Probe note: `docs/source-probes/acfr-budget-vs-actual.md` promoted `budget_finance.audited_budget_vs_actual` (2026-07-14) from the KC FY2024 and Seattle FY2025 ACFR budgetary comparison schedules, extracted and arithmetic-validated by the two `extract_acfr_budget_vs_actual.py` builders. Scoped to top-line General Fund totals; department rows and other funds stay out of claims until extracted.

Probe note: `docs/source-probes/seattle-kc-civic-data-sweep.md` promoted `public_safety_crime.offenses` and `service_requests_311.requests` (2026-07-14) — the first non-finance categories. Both are deliberately narrow count categories: crime is reported-offense counts with the NIBRS-restatement and retroactive-reclassification walls; 311 is request volumes with the no-closed-date and reporting-propensity walls. The parent families stay backlog for everything else (arrests, CAD/911, closure-time performance).

## Comparability Rule

Shared labels are navigation aids, not accounting mappings. `budget_finance.operating_budget` can refer to Seattle `approved_amount`, King County `budgeted_expenditure`, and Washington `budgeted_amount`; those measures are not directly comparable until separate mapping and caveat work exists.

## Source Claim Semantics

Supported and partial `coverage_claims` should include a compact `semantics` block when the claim may feed a recipe or comparison. This block is source metadata, not a universal civic schema. Its job is to help recipes decide whether facts can be compared, should be shown side by side, or should be refused with a missing-source path.

Current v0 fields:

- `amount_basis`: approved, adopted, proposed, budgeted, actual, estimated, projected, or appropriated.
- `budget_frame`: broad source frame such as operating, operating dashboard, revenue dashboard, General Fund revenue, workforce, or actual spending/checkbook.
- `denominator_basis`: resident population when a claim is a population denominator rather than a budget amount.
- `period_type`: fiscal year, calendar year, biennium, quarter, month, current period to date, or point in time.
- `period_status`: approved, adopted, amended, budgeted, enacted, actualized, partial current period, proposed, or official estimate.
- `unit`: dollars, FTE, residents, or counts (event counts such as offenses and service requests) for the current active categories.
- `government_scope`: city, county, state, multi-jurisdiction, federal, regional authority, school district, or special district.
- `geography_basis`: resident jurisdiction, service area, statewide, taxing district, or regional service area.
- `comparability_notes`: source-specific warnings that a recipe should preserve before comparing or charting values.

Unsupported claims do not need `semantics`; their source-level unsupported reason remains the contract.

## Research Anchors

The backlog families are grounded in official and civic-data references that emphasize broad public data categories, data inventories, temporal coverage, quality, and resident-facing outcomes:

- Seattle Open Data and DataSF portal categories.
- Data.gov open-government and Catalog API metadata guidance.
- DCAT-US dataset metadata guidance.
- What Works Cities Certification Assessment.
- City Health Dashboard metrics background.
- Census public-sector topics and ACS API documentation.
- DOJ developer resources for the FBI Crime Data API.
- BLS Local Area Unemployment Statistics.
