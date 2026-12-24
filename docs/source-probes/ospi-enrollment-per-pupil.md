# Source Probe Brief: OSPI Enrollment + Per-Pupil Finance (P-223 / F-196)

Status: accepted-snapshot (probed live 2026-07-14; every number parsed with a stdlib xlsx reader)

## Question

```text
Does Seattle spend more per student than Bellevue? Is my district's enrollment actually falling?
```

Unlocks WA-40 cases `sps-per-pupil-vs-eastside`, `kent-sd-enrollment-vs-spending`, and upgrades every school-district answer from totals to per-pupil.

## The files (all small, all stdlib-parseable)

| File | URL (verified) | Coverage |
|---|---|---|
| Final Enrollment Summary (P-223, one sheet/year) | `https://ospi.k12.wa.us/sites/default/files/2024-11/historical-enrollment-summary-2001-02.xlsx` | SY2001-02 through 2024-25, 326 district rows |
| Current-year enrollment (monthly overwrite) | `https://ospi.k12.wa.us/sites/default/files/2025-10/25-26_enrollment_summary.xlsx` | SY2025-26, in-year |
| 10-year F-196 GF data (district x year matrices) | `https://ospi.k12.wa.us/sites/default/files/2025-12/10_year_f-196_data_2024-25.xlsx` | enrollment 2013-14+, rev/exp 2014-15 through 2024-25 - the best single per-pupil time-series file |
| Table 3 District Comparison (F-196 detail) | `https://ospi.k12.wa.us/sites/default/files/2025-12/table-3-district-comparison-tool-24-25.xlsx` | 2024-25 revenue by source, 275 F-196 items, enrollment |
| F-196 actuals CSVs (item-level, codes only) | `.../2025-12/24-25-actuals-revenues-and-expenditures.csv` | 24,607 rows; needs the codes dictionary + CCDDD-name lookup |

Skip: P-223 apportionment extract zips (264MB funding-formula staff units, wrong grain) and pre-2021 Access DBs.

## District identity

5-digit CCDDD (county + district): Seattle 17001, Bellevue 17405, Lake Washington 17414, Kent 17415, Highline 17401, Renton 17403, Federal Way 17210, Evergreen 06114. Statewide = `00000` (enrollment) / `OSPI` (F-196). **No MCAG anywhere** - FIT linkage needs a one-time hand-checked name crosswalk (names differ across files).

## Verified facts (2026-07-14)

- Seattle SD 2024-25 K-12 FTE (incl ALE, P-223): **48,570.11**; Bellevue **18,911.68**; statewide **1,031,167.02**.
- Seattle SD 2024-25 GF per-pupil expenditure: **$23,660.61** ($1,195,855,065.08 / 50,542.03 Total Full Enrollment); 2023-24: $22,563.84 (+4.9% YoY).
- Statewide per-pupil recomputation matched OSPI's own cached cell to ~1e-9 - proving OSPI's per-pupil denominator is **Total Full Enrollment**, not K-12 FTE.

## THE DENOMINATOR TRAP (vocabulary wall for the future card)

Two official enrollment bases that differ by ~4% for Seattle: P-223 **K-12 FTE incl ALE** (48,570) vs F-196 **Total Full Enrollment** (50,542; adds TK/RS/Open Doors/Ancillary/NonStd + 3-5 SPED and Institution Ed). Every per-pupil answer must name its basis; OSPI-matching answers use Total Full Enrollment.

## Cadence and URL instability

Enrollment: monthly in-year overwrites; finals land in fall as a new sheet added IN PLACE to the historical workbook. Finance: annual, posted ~Dec (3-4 months after the Aug 31 FY end). Drupal URLs use first-upload-month folders, mutate in place, and slugs drift yearly - discover via the two listing pages (`/safs-data-files`, `/financial-reporting-summary`), pin snapshots by sha256.

## Extraction plan (effort: 1-2 days)

Two stdlib extractors (the ~80-line zipfile+ElementTree reader from this probe is reusable and parked in the session scratchpad): (1) enrollment - per-sheet positional parse keyed on the two-level header, emit {ccddd, district, sy, k12_fte}; (2) per-pupil finance - the 10-year file's three matrix sheets, emit {ccddd, district, sy, enrollment, gf_revenue, gf_expenditure, per_pupil_*}. Header-fingerprint gates before positional parsing (74 columns with DUPLICATED grade names under group headers - never parse by name).

Validation: statewide row == sum of districts within 0.5%; recompute one cached per-pupil cell to <$0.01 (catches denominator drift); 8 target CCDDDs present; row count 295-330; YoY sanity bands.

Risks: yearly header/slug drift; in-place mutation at old URLs; charter/tribal districts appearing between years; front lookup sheets carry stale cached formulas (read only raw back sheets); float noise.

## Decision

```text
accept-snapshot. Next artifacts: two extractors + card (category promotion
population_demographics.enrollment + a per-pupil composition recipe), CCDDD-MCAG
crosswalk checked in, benchmark ratchets for the two school cases.
```
