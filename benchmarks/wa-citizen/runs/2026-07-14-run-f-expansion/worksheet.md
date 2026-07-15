# Tier 1 Worksheet - 2026-07-14-run-f-expansion

Mechanical results are in results.json. Human judgment is ONLY `civic_usefulness` (0-5 per docs/goals/eval-scoring-rubric.md) on the anchor cases below - author-scored, unblinded, and labeled as such. Do not re-score mechanical dimensions by hand.

| Anchor case | Mechanical | civic_usefulness (0-5) | Notes |
|---|---|---|---|
| `seattle-parks-2026-lookup` | NOT CAPTURED |  |  |
| `wa-checkbook-vendor-lookup` | NOT CAPTURED |  |  |
| `pierce-vs-king-per-resident` | NOT CAPTURED |  |  |
| `kc-property-tax-why-up` | NOT CAPTURED |  |  |
| `seattle-kc-homelessness-kcrha` | NOT CAPTURED |  |  |
| `spd-crime-up-budget-up` | 4/5 |  |  |
| `kc-seattle-audited-vs-budget-acfr` | 7/7 |  |  |
| `sps-per-pupil-vs-eastside` | NOT CAPTURED |  |  |

Per-case mechanical failures (fix the capture or record as findings):

- `rainier-beach-crime-trend` / answer_mode: expected 'partial', got 'exact'
- `spd-crime-up-budget-up` / answer_mode: expected 'partial', got 'side_by_side_only'
