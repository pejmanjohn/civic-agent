---
case: kc-sheriff-budgeted-fte-2026
surface: repo-skills+lane2
answer_mode: exact
session: fresh
---

**Conclusion:** The King County Sheriff's Office (KCSO) has **1,246 budgeted FTEs** in the FY2026 budget, per the King County Open Budget Dashboard. Note the measure: you asked about "positions," and the accepted source answers in **budgeted full-time equivalents (FTE)** — the county's official staffing measure for the dashboard. One FTE is a funded full-time-equivalent position, not necessarily one person; part-time roles combine into fractional FTEs, and budgeted FTEs are not a roster of people actually employed (vacancies still count).

**Numbers:**
- KCSO FY2026 budgeted FTE: **1,246**
- For scale: that is about 6.8% of the countywide FY2026 budgeted total of 18,333 FTE
- KCSO FY2026 budgeted expenditure: $345.8M; budgeted revenue: $204.3M (same dashboard, for context)

**How to read this:** This is the authorized/budgeted staffing level in the county's Open Budget Dashboard for budget year 2026 — what the adopted budget funds, not how many deputies or staff are on payroll today. It says nothing about vacancies, hiring, overtime, or sworn-vs-civilian mix; the dashboard does not break FTE down below the department level. FY2026 is one year of the council-adopted 2026–2027 biennial budget, and the dashboard reports it annually.

**Trace:**
- **Source card:** `king_county.open_budget_dashboard` (King County Open Budget Dashboard, King County / Power BI Gov)
- **Public source:** https://kingcounty.gov/en/dept/executive/governance-leadership/performance-strategy-budget/budget/budget-dashboard
- **Snapshot:** 2026-04-01 (model refresh 2026-04-01T21:37:44.693); local file `/Users/pejman/code/civic-agent/jurisdictions/king_county/data/open-budget-dashboard/2026-04-01/normalized/department-fte-by-year.jsonl`; hosted copy https://raw.githubusercontent.com/pejmanjohn/civic-agent/main/jurisdictions/king_county/data/open-budget-dashboard/2026-04-01/normalized/department-fte-by-year.jsonl
- **Grain:** FY2026 by department
- **Measure:** `budgeted_fte`
- **Filters/query logic:** read department-fte-by-year.jsonl; filter year = 2026, department = "KCSO - Sheriff's Office"
- **Checks passed:** 21 department FTE rows; FY2026 department FTE total = 18,333 (matches source-card validation checks)
- **Caveats:** budgeted FTE, not headcount, roster, or vacancies — the "positions vs FTE" substitution above is labeled, not silent; dashboard values are budgeted/authorized, not actuals; department FTE is FY2026-only in this snapshot (no KCSO trend); do not compare to other jurisdictions from this source
- **Lane-2 citations:** none used — the load-bearing number comes entirely from the accepted snapshot

**Answer mode: `exact`** — the accepted source answers the question at its official measure (budgeted FTE), with the positions-vs-FTE distinction labeled per the router's measure-substitution rule.
