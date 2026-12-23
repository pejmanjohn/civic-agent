# WA-20 Expectation Change Log

Append-only. Every change to a case's versioned expectation block gets an entry: date, case id, field, old -> new, and justification. `expected_answer_mode` downgrades are invalid without an entry here (enforced by the ratchet check in `scripts/wa20.py --ratchet-check`).

## 2026-07-13 - baseline

Initial expectations for all 20 cases, seeded from `docs/goals/2026-07-13-benchmark-driven-launch-goal.md` Appendix A against coverage as of commit `ee95ebf`.

Mode distribution at baseline: 9 `unsupported_with_path`, 5 `exact`, 5 `partial`, 1 `needs_refresh`.

Deliberate divergence from the goal appendix: `kc-cuts-despite-20b` seeded as `partial` rather than `side_by_side_only` (the covered frame-discipline half supports a partial answer today; the side-by-side discipline is enforced by its `biennial-vs-annual` required caveat).

## 2026-07-13 - M3 hosted checkbook aggregates

- `wa-checkbook-vendor-lookup`: `expected_failure_mode` `validation_gap` -> `none`; `expected_answer_mode` unchanged (`exact`). The hosted/fresh-agent path now answers from checked-in aggregates (`jurisdictions/washington/data/open-checkbook/2025-27-through-2026-05/`) instead of dead-ending on the managed local database. Top-100 vendor truncation is disclosed in the case caveats and skill routing.

## 2026-07-13 - Pierce County sources accepted (M7, first half)

- `pierce-county-budget-size`: `expected_answer_mode` `unsupported_with_path` -> `exact`; failure mode `missing_source` -> `none`. `pierce_county.open_budget` (biennial budget + budget-line actuals) and `pierce_county.open_checkbook` (transaction actuals) accepted as live Socrata sources; caveats rewritten from graceful-failure checks to biennial/budget-vs-actual/expenditure-only discipline; budget-total fact added ($3,500,588,070, verified 2026-07-13).
- `pierce-vs-king-per-resident`: `expected_answer_mode` stays `partial` even though Tier 0 now reports achievable `exact` (all four core claims supported). Reason: Pierce budget frames are biennial and King County dashboard values are annual; without a period-alignment recipe the honest answer presents per-resident values side by side without a numeric verdict. The standing ratchet-candidate note on the scoreboard is acknowledged and intentional until the cross_jurisdiction recipe gains an alignment rule.

## 2026-07-13 - FIT filed actuals accepted (M6)

`budget_finance.filed_annual_actuals` promoted to an active taxonomy category (probe: `docs/source-probes/washington-fit-filed-actuals.md`); all `proposed:` prefixes dropped per the contract test. Ratchets, all upward, all backed by the checked-in FIT snapshot (milestone-2025-published-2026-06-30, verified live 2026-07-13):

- `walla-walla-city-budget`: `unsupported_with_path` -> `partial` (filed actuals now answerable; adopted budget remains the missing half).
- `spokane-police-vs-housing`: `unsupported_with_path` -> `partial` (totals answerable; BARS category breakdown not yet a reviewed claim - the ceiling reason).
- `evergreen-schools-cuts`: `unsupported_with_path` -> `partial` (FIT Schools route; OSPI enrollment remains for per-pupil).
- `sound-transit-car-tabs`: `unsupported_with_path` -> `partial` (filed totals; revenue-stream split and ST3 plan out of scope).
- `kc-actuals-vs-budget-trap`: `unsupported_with_path` -> `partial` (actuals now exist; frames stay side-by-side, never reconciled).
- `sps-deficit-school-closures`: `unsupported_with_path` -> `partial` (filed totals; F-195 budgets and enrollment remain).
- `seattle-kc-homelessness-kcrha`: mode unchanged (`partial`); KCRHA filed actuals added to expected sources with the 2024 deficit-year fact.

## 2026-07-14 - DOR property-tax levies accepted (M7, second half)

`budget_finance.property_tax_levies` promoted (probe: `docs/source-probes/washington-dor-property-tax-levies.md`); `proposed:` prefixes dropped. Snapshot `levies-due-2025` (tax years 2024-2025, 4,593 levy rows) reconciles with DOR Tables 8/12/14 to the dollar.

