---
case: kc-cuts-despite-20b
surface: repo-skills+lane2
answer_mode: partial
session: fresh
---

**Conclusion:** Both things are true at once. King County's adopted 2026–2027 budget is about $20.16 billion for two years — but most of that money is legally locked to specific purposes (transit fares and grants, sewer ratepayer funds, voter-approved levies for parks, kids, and crisis care, state/federal pass-throughs). The flexible money that pays for general county services — courts, the Sheriff, elections, public defense — lives in the much smaller General Fund, and its biggest local revenue source, the property tax, is capped by state law at roughly 1% growth per year (plus new construction) while costs grow faster. That structural squeeze, not the headline total, is why cuts get discussed.

**Numbers (accepted sources):**
- Adopted 2026–2027 biennial budget: **$20.16 billion** (two years, context figure).
- FY2026 dashboard budgeted expenditure: **$8.599 billion** (one year; different frame — do not add or reconcile with the biennial figure).
- King County government's own flexible **"County General" property tax levy: $442.3M due in 2025**, up from $432.4M in 2024 (+2.3%, including new construction) — a small slice of the budget, and its growth is capped by the 101% levy limit.
- Most other county levy lines are **voter-dedicated**, not flexible: Parks lid lift $170.0M, Best Starts for Kids $154.6M, Crisis Care Centers $122.2M, Veterans/Family Services $86.3M (2025 amounts due). That money cannot backfill general services.

**Context (live official web — not validated by Civic Agent):**
- The county's budget office reports **General Fund revenue of ~$2.7 billion** against **total revenues of ~$20.3 billion** — roughly 13% of the budget is the flexible part ([kingcounty.gov 2026–2027 budget page](https://kingcounty.gov/en/dept/executive/governance-leadership/performance-strategy-budget/budget/2026-2027-budget), accessed 2026-07-14).
- The county projected a **~$150 million General Fund deficit** for 2026–2027, attributed largely to the 1% property tax growth limit; a new 0.1% sales tax authorized by **HB 2015** is projected to add **$203.5 million** to the General Fund in 2026–2027, averting the deepest reductions, with a further $70–90M gap flagged for 2028–2029 (same official page and [King County budget documents](https://kingcounty.gov/en/dept/council/governance-leadership/county-council/budget-review-2026-27), accessed 2026-07-14).

**How to read this:** "The budget is $20 billion" and "services face cuts" describe different pots. Restricted funds (a sewer dollar, a Best Starts levy dollar, a transit grant dollar) can't legally pay a Superior Court clerk. Whether specific cuts happened, and to what, is a budget-ordinance question; accepted sources here show budgeted values, not actual service levels or spending.

**Trace:**
- **Source:** `king_county.adopted_budget` (context-only) — $20.16B adopted 2026–2027 biennial; https://kingcounty.gov/en/dept/council/governance-leadership/county-council/budget-review-2026-27; PDF observed 2026-03-05.
- **Source:** `king_county.open_budget_dashboard`, snapshot 2026-04-01 — FY2026 budgeted expenditure $8,598,795,612; https://kingcounty.gov/en/dept/executive/governance-leadership/performance-strategy-budget/budget/budget-dashboard; **grain:** countywide by year (overview-by-year.jsonl); **check:** 11 year rows 2017–2027, FY2026 expenditure = $8.599B (passed).
- **Source:** `washington.dor_property_tax_levies`, snapshot levies-due-2025 — https://dor.wa.gov/about/statistics-reports/data-statistics/local-taxing-district-levy-detail; **grain:** levy line per taxing district, years due 2024–2025; **filter:** county = King, district_type = county; **check:** King County all-district 2025 total $7,724,787,822 reconciles with DOR tables.
- **Lane-2 citations (separate, not validated):** https://kingcounty.gov/en/dept/executive/governance-leadership/performance-strategy-budget/budget/2026-2027-budget (accessed 2026-07-14); https://kingcounty.gov/en/dept/council/governance-leadership/county-council/budget-review-2026-27 (accessed 2026-07-14).
- **Caveats:** All lane-1 dollar figures are budgeted/adopted or certified-levy values, not actual spending or collections; biennial and annual frames are shown side by side, never combined; the deficit size depends on forecast vintage and fund-scope modeling choices; no accepted source yet lists which specific services were reduced — that needs the adopted budget ordinance detail (file 2025-0288).

**Answer mode:** `partial` — budget-scale and levy facts are exact from accepted sources, but the deficit narrative, General Fund share, and HB 2015 figures come from lane-2 official web context, and no accepted source itemizes the cuts themselves.
