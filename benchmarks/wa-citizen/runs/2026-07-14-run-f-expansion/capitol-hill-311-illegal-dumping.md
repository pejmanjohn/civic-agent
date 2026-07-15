---
case: capitol-hill-311-illegal-dumping
surface: plugin
answer_mode: partial
session: fresh
---

Conclusion: I can't tell you how long the city takes to close 311 illegal-dumping reports, or whether it's getting slower — the accepted 311 dataset records when a request was created and its current workflow status, but it has NO closed-date field, so closure time is unmeasurable from it. What I can show you: illegal-dumping reports are rising again — citywide reports were up about 18% in 2025 over 2024, District 3 (which includes Capitol Hill) was up about 13%, and 2026 is running at roughly the same pace as 2025.

Numbers (all from the accepted 311 source, request type "Illegal Dumping / Needles"):

- Citywide reports by year: 2022: 31,013 | 2023: 23,124 | 2024: 25,609 | 2025: 30,186 | 2026 through 2026-07-14: 15,344 (partial year, ~51% of 2025's total at ~53% of the year)
- 2024 → 2025 citywide change: +4,577 reports (+17.9%)
- Council District 3 (includes Capitol Hill) by year: 2022: 5,166 | 2023: 3,794 | 2024: 4,092 | 2025: 4,636 | 2026 partial: 2,510
- 2024 → 2025 District 3 change: +544 reports (+13.3%)
- 2026 status mix for illegal dumping (workflow states as of today, NOT outcomes or speed): Closed 13,091 (85.3%) | Duplicate (Closed) 1,669 | Open 514 | Duplicate (Open) 68 | Closed - Incomplete Information 2
- Duplicate-flagged share for 2026 dumping reports: ~11.3% ((1,669+68)/15,344) — well above the ~3.6% all-type average

How to read this:

- The closure-time question is real but this source cannot answer it. The dataset carries `createddate` and a current status, never a closed date, so "days to close" and "is it slowing down" cannot be computed. The status mix above is a point-in-time workflow snapshot — 85% "Closed" for 2026 tells you nothing about how fast they closed, and older years trivially show near-100% closed. The official path: Seattle publishes a companion 311 tracking dataset, Socrata `43nw-pkdq` (https://data.seattle.gov/d/43nw-pkdq), which has been probed but is not yet an accepted Civic Agent source — that dataset, or a public records request to Seattle Public Utilities (which handles illegal dumping via its Clean City / RADS program), is where a closure-latency answer would come from.
- Your three reports of the same pile likely explain part of the duplicate numbers: repeat reports of one issue get flagged "Duplicate (Closed/Open)", not removed. For dumping, the duplicate share (~11.3% in 2026) is triple the all-type average — dumping piles get re-reported a lot, exactly as you did.
- Report volumes measure reporting propensity, not conditions: a rise can mean more dumping, more Find It Fix It adoption, or more frustration-driven re-reporting. 30,186 reports is not 30,186 distinct piles.
- "Capitol Hill" has no exact boundary in this dataset; Council District 3 is the closest accepted grain and also covers the Central District, Montlake, and nearby areas, so D3 counts overstate Capitol Hill alone.
- The 2026 figures are a partial year (through 2026-07-14); never compare them to full-year totals without pro-rating.

Trace:

- **Source:** `seattle.service_requests` (Customer Service Requests / 311 / Find It Fix It, Socrata `5ngg-rpne`, live tier — queried at answer time)
- **Public source URL:** https://data.seattle.gov/d/5ngg-rpne
- **JSON endpoint:** https://data.seattle.gov/resource/5ngg-rpne.json
- **Freshness:** dataset rows updated 2026-07-14 (Socrata metadata `rowsUpdatedAt`), within the daily-refresh cadence; data through today, current year partial
- **Grain:** request rows, grouped by created-date year, council district, and status
- **Measure:** count(*) of service requests
- **Query 1 (type discovery):** `$select=webintakeservicerequests,count(*)&$where=upper(webintakeservicerequests) like '%DUMP%'&$group=webintakeservicerequests` → single type "Illegal Dumping / Needles" (286,082 rows all-time)
- **Query 2 (citywide trend):** `$select=date_extract_y(createddate) as year,count(*)&$where=webintakeservicerequests='Illegal Dumping / Needles'&$group=year&$order=year`
- **Query 3 (District 3 trend):** same as Query 2 plus `AND councildistrict='3'`
- **Query 4 (2026 status mix):** `$select=servicerequeststatusname,count(*)&$where=webintakeservicerequests='Illegal Dumping / Needles' AND date_extract_y(createddate)=2026&$group=servicerequeststatusname`
- **Check:** source-card validation matches — 2025 all-type total 337,937 and ~3.6% duplicate-flagged share per `jurisdictions/seattle/sources/service-requests.source.json`
- **Caveats:** closure-time / responsiveness analysis is explicitly out of scope for this source (no closed-date field; companion tracking dataset `43nw-pkdq` is the unaccepted path); duplicates are flagged, not removed; volumes are reporting propensity, not conditions; statuses are workflow states, not outcomes; the type bundles dumping with needle reports and cannot be split here; never sum with the standalone per-type Illegal Dumping dataset (overlaps this one).

If you want, the next drill-down: District 3 dumping reports by ZIP (98102/98122) to get closer to Capitol Hill proper.