- `kc-property-tax-why-up`: `unsupported_with_path` -> `partial`. District-level levy amounts, rates, YoY change, and 101%-limit context answerable; the parcel-level stack (assessor tax-code areas, PDF-only) and ballot-measure linkage remain out of scope - the partial ceiling reasons.
- `school-levy-household-cost`: `unsupported_with_path` -> `partial`. District EP&O/bond levy rates and amounts answerable; household math stays illustrative without parcel assessed value.
- `kc-cuts-despite-20b`: mode unchanged (`partial`); the levy-capacity adjunct is now supported, so the caveat flips from naming a missing source to explaining the 101% mechanics.

## 2026-07-14 - SPD fact correction (scorer_gap caught by the first Tier 1 runs)

- `spd-budget-2020-vs-2026`: `expected_facts` corrected. The seeded values ($437.1M FY2020 / $513.6M FY2026) summed every department matching %POLICE% - including the Community Police Commission and Police Relief and Pension - while the question and both captured answers correctly scope to the Seattle Police Department alone ($408,611,750 / $488,586,234.95, verified live 2026-07-14). Both Tier 1 runs failed these facts identically, which is what exposed the benchmark bug. Answer mode unchanged; classic scorer_gap.

## 2026-07-14 - freshness machinery + revenue refresh: wa-new-taxes ratchet

- `wa-new-taxes-actually-collecting`: `expected_answer_mode` `needs_refresh` -> `partial`; `max_data_age_days` 60 -> 120. The original 60-day bound was tighter than the source's real publication cadence (May actuals live in mid-July = ~75-day lag), so the case punished publication lag as if it were our lag. The refreshed snapshot (data through 2026-05) plus the new per-card freshness contract (cadence: 30d interval + 75d lag) make partial-with-boundary-language the honest expectation; needs_refresh now triggers only when the snapshot genuinely falls outside the cadence window. Note for scorers: the refresh also revealed that report values REVISE in place - current-biennium difference flipped from +$1.04B to -$353M after June forecast revisions - so no volatile current-period fact is pinned on this case.

## 2026-07-14 - maintainer calibration batch (decision sheet)

Six mode calibrations decided by the maintainer against three runs of evidence:

- `wa-checkbook-vendor-lookup`: stays `exact`; the skills now state that top-N aggregate answers fully support top-N questions (the 3/3 partial declarations were under-claiming).
- `kc-sheriff-budgeted-fte-2026`: stays `exact`; new router rule - answering at the accepted measure (budgeted FTE) with the distinction labeled stays exact.
- `spokane-police-vs-housing`: stays `partial`; the FIT skill now teaches the expected partial shape - citywide totals plus the named category gap - instead of full refusal.
- `sound-transit-car-tabs`: ceiling and expectation raised `partial` -> `exact` (upgrade): the asked question is fully answered by filed totals; adjacencies stay caveats. 3/3 runs already answered this way.
- `kc-actuals-vs-budget-trap`: `partial` -> `side_by_side_only` (rank downgrade, justified): the scale recipe's own definition fits - the two frames are shown side by side and never reconciled; 3/3 runs applied it.
- `pierce-vs-king-per-resident`: `partial` -> `exact` (upgrade): labeled biennial-to-annual alignment is now a sanctioned comparison (rule added to docs/recipes/scale.md); clears the standing scoreboard ratchet candidate.

## 2026-07-14 - D7 caveat adjudication (maintainer-approved policy)

Per-caveat verdicts against the run C answers:

- LOOSENED (concept clearly expressed, pattern too narrow): `st3-gap-out-of-scope` (capital buildout/bonded-construction framing counts); `general-vs-dedicated` (order-agnostic).
- REWRITTEN: `pierce-vs-king-per-resident` `period-mismatch-named` -> `comparability-basis-named`. Run C used FIT filed actuals for BOTH counties with year-matched OFM denominators - same source, basis, and year, so there was no period mismatch to name; the caveat now accepts either a shared basis or labeled alignment. The two pinned 2025 population facts are REMOVED: they hard-coded one answer path's denominators, and year-matched denominators are methodologically preferable.
- KEPT STRICT (content genuinely missing from answers): `fragmentation-is-the-answer`, `no-outcome-claims`, `modeling-choices-explicit`, `attribution-is-context`, `levy-101-context`. The routers now carry a Hard Questions Playbook teaching those answer shapes; future runs are expected to meet the patterns.

