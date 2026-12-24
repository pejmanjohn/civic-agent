# Source Probe Brief: Legistar Web API - Seattle + King County Council Actions

Status: accept-live for both (Seattle deep-verified 2026-07-14; KC spot-verified here + roll-calls verified in the 2026-07-14 sweep). Base: `https://webapi.legistar.com/v1/{seattle|kingcounty}` - OData v3, no key, JSON via Accept header, `$top` max 1000 (`$top=2000` is HTTP 400), **no server-side count** (`$inlinecount` silently ignored; counting requires exhaustive `$skip` paging; 13,596 Seattle matters total, zero dup/loss across 14 pages).

## Verified recipes

- **"What did council pass"**: `MatterTypeName eq 'Ordinance (Ord)'` + `MatterPassedDate` calendar window. Seattle: 2023: 243, 2024: 183, 2025: 211 ordinances (all with MatterStatusName='Passed' and an enactment number). **THE TRAP**: passed Council Bills are RE-TYPED to Ordinance; the naive CB query returns junk (2025: 11 rows, ALL status 'Retired', all sharing one bulk clerk-retirement date; status-checked it is 0).
- **Date semantics**: `MatterPassedDate` = the date passage COMPLETED (mayor signature/attestation), NOT the council floor vote (CB 120985: floor vote 12/16, MatterPassedDate 12/22). Floor-vote dates live only in `/matters/{id}/histories`. The field `MatterEnactedDate` does not exist (HTTP 400); `MatterEnactmentDate` matches MatterPassedDate to the day.
- **Roll-call votes** (end-to-end): histories row where body='City Council' and passed-flag='Pass'; its MatterHistoryId IS the EventItemId; `/eventitems/{id}/votes` returns named per-member votes. Worked divided example: CB 121130 / Ord 127379 (consultant ethics disclosure), passed 6-2, Lin and Rivera opposed. Matters resolvable by MatterFile, MatterEnactmentNumber, or substringof(MatterTitle).
- **Roster**: `/officerecords` filtered to body 'City Council' + end-date >= today = exactly the 9 sitting members. `/persons` with active flag is UNUSABLE (237 rows incl. staff and system accounts).
- **Full text**: `/matters/{id}/texts/{version}` is title-level only; full ordinance text + fiscal notes are attachments (direct PDF/DOCX links).
- **King County differences**: type name is bare `'Ordinance'` (no parenthetical suffix), no 'Council Bill' type at all (37 KC types incl. Motion, R&R, district types). KC ordinances passed 2025 = 161. Vote vocabulary is 14 values (In Favor, Opposed, Excused, ...).

Coverage floor: 2015 (oldest MatterIntroDate 2015-01-26) - pre-2015 legislation is NOT in the API. Drift fingerprints: closed-year passage counts (Seattle 2024 = 183; KC 2025 = 161).
