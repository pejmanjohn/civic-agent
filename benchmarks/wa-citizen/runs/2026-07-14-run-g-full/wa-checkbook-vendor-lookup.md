---
case: wa-checkbook-vendor-lookup
surface: plugin
answer_mode: needs_refresh
session: fresh
---

Conclusion:

I cannot yet give you a confident "last year" (calendar 2025 or state fiscal year 2025) vendor ranking, and the reason matters: while checking the data before answering, I found that the managed local checkbook database — and the checked-in hosted aggregates built the same way — ingested only the FIRST fiscal-year worksheet of each official Fiscal WA biennium workbook. State fiscal year 2025 (July 2024–June 2025) lives in the second sheet ("FY 2025", ~499,939 payment rows) of `VendorPayments2325.xlsx` and was never loaded, so January–June 2025 is missing from every accepted answering surface. The repo's own validation passes because its checks track the same first-sheet counts. Until the ingest is fixed and refreshed, this answer is `needs_refresh` for the "last year" frame.

What I CAN answer confidently is the most recent published 11 months — July 2025 through May 2026 (state fiscal year 2026 through May, which is the entire 2025-27 biennium-to-date; I verified the workbook's "FY 2027" sheet is still header-only, so this slice is complete as published). Over that period, Washington state's biggest vendor payments went overwhelmingly to Medicaid (Apple Health) managed-care organizations paid by the Health Care Authority, led by Molina Healthcare of Washington at about $5.68 billion.

Numbers:

Top 10 vendors by actual state vendor payments, July 2025 – May 2026 (11 months, complete as published):

| Rank | Vendor | Payments | Primarily paid by |
|---:|---|---:|---|
| 1 | Molina Healthcare of Washington | $5,675,796,311 | Health Care Authority |
| 2 | Consumer Direct Care Network WAS | $2,799,289,790 | Social and Health Services |
| 3 | Community Health Plan of Washington | $2,036,238,691 | Health Care Authority |
| 4 | Coordinated Care of Washington | $1,731,855,603 | Health Care Authority |
| 5 | United Health Care of Washington | $1,623,227,348 | Health Care Authority |
| 6 | Wellpoint Washington Inc | $1,431,491,405 | Health Care Authority |
| 7 | Clark Construction LLC | $474,772,385 | Transportation |
| 8 | King County | $420,582,212 | Commerce ($101.9M), HCA ($97.2M), DCYF ($55.5M), others |
| 9 | Public Consulting Group Inc | $303,180,556 | Health Care Authority |
| 10 | Skanska USA Civil West CA Dist | $242,719,502 | Transportation |

Slice context: $38,465,185,860 in total vendor payments across 423,279 payment rows and 67,880 distinct vendors for the period. The top-10 table above matches the checked-in hosted aggregate snapshot (`vendor-totals.jsonl`, 2025-27 rows) exactly.

How to read this:

- These are actual vendor payments (checks out the door), not budget authority, contract awards, invoices, payroll, or any judgment about value received.
- The top six rows are largely pass-throughs: Molina, Community Health Plan, Coordinated Care, United, and Wellpoint are Apple Health (Medicaid) managed-care plans paid per-member by the Health Care Authority, and Consumer Direct is the state's home-care employer for individual providers paid via DSHS. The money continues on to clinics, hospitals, and care workers.
- "Last year" precisely: if you mean state fiscal year 2025 (July 2024–June 2025) or calendar 2025, the accepted sources cannot answer confidently today because of the ingest gap described above. The period I reported (July 2025–May 2026) is the most recent fully-published window and is internally sound.
- Refresh path (repo): fix `jurisdictions/washington/scripts/extract_open_checkbook.py` (`first_sheet_path` reads only the first worksheet) to ingest every fiscal-year sheet, then run `python3 scripts/source_data.py refresh washington.open_checkbook`, then re-run the vendor ranking filtered to `fiscal_year = 2025` or `calendar_month BETWEEN '2025-01' AND '2025-12'`. Note the fix also affects historical "biennium" aggregates, which currently contain only each biennium's first fiscal year.
- Official path (citizen): the state's own Open Checkbook dashboard at https://fiscal.wa.gov/Spending/Checkbook.aspx can display fiscal year 2025 vendor payments today, and the official workbook https://fiscal.wa.gov/Spending/VendorPayments2325.xlsx contains the full FY 2025 detail in its "FY 2025" sheet.

Trace:

- **Source card:** `washington.open_checkbook` (Fiscal WA Open Checkbook, managed local SQLite DB)
- **Public source:** https://fiscal.wa.gov/Spending/Checkbook.aspx ; current official file https://fiscal.wa.gov/Spending/VendorPayments2527.xlsx ; FY2025-bearing file https://fiscal.wa.gov/Spending/VendorPayments2325.xlsx
- **Storage:** managed_local_db at `~/.civic-agent/data/sources/washington/open_checkbook/open_checkbook.sqlite`; manifest built 2026-07-14T05:17:06+00:00; `data_through = 2026-05` ("Payments through May 2026")
- **Snapshot cross-check:** hosted aggregates `jurisdictions/washington/data/open-checkbook/2025-27-through-2026-05/aggregates/vendor-totals.jsonl` and `summary.json` (2025-27 total $38,465,185,859.87; category/agency/monthly reconciliation passes)
- **Grain:** vendor (agency attribution at vendor x agency grain)
- **Measure:** sum(amount), actual vendor payments in dollars
- **Filters/query logic:** `python3 scripts/source_data.py --json query washington.open_checkbook vendor_totals --param biennium=2025-27 --param limit=10`; agency attribution via SQLite `SELECT vendor_name, agency_name, SUM(amount) FROM payments WHERE biennium='2025-27' AND vendor_name IN (top 10) GROUP BY vendor_name, agency_name`; slice totals via `SELECT COUNT(DISTINCT vendor_name), SUM(amount), COUNT(*) FROM payments WHERE biennium='2025-27'`
- **Check:** manifest payment_rows 4,118,650 across 7 source files; 2025-27 slice = 423,279 rows, $38,465,185,860, matching hosted snapshot; `source_data.py validate` passes all checks. Gap evidence: XLSX sheet inspection shows every biennium workbook has two fiscal-year sheets (e.g. `VendorPayments2325.xlsx` = "FY 2024" + "FY 2025"); the DB contains only first-sheet fiscal years (per-biennium min/max fiscal_year identical); the skipped "FY 2025" sheet holds 499,940 rows (incl. header); the "FY 2027" sheet holds 1 row (header only), so the reported 2025-27 slice is complete as published
- **Caveats:** `needs_refresh` for the asked "last year" frame — FY2025 / Jan–Jun 2025 payments are absent from all accepted surfaces until the multi-sheet ingest fix and refresh; reported numbers cover July 2025–May 2026 only (11 months, in-progress biennium); actual vendor payments, never budget authority, revenue, contract terms, payroll, staffing, or outcomes; managed-care totals are pass-through premiums, not state agency operating costs
