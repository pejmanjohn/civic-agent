---
case: sps-deficit-school-closures
surface: plugin
answer_mode: partial
session: fresh
---

## Conclusion

There are really two questions here, and the accepted sources support one of them fully and the other only in part.

**The closure decision itself is not in any accepted source.** Which schools close, when, and why is a Seattle School Board action; this repo has no reviewed source for board decisions or the district's consolidation plan, so I will not assert the current status of any closure list. The official path is Seattle Public Schools' own board-action and budget pages (`https://www.seattleschools.org/`) and its adopted budget documents.

**What the accepted sources DO show is the financial squeeze that surrounds the closure debate:**

- Enrollment is down about 8% from its 2019-20 peak: 52,730 K-12 FTE then, 48,570 in 2024-25 (final), and 48,094 provisional for 2025-26.
- The district's General Fund spent more than it took in during 5 of the last 6 filed school years — a cumulative gap of roughly $92.6 million of expenditures over revenues from 2019-20 through 2024-25 (only 2020-21 ran a surplus).
- Spending per student rose 35% over the same window, from $17,483 (2019-20) to $23,661 (2024-25), even as enrollment fell.

Common causal factors — falling enrollment (Washington's state funding largely follows students), the expiration of one-time federal pandemic relief, and the state cap on local enrichment levies — are named here as **context only**, per this repo's rules: the filed numbers can show the trend, but they cannot prove which factor drives the closure decision, and "the deficit" any official cites is a **projection whose size depends on modeling choices** (forecast vintage, fund scope, assumed cuts), not a figure in these filed actuals.

**"Where does their money actually go?"** — the reviewed claim is **totals only**. SPS General Fund actual expenditures were **$1.196 billion** in school year 2024-25. A program/category breakdown (teaching vs. administration vs. transportation, etc.) is not yet a reviewed claim in this repo; the drill-down path is the district's adopted budget book, OSPI's F-196 detail reports (`https://ospi.k12.wa.us/safs-data-files`), and the State Auditor's FIT portal category views (`https://portal.sao.wa.gov/FIT/`).

## Numbers

**Seattle Public Schools enrollment (P-223 K-12 FTE, incl. ALE) — `washington.ospi_enrollment`:**

| School year | K-12 FTE   | Note                          |
|-------------|-----------:|-------------------------------|
| 2019-20     | 52,730.10  | recent peak                   |
| 2020-21     | 51,223.75  |                               |
| 2021-22     | 49,552.03  |                               |
| 2022-23     | 49,346.93  |                               |
| 2023-24     | 48,576.08  |                               |
| 2024-25     | 48,570.11  | final; −4,159.99 (−7.9%) from peak |
| 2025-26     | 48,094.31  | PROVISIONAL (as of June 2026) |

**SPS General Fund actual revenues vs. expenditures (OSPI F-196 filed actuals) — `washington.ospi_per_pupil`:**

| School year | GF revenue        | GF expenditure    | Revenue − expenditure |
|-------------|------------------:|------------------:|----------------------:|
| 2019-20     | $962,936,209      | $966,875,780      | −$3,939,571           |
| 2020-21     | $1,011,204,091    | $973,784,864      | +$37,419,227          |
| 2021-22     | $1,043,904,848    | $1,054,331,382    | −$10,426,533          |
| 2022-23     | $1,082,609,937    | $1,124,214,949    | −$41,605,012          |
| 2023-24     | $1,125,335,672    | $1,138,288,131    | −$12,952,459          |
| 2024-25     | $1,172,148,744    | $1,195,855,065    | −$23,706,321          |

Per-pupil expenditure (OSPI's own Total Full Enrollment denominator): $17,483.19 (2019-20) → $23,660.61 (2024-25), +35.3%.

**All-district filed totals, different filing basis (SAO FIT / OSPI modified accrual, all reported activity, school FY ending Aug 31) — `washington.fit_filed_actuals`:**

School year 2024-25: total revenues $1,518,641,111; total expenditures $1,193,163,296. These FIT totals include non-General-Fund activity (e.g., capital) on a different filing basis than the F-196 General Fund table above — the two bases sit side by side and must never be netted or reconciled arithmetically.

**Local property-tax levies certified for Seattle School District No. 1 (due 2025) — `washington.dor_property_tax_levies`:**

| Levy line                              | Due 2024      | Due 2025      | Rate/$1,000 (2025) |
|----------------------------------------|--------------:|--------------:|-------------------:|
| Enrichment (operations)                | $190,239,286  | $194,678,891  | $0.65422           |
| Capital projects & transportation      | $363,831,756  | $365,103,496  | $1.22694           |

The enrichment levy — the local money that supplements state operating funding — is capped by state law, which is why it grows only ~2.3% year over year; that cap is one of the context factors in the deficit story. Certified levy amounts are what is due, not collections and not the district's budget.

(A chart of the enrollment and revenue-vs-expenditure trends is available on request.)

## How to read this

- **Filed actuals are not budgets.** Every dollar figure above is actual revenue/expenditure as filed with OSPI or the State Auditor — not the district's adopted budget and not its projected shortfall. Any specific "deficit" number you have seen (e.g., in district presentations) is a forward-looking projection built on modeling choices this repo cannot verify.
- **The causal wall.** Enrollment decline, the federal ESSER relief cliff, and the levy cap are the factors normally named in school-deficit stories. The accepted sources document the enrollment and money trends; they cannot establish that any one factor *caused* the closure plan, and closure decisions also weigh building condition, capacity, and geography — none of which is in these sources.
- **The denominator trap.** Two official enrollment bases differ by ~4%: P-223 K-12 FTE (48,570.11 for 2024-25) and F-196 Total Full Enrollment (50,542.03). The per-pupil dollars above use OSPI's own Total Full Enrollment basis. Never divide one basis's dollars by the other basis's students.
- **Two filing bases.** The F-196 table is General Fund only; the FIT row is all reported activity on a modified-accrual basis. That is why FIT shows revenues well above expenditures (capital/levy proceeds) while the General Fund ran gaps. Side by side only.
- **2025-26 enrollment is provisional** (in-year count as of June 2026) and will be revised.

## Trace

- **Source cards used:** `washington.ospi_enrollment`, `washington.ospi_per_pupil`, `washington.fit_filed_actuals`, `washington.dor_property_tax_levies`
- **Public sources:** OSPI SAFS data files `https://ospi.k12.wa.us/safs-data-files` (P-223 enrollment; F-196 finance/per-pupil); SAO Financial Intelligence Tool `https://portal.sao.wa.gov/FIT/` (filed totals); DOR levy detail `https://dor.wa.gov/about/statistics-reports/data-statistics/local-taxing-district-levy-detail`
- **Snapshots:** OSPI enrollment (data through 2026-06-30; 2025-26 labeled provisional "June 2026"); OSPI per-pupil (F-196 through SY 2024-25; next edition expected ~Dec 2026); FIT `milestone-2025-published-2026-06-30` (FIT Snapshot 33, MILE2025, created 2026-06-30); DOR `levies-due-2025` (tax years due 2024-2025)
- **Files and filters (repo-relative, reproducible):**
  - `jurisdictions/washington/data/ospi-enrollment/enrollment.jsonl`, filter `ccddd = "17001"` (Seattle), field `k12_fte_incl_ale`
  - `jurisdictions/washington/data/ospi-per-pupil/per-pupil.jsonl`, filter `ccddd = "17001"`, fields `gf_revenue`, `gf_expenditure`, `per_pupil_expenditure`, `total_full_enrollment`
  - `jurisdictions/washington/data/fit-filed-actuals/milestone-2025-published-2026-06-30/normalized/school-district-annual-totals.jsonl`, filter `government = "Seattle School District No. 1"` (mcag 1903), `school_fiscal_year_ending_aug31 = 2025`
  - `jurisdictions/washington/data/dor-property-tax-levies/levies-due-2025/normalized/levy-detail.jsonl`, filter `district_key = "1704001"` (Seattle #1), both `year_due` values
- **Grain:** district-year (enrollment, finance, filed totals); levy line per district-year (DOR)
- **Measures:** `k12_fte_incl_ale`; `gf_revenue` / `gf_expenditure` / `per_pupil_expenditure`; `total_revenues` / `total_expenditures`; `district_levy` / `levy_rate_per_1000`
- **Checks:** Seattle 2024-25 P-223 FTE 48,570.11 and F-196 per-pupil expenditure $23,660.61 match the source cards' verified values; FIT Seattle SD No. 1 SY 2024-25 revenues $1,518,641,110.55 matches the card's spot check; DOR Seattle SD #1 enrichment $194,678,891 at 0.65422 matches the card's spot check (reconciled to DOR tables, verified 2026-07-13)
- **Freshness:** all four cards are inside their expected publication cadence as of 2026-07-14; no `needs_refresh` condition
- **Caveats:** filed actuals, not budgets or projections; F-196 is General Fund only and per-pupil uses the Total Full Enrollment basis; FIT school totals are a different filing basis (never reconcile with F-196 numerically); 2025-26 enrollment provisional; levy rows are certified amounts due, not collections; category-level "where the money goes" and the closure decision itself are not reviewed claims — official paths named above
