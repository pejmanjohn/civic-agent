---
case: kc-sheriff-budgeted-fte-2026
surface: plugin
answer_mode: exact
session: fresh
---

Conclusion:
The King County Sheriff's Office (KCSO) has **1,246 budgeted FTE** in the FY2026 budget, per King County's Open Budget Dashboard.

One vocabulary note, because you asked about "positions": the county's accepted dashboard measure is **budgeted full-time equivalents (FTE)**, not a count of positions or people. One FTE can be one full-time position or several part-time positions combined, so the position/headcount number could differ slightly. 1,246 budgeted FTE is the official budget-book measure of KCSO staffing authority for 2026.

Numbers:
- KCSO - Sheriff's Office, FY2026 budgeted FTE: **1,246**
- Countywide FY2026 budgeted FTE (all departments): 18,333
- KCSO share of countywide budgeted FTE: about 6.8%
- Rank: KCSO is the 4th-largest department by FY2026 budgeted FTE, behind Metro Transit (6,373), Natural Resources and Parks (2,435), and Public Health (1,710)

How to read this:
- This is **budgeted** FTE - the staffing level authorized in the 2026 budget - not an employee roster, active headcount, filled positions, or vacancy count. Actual staffing on any given day (especially filled deputy positions) can be lower than budgeted.
- FTE means full-time equivalents: part-time positions are counted as fractions, so this is not exactly "how many positions" or "how many people."
- Department figures are organizational/accounting views; some law-enforcement-adjacent staffing (e.g., jail staff under Adult and Juvenile Detention, 944 FTE) sits in other departments.
- Snapshot is from the dashboard reflecting the adopted 2026-2027 biennial budget; the value shown is the FY2026 annual dashboard figure.

Trace:
- **Source:** `king_county.open_budget_dashboard` (King County Open Budget Dashboard), snapshot `2026-04-01`, model refresh `2026-04-01T21:37:44.693`
- **Public source:** https://kingcounty.gov/en/dept/executive/governance-leadership/performance-strategy-budget/budget/budget-dashboard (Power BI report: https://app.powerbigov.us/view?r=eyJrIjoiOTNmYzYwMDEtNWM5ZC00YjllLThlNzAtZDc1OGRjNzA4MmEwIiwidCI6ImJhZTUwNTlhLTc2ZjAtNDlkNy05OTk2LTcyZGZlOTVkNjljNyJ9)
- **Snapshot file:** `jurisdictions/king_county/data/open-budget-dashboard/2026-04-01/normalized/department-fte-by-year.jsonl` (raw: https://raw.githubusercontent.com/pejmanjohn/civic-agent/main/jurisdictions/king_county/data/open-budget-dashboard/2026-04-01/normalized/department-fte-by-year.jsonl)
- **Grain:** FY2026 department
- **Measure:** `budgeted_fte`
- **Filters/query logic:** read `department-fte-by-year.jsonl`, filter `year = 2026`, select row `department = "KCSO - Sheriff's Office"`
- **Check:** 21 department FTE rows; departments sum to 18,333, matching the countywide FY2026 budgeted FTE validation check
- **Caveats:** budgeted FTE, not positions/headcount/roster/vacancies (label required when substituting measures); dashboard values are budgeted/authorized, not actuals; department views are not complete policy-area staffing
