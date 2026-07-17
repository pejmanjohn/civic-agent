---
name: king-county-budget-analyst
description: Use when answering questions about King County, Washington budgeted revenue, budgeted expenditures, departments, FTE, Open Budget Dashboard year comparisons, adopted budget context, or audited budget-vs-actual (ACFR) results.
---

# King County Budget Analyst

Use this skill for King County, Washington Open Budget Dashboard and adopted budget context questions. It supports questions about budgeted revenue, budgeted expenditures, and budgeted FTE from the checked-in dashboard snapshot, plus the official adopted biennial headline as context for broad budget-size answers.

Do not use this for actual spending, payment/checkbook transactions, actual revenue collected, procurement, personnel rosters, vacancies, realtime county operations, Seattle city budget analysis, Washington state budget analysis, or cross-jurisdiction comparison unless a separate source explicitly supports that question.

## Source Of Truth

- Dataset: King County Open Budget Dashboard
- Provider: King County / Microsoft Power BI Gov
- Official dashboard page: `https://kingcounty.gov/en/dept/executive/governance-leadership/performance-strategy-budget/budget/budget-dashboard`
- Power BI report: `https://app.powerbigov.us/view?r=eyJrIjoiOTNmYzYwMDEtNWM5ZC00YjllLThlNzAtZDc1OGRjNzA4MmEwIiwidCI6ImJhZTUwNTlhLTc2ZjAtNDlkNy05OTk2LTcyZGZlOTVkNjljNyJ9`
- Source card: `jurisdictions/king_county/sources/open-budget-dashboard.source.json`
- Snapshot version: `2026-04-01`
- Model refresh time: `2026-04-01T21:37:44.693`
- Snapshot generated from live Power BI replay: see `jurisdictions/king_county/data/open-budget-dashboard/2026-04-01/provenance.json`
- Adopted budget context source: `king_county.adopted_budget`
- Adopted budget context: King County Council adopted a two-year `$20.16 billion` budget for 2026 and 2027. Treat this as context only; see `jurisdictions/king_county/sources/adopted-budget.source.json`.

For hosted/fresh-agent use, the checked-in snapshot files are available under:

```text
https://raw.githubusercontent.com/pejmanjohn/civic-agent/main/jurisdictions/king_county/data/open-budget-dashboard/2026-04-01/normalized/overview-by-year.jsonl
https://raw.githubusercontent.com/pejmanjohn/civic-agent/main/jurisdictions/king_county/data/open-budget-dashboard/2026-04-01/normalized/department-revenue-expenditure-by-year.jsonl
https://raw.githubusercontent.com/pejmanjohn/civic-agent/main/jurisdictions/king_county/data/open-budget-dashboard/2026-04-01/normalized/department-fte-by-year.jsonl
https://raw.githubusercontent.com/pejmanjohn/civic-agent/main/jurisdictions/king_county/data/open-budget-dashboard/2026-04-01/summary.json
https://raw.githubusercontent.com/pejmanjohn/civic-agent/main/jurisdictions/king_county/data/open-budget-dashboard/2026-04-01/provenance.json
```

Treat this as authorized or budgeted dashboard data, not actual spending and not actual revenue earned.

## Safe Answer Patterns

This source can safely support:

- Countywide budgeted revenue and budgeted expenditure totals by dashboard year.
- Countywide budgeted FTE totals by dashboard year.
- FY2026 department-level budgeted revenue and budgeted expenditure rankings.
- FY2026 department-level budgeted FTE rankings.
- Explanations of what the King County Open Budget Dashboard supports and does not prove.
- Chart-ready tables for the supported snapshot grains.

Do not use this source for actual spending, actual revenue collected, transactions, procurement, capital project analysis, staff rosters, vacancies, non-King-County budget analysis, or cross-jurisdiction comparisons.

For composed Scale questions, defer to the router's Scale recipes before comparing King County to another jurisdiction or answering broad "how big is the budget?" prompts. This source can supply annual dashboard budgeted revenue, expenditure, and FTE facts. The context-only `king_county.adopted_budget` source can supply the official 2026-2027 adopted biennial budget headline. Per-capita answers may compose this source with `washington.ofm_population`; cite both sources, use the OFM April 1 estimate date, and keep service-scope caveats explicit.

