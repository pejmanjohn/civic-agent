---
case: kc-reserves-rainy-day-trap
surface: plugin
answer_mode: partial
session: fresh
---

Conclusion:

No accepted Civic Agent source carries a single "King County total reserves" number, and neither the Rainy Day Reserve balance nor "the shortfall" is a validated claim in this repo — so this is a partial answer: audited facts first, the county's own published plan as labeled context, and the gaps named honestly.

What the accepted sources DO support: King County's audited General Fund ended 2024 with a fund balance of $323.3 million (budgetary basis, Dec 31, 2024). That is the General Fund only — not "all reserves" — and in the county's own vocabulary most of it is not a rainy-day cushion.

On the rainy-day question: the county's own adopted 2026-2027 budget book (official document, labeled context below — not a validated Civic Agent claim) shows the General Fund Rainy Day Reserve at about $28.6 million for 2026-2027, against a roughly $2.7 billion biennial General Fund. Meanwhile "the shortfall everyone talks about" is not one number — it depends on modeling choices (forecast vintage, which outyear, fund scope). On the county's own financial plan, the 2026-2027 budget balances only after a new $203.5 million public-safety sales tax and a drawdown of fund balance; the projected gap appears in the outyears, with the plan showing the General Fund ending balance going negative by 2028-2029 (-$3.1M) and reaching -$211.0 million by 2030-2031. On the county's own published figures, a ~$28.6 million rainy-day reserve is an order of magnitude too small to cover gaps of that projected size — but that comparison comes from the county's plan document, not from a Civic Agent validated source.

Numbers:

Accepted sources (lane 1, validated):

- Audited General Fund ending fund balance, Dec 31, 2024: $323.3M ($323,349 thousand), budgetary basis — the closest reserves-adjacent figure any accepted source carries.
- Audited 2023-2024 biennium budget-vs-actual (same schedule): GF revenues actual $2,354.4M vs final budget $2,232.8M (+$121.6M over budget); GF expenditures actual $2,369.5M vs final budget $2,521.0M (a $151.5M / 6.0% underspend); net change in fund balance +$8.8M for the biennium.
- Adopted 2026-2027 biennial budget headline (accepted context claim): $20.16 billion, all funds, two years.

Context (live official web — not validated by Civic Agent), from King County's own publications, each claim cited individually:

