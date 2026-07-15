---
case: sps-per-pupil-vs-eastside
surface: plugin
answer_mode: exact
session: fresh
---

## Conclusion

Yes — and it isn't close, and it isn't new. On OSPI's own per-pupil figures (F-196 General Fund actuals), Seattle Public Schools spent **$23,660.61 per student in school year 2024-25**, about **9% more than Bellevue ($21,631.67)** and about **26% more than Lake Washington ($18,776.46)**. Seattle has been above both districts in every year of the covered data (SY2014-15 through 2024-25), and all three sit above or near the statewide figure of $19,371.31.

## Numbers

Per-pupil General Fund expenditure, SY2024-25 (latest filed year):

| District | Per-pupil expenditure | Enrollment (Total Full Enrollment) | GF expenditure |
|---|---:|---:|---:|
| Seattle (17001) | $23,660.61 | 50,542.03 | $1,195,855,065 |
| Bellevue (17405) | $21,631.67 | 19,702.30 | $426,193,674 |
| Lake Washington (17414) | $18,776.46 | 30,941.37 | $580,969,464 |
| Statewide (all districts) | $19,371.31 | 1,088,261.99 | $21,081,063,858 |

The gaps: Seattle spends **$2,028.94 more per student than Bellevue (+9.4%)** and **$4,884.15 more than Lake Washington (+26.0%)**.

Ten-year trend (per-pupil GF expenditure, same source and denominator basis):

| School year | Seattle | Bellevue | Lake Washington | Statewide |
|---|---:|---:|---:|---:|
| 2014-15 | $12,665 | $11,916 | $9,952 | $10,747 |
| 2015-16 | $13,690 | $12,647 | $10,475 | $11,450 |
| 2016-17 | $13,895 | $12,891 | $10,583 | $11,898 |
| 2017-18 | $14,951 | $13,657 | $11,728 | $12,835 |
| 2018-19 | $16,753 | $15,668 | $13,211 | $14,239 |
| 2019-20 | $17,483 | $16,647 | $13,533 | $14,660 |
| 2020-21 | $18,387 | $17,215 | $14,934 | $15,719 |
| 2021-22 | $20,662 | $18,489 | $16,328 | $17,214 |
| 2022-23 | $22,114 | $20,626 | $17,233 | $18,313 |
| 2023-24 | $22,564 | $20,765 | $17,600 | $18,681 |
| 2024-25 | $23,661 | $21,632 | $18,776 | $19,371 |

The ordering Seattle > Bellevue > Lake Washington holds in all eleven years. A chart of this trend is available on request.

## How to read this

- **These are filed actuals, not budgets.** F-196 is what districts actually spent from their General Fund, as filed with OSPI — not adopted budget authority.
- **General Fund only.** Capital projects, debt service, and ASB funds are excluded. A district running a big construction bond (Lake Washington has grown fast) can spend heavily outside this measure.
- **The denominator matters.** These per-pupil figures use OSPI's own basis: F-196 Total Full Enrollment (Seattle 2024-25: 50,542.03 students). That basis runs ~4% larger than the P-223 K-12 FTE count (48,570.11), so per-pupil numbers you see elsewhere on an FTE basis will look a few percent higher. Both are official; they just can't be mixed. Every number in this answer uses the same basis, so the comparison is apples-to-apples.
- **Higher spending is not a quality or efficiency verdict.** Per-pupil cost reflects staffing mix, special education and multilingual-learner shares, local levy capacity, regionalization factors in the state funding formula, and scale — this data says who spends more, not who gets more for it.
- For the staff room: the one-liner is "Seattle spends about $23,700 per student, Bellevue about $21,600, Lake Washington about $18,800 — OSPI's own numbers for 2024-25."

## Trace

- **Source:** `washington.ospi_per_pupil` — OSPI F-196 school district General Fund actuals and per-pupil finance (10-year file)
- **Public source:** https://ospi.k12.wa.us/safs-data-files (OSPI SAFS data files; financial reporting summary: https://ospi.k12.wa.us/policy-funding/school-apportionment/financial-reporting-summary)
- **Snapshot:** `jurisdictions/washington/data/ospi-per-pupil/per-pupil.jsonl`, extracted 2026-07-14 from the sha256-pinned OSPI 10-year F-196 file
- **Data-through:** SY2024-25 (school fiscal year ending 2025-08-31) — latest available; OSPI posts each year's F-196 file ~Dec (3-4 months after year end), so the SY2025-26 edition is expected ~Dec 2026
- **Grain:** district (ccddd) x school_year
- **Measure:** `per_pupil_expenditure` (with `gf_expenditure` and `total_full_enrollment` shown for context)
- **Filters/query logic:** read per-pupil.jsonl; filter `ccddd IN ("17001" Seattle, "17405" Bellevue, "17414" Lake Washington, "OSPI" statewide sentinel)`; all school years; 48 rows returned
- **Check:** matches source-card validation values exactly — Seattle 2024-25 per-pupil expenditure 23,660.61; Seattle 2023-24 22,563.84; Bellevue 2024-25 21,631.67; statewide 2024-25 enrollment 1,088,261.99; statewide-equals-district-sum reconciliation (worst relative diff 1.1e-14); OSPI cached per-pupil cell recomputed to <$0.01
- **Caveats:** F-196 filed actuals (General Fund only) — not budget authority and not the SAO Schedule 01 basis behind `washington.fit_filed_actuals`; per-pupil denominator is F-196 Total Full Enrollment (NOT P-223 K-12 FTE, which runs ~4% smaller); statewide rows carry `ccddd=OSPI` and were kept separate from district rows; spending levels do not measure educational quality or efficiency
