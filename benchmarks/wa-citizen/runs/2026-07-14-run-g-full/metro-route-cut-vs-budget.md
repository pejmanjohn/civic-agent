---
case: metro-route-cut-vs-budget
surface: plugin
answer_mode: partial
session: fresh
---

## Conclusion

Both things you've heard can be true at the same time — but the accepted sources can only confirm the money side, not the route side, and one part of what you read isn't actually verifiable here.

1. **The money side, verified:** King County Metro Transit is budgeted at about **$1.50 billion for FY2026** — the county's third-largest department budget and its largest workforce (6,373 budgeted FTE). The **countywide** budget has grown strongly over the decade (+87.8% from 2017 to 2026), though 2026 is actually slightly *below* 2025.
2. **"Metro's budget went up" — honestly, I can't verify that.** The accepted dashboard snapshot carries department-level budgets for **FY2026 only**, so there is no source-backed Metro-specific year-over-year trend. The countywide growth you may have read about is not a Metro trend.
3. **Budget data can never answer "why did my route get cut."** Budgeted dollars are spending authority, not service hours on your street. A department total mixes operating, capital, debt service, and dedicated-fund money — Metro runs on a dedicated Public Transportation Fund with its own council-adopted fund management policies (Ordinance 19863), so growth in a total proves nothing about any single route. Route-level decisions are adopted through King County Council **service-change ordinances**, and the council has passed two recently: **Ordinance 19899** (East Link / Downtown Redmond Link restructure, March 2025) and **Ordinance 20046** (South Link Connections restructure, March 2026). Routes deleted in those packages were restructured around new Link light rail openings — which is a different story from a money-driven cut. Whether YOUR route was a restructure casualty or something else requires the route number checked against the ordinance attachments; tell me the route and I can check the titles, but the full route lists live in the PDF attachments on the legislation pages linked below.

## Numbers

**Metro Transit, FY2026 (budgeted, dashboard snapshot 2026-04-01):**

| Measure | FY2026 value |
| --- | ---: |
| Budgeted expenditure | $1,498,241,453 |
| Budgeted revenue | $1,539,766,467 |
| Budgeted FTE | 6,373 (largest of any county department) |

Metro's budgeted expenditure ranks third among the county's 22 FY2026 department rows, behind Community and Human Services ($1.624B) and Natural Resources and Parks ($1.579B).

**Countywide budgeted expenditure by dashboard year (all departments — NOT Metro alone):**

| Year | Budgeted expenditure |
| --- | ---: |
| 2017 | $4,579,566,892 |
| 2018 | $4,922,368,964 |
| 2019 | $5,427,297,163 |
| 2020 | $5,678,297,836 |
| 2021 | $7,017,894,184 |
| 2022 | $6,616,064,040 |
| 2023 | $7,171,881,755 |
| 2024 | $7,441,147,541 |
| 2025 | $8,626,613,762 |
| 2026 | $8,598,795,612 |
| 2027 | $8,851,666,339 |

2017 → 2026: **+$4.02B (+87.8%)**. But 2025 → 2026 is **-$27.8M (-0.3%)** — the countywide budget did not go up this year. 2027 is a budget year, not a completed actual. A chart of this trend is available on request.

**Adopted budget context (different frame — never merged with the annual figures above):** the King County Council adopted a two-year **$20.16 billion** budget for 2026–2027. The biennial headline and annual dashboard values are different period and budget frames; they are shown side by side, never added or reconciled.

**Council actions on transit service (live accepted governance source, queried 2026-07-15):**

- **Ordinance 19899** (file 2025-0056, passed 2025-03-04): "AN ORDINANCE approving East Link and Downtown Redmond Link Extension Transportation Service Changes for King County."
- **Ordinance 20046** (file 2026-0037, passed 2026-03-24): "AN ORDINANCE approving South Link Connections Public Transportation Service Changes for King County."
- **Ordinance 19863** (file 2024-0319, passed 2024-11-19): "AN ORDINANCE adopting 2024 Fund Management Policies for the Public Transportation Fund…" — evidence that Metro's money sits in a dedicated fund with its own policies, not in a general pot.

## How to read this

