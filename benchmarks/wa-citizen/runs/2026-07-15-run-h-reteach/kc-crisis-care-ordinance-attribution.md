---
case: kc-crisis-care-ordinance-attribution
surface: plugin
answer_mode: partial
session: fresh
---

Conclusion:
One premise correction first, straight from the ordinance itself: the King County Council did not raise a **sales tax** for the crisis care centers. It passed **Ordinance 19572** (Proposed Ordinance 2022-0399), which referred a **nine-year property tax levy** (a levy lid lift under chapter 84.55 RCW) to county voters at the April 25, 2023 special election. So the council's vote authorized the ballot measure; the tax itself could only take effect if voters approved it. The full-council floor vote on January 31, 2023 was **unanimous, 9-0** — every councilmember voted yes: Claudia Balducci, Rod Dembowski, Reagan Dunn, Jeanne Kohl-Welles, Joe McDermott, Sarah Perry, Dave Upthegrove, Pete von Reichbauer, and Girmay Zahilay. What the money funds, per the ordinance's own purposes clause and the follow-on implementation-plan ordinance: a regional network of **five behavioral health crisis care centers**, preserving/expanding **residential treatment facilities**, **behavioral health workforce** supports, **mobile crisis care and post-discharge stabilization**, financing costs of those projects, and levy administration/evaluation.

Numbers:
- **The ordinance**: Ordinance 19572 (file 2022-0399) — introduced 2022-10-04, passed by council 2023-01-31, enacted 2023-02-09.
- **The tax**: nine-year property tax levy, first-year rate of not more than **$0.145 per $1,000 of assessed valuation**, collection beginning 2024; the 2024 levy amount is the base for limit-factor increases in years two through nine (2025-2032).
- **The floor vote**: 9 votes recorded, **9 Yes / 0 No** (Metropolitan King County Council, 2023-01-31). Committee steps: Regional Policy Committee recommended "Do Pass Substitute" 2023-01-11; Budget and Fiscal Management Committee recommended "Do Pass" 2023-01-25.
- **Where the money goes (council actions since)**:
  - Ordinance 19704 (passed 2023-11-28) established the dedicated **crisis care centers fund** (K.C.C. 4A.200).
  - Ordinance 19783 (passed 2024-06-18) adopted the **Crisis Care Centers Levy Implementation Plan** required by Ordinance 19572 Section 7.A., governing expenditure of levy proceeds 2024-2032: "a regional network of five crisis care centers, restore and expand residential treatment capacity, and increase the sustainability and representativeness of the behavioral health workforce."
  - Ordinance 19784 (passed 2024-06-25) made the first big appropriation: **$85,936,000 (~$85.9 million)** supplemental to the crisis care centers fund in the 2023-2024 biennial budget.

How to read this:
- **Why partial, not exact**: the ordinance, the roll call, and the ordinance-level purposes are fully source-backed. Two pieces are not: (1) the **voter-approval result** — the council's 9-0 vote put the levy on the ballot, but the tax was raised by the April 25, 2023 election, and election results are not in any accepted source here (official path: King County Elections, https://kingcounty.gov/en/dept/elections). The fund's creation and the $85.9M appropriation are accepted-source evidence the levy is in force, but the vote tally itself isn't. (2) The **program-by-program dollar breakdown** "exactly" implies — that lives in the implementation-plan document, which the accepted API carries only as a PDF attachment (title level); official path: the attachments on Legistar file 2024-0011 at https://kingcounty.legistar.com and DCHS's crisis care centers levy pages.
- **On the sales-tax framing**: King County does levy a separate 0.1% behavioral-health sales tax (MIDD), which may be the source of the mix-up — but no accepted source card covers it, so no numbers are offered here; the crisis care centers program is property-tax-levy funded per the ordinances above.
- Ordinance passage and appropriations are **attribution context**, not outcome claims — none of this says the centers are open or performing; that would need program/outcome sources.

Trace:
- **Source**: `king_county.council_actions` (Granicus Legistar Web API, King County), live tier — queried at answer time 2026-07-15.
- **Source card**: `jurisdictions/king_county/sources/council-actions.source.json` (data_through 2026-07-14, continuously updated; card check `ordinances_passed_2025 = 161` verified 2026-07-14).
- **Public source surface**: https://kingcounty.legistar.com (human view); API base https://webapi.legistar.com/v1/kingcounty (OData v3, JSON via `Accept: application/json`).
- **Query 1 (find the matter)**: `https://webapi.legistar.com/v1/kingcounty/matters?$filter=substringof('crisis care', MatterTitle)&$select=MatterId,MatterFile,MatterTypeName,MatterTitle,MatterStatusName,MatterIntroDate,MatterPassedDate,MatterEnactmentNumber&$orderby=MatterId` → 17 rows; the levy ordinance is MatterId 23498 / file 2022-0399 / enactment 19572. (Note: `tolower()` fails on this API's ntext title column — plain `substringof` is case-insensitive here.)
- **Query 2 (full title + dates)**: `https://webapi.legistar.com/v1/kingcounty/matters/23498` → property-tax-levy purposes clause quoted above; MatterPassedDate 2023-01-31, MatterEnactmentDate 2023-02-09.
- **Query 3 (roll call, verified chain)**: `https://webapi.legistar.com/v1/kingcounty/matters/23498/histories` → full-council "Passed" row 2023-01-31 has MatterHistoryId 313648; MatterHistoryId = EventItemId → `https://webapi.legistar.com/v1/kingcounty/eventitems/313648/votes` → 9 votes, all "Yes".
- **Query 4 (funding follow-ons)**: `https://webapi.legistar.com/v1/kingcounty/matters/24342` (Ord 19704, fund), `/matters/24516` (Ord 19783, implementation plan), `/matters/24518` (Ord 19784, $85,936,000 appropriation).
- **Grain**: individual matter records, matter histories, and event-item roll-call votes.
- **Check**: vote rows = 9 (matches 9 council seats), all Yes; matter search returned 17 crisis-care rows including all four ordinances; roll-call chain matches the source card's verified recipe (2026-07-14 sweep).
- **Caveats**: API is title-level — full ordinance text, fiscal notes, and the implementation plan are PDF/DOCX attachments, not in the accepted surface. MatterPassedDate is completion/signature-side dating; here the full-council floor vote (histories) and MatterPassedDate both fall on 2023-01-31, with enactment 2023-02-09. Election results (the vote that actually raised the tax) are outside this source — King County Elections is the official path. Appropriated dollars are budgeted/authorized amounts, not evidence of delivery or outcomes.