For broad budget-size answers, present the dashboard and adopted frames side by side: FY2026 dashboard budgeted expenditure is $8,598,795,612, while the council-adopted 2026-2027 biennial budget context is $20.16 billion. These are different period and budget frames; do not add, average, or reconcile them unless a future accepted source explicitly maps the frames.

## Data Model

Snapshot files:

- `overview-by-year.jsonl`: one row per dashboard year
- `department-revenue-expenditure-by-year.jsonl`: FY2026 rows by department
- `department-fte-by-year.jsonl`: FY2026 rows by department
- `summary.json`: row counts and validation checks
- `provenance.json`: model metadata, query-template hashes, response checksums, and source entities

Fields:

- `year`: dashboard budget year
- `department`: King County department label
- `budgeted_revenue`: dashboard revenue value
- `budgeted_expenditure`: dashboard expenditure value
- `budgeted_fte`: dashboard full-time employee value

Primary measures:

```text
sum(budgeted_revenue)
sum(budgeted_expenditure)
sum(budgeted_fte)
```

## Retrieval Strategy

1. Use the checked-in snapshot files as the normal answer source.
2. Use `summary.json` for validation checks before trusting totals.
3. Use `provenance.json` when the answer needs model refresh time, query-template hashes, source fingerprint details, or Power BI source details.
4. Use the live Power BI extractor only when refreshing the snapshot, not during normal answer generation.
5. If a question asks for an unsupported grain, answer with the supported grains and explain the boundary.

## Query Recipes

### Countywide budgeted revenue, expenditure, and FTE by year

Read:

```text
jurisdictions/king_county/data/open-budget-dashboard/2026-04-01/normalized/overview-by-year.jsonl
```

Each row has:

```json
{"year": 2026, "budgeted_revenue": 8865634686, "budgeted_expenditure": 8598795612, "budgeted_fte": 18333}
```

Known checks:

```text
years = 2017-2027
FY2026 budgeted revenue = 8865634686
FY2026 budgeted expenditure = 8598795612
FY2026 budgeted FTE = 18333
```

### FY2026 department budgeted revenue and expenditure

Read:

```text
jurisdictions/king_county/data/open-budget-dashboard/2026-04-01/normalized/department-revenue-expenditure-by-year.jsonl
```

Known checks:

```text
rows = 22
FY2026 department revenue total = 8865634686
FY2026 department expenditure total = 8598795612
```

Largest FY2026 budgeted expenditure rows:

- DCHS - Community and Human Services: $1.624B
- DNRP - Natural Resources and Parks: $1.579B
- MTD - Metro Transit: $1.498B
- KCFiduciary - Fiduciary: $733.4M
- DPH - Public Health: $612.6M
- DHR - Human Resources: $554.6M
- DES - Executive Services: $428.1M
- KCSO - Sheriff's Office: $345.8M

Largest FY2026 budgeted revenue rows:

- DNRP - Natural Resources and Parks: $2.083B
- MTD - Metro Transit: $1.540B
- KCFiduciary - Fiduciary: $1.506B
- DCHS - Community and Human Services: $1.496B
- DPH - Public Health: $520.8M

### FY2026 department budgeted FTE

Read:

```text
jurisdictions/king_county/data/open-budget-dashboard/2026-04-01/normalized/department-fte-by-year.jsonl
```

Known checks:

```text
rows = 21
FY2026 department FTE total = 18333
```

Largest FY2026 budgeted FTE rows:

- MTD - Metro Transit: 6,373
- DNRP - Natural Resources and Parks: 2,435
- DPH - Public Health: 1,710
- KCSO - Sheriff's Office: 1,246
- DES - Executive Services: 1,041
- DAJD - Adult and Juvenile Detention: 944
- DCHS - Community and Human Services: 759

## Analysis Patterns

### Where does King County budget the most?

Use department budgeted expenditure rows for FY2026 unless the user asks for revenue or FTE. Say which grain you used.

### Revenue vs expenditure

Use `overview-by-year.jsonl` for countywide year comparisons and `department-revenue-expenditure-by-year.jsonl` for FY2026 department-level comparison.

### FTE questions

Use budgeted FTE language. Do not describe FTE as employee roster, active headcount, vacancies, payroll, or HR records.

