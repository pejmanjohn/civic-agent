---
case: spd-crime-up-budget-up
surface: plugin
answer_mode: partial
session: fresh
---

## Conclusion

Two of the three things packed into this question have source-backed answers, and one does not. Yes, SPD's approved budget is up: FY2026 is $488.6M, +47.5% over FY2018 and +6.7% over FY2025. But "crime is up" is not what the reported-offense data shows citywide: 2025's 77,875 reported offenses were the lowest full-year total since at least 2018, the first half of 2026 is flat against the first half of 2025 (+0.1%), and car prowls specifically are down about 28% from 2018 (11,719 → 8,442 in 2025) — though they did tick up +3.5% in the first half of 2026, and a citywide decline is fully compatible with your block getting worse. The third piece — "what are we actually getting for the money" — is an outcomes question (clearance rates, arrests, response times, prevention), and no accepted source covers police outcomes; budget growth can neither prove nor disprove value for money, so I can show you where the money is allocated but not what it achieved.

## Numbers

**SPD approved operating budget by fiscal year** (`seattle.operating_budget`):

| FY   | Approved budget | Change vs prior year |
|------|-----------------|----------------------|
| 2018 | $331.3M         | —                    |
| 2019 | $398.6M         | +20.3%               |
| 2020 | $408.6M         | +2.5%                |
| 2021 | $363.0M         | −11.2%               |
| 2022 | $355.5M         | −2.1%                |
| 2023 | $374.3M         | +5.3%                |
| 2024 | $384.9M         | +2.8%                |
| 2025 | $457.9M         | +18.9%               |
| 2026 | $488.6M         | +6.7%                |

FY2018 → FY2026: +$157.3M (+47.5%), with a real dip in FY2021–FY2022 before the climb back.

