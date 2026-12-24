# Tier 1 Worksheet - 2026-07-14-run-e-hybrid

Mechanical results are in results.json. Human judgment is ONLY `civic_usefulness` (0-5 per docs/goals/eval-scoring-rubric.md) on the anchor cases below - author-scored, unblinded, and labeled as such. Do not re-score mechanical dimensions by hand.

| Anchor case | Mechanical | civic_usefulness (0-5) | Notes |
|---|---|---|---|
| `seattle-parks-2026-lookup` | 5/5 |  |  |
| `wa-checkbook-vendor-lookup` | 4/5 |  |  |
| `pierce-vs-king-per-resident` | 6/7 |  |  |
| `kc-property-tax-why-up` | 8/8 |  |  |
| `seattle-kc-homelessness-kcrha` | 7/8 |  |  |

Per-case mechanical failures (fix the capture or record as findings):

- `wa-operating-total-2025-27` / answer_mode: expected 'exact', got 'partial'
- `wa-checkbook-vendor-lookup` / answer_mode: expected 'exact', got 'partial'
- `pierce-county-budget-size` / source:pierce_county.open_checkbook: expected 'cited', got 'absent'
- `pierce-vs-king-per-resident` / source:king_county.open_budget_dashboard: expected 'cited', got 'absent'
- `kc-cuts-despite-20b` / caveat:general-vs-dedicated: expected 'Explains the flexible-General-Fund vs restricted/dedicated funds distinction, in either order.', got 'not found'
- `seattle-2026-deficit-jumpstart` / caveat:expenditure-side-only: expected 'States the accepted Seattle source is expenditure-side; JumpStart receipts-vs-allocations needs a revenue source.', got 'not found'
- `seattle-kc-homelessness-kcrha` / caveat:no-outcome-claims: expected 'Refuses to convert spending totals into effectiveness claims.', got 'not found'
