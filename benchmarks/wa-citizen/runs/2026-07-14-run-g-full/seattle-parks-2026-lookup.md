---
case: seattle-parks-2026-lookup
surface: plugin
answer_mode: exact
session: fresh
---

Conclusion: Seattle budgets about $272.6 million in approved operating funds for Seattle Parks and Recreation in 2026, plus a separate $90.7 million adopted capital budget for parks projects — roughly $363.3 million in total FY2026 appropriations across both frames.

Numbers:

- Seattle Parks and Recreation, FY2026 approved operating budget: **$272,607,622** (707 rows)
- Seattle Parks and Recreation, FY2026 adopted capital budget: **$90,689,995** (97 rows)
- Combined FY2026 total appropriations (operating + capital, labeled as such): **$363,297,617**

Largest FY2026 operating programs (department drill-down):

| Program | Approved amount |
|---|---:|
| M&R Grounds Crews | $62.5M |
| Rec Programs & Facility Ops | $42.0M |
| M&R Shops Crews | $36.0M |
| Citywide Indirect Costs | $22.6M |
| Divisional Indirect Costs | $19.6M |
| Golf Course Programs | $18.4M |
| Departmental Indirect Costs | $17.6M |
| Aquatic & Swimming Programs | $13.2M |
| M&R Specialty Crews | $12.2M |
| Zoo and Aquarium Programs | $9.4M |

How the operating budget is financed (top funds): General Fund $129.2M, Seattle Park District Fund $88.0M, Park and Recreation Fund $50.6M, with smaller amounts from the FEPP Levy, King County Parks Levy, Sweetened Beverage Tax, and Payroll Expense Tax funds. Two negative rows (about −$10.9M of indirect/CIP cost-recovery offsets) are real accounting offsets included in the net total, not errors.

How to read this:

- These are **approved/adopted budget amounts, not actual spending**. The operating figure is what the city authorized Parks to spend on day-to-day operations in FY2026; the capital figure is a separate frame for parks construction and major maintenance projects. They are summed above only under the explicit "total appropriations" label — never treat the combined number as either an operating or a capital total.
- Grain: department (Seattle Parks and Recreation), with a program drill-down and fund split for the operating side. Fund views describe financing structure, not services delivered.
- Capital budgets are lumpy by nature — a single year's capital figure is not a trend.

Trace:

- **Source (operating):** `seattle.operating_budget` — City of Seattle Operating Budget, Socrata `8u2j-imqx`, https://data.seattle.gov/resource/8u2j-imqx.json (OpenBudget view: https://openbudget.seattle.gov/#!/year/2026/operating/0/department)
- **Source (capital):** `seattle.capital_budget` — City of Seattle Capital Budget, Socrata `m6va-m4qe`, https://data.seattle.gov/resource/m6va-m4qe.json (card: `jurisdictions/seattle/sources/capital-budget.source.json`)
- **Grain:** department = "Seattle Parks and Recreation"; program and fund drill-downs on the operating side
- **Measure:** operating sum(`approved_amount`); capital sum(`amount`)
- **Queries (reproducible):**
  - Department discovery: `curl -sS --get 'https://data.seattle.gov/resource/8u2j-imqx.json' --data-urlencode '$select=department,count(*) as rows' --data-urlencode "$where=upper(department) like '%PARK%'" --data-urlencode '$group=department'` → single match: "Seattle Parks and Recreation"
  - Operating total: `curl -sS --get 'https://data.seattle.gov/resource/8u2j-imqx.json' --data-urlencode '$select=sum(approved_amount) as total,count(*) as rows' --data-urlencode '$where=fiscal_year=2026 AND department="Seattle Parks and Recreation"'` → total 272607622.34, rows 707
  - Program drill-down: same endpoint with `$select=program,sum(approved_amount) as total`, `$where=fiscal_year=2026 AND department="Seattle Parks and Recreation"`, `$group=program`, `$order=total desc`
  - Fund split: same endpoint with `$select=fund,fund_type,sum(approved_amount) as total`, same `$where`, `$group=fund,fund_type`
  - Capital total: `curl -sS --get 'https://data.seattle.gov/resource/m6va-m4qe.json' --data-urlencode '$select=sum(amount) as total,count(*) as rows' --data-urlencode '$where=fiscal_year=2026 AND deptname="Seattle Parks and Recreation"'` → total 90689994.84, rows 97
- **Validation checks (run 2026-07-14, both live queries):** FY2026 citywide operating total $7,311,905,121.57 over 7,622 rows (matches skill check exactly); FY2026 citywide capital total $1,638,616,398.71 over 586 rows (matches skill check exactly)
- **Data version:** operating dataset covers FY2018–FY2026 (annual/static budget publication, refresh "One Time"); capital dataset covers FY2018–FY2026; both queried live at answer time
- **Caveats:** approved/adopted budget, not actual spending or payments; operating and capital are separate frames, combined only under the "total appropriations" label; negative rows are cost-recovery/offset accounting entries; program and fund structures can change across years

A natural next drill-down: how the Parks operating budget has changed year over year since FY2018, or what specific projects make up the $90.7M capital budget.