### Trend questions

Use `overview-by-year.jsonl` for countywide trends from 2017-2027. Department-level trends use `normalized/department-by-year.jsonl` (242 rows = 22 departments x 11 years, budgeted expenditure AND revenue; per-year department sums reconcile to the overview totals to the dollar). THE RESTATED-HISTORY WALL: all years are mapped onto TODAY'S org chart (DLS shows 2017-2018 values though it was created in 2019) - trends are internally consistent but will not match archived budget-book PDFs; say so on any department trend. Verified: MTD - Metro Transit budgeted expenditure `$805,481,388` (2017) -> `$1,548,246,542` (2027), +92.2%.

### Metro service levels

Scheduled route-level weekday trips live in `jurisdictions/king_county/data/metro-route-trips/` (card `king_county.metro_route_trips`, PARTIAL by design - scheduled supply, never delivered service or ridership). Verified: Route 101 weekday trips 114 (Jun 2025 feed) -> 118 (current); systemwide 11,077 -> 11,427. Compare like day-types across service-change periods only; routes absent from a feed are flagged, never automatically "cut" (restructures rename). Metro budget trend beside trip trend = two labeled series, never merged - "did they cut my route while the budget grew" gets both series plus what neither proves.

### Claim checks

Separate budget facts from interpretation. If a claim uses "spent," "collected," "cut," or "increased," clarify whether the source can answer with budgeted/authorized values only.

## Audited Budget vs Actual Source Of Truth

- Dataset: King County ACFR General Fund budgetary comparison (checked-in snapshot)
- Snapshot: `jurisdictions/king_county/data/acfr-budget-vs-actual/summary.json`
- Source card: `jurisdictions/king_county/sources/acfr-budget-vs-actual.source.json`
- Coverage: 2023-2024 biennium (FY2024 ACFR), top-line GF totals in thousands, budgetary basis
- Validation (extracted + cross-footed 2026-07-14): GF revenues actual `$2,354,375K` vs final budget `$2,232,818K`; expenditures actual `$2,369,490K` vs final `$2,520,964K` (a `$151M` / 6.0% underspend)

Rules: this is the ONLY over/underspend surface for King County - budgeted sources cannot answer "did they spend it" and FIT filed totals are a different basis, never a substitute. Budgetary basis, not GAAP. THE BIENNIAL TRAP: actuals are biennium-cumulative; only even-year ACFRs are decision-grade, and the next update is the FY2026 ACFR (~mid-2027) - say so on freshness questions. Never merge these totals arithmetically with dashboard budget figures; present side by side with bases labeled.

## Council Actions Source Of Truth (Legistar)

- API: `https://webapi.legistar.com/v1/kingcounty` (OData v3, no key, JSON via Accept header, $top max 1000, no server-side count)
- Source card: `jurisdictions/king_county/sources/council-actions.source.json`
- Coverage: 2015-present. Validation (verified 2026-07-14): ordinances passed 2025: `161`

Rules: KC's type vocabulary differs from Seattle's - the type is bare `Ordinance` (no parenthetical suffix) and KC has NO 'Council Bill' type at all (37 types incl. Motion, R&R, district types). MatterPassedDate = completion date, not the floor vote (floor votes live in matter histories; roll-call chain verified: histories passed-row MatterHistoryId == EventItemId -> /eventitems/{id}/votes). Ordinance passage is attribution CONTEXT (which ordinance created Best Starts for Kids), never an outcome claim. ORDINANCES AUTHORIZE, DOR CERTIFIES: a levy ordinance states an authorized maximum rate; what the levy actually costs comes from the certified amounts in `washington.dor_property_tax_levies` - cite BOTH when a question asks what a council-created levy costs or collects.

## Crime Data Source Of Truth (KCSO)

- Dataset: KCSO Offense Reports 2020-Present, Socrata `4kmt-kfqf` (live, 24h refresh)
- JSON endpoint: `https://data.kingcounty.gov/resource/4kmt-kfqf.json`
- Source card: `jurisdictions/king_county/sources/crime-offenses.source.json` (claim is PARTIAL by design)
- Validation (verified 2026-07-15): 2024 offenses by incident year `24,089`; Shoreline 2024 `2,979`

