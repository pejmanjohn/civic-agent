---
case: evergreen-schools-cuts
surface: plugin
answer_mode: partial
session: fresh
---

**Conclusion:**
In plain dollars, no — Evergreen Public Schools (Clark County) is taking in more money than it used to, not less. The district's General Fund revenue — the fund that pays teacher salaries — has grown almost every year on record, from $278.7 million in 2014-15 to $430.2 million in 2024-25 (+54% in nominal dollars). But three real pressures show up in the accepted data that explain why "more money" and "cutting teachers" can both be true: enrollment has fallen about 18-20% from its 2014-15 peak (and Washington's state funding follows enrollment), the district's all-funds filed revenues are down about $36 million (-6.9%) from their 2023 peak, and in 2024-25 the district spent about $10.0 million more from its General Fund than it took in. What this data cannot do is verify the teacher-cut counts themselves (no accepted staffing source covers school personnel) or say *why* the board chose the specific cuts it chose — so this is a `partial` answer.

**Numbers:**

Evergreen School District (Clark County), General Fund, filed actuals (OSPI F-196), school years ending August 31:

| School year | GF revenue | GF expenditure | Per-pupil revenue | Enrollment (F-196 Total Full) |
|-------------|-----------:|---------------:|------------------:|------------------------------:|
| 2014-15 | $278,737,609 | $275,288,471 | $10,448.52 | 26,677.23 |
| 2016-17 | $316,679,285 | $314,268,236 | $11,835.38 | 26,757.00 |
| 2018-19 | $361,445,673 | $362,136,805 | $13,976.59 | 25,860.80 |
| 2019-20 | $373,069,155 | $367,917,025 | $14,612.96 | 25,530.02 |
| 2020-21 | $373,059,731 | $372,265,714 | $15,601.45 | 23,911.87 |
| 2021-22 | $399,545,471 | $400,044,238 | $17,211.53 | 23,213.82 |
| 2022-23 | $409,785,461 | $410,135,751 | $17,751.59 | 23,084.44 |
| 2023-24 | $420,430,335 | $416,164,650 | $18,495.97 | 22,730.92 |
| 2024-25 | $430,172,643 | $440,213,648 | $19,221.20 | 22,380.11 |

(A chart of these trends is available on request.)

- **General Fund revenue trend:** up +$151.4M (+54.3%) over ten years; up +$57.1M (+15.3%) over the last five. It has never had a meaningful year-over-year decline in this coverage window (2020-21 was flat, down about $9,400 on a $373M base).
- **The 2024-25 operating gap:** GF expenditures $440.2M vs GF revenues $430.2M — the district spent about **$10.0M more than it took in** that year, its widest gap in this window.
- **All-funds filed totals** (FIT, includes capital/debt/other funds alongside the General Fund — reported separately, never added to the GF figures above): total revenues peaked at **$524.9M in FY2023**, then fell to $489.6M (FY2024) and **$488.8M (FY2025)** — down **$36.2M (-6.9%) from the peak**, though still higher than every year before FY2022.
- **Enrollment** (P-223 K-12 FTE incl ALE): 25,985 in 2014-15 → **21,356 in 2024-25** (final; -17.8%) → **20,730 in 2025-26** (provisional, "June 2026" label; -20.2% from peak). Per-pupil GF revenue rose from $10,448.52 to $19,221.20 (+84% nominal) over the same decade, on OSPI's Total Full Enrollment basis.

