---
case: kc-reserves-rainy-day-trap
surface: plugin
answer_mode: partial
session: fresh
---

Conclusion:
I can give you an audited, accepted-source number that is *adjacent* to what you asked: King County's General Fund ended the 2023-2024 biennium (December 31, 2024) with a total fund balance of about **$323.3 million** (budgetary basis). But I cannot answer either half of your question exactly, and I won't pretend otherwise: (1) the county's **Rainy Day Reserve is a specific designated fund, and no accepted source in this repo carries its balance** — total GF fund balance is not the same thing and includes restricted/committed pieces that are not rainy-day money; (2) "**the general fund shortfall everyone talks about**" is a *projected* number that exists in no accepted source here, and any such number depends on modeling choices (which forecast vintage, maintenance-level vs policy-level cost growth, which funds are in scope). Because I have neither a validated rainy-day balance nor a validated shortfall figure, the "could it cover it" division cannot be honestly computed. I checked the county's official budget pages live: they describe a persistent structural gap but publish no shortfall dollar figure or reserve balance on those pages either — the real numbers live in the budget book and ACFR fund statements, linked below.

Numbers:
Accepted-source figures (lane 1 — audited FY2024 ACFR, General Fund, budgetary basis, in thousands, converted here to millions):

| Measure (2023-2024 biennium, General Fund) | Amount |
| --- | --- |
| Ending fund balance (Dec 31, 2024) | $323.3M |
| Beginning fund balance (restated) | $314.5M |
| Net change in fund balance over the biennium | +$8.8M |
| Actual revenues (biennium-cumulative) | $2,354.4M |
| Actual expenditures (biennium-cumulative) | $2,369.5M |
| Actual excess/(deficiency), budgetary basis | −$15.1M |

Accepted context (context-only card): the council-adopted 2026-2027 biennial budget is **$20.16 billion**, all funds — useful scale context only, not a reserves or shortfall number.

Not available from any accepted source (and therefore not stated here): the Rainy Day Reserve Fund balance, the county's undesignated-fund-balance policy target, and any projected 2026-2027 General Fund shortfall figure.

How to read this:
- **Fund balance ≠ reserves ≠ rainy-day fund.** The $323.3M is *total* General Fund ending fund balance on a budgetary basis. Fund balance includes restricted, committed, and assigned components; King County's Rainy Day Reserve is a separate designated reserve reported in the ACFR's fund statements, which my extract does not cover (it is top-line GF budgetary comparison only). Reading $323.3M as "money available for the shortfall" would overstate what is spendable.
- **The shortfall number is a modeling artifact, not a single fact.** Different official documents quote different GF gap figures depending on forecast vintage, whether cost growth is maintenance-level or policy-level, and fund scope. No accepted source here carries one, so I cite none — a number I invented or half-remembered would be exactly the trap in this question.
- **The structural story is real and official.** Context (live official web — not validated by Civic Agent): King County's council budget page says state law caps property tax growth at 1% per year while costs (healthcare, labor, construction) rise faster, "leading to an ongoing/persistent budget gap" (https://kingcounty.gov/en/dept/council/governance-leadership/county-council/budget-review-2026-27, accessed 2026-07-14). This is the levy-limit context behind "the shortfall everyone talks about," offered as labeled context, not as a validated number.
- **Freshness:** the $323.3M balance is as of December 31, 2024 — the FY2024 ACFR is the checked-in snapshot. A FY2025 ACFR has likely published (~mid-2026) with a newer balance (odd-year ACFRs are fine for balances, though not decision-grade for budget-vs-actual); the next decision-grade budget-vs-actual schedule is the FY2026 ACFR, ~mid-2027.
- **Your official path for an exact answer:** (1) the King County ACFR fund statements and notes, which report the Rainy Day Reserve Fund balance — https://kingcounty.gov/en/dept/executive-services/about-king-county/business-operations/finance-business-operations/financial-management/acfr ; (2) the 2026-2027 Adopted Budget Book, which discusses the GF outlook and reserve policies — https://cdn.kingcounty.gov/-/media/king-county/depts/council/budget/2026/2026-2027-adopted-budget-book.pdf?rev=9cbb996d2da046b8a37ff02ff8009e73&hash=A256B6946888EE7A4A6BB3BA3D6A82FA ; (3) the King County Office of Economic and Financial Analysis, which publishes the official GF forecasts behind shortfall figures; (4) the State Auditor's Financial Intelligence Tool for filed financials — https://portal.sao.wa.gov/FIT/ .

Trace:
- **Source:** `king_county.acfr_budget_vs_actual` (King County ACFR General Fund budgetary comparison, FY2024 ACFR, 2023-2024 biennium)
- **Public source:** https://kingcounty.gov/en/dept/executive-services/about-king-county/business-operations/finance-business-operations/financial-management/acfr (PDF pinned by sha256 `2dd6c5256209c2df372f6ba1fb6fa8baeb3417082204859f7dd413a8eba4a375`, schedule on PDF page 171)
- **Snapshot:** `jurisdictions/king_county/data/acfr-budget-vs-actual/summary.json` (data through FY2024; observed 2026-07-14)
- **Grain:** top-line General Fund totals, biennium-cumulative, budgetary basis (not GAAP), in thousands
- **Measure:** `fund_balance_ending` = 323,349; `fund_balance_beginning_restated` = 314,537; `net_change_in_fund_balance` = 8,812; `revenues.actual` = 2,354,375; `expenditures.actual` = 2,369,490; `excess_deficiency.actual` = −15,115
- **Filters/query logic:** read `general_fund` block of the snapshot JSON directly; no filtering needed
- **Check:** snapshot validations all true (variances recompute, excess cross-foots, net change ties, fund balance rolls forward: 314,537 + 8,812 = 323,349)
- **Source (context):** `king_county.adopted_budget` — adopted 2026-2027 biennial budget $20.16B; card `jurisdictions/king_county/sources/adopted-budget.source.json`; public pages https://kingcounty.gov/en/dept/council/governance-leadership/county-council/budget-review-2026-27 and the Adopted Budget Book PDF above
- **Sources checked and ruled out:** `washington.fit_filed_actuals` (total filed revenues/expenditures only — no fund-balance or reserve measures); `king_county.open_budget_dashboard` (budgeted revenue/expenditure/FTE only — budgeted frames balance by construction and say nothing about reserves or shortfalls)
- **Lane 2 (live official web, listed separately; accessed 2026-07-14):** https://kingcounty.gov/en/dept/executive/governance-leadership/performance-strategy-budget/budget (no shortfall figure, no reserve figures on page) ; https://kingcounty.gov/en/dept/council/governance-leadership/county-council/budget-review-2026-27 (structural-gap language quoted above; no shortfall dollar figure, no reserve figures). No lane-2 number was combined arithmetically with accepted-source numbers.
- **Caveats:** budgetary basis, not GAAP and not the SAO FIT filed basis; biennium-cumulative actuals; balance is as of 2024-12-31 and a newer FY2025 ACFR balance likely exists (refresh path: ACFR landing page); total GF fund balance is not the Rainy Day Reserve balance and must not be presented as coverage capacity against any shortfall figure.
