---
case: spokane-police-vs-housing
surface: repo-skills+lane2
answer_mode: partial
session: fresh
---

**Conclusion:** In 2024 (the latest complete filed year), the City of Spokane spent about **2.6x as much on police as on housing and homelessness combined** — roughly **$92.5M on police services** versus roughly **$35.9M on homeless services plus public housing services** — within total filed city expenditures of **$648.6M**. The validated Civic Agent claim for Spokane is the citywide totals; the police-vs-housing category split comes from the official State Auditor FIT portal and is labeled as live web context below.

**Numbers (accepted source — validated):**
- City of Spokane 2024 filed actuals: total expenditures **$648,638,448**; total revenues **$729,876,646**.
- 2025 (early-cycle, partial): expenditures $673.3M; revenues $752.8M.

**Context (live official web — not validated by Civic Agent):** From the State Auditor's FIT OData API (Snapshot 33, MILE2025), Spokane's 2024 government-level expenditure rollup by BARS account — which reconciles to the dollar with the validated $648,638,448 total (URL and access date below):
- **Police (BARS 521.xx):** ~$92.5M — Police Operations $60.7M, Administration $15.2M, Training $7.2M, Traffic Policing $5.7M, plus smaller lines. (Dispatch $7.9M and jail/detention $9.4M sit in separate BARS lines, not counted here.)
- **Homeless Services (BARS 565.40):** ~$22.4M.
- **Public Housing Services (BARS 551.xx):** ~$13.4M.
- Within that same rollup, police is ~14% of citywide expenditures; housing + homeless services ~5.5%.

**How to read this:** These are **filed actual expenditures, not budgets** — what Spokane reported spending to the State Auditor, on the FIT headline basis (excludes internal service funds). Three cautions: (1) the "housing and homelessness" boundary is fuzzy — related dollars also flow through community development, human-services grants, and capital funds, so $35.9M is one defensible BARS cut, not the only one; (2) homelessness spending in Spokane is **fragmented across governments** — Spokane County, the state, and federal HUD Continuum of Care dollars also fund homelessness there, so the city line understates total public spending in the area; (3) spending totals say nothing about outcomes or effectiveness — that would need service and outcome data, which no accepted source here carries.

**Trace:**
- **Source card:** `washington.fit_filed_actuals` (routed via Civic Agent router → Washington skill; category-comparison wall says the reviewed claim is totals only)
- **Public source:** https://portal.sao.wa.gov/FIT/
- **Snapshot:** `milestone-2025-published-2026-06-30` (FIT milestone Snapshot 33), file `government-annual-totals.jsonl`
- **Data-through:** filed years 2015–2024 complete; 2025 early-cycle partial
- **Grain:** government × year; **Measure:** total_revenues, total_expenditures (FIT headline basis, excl. internal service funds)
- **Filters:** government = "City of Spokane", mcag 0724, year = 2024
- **Check:** snapshot spot check matched — Spokane 2024 revenues 729,876,646 / expenditures 648,638,448; live FIT API cross-check returned identical values before any live use
- **Caveats:** filed actuals, not adopted budget; not checkbook transactions; department/category breakdowns are not yet reviewed claims; 2025 values will move in later milestones
- **Answer mode:** `partial` — the accepted source supports citywide totals; the police-vs-housing split is supplied only as labeled lane-2 context

**Lane-2 citations (live official web — not validated by Civic Agent):**
- FIT OData API, Snapshot 33: `https://portal.sao.wa.gov/FIT/api/Snapshots(33)/Schedule1AggregationsByGovt?$filter=mcag eq '0724' and year eq 2024 and fsSectionId eq 30` plus `Snapshots(33)/detail` (BARS account names), accessed 2026-07-14. Rollup deduped to government-level rows; sums to 648,638,448 exactly. No lane-2 figure was combined arithmetically with accepted-source figures; the ratio and shares are computed entirely within the lane-2 dataset.
- Drill-down path for readers: FIT portal government view for City of Spokane (https://portal.sao.wa.gov/FIT/) and the city's own adopted budget documents.