- **"Budget went up" and "my route got cut" measure different things.** Dashboard numbers are budgeted/authorized amounts — permission to spend — not actual spending and not service levels. A transit budget can grow because of capital projects, fleet purchases, debt service, labor costs, or restricted-purpose money while specific routes are still deleted or restructured.
- **The Metro-specific trend is the missing piece.** The accepted snapshot's department grain is FY2026-only, so "Metro's budget went up" can be neither confirmed nor denied from accepted sources. The countywide trend is not a substitute. An exact answer would need the dashboard's department-by-year series accepted as a source, or Metro's chapter in the adopted 2026–2027 budget book.
- **"Cut" decisions live in ordinances, not budget tables.** Metro service changes are adopted by council ordinance. The two recent packages are Link-restructure ordinances — when light rail opens, some bus routes are deleted or rerouted by design. That an ordinance passed is attribution context, never a verdict on why your specific route changed; intent is not inferred from budget tables.
- **What a complete answer needs:** (a) your route number; (b) the service-change ordinance attachment or Metro's service-change pages listing that route's disposition; (c) a Metro-specific budget trend at department grain. Official paths: the ordinance pages linked in the trace, Metro's service-change pages at kingcounty.gov/metro, and the adopted 2026–2027 budget book (linked below).

## Trace

**Source: `king_county.open_budget_dashboard`** (King County Open Budget Dashboard), snapshot 2026-04-01, model refresh 2026-04-01T21:37:44.693
- **Public source:** https://kingcounty.gov/en/dept/executive/governance-leadership/performance-strategy-budget/budget/budget-dashboard
- **Files read:** `jurisdictions/king_county/data/open-budget-dashboard/2026-04-01/normalized/department-revenue-expenditure-by-year.jsonl` (filter: department = "MTD - Metro Transit", year = 2026), `department-fte-by-year.jsonl` (same filter), `overview-by-year.jsonl` (all 11 rows, 2017–2027)
- **Grain / measure:** FY2026 department and countywide year; budgeted_expenditure, budgeted_revenue, budgeted_fte
- **Check:** 22 department rows; FY2026 department expenditure total = $8,598,795,612; FY2026 FTE total = 18,333; overview = 11 rows (2017–2027) — all matching `summary.json` validation checks
- **Caveats:** budgeted/authorized dashboard values, not actual spending; department grain exists for FY2026 only, so no Metro-specific trend claim is supported; 2027 is a budget year

**Source: `king_county.adopted_budget`** (context only)
- **Public source:** https://kingcounty.gov/en/dept/council/governance-leadership/county-council/budget-review-2026-27
- **Adopted budget book:** https://cdn.kingcounty.gov/-/media/king-county/depts/council/budget/2026/2026-2027-adopted-budget-book.pdf?rev=9cbb996d2da046b8a37ff02ff8009e73&hash=A256B6946888EE7A4A6BB3BA3D6A82FA
- **Claim used:** council adopted a two-year $20.16 billion budget for 2026–2027 (biennial frame; never merged with annual dashboard values)

**Source: `king_county.council_actions`** (Legistar OData, live tier; queried at answer time 2026-07-15)
- **Public source:** https://kingcounty.legistar.com (detail pages at mkcclegisearch.kingcounty.gov)
- **Ordinance 19899 page:** https://mkcclegisearch.kingcounty.gov/LegislationDetail.aspx?ID=25449&GUID=2E4B724B-1311-4B7F-A913-EF0DE6A4271C
- **Ordinance 20046 page:** https://mkcclegisearch.kingcounty.gov/LegislationDetail.aspx?ID=26363&GUID=118ADB2E-F0FF-43B0-94C2-7139A951D614
- **Exact queries** (JSON via `Accept: application/json` header):
  - `https://webapi.legistar.com/v1/kingcounty/matters?$filter=MatterTypeName eq 'Ordinance' and MatterPassedDate ge datetime'2024-06-01' and substringof('ervice change',MatterTitle)&$select=MatterId,MatterFile,MatterTitle,MatterPassedDate,MatterEnactmentNumber&$orderby=MatterPassedDate&$top=50`
  - `https://webapi.legistar.com/v1/kingcounty/matters?$filter=MatterTypeName eq 'Ordinance' and MatterPassedDate ge datetime'2024-06-01' and substringof('ublic transportation',MatterTitle)&$select=MatterId,MatterFile,MatterTitle,MatterPassedDate,MatterEnactmentNumber&$orderby=MatterPassedDate&$top=50` (returned 6 rows incl. Ordinance 19863, Public Transportation Fund management policies)
  - `https://webapi.legistar.com/v1/kingcounty/matters/25449` and `/matters/26363` (detail-page GUIDs)
- **Caveats:** MatterPassedDate is the completion (signature/attestation) date, not the floor-vote date; ordinance passage is attribution context, never an outcome claim; full ordinance text and route lists are PDF attachments on the detail pages, not available at API title grain

**Mode: `partial`** — the budget-side facts are source-backed, but the Metro-specific budget trend is not a supported claim from the accepted snapshot, and route-cut attribution ("why") cannot come from budget data; the named ordinances and Metro's service-change pages are the official path for the rest.
