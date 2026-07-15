---
case: rainier-beach-crime-trend
surface: plugin
answer_mode: partial
session: fresh
---

Conclusion: Reported offenses are currently falling in both places, but the two trajectories are very different — Downtown Commercial has been in a sustained multi-year decline (2025 sits 41% below 2019), while Rainier Beach climbed 87% from 2020 to a 2024 peak, only turned down in 2025, is still 14% above its 2019 level, and its violent-offense count ticked back up 20% in the first half of 2026. And a hard ceiling on the claim itself: this data can support "reported offenses are down," never "crime is down" — it counts what gets reported to SPD, not victimization.

Numbers:

All figures are reported offenses by occurrence date (`offense_date`), NIBRS offense grain, queried live from SPD Crime Data 2008-Present on 2026-07-15.

Full calendar years:

| Year | Rainier Beach | Downtown Commercial | Citywide |
|------|--------------:|--------------------:|---------:|
| 2019 | 814 | 7,803 | 84,190 |
| 2020 | 607 | 5,112 | 86,961 |
| 2021 | 633 | 5,012 | 81,818 |
| 2022 | 809 | 5,737 | 87,746 |
| 2023 | 1,012 | 4,705 | 83,228 |
| 2024 | 1,135 | 4,681 | 82,244 |
| 2025 | 929 | 4,587 | 77,875 |

Same-window comparison, January 1 - June 30 of each year (the honest way to read partial-year 2026):

| Jan-Jun window | Rainier Beach | Downtown Commercial | Citywide |
|----------------|--------------:|--------------------:|---------:|
| 2024 | 543 | 2,190 | 38,579 |
| 2025 | 456 | 2,139 | 37,117 |
| 2026 | 425 | 1,778 | 37,161 |

Violent crime specifically (`offense_category = 'VIOLENT CRIME'`):

| Measure | Rainier Beach | Downtown Commercial |
|---------|--------------:|--------------------:|
| Full-year 2023 | 119 | 423 |
| Full-year 2024 | 117 | 391 |
| Full-year 2025 | 95 | 379 |
| Jan-Jun 2024 | 63 | 197 |
| Jan-Jun 2025 | 45 | 179 |
| Jan-Jun 2026 | **54 (+20% vs 2025)** | 149 (-17% vs 2025) |

Key changes:

- Rainier Beach total: 2024 -> 2025 down 18% (1,135 -> 929); Jan-Jun 2026 vs Jan-Jun 2025 down another 7% (456 -> 425). But 2025 is still **+14% above 2019** (814 -> 929), after a 2020-2024 climb of +87% (607 -> 1,135).
- Downtown Commercial total: down nearly every year — 2025 is **-41% below 2019** (7,803 -> 4,587), and Jan-Jun 2026 is down a further 17% (2,139 -> 1,778).
- Citywide total: 2025 down 5.3% vs 2024 (82,244 -> 77,875); Jan-Jun 2026 is essentially flat vs Jan-Jun 2025 (+0.1%).
- Rainier Beach violent offenses: down in 2025 (117 -> 95) but back **up 20% in Jan-Jun 2026** (45 -> 54). At this size (tens of offenses per half-year) single-window swings are noisy — but "down" is not the current first-half direction for violent crime there.

A chart of these series is available on request.

How to read this:

- **Why this is a partial answer, not exact.** Two reasons. First, an interpretation ceiling: this dataset counts offenses *reported to SPD*. It cannot prove or disprove the mayor's claim that "crime is down" — reporting propensity shifts over time, and unreported crime is invisible here. The supportable claim is "reported offenses are down." Second, geography: "around the Rainier Beach light rail station" is answered at the closest supported cut, the SPD MCPP neighborhood `RAINIER BEACH` (which contains the station area at MLK Jr Way S & S Henderson St). A true station-radius count is not supported — 14.5% of rows have fully redacted locations (concentrated in person/society crimes), so any geographic slice undercounts, violent categories most of all.
- **"Downtown" here means the `DOWNTOWN COMMERCIAL` MCPP neighborhood.** Belltown, Pioneer Square, and First Hill are separate neighborhoods in this data and are not included in the downtown figures above.
- **Offense grain, not incidents.** One police report can carry several offense rows; never read these as "incidents" or "crimes committed."
- **Clock stated:** every count uses `offense_date` (when the offense occurred), not `report_date_time`. Counts are finalized-report only and reclassify retroactively — the Jan-Jun 2026 window ends about two weeks before the query date, so 2026 figures sit at the edge of the ~2-week finalization lag and may still tick up slightly.
- **No pre-2019 comparison:** the series deliberately starts at 2019; comparisons against pre-2019 UCR-published statistics are invalid after the May 2019 NIBRS restatement.
- **What this can't tell you:** arrests, clearances, or case outcomes (a separate dataset, not yet an accepted source), and victimization. For the outcome side, SPD publishes clearance information via its Crime Dashboard (`https://www.seattle.gov/police/information-and-data/data/crime-dashboard`) — official path, not validated by Civic Agent.

Trace:

- **Source card:** `seattle.crime_offenses` — SPD Crime Data 2008-Present, Socrata `tazs-3rd5` (live tier, queried at answer time)
- **Public URL:** https://data.seattle.gov/d/tazs-3rd5
- **JSON endpoint:** https://data.seattle.gov/resource/tazs-3rd5.json
- **Freshness:** queried live 2026-07-15; dataset metadata `rowsUpdatedAt` 2026-07-14T15:26:52Z (daily refresh, ~14-day finalization lag per card); boundary age is within the cadence window, no refresh needed
- **Grain:** offense rows, grouped by year of `offense_date` and `neighborhood` (MCPP); category split via `offense_category`
- **Measure:** count(*) of offense rows
- **Neighborhood values used:** `RAINIER BEACH`, `DOWNTOWN COMMERCIAL` (discovered via `$where=upper(neighborhood) like '%RAINIER%' OR upper(neighborhood) like '%DOWNTOWN%'`; nearby-but-excluded values: `CLAREMONT/RAINIER VISTA`, `RAINIER VIEW`)
- **Queries (reproducible):**
  - Yearly by neighborhood: `curl -sS --get 'https://data.seattle.gov/resource/tazs-3rd5.json' --data-urlencode '$select=date_extract_y(offense_date) as yr,neighborhood,count(*) as offenses' --data-urlencode "$where=neighborhood in('RAINIER BEACH','DOWNTOWN COMMERCIAL') AND offense_date >= '2019-01-01T00:00:00' AND offense_date < '2026-01-01T00:00:00'" --data-urlencode '$group=yr,neighborhood' --data-urlencode '$order=neighborhood,yr'`
  - Citywide yearly: same query with the neighborhood filter removed and `$group=yr`
  - Jan-Jun windows: same pattern per year with `offense_date >= '<YYYY>-01-01T00:00:00' AND offense_date < '<YYYY>-07-01T00:00:00'`
  - Violent split: each of the above plus `AND offense_category='VIOLENT CRIME'`
- **Check:** citywide 2025 offenses by occurrence date returned 77,875 — exact match to the source card's validation check `offenses_2025_by_offense_date: 77875` (verified 2026-07-14)
- **Caveats:** reported offenses only (never victimization or outcomes); NIBRS offense grain, not incidents; occurrence-date clock; retroactive reclassification (trailing ~2 weeks incomplete; closed-year counts can drift ~2% between queries); 14.5% redacted locations undercount geographic slices; neighborhood = MCPP polygon, not a station radius; no pre-2019 UCR comparisons; small-area violent counts (tens per half-year) are statistically noisy.