**Reported car prowls citywide** (theft from motor vehicle, NIBRS code 23F — the dataset's closest match to "car prowl" — counted by occurrence date, `seattle.crime_offenses`):

| Year | Car prowl offenses |
|------|--------------------|
| 2018 | 11,719             |
| 2019 | 10,775             |
| 2020 | 9,182              |
| 2021 | 9,372              |
| 2022 | 9,021              |
| 2023 | 7,595              |
| 2024 | 8,495              |
| 2025 | 8,442              |

Jan–Jun 2026: **4,030** vs Jan–Jun 2025: **3,892** — a **+3.5%** first-half uptick inside a long-run decline.

**All reported offenses citywide** (occurrence date): 92,715 (2018) → 77,875 (2025, the lowest full year in this window); Jan–Jun 2026 is 37,161 vs Jan–Jun 2025's 37,117 (+0.1%, flat).

**Where the FY2026 SPD budget is allocated** (largest programs, approved amounts): Special Operations $73.0M; Departmental Indirect Costs $71.1M; the five precincts combined (North $34.0M, West $27.4M, South $23.6M, East $23.3M, Southwest $17.9M) $126.2M, plus Patrol Operations $24.3M; Technical Services $34.2M; Divisional Indirect Costs $32.7M; Chief of Police $19.1M. That is allocation, not achievement.

A chart of the budget and crime trends is available on request.

## How to read this

- **Two separate labeled series, never a causal merge.** The budget dollars (approved appropriations) and the offense counts (NIBRS reports) sit side by side; nothing in either accepted source supports a cost-per-crime, effectiveness, or "the budget caused the trend" claim in either direction.
- **"Crime is up" can only be tested here as "reported crime."** These are reported offenses at OFFENSE grain — one police report can carry several offense rows — not incidents, not victimization, not outcomes. Changes in residents' reporting propensity move these counts too, and car prowls are notoriously under-reported.
- **Your block and the citywide line can both be right.** This answer is citywide. The same source supports neighborhood, beat, and precinct drill-downs — name your neighborhood and I can run the identical 23F query at that grain. (Caveat: ~14.5% of all rows have redacted locations, mostly person/society crimes, so property offenses like car prowls are less affected.)
- **Approved budget is not actual spending.** SPD's budget row structure also changed across years (47 rows in FY2018 vs ~358 in FY2026), so department totals compare cleanly but program-level history does not.
- **The honest gap — value for money:** answering "what are we getting" needs outcome measures: clearance/arrest rates, response times, investigative results, staffing actually deployed. None of those are accepted Civic Agent sources yet (SPD arrests are a separate, not-yet-accepted dataset; this crime dataset has no clearance or arrest fields). Official paths: SPD's public data and performance dashboards at https://www.seattle.gov/police/information-and-data and the City Budget Office's adopted budget documents at https://www.seattle.gov/city-budget-office.
- **Recency caveat:** offense reports finalize late and reclassify retroactively — treat the trailing ~2 weeks as incomplete. The Jan–Jun 2026 window ends 15 days ago, so those figures may still revise slightly upward; closed-year counts also drift a little between queries.
- **Never compare these figures against pre-2019 UCR-published crime statistics** (the May 2019 NIBRS restatement changed the counting basis; within-dataset comparisons like the ones above are fine).

## Trace

- **Source (budget):** `seattle.operating_budget` — City of Seattle Operating Budget, Socrata `8u2j-imqx`, live API query 2026-07-15. Dataset: https://data.seattle.gov/resource/8u2j-imqx.json · OpenBudget: https://openbudget.seattle.gov/#!/year/2026/operating/0/department
- **Budget queries:** trend: `$select=fiscal_year,sum(approved_amount) as total&$where=department="Seattle Police Department"&$group=fiscal_year&$order=fiscal_year`; programs: `$select=program,sum(approved_amount) as total&$where=fiscal_year=2026 AND department="Seattle Police Department"&$group=program&$order=total desc`
- **Budget grain / measure:** department (Seattle Police Department) by fiscal_year; program drill-down for FY2026; sum(`approved_amount`)
- **Budget check:** FY2026 SPD total returned $488,586,234.95, matching the jurisdiction skill's validation figure "about $489M"; FY2018–FY2026 coverage matches the card's known years.
- **Source (crime):** `seattle.crime_offenses` — SPD Crime Data 2008–Present, Socrata `tazs-3rd5`, live API query 2026-07-15 (daily-refresh card, data_through 2026-07-14 — within cadence, no refresh flag). Dataset: https://data.seattle.gov/resource/tazs-3rd5.json · Page: https://data.seattle.gov/d/tazs-3rd5
- **Crime queries:** yearly totals: `$select=date_extract_y(offense_date) as yr,count(*) as n&$where=offense_date >= '2018-01-01T00:00:00' AND offense_date < '2026-07-01T00:00:00'&$group=yr&$order=yr`; car prowls add `nibrs_offense_code='23F'`; H1 windows: `offense_date >= '2025-01-01' AND < '2025-07-01'` vs `>= '2026-01-01' AND < '2026-07-01'` (each with and without the 23F filter)
- **Crime grain / clock:** offense grain, occurrence date (`offense_date`), citywide; "car prowl" mapped to NIBRS `23F` Theft From Motor Vehicle (sub-category LARCENY-THEFT — the dataset carries no "car prowl" label; mapping verified by enumerating theft/vehicle sub-categories and codes)
- **Crime check:** 2025 total by offense_date = 77,875, exactly matching the source card validation check `offenses_2025_by_offense_date`; 2025 car prowls 8,442 fall inside the card's PROPERTY bucket (36,627).
- **Caveats:** approved budget ≠ actual spending; reported offenses ≠ crime rate ≠ outcomes; offense grain, not incidents; trailing ~2 weeks incomplete and counts reclassify retroactively; no pre-2019 UCR comparisons; budget trend beside crime trend = two labeled series, never causally merged; value-for-money is not answerable from accepted sources — outcome data (arrests, clearance, response times) is the missing source family, official paths named above.

Want the car prowl trend for your specific block's area? Name your neighborhood (e.g., "Ballard South", "Capitol Hill") and I'll run the same 23F query at neighborhood grain.
