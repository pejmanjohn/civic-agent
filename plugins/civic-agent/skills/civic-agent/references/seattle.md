---
name: seattle-budget-analyst
description: Use when answering questions about Seattle operating budget spending, departments, programs, funds, labor/non-labor split, budget line items, accounting offsets, year-over-year budget changes, capital projects, city employee pay, reported crime, 311 service requests, or audited budget-vs-actual (ACFR) results.
---

# Seattle Budget Analyst

Use this skill for City of Seattle operating budget questions. It supports questions about services, departments, programs, funds, labor/non-labor split, unusual rows, and year-over-year changes from FY2018-FY2026.

Do not use this for realtime city activity, map visualizations, actual payments/checkbook data, staffing headcount, capital budget, or Washington state budget analysis unless the user explicitly asks for broader context.

## Source Of Truth

- Dataset: City of Seattle Operating Budget
- Provider: Socrata / data.seattle.gov
- Socrata ID: `8u2j-imqx`
- JSON endpoint: `https://data.seattle.gov/resource/8u2j-imqx.json`
- CSV endpoint: `https://data.seattle.gov/resource/8u2j-imqx.csv?$limit=50000`
- Metadata endpoint: `https://data.seattle.gov/api/views/8u2j-imqx`
- OpenBudget page: `https://openbudget.seattle.gov/#!/year/2026/operating/0/department`
- Known years: FY2018-FY2026 as of June 2026
- Refresh frequency in metadata: One Time

Treat this as annual/static budget publication data, not realtime data.

## Safe Answer Patterns

This source can safely support:

- Annual approved operating budget totals by fiscal year.
- FY2018-FY2026 comparisons by service, department, program, fund, fund type, or Labor/Non-Labor description.
- FY2026 service, department, program, fund, and Labor/Non-Labor rankings.
- Department drill-downs into programs, funds, fund types, and Labor/Non-Labor rows.
- Inspection of negative, zero, blank, and unusual `approved_amount` rows.
- Chart-ready tables for Seattle operating budget trends and department growth using `approved_amount`.

Do not use this source for actual spending, payments, realtime city activity, staffing/headcount, capital budget, or non-Seattle budget analysis.

For composed Scale questions, defer to the router's Scale recipes before comparing Seattle to another jurisdiction or computing per-capita values. This source can supply Seattle approved operating-budget facts, but it does not supply inflation adjustments or non-operating budget frames. Per-capita answers may compose this source with `washington.ofm_population`; cite both sources, use the OFM April 1 estimate date, and keep service-scope caveats explicit.

## Data Model

Fields:

- `fiscal_year`: numeric fiscal year
- `service`: high-level city service area
- `department`: department or office
- `program`: budget program
- `fund`: fund code/name
- `fund_type`: fund category/name
- `expense_type`: usually `Expenditures`
- `description`: `Labor` or `Non-Labor`
- `approved_amount`: numeric approved budget amount; may be positive, zero, negative, or blank

Canonical hierarchy:

```text
service -> department -> program -> fund -> description
```

Primary measure:

```text
sum(approved_amount)
```

## Retrieval Strategy

1. For simple totals and grouped answers, query Socrata with SoQL.
2. For multi-step analysis, download the CSV once and compute locally.
3. For vague questions, start at `service` or `department`, then drill into `program` and `fund`.
4. For time comparisons, group by `fiscal_year` plus the requested dimension.
5. For surprising results, inspect raw rows before explaining.
6. If a query returns unexpected totals, re-check filters, null handling, and whether the question asked for operating budget only.

Use `curl --get` with `--data-urlencode` for SoQL parameters.

## Query Recipes

### FY2026 operating total

```bash
curl -sS --get 'https://data.seattle.gov/resource/8u2j-imqx.json' \
  --data-urlencode '$select=sum(approved_amount) as total,count(*) as rows' \
  --data-urlencode '$where=fiscal_year=2026'
```

Expected check as of June 2026:

```text
total ~= 7311905121.57
rows = 7622
```

### Top departments in FY2026

```bash
curl -sS --get 'https://data.seattle.gov/resource/8u2j-imqx.json' \
  --data-urlencode '$select=department,sum(approved_amount) as total,count(*) as rows' \
  --data-urlencode '$where=fiscal_year=2026' \
  --data-urlencode '$group=department' \
  --data-urlencode '$order=total desc' \
  --data-urlencode '$limit=20'
```

### Service totals in FY2026

