---
case: metro-route-cut-vs-budget
surface: plugin
answer_mode: partial
session: fresh
---

## Conclusion

Both things you heard can be true at once, and the accepted sources can show each one — but they cannot be merged into a single "more money should equal my bus" claim, and neither source can prove *why* your specific route changed.

1. **The transit budget did go up.** King County's Open Budget Dashboard shows MTD - Metro Transit budgeted expenditure rising every year on record, from ~$805M in 2017 to ~$1.55B budgeted for 2027 (+92.2%). These are budgeted/authorized dollars, not actual spending.
2. **Systemwide, scheduled service also went up, not down.** Metro's scheduled weekday trips rose from 11,077 (June 2025 feed) to 11,427 (current feed), +3.2%. So Metro is not shrinking overall — but service changes *reallocate* trips: 9 route numbers present in June 2025 are absent from the current feed, 2 routes lost weekday trips, 17 gained, and 7 new route names appeared. Your route may be on the losing side of a restructure even while the system grows.
3. **What neither source proves:** budget dollars can't be converted into trips on your street (the budget includes capital projects, wages/inflation, fleet, and RapidRide investments, and history is restated onto today's org chart), and a route's absence from a feed is not automatically a "cut" — restructures rename routes. *Why* Metro changed your route is a service-planning decision; the attribution lives in Metro's twice-yearly service change announcements and the County Council actions that adopt them, not in these tables.

If you tell me your route number, I can check it in both feeds and tell you exactly what happened to its scheduled weekday trips.

## Numbers

**Series 1 — Metro Transit budgeted expenditure by year** (labeled series; never merged with trips):

| Year | Budgeted expenditure |
|------|---------------------:|
| 2017 | $805,481,388 (~$805M) |
| 2018 | $903,410,463 (~$903M) |
| 2019 | $969,587,335 (~$970M) |
| 2020 | $1,014,606,451 (~$1.01B) |
| 2021 | $995,759,816 (~$996M) |
| 2022 | $1,097,869,475 (~$1.10B) |
| 2023 | $1,236,360,012 (~$1.24B) |
| 2024 | $1,303,507,252 (~$1.30B) |
| 2025 | $1,444,532,457 (~$1.44B) |
| 2026 | $1,498,241,453 (~$1.50B) |
| 2027 | $1,548,246,542 (~$1.55B) |

Change 2017 → 2027: **+$742.8M, +92.2%** (budgeted, not actual spending; 2027 is a budget year, not a completed actual). A chart of this trend is available on request.

**Series 2 — Metro scheduled weekday trips by feed** (labeled series; supply only, never delivered service or ridership):

| Measure | Jun 2025 feed (SPR25.3, Wed 2025-06-11) | Current feed (Wed 2026-08-12) | Change |
|---|---:|---:|---:|
| Systemwide scheduled weekday trips | 11,077 | 11,427 | +350 (+3.2%) |
| Routes with weekday service | 128 | 126 | -2 |

Route-level movement between the two feeds:

- **Present in Jun 2025, absent from current feed (flagged, NOT automatically "cuts" — restructures rename routes):** 221, 241, 246, 257, 311, 893, 895, 973, 975
- **New in current feed:** 203, 222, 223, 256, 931, Golden Gardens Direct, Waterfront Shuttle
- **Fewer weekday trips:** Route 631 (52 → 48), Route 13 (93 → 92)
- **More weekday trips:** 17 routes (example verified check: Route 101, 114 → 118)
- **Unchanged:** 100 routes

## How to read this

- **Two labeled series, never one math.** Budget dollars (Series 1) and scheduled trips (Series 2) come from different sources with incompatible semantics (budgeted future-period dollars vs. point-in-time actualized trip counts). They sit side by side; dividing or reconciling them would fabricate a precision neither source supports.
- **"Budget went up" means budgeted/authorized, not spent.** The dashboard shows what the Council authorized Metro to spend, restated onto today's org chart — these trend rows are internally consistent but will not match archived budget-book PDFs, and they say nothing about what was actually delivered.
- **"Scheduled trips" means supply, not what showed up.** GTFS counts what Metro planned to run on a pinned mid-period Wednesday. Delivered service hours and ridership are not covered by any accepted source here (no machine-readable delivered-service series exists). Weekday grain only — if your route lost *weekend* service, this snapshot cannot see it.
- **A route missing from the feed is flagged, never auto-labeled a cut.** Metro restructures rename and replace routes (note the 9 disappearing and 7 appearing route names above). Whether a disappearance was a cut, a rename, or a replacement takes Metro's own service change documentation.
- **Why `partial`:** both core claims are covered by accepted sources (budget trend; scheduled-trip trend), but the question's real claim — "there's more money, so *why* was my route cut" — hits an interpretation ceiling: neither source can attribute a route-level decision, your specific route isn't named, and the trip series is scheduled supply by design. The official path for the "why": King County Metro's twice-yearly service change announcements (kingcounty.gov, Metro service changes) and the King County Council actions adopting Metro's service and budget (searchable via Legistar, covered by `king_county.council_actions` if you want a specific ordinance pulled).

