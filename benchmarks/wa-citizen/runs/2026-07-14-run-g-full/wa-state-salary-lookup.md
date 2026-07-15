---
case: wa-state-salary-lookup
surface: plugin
answer_mode: unsupported_with_path
session: fresh
---

Conclusion:
Civic Agent cannot quote Washington state employee pay from an accepted source yet — no validated source card covers state payroll or individual employee compensation (the coverage matrix lists Washington State `workforce.employee_wages` as not-yet-probed). But the second half of your question has a clean yes: you can look this up yourself, and the official path is exactly what you want. Washington's official fiscal transparency site (fiscal.wa.gov, run by LEAP with OFM payroll data) publishes a public State Employee Salary database showing total calendar-year wages for each named state employee. A State Patrol trooper and a UW coach would both appear there: the Washington State Patrol is a state agency, and University of Washington employees are included except student positions (which are protected by federal regulation).

Numbers:
None — deliberately. Every load-bearing number in a Civic Agent answer must come from a validated source card, and no accepted source covers state salaries. The closest accepted sources are explicitly walled off from this question:

- `washington.open_checkbook` is actual VENDOR payments by state agencies; its vocabulary wall expressly excludes payroll, employee compensation, FTE, and staffing.
- `washington.operating_budget` is budget authority by agency — it could say what the Washington State Patrol or UW is authorized to spend, but a budget total is never a stand-in for what a person is paid, so none is offered.
- `seattle.wage_data` covers CITY of Seattle employees only (hourly base rates, aggregate grain by default) — useful if you actually meant a Seattle city worker, never a stand-in for state employees.

How to read this:
- What "no accepted source" means: Civic Agent only quotes figures from sources it has validated end to end. State salary data has not been through that process, so no dollar amount appears here — not even a widely reported one like a UW head coach's pay.
- Your official lookup path (this is public data): fiscal.wa.gov > State Staffing > State Employee Salaries. The page also links a downloadable data file, an FAQ, and scope notes.
- Context (live official web — not validated by Civic Agent): I verified the path is live today. The salary page states "Salaries shown are the latest final data available from the Office of Financial Management. Updates to data are anticipated by early summer on a yearly basis." (https://fiscal.wa.gov/Staffing/Salaries.aspx, HTTP 200, accessed 2026-07-15). The site's "Personnel Listed in the Database" note confirms scope: "The State Employee Salary Database provides total calendar year wages for each state employee"; higher-education STUDENT positions are excluded as protected by federal regulation (with a narrow UW-medical-center nursing-technician exception), and commodity-commission staff are excluded because they lack a common payroll system (https://fiscal.wa.gov/staffing/SalaryPersonnelIncluded.pdf, accessed 2026-07-15).
- Two reading cautions for when you use the lookup: (1) figures are total calendar-year WAGES actually paid, not the position's salary schedule — overtime, part-year employment, and premiums all move the number, which matters a lot for troopers; (2) for coaches, state-paid wages can differ substantially from total compensation packages (media, apparel, and incentive components), so the database entry may not match headlines about a coach's "contract."
- If state-salary questions keep coming up, this page is a probe candidate: it could be promoted to an accepted source card (for example `washington.state_salaries`) and graduate to fully validated, quotable answers.

Trace:
- **Router:** /Users/pejman/code/civic-agent/skill.md (jurisdiction = Washington state; topic = payroll/employee compensation)
- **Jurisdiction skill:** /Users/pejman/code/civic-agent/jurisdictions/washington/skill.md — boundary line: "Do not use this skill for procurement contract terms, payroll, staffing/FTE..."; Open Checkbook wall: "not budget authority, ... payroll, employee compensation, FTE, staffing"
- **Source-card registry checked:** `ls /Users/pejman/code/civic-agent/jurisdictions/washington/sources/` — 10 cards (capital-budget, dor-property-tax-levies, fit-filed-actuals, ofm-population, open-checkbook, operating-budget, ospi-enrollment, ospi-per-pupil, revenue-by-biennium, transportation-budget); none covers salaries or payroll
- **Coverage matrix:** /Users/pejman/code/civic-agent/docs/coverage-matrix.md — "Washington State | `workforce.employee_wages` | `not-yet-probed` | No reviewed source card claim."; only `seattle.wage_data` supports `workforce.employee_wages`, and only for City of Seattle
- **Accepted-source numbers used:** none (that is the answer mode)
- **Lane-2 URLs (live official web — listed separately, not validated by Civic Agent):**
  - https://fiscal.wa.gov/Staffing/Salaries.aspx — State Employee Salaries lookup page; verified HTTP 200 on 2026-07-15 via `curl -s -o /dev/null -w "%{http_code}" -L https://fiscal.wa.gov/Staffing/Salaries.aspx`; on-page note quoted above
  - https://fiscal.wa.gov/staffing/SalaryPersonnelIncluded.pdf — "Personnel Listed in the Database" scope notes (calendar-year wages; higher-ed students excluded; commodity commissions excluded); fetched and read 2026-07-15
  - https://fiscal.wa.gov/staffing/SalaryDataFAQ.pdf — salary-data FAQ linked from the lookup page; verified HTTP 200 on 2026-07-15
- **Caveats:** zero accepted-source numbers and zero lane-2 dollar figures were quoted, so no cross-lane math was possible or performed; agency BUDGET totals were deliberately not offered as a stand-in for pay; `seattle.wage_data` (city employees, hourly base rates) was named for disambiguation only and not used.