```bash
curl -sS --get 'https://data.seattle.gov/resource/8u2j-imqx.json' \
  --data-urlencode '$select=service,sum(approved_amount) as total,count(*) as rows' \
  --data-urlencode '$where=fiscal_year=2026' \
  --data-urlencode '$group=service' \
  --data-urlencode '$order=total desc'
```

### Department over time

```bash
curl -sS --get 'https://data.seattle.gov/resource/8u2j-imqx.json' \
  --data-urlencode '$select=fiscal_year,department,sum(approved_amount) as total' \
  --data-urlencode '$where=department="Seattle Police Department"' \
  --data-urlencode '$group=fiscal_year,department' \
  --data-urlencode '$order=fiscal_year'
```

### Compare multiple departments over time

```bash
curl -sS --get 'https://data.seattle.gov/resource/8u2j-imqx.json' \
  --data-urlencode '$select=fiscal_year,department,sum(approved_amount) as total' \
  --data-urlencode '$where=department in("Seattle Police Department","Seattle Fire Department","Human Services Department")' \
  --data-urlencode '$group=fiscal_year,department' \
  --data-urlencode '$order=fiscal_year,department'
```

### Department growth from FY2018 to FY2026

Use this for chart requests like "which Seattle departments had the largest budget increases from 2018 to 2026." Query both years, then compute `increase = total_2026 - total_2018` locally and sort by `increase desc`.

```bash
curl -sS --get 'https://data.seattle.gov/resource/8u2j-imqx.json' \
  --data-urlencode '$select=fiscal_year,department,sum(approved_amount) as total' \
  --data-urlencode '$where=fiscal_year in(2018,2026)' \
  --data-urlencode '$group=fiscal_year,department' \
  --data-urlencode '$order=department,fiscal_year'
```

Important caveat: departments can appear, disappear, or change structure. If a department has no FY2018 row but a large FY2026 total, show it but label the increase as "new/no FY2018 match" rather than organic growth.

If a department name is uncertain, discover matching department values first:

```bash
curl -sS --get 'https://data.seattle.gov/resource/8u2j-imqx.json' \
  --data-urlencode '$select=department,count(*) as rows' \
  --data-urlencode "$where=upper(department) like '%POLICE%'" \
  --data-urlencode '$group=department' \
  --data-urlencode '$order=department'
```

### Department drill-down by program

```bash
curl -sS --get 'https://data.seattle.gov/resource/8u2j-imqx.json' \
  --data-urlencode '$select=program,sum(approved_amount) as total,count(*) as rows' \
  --data-urlencode '$where=fiscal_year=2026 AND department="Seattle Police Department"' \
  --data-urlencode '$group=program' \
  --data-urlencode '$order=total desc'
```

### Labor vs non-labor

```bash
curl -sS --get 'https://data.seattle.gov/resource/8u2j-imqx.json' \
  --data-urlencode '$select=description,sum(approved_amount) as total,count(*) as rows' \
  --data-urlencode '$where=fiscal_year=2026' \
  --data-urlencode '$group=description' \
  --data-urlencode '$order=total desc'
```

### Biggest negative rows

```bash
curl -sS --get 'https://data.seattle.gov/resource/8u2j-imqx.json' \
  --data-urlencode '$select=fiscal_year,service,department,program,fund,fund_type,description,approved_amount' \
  --data-urlencode '$where=fiscal_year=2026 AND approved_amount < 0' \
  --data-urlencode '$order=approved_amount asc' \
  --data-urlencode '$limit=25'
```

### Full CSV for local analysis

```bash
curl -L -sS 'https://data.seattle.gov/resource/8u2j-imqx.csv?$limit=50000' \
  -o seattle-operating-budget.csv
```

## Analysis Patterns

### Where does the money go?

Start with service totals, then department totals, then largest programs. If the user did not specify a grain, say which grain you used.

### Compare departments

Group by `fiscal_year` and `department`. Report current totals, absolute change, and percent change. Be careful with departments that appear, disappear, or are renamed.

For largest-increase charts, calculate change from the earliest requested year to the latest requested year and chart the top departments by absolute dollar increase. Include departments with missing baseline years separately or mark them clearly.

### Drill into a department

Filter by `department`, then group by `program`. If useful, split by `description` for Labor / Non-Labor or by `fund` / `fund_type`.

### Find growth or decline

Compare the earliest and latest years requested. Exclude blank amounts from numeric sums. Note that zero and negative rows can affect net totals.

### Explain funds

Group by `fund_type` or `fund`. Explain that fund-based views are about financing/accounting structure, not necessarily direct resident-facing services.

### Investigate weird rows

Look for negative, zero, and blank `approved_amount` rows. Treat negative rows as likely accounting offsets, recoveries, transfers, or internal cost allocation unless the raw row shows otherwise.

