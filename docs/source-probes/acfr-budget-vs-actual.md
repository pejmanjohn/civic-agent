# Source Probe Brief: KC + Seattle ACFR Budget-vs-Actual

Status: accepted-snapshot (probed live 2026-07-14; every total text-extracted from the official PDFs and arithmetic cross-footed)

## Question

```text
Did King County / Seattle actually spend what they budgeted? (audited, same-basis)
```

Unlocks WA-40 anchor `kc-seattle-audited-vs-budget-acfr` - one of the two lane-1 holdout losses in the 2026-07-14 Tier 2 rematch.

## Why PDFs (verified exhaustively)

No structured alternative exists anywhere. SAO FIT is provably actuals-only (the probe grepped FIT's 2MB app bundle: zero occurrences of "budget"). Seattle's open-data budget dataset (8u2j-imqx) is approved amounts only. Neither ACFR landing page offers xlsx/csv. Seattle produces its ACFR in Workiva, KC in Aspose - PDF is the only artifact. All four checked PDFs are born-digital; `pdftotext -layout` cleanly reproduces every schedule total.

## The schedules

- **King County FY2024 ACFR** (published ~June 2025, 319pp): RSI budgetary comparison, pdf pp.171-177. Columns ORIGINAL | FINAL | ACTUAL | VARIANCE against the **2023-2024 biennial** budget, thousands, budgetary basis. General Fund + Behavioral Health + Housing/Community Development + Public Health funds.
- **Seattle FY2025 ACFR** (published ~June 2026, 333pp): RSI schedule C-1 General Fund pdf pp.168-173 (~200 department/program rows), plus C-2..C-6 for ~55 other funds. Columns Original | Final | Change | Actual | Variance, thousands; **expenditures include encumbrances**.

## Verified facts (2026-07-14, cross-footed)

| Government | Measure | Original | Final | Actual |
|---|---|---|---|---|
| Seattle FY2025 | GF revenues | $2,114,841K | $2,114,841K | $2,407,090K (+$292M) |
| Seattle FY2025 | GF expenditures+encumbrances | $2,725,337K | $3,154,773K | $2,652,885K ($502M / 15.9% under final) |
| KC 2023-24 biennium | GF revenues | $2,215,461K | $2,232,818K | $2,354,375K (+$122M) |
| KC 2023-24 biennium | GF expenditures | $2,387,385K | $2,520,964K | $2,369,490K ($151M / 6.0% under final) |

Fund-balance rollforwards tie for both (Seattle ending GF balance $1,167,474K; KC $323,349K incl. +$23,927K budgetary-to-GAAP adjustment).

## THE BIENNIAL TRAP (vocabulary wall)

KC budgets biennially but reports annually: **odd-year KC ACFRs show year-1 actuals against the full biennial budget** - variances there are meaningless (verified: FY2023 edition shows revenues 1,118,404 vs biennial 2,215,461). Only even-year KC ACFRs answer "did they spend what they budgeted." Next decision-grade KC schedule: FY2026 ACFR, ~mid-2027. Second wall: budgetary basis != GAAP != FIT filed basis, and Seattle's "expenditures" include encumbrances - never present over/underspend without the basis caveat.

## Extraction + cadence

`pdftotext -layout` (poppler; extractor must check for the binary and say `brew install poppler`) + title-regex page location (positions drift a few pages per year) + arithmetic validations (variance recompute, cross-foot, rollforward ties). URL instability: Seattle's filename changes yearly; KC's CDN URL carries rotating rev/hash params - discover via landing pages, pin by sha256. Annual, ~6 months after FY end. Front-matter audit-opinion pages are scanned images in both - publication dates come from PDF metadata.

## Decision

```text
accept-snapshot: checked-in JSON of GF top-line budget-vs-actual totals per
government-year with page-level provenance; ACFR PDFs stay re-fetchable
(lane-2 / human inspection), never committed. Category promotion
budget_finance.budget_vs_actual_acfr, cards for king_county + seattle,
anchor-case ratchet.
```
