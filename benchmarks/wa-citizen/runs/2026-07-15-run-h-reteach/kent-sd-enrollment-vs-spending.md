---
case: kent-sd-enrollment-vs-spending
surface: plugin
answer_mode: exact
session: fresh
---

Conclusion:
Per student, Kent School District is spending substantially MORE than it used to — and both halves of your observation are correct. Enrollment really is falling: Kent's K-12 FTE peaked at 26,104 in 2016-17 and was 23,900 in 2024-25 (-8.4%), with the provisional 2025-26 count (as of June 2026) down another 2.4% to 23,319. Meanwhile the district's actual General Fund spending rose every single year on record, from $296.0 million in 2014-15 to $537.0 million in 2024-25 (+81.4%). Because spending grew while the student count shrank, per-pupil spending nearly doubled: $10,895.65 per student in 2014-15 to $20,923.22 in 2024-25 (+92.0%), on OSPI's own enrollment denominator. Even over just the last five years (2019-20 to 2024-25), per-pupil spending rose 50.1%. One label matters: these are filed actual expenditures, not the adopted budget — but the actuals rose in every year of the covered window, so the "bigger every year" impression holds on that basis too.

Numbers:
Kent School District (CCDDD 17415), OSPI F-196 General Fund actuals and per-pupil figures (per-pupil denominator = F-196 Total Full Enrollment, the basis OSPI itself publishes):

| School year | GF actual spending | Enrollment (F-196 TFE) | Per-pupil spending |
|-------------|-------------------:|-----------------------:|-------------------:|
| 2014-15     | $295,973,225       | 27,164.34              | $10,895.65         |
| 2015-16     | $325,746,079       | 27,484.86              | $11,851.84         |
| 2016-17     | $339,237,635       | 27,771.82              | $12,215.17         |
| 2017-18     | $342,170,820       | 27,752.68              | $12,329.29         |
| 2018-19     | $362,670,582       | 27,185.03              | $13,340.82         |
| 2019-20     | $380,109,753       | 27,271.49              | $13,937.99         |
| 2020-21     | $409,514,918       | 25,586.85              | $16,004.90         |
| 2021-22     | $443,121,922       | 24,965.88              | $17,749.10         |
| 2022-23     | $495,240,293       | 25,519.61              | $19,406.26         |
| 2023-24     | $518,075,071       | 25,727.83              | $20,136.76         |
| 2024-25     | $536,981,128       | 25,664.36              | $20,923.22         |

Decade change (2014-15 → 2024-25): spending +$241.0M (+81.4%); enrollment -1,500 students (-5.5%); per-pupil +$10,027.57 (+92.0%).

Enrollment trend on the P-223 K-12 FTE basis (the series districts usually cite when they say "enrollment is dropping"): peak 26,104.41 in 2016-17 → 23,900.46 in 2024-25 final (-8.4%) → 23,319.32 provisional for 2025-26 as of the June 2026 monthly file (a further -2.4%). A chart of these series is available on request.

How to read this:
- "Spending" here means filed actual General Fund expenditures (OSPI F-196), not the adopted budget. F-196 excludes capital projects, debt service, and ASB funds. That said, the direction of your question is answered cleanly: actual GF spending rose in all ten year-over-year steps covered, and per-pupil spending rose every year too.
- Two official enrollment bases exist and differ by roughly 4-7%: P-223 K-12 FTE (Kent 2024-25: 23,900.46) and F-196 Total Full Enrollment (Kent 2024-25: 25,664.36). The per-pupil dollars above use Total Full Enrollment because that is OSPI's own denominator; the enrollment-decline trend is shown on both bases, and the two are never mixed in one calculation here.
- Both trends are real and not contradictory: a district's costs (staff, salaries, special education, buildings) do not fall automatically when enrollment falls, and most Washington funding streams grew sharply after the 2018-19 McCleary changes and pandemic-era federal aid. Those are context, not causes this source can prove.
- These are nominal dollars, not inflation-adjusted. No accepted inflation source exists in this repo, so no real-dollar claim is made — though a +92% per-pupil rise over ten years far exceeds general price growth over the same period.
- 2025-26 enrollment is provisional (monthly file, overwritten in place); 2025-26 finance data does not exist yet — OSPI posts F-196 actuals around December following the August 31 school-year end.

Trace:
- Source: `washington.ospi_per_pupil` (OSPI F-196 General Fund actuals + per-pupil, 10-year file) and `washington.ospi_enrollment` (OSPI P-223 K-12 FTE incl ALE)
- Public source: https://ospi.k12.wa.us/safs-data-files (OSPI SAFS data files); financial reporting context: https://ospi.k12.wa.us/policy-funding/school-apportionment/financial-reporting-summary
- Snapshot: `jurisdictions/washington/data/ospi-per-pupil/per-pupil.jsonl` (finance SY2014-15 through 2024-25, extracted 2026-07-14, sha256-pinned) and `jurisdictions/washington/data/ospi-enrollment/enrollment.jsonl` (SY2001-02 through 2024-25 final + 2025-26 provisional "June 2026")
- Data-through: F-196 finance through school year 2024-25 (ended 2025-08-31; next edition expected ~Dec 2026 — within the annual cadence window); P-223 enrollment through 2026-06-30 (2025-26 provisional)
- Grain: district (ccddd) x school year
- Measure: `gf_expenditure`, `per_pupil_expenditure`, `total_full_enrollment` (F-196); `k12_fte_incl_ale` (P-223)
- Filters/query logic: `grep '"17415"' jurisdictions/washington/data/ospi-per-pupil/per-pupil.jsonl` and `grep '"17415"' jurisdictions/washington/data/ospi-enrollment/enrollment.jsonl`; changes computed as (end-start)/start
- Check: Kent 2024-25 per-pupil expenditure $20,923.22 matches the source card's named validation check (`kent_2024_25_per_pupil_expenditure`); recomputed $536,981,128.01 / 25,664.36 = $20,923.22 (<$0.01 difference); statewide-equals-district-sum holds in both snapshots
- Caveats: filed actuals, not budget authority — a "did the adopted budget grow" question would need Kent SD's adopted budget documents (F-195), which are not an accepted source here; General Fund only; per-pupil denominator is F-196 Total Full Enrollment, ~4-7% larger than P-223 K-12 FTE — never divide one basis's dollars by the other basis's students; nominal dollars; 2013-14 finance fields are null, not zero; 2025-26 enrollment is provisional; not the SAO/FIT Schedule 01 filing basis
