# Reproducing the long view

Run these from the checkout root. The extractors use the standard library and the shared source readers in this checkout. Set SSL_CERT_FILE to a current CA bundle if Python needs it. Build the OFM population source first on a fresh checkout without its data files.

```sh
python3 -B pipeline/sources/prices_and_incomes/extract.py
python3 -B pipeline/sources/prices_and_incomes/test_prices.py
python3 -B pipeline/sources/state_history/extract.py
python3 -B pipeline/sources/state_history/long_view.py
python3 pipeline/build.py
```

The growth script prints starting amount, ending amount, increase, price effect, population effect, remainder and percent growth. Dollar amounts are billions. It also calculates the remainder by function or revenue source and verifies it using per-person amounts. Read governmental fund statements separately from Fiscal WA's budgeted, Outlook and General Fund-State series. Budgeted describes the funds included. Only actual expenditures enter the history.

## Using the chart data

Use the same period type and label to join fiscal and school years. For a county or city, change the population geography and keep the national index under Washington. The existing calendar measure belongs to the OFM source. The unique fiscal and school measure ID is population_april. Both FY2026 and 2025-26 use April 1, 2026.

```sql
SELECT c.period_type, c.period, c.value AS cpi_us, c.status, p.value AS population, n.note
FROM figures AS c
JOIN figures AS p USING (period_type, period)
LEFT JOIN notes AS n
  ON n.government_id = c.government_id AND n.measure_id = c.measure_id
  AND n.category = c.category AND n.period = c.period
WHERE c.government_id = 'wa' AND c.measure_id = 'cpi_us'
  AND p.government_id = 'wa' AND p.measure_id = 'population_april'
  AND p.value > 0 AND c.period_type IN ('fiscal_year', 'school_year')
ORDER BY c.period_type, c.period;
```

In Python, display the result of price_note(start, end) when present. The numeric helpers adjust and keep_up return unrounded amounts. No price is filled in for October 2025. Provisional US and Seattle comparisons use the ratio of matching monthly averages applied to the previous full year's index. Calendar series use the official BLS annual averages.

## Updating checked transcriptions

The source manifests give the public URLs. A changed hash calls for reviewing the edition, its units, period boundaries and labels before refreshing the checked inputs.

- OFM Schedules 4, 5, 25 and 26 are transcribed in ofm_schedules.csv. Use PDF pages 298–301 and 322–323 of the 2017 edition, and 355, 357 and 376–377 of the 2026 edition. Amounts are millions except FTE. The extract checks all 65 overlapping FY2017 lines. The annual fund balance note pages and amounts in thousands are in ofm_reports.json.
- census_xls.csv contains the Washington state amount column from binary Excel releases. Use the second worksheet for 1999 and the Washington column in the 2007–11 sheets. Other editions use the source text or workbook directly.
- The income folder's ofm_1989_2010.csv holds the complete one-page historical reference table. Keep this series break at 2011. City survey medians use five-year windows.
- ERFC and CFC history rows are read directly from the checked PDF editions. Check the last actual column before updating. The most recent child care value is still a forecast in the November 2026 edition.
