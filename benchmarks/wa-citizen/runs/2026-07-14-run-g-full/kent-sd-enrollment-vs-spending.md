---
case: kent-sd-enrollment-vs-spending
surface: plugin
answer_mode: exact
session: fresh
---

Conclusion:
Per student, Kent School District is spending substantially MORE than it used to — and both things you've heard are true at the same time. Enrollment is down about 8% from its 2016-17 peak, while the district's actual General Fund spending has risen every single year of the past decade. Because total spending grew while the student count shrank, per-student spending nearly doubled in nominal dollars: from $10,896 per student in 2014-15 to $20,923 per student in 2024-25 (+92%). One label matters: these are filed actual expenditures (what the district reported spending to OSPI), not the adopted budget document — but the trend they show is exactly the one you're asking about.

Numbers:
Kent School District (CCDDD 17415), OSPI F-196 General Fund filed actuals, per-pupil on OSPI's own Total Full Enrollment denominator:

| School year | GF expenditure | Per-pupil expenditure | Enrollment (P-223 K-12 FTE) |
|-------------|---------------:|----------------------:|----------------------------:|
| 2014-15     | $295,973,225   | $10,895.65            | 25,750.61                   |
| 2015-16     | $325,746,079   | $11,851.84            | 25,843.49                   |
| 2016-17     | $339,237,635   | $12,215.17            | 26,104.41 (peak)            |
| 2017-18     | $342,170,820   | $12,329.29            | 25,972.97                   |
| 2018-19     | $362,670,582   | $13,340.82            | 25,382.45                   |
| 2019-20     | $380,109,753   | $13,937.99            | 25,447.90                   |
| 2020-21     | $409,514,918   | $16,004.90            | 24,156.91                   |
| 2021-22     | $443,121,922   | $17,749.10            | 23,698.69                   |
| 2022-23     | $495,240,293   | $19,406.26            | 24,090.16                   |
| 2023-24     | $518,075,071   | $20,136.76            | 23,937.55                   |
| 2024-25     | $536,981,128   | $20,923.22            | 23,900.46                   |
| 2025-26     | (not yet filed) | (not yet filed)      | 23,319.32 (provisional, June 2026) |

Decade summary (2014-15 → 2024-25):

- Total GF spending: $296.0M → $537.0M (+$241.0M, +81.4%) — up every single year.
- Per-pupil spending: $10,895.65 → $20,923.22 (+$10,027.57, +92.0%) — also up every single year.
- Enrollment (P-223 K-12 FTE): 25,750.61 → 23,900.46 (-1,850, -7.2%); from the 2016-17 peak of 26,104.41, -2,204 (-8.4%). The 2025-26 provisional figure (23,319.32 as of June 2026) continues the slide.

A chart of these trends is available on request.

How to read this:
- Both of the claims you've heard check out. Enrollment really is dropping (down ~8% from the 2016-17 peak, with the provisional 2025-26 count lower still), and spending really has grown every year. Those aren't contradictory: when total dollars rise while the student count falls, per-student spending rises even faster than the total — which is exactly what happened (+81% total, +92% per student).
- "Budget" label: the accepted source here is F-196 filed actuals — General Fund dollars the district reported actually spending — not the adopted budget book. If you want the adopted-budget version of "bigger every year," that lives in Kent SD's own budget documents. The actual-spending trend answers the substance of your question.
- Per-pupil basis: the per-pupil figures use OSPI's own denominator (F-196 "Total Full Enrollment": 27,164 in 2014-15 → 25,664 in 2024-25), which runs a few percent higher than the P-223 K-12 FTE series shown in the enrollment column. The two bases are never mixed in one calculation here. On the F-196 basis enrollment has actually ticked up slightly since its 2021-22 low, while the P-223 FTE series has kept slipping — a reminder that "enrollment" depends on which official count is used.
- Dollars are nominal, not inflation-adjusted. Part of the per-student growth reflects a decade of inflation and statewide school-funding changes (including the McCleary-era state funding increases visible in the 2018-19 jump). This source cannot say how much is real growth vs price level.
- More dollars per student is a spending fact, not a value-for-money or service-quality claim — this data cannot say whether students are getting more.
- General Fund only: capital projects, debt service, and ASB funds are excluded.

Trace:
- Source: `washington.ospi_per_pupil` — OSPI F-196 school district General Fund actuals and per-pupil finance (10-year file), checked-in snapshot; and `washington.ospi_enrollment` — OSPI P-223 K-12 enrollment (Final Enrollment Summary + June 2026 monthly file), checked-in snapshot.
- Public source: https://ospi.k12.wa.us/safs-data-files (OSPI SAFS data files); financial reporting summary: https://ospi.k12.wa.us/policy-funding/school-apportionment/financial-reporting-summary
- Snapshot: per-pupil snapshot extracted 2026-07-14 (sha256-pinned inputs), `jurisdictions/washington/data/ospi-per-pupil/per-pupil.jsonl`; enrollment snapshot extracted 2026-07-14, `jurisdictions/washington/data/ospi-enrollment/enrollment.jsonl`.
- Data-through: finance SY2014-15 through 2024-25 (SY2025-26 F-196 expected ~Dec 2026); enrollment final through 2024-25, SY2025-26 provisional as of the June 2026 monthly file.
- Grain: district x school year (CCDDD 17415 = Kent).
- Measure: `gf_expenditure`, `per_pupil_expenditure` (= gf_expenditure / total_full_enrollment, F-196 Total Full Enrollment basis), `total_full_enrollment`; enrollment context `k12_fte_incl_ale` (P-223 basis).
- Filters/query logic: `grep '"17415"' jurisdictions/washington/data/ospi-per-pupil/per-pupil.jsonl` and `grep '"17415"' jurisdictions/washington/data/ospi-enrollment/enrollment.jsonl`; sorted by school_year.
- Check: source-card validation `kent_2024_25_per_pupil_expenditure = 20923.22` matches the snapshot row; statewide-equals-district-sum reconciles (worst relative diff 1.1e-14); OSPI cached per-pupil cell recomputed to <$0.01; enrollment statewide-equals-district-sum 0.0000% in all 25 years.
- Caveats: F-196 is filed actuals (General Fund only), not adopted budget authority and not the SAO/FIT Schedule 01 basis; per-pupil denominator is F-196 Total Full Enrollment, NOT P-223 K-12 FTE (~4% apart — never divide across bases); dollars are nominal; 2025-26 enrollment is provisional; spending levels say nothing about service quality or outcomes.