## Trace

- **Source 1:** `king_county.open_budget_dashboard` (King County Open Budget Dashboard), snapshot `2026-04-01`, model refresh `2026-04-01T21:37:44.693`
- **Public source 1:** https://kingcounty.gov/en/dept/executive/governance-leadership/performance-strategy-budget/budget/budget-dashboard
- **Snapshot file 1:** `/Users/pejman/code/civic-agent/jurisdictions/king_county/data/open-budget-dashboard/2026-04-01/normalized/department-by-year.jsonl` (also at https://raw.githubusercontent.com/pejmanjohn/civic-agent/main/jurisdictions/king_county/data/open-budget-dashboard/2026-04-01/normalized/department-by-year.jsonl)
- **Grain 1:** department x year, 2017-2027 (242 rows = 22 departments x 11 years)
- **Measure 1:** `budgeted_expenditure`
- **Filters/query logic 1:** filter `department = "MTD - Metro Transit"`, all years
- **Check 1:** MTD budgeted expenditure $805,481,388 (2017) -> $1,548,246,542 (2027), +92.2% — matches the skill's verified check; per-year department sums reconcile to overview totals
- **Caveats 1:** budgeted/authorized values, not actual spending; RESTATED-HISTORY WALL — all years mapped onto today's org chart, will not match archived budget books; 2027 is a budget year
- **Source 2:** `king_county.metro_route_trips` (KC Metro scheduled route-level weekday trips, GTFS snapshots), snapshot extracted 2026-07-16, data through service date 2026-08-12
- **Public source 2:** https://metro.kingcounty.gov/GTFS/ (current feed) and https://web.archive.org/web/20250602013942id_/https://metro.kingcounty.gov/GTFS/google_transit.zip (SPR25.3 Wayback capture, sha256-pinned)
- **Snapshot file 2:** `/Users/pejman/code/civic-agent/jurisdictions/king_county/data/metro-route-trips/route-trips.jsonl` (provenance and sha256 in `/Users/pejman/code/civic-agent/jurisdictions/king_county/data/metro-route-trips/summary.json`)
- **Grain 2:** route x feed_version, scheduled weekday trips on a pinned mid-service-period Wednesday (2025-06-11 vs 2026-08-12), KC Metro only (agency_id=1; Sound Transit/Seattle Streetcar/Marine Division excluded with counts recorded)
- **Measure 2:** `scheduled_weekday_trips`
- **Filters/query logic 2:** group `route-trips.jsonl` by feed_version; sum trips; diff route sets and per-route trips across the two feeds
- **Check 2:** 254 route-feed rows; systemwide 11,077 -> 11,427; current routes 126; Route 101 114 -> 118 — all match the source card's validation checks
- **Caveats 2:** PARTIAL by design — scheduled supply, never delivered service or ridership; weekday grain only; compare like day-types across service-change periods only; routes absent from a feed are flagged, never automatically cuts (restructures rename); feeds rotate at twice-yearly service changes (next boundary 2026-08-29)
- **Composition rule:** two labeled series presented side by side per the King County skill's Metro service levels pattern; no cross-series arithmetic
- **Official path for the "why":** King County Metro service change announcements (kingcounty.gov) and King County Council actions via Legistar (`king_county.council_actions`, https://webapi.legistar.com/v1/kingcounty)
- **Reproduce:** read the two snapshot files above; filter/group as stated; all headline figures match the checked-in validation checks in `/Users/pejman/code/civic-agent/jurisdictions/king_county/sources/metro-route-trips.source.json` and the King County skill at `/Users/pejman/code/civic-agent/jurisdictions/king_county/skill.md`
