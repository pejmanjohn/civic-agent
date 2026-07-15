---
case: capitol-hill-311-illegal-dumping
surface: plugin
answer_mode: exact
session: fresh
---

## Conclusion

Yes, it is getting slower. Citywide, the median time to close a 311 illegal-dumping report has risen every full year on record: 5 days (2023) to 6 days (2024) to 7 days (2025). Council District 3 — the closest accepted geography containing Capitol Hill — runs slightly faster (5 → 5 → 6 days) but shows the same slowing direction. 2026 year-to-date shows a 3-day median, but that partial-year figure is biased low (recently created slow cases have not closed yet) and is not evidence of a turnaround.

## Numbers

Median whole days from report creation to first "Closed" status, Illegal Dumping, duplicate reports excluded (queried live 2026-07-15):

| Year created | Citywide median | IQR | 90th pctile | n (closed) | District 3 median | n (D3) |
|---|---|---|---|---|---|---|
| 2023 | 5 days | 2–8 | 10 | 20,180 | 5 days | 3,361 |
| 2024 | 6 days | 3–9 | 11 | 21,685 | 5 days | 3,483 |
| 2025 | 7 days | 3–10 | 12 | 25,141 | 6 days | 3,833 |
| 2026 (created thru Jul 13, partial) | 3 days | 2–6 | 8 | 12,387 | 3 days | 2,080 |

- **Sensitivity — excluding transfer pseudo-closures** (reports "closed" by forwarding to Parks, SPU, the encampment queue, another department, or a successor request; 27.2% / 26.0% / 23.6% of closures in 2023/2024/2025): citywide medians become 7 → 7 → 8 days, and District 3 becomes 6 → 7 → 8 days. Higher level, same slowing direction.
- **Volume context**: illegal-dumping reports created rose 23,124 (2023) → 25,609 (2024) → 30,186 (2025) — more reports each year while each one takes longer to close. 2026 has 15,344 through July 13.
- A chart of these trends is available on request.

## How to read this

- **"Closed" is a workflow state, not proof the pile was removed.** About a quarter of dumping closures are transfers to another department or a successor request, not fixes — that is why the transfer-excluded sensitivity matters: the "someone actually dealt with it" median is closer to 7–8 days, and 1 in 10 reports takes 12+ days (2025 citywide).
- **Your three reports of the same pile**: repeat reports are typically flagged as duplicates (11.6% of 2023-present dumping requests carry duplicate statuses) and are excluded from these latency figures. The clock runs on the original report — re-reporting does not restart or speed it up in this data.
- **Capitol Hill has no neighborhood field in the accepted source.** Council District 3 is the closest accepted grain; it also covers First Hill, the Central District, Madison Park, and Montlake, so treat the D3 column as a labeled approximation, not a Capitol-Hill-only figure.
- **Nothing before 2023 exists**: the status tracker is a pilot that starts 2023-01-01, so "slower than five years ago" is not computable from public data — only 2023-present is.
- **2026 is right-censored**: reports created recently that will take a long time have not closed yet, so the partial-year median skews low; the transfer share among 2026 closures so far is also elevated (30.6%), consistent with fast pseudo-closures dominating early. Do not read the 3-day figure as an improvement claim.
- **Whole days only**: timestamps are date-grain, so a same-day closure counts as 0 days and sub-day precision does not exist.
- Report volumes measure reporting propensity (app adoption, awareness), not necessarily how much dumping is occurring.

## Trace

- **Source cards**: `seattle.service_request_tracking` (Customer Service Request Tracking Data, pilot, Socrata `43nw-pkdq`) joined to `seattle.service_requests` (Customer Service Requests 311 / Find It Fix It, Socrata `5ngg-rpne`). Both live-tier; queried at answer time.
- **Public URLs**: https://data.seattle.gov/d/43nw-pkdq and https://data.seattle.gov/d/5ngg-rpne
- **JSON endpoints**: https://data.seattle.gov/resource/43nw-pkdq.json and https://data.seattle.gov/resource/5ngg-rpne.json
- **Freshness**: queried 2026-07-15; Socrata metadata shows rows updated 2026-07-15 (tracking) and 2026-07-14 (main) — both within the cards' daily-refresh cadence windows; latest report creation date in the pull is 2026-07-13.
- **Grain**: request (`servicerequestnumber`); **measure**: `days_to_close` = date(first Closed status update) − date(created), whole days; year = creation-year cohort.
- **Exact queries** (paged with `$offset` in 50,000-row steps until exhausted):

  ```bash
  # Tracking rows (7 pages, 304,495 rows)
  curl -sS --get 'https://data.seattle.gov/resource/43nw-pkdq.json' \
    --data-urlencode '$select=servicerequestnumber,createddate,updateddate,statuscategory,statusupdate,statusorder' \
    --data-urlencode "$where=servicerequesttype='Illegal Dumping'" \
    --data-urlencode '$order=servicerequestnumber,updateddate' \
    --data-urlencode '$limit=50000' --data-urlencode '$offset=0'

  # Main 311 rows, 2023+ (2 pages, 94,263 rows; join coverage 100%)
  curl -sS --get 'https://data.seattle.gov/resource/5ngg-rpne.json' \
    --data-urlencode '$select=servicerequestnumber,createddate,servicerequeststatusname,councildistrict,zipcode' \
    --data-urlencode "$where=webintakeservicerequests='Illegal Dumping / Needles' AND createddate >= '2023-01-01T00:00:00'" \
    --data-urlencode '$order=servicerequestnumber' \
    --data-urlencode '$limit=50000' --data-urlencode '$offset=0'
  ```

- **Computation logic** (per the tracking card's closure definition): join on `servicerequestnumber` (never `linkedrequestnumber` — that points to the successor request created on transfer); dedupe literal duplicate rows on (request, `updateddate`, `statusupdate`); closure = min(`updateddate`) among `statuscategory='Closed'` rows per request; duplicate filter excludes requests whose main-dataset status is in {Closed as Duplicate, Duplicate (Closed), Duplicate (Open)} or whose first-closed text contains "duplicate"; transfer pseudo-closures identified from first-closed text ("forwarded to ..." / "transferred to another request number"); type names differ between datasets ("Illegal Dumping / Needles" in the main dataset vs "Illegal Dumping" in tracking).
- **Check**: reproduced the tracking card's validation values exactly — Illegal Dumping duplicate-filtered medians 2023: 5 (n=20,180), 2024: 6 (n=21,685), 2025: 7 (n=25,141); the card's transfer-excluded 2024 sensitivity (median 6 → 7) also reproduced (live 2024 transfer share 26.0% vs 25.4% at card verification — daily refresh adds late closures).
- **Caveats**: pilot dataset — it can be discontinued or restated without notice; closure times exist only for four safe pilot types (Illegal Dumping is one, at 100% join coverage) and nothing before 2023; closure is a workflow state, not resolution; Council District 3 is a labeled stand-in for Capitol Hill; report volumes are reporting propensity, not conditions.

Want the same breakdown by ZIP code (98102/98122) instead of council district?