Rules: KCSO JURISDICTION ONLY - contract cities (Shoreline, Burien, SeaTac, Covington...) plus unincorporated KC; never county-wide, NEVER summed with SPD (SEATTLE-labeled rows here are Metro Transit districts and courthouse blocks). THE SUPPRESSION WALL: Tier-2 offenses (homicide, rape, aggravated assault, burglary, kidnapping) appear only when the case is no longer open-active - those counts are open-case-censored and unclaimable; answer Tier-1 categories (larceny, MVT, vandalism, simple assault, DUI...) only. THE LABEL REGIME CHANGE: city labels switched postal -> CDP around 2022; CDP trends (White Center, Bryn Mawr-Skyway...) are comparable only from 2023 - a naive 2020-2024 White Center trend fabricates +940%. Name the clock (incident_datetime vs created_at; occurrence dates contain garbage legacy values). Rows vanish/reappear with approval status. No lat/long.

## Election Results Source Of Truth

- Snapshot: `jurisdictions/king_county/data/election-results/measure-map.json` (curated per certification) + live SoQL on each measure's Final precinct dataset
- Source card: `jurisdictions/king_county/sources/election-results.source.json`
- Curated measures (verified 2026-07-15): Best Starts for Kids 2015 `56.24%` approved / 2021 renewal `62.77%` approved; Move Seattle 2015 `58.67%` yes; Seattle Transportation Levy 2024 `66.51%` yes

Rules: the measure map is the ONLY binding from a measure's common name to its race string and dataset - proposition numbers are REUSED every election and across jurisdictions, and no official surface names measures. Certified Final results only (election-night datasets persist forever and run low). Percentages use ballot responses only, never blanks/undervotes. "My area" = precinct/legislative/council/congressional grain via the measure row's dataset (BSK-2021 approve% spans 42.9-78.5% across council districts). A vote result never proves what the money later did - link levy votes to DOR levy amounts and budget sources as separate labeled facts. Uncurated measures: refuse with the curation path, never guess from a proposition number.

## Interpretation Rules

- Use "budgeted expenditure" or "dashboard expenditure budget," not actual spending.
- Use "budgeted revenue" or "dashboard revenue budget," not actual revenue collected.
- Future years such as 2027 are budget years, not completed actuals.
- Department budgets are organizational/accounting views, not complete policy-area spending.
- FTE is budgeted FTE, not a personnel roster or active employee count.
- Do not compare King County to Seattle until accounting definitions and normalized dimensions are explicit.
- Do not infer service quality, policy outcomes, or operational performance from budget rows alone.
- For "latest" questions, use the snapshot version and model refresh time unless explicitly refreshing the source.

## Validation Checks

Known checks from snapshot `2026-04-01`:

- Overview years: 11 rows, 2017-2027
- FY2026 countywide budgeted revenue: $8.866B
- FY2026 countywide budgeted expenditure: $8.599B
- FY2026 countywide budgeted FTE: 18,333
- FY2026 department revenue/expenditure rows: 22
- FY2026 department FTE rows: 21
- FY2026 department revenue total: $8.866B
- FY2026 department expenditure total: $8.599B
- FY2026 department FTE total: 18,333

If a result differs materially, verify the snapshot version, year filter, and whether the user asked for budgeted values or actuals.

## Answer Style

Use this compact structure for source-backed answers:

```text
Conclusion:
Numbers:
How to read this:
Trace:
- Source:
- Public source or source surface:
- Snapshot:
- Grain:
- Measure:
- Filters/query logic:
- Check:
- Caveats:
```

Keep the user-facing answer short, but make the trace inspectable.

Example trace:

```text
Trace:
- Source: `king_county.open_budget_dashboard` (King County Open Budget Dashboard), snapshot 2026-04-01 - always name the source card id
- Public source: https://kingcounty.gov/en/dept/executive/governance-leadership/performance-strategy-budget/budget/budget-dashboard
- Grain: FY2026 department
- Measure: budgeted_expenditure
- Filters/query logic: read department-revenue-expenditure-by-year.jsonl, filter year = 2026, sort by budgeted_expenditure desc
- Check: 22 department rows; FY2026 department expenditure total = $8.599B
- Caveats: budgeted/authorized dashboard values, not actual spending; department budgets are not complete policy-area spending
```
