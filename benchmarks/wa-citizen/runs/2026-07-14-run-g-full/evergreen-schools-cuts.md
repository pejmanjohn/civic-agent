---
case: evergreen-schools-cuts
surface: plugin
answer_mode: partial
session: fresh
---

Conclusion:

No - by every accepted revenue measure, Evergreen Public Schools (Evergreen School District, Clark County) is taking in MORE money than it used to, not less. Its General Fund revenue has risen in every filed year on record except an essentially flat 2020-21, reaching an all-time high of $430.2M in school year 2024-25, and per-pupil revenue ($19,221 in 2024-25) is nearly double what it was a decade ago. What HAS changed: enrollment has fallen about 18% since 2014-15 (state funding follows students), and in 2024-25 the district spent $10.0M more from its General Fund than it took in. So the squeeze is real, but it is a students-and-spending story, not a shrinking-revenue story. One important honesty note: I cannot verify the "keeps cutting teachers" premise itself - no accepted source in this repo covers school district staffing or teacher counts - and I name the official path for that below.

Numbers:

Evergreen General Fund revenues and per-pupil revenue (OSPI F-196 filed actuals, nominal dollars):

| School year | GF revenue | GF expenditure | Per-pupil revenue | Per-pupil expenditure |
|-------------|-----------:|---------------:|------------------:|----------------------:|
| 2014-15 | $278.7M | $275.3M | $10,449 | $10,319 |
| 2016-17 | $316.7M | $314.3M | $11,835 | $11,745 |
| 2018-19 | $361.4M | $362.1M | $13,977 | $14,003 |
| 2020-21 | $373.1M | $372.3M | $15,601 | $15,568 |
| 2021-22 | $399.5M | $400.0M | $17,212 | $17,233 |
| 2022-23 | $409.8M | $410.1M | $17,752 | $17,767 |
| 2023-24 | $420.4M | $416.2M | $18,496 | $18,308 |
| 2024-25 | $430.2M | $440.2M | $19,221 | $19,670 |