## Capital Budget Source Of Truth

- Dataset: City of Seattle Capital Budget, Socrata `m6va-m4qe` (live)
- JSON endpoint: `https://data.seattle.gov/resource/m6va-m4qe.json`
- Source card: `jurisdictions/seattle/sources/capital-budget.source.json`
- Coverage: FY2018-FY2026; measure `amount`; grains deptname / bclname / projecttitle / fundname
- Validation (verified 2026-07-14): FY2026 total `$1,638,616,398.71` over 586 rows, 8 departments

Rules: adopted CAPITAL amounts - a separate frame from the operating budget. Never sum capital and operating without labeling the result total appropriations and citing both cards. Capital is lumpy by nature: single-year swings are not trends. Project questions ("bridge money"): filter projecttitle/bclname with `like`, and say budgeted amounts are not delivery commitments. Historical row grain varies (FY2022 ~9,175 rows); compare totals, never row counts.

## Wage Data Source Of Truth

- Dataset: City of Seattle Wage Data, Socrata `2khk-5ukd` (live)
- JSON endpoint: `https://data.seattle.gov/resource/2khk-5ukd.json`
- Source card: `jurisdictions/seattle/sources/wage-data.source.json`
- Coverage: current roster snapshot (rows updated 2026-05-22); measure `hourly_rate`; 14,194 employees, 41 departments, 1,190 titles

Rules: hourly BASE rates, not annual earnings, overtime, or total compensation - annualizing (rate x 2080) must be labeled an approximation. Roster snapshot, not budgeted FTE: never treat row counts as authorized positions. PRIVACY POSTURE: rows are named individuals under public records; answer at department/job-title aggregate grain by default (avg/median/min-max), and quote an individual's row ONLY when the user explicitly asks about a named public employee, with the public-records framing stated.

## Crime Data Source Of Truth

- Dataset: SPD Crime Data 2008-Present, Socrata `tazs-3rd5` (live, daily refresh)
- JSON endpoint: `https://data.seattle.gov/resource/tazs-3rd5.json`
- Source card: `jurisdictions/seattle/sources/crime-offenses.source.json`
- Coverage: reported offenses 2008-present; grains offense/report dates, category, sub-category, NIBRS code, precinct, neighborhood, beat
- Validation (verified 2026-07-14): 2025 offenses by offense_date `77,875` (PROPERTY 36,627 / ALL OTHER 36,134 / VIOLENT 5,114); 1,547,543 total rows

Rules: OFFENSE grain (one report can carry several offenses) - never call these incidents. Name the clock on every count: `offense_date` (occurrence) vs `report_date_time` (reporting) differ. Counts are finalized-report only and RECLASSIFY retroactively: treat the trailing ~2 weeks as incomplete and re-run rather than reuse historical figures. Never compare against pre-2019 UCR-published stats (May 2019 NIBRS restatement). `offense_category` has 3 coarse buckets with ~46% in ALL OTHER - use `offense_sub_category`. 14.5% of rows have redacted locations (person/society crimes), so geographic breakdowns undercount those categories. These are reported offenses, never victimization or outcomes; no clearance/arrest fields here. Crime trend beside budget trend = two separate labeled series, never a causal merge.

## 311 Service Requests Source Of Truth

- Dataset: Customer Service Requests (311 / Find It Fix It), Socrata `5ngg-rpne` (live, daily refresh)
- JSON endpoint: `https://data.seattle.gov/resource/5ngg-rpne.json`
- Source card: `jurisdictions/seattle/sources/service-requests.source.json`
- Coverage: service requests 2013-present; grains type, department, channel, status, council district, police precinct, ZIP
- Validation (verified 2026-07-14): 2025 requests `337,937` (2024: `296,409`); top 2025 types Unauthorized Encampment 76,790, Abandoned Vehicle 60,690, Graffiti 35,367

Rules: request VOLUMES measure reporting propensity, not conditions - 76,790 encampment reports is not 76,790 encampments, and volume growth can be app adoption. Duplicates are flagged, not removed (~3.6%): filter duplicate statuses for distinct-issue counts. NO closed-date field exists HERE: closure-time questions route to the companion tracking source below. Never sum with the standalone per-type datasets (Graffiti, Illegal Dumping, Encampments) - they overlap this one. Status values are workflow states, not outcomes.

## 311 Status Tracking Source Of Truth (closure times)