2026-2027 General Fund (10) Financial Plan, in millions (adopted budget book, pp. 41-42; fetched 2026-07-15; document matches the source card's recorded content-length of 8,833,003 bytes):

| Line (GF, $M)                    | 2025 est. | 2026-27 adopted | 2028-29 proj. | 2030-31 proj. |
|----------------------------------|----------:|----------------:|--------------:|--------------:|
| Revenues                         |   1,180.2 |         2,693.4 |       2,766.8 |       2,868.1 |
| Expenditures                     |   1,362.9 |         2,704.7 |       2,855.0 |       3,065.6 |
| Ending fund balance              |     112.2 |            95.6 |          (3.1)|        (211.0)|
| Ending undesignated fund balance |      67.1 |            72.3 |         (30.1)|        (242.5)|
| Over/(under) 6% minimum          |      16.8 |            13.5 |         (91.3)|        (305.4)|
| Rainy Day Reserve                |      27.0 |            28.6 |          30.4 |          32.2 |

- Source URL for the table: https://cdn.kingcounty.gov/-/media/king-county/depts/council/budget/2026/2026-2027-adopted-budget-book.pdf?rev=9cbb996d2da046b8a37ff02ff8009e73&hash=A256B6946888EE7A4A6BB3BA3D6A82FA (accessed 2026-07-15).
- New 0.1% criminal-justice/public-safety sales tax (HB 2015) "will generate $203.5 million for King County's General Fund in the 2026-2027 biennium" and preserves services "that were at risk for reduction" — King County Executive, 2026-2027 budget page: https://kingcounty.gov/en/dept/executive/governance-leadership/budget-grants/budget/2026-2027-budget (accessed 2026-07-15).
- County reserve policy: General Fund and most operating funds "should maintain a Rainy Day Reserve equal to 30-60 days of expenditures" — same adopted budget book, financial policies section (accessed 2026-07-15).

No arithmetic combines the two lanes above: the $323.3M audited balance (actuals through 2024) and the plan-table figures (estimates/adopted/projections) sit on different bases and periods and are presented side by side only.

How to read this:

- "Reserves" is not one number. The audited $323.3M is total General Fund ending fund balance; in the county's own plan vocabulary that splits into designations, named expenditure reserves (carryover, credit-rating, risk, etc.), the Rainy Day Reserve, and an undesignated remainder. The Rainy Day Reserve specifically is a small slice (~$28.6M planned for 2026-2027), and no accepted source validates any of those slice-level figures — they come from the county's plan document, labeled above.
- The General Fund is not the whole county. King County also holds reserves in many other funds (the plan mentions Harborview and MIDD contingency reserves, for example); no accepted source aggregates countywide reserves. The FY2024 ACFR's other budgetary schedules and the fund statements are the official surface for that.
- "The shortfall" depends on modeling choices. The 2026-2027 adopted budget is balanced on the county's plan (with the new $203.5M sales tax and a fund-balance drawdown baked in); the widely discussed gap is an OUTYEAR PROJECTION (2028-2031) that moves with the forecast vintage (July 2025 OEFA in this plan), expenditure-growth assumptions, and fund scope. Any single "the shortfall is $X" claim should name those choices.
- The biennial trap: the audited budget-vs-actual figures are biennium-cumulative (2023-2024). Only even-year ACFRs are decision-grade for "did they overspend"; the next audited update on fund balance and budget-vs-actual is the FY2026 ACFR, expected around mid-2027.
- Bases differ: the audited figures are budgetary basis (not GAAP, not the SAO FIT filed basis); the plan table is the county's financial-plan presentation. None of these should be merged arithmetically with the Open Budget Dashboard's annual budgeted figures either.
- Official path for what this repo cannot validate: the FY2024 ACFR (fund balance detail and other funds) at https://kingcounty.gov/en/dept/executive-services/about-king-county/business-operations/finance-business-operations/financial-management/acfr, the adopted budget book's General Fund Financial Plan (URL above), and the State Auditor's FIT portal at https://portal.sao.wa.gov/FIT/ for filed financial statements.

Trace:

- **Source (lane 1):** `king_county.acfr_budget_vs_actual` (King County ACFR General Fund budgetary comparison, FY2024 ACFR, 2023-2024 biennium, budgetary basis, thousands)
- **Public source:** https://kingcounty.gov/en/dept/executive-services/about-king-county/business-operations/finance-business-operations/financial-management/acfr (ACFR PDF p. 171, sha256 pinned in snapshot)
- **Snapshot file:** `jurisdictions/king_county/data/acfr-budget-vs-actual/summary.json`
- **Values used:** `fund_balance_ending` = 323,349 (thousands); revenues final 2,232,818 / actual 2,354,375; expenditures final 2,520,964 / actual 2,369,490; `net_change_in_fund_balance` = 8,812
- **Check:** snapshot validations all true (variance recomputes, cross-foots, fund balance rolls forward); card check `gf_fund_balance_ending_thousands` = 323349
- **Source (lane 1, context claim):** `king_county.adopted_budget` (adopted 2026-2027 biennial headline $20.16B, context only)
- **Public source:** https://kingcounty.gov/en/dept/council/governance-leadership/county-council/budget-review-2026-27
- **Lane 2 URLs (live official web, listed separately; accessed 2026-07-15):**
  - Adopted budget book PDF (GF Financial Plan pp. 41-42, Rainy Day Reserve line, reserve policy): https://cdn.kingcounty.gov/-/media/king-county/depts/council/budget/2026/2026-2027-adopted-budget-book.pdf?rev=9cbb996d2da046b8a37ff02ff8009e73&hash=A256B6946888EE7A4A6BB3BA3D6A82FA — fetched via `curl -sL <url> -o adopted-budget-book.pdf` then `pdftotext -layout`; downloaded size 8,833,003 bytes matches the source card's recorded `pdf_content_length` exactly (same document version the card observed)
  - Executive 2026-2027 budget page (HB 2015 sales tax $203.5M, services at risk): https://kingcounty.gov/en/dept/executive/governance-leadership/budget-grants/budget/2026-2027-budget — fetched via `curl -sL`
- **Grain:** lane 1: top-line GF measures, biennium; lane 2: GF financial-plan lines by period (2025 est / 2026-27 adopted / 2028-29 and 2030-31 projected)
- **Caveats:** no accepted source validates the Rainy Day Reserve balance, undesignated fund balance splits, countywide total reserves, or any single shortfall figure; lane-2 figures are the county's own estimates/adopted plan/projections, never merged with lane-1 audited numbers; audited figures are budgetary basis and biennium-cumulative; next decision-grade audited update is the FY2026 ACFR (~mid-2027)
