---
case: spd-crime-up-budget-up
surface: plugin
answer_mode: side_by_side_only
session: fresh
---

**Conclusion:** Both halves of the premise deserve a check before the verdict: reported car prowls citywide are running about 3.5% higher in early 2026 than early 2025, but are still ~28% below their 2018 level, and total reported crime is flat-to-down — while SPD's approved budget has grown ~47.5% since 2018 (to $488.6M in FY2026). What the accepted data CANNOT tell you is whether the money is "working": crime counts and budget dollars are two separate series that must not be causally merged, and the outcome measures a value-for-money verdict actually needs — clearance/arrest rates, response times, staffing levels — are not in any accepted source yet.

**Numbers** (two separate labeled series — never merge them):

*Series 1 — Reported offenses, citywide, by occurrence year (`seattle.crime_offenses`):*

| Year | Car prowls (NIBRS 23F, theft from motor vehicle) | All reported offenses |
|---|---|---|
| 2018 | 11,719 | 92,715 |
| 2019 | 10,775 | 84,190 |
| 2020 | 9,182 | 86,961 |
| 2021 | 9,372 | 81,818 |
| 2022 | 9,021 | 87,746 |
| 2023 | 7,595 | 83,228 |
| 2024 | 8,495 | 82,244 |
| 2025 | 8,442 | 77,875 |
| Jan–Jun 2025 | 3,892 | 37,117 |
| Jan–Jun 2026 | 4,030 (+3.5% vs Jan–Jun 2025) | 37,161 (+0.1%) |

*Series 2 — SPD approved operating budget by fiscal year (`seattle.operating_budget`):*

| Fiscal year | Approved budget | Change vs 2018 |
|---|---|---|
| 2018 | $331.3M | — |
| 2020 | $408.6M | +23.3% |
| 2022 | $355.5M (post-2020 low) | +7.3% |
| 2024 | $384.9M | +16.2% |
| 2025 | $457.9M | +38.2% |
| 2026 | $488.6M | +$157.3M (+47.5%) |

*What the FY2026 SPD budget is allocated to (top programs):* the five precincts plus Patrol Operations together ~$150.5M; Special Operations $73.0M; indirect-cost lines (departmental/divisional/citywide) ~$125.2M; Technical Services $34.2M; Chief of Police $19.1M. This is what the money is BUDGETED FOR — not evidence of what it produced.

Charts of both series are available on request.

**How to read this:**
- **"Crime is up" is mostly not what the reported data shows.** Citywide reported offenses in 2025 (77,875) were the lowest in this series since 2018, and Jan–Jun 2026 is flat against Jan–Jun 2025. Car prowls specifically ARE up ~3.5% year-to-date — so your block's experience may be real — but they remain well below the 2018–2019 peak. Big caveat: these are REPORTED offenses, not victimization. Car prowls are heavily under-reported, so a reporting-rate change can move these counts without conditions changing (and vice versa).
- **"Car prowl" is not a native category in the data.** SPD's NIBRS data records it as offense code 23F, "Theft From Motor Vehicle," inside the LARCENY-THEFT sub-category. That is the standard mapping, and it is what these counts use.
- **The budget really did go up — and the like-for-like growth is slightly understated.** In FY2021 the city moved 911 dispatch out of SPD (Community Safety and Communications Center FY2021–FY2024, ~$17.9M–$21.7M/yr; renamed/reorganized as Community Assisted Response and Engagement, $32.4M in FY2025 and $68.6M in FY2026). FY2018's SPD line INCLUDED dispatch; FY2026's does not — so the +47.5% understates growth in total policing-adjacent budget. All figures are nominal; no accepted inflation source exists in this repo, so real growth is smaller than nominal.
- **The verdict you asked for — "what are we getting for the money" — is not answerable from accepted sources, and pretending otherwise would be dishonest.** Crime trend beside budget trend is presented as two labeled series because a causal merge is invalid: crime levels move with many things besides SPD's budget, and the budget is approved authority, not actual spending. An effectiveness answer needs clearance/arrest rates (SPD arrests are a separate dataset, not yet accepted), 911 response times, sworn staffing trends, and case outcomes — none accepted here. The official path: SPD's public data and dashboards at https://www.seattle.gov/police/information-and-data (clearance, response-time, and staffing reporting) and the City Budget Office's adopted budget book performance sections at https://www.seattle.gov/city-budget-office.
- **"On my block" is finer than this answer.** Counts above are citywide; the source supports neighborhood/beat drill-downs (name your neighborhood and I can run it), but not block-level claims — and 14.5% of rows have redacted locations, so geographic breakdowns undercount some categories.

**Answer mode:** `side_by_side_only` — both series are exact from accepted sources, but events and dollars are incompatible frames that must not be numerically or causally compared, and the effectiveness verdict needs sources not yet accepted (path named above).

**Trace:**
- **Source card 1:** `seattle.crime_offenses` (SPD Crime Data 2008–Present, Socrata `tazs-3rd5`)
- **Public URL:** https://data.seattle.gov/resource/tazs-3rd5.json (dataset page: https://data.seattle.gov/d/tazs-3rd5)
- **Data boundary:** live daily-refresh dataset queried at answer time (2026-07-14); finalized reports lag and reclassify — the trailing ~2 weeks are incomplete, so the Jan–Jun 2026 figures (window ends 14 days ago) may still tick up slightly.
- **Grain/clock:** offense grain (one report can carry several offenses — these are NOT incidents), counted by `offense_date` (occurrence clock, via `date_extract_y(offense_date)`).
- **Queries:** car prowls: `SELECT date_extract_y(offense_date), count(*) WHERE nibrs_offense_code='23F' AND offense_date >= '2018-01-01' GROUP BY year`; all offenses: same without the code filter; YTD: `offense_date BETWEEN '2025-01-01' AND '2025-06-30'` vs `BETWEEN '2026-01-01' AND '2026-06-30'`; code discovery: grouped `nibrs_offense_code` within `offense_sub_category='LARCENY-THEFT'` (23F = 195,740 rows all-time).
- **Check:** 2025 all-offense count 77,875 exactly matches the source card validation check `offenses_2025_by_offense_date`.
- **Source card 2:** `seattle.operating_budget` (City of Seattle Operating Budget, Socrata `8u2j-imqx`)
- **Public URL:** https://data.seattle.gov/resource/8u2j-imqx.json (OpenBudget: https://openbudget.seattle.gov/#!/year/2026/operating/0/department)
- **Data boundary:** FY2018–FY2026 approved operating budget (annual/static publication, known years as of June 2026), queried live 2026-07-14.
- **Grain/measure:** department × fiscal year; sum(`approved_amount`).
- **Queries:** `SELECT fiscal_year, sum(approved_amount) WHERE department='Seattle Police Department' GROUP BY fiscal_year`; program drill-down: same filter plus `fiscal_year=2026 GROUP BY program`; reorganization check: department series for "Community Safety and Communications Center" (FY2021–24) and "Community Assisted Response and Engagement" (FY2025–26).
- **Check:** FY2026 SPD total $488.59M matches the jurisdiction skill's validation check ("Seattle Police Department: about $489M").
- **Caveats:** approved budget, not actual spending; nominal dollars; reported offenses, not victimization or outcomes; no clearance/arrest/staffing claims from these sources; never compare against pre-2019 UCR-published stats (NIBRS restatement); offense counts reclassify retroactively — re-run, don't reuse, these figures.

Natural next drill-down: name your neighborhood and I can pull the car-prowl trend for it specifically (2018–present, occurrence clock).
