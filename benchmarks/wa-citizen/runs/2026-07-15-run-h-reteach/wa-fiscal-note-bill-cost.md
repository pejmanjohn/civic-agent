---
case: wa-fiscal-note-bill-cost
surface: plugin
answer_mode: exact
session: fresh
---

Conclusion:
First, a status correction from the Legislature's own records: the 2025-26 biennium ended in March 2026, so nothing is being debated right now — and the property-tax-cap fight resolved in two very different ways. (1) The bills that would have actually **changed the 1% growth cap** — SB 5798 and HB 1334 (with reform variants HB 2376 and HB 2621) — **all died in committee**. The fiscal note for SB 5798 estimated it would have raised state property tax collections by **$165.9 million in 2025-27, growing to $5.86 billion cumulative over FY2026-2035**, plus local increases where districts opted in. (2) The property-tax bill that **did pass — ESSB 6162** (Chapter 163, Laws of 2026, effective June 11, 2026) — does **not** change the 1% cap. It consolidates the two-part state school levy at a fixed rate and expands the senior/disabled exemption. Its fiscal note estimates almost no state revenue change and small local losses — but a large **shift** of tax burden: roughly **$190 million in calendar 2027** (about $59.0M state + $131.4M local) moves from ~30,000 newly exempt senior households onto everyone else's bills. All figures below are official fiscal-note ESTIMATES prepared by the Department of Revenue and reviewed by OFM — "the fiscal note estimates," never "the bill will cost."

Numbers:
**ESSB 6162 — the bill that PASSED** (school-levy consolidation + senior exemption expansion; Final fiscal note for the passed-legislature version, package 77569, published 2026-03-16):

| Estimate | 2025-27 | 2027-29 | 2029-31 |
|---|---:|---:|---:|
| State revenues (GF-State) | $0 | +$2.0M | +$6.1M |
| Local government revenues | −$4.6M | −$18.1M | −$20.4M |
| DOR administration costs | $86,700 (0.3 FTE) | $73,600 | $73,600 |

- Tax burden SHIFT onto non-exempt taxpayers (calendar-year basis): state school levy **$59.0M in CY2027** rising to $64.6M in CY2031 ($308.8M over CY2027-31); local regular levies **$131.4M in CY2027** rising to $170.5M in CY2031 ($751.4M over CY2027-31).
- The Commerce local-government note in the same package anticipates a total local revenue loss of $43.1M (FY2027-31) and confirms the $751.4M shift.
- Assumption stated in the note: ~30,000 additional households qualify for the senior exemption; ~90% of exempted local tax shifts to other taxpayers, ~10% becomes district revenue loss.

**SB 5798 — the cap-change bill that DIED** (limit factor becomes the greater of 101% or 100% + population change + inflation, for state and most local levies; "substantial need" path for city/county current-expense levies). Final fiscal note for the introduced bill, package 74588, published 2025-03-31 — estimated NEW taxes raised:

| Estimate | 2025-27 | 2027-29 | 2029-31 | Ten-year FY2026-35 |
|---|---:|---:|---:|---:|
| State property tax (GF-State) | +$165.9M | +$613.8M | +$1,100.4M | +$5,862.4M |
| Local governments (where used) | +$294.6M | +$947.0M | +$1,672.2M | not in ten-year table |

Ten-year state detail (FNS066, the I-960 table required for tax increases — chart available on request): FY26 $35.9M, FY27 $130.0M, FY28 $250.3M, FY29 $363.5M, FY30 $482.4M, FY31 $618.0M, FY32 $762.5M, FY33 $915.5M, FY34 $1,072.1M, FY35 $1,232.2M = $5,862.4M (recomputed, sums match the published biennial totals).

**HB 1334 — the other cap-change bill that DIED** (same family; Final note for the introduced bill, package 72718, published 2025-02-11): state +$200M (2025-27), +$618M (2027-29), +$1,083M (2029-31); local +$236M / +$741M / +$1,308M.

Scale context from `washington.dor_property_tax_levies` (certified levies due, snapshot `levies-due-2025`, verified this session to the dollar): the base all of this sits on is **$18,450,110,007** of certified property-tax levies due statewide in 2025 ($7,724,787,822 in King County alone).

How to read this:
- **These are estimates, not price tags.** Fiscal notes are agency estimates reviewed (not audited) by OFM, built on stated assumptions (November 2025 revenue forecast, exemption take-up rates, district behavior). Say "the fiscal note estimates," never "the bill will cost."
- **"Raise for taxpayers" here means government receipts, not your individual bill.** That is the official measure this source answers at. A property-tax bill's effect on YOUR bill depends on your parcel's assessed value relative to every other parcel in your districts — no fiscal note computes that, and any per-household figure you see quoted elsewhere is illustrative.
- **The 1% cap is still the law.** ESSB 6162 (the bill that passed) does not change the chapter 84.55 RCW growth limit; the bills that would have (SB 5798, HB 1334) died — SB 5798's last action was referral to Senate Ways & Means on 2026-01-12, and it never emerged before the biennium ended.
- **Revenue vs shift is the ESSB 6162 story.** The enacted bill barely changes what governments collect; it changes WHO pays. Qualifying seniors/disabled homeowners save money; other taxpayers absorb ~$190M/year of shifted burden starting with taxes due in 2027.
- **Version discipline matters.** One bill carries many fiscal-note packages. The SB 5798 numbers above cover the bill AS INTRODUCED — the substitute (SSB 5798) got only a Partial note (package 75044), which can never back numbers. For ESSB 6162, only the passed-legislature Final package (77569) backs the enacted law; earlier packages (e.g., 75544 for the introduced version, which showed state LOSSES of $19.7M-$36.5M/year at a lower consolidated rate) describe superseded versions.
- **Totals are lower bounds where flagged.** ESSB 6162's $6,000 senior rental-income deduction was scored "indeterminate" and excluded; local government administrative impacts are "non-zero but indeterminate."
- **Receipts and expenditures are separate tables** — a bill can raise money AND cost money to administer (SB 5798 would have cost DOR $486,100 in 2025-27 to implement; ESSB 6162 costs $86,700).
- **Look it up yourself:** each bill's "Get fiscal note" deep link is in the trace below; HB 2376 and HB 2621 (companion to SB 6162) also carry "property tax reform" notes at the same portal if you meant one of those.

