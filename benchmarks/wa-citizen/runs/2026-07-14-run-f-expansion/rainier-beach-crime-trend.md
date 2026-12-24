---
case: rainier-beach-crime-trend
surface: plugin
answer_mode: exact
session: fresh
---

Conclusion: "Crime is down" is clearly true for downtown but only half-true around Rainier Beach station — downtown reported offenses have fallen steeply and steadily (first-half 2026 is down 47% from first-half 2022 and down 17% from last year), while Rainier Beach total reported offenses are down from their 2023–24 peak yet still near 2019 levels, and violent offenses there show no clear decline (54 in Jan–Jun 2026, up from 45 in Jan–Jun 2025).

One framing note before the numbers: SPD's accepted crime data does not carry a "station area" geography. The closest accepted grain is the SPD micro-community neighborhood `RAINIER BEACH`, which contains the light rail station (MLK Jr Way S & S Henderson St; police beat S3 covers most of it — 1,972 of the neighborhood's 2,520 located offenses since 2024). "Downtown" below is the `DOWNTOWN COMMERCIAL` neighborhood. That substitution is labeled, not silent.

Numbers:

All counts are reported offenses by occurrence date (`offense_date`). 2026 is partial, so the year-over-year table uses matched January–June windows.

Reported offenses, January–June of each year:

| Jan–Jun | Rainier Beach | Downtown Commercial | Citywide |
|---------|--------------:|--------------------:|---------:|
| 2019    | 444           | 3,758               | 41,770   |
| 2020    | 309           | 3,125               | 46,087   |
| 2021    | 315           | 2,211               | 37,781   |
| 2022    | 352           | 3,297               | 44,946   |
| 2023    | 502           | 2,378               | 39,987   |
| 2024    | 543           | 2,190               | 38,579   |
| 2025    | 456           | 2,139               | 37,117   |
| 2026    | 425           | 1,778               | 37,161   |

Violent crime only (`offense_category = 'VIOLENT CRIME'`), January–June:

| Jan–Jun | Rainier Beach | Downtown Commercial |
|---------|--------------:|--------------------:|
| 2019    | 46            | 268                 |
| 2020    | 30            | 223                 |
| 2021    | 63            | 233                 |
| 2022    | 53            | 259                 |
| 2023    | 51            | 211                 |
| 2024    | 63            | 197                 |
| 2025    | 45            | 179                 |
| 2026    | 54            | 149                 |

Key changes:

- Downtown, all offenses (Jan–Jun): 3,297 (2022) -> 1,778 (2026), a drop of 1,519 offenses (-46%); vs 2025 alone it is -361 (-17%). Full-year: 7,803 (2019) -> 4,587 (2025), -41%.
- Downtown, violent (Jan–Jun): 259 (2022) -> 149 (2026), -42%; five straight years of decline since 2022.
- Rainier Beach, all offenses (Jan–Jun): 543 (2024 peak) -> 425 (2026), -22%; vs 2025 it is -31 (-7%). But 2026 is still only 4% below 2019 (444), and full-year 2025 (929) remains 14% ABOVE full-year 2019 (814).
- Rainier Beach, violent (Jan–Jun): 54 in 2026, UP from 45 in 2025 (+20%) and above 2019 (46). The series bounces between 30 and 63 with no sustained downward trend.
- Citywide, all offenses (Jan–Jun): 37,161 (2026) is essentially flat vs 37,117 (2025); full-year 2025 (77,875) was -5% vs 2024 and -11% vs the 2022 peak.

A chart of these trends is available on request.

How to read this:

- These are reported OFFENSES under NIBRS, not incidents (one report can carry several offenses), not victimization, and not case outcomes. They measure what got reported and finalized, so "crime is down" here means "reported offenses are down."
- Two different stories fit the same data: downtown's decline is large, sustained, and shows up in both total and violent counts. Rainier Beach's decline is real only relative to its own 2023–24 spike; against pre-pandemic levels the neighborhood is roughly flat overall, and violent counts are small (30–63 per half-year), so single-year swings there — including the 2026 uptick — are noisy and should not be over-read in either direction.
- Neighborhood counts undercount violent crime somewhat: about 14.5% of rows citywide have fully redacted locations (concentrated in person/society crimes) and cannot be assigned to a neighborhood.
- Counts reclassify retroactively and the trailing ~2 weeks are incomplete; late-June 2026 figures may still tick up slightly as reports finalize. Re-run rather than reuse these numbers.
- What the mayor actually said, and about which geography and time window, is not something this dataset can verify — the numbers above are the ground truth on reported offenses for both places, whatever the claim was.

Trace:

- **Source:** `seattle.crime_offenses` — SPD Crime Data 2008–Present, Socrata `tazs-3rd5` (live, daily refresh), queried at answer time 2026-07-14.
- **Public URL:** https://data.seattle.gov/d/tazs-3rd5 (JSON endpoint: https://data.seattle.gov/resource/tazs-3rd5.json)
- **Data through:** offenses through 2026-07-13 (max `offense_date` observed at query time); trailing ~2 weeks treated as incomplete.
- **Grain:** offense rows, grouped by `date_extract_y(offense_date)`; geography via `neighborhood` (`RAINIER BEACH`, `DOWNTOWN COMMERCIAL`); beat check via `beat`.
- **Measure:** `count(*)` of offense rows.
- **Queries (reproducible SoQL against the JSON endpoint):**
  - Neighborhood discovery: `$select=neighborhood,count(*)` `$where=upper(neighborhood) like '%RAINIER%' OR upper(neighborhood) like '%DOWNTOWN%'` `$group=neighborhood`
  - Jan–Jun series (per geography): `$select=date_extract_y(offense_date) as yr,count(*) as offenses` `$where=neighborhood='RAINIER BEACH' AND offense_date >= '2019-01-01' AND date_extract_m(offense_date) <= 6` `$group=yr` `$order=yr` (repeat with `neighborhood='DOWNTOWN COMMERCIAL'`, and with no neighborhood filter for citywide; add `offense_category='VIOLENT CRIME'` for the violent series)
  - Full-year series: same as above without the `date_extract_m` clause.
  - Station-area beat check: `$select=beat,count(*)` `$where=neighborhood='RAINIER BEACH' AND offense_date >= '2024-01-01'` `$group=beat` -> S3: 1,972 rows, S2: 548 rows.
- **Checks:** total rows 1,547,543 (matches source card exactly); 2025 citywide offenses by offense date 77,875 (matches); 2025 category split PROPERTY CRIME 36,627 / ALL OTHER 36,134 / VIOLENT CRIME 5,114 (matches).
- **Caveats:** offense grain, never incidents; occurrence-date clock (`offense_date`) used throughout; no comparisons made against pre-2019 UCR-published statistics (NIBRS restatement wall); 14.5% redacted locations undercount neighborhood-level person/society crimes; "around the station" answered at the accepted neighborhood grain, labeled above; reported offenses only — no clearance, arrest, or outcome claims.
