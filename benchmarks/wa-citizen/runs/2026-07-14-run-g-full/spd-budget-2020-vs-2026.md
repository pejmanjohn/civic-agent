---
case: spd-budget-2020-vs-2026
surface: plugin
answer_mode: exact
session: fresh
---

## Conclusion

Seattle Police Department's approved operating budget is up about **$80.0M (+19.6%)** since 2020 — from **$408.6M in FY2020 to $488.6M in FY2026** — but it was not a straight line: the budget dropped about 13% into 2021–2022 (partly because 911 dispatch was moved out of SPD into a new department), then grew every year since, passing its 2020 level in 2025.

## Numbers

Seattle Police Department, approved operating budget by fiscal year:

| Fiscal year | Approved budget | Change vs prior year |
|---|---:|---:|
| 2020 | $408.6M | — |
| 2021 | $363.0M | -$45.6M (-11.2%) |
| 2022 | $355.5M | -$7.5M (-2.1%) |
| 2023 | $374.3M | +$18.8M (+5.3%) |
| 2024 | $384.9M | +$10.6M (+2.8%) |
| 2025 | $457.9M | +$73.0M (+19.0%) |
| 2026 | $488.6M | +$30.7M (+6.7%) |

- **FY2020 → FY2026 change: +$79,974,485 (+19.6%)** (exact: $408,611,750 → $488,586,234.95)
- Structural context from the same dataset: a new **Community Safety and Communications Center** department appears in FY2021 at $17.9M (renamed **Community Assisted Response and Engagement (CARE)** from FY2025; $68.6M in FY2026). It houses 911 dispatch and related functions that sat inside SPD in FY2020, so part of the 2021 drop was a transfer, not a cut — and the SPD-only line understates what the city now budgets for policing-adjacent response.

A chart of this trend is available on request.

## How to read this

- These are **approved operating budget** amounts at the **department** grain — what the City Council authorized, not what SPD actually spent. Over/underspend questions need the ACFR budget-vs-actual source instead.
- Dollars are **nominal** (not inflation-adjusted). In 2020–2026 inflation terms, +19.6% nominal is roughly flat-to-modest real growth; this dataset carries no inflation adjustment, so I only note the caveat rather than compute it.
- **Department structure changed across these years** (the 911/CSCC/CARE moves above; row-count jumps in 2023 reflect budget-structure changes, not spending changes). The SPD line is a consistent department label across all years, but its contents shifted in 2021.
- Budget size says nothing about staffing, response times, or crime outcomes — those are different sources and different questions.

## Trace

- **Source:** `seattle.operating_budget` — City of Seattle Operating Budget, Socrata `8u2j-imqx`
- **Public URLs:** https://data.seattle.gov/resource/8u2j-imqx.json | https://openbudget.seattle.gov/#!/year/2026/operating/0/department
- **Data-through:** FY2018–FY2026 approved budgets; annual/static publication (metadata refresh: One Time), queried live 2026-07-14
- **Grain:** department x fiscal_year
- **Measure:** sum(`approved_amount`)
- **Query (SPD trend):** `curl -sS --get 'https://data.seattle.gov/resource/8u2j-imqx.json' --data-urlencode '$select=fiscal_year,department,sum(approved_amount) as total,count(*) as rows' --data-urlencode '$where=department="Seattle Police Department"' --data-urlencode '$group=fiscal_year,department' --data-urlencode '$order=fiscal_year'`
- **Query (structural context):** same endpoint, `$where=upper(department) like '%COMMUNITY SAFETY%' OR upper(department) like '%POLICE%'` and `$where=upper(department) like '%CARE%' OR upper(department) like '%ASSISTED%'`, grouped by fiscal_year, department
- **Check:** FY2026 SPD total $488,586,234.95 matches the skill's validation check ("Seattle Police Department: about $489M"); FY2020 rows = 83, FY2026 rows = 358
- **Caveats:** approved operating budget, not actual spending; nominal dollars; 911 dispatch moved out of SPD in 2021 (CSCC, renamed CARE in 2025), so the SPD-only series has a scope break at 2021; department names and budget structure change across years

Natural next drill-down: want the FY2026 SPD budget split by program, or by Labor vs Non-Labor?
