# Tier 2: Plugin vs Web Search (2026-07-14)

Same-day, point-in-time contest per the benchmark rules - never longitudinal.

- **Plugin side:** run D answers (captured 2026-07-14, repo-skills surface).
- **Web side:** 20 fresh agents, web search only, barred from the repo (answers in `web-answers/`).
- **Judging:** 3 model judges per case (lenses: correctness/verifiability with validated reference facts as ground truth; citations/traceability; resident usefulness), presentation order counterbalanced by case parity, majority verdict. **Model-judged, unblinded, unvalidated - indicative, not definitive.** A human per-case pass supersedes this if ever recorded.

## Result: plugin 14 / web 6 / tie 0

Verdicts and full judge rationales in `verdicts.json`. No composite scores, per benchmark rules.

## What the six web wins have in common

Every one maps to a gap ALREADY NAMED in the cases' improvement paths - the contest priced them:

- `spokane-police-vs-housing` (0-3): web pulled Spokane's own budget documents with category figures; our FIT claim is totals-only.
- `kc-actuals-vs-budget-trap`: web found King County's audited same-basis budget-to-actual comparison (ACFR) - the frame-alignment source we lack.
- `kc-property-tax-why-up`: the resident's "this year" means the 2026 bill; the assessor's 2026 pages are out, our DOR levy data runs due-2025 (2026 tables publish ~Oct).
- `kc-cuts-despite-20b`, `seattle-2026-deficit-jumpstart`, `wa-deficit-after-historic-taxes`: web supplied the narrative-context numbers (General Fund share, shortfall sizes, HB 2015, JumpStart ordinance history, rainy-day draws) that live in our not-yet-probed context sources (four-year outlook, ordinances, current-cycle pages).

Judges also consistently flagged the web side's structural weakness: many claims cited only to pooled source lists (unverifiable claim-by-claim), while the plugin's traces were reproducible to the query. Where our data reaches, we win on verifiability; where the story needs current-cycle context, the web still wins. That boundary is now measured, case by case.

## Rematch: hybrid (lane 2 enabled) vs the same web answers

**Hybrid 18 / web 2 / tie 0** (`rematch-hybrid-verdicts.json`; hybrid answers in `../2026-07-14-run-e-hybrid/`).

Five of the six original losses FLIPPED (kc-property-tax at 3-0 - the current-cycle lane-2 fetch worked exactly as designed; spokane, kc-cuts, jumpstart, wa-deficit followed), and all fourteen prior wins held, several strengthening to 3-0. The two remaining web wins are the design working, not failing: in both (kc-actuals ACFR, walla-walla adopted budget) the LOAD-BEARING number itself lives outside our accepted sources, and the hybrid agents correctly refused to launder it through lane 2 - web could use the document as its answer; lane 1 discipline means we can only point at it until it becomes a card. Both are already-named probe candidates. Mechanical scoring of the hybrid run: 13/20 fully passing (within the noise floor of run D's 16; no dilution regression pattern - the walls held under the verifiability lens).