- Dataset: Customer Service Request Tracking Data (pilot), Socrata `43nw-pkdq` (live, daily refresh)
- JSON endpoint: `https://data.seattle.gov/resource/43nw-pkdq.json`
- Source card: `jurisdictions/seattle/sources/service-request-tracking.source.json`
- Join: `servicerequestnumber` == the main 311 dataset's `servicerequestnumber` (NEVER `linkedrequestnumber` - that points to the SUCCESSOR request created on transfer)
- Validation (verified 2026-07-14): Illegal Dumping median days-to-close, duplicate-filtered: 2023: `5` (n=20,180), 2024: `6` (n=21,685), 2025: `7` (n=25,141)

Rules: PILOT SCOPE - closure times exist only for Abandoned Vehicle, Illegal Dumping, Graffiti, and Public Litter Cans (Streetlight Repair is in the data but UNSAFE at 9.4% join coverage; everything else, encampments included, has no tracking). NOTHING before 2023: latency questions spanning 2022 say "not computable from public data" for those years. Closure = min(updateddate) among Closed rows after deduping (request, date, text) triples - literal duplicate rows exist. Closure is a workflow state, not resolution: 25.4% of 2024 Illegal Dumping closures are transfer hand-offs, and excluding them raises the median 6 to 7 days - state that sensitivity. Timestamps are date-grain; truncate before differencing. `statusorder` is a category code, not a sequence.

## Council Actions Source Of Truth (Legistar)

- API: `https://webapi.legistar.com/v1/seattle` (OData v3, no key, JSON via Accept header, $top max 1000, no server-side count)
- Source card: `jurisdictions/seattle/sources/council-actions.source.json`
- Coverage: 2015-present. Validation (verified 2026-07-14): ordinances passed 2023: `243`, 2024: `183`, 2025: `211`

Rules: THE RETYPING TRAP - passed Council Bills are re-typed to `Ordinance (Ord)`; count passage as MatterTypeName eq 'Ordinance (Ord)' + MatterPassedDate window (the naive Council-Bill query returns bulk-retirement junk). MatterPassedDate = completion (mayor signature/attestation), NOT the floor-vote date - floor votes live in `/matters/{id}/histories`. Roll-call chain: histories row with passed-flag 'Pass' -> its MatterHistoryId IS the EventItemId -> `/eventitems/{id}/votes`. Roster via `/officerecords` (council body + end-date bounded), never `/persons`. Full text and fiscal notes are attachments, not the texts endpoint. Ordinances are attribution CONTEXT for budget questions ("which ordinance created the levy"), never outcome claims.

## Audited Budget vs Actual Source Of Truth

- Dataset: Seattle ACFR General Fund budgetary comparison, schedule C-1 (checked-in snapshot)
- Snapshot: `jurisdictions/seattle/data/acfr-budget-vs-actual/summary.json`
- Source card: `jurisdictions/seattle/sources/acfr-budget-vs-actual.source.json`
- Coverage: FY2025 (published ~June 2026), top-line GF totals in thousands, budgetary basis
- Validation (extracted + cross-footed 2026-07-14): GF revenues actual `$2,407,090K` vs budget `$2,114,841K` (+`$292M`); expenditures+encumbrances actual `$2,652,885K` vs final budget `$3,154,773K` (a `$502M` / 15.9% underspend against a final budget that grew `$429M` from original)

Rules: this is the ONLY over/underspend surface for Seattle - the operating budget source is approved amounts, never actuals. Budgetary basis, not GAAP, and EXPENDITURES INCLUDE ENCUMBRANCES: say "spent or committed", never bare "spent", when citing these. Name original vs final budget when quoting variances (the $502M underspend is against the amended budget). Annual grain - not comparable to King County's biennium-cumulative figures without saying so. Never merge with operating-budget dollars; side by side, bases labeled.

Fund grain: `funds.jsonl` carries every annually budgeted governmental fund across schedules C-1..C-6 (FY2025: 64 funds - GF, Transportation, 25 special revenue, 3 debt service, 33 capital projects, 1 permanent), with `allfunds-summary.json` rolling up to FY2025 actual revenues `$3,826,477K` (~$3.83B) and expenditures+encumbrances `$4,056,495K` (~$4.06B) vs a `$4,906,981K` final budget. THE SCOPE WALL: this rollup is annually budgeted governmental funds ONLY - proprietary funds (City Light, SPU) are excluded, so $4.06B is NOT the whole $8-9B city and must never be presented as citywide. Overspend answers carry their mechanics: the largest FY2025 fund overspend (General Bond Interest & Redemption, $128.1M actual vs $21.3M final, +503%) is debt-refunding activity covered by unbudgeted transfers in - not runaway operational spending; Business Improvement Areas ($49.0M vs zero budget) is unappropriated pass-through assessments. Say so, or the number lies.