**How to read this:**
- **The literal answer is "no, not less money" — in nominal dollars.** No accepted inflation source exists in this repo, so these figures are not adjusted for inflation or for labor-cost growth; "+54% over ten years" overstates growth in purchasing power. That missing adjustment is one reason this answer is `partial`, not `exact`.
- **Why cuts can happen anyway (context, not asserted causes):** Washington funds districts largely per enrolled student, and Evergreen has roughly 4,600-5,300 fewer student FTE than at its peak — so revenue that looks flat-to-growing in total can still be shrinking relative to the cost structure built for a bigger district. The expiration of one-time federal pandemic relief (the "ESSER cliff", September 2024) and inflation are commonly named factors in district budget decisions; accepted sources here do not quantify them for Evergreen, so they are context, not the answer.
- **The teacher-cut premise itself is not verifiable here.** No accepted source covers school staffing counts. The official path for teacher/staff FTE is OSPI's S-275 personnel reporting data (https://ospi.k12.wa.us/safs-data-files) and the district's own adopted budgets (https://www.evergreenps.org/).
- **Two accounting bases, never mixed:** the General Fund figures are OSPI F-196 filed actuals (operations); the all-funds totals come from the State Auditor's FIT school-district series (OSPI modified accrual, all funds). All-funds totals can swing on one-time items like bond proceeds in capital funds, so the FY2023 peak-and-decline should not be read as an operating cut by itself.
- **Per-pupil basis wall:** per-pupil figures use OSPI's own F-196 Total Full Enrollment denominator (22,380.11 in 2024-25), which runs ~4% higher than the P-223 K-12 FTE count (21,356.02) — the two enrollment series are both official and are never divided into each other.
- These are **filed actual revenues/expenditures, not budgets** — they say what came in and went out, not what the board has adopted for 2025-26 or 2026-27.

**Trace:**
- **Source:** `washington.ospi_per_pupil` (F-196 General Fund revenues/expenditures + per-pupil, SY2014-15 through 2024-25; Evergreen 06114 is a validated district) — snapshot file: https://raw.githubusercontent.com/pejmanjohn/civic-agent/main/jurisdictions/washington/data/ospi-per-pupil/per-pupil.jsonl
- **Source:** `washington.ospi_enrollment` (P-223 K-12 FTE incl ALE, SY2001-02 through 2024-25 final + 2025-26 provisional "June 2026") — snapshot file: https://raw.githubusercontent.com/pejmanjohn/civic-agent/main/jurisdictions/washington/data/ospi-enrollment/enrollment.jsonl
- **Source:** `washington.fit_filed_actuals` (school-district annual totals, FY2020-FY2025, OSPI modified accrual, all funds), snapshot `milestone-2025-published-2026-06-30` (FIT Snapshot 33, published 2026-06-30) — snapshot file: https://raw.githubusercontent.com/pejmanjohn/civic-agent/main/jurisdictions/washington/data/fit-filed-actuals/milestone-2025-published-2026-06-30/normalized/school-district-annual-totals.jsonl
- **Public sources:** OSPI SAFS data files https://ospi.k12.wa.us/safs-data-files ; OSPI financial reporting summary https://ospi.k12.wa.us/policy-funding/school-apportionment/financial-reporting-summary ; State Auditor Financial Intelligence Tool https://portal.sao.wa.gov/FIT/
- **Data-through:** F-196 finance through SY2024-25 (school FY ending 2025-08-31); enrollment through SY2025-26 provisional (June 2026 label); FIT milestone published 2026-06-30. All three sources are within their freshness cadence (observed 2026-07-13/14).
- **Grain:** one row per district per school year (OSPI files); one row per government per school fiscal year (FIT).
- **Measure:** `gf_revenue`, `gf_expenditure`, `per_pupil_revenue` (OSPI basis), `total_full_enrollment`, `k12_fte_incl_ale`, `total_revenues`/`total_expenditures` (FIT all-funds).
- **Filters/query logic:** `ccddd = "06114"` (Evergreen (Clark)) in both OSPI snapshots; `government = "Evergreen School District (Clark County)"` (MCAG 1841) in the FIT school-district file; changes computed as simple differences and percent changes between named school years.
- **Check:** skill spot checks reproduced before answering — Seattle SD No. 1 FY2025 FIT revenues $1,518,641,110.55 and Seattle 2024-25 per-pupil expenditure $23,660.61 both match the reviewed values; OSPI per-pupil summary reconciles district sums to the statewide row (worst relative diff ~1e-14, 3,864 rows) and flags `target_present_06114 = true`.
- **Caveats:** filed actuals, not budgets; nominal dollars, no inflation adjustment; General Fund (F-196) and all-funds (FIT) figures are different bases and are never combined; school fiscal years end August 31; 2025-26 enrollment is provisional; per-pupil uses the F-196 Total Full Enrollment denominator (~4% above P-223 FTE); no accepted source covers teacher/staff counts, so the "cutting teachers" premise is not verified here — OSPI S-275 personnel data and the district's adopted budgets are the official path; enrollment decline and the ESSER expiration are context, not asserted causes.
