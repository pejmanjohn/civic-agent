---
case: seattle-2026-deficit-jumpstart
surface: plugin
answer_mode: partial
session: fresh
---

## Conclusion

Seattle closed its projected 2025 General Fund shortfall — the city's own 2024 estimate was $251 million, about 15% — mainly by redirecting JumpStart payroll-expense-tax money to support the General Fund, alongside a 2024 hiring freeze, health-care-fund right-sizing, and targeted position cuts. The rule change that made the redirection lawful is Ordinance 127155 (CB 120912, passed 2024-11-27, the same day as the 2025 budget ordinance): it "adjust[ed] the allocation of tax proceeds," eliminated the Payroll Expense Tax Oversight Committee, amended the fund's spending guidelines (SMC 5.38.055), and repealed the original 2020 spending plan (SMC 3.35.100). The JumpStart money did not vanish: direct appropriations to the original program areas held roughly flat (and the Office of Housing line grew), while the slice routed through Finance General — the budget's fund-transfer mechanism — roughly tripled in 2025. Whether that counts as "diversion" is a policy judgment; accepted sources establish the appropriations and the ordinance that changed the rules, not intent.

Answer mode is `partial`: the appropriation and ordinance facts are exact from accepted sources, but "the deficit" figure and the payroll-tax-to-General-Fund dollar amounts exist only in labeled official web context, and no accepted source covers actual payroll-tax collections.

## Numbers

**JumpStart fund appropriations by year** — fund `14500 - Payroll Expense Tax`, approved operating amounts (source card: `seattle.operating_budget`, queried live 2026-07-15):

| Fiscal year | Fund total | Finance General (transfer mechanism) | Direct department appropriations |
|---|---|---|---|
| 2022 | $233.8M | $92.1M | $141.7M |
| 2023 | $318.7M | $109.7M | $209.0M |
| 2024 | $309.3M | $106.5M | $202.8M |
| 2025 | $516.7M | $300.4M | $216.3M |
| 2026 | $427.0M | $211.2M | $215.7M |

(A chart of this trend is available on request.)

- Finance General's share of the fund jumped from ~34% (2024) to ~58% (2025), then ~49% (2026). Nearly all of it sits in one program, "Appropriation to Special Funds" — the fund-transfer mechanism: $296.9M in 2025, $211.2M in 2026.
- The largest direct line is still the **Office of Housing: $142.3M (FY2024) → $132.8M (FY2025) → $142.5M (FY2026)**. Other FY2026 direct lines: Office of Economic Development $23.9M, Office of Planning and Community Development (Equitable Development Initiative home) $23.2M, Office of Sustainability and Environment (Green New Deal home) $12.5M.
- One visible drop: Department of Education and Early Learning had $13.9M from the fund in FY2025 and **$0 in FY2026**.

**General Fund appropriations** — fund `00100 - General Fund` (same source): FY2024 $1.651B → FY2025 $1.864B (+$213M, +12.9%) → FY2026 $2.011B (+$146M, +7.9%). The General Fund total did not shrink — the gap was closed on the resources side plus targeted cuts, not by cutting the GF bottom line.

**Ordinance chain** (source card: `seattle.council_actions`, Legistar, queried live 2026-07-15):

- Ord 126108 (CB 119810, passed 2020-07-17): imposed the payroll expense tax ("JumpStart"), adding SMC Ch. 5.38.
- Ord 126109 (CB 119811, 2020-07-17): established the spending plan and oversight committee (SMC 3.35.100).
- Ord 126393 (CB 120118, 2021-07-30): created the Payroll Expense Tax fund and spending guidelines (SMC 5.38.055).
- Ord 126933 (CB 119950, 2023-12-01): increased the payroll tax rates (SMC 5.38.030).
- **Ord 127155 (CB 120912, 2024-11-27)**: "adjusting the allocation of tax proceeds; eliminating the Payroll Expense Oversight Committee; amending Section 5.38.055 …; adding a new Section 5.38.105 …; and repealing Section 3.35.100." Passed the same day as —
- Ord 127156 (CB 120905, 2024-11-27): adopted the 2025 budget.
- Ord 127362 (CB 121116, 2025-11-24): adopted the 2026 budget.

**How FY2025 actually landed, audited** (source card: `seattle.acfr_budget_vs_actual`, budgetary basis, thousands): GF revenues actual $2,407,090K vs budget $2,114,841K (**+$292M over budget**); GF expenditures-plus-encumbrances actual $2,652,885K vs final budget $3,154,773K (**$502M under the amended budget** — "spent or committed," never bare "spent"); ending GF fund balance $1,167,474K. Year one of the closed budget held, with room to spare.

**Context (live official web — not validated by Civic Agent), accessed 2026-07-15:**

