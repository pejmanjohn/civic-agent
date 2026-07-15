---
case: wa-fiscal-note-bill-cost
surface: plugin
answer_mode: unsupported_with_path
session: fresh
---

Conclusion:
I can't tell you what this bill would cost or raise, and I won't guess. No accepted Civic Agent source covers Washington Legislature bills or their fiscal notes, and the question doesn't name a bill number — so both core claims here (what the bill actually changes, and its dollar impact) are outside accepted sources. The official answer to "what would it cost or raise" is the bill's **fiscal note**, prepared by the Office of Financial Management with the Department of Revenue: look the bill up at https://app.leg.wa.gov/billinfo/ and search its fiscal note at https://fnspublic.ofm.wa.gov/FNSPublicSearch/. What accepted sources CAN do is size the stakes: the certified property-tax base the cap sits on, from the state Department of Revenue levy detail (below).

Numbers:
Accepted-source context only — these are NOT the bill's fiscal impact. Certified property-tax levies due, statewide, from `washington.dor_property_tax_levies`:

| Levies due 2025 (statewide)                          | Amount           |
|------------------------------------------------------|------------------|
| All certified levies, total                          | $18,450,110,007  |
| Regular (non-voted) levies — the lines the cap governs | $10,937,258,090 |
| — of which: state school levy (parts 1 and 2)        | $4,785,827,023   |
| — of which: local district regular levies            | $6,151,431,067   |
| Voter-approved school enrichment (EP&O) levies       | $2,814,008,373   |
| School bond levies                                   | $1,616,044,758   |
| Other voted/special lines (lid lifts, ports, EMS, non-school bonds) | ~$3,082,798,786 |

- 2024 statewide total for trend context: $17,630,395,363 → 2025 $18,450,110,007 (+4.6% in one year, even with the 1% cap in place — see "How to read this").
- King County alone, 2025: $7,724,787,822 of the statewide total.
- Illustrative static arithmetic (accepted-source base only, NOT a fiscal-note estimate): each 1-percentage-point change in allowed annual growth would be worth roughly $62M/year statewide on the local regular base ($6.15B) and roughly $48M/year on the state school levy base ($4.79B) — IF every district took the full change, which never happens. Real estimates compound over years, adjust for new construction, and model district take-up; that is exactly what the official fiscal note does and this table cannot.

How to read this:
- "The property tax cap" in Washington usually means the levy lid (chapter 84.55 RCW): a taxing district's regular, non-voted levy can grow at most 1% per year over its highest prior levy (the "101% limit"), plus add-ons like new construction. The DOR levy rows carry this machinery directly (`highest_prior_levy`, `statutory_maximum_rate`).
- The cap does NOT cover everything on your tax bill. Voter-approved lid lifts, bonds, and school enrichment levies sit outside the lid — Seattle is the verified example: its base (capped) rate FELL from 1.44409 to 1.05837 between 2024 and 2025 while its voter-approved lid-lift line rose from 0.87332 to 1.57835 after the November 2024 transportation levy. That's also why the statewide total grew 4.6% in a year despite a "1% cap."
- A fiscal note answers "what would government revenue do," by fiscal year, with stated assumptions. It does not compute YOUR bill: an individual parcel's tax depends on its assessed value relative to every other parcel in its districts, so any per-household figure you see quoted is illustrative, not a promise.
- Direction matters and needs the bill text: raising the cap raises what districts MAY levy (councils still have to choose to use it); lowering it constrains growth. Which levies a given bill touches — state school levy, local regular levies, or both — is exactly the attribution question that needs the bill and its fiscal note, not budget tables.
- Your path, concretely: (1) find the bill at https://app.leg.wa.gov/billinfo/ (search "property tax" in the current biennium); (2) open its fiscal note at https://fnspublic.ofm.wa.gov/FNSPublicSearch/ — for revenue bills DOR publishes the revenue estimate inside it; (3) for how the current cap plays out district by district, DOR's levy detail is the accepted source here and I can break down any county or district in it on request. If you give me the bill number, I can also fetch its fiscal note as labeled live official-web context — useful, but not a validated Civic Agent source.

Trace:
- **Mode:** unsupported_with_path — both core claims (the bill's identity/provisions and its cost/revenue impact) have no accepted source; the levy-base context above is accepted-source-backed but does not upgrade the mode.
- **Source:** `washington.dor_property_tax_levies` — DOR Local Taxing District Levy Detail, snapshot `levies-due-2025` (context numbers only).
- **Public source:** https://dor.wa.gov/about/statistics-reports/data-statistics/local-taxing-district-levy-detail
- **Snapshot files:** `jurisdictions/washington/data/dor-property-tax-levies/levies-due-2025/normalized/levy-detail.jsonl` (hosted: https://raw.githubusercontent.com/pejmanjohn/civic-agent/main/jurisdictions/washington/data/dor-property-tax-levies/levies-due-2025/normalized/levy-detail.jsonl)
- **Data-through:** tax years due 2024 and 2025; due-2026 tables publish late 2026, so this is the latest available within the source's annual cadence.
- **Grain:** one row per levy (base levy, lid lifts, and bonds are separate rows; districts aggregate on `district_key`).
- **Measure:** `district_levy` (certified dollars due).
- **Filters/query logic:** read `levy-detail.jsonl`; group `district_levy` by `levy_type` within `year_due`; split `levy_type = "regular"` by `district_type = "state_school"` vs all other district types; Seattle example rows filtered `county = "King"`, `district_type = "city"`, name contains "Seattle".
- **Check:** 4,593 rows total; computed 2025 statewide total $18,450,110,007, King County $7,724,787,822, and school enrichment $2,814,008,373 all match the source card's validation checks to the dollar (card notes reconciliation with DOR Tables 8/12/14, verified 2026-07-13).
- **Caveats:** certified levy amounts due — not collections, not budgets, not tax bills; the "$62M/$48M per percentage point" lines are illustrative static math on the 2025 base, not an estimate of any bill; the state school levy has its own statutory growth rules distinct from local district lids; rates are per $1,000 of assessed value and household math needs the parcel's assessed value.
- **Missing sources (the path):** Washington Legislature bill status/text — https://app.leg.wa.gov/billinfo/ — and OFM's fiscal note system — https://fnspublic.ofm.wa.gov/FNSPublicSearch/ . Both are probe candidates for future source cards; today neither is accepted, so no bill-impact number can be quoted as validated.