Trace:
- **Mode:** exact — bill identity resolved via the source card's companion-join path, every load-bearing number from Final fiscal-note packages (Qualifier=PL for the enacted bill), measure substitution (government receipts/shifts, not household bills) labeled per Answer Craft rules.
- **Source:** `washington.fiscal_notes` — OFM Fiscal Note System, live on-demand lookup (never bulk), biennium code 69 (2025-26).
- **Public search UI:** https://fnspublic.ofm.wa.gov/FNSPublicSearch/
- **Citizen deep links:** ESSB 6162: https://fnspublic.ofm.wa.gov/FNSPublicSearch/Search/bill/6162/69 · SB 5798: https://fnspublic.ofm.wa.gov/FNSPublicSearch/Search/bill/5798/69 · HB 1334: https://fnspublic.ofm.wa.gov/FNSPublicSearch/Search/bill/1334/69
- **Bill pages:** https://app.leg.wa.gov/billsummary?BillNumber=6162&Year=2026 · https://app.leg.wa.gov/billsummary?BillNumber=5798&Year=2025 · https://app.leg.wa.gov/billsummary?BillNumber=1334&Year=2025
- **Query logic:** POST https://fnspublic.ofm.wa.gov/FNSPublicSearch/DoSearch (SessionYear=69, RequestType=bill, BillNumber / BillTitle="property tax") to enumerate packages; GET https://fnspublic.ofm.wa.gov/FNSPublicSearch/GetPDF?packageID={77569, 74588, 72718, 75544} ; `pdftotext -layout` extraction.
- **Version selection:** ESSB 6162 = package 77569 (BillType=Final, Qualifier=PL, published 2026-03-16 — the only package that backs the enacted law); SB 5798 = package 74588 (Final, introduced version, published 2025-03-31; SSB substitute has only Partial 75044 — not quotable); HB 1334 = package 72718 (Final, published 2025-02-11); package 75544 (introduced SB 6162, published 2026-01-22) cited only to show the superseded version differs.
- **Bill status resolution (source-card companion join):** https://wslwebservices.leg.wa.gov/LegislationService.asmx/GetCurrentStatus?biennium=2025-26&billNumber=6162 → ESSB 6162 "C 163 L 26", effective 6/11/2026 · billNumber=5798 → Senate Ways & Means 2026-01-12 (died with the biennium) · billNumber=1334 → House Finance (reintroduced 2026-01-12, died) · billNumber=2376/2621 → House Finance, "Concerning property tax reform," died.
- **Data-through:** live lookup performed 2026-07-15; fiscal notes reflect each package's publish date (freshness = newest Final package per bill).
- **Grain:** bill × package (version) × account × fiscal year/biennium.
- **Measure:** estimated cash receipts and estimated operating expenditures (separate tables); tax-burden shift figures from the DOR narrative (Part II.B) of package 77569.
- **Checks:** connection validated against the source card's spot check — ESSB 5813 PL = package 75010 present with receipts +$160.9M FY2026 / +$321.6M 2025-27; SB 5798 FNS066 ten-year table recomputes ($5,862.4M = sum of ten fiscal years; biennial subtotals match); ESSB 6162 FY detail recomputes to biennial rollup (state 2027-29 $0.5M+$1.5M=$2.0M; local FY2027-31 −$43.1M matches the Commerce local-note total; local shift CY2027-31 $751.4M matches).
- **Context source:** `washington.dor_property_tax_levies`, snapshot `levies-due-2025` — https://dor.wa.gov/about/statistics-reports/data-statistics/local-taxing-district-levy-detail ; statewide 2025 total $18,450,110,007 and King County $7,724,787,822 recomputed this session from `jurisdictions/washington/data/dor-property-tax-levies/levies-due-2025/normalized/levy-detail.jsonl`, matching the card's validation checks to the dollar.
- **Caveats:** all bill-impact figures are agency estimates reviewed by OFM, not appropriations, collections, or actuals; indeterminate flags (senior rental deduction, local admin costs) make printed totals lower bounds; SB 5798/HB 1334 numbers describe bills that were never enacted — they are what the cap change WOULD have raised per the notes for the introduced versions; local increases under SB 5798 assumed districts exercise the higher limit factor, which is optional for city/county current-expense levies; no fiscal note computes an individual household's bill; absence of a note for any related bill is not evidence of zero cost.