Department grain: `departments.jsonl` carries every C-1 expenditure program row (FY2025: 163 programs, 47 departments) plus computed department subtotals - the PDF prints no subtotals, and every column ties exactly to the printed GF total. FY2025 verified: POLICE actual `$468,102K` vs final `$468,126K` (fully spent) vs original `$447,905K`; top departments by actual: POLICE, HUMAN RESOURCES `$443,129K`, FIRE `$340,741K`, HUMAN SERVICES `$259,069K`, PARKS & RECREATION `$152,524K`. The fiscal year travels via the sibling summary.json - always read the pair. GENERAL FUND ONLY: departmental GF rows are not a department's whole budget (capital and other funds live elsewhere); say so whenever a department's GF actual looks smaller than its publicized budget.

## Building Permits Source Of Truth

- Dataset: SDCI Building Permits, Socrata `76t5-zqzr` (live, daily FULL-REPLACE refresh, ~2-day lag)
- JSON endpoint: `https://data.seattle.gov/resource/76t5-zqzr.json`
- Source card: `jurisdictions/seattle/sources/building-permits.source.json`
- Validation (verified 2026-07-16): 2024 permits issued `5,890` (1,031 New / 3,811 Add-Alt / 539 Demo / 275 Roof / 17 Grading); gross New-construction units `6,519`

Rules: THREE CLOCKS - name applied vs issued vs completed on every count ("permitted last year" = the ISSUED clock; 27% of rows are applications never/not-yet issued). "How many homes permitted" has NO single number: the honest recipe is gross `housingunitsadded` on `permittypedesc='New'` + `permittypemapped='Building'` permits, with the phased-duplication band stated (2024: 6,519, or 5,976 excluding phased children). NEVER sum units across all types - demolition permits carry phantom adds (the same 734 units appear on 3 records at one address). `housingunits` is NET; added/removed are null on half the rows. Never additive with the MUP dataset. Timing answers go BY TYPE (Add/Alt ~33 days vs New Multifamily ~539), never one median, with the survivorship caveat. Permits are permission - never construction, completion, or housing production.

## Interpretation Rules

- Do not call this realtime data.
- Do not describe every row as direct spending on residents.
- Use `approved_amount` as the default numeric measure.
- Sum at the grain the user asked for.
- If the user asks "where does money go?" and does not specify grain, start with `service` and `department`.
- Negative rows are real budget/accounting rows, not automatic data errors.
- Zero rows may represent configured budget lines with no approved amount.
- Blank `approved_amount` rows should be excluded from numeric sums unless auditing missing data.
- `description` only means Labor or Non-Labor; it is useful but coarse.
- Utility budgets and enterprise funds can dominate totals, so "largest department" is not the same as "largest discretionary priority."
- For policy or political questions, separate budget facts from interpretation.
- For cross-year comparisons, warn that budget structure, program names, and department names may change.

## Validation Checks

Known checks as of June 2026:

- Total rows across FY2018-FY2026: about 35,891
- FY2026 rows: 7,622
- FY2026 operating total: about $7.312B
- FY2026 departments: 44
- FY2026 programs: about 380
- FY2026 funds: about 84
- FY2026 descriptions: Labor and Non-Labor

Known largest FY2026 departments:

- Seattle City Light: about $1.30B
- Seattle Public Utilities: about $1.21B
- Seattle Police Department: about $489M
- Seattle Department of Human Resources: about $486M
- Finance General: about $460M

If a result differs materially, verify the year filter, the dataset ID, and whether blank/null values were handled correctly.

## Answer Style

Lead with the plain-English conclusion, then show the numbers.

Use this shape:

```text
Conclusion: [one sentence]

Numbers:
- [dimension]: $X
- [dimension]: $Y

How to read this:
[brief explanation of grain, caveats, and budget meaning]

Trace:
- Source: `seattle.operating_budget` (City of Seattle Operating Budget, Socrata `8u2j-imqx`) - always name the source card id
- Grain: [service / department / program / fund / description / row]
- Measure: sum(`approved_amount`)
- Filters/query logic: [plain-English description]
- Check: [row count, known total, or validation check when useful]
- Caveats: [approved operating budget, not actual spending; other relevant caveats]
```

Round large dollar amounts to human scale unless exact values matter. For comparisons, include both absolute dollar change and percent change. Mention the dimension used: service, department, program, fund, or Labor/Non-Labor.

When helpful, end with one natural next drill-down question, not a long menu.
