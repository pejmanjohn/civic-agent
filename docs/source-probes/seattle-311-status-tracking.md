# Source Probe Brief: Seattle 311 Status Tracking (43nw-pkdq)

Status: accept-live (verified 2026-07-14, end-to-end closure-time computation reproduced)

The closure-timestamp companion to `seattle.service_requests` (5ngg-rpne). 888,722 rows / 407,971 distinct requests, daily refresh. Join on `servicerequestnumber` == 5ngg-rpne's `servicerequestnumber` - **NOT `linkedrequestnumber`**, which is a SUCCESSOR-request pointer set on transfer (14.3% of rows; following it is how to chase real resolution across a transfer).

## The answer it unlocks

Median days-to-close, Illegal Dumping, citywide, duplicate-filtered: **2023: 5 days (n=20,180, IQR 2-8) / 2024: 6 (n=21,685, IQR 3-9) / 2025: 7 (n=25,141, IQR 3-10)** - it IS getting slower. Definition: closure = min(updateddate) among statuscategory='Closed' rows; days = closed_date - date(main createddate); duplicates excluded via main status {Closed as Duplicate, Duplicate (Closed), Duplicate (Open)} OR 'duplicate' in first-closed text.

## Walls (all verified with counts)

- **PILOT scope, 5 types only**: Abandoned Vehicle (99.4% join coverage 2024), Illegal Dumping (100%), Graffiti (92.1%), Public Litter Cans (100%), Streetlight Repair (**9.4% - UNSAFE for latency stats**). 63% of all 2024 requests have no tracking rows - encampment closure latency remains out of scope.
- **Starts 2023-01-01**: zero rows for 2022 and earlier; latency questions spanning 2022 must say "not computable from public data" for those years, never silently narrow.
- **statusorder is a category code** (2=Routed, 3=In Progress, 4=Closed), not a per-request sequence; order by updateddate.
- **Literal duplicate rows** (one request has 21 identical Closed rows); dedup on (request, updateddate, statusupdate), take min(closed date). One Closed row has a null timestamp.
- **Transfer pseudo-closures = 25.4% of 2024 Illegal Dumping closures** ('forwarded to...', 'transferred to another request number') - hand-offs, not resolution; excluding them raises the 2024 median 6 -> 7 days. Closure never means the problem was fixed.
- **Timestamps are date-grain** (midnight, floating); truncate the main dataset's createddate to date before differencing.
- Type names differ between datasets ('Illegal Dumping / Needles' main vs 'Illegal Dumping' tracking).

Drift fingerprints: closed-category rows with updateddate in 2024 = 106,385; statuscategory vocabulary exactly {Closed, Routed to Department, In Progress}. Risk: dataset is explicitly a pilot - it can be discontinued or restated without notice.
