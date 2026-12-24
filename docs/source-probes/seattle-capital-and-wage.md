# Source Probe Brief: Seattle Capital Budget + Wage Data (Socrata)

Status: accepted (probed live 2026-07-14; both datasets verified months earlier during the launch-readiness research and re-verified today)

## Questions

```text
How much money is in Seattle's budget to fix bridges / build parks facilities? (capital)
What does the city actually pay parks workers / any city job? (wages)
```

## Surfaces (both live-tier Socrata on data.seattle.gov, the proven Seattle pattern)

| Dataset | id | Fields | Coverage | Verified facts (2026-07-14) |
|---|---|---|---|---|
| City of Seattle Capital Budget | `m6va-m4qe` | fiscal_year, deptname, bclname, projecttitle, projectcode, fundname, amount | FY2018-FY2026, 37,717 rows; rows updated 2026-03-04 | FY2026 total $1,638,616,398.71 over 586 rows, 8 departments; FY2025 $1,259,520,329.19 |
| City of Seattle Wage Data | `2khk-5ukd` | department, last_name, first_name, job_title, hourly_rate | Current roster snapshot; rows updated 2026-05-22 | 14,194 employees, 41 departments, 1,190 titles, max $254.79/hr |

## Category promotions

- `budget_finance.capital_budget`: adopted capital amounts by project/program/fund. NOT delivery, schedules, or actual capital spending. Trap documented: row grain varies historically (FY2022 ~9,175 rows vs ~600 recent) - compare totals, never row counts.
- `workforce.employee_wages`: public-record base pay rates. NOT annual earnings, overtime, or total compensation; annualization (x2080) must be labeled an approximation. PRIVACY POSTURE: rows are named individuals; the default answer grain is department/job-title aggregate - individual rows only on explicit named-employee questions, framed as public records.

## Decision

```text
accept-live (both) - cards seattle.capital_budget, seattle.wage_data; drift checks fingerprint
the closed FY2025 capital total and the wage roster's rowsUpdatedAt.
```