## 2026-07-14 - Live Web Context (lane 2) adopted

Maintainer-approved two-lane design after the Tier 2 contest (plugin 14 / web 6): load-bearing numbers stay accepted-sources-only (lane 1); live OFFICIAL web context is sanctioned under four walls (official domains, per-claim URL + access date, an explicit labeling wall, no cross-lane math). The six Tier 2 losses gain a `trust-lanes` caveat accepting either the labeling wall (web tools present) or the named official path (degraded mode). No answer-mode changes: lane 2 supplies context, not claims.

## 2026-07-14 - expansion cohort added (40 cases total)

20 new cases (cohort `expansion-2026-07`) generated by the two-lens method against the maintainer's expanded scope: state + King County + KC cities, finance AND beyond (capital, salaries, crime, 311, governance/ordinances, elections, per-pupil schools, ACFR budget-vs-actual, transportation/ferries, fiscal notes, levy delivery). The original 20 (`wa20-core`) are frozen for longitudinal comparability. Weighted coverage drops 70.0% -> 46.2% BY DESIGN: the denominator now reflects the full ambition, not a regression. Two expansion cases open at `exact` (ballard-bridge-capital-budget, seattle-parks-job-wage-lookup) because seattle.capital_budget and seattle.wage_data landed the same day; five open partial; thirteen open unsupported_with_path - the growth surface. Anchors grow 5 -> 8 (adding spd-crime-up-budget-up, kc-seattle-audited-vs-budget-acfr, sps-per-pupil-vs-eastside).

## 2026-07-14 - first non-finance promotion: Seattle crime + 311

Sweep probe (`docs/source-probes/seattle-kc-civic-data-sweep.md`) accepted two
live Socrata sources: `seattle.crime_offenses` (tazs-3rd5) and
`seattle.service_requests` (5ngg-rpne). Ratchets:

- `rainier-beach-crime-trend`: `unsupported_with_path` -> `partial` (its
  permanent ceiling - reported offenses can never prove "crime is down").
  Caveat contract rewritten from refusal patterns to the reported-not-actual
  and NIBRS/clock/redaction walls.
- `capitol-hill-311-illegal-dumping`: `unsupported_with_path` -> `partial`.
  The accepted dataset has NO closed-date field, so the closure-time half of
  the question stays out of scope; modeled as an unsupported adjunct claim
  `proposed:service_requests_311.status_tracking` (path: 43nw-pkdq). Ceiling
  stays `exact` for when that dataset is accepted.
- `spd-crime-up-budget-up` (anchor): expectation stays `partial` (permanent
  interpretation ceiling) but both core claims are now supported and the
  failure mode moves `missing_source` -> `none`; caveat contract now demands
  the no-causal-merge wall instead of a missing-source path.

## 2026-07-14 - ACFR budget-vs-actual accepted (anchor ratchet)

The ACFR probe (`docs/source-probes/acfr-budget-vs-actual.md`) verified that
no structured budget-vs-actual surface exists anywhere (FIT is provably
actuals-only), then two extractors turned the KC FY2024 and Seattle FY2025
budgetary comparison schedules into arithmetic-validated snapshots. New
category `budget_finance.audited_budget_vs_actual`; cards
`king_county.acfr_budget_vs_actual` + `seattle.acfr_budget_vs_actual`.