- 2014-15 to 2024-25 GF revenue: +$151.4M (+54%); per-pupil revenue +84% (both nominal, not inflation-adjusted).
- 2024-25 GF operating gap: expenditures $440,213,648 vs revenues $430,172,643 = spent $10.0M more than it took in. 2024-25 is also the first year since 2018-19 that per-pupil spending exceeded per-pupil revenue by a wide margin.
- Enrollment (P-223 K-12 FTE incl. ALE): 25,985 (2014-15) -> 24,500 (2019-20) -> 21,356 (2024-25 final) -> 20,730 (2025-26 provisional, as of June 2026). That is -4,629 FTE (-17.8%) over the final decade, still falling.
- All-funds filed totals (FIT, OSPI modified accrual - a different filing basis, shown side by side, never merged with the GF series): revenues peaked at $524.9M in school year 2022-23 and were $488.8M in 2024-25 (-6.9% from that peak, roughly flat vs 2023-24's $489.6M); all-funds expenditures rose every year, $362.9M (2019-20) -> $431.1M (2024-25). All-funds totals include capital/bond activity, so the 2022-23 peak-and-fade is not evidence the operating budget shrank.
- Local property tax levies (DOR certified levy amounts due, all three Evergreen #114 lines aggregated: Enrichment + Tech + Bond): $102.0M due 2024 -> $106.6M due 2025 (+4.4%); the Enrichment (operating) line alone rose $45.5M -> $48.3M.

A chart of these trends is available on request.

How to read this:

- "Getting less money" is false in nominal total dollars and false per student. But these are nominal figures - this repo has no accepted inflation source, so I cannot say how the trend looks in real (inflation-adjusted) terms, and labor-heavy school budgets feel inflation acutely. That is a genuine limit, not a footnote.
- Why cuts can coexist with record revenue (context, not asserted causes): Washington's state funding formula is enrollment-driven, so a district losing ~460 students a year loses future funding capacity even while current-year totals still edge up; federal pandemic (ESSER) funds have expired nationally; and 2024-25 shows the district spending past its GF revenue. Any of these can force staffing cuts. Which one drove Evergreen's specific decisions is a school-board-record question, not something these financial tables can prove.
- The teacher-cuts premise: no accepted source here covers school staffing. The official path is OSPI's S-275 personnel reporting (https://ospi.k12.wa.us/safs-data-files) and the district's own budget presentations (https://www.evergreenps.org/). I will not infer teacher counts from dollar tables.
- Two filing bases appear above and must never be arithmetically combined: OSPI F-196 General Fund actuals (the main series) and FIT/SAO all-funds filed totals. Likewise, OSPI's per-pupil figures use the F-196 "Total Full Enrollment" denominator (22,380.11 in 2024-25), NOT the P-223 K-12 FTE (21,356.02) used in the enrollment trend - the two bases differ ~4% and are labeled separately here.
- These are filed actuals, not budgets: they say what the district actually took in and spent, not what it planned or what it will have next year. School year 2025-26 finance data is not filed yet (F-196 for 2025-26 expected ~Dec 2026).

Trace:

- **Source (finance + per-pupil):** `washington.ospi_per_pupil` - OSPI F-196 General Fund revenues/expenditures and per-pupil, SY2014-15 through 2024-25; Evergreen (Clark) is one of the eight validated districts.
- **Source (enrollment):** `washington.ospi_enrollment` - OSPI P-223 K-12 FTE incl. ALE, SY2001-02 through 2024-25 final, 2025-26 provisional labeled "June 2026".
- **Source (all-funds filed totals):** `washington.fit_filed_actuals` - FIT milestone Snapshot 33, school rows OSPI modified accrual, school fiscal years ending Aug 31, 2020-2025.
- **Source (local levies):** `washington.dor_property_tax_levies` - DOR Local Taxing District Levy Detail, tax years due 2024-2025.
- **Public sources:** https://ospi.k12.wa.us/safs-data-files (OSPI SAFS data files); https://portal.sao.wa.gov/FIT/ (State Auditor FIT); https://dor.wa.gov/about/statistics-reports/data-statistics/local-taxing-district-levy-detail (DOR levy detail).
- **Snapshots:** OSPI per-pupil data_through SY2024-25 (observed 2026-07-14; next F-196 edition ~Dec 2026 - within cadence); OSPI enrollment data_through 2026-06-30; FIT `milestone-2025-published-2026-06-30` (Snapshot 33); DOR `levies-due-2025`.
- **Files read:** `jurisdictions/washington/data/ospi-per-pupil/per-pupil.jsonl` (filter `ccddd = "06114"`); `jurisdictions/washington/data/ospi-enrollment/enrollment.jsonl` (filter `ccddd = "06114"`); `jurisdictions/washington/data/fit-filed-actuals/milestone-2025-published-2026-06-30/normalized/school-district-annual-totals.jsonl` (filter `government = "Evergreen School District (Clark County)"`, mcag 1841); `jurisdictions/washington/data/dor-property-tax-levies/levies-due-2025/normalized/levy-detail.jsonl` (filter `district_key = "0604114"`, aggregate the three levy lines by `year_due`).
- **Grain:** district x school year (finance, enrollment, FIT); district x levy line x year due (DOR).
- **Measures:** `gf_revenue`, `gf_expenditure`, `per_pupil_revenue`, `per_pupil_expenditure` (F-196 Total Full Enrollment basis); `k12_fte_incl_ale` (P-223); `total_revenues`, `total_expenditures` (FIT); `district_levy` (DOR).
- **Checks:** FIT snapshot spot checks pass (Seattle SD 2024-25 revenues $1,518,641,110.55 present in the same file); per-pupil snapshot's validated-district list includes Evergreen 06114; Evergreen FIT rows cover all six expected school years 2020-2025 (summary.json row count 12 school rows); DOR district lines aggregate per the levy skill's district_key rule.
- **Caveats:** partial mode - the "cutting teachers" premise is unverifiable here (no staffing/teacher-count source; path: OSPI S-275 personnel data); all dollars nominal, no inflation adjustment available; F-196 GF actuals and FIT all-funds totals are different filing bases, never reconciled arithmetically; per-pupil denominators (F-196 Total Full Enrollment vs P-223 FTE) differ ~4% and are never mixed; 2025-26 enrollment is provisional; filed actuals are not budgets and say nothing about service quality or the wisdom of specific cuts.