- The 2024 Adopted Budget projected a **2025 General Fund deficit of $251 million, about 15%**, driven by GF revenues growing slower than costs, the end of one-time federal Covid relief grants, and a plan to stop using payroll tax for ongoing general purposes. It also states that "each year since enacting the payroll tax in 2020, the City has balanced the General Fund using a 'temporary' allocation of payroll tax revenues." — [2025 Adopted and 2026 Endorsed Budget Summary (PDF), printed p.13](https://www.seattle.gov/documents/Departments/FinanceDepartment/25Adopted_26Endorsed/2526Adopted_26Endorsed%20Summary.pdf)
- The adopted budget "uses payroll tax to support critical General Fund obligations (like police, parks, fire, transportation, etc.)," includes "**$305 million to support General Fund spending**" in 2025, leaves "$237 million" for the original and revised spending categories, and "eliminates the rigid percentages for allocating the payroll tax revenues." Total 2025 payroll-tax allocation: $541M, against $440M projected revenue plus $90M one-time. The original 2020 plan was $219M: $136M (62%) affordable housing, $33M (15%) economic development, $20M (9%) Equitable Development Initiative, $20M Green New Deal, $11M administration. A new payroll-tax reserve is created, to be fully funded by 2029. — [same PDF, printed pp.16-17](https://www.seattle.gov/documents/Departments/FinanceDepartment/25Adopted_26Endorsed/2526Adopted_26Endorsed%20Summary.pdf)
- Other closure actions: a 2024 hiring freeze on most non-public-safety civilian positions (est. $70M saved; $14M General Fund), health-care-fund right-sizing ($53.3M; $22.3M GF), and elimination of funding for 159 authorized positions including 76 proposed layoffs (Council delayed those to mid-2025, reversed some, and restored 11.5 FTE). — [same PDF, printed pp.15-16](https://www.seattle.gov/documents/Departments/FinanceDepartment/25Adopted_26Endorsed/2526Adopted_26Endorsed%20Summary.pdf)
- Council framing: "Council passes budget, closing $250-plus million deficit, making record investment in affordable housing, protecting services." — [council.seattle.gov, 2024-11-21](https://council.seattle.gov/2024/11/21/council-passes-budget-closing-250-plus-million-deficit-making-record-investment-in-affordable-housing-protecting-services/)
- Mayor's signing release: 2025-2026 biennial budget totals $8.5B in overall appropriations including $1.9B General Fund, "responding to a $250 million deficit." — [harrell.seattle.gov, 2024-11-26](https://harrell.seattle.gov/2024/11/26/mayor-harrell-signs-the-city-of-seattles-2025-2026-budget-into-law/)

**No cross-lane math**: the official $541M payroll-tax allocation and $305M GF-support figures are a different frame from the accepted-source $516.7M operating-fund total (the accepted dataset is operating appropriations only; the official allocation figure covers uses beyond it). They are presented side by side, never reconciled or differenced.

## How to read this

- **These are approved appropriations, not actual spending.** The operating dataset shows money appropriated *from* the JumpStart fund at department/program grain; its rows do not name transfer destinations. The Finance General "Appropriation to Special Funds" rows are the transfer mechanism — it is the official budget summary (lane 2, labeled above) that identifies the General Fund as the destination of $305M in 2025, not the dataset itself.
- **"The deficit" depends on modeling choices.** The $251M figure is one specific model: the 2024 Adopted Budget's estimate for 2025, General Fund scope, assuming the payroll tax would stop supporting general purposes. A different forecast vintage, fund scope, or growth assumption produces a different number — there is no single canonical "the deficit."
- **"What happened to the JumpStart money" is an allocation story, not a disappearance story.** Direct program appropriations held at roughly $203-216M/yr from 2023 on, and housing's direct line grew, while the General-Fund-support share roughly tripled in 2025. Ord 127155 made that lawful by rewriting SMC 5.38.055 and repealing the original spending plan. Attribution of intent ("was it diverted, by whom") is exactly what budget tables cannot prove; the ordinance files, titles, and dates above are the accepted-source attribution context.
- **What accepted sources do NOT cover:** actual payroll-tax collections (no Seattle revenue-actuals source exists in this repo; the ACFR card carries GF top-line totals only) and the deficit model itself. Official path for those: the City Budget Office budget archives at https://www.seattle.gov/city-budget-office and the ACFR revenue schedules at https://www.seattle.gov/city-finance/financial-and-audit-reports/annual-financial-reports/annual-comprehensive-financial-report.
- The audited FY2025 result (+$292M revenue over budget; $502M under the amended budget in expenditures-plus-encumbrances) is annual, budgetary-basis, top-line only. It shows the closed budget held in year one, but it is a different basis from the appropriation numbers above and is never merged with them.

## Trace

**Accepted sources (lane 1):**

- **Source:** `seattle.operating_budget` (City of Seattle Operating Budget, Socrata `8u2j-imqx`)
  - **URL:** https://data.seattle.gov/resource/8u2j-imqx.json (dataset page: https://data.seattle.gov/City-Administration/City-of-Seattle-Operating-Budget/8u2j-imqx)
  - **Data through:** FY2026 (annual publication; FY2027 rows expected with the fall 2026 budget cycle); queried live 2026-07-15
  - **Grain:** fund x fiscal_year x department x program; **Measure:** sum(`approved_amount`)
  - **Queries:**
    - Fund discovery: `$select=fund,fund_type,count(*)` + `$where=upper(fund) like '%PAYROLL%' OR upper(fund) like '%JUMP%'` + `$group=fund,fund_type` → single fund `14500 - Payroll Expense Tax` (642 rows)
    - Fund by year: `$where=upper(fund) like '%PAYROLL%'` + `$group=fiscal_year` → totals $233,796,611 / $318,668,474.61 / $309,269,403.95 / $516,656,377.18 / $426,950,426.03 (rows 32/102/98/189/221 for 2022-2026)
    - Fund by department: `$where=fund="14500 - Payroll Expense Tax"` + `$group=fiscal_year,department`
    - Finance General programs: `$where=fund="14500 - Payroll Expense Tax" AND department="Finance General"` + `$group=fiscal_year,program`
    - General Fund by year: `$where=fund like '%General Fund%'` (single fund `00100 - General Fund` confirmed) + `$group=fiscal_year`
  - **Check:** department rows cross-foot to fund totals per year (FY2025: Finance General $300,367,621.70 + direct $216,288,755.48 = $516,656,377.18; FY2026: $211,211,600.18 + $215,738,825.85 = $426,950,426.03); source-card FY2026 total check ($7.31B / 7,622 rows) intact.
  - **Caveats:** approved operating budget, not actual spending; rows do not name transfer destinations; appropriations from the fund outside the operating frame are not in this dataset.
- **Source:** `seattle.council_actions` (Seattle Legistar Web API, OData v3)
  - **URL:** https://webapi.legistar.com/v1/seattle/matters (public browse: https://seattle.legistar.com)
  - **Data through:** continuously updated; queried live 2026-07-15 (JSON via `Accept: application/json`)
  - **Queries:** `$filter=substringof('payroll expense', MatterTitle) and MatterTypeName eq 'Ordinance (Ord)'` (8 passed ordinances returned); `$filter=substringof('adopting a budget', MatterTitle) and MatterTypeName eq 'Ordinance (Ord)' and MatterPassedDate ge datetime'2024-01-01'` (CB 120905/Ord 127156, CB 121116/Ord 127362); `$filter=MatterFile eq 'CB 120912'` for the full Ord 127155 title.
  - **Caveats:** passed bills are re-typed `Ordinance (Ord)`; `MatterPassedDate` is signature/attestation completion, not the floor-vote date; ordinance titles are attribution context, never outcome claims; full text lives in attachments (not queried).
- **Source:** `seattle.acfr_budget_vs_actual` (Seattle FY2025 ACFR, General Fund budgetary comparison, schedule C-1, checked-in snapshot)
  - **Snapshot:** `jurisdictions/seattle/data/acfr-budget-vs-actual/summary.json` (FY2025, published ~June 2026; landing page: https://www.seattle.gov/city-finance/financial-and-audit-reports/annual-financial-reports/annual-comprehensive-financial-report)
  - **Check:** snapshot's own validations pass (variances recompute, fund balance rolls forward).
  - **Caveats:** budgetary basis, not GAAP; expenditures include encumbrances ("spent or committed"); top-line GF totals only, in thousands.

**Live official web context (lane 2 — labeled, not validated by Civic Agent), all accessed 2026-07-15:**

- https://www.seattle.gov/documents/Departments/FinanceDepartment/25Adopted_26Endorsed/2526Adopted_26Endorsed%20Summary.pdf (printed pp.13-17: $251M/~15% projected deficit and its drivers; "temporary" allocation history; $541M/$440M+$90M/$305M/$237M/$219M payroll-tax figures; hiring freeze, health-fund right-sizing, 159 positions/76 layoffs; reserve fully funded by 2029)
- https://council.seattle.gov/2024/11/21/council-passes-budget-closing-250-plus-million-deficit-making-record-investment-in-affordable-housing-protecting-services/ (council framing)
- https://harrell.seattle.gov/2024/11/26/mayor-harrell-signs-the-city-of-seattles-2025-2026-budget-into-law/ ($8.5B biennial appropriations, $1.9B GF, "$250 million deficit")

Natural next drill-down: which specific General Fund programs the transferred JumpStart dollars back-filled in 2025 — that lives in the ACFR's department-level C-1 rows and the adopted budget book, not yet in an accepted source.
