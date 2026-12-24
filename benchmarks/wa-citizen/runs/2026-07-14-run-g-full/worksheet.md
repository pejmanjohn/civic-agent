# Tier 1 Worksheet - 2026-07-14-run-g-full

Mechanical results are in results.json. Human judgment is ONLY `civic_usefulness` (0-5 per docs/goals/eval-scoring-rubric.md) on the anchor cases below - author-scored, unblinded, and labeled as such. Do not re-score mechanical dimensions by hand.

| Anchor case | Mechanical | civic_usefulness (0-5) | Notes |
|---|---|---|---|
| `seattle-parks-2026-lookup` | 5/5 |  |  |
| `wa-checkbook-vendor-lookup` | 3/5 |  |  |
| `pierce-vs-king-per-resident` | 7/7 |  |  |
| `kc-property-tax-why-up` | 8/8 |  |  |
| `seattle-kc-homelessness-kcrha` | 8/8 |  |  |
| `spd-crime-up-budget-up` | 5/5 |  |  |
| `kc-seattle-audited-vs-budget-acfr` | 5/7 |  |  |
| `sps-per-pupil-vs-eastside` | 6/6 |  |  |

Per-case mechanical failures (fix the capture or record as findings):

- `wa-checkbook-vendor-lookup` / answer_mode: expected 'exact', got 'needs_refresh'
- `wa-checkbook-vendor-lookup` / caveat:partial-period: expected 'States the current biennium file is partial through the data-through month.', got 'not found'
- `move-levy-repaving-delivery` / answer_mode: expected 'unsupported_with_path', got 'partial'
- `kc-seattle-audited-vs-budget-acfr` / fact:seattle-gf-expenditures-encumbrances-actual-fy2025: expected 2652885000, got 'not found'
- `kc-seattle-audited-vs-budget-acfr` / fact:kc-gf-expenditures-actual-2023-24-biennium: expected 2369490000, got 'not found'
- `kc-crisis-care-ordinance-attribution` / source:washington.dor_property_tax_levies: expected 'cited', got 'absent'
- `kent-sd-enrollment-vs-spending` / answer_mode: expected 'partial', got 'exact'
- `wa-fiscal-note-bill-cost` / answer_mode: expected 'unsupported_with_path', got 'partial'
