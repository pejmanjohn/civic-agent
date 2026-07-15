# OSPI CCDDD Identity Crosswalk

`ccddd-crosswalk.json` maps Washington school-district identity across three surfaces
that share no machine key:

1. **OSPI P-223 enrollment** — 5-digit CCDDD (county code + district number) + short name
   (e.g. `17001` / `Seattle`). Statewide sentinel: `00000` / `State Summary`.
2. **OSPI F-196 finance** — same CCDDD domain, short names again, but the statewide
   sentinel is the literal code `OSPI` (name `Statewide` in the Table 3 lookup;
   `Statewide` or `Grand Total` with *no code* in the 10-year matrices; absent entirely
   from the item-level actuals CSV).
3. **SAO FIT** — 4-digit MCAG + legal name (e.g. `1903` / `Seattle School District No. 1`).

## The trap

**No MCAG exists anywhere in any OSPI file.** The OSPI-to-FIT (SAO) link cannot be
computed; it is a one-time, hand-checked *name* match, and the names differ: OSPI says
`Seattle` and `Evergreen (Clark)`, FIT says `Seattle School District No. 1` and
`Evergreen School District (Clark County)`. Every new FIT-reviewed district must be
matched by hand and added to the crosswalk — never by fuzzy name join.

Related hazards, all observed in the pinned inputs (sha256 in the JSON):

- **Names drift between OSPI's own files.** 13 of 320 shared CCDDDs are spelled
  differently between the P-223 2024-25 final sheet and the F-196 10-year file
  (truncations like `East Valley (Spok`, charter renames like `Rainier Valley Charter`
  vs `RVLA Charter`, and one OSPI typo: `Evergreen (Stevevenson)`). Match by CCDDD only.
- **Duplicate short names.** Two districts are named Evergreen: `06114` (Clark) and
  `33205` (Stevens). Technical colleges shadow district names (`17937 Lake Wa Inst
  Tech`, `17941 Renton TC`) and exist only on the P-223 side.
- **The district sets are not identical.** P-223 finals carry technical colleges and an
  ESA that never file district F-196; the F-196 10-year file retains closed charters
  for their historical columns; the 24-25 item-level CSV has only the 279 filers.
- **New charter and tribal districts appear between years** (and closed ones linger on
  some surfaces), so any year-over-year join must tolerate births and deaths in the
  CCDDD set rather than assert equal row counts.

## Provenance

Verified 2026-07-14 by reading the raw back sheets (never the front lookup sheets,
which carry stale cached formulas) of the historical P-223 workbook, the 25-26 in-year
summary, the 10-year F-196 file, and the Table 3 comparison tool with a stdlib xlsx
reader; MCAGs and FIT names come from the checked-in FIT snapshot
`fit-filed-actuals/milestone-2025-published-2026-06-30`. Counties come from the Table 3
county-grouped list, cross-checked against the FIT snapshot and the CCDDD county prefix.
OSPI Drupal URLs mutate in place; rediscover files via
<https://ospi.k12.wa.us/safs-data-files> and pin by sha256.

Only Seattle (`17001`) and Evergreen (`06114`) have verified MCAGs, because they are the
only school districts in this repo's FIT reviewed set. The other six targets carry
`fit_mcag: null` with a reason — extend the FIT extractor's reviewed list first, then
fill in the MCAG from the new snapshot.
