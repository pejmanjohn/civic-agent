---
case: wa-checkbook-vendor-lookup
surface: repo-skills+lane2
answer_mode: partial
session: fresh
---

**Conclusion:** The state's biggest vendor payees are overwhelmingly Medicaid managed-care insurers and home-care payroll intermediaries paid through the Health Care Authority and DSHS. Molina Healthcare of Washington is far and away #1. One alignment caveat makes this a **partial** answer: the accepted checkbook aggregate is organized by biennium, not calendar year, so "last year" is answered at the closest available window — the current 2025-27 biennium-to-date, **July 2025 through May 2026 (11 months)** — not an exact calendar-2025 or fiscal-2025 slice.

**Numbers** (actual vendor payments, 2025-27 biennium partial through May 2026; prior full 2023-25 biennium shown for context):

| Rank | Vendor (as named in checkbook) | Jul 2025–May 2026 | Full 2023-25 biennium |
|---|---|---|---|
| 1 | Molina Healthcare of Washington | $5.68B | $4.56B |
| 2 | Consumer Direct Care Network WA | $2.80B | $2.38B |
| 3 | Community Health Plan of Washington | $2.04B | $1.35B |
| 4 | Coordinated Care of Washington | $1.73B | $1.15B |
| 5 | United Health Care of Washington | $1.62B | $1.34B |
| 6 | Wellpoint Washington Inc | $1.43B | $0.53B |
| 7 | Clark Construction LLC | $474.8M | $368.8M |
| 8 | King County | $420.6M | — |
| 9 | Public Consulting Group Inc | $303.2M | — |
| 10 | Skanska USA Civil West CA Dist | $242.7M | — |

All-vendor payments in the 2025-27 window total $38.47B.

**How to read this:** These are actual payments out the door, not contracts, budgets, or invoices. The top six are not "vendors" in the everyday sense — they are the insurers that run Washington's Medicaid (Apple Health) plans and the payroll agent for state-funded individual home-care providers, so most of this money passes through to medical care and caregiver wages. Vendor names are raw payee strings, not consolidated companies (e.g., "Molina Healthcare of WA Inc" appears separately at ~$226M). An exact calendar-year-2025 ranking would need the transaction-level checkbook database, which was unavailable for this answer; calendar 2025 spans two biennia in this source. Given how stable the top ranks are across both periods shown, the leaderboard itself is unlikely to change under an exact one-year slice.

**Trace:**
- **Source card:** `washington.open_checkbook` (Fiscal WA Open Checkbook, hosted aggregate snapshot)
- **Public source:** https://fiscal.wa.gov/Spending/Checkbook.aspx (official XLSX series, e.g. https://fiscal.wa.gov/Spending/VendorPayments2527.xlsx)
- **Snapshot:** `2025-27-through-2026-05`, files `aggregates/vendor-totals.jsonl` + `summary.json` under `jurisdictions/washington/data/open-checkbook/2025-27-through-2026-05/` (hosted mirror: https://raw.githubusercontent.com/pejmanjohn/civic-agent/main/jurisdictions/washington/data/open-checkbook/2025-27-through-2026-05/aggregates/vendor-totals.jsonl)
- **Data-through:** 2026-05 (payments through May 2026); 2025-27 biennium is in progress and partial
- **Grain:** biennium x vendor (top 100 per biennium); **measure:** sum of payment amount, dollars
- **Filters/query logic:** vendor rows for biennium = 2025-27 sorted by rank; 2023-25 rows for context; no cross-biennium arithmetic
- **Checks:** summary.json reconciliation — agency, category, and monthly totals all equal $38,465,185,859.87 for 2025-27 and $34,960,860,261.78 for 2023-25 to the cent; 700 vendor rows (100 x 7 biennia)
- **Caveats:** vendor list truncated to top 100 per biennium (immaterial for a top-10 question); payee-name strings not consolidated across corporate variants; payments ≠ budget authority, contracts, payroll, or outcomes; "last year" answered at biennium-to-date grain, not an exact 12-month calendar slice; the aggregate's monthly-trend calendar labels collapse fiscal months, so validation used biennium totals, not month labels
- **Lane-2 citations:** none used

**Answer mode: `partial`** — the vendor ranking itself is fully source-backed, but the requested "last year" period is approximated by the July 2025–May 2026 window; an exact annual slice requires the transaction-level database, unavailable here.