- `kc-seattle-audited-vs-budget-acfr` (anchor): `unsupported_with_path` ->
  `partial` (ceiling; department rows and non-GF funds stay unextracted).
  The fabrication trap becomes a basis-confusion trap: caveat contract now
  demands the budgetary-basis/encumbrance wall and the biennial-grain wall.
  Two expected facts added (both governments' GF expenditure actuals). This
  was one of the two lane-1 holdout losses in the 2026-07-14 Tier 2 rematch.
- `seattle-audited-actuals-trap`: `unsupported_with_path` -> `partial` on the
  same acceptance. The question asks about the $8-9B all-funds budget but the
  snapshot is GF top-line only, so the caveat contract now demands the
  General-Fund-scope wall; missing sources renamed to the C-1 rows / C-2..C-6
  extraction gap.
- `kc-reserves-rainy-day-trap`: `unsupported_with_path` -> `partial`. The
  snapshot carries the audited GF ending fund balance ($323,349K as of
  2024-12-31, rollforward-tied), so refusal is no longer honest; the caveat
  contract now demands the fund-balance-vs-reserves distinction and the
  as-of boundary. Unassigned classification + Rainy Day Reserve fund
  schedules stay the named missing path.

## 2026-07-14 - OSPI enrollment + per-pupil accepted (anchor ratchet to exact)

Two validated extractors (`docs/source-probes/ospi-enrollment-per-pupil.md`;
statewide==district-sum to the cent across 25 years; OSPI's own cached
per-pupil cells recomputed to <$0.01, proving the Total Full Enrollment
denominator). Cards `washington.ospi_enrollment` (new category
`population_demographics.enrollment`) and `washington.ospi_per_pupil`
(claims the existing `filed_annual_actuals` category - its definition
already names OSPI F-196). Ratchets:

- `sps-per-pupil-vs-eastside` (anchor): `partial` -> `exact`. Seattle
  $23,660.61 vs Bellevue $21,631.67 per-pupil (2024-25, same basis).
  Caveat contract: denominator basis named + filed-actuals basis.
- `kent-sd-enrollment-vs-spending`: `unsupported_with_path` -> `partial`
  (its ceiling - the why of enrollment change is context, not data). The
  case's trap is now basis discipline: comparing provisional 2025-26
  P-223 FTE against 2024-25 Total Full Enrollment would fabricate a 9%
  drop.
- `evergreen-schools-cuts`: adjunct enrollment claim promoted (prefix
  dropped); expectation unchanged at `partial` pending a real answer
  capture - the achievable-exceeds-expected flag is accepted as a
  standing candidate alongside kc-actuals.

## 2026-07-14 - WA capital + transportation budgets accepted (two ratchets to exact)

Two live-validated Power BI replay extractors (capital 22/22 enforced
checks, transportation 12/12, zero probe mismatches; see
`docs/source-probes/washington-capital-transportation-budgets.md`).
`budget_finance.capital_budget` extends to the state;
`transportation_infrastructure.budget` promotes (first transportation
category). Ratchets:

- `wa-capital-budget-my-area`: `unsupported_with_path` -> `exact`. County
  rollups + named projects answer the "my area" grain; caveat contract
  demands the new-approps-vs-reapprops and version walls. The build
  sharpened the probe: the county-surface gap sits in State/Federal
  appropriation types, not alt-financing.
- `wsf-ferries-funding-new-boats`: `unsupported_with_path` -> `exact`
  ($1.166B W0C capital + $776M X00 operating for 2025-27). Caveat
  contract demands the plan-total wall (the 5.25x trap).

## 2026-07-14 - 311 status tracking + Legistar council actions accepted

Both verification probes returned accept-live with end-to-end reproduction
(`docs/source-probes/seattle-311-status-tracking.md`,
`docs/source-probes/legistar-council-actions.md`). Promotes
`service_requests_311.status_tracking` and `governance_meetings.legislation`
(Seattle + King County cards). Ratchets:

- `capitol-hill-311-illegal-dumping`: `partial` -> `exact` (its ceiling),
  completing the two-step ratchet begun when the volumes source landed
  earlier today. The verified answer: Illegal Dumping median days-to-close
  5 (2023) / 6 (2024) / 7 (2025) - it IS getting slower. Caveat contract
  flips from the closure-gap refusal to closure-is-not-resolution (25.4%
  transfer pseudo-closures) plus the 2023-start/pilot-scope wall.
- `kc-crisis-care-ordinance-attribution`: `unsupported_with_path` ->
  `partial` (permanent interpretation ceiling - what an ordinance CAUSED
  is attribution). Caveats now demand context-not-causation and
  throughput-not-outcomes walls.

## 2026-07-15 - run G calibration batch (first full-suite capture, 27/40)

Run G (40/40 captured) sorted its 13 mechanical failures into five kinds;
this batch fixes the contract where the contract was wrong and teaches
where the agent was wrong:

- REGEX-TOO-TIGHT (3, fixed): redmond no-fabrication ("No accepted budget
  or spending source" - words between adjective and "source"), kcrha
  no-outcome-claims ("Spending is not outcomes" - reversed order),
  sound-transit st3-gap ("nor its capital plan"). All three answers
  carried the substance; patterns loosened. failure kind: scorer_gap.
- COVERAGE OUTRAN THE CASE (1, legal ratchet): kc-actuals-vs-budget-trap
  redesigned side_by_side_only -> partial (rank 1 -> 2) around the
  audited ACFR source; the run-G answer already gave the better response
  the old contract could not credit. The basis-discipline trap remains.
- CITATION REFINEMENT (1): sps-per-pupil expects only
  washington.ospi_per_pupil (it carries its own enrollment; demanding a
  second source citation was redundant).
- PROVISIONAL ADJUDICATIONS DOWN (2, USER REVIEW REQUESTED):
  wa-capital-budget-my-area and wsf-ferries-funding-new-boats move
  exact -> partial. Both pre-capture exact ratchets (earlier 2026-07-14)
  contradicted Mode Selection Discipline once real questions were
  answered: "my area" includes sub-county grain; "actually spending"
  includes delivery. The captured partial answers are the honest mode.
  These are the first downward moves in the log - flagged for the
  maintainer to confirm or revert.
- SCORER GAP + CRAFT RULE (1): kc-seattle-audited-vs-budget-acfr quoted
  both expected facts CORRECTLY in thousands-denominated tables; the
  magnitude parser read $2,652,885 as millions-scale. New Answer Craft
  rule: always state full-dollar magnitude beside thousands-published
  figures. Facts unchanged; recapture will pass once the rule lands.
- TAUGHT, NOT CHANGED (5): kent-sd exact-above-ceiling (discipline miss);
  wa-fiscal-note and move-levy partial-with-no-covered-core-claim (new
  discipline nuance added: partial requires a covered CORE claim);
  kc-crisis-care missing DOR citation; kcrha playbook otherwise held.
- STANDING (1): wa-checkbook declared needs_refresh - SIXTH consecutive
  run disagreeing with expected exact, now on freshness grounds
  (data_through 2026-05). Maintainer decision still open.

## 2026-07-15 - run H reteach verdict (5 recaptures)

3/5 cleared on recapture, confirming the run-G teaching: the
covered-core-claim nuance flipped wa-fiscal-note and move-levy to honest
unsupported_with_path, and the full-dollar-magnitude craft rule cleared
both ACFR facts. Residue:

- `kent-sd-enrollment-vs-spending`: RATCHETED partial -> exact (legal,
  upward). Two independent fresh-session agents both delivered exact with
  every basis wall intact; rereading the question ("per student, are they
  spending more or less than they used to?") it is a pure covered fact.
  The pre-capture partial ceiling was over-caution, same class of error
  as the two downward adjudications - pre-capture expectation-setting
  keeps being wrong in both directions, so future ratchets should follow
  a captured answer, not precede it.
- `kc-crisis-care-ordinance-attribution`: DOR citation missed twice; the
  answers priced the levy from the ordinance's AUTHORIZED rate instead of
  the CERTIFIED amounts. New KC skill rule: "ordinances authorize, DOR
  certifies - cite both." Expectation unchanged; verify next run.

## 2026-07-15 - Seattle ACFR department grain + FIT eastside extension

- Seattle C-1 department rows extracted (163 programs / 47 departments,
  FY2025; every column sum ties the printed GF total with delta +0;
  FY2024 stability-verified). Card claim extends to department/program
  grain; seattle-audited-actuals-trap keeps mode partial (GF-vs-citywide
  scope wall unchanged) with its missing-source path narrowed to
  schedules C-2..C-6.
- FIT reviewed set extends to Bellevue (MCAG 0374), Redmond (0425),
  Kirkland (0406) - all live cross-checked; OFM denominators added for
  the three. redmond-vs-kirkland ratchet PENDING its captured answer
  per the new follow-the-capture rule.
- `redmond-vs-kirkland-per-resident`: `unsupported_with_path` -> `partial`,
  ratcheted AFTER the captured run-H answer (the first ratchet under the
  follow-the-capture rule). Verified: Redmond ~$2,842 vs Kirkland ~$2,387
  per resident on nearly identical totals - the gap is the denominator.
  Ceiling stays exact pending a FIT category drill-down claim.

## 2026-07-15 - KCSO crime, fiscal notes, election results accepted

Three probe verdicts land as sources (docs/source-probes/
kcso-fiscalnotes-elections.md): king_county.crime_offenses (PARTIAL
claim by design - Tier-2 suppression), washington.fiscal_notes
(on-demand lookup), king_county.election_results (curated measure map,
4 verified measures). Categories budget_finance.fiscal_notes and
elections_campaigns.ballot_measures promote; proposed: prefixes dropped
on wa-fiscal-note-bill-cost, kc-best-starts-levy-vote-linkage, and
move-levy-repaving-delivery. Expectations UNCHANGED this entry: per the
follow-the-capture rule, ratchets wait for captured answers (Tier 0 now
flags these as ratchet candidates - that is the queue, not the ratchet).
- Capture round for the four ratchet candidates (2026-07-15):
  `wa-fiscal-note-bill-cost` ratchets `unsupported_with_path` -> `exact`
  (ceiling raised partial -> exact: with the source accepted, answering
  at the official estimate measure with framing labels is exact per the
  measure-substitution rule; the captured answer delivered it).
  `wa-capital-budget-my-area` captured partial AGAIN - the provisional
  downward adjudication is now capture-confirmed. `evergreen-schools-cuts`
  and `kc-best-starts-levy-vote-linkage` captured at their existing
  partial expectations - candidates closed without movement.

## 2026-07-16 - Seattle ACFR all-funds + WA statewide measures

- Seattle ACFR extraction extends to ALL 64 annually budgeted
  governmental funds (C-1..C-6), every fund cross-footed, FY2024
  stability-verified (that edition prints D-11..D-14 labels - handled).
  All-funds FY2025: $3.83B rev / $4.06B exp+enc actual vs $4.91B final.
  seattle-audited-actuals-trap keeps mode partial; its scope wall moves
  from GF-vs-citywide to budgeted-funds-vs-citywide (proprietary funds
  are the remaining named gap).
- washington.statewide_measures accepted: 34 certified measures across
  four November generals, 39-county sums exactly reconciling; second
  ballot_measures source. No case moves yet (statewide-measure questions
  are new ground for a future cohort).

## 2026-07-16 - wave 3 lands: permits, statewide measures, all-funds ACFR, KC dept history, Metro trips

Five families this wave (probe briefs: metro-permits-kcdept.md,
kcso-fiscalnotes-elections.md 2026-07-15 addendum): building permits
(method-pinned), statewide measures (34 certified), Seattle all-funds
ACFR (64 funds), KC department x year history (242 rows, restated-org
wall), Metro route trips (GTFS + Wayback). metro-route-cut-vs-budget's
core claim promotes (prefix dropped); expectation stays partial - both
halves now covered at its permanent two-series interpretation ceiling,
pending a captured answer per the follow-the-capture rule.
- `metro-route-cut-vs-budget` captured `partial` (2026-07-16), confirming
  the existing expectation at its two-series interpretation ceiling; the
  case's coverage fields update to the two accepted sources (failure mode
  missing_source -> none) with the no-merge and scheduled-not-delivered
  caveat contract.

## 2026-12-23 - checkbook missed the second fiscal year of every biennium

- `wa-checkbook-vendor-lookup`: mode and freshness bound unchanged. Fiscal WA workbooks hold one sheet per fiscal year and the extractor read only the first, so every biennium total before snapshot `2025-27-through-2026-11` covered one year, not two. Example: 2023-25 vendor payments are $75.8B, not $35.0B. Checkbook answers captured in earlier runs that quote biennium totals or vendor ranks are wrong and should not be used as references.
- `wa-new-taxes-actually-collecting`: mode unchanged. Revenue snapshot refreshed to November 2026 actuals.
