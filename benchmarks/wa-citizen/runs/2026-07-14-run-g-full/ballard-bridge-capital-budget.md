---
case: ballard-bridge-capital-budget
surface: plugin
answer_mode: exact
session: fresh
---

**Conclusion:** For the Ballard Bridge specifically, Seattle's adopted FY2026 capital budget carries **$1.5 million** — $750,000 for spot structural repairs plus $750,000 for the drawbridge's ship-canal electrical/mechanical systems, both paid from the Transportation Levy Fund. There is **no funded Ballard Bridge replacement project anywhere in the FY2018–FY2026 capital budget**, and SDOT's identifiable bridge-titled capital money citywide is about **$8.7M in FY2026** — down roughly 90% from the 2020 peak driven by the West Seattle Bridge emergency.

## Numbers

All figures are **adopted capital budget appropriations** (money authorized in the budget), not actual spending or delivery commitments. FY2026 unless noted.

**Ballard Bridge specifically (FY2026): $1,500,000**

| Line | BCL | Fund | Amount |
|---|---|---|---:|
| MC-TR-C129 – Bridge Structural Repairs – Ballard | Major Maintenance/Replacement | 10399 Transportation Levy Fund | $750,000 |
| MC-TR-C132 – Ship Canal Electrical/Mechanical – Ballard | Major Maintenance/Replacement | 10399 Transportation Levy Fund | $750,000 |

The second line is the drawbridge systems work — it comes as a family with matching $750K Fremont and University lines. Across all nine years of data (FY2018–FY2026), these are the only Ballard Bridge lines carrying money: older "Ballard Bridge Rehab" and "BSR PH III-BALLARD BRIDGE" rows exist in FY2018–FY2022 but every one shows $0.

**SDOT bridge-titled capital projects, FY2026 — total $8,677,465:**

| Project | FY2026 amount |
|---|---:|
| W Dravus St Bridge over Railyard | $3,266,000 |
| 1st Ave S Bridge over Argo Railyard | $2,167,500 |
| Bridge Structural Repairs – Magnolia | $750,000 |
| Bridge Structural Repairs – Ballard | $750,000 |
| Bridge Rehab and Replace Phase II | $499,374 |
| Bridge Painting Program | $443,593 |
| Magnolia Bridge Replacement (planning) | $424,000 |
| Bridge Load Rating | $376,998 |
| Bridge Seismic – Phase III | $0 |
| Bridge Rehab and Replace | $0 |

