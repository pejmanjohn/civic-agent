---
case: pierce-county-budget-size
surface: repo-skills+lane2
answer_mode: exact
session: fresh
---

**Answer mode: `exact`** (accepted source matches the requested frame; live values match validation checks)

## Conclusion

Pierce County's current budget — the adopted 2026–2027 biennium — authorizes about **$3.50 billion in spending over two years**. That's biennial budget authority, not one year: Pierce County budgets in two-year cycles, so the annual pace is roughly **~$1.75B/yr (biennial total halved — an approximation, not an official annual figure)**. The biggest share by far goes to **Planning and Public Works** (roads, sewer, surface water — about 35% of the total), followed by **Human Services** and the **Sheriff**.

## Numbers

2026–2027 biennial budgeted expenditure: **$3,500,588,070** across 26 departments. Largest departments:

| Department | 2026–2027 budget | Share |
|---|---:|---:|
| Planning and Public Works | $1,222.4M | 34.9% |
| Human Services | $468.5M | 13.4% |
| Sheriff | $419.6M | 12.0% |
| Finance | $241.7M | 6.9% |
| Facilities Management | $189.1M | 5.4% |
| Pierce County (countywide/non-departmental) | $178.4M | 5.1% |
| Parks and Recreation | $164.9M | 4.7% |
| Tacoma/Pierce County Health Department | $102.9M | 2.9% |
| Prosecuting Attorney | $95.7M | 2.7% |
| Courts & legal (Superior, Juvenile, District, Clerk, Assigned Counsel combined) | $226.3M | 6.5% |
| All other departments (Assessor/Treasurer, Auditor, Emergency Mgmt, Council, Executive, etc.) | ~$191M | ~5.5% |

Per resident, that's about **$3,647 over the two years (~$1,823/yr, labeled approximation)** using Pierce County's official April 1, 2025 population of 959,900.

## How to read this

- **This is spending authority, not cash out the door.** These are budgeted expenditure amounts the Council authorized; actual spending is tracked separately in the county's Open Checkbook.
- **Biennial, not annual.** Every figure covers Jan 2026–Dec 2027. Any per-year number here is the total halved and labeled as an approximation.
- **Expenditure side only.** Pierce County has no accepted revenue or staffing source in this system yet — I can't tell you where the money comes from (property tax, fees, grants) from validated data. The path is the county's adopted budget book and the State Auditor's Financial Intelligence Tool (https://portal.sao.wa.gov/FIT/), where Pierce County's filed revenue actuals are available via the Washington route.
- **Roads/utilities dominate because they're capital-heavy.** Planning and Public Works includes large infrastructure funds, which inflates its share relative to service departments like the Sheriff.
- **Note:** the Flood Control Zone District appears as a department with no 2026–2027 budgeted amount in this dataset.

## Trace

**Accepted sources (lane 1):**
- **Source card:** `pierce_county.open_budget` (Open Budget Expenditure Data, Socrata `w2wc-2pqu`)
- **Public source:** https://open.piercecountywa.gov/resource/w2wc-2pqu.json (queried live 2026-07-14)
- **Grain:** biennium × department
- **Measure:** `sum(budget)` (budgeted expenditure authority)
- **Filters:** `fiscal_year="2026-2027"`
- **Checks:** total $3,500,588,070 over 10,362 rows, 26 departments — matches the skill's validation values verified 2026-07-13; department sums reconcile to the total.
- **Source card (denominator):** `washington.ofm_population` — Pierce County = 959,900, OFM April 1, 2025 official estimate; per-resident figure cites both sources and is not comparable across governments with different service responsibilities.
- **Caveats:** biennial budget authority, not annual, not actual spending; no accepted Pierce County revenue or staffing source; recipe `budget_scale.current_total` (+ labeled per-capita per `budget_scale.per_capita`).

**Lane 2 citations:** none used.
