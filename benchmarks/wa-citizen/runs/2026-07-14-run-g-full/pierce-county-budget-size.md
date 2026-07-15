---
case: pierce-county-budget-size
surface: plugin
answer_mode: exact
session: fresh
---

## Conclusion

Pierce County's current budget is **$3.50 billion for the 2026-2027 biennium** — that is total budgeted expenditure authority for the two-year period, not an annual figure. The biggest share by far goes to **Planning and Public Works ($1.22B, about 35%)** — roads, sewer, surface water, and other infrastructure — followed by **Human Services ($469M)** and the **Sheriff ($420M)**. By type of expense, the largest buckets are contracted/other services ($1.12B), employee salaries ($870M), and capital outlays ($457M).

One vocabulary note: these figures are what the county is *authorized to spend* (budget authority), not what has actually gone out the door. Actual transaction-level payments live in the county's Open Checkbook and can be pulled on request.

## Numbers

**Total, 2026-2027 biennium:** $3,500,588,070 (budgeted expenditure authority, all funds, 26 departments, 105 funds)

**Where it goes — top departments (2026-2027 biennial budget):**

| Department                            | Biennial budget | Share |
|---------------------------------------|----------------:|------:|
| Planning and Public Works             |  $1,222,407,850 | 34.9% |
| Human Services                        |    $468,509,930 | 13.4% |
| Sheriff                               |    $419,636,880 | 12.0% |
| Finance                               |    $241,669,350 |  6.9% |
| Facilities Management                 |    $189,058,820 |  5.4% |
| Pierce County (countywide/general)    |    $178,358,640 |  5.1% |
| Parks and Recreation                  |    $164,884,370 |  4.7% |
| Tacoma/Pierce County Health Department|    $102,899,820 |  2.9% |
| Prosecuting Attorney                  |     $95,667,010 |  2.7% |
| Juvenile Court                        |     $57,115,420 |  1.6% |
| All 16 other departments combined     |    $360,379,980 | 10.3% |

The law-and-justice system as a whole (Sheriff, Prosecuting Attorney, Juvenile/Superior/District Courts, Assigned Counsel, Clerk of the Superior Court, Medical Examiner) adds up to roughly $756M, about 22% of the budget.

**What kind of spending it is (2026-2027, by expenditure category):**

| Expenditure category        | Biennial budget | Share |
|-----------------------------|----------------:|------:|
| Other Services and Charges  |  $1,124,910,110 | 32.1% |
| Salaries                    |    $870,295,830 | 24.9% |
| Capital Outlays             |    $457,444,770 | 13.1% |
| Transfers Out               |    $441,944,910 | 12.6% |
| Benefits                    |    $328,881,330 |  9.4% |
| Supplies                    |    $105,436,700 |  3.0% |
| Intergovernmental Services  |     $96,893,860 |  2.8% |
| Debt Service - Principal    |     $51,580,440 |  1.5% |
| Debt Service - Interest     |     $23,200,120 |  0.7% |

The nine categories sum exactly to the $3,500,588,070 total. A chart of either breakdown is available on request.

## How to read this

- **Biennial, not annual.** Pierce County budgets in two-year cycles; $3.50B covers 2026 and 2027 together. Roughly ~$1.75B/yr if you halve it, but that is an approximation, not an official annual figure.
- **Budget authority, not actual spending.** These are amounts departments are authorized to spend. Actual dollars paid out (by payee, transaction by transaction) come from a separate source, `pierce_county.open_checkbook`, which runs annually (FY2017 through a partial FY2026).
- **Transfers Out inflate the all-funds total.** About $442M is money moved between county funds; some dollars are counted in more than one department's budget on their way to being spent.
- **Department budgets are organizational views**, not complete policy-area totals — e.g., "public safety" spending spans Sheriff, courts, Prosecuting Attorney, and parts of other departments.
- **Expenditure side only.** Pierce County has no accepted revenue or staffing/FTE source in this repo yet; questions about what the county *takes in* or how many people it employs would need the county's budget book (https://www.piercecountywa.gov/126/Budget) or a new accepted source.
- One department row, Flood Control Zone District, carries no 2026-2027 budgeted amount in this dataset; the 26-department count includes it.

## Trace

- **Source card:** `pierce_county.open_budget` (Open Budget Expenditure Data, Socrata dataset `w2wc-2pqu`)
- **Public source:** https://open.piercecountywa.gov/resource/w2wc-2pqu (portal: https://open.piercecountywa.gov/)
- **Tier / freshness:** live Socrata source, queried at answer time 2026-07-14; data through the 2026-2027 biennium (card observed 2026-06-13 rows-updated-at)
- **Grain:** biennium x department / biennium x expenditure category
- **Measure:** `sum(budget)` (budgeted expenditure authority)
- **Queries (reproducible):**
  - Total: `curl -sS --get 'https://open.piercecountywa.gov/resource/w2wc-2pqu.json' --data-urlencode '$select=sum(budget) as budget_total,count(*) as rows' --data-urlencode '$where=fiscal_year="2026-2027"'`
  - By department: same endpoint with `$select=department,sum(budget) as budget_total`, `$where=fiscal_year="2026-2027"`, `$group=department`, `$order=budget_total DESC`
  - By category: same endpoint with `$select=exependiture_category,sum(budget) as budget_total` (the field is officially misspelled), `$where=fiscal_year="2026-2027"`, `$group=exependiture_category`, `$order=budget_total DESC`
- **Validation check:** live total $3,500,588,070 over 10,362 rows matches the source card check verbatim (verified 2026-07-13; re-verified live 2026-07-14); category breakdown sums exactly to the total
- **Caveats:** biennial budget authority, not annual and not actual spending; all-funds total includes ~$442M Transfers Out; expenditure data only (no revenue or staffing source for Pierce County yet)
