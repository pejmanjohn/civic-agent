---
case: seattle-parks-job-wage-lookup
surface: plugin
answer_mode: exact
session: fresh
---

Conclusion: Yes — City of Seattle employee pay is a public record, and the current city roster shows the Parks and Recreation Department's 1,970 employees earning hourly base rates from $21.51 to $153.70 with a median of $34.32/hour; the frontline roles a cafe worker would most likely apply for pay roughly $27–$38/hour.

Numbers:

Parks and Recreation Department overall (current roster, rows updated 2026-05-22 — latest available; this source updates roughly quarterly):

- Employees on roster: 1,970 across 178 distinct job titles
- Median hourly base rate: $34.32 (25th–75th percentile: $26.92–$44.51)
- Average hourly base rate: ~$38.70
- Range: $21.51 (Work Training Enrollee / High School Intern) to $153.70 (top of department)

Most common Parks job titles and their hourly base rates:

| Job title                       | Employees | Avg rate | Min    | Max    |
|---------------------------------|-----------|----------|--------|--------|
| Lifeguard                       | 371       | $26.95   | $26.92 | $30.28 |
| Recreation Attendant            | 266       | $28.03   | $26.92 | $40.31 |
| Maintenance Laborer             | 177       | $37.95   | $37.95 | $37.95 |
| Laborer                         | 114       | $32.51   | $31.97 | $33.98 |
| Recreation Leader               | 110       | $37.62   | $34.08 | $45.64 |
| Customer Service Representative | 51        | $34.25   | $33.47 | $37.47 |
| Gardener                        | 30        | $36.49   | $34.32 | $37.06 |
| Park Ranger                     | 24        | $38.73   | $34.36 | $41.69 |
| Recreation Center Coordinator   | 24        | $56.30   | $50.81 | $57.00 |

Annualized approximation (hourly rate x 2,080 hours, a full-time assumption — an approximation, not reported earnings): department median ~$71K/year; Lifeguard ~$56K, Recreation Attendant ~$58K, Laborer ~$68K, Recreation Leader ~$78K, Maintenance Laborer ~$79K, Park Ranger ~$81K.

A chart of pay by job title is available on request.

How to read this:

- Yes, these are public. Every row in the source dataset is a named city employee with their job title and hourly base rate, published under public records. This answer stays at department/job-title aggregates — the right grain for "what does the job pay" (individual rows are quoted only when someone asks about a specific named public employee).
- These are hourly BASE rates only — not annual earnings, overtime, premiums, or total compensation (city jobs also carry benefits not shown here). The annualized figures are labeled approximations; many Parks roles (lifeguards, recreation attendants) are seasonal or part-time, so actual annual pay varies.
- This is a roster snapshot of what current employees are paid, not a list of open positions or posted hiring ranges. For actual openings and the range you would be offered, the official path is Seattle's jobs portal at https://www.governmentjobs.com/careers/seattle (postings list the salary range; new hires typically start near the bottom of it).
- Roster row counts show how many people currently hold each title, not authorized/budgeted positions — this source cannot say how many vacancies Parks is hiring for.

Trace:

- **Source:** `seattle.wage_data` (City of Seattle Wage Data, Socrata `2khk-5ukd`, live-tier — queried the official API at answer time, 2026-07-15)
- **Public URL:** https://data.seattle.gov/City-Administration/City-of-Seattle-Wage-Data/2khk-5ukd
- **JSON endpoint:** https://data.seattle.gov/resource/2khk-5ukd.json
- **Data boundary:** current roster snapshot; Socrata metadata (https://data.seattle.gov/api/views/2khk-5ukd) confirms rowsUpdatedAt 2026-05-22, matching the source card's `data_through` and within its quarterly-cadence freshness window (~54 days old vs a 122-day allowance)
- **Grain:** department and job-title aggregates (no named individuals)
- **Measure:** `hourly_rate` (hourly base rate); count/avg/min/max via SoQL, median and quartiles computed locally
- **Queries:**
  - Department discovery: `$select=department,count(*) as rows` with `$where=upper(department) like '%PARK%'` grouped by department → "Parks and Recreation Department" (1,970 rows)
  - Department aggregate: `$select=count(*) as employees,count(distinct job_title) as titles,avg(hourly_rate),min(hourly_rate),max(hourly_rate)` with `$where=department="Parks and Recreation Department"` → 1,970 / 178 / 38.698 / 21.51 / 153.70
  - Median/quartiles: pulled all 1,970 department `hourly_rate` values (`$select=hourly_rate`, `$limit=5000`) and computed locally → median 34.32, p25 26.92, p75 44.51
  - Titles: `$select=job_title,count(*) as n,avg(hourly_rate),min(hourly_rate),max(hourly_rate)` grouped by `job_title`, ordered by n desc, `$limit=15`
- **Check:** full-dataset validation matched the source card exactly — 14,194 employee rows, 41 distinct departments, max hourly rate $254.79, avg ~$58.06 (card: 14,194 / 41 / $254.79 / ~58.06)
- **Caveats:** hourly base rates, not annual earnings or total compensation; annualization (x2,080) is a labeled approximation; roster snapshot, not budgeted FTE, vacancies, or job postings; posted hiring ranges for open positions live on the official Seattle careers portal, not in this dataset