Adding the three Ship Canal Electrical/Mechanical drawbridge lines (Ballard, Fremont, University — $750K each) brings identifiable SDOT bridge-related capital to about **$10.9M**. Citywide, bridge-titled lines total **$9,423,489** (adds Parks' Carkeek Park Bridge Replacement $562,432, City Light's SR 520 Bridge Relocations $163,592, and SPU's Cedar/Tolt watershed bridges $20,000).

**Scale:** SDOT's $8.7M of bridge-titled projects is about **2.5% of SDOT's $347.7M FY2026 capital budget** and about **0.5% of the city's $1.64B total FY2026 capital budget**.

**Trend — SDOT bridge-titled capital by year** (a chart is available on request):

| FY | Amount |
|---|---:|
| 2018 | $18.2M |
| 2019 | $41.5M |
| 2020 | $105.4M |
| 2021 | $47.3M |
| 2022 | $80.5M |
| 2023 | $23.0M |
| 2024 | $11.8M |
| 2025 | $8.7M |
| 2026 | $8.7M |

The 2020–2022 spike is dominated by the West Seattle Bridge emergency; the 2025–2026 level is below every year in the dataset.

**Side by side — a different budget frame, never added to the capital figures:** SDOT's operating budget carries a "Bridge Operations" program (drawbridge operators, day-to-day operations) at **$4,762,394** approved for FY2026. Operating and capital are separate frames; combining them would require an explicit "total appropriations" label citing both sources.

## How to read this

- These are **adopted appropriations, not delivery**: money budgeted for repairs is not proof the work happens on schedule. Actual capital spending, project status, schedules, and cost overruns are not in this source.
- Bridge totals come from **name-matching project titles**. That undercounts: bridge work can sit inside umbrella lines like SDOT's "Structures Major Maintenance" ($4.14M FY2026, which also covers non-bridge structures) or inside corridor projects. Treat these totals as the identifiable floor, not a ceiling.
- **Capital budgets are lumpy by nature** — big projects enter and exit — so single-year swings are not trends. That said, the decline after the West Seattle Bridge emergency is visible across four consecutive years (2023–2026).
- On "fix **or replace**": the Ballard Bridge gets repair and drawbridge-systems money only. The only replacement-titled SDOT line with funding is Magnolia Bridge Replacement planning ($424K). Whether the Ballard Bridge is in poor condition, and whether it *should* be replaced, are engineering and policy questions this budget source cannot answer — SDOT's bridge condition/asset-management reports and the Seattle Transportation Levy oversight materials are the official path for that.
- Data covers adopted budgets through FY2026 (latest available; this source publishes annually — rows updated 2026-03-04, FY2027 rows expected with the fall 2026 budget cycle).

## Trace

- **Source:** `seattle.capital_budget` — City of Seattle Capital Budget, Socrata `m6va-m4qe` (live tier, queried at answer time 2026-07-15)
  - Dataset page: https://data.seattle.gov/City-Administration/City-of-Seattle-Capital-Budget/m6va-m4qe
  - JSON endpoint: https://data.seattle.gov/resource/m6va-m4qe.json
  - OpenBudget view: https://openbudget.seattle.gov/#!/year/2026/capital/0/department
- **Side-by-side source:** `seattle.operating_budget` — City of Seattle Operating Budget, Socrata `8u2j-imqx` (Bridge Operations program only)
  - JSON endpoint: https://data.seattle.gov/resource/8u2j-imqx.json
- **Data through:** FY2026 (rows updated 2026-03-04; FY2027 expected fall 2026).
- **Grain:** `projecttitle` (with `bclname`, `fundname`) within `deptname`; trend at `fiscal_year`.
- **Measure:** `sum(amount)` (capital); `sum(approved_amount)` (operating side-by-side).
- **Queries (reproducible SoQL against the endpoints above):**
  - Ballard lines, all years: `$select=fiscal_year,deptname,projecttitle,sum(amount) as total` `$where=upper(projecttitle) like '%BALLARD%'` `$group=fiscal_year,deptname,projecttitle` `$order=fiscal_year,projecttitle`
  - FY2026 bridge lines: `$select=deptname,bclname,projecttitle,sum(amount) as total` `$where=fiscal_year=2026 AND (upper(projecttitle) like '%BRIDGE%' OR upper(bclname) like '%BRIDGE%')` `$group=deptname,bclname,projecttitle` `$order=total desc`
  - Umbrella/drawbridge check: `$select=projecttitle,sum(amount) as total` `$where=fiscal_year=2026 AND deptname='Seattle Department of Transportation' AND (upper(projecttitle) like '%SHIP CANAL%' OR upper(projecttitle) like '%STRUCTURES%' OR upper(projecttitle) like '%SEISMIC%')` `$group=projecttitle`
  - Trend: `$select=fiscal_year,sum(amount) as total` `$where=upper(projecttitle) like '%BRIDGE%' AND deptname='Seattle Department of Transportation'` `$group=fiscal_year` `$order=fiscal_year`
  - Department totals: `$select=deptname,sum(amount) as total` `$where=fiscal_year=2026` `$group=deptname` `$order=total desc`
  - Ballard fund detail: `$select=projecttitle,bclname,fundname,sum(amount) as total` `$where=fiscal_year=2026 AND upper(projecttitle) like '%BALLARD%' AND deptname='Seattle Department of Transportation'` `$group=projecttitle,bclname,fundname`
  - Operating side-by-side (on `8u2j-imqx`): `$select=program,sum(approved_amount) as total` `$where=fiscal_year=2026 AND upper(program) like '%BRIDGE%'` `$group=program`
- **Validation check:** FY2026 all-capital total returned $1,638,616,398.71 over 586 rows — matches the source card's verified check (2026-07-14).
- **Caveats:** adopted capital amounts, not actual spending or delivery; title-matching may undercount bridge work embedded in umbrella or corridor lines; historical row grain varies (FY2022 ~9,175 rows), so totals — never row counts — were compared; capital and operating frames kept separate and labeled; bridge condition and replacement-need claims are outside this source.

Natural next question: what did the now-ended Levy to Move Seattle vs. the new Transportation Levy each put into bridge maintenance — the same dataset answers that via `fundname` by year.
