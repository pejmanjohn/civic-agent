---
case: seattle-parks-2026-lookup
surface: repo-skills+lane2
answer_mode: exact
session: fresh
---

**Conclusion:** Seattle's approved FY2026 operating budget for Seattle Parks and Recreation is about **$272.6 million** — roughly 3.7% of the city's ~$7.31 billion total operating budget.

**Numbers:**

FY2026 Seattle Parks and Recreation, by largest programs:
- Maintenance & Repair — Grounds Crews: $62.5M
- Recreation Programs & Facility Operations: $42.0M
- Maintenance & Repair — Shops Crews: $36.0M
- Citywide Indirect Costs: $22.6M
- Divisional Indirect Costs: $19.6M
- Golf Course Programs: $18.4M
- Departmental Indirect Costs: $17.6M
- Aquatic & Swimming Programs: $13.2M
- M&R Specialty Crews: $12.2M
- Zoo and Aquarium Programs: $9.4M
- (All other programs net to ~$18.9M, including two negative cost-recovery offset lines totaling about −$10.9M)

By funding source:
- General Fund: $129.2M
- Seattle Park District Fund: $88.0M
- Park and Recreation Fund: $50.6M
- Smaller sources (FEPP Levy, King County Parks Levy, Sweetened Beverage Tax, Payroll Expense Tax): ~$4.8M combined

**How to read this:** This is the *approved operating budget* — what the city authorized Parks to spend on day-to-day operations in 2026 — not actual dollars spent, and not the capital budget (major park construction and renovation projects live in a separate capital plan this source does not cover). About a third of the money comes through the Seattle Park District, a voter-created taxing district layered on top of the General Fund. Two negative rows are accounting offsets (cost recovery from capital projects and indirect-cost recovery), which is why program lines sum to slightly more than the department net total. Grain used: department, then program and fund.

**Trace:**
- **Source (lane 1):** `seattle.operating_budget` — City of Seattle Operating Budget, Socrata `8u2j-imqx`
- **Public URLs:** https://data.seattle.gov/resource/8u2j-imqx.json ; browse at https://openbudget.seattle.gov/#!/year/2026/operating/0/department
- **Data boundary:** Annual/static budget publication covering FY2018–FY2026 (known years as of June 2026); refresh frequency listed as "One Time" — not realtime data.
- **Grain / measure:** department = "Seattle Parks and Recreation", fiscal_year = 2026; sum(`approved_amount`), grouped by program and by fund.
- **Query logic:** Discovered the exact department name via a `like '%PARK%'` scan (one match), then summed FY2026 rows and grouped by `program` and `fund`.
- **Checks:** Department total $272,607,622 across 707 rows; consistent with the validated FY2026 citywide total of ~$7.312B / 7,622 rows from the skill's validation checks.
- **Caveats:** Approved operating budget, not actual spending; capital budget excluded; negative rows are real accounting offsets, not errors; program and fund names can change across years.
- **Lane-2 citations:** none used.

**Answer mode: `exact`** — a single accepted source covers the question at the requested grain and year.

Natural next question: do you want to see how the Parks budget has changed year over year since 2018?
