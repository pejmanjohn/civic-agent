# What grew in the Washington checkbook?

Washington agencies reported **$26.04 billion more in annual payments** in FY2026 than in FY2014, a 165.8% increase in current dollars. Direct payments to providers rose $18.30 billion, explaining 70.3% of the increase. Who appears as the provider changed over time.

The [Open Checkbook](https://fiscal.wa.gov/Spending/Checkbook.aspx) covers only part of state spending. In FY2025 it recorded $40.880 billion. Fiscal WA's [operating and capital spending report](https://fiscal.wa.gov/Spending/SpendHistFundYearChart.aspx) shows $85.266 billion in actual expenditures including transportation ($85,266,444 in thousands). The first figure is 47.9% as large. These systems have different coverage and timing. Internal payments can appear in the checkbook. Subtracting one from the other would not isolate omitted spending. The same report labels FY2026's $91.190 billion as the **enacted budget**. It cannot give an actual-spending share for FY2026.

The [official disclaimer](https://fiscal.wa.gov/Spending/DisclaimerWAVendorCB.pdf) excludes state employee salaries and benefits, payments exempt from disclosure under state and federal law, state apportionment payments to local school districts, state debt service, payments through other state payment systems, and revenue refunds. Examples of the fifth exclusion include lottery prizes, workers' compensation, payments made by higher education institutions and certain DSHS client and client service payments. Schools and universities can still receive payments. The files contain a Debt Service category ($23,056,806.15 in FY2026) and some benefit labels. We retain them. The disclaimer does not explain their exact scope.

## Three views of the same increase

Each column below ranks changes independently. Do not add the columns. A payment by the Health Care Authority to Molina contributes to all three views. Amounts are changes in billions of dollars from FY2014 to FY2026. The [SQL](findings.sql) uses every recipient, including any missing from a year's top 100.

| Category | Change | Paying agency | Change | Display recipient | Change |
|---|---:|---|---:|---|---:|
| Grants, benefits and client services | +21.726 | Health Care Authority | +11.303 | Molina Healthcare of Washington | +4.634 |
| Goods and services | +2.536 | Social and Health Services | +6.678 | Consumer Direct Care Network Washington | +3.087 |
| Capital outlays | +1.113 | Children, Youth, and Families | +1.734 | Coordinated Care of Washington | +1.851 |
| Personal service contracts | +0.658 | Commerce | +1.691 | Community Health Plan of Washington | +1.251 |
| Travel | +0.028 | Transportation | +1.529 | UnitedHealthcare of Washington | +1.244 |
| Remaining categories combined | -0.021 | Military Department | +0.561 | Wellpoint Washington including Amerigroup | +1.124 |

Grants, benefits and client services accounted for 83.4% of the increase. Direct provider payments alone went from $9.396 billion to $27.697 billion. Some new rows replace older names or duties. A missing recipient in the starting year means no matching payment under that name. It says nothing about how much Washington previously spent on the service.

## Five findings and their limits

The first five queries in [findings.sql](findings.sql) correspond to these findings in order. They return cents. All official records and the supporting sources below were checked December 23, 2026.

1. **Five Apple Health plans received $13.220 billion in direct provider payments from the Health Care Authority in FY2026.** That is 31.7% of the entire checkbook. The same ten raw names, including Amerigroup, accounted for $3.070 billion in FY2014. The $10.150 billion increase equals 39.0% of statewide growth. The [authority's external review](https://www.hca.wa.gov/assets/billers-and-providers/eqr-technical-report-2025.pdf), executive summary, names the five plans and confirms Amerigroup became Wellpoint. It describes Medicaid, CHIP, behavioral health and integrated benefits, with statewide integration since January 2020. The [2025 program report](https://www.hca.wa.gov/assets/program/mcpar-imc-2025-revised.pdf) confirms the roster. The checkbook has no program, enrollment, service period or capitation field. This is a measure of payments **to those plans**. A Medicaid-only total, changes in rates or enrollment, and the amount attributable to integration cannot be isolated here. [Coordinated Care's issuer notice](https://www.coordinatedcarehealth.com/) distinguishes Coordinated Care Corporation from Coordinated Care of Washington. Adding the former's $515,082,235.77 of FY2014 direct payments as a sensitivity check lowers the increase to $9.634 billion, or 37.0%. This does not establish the historical program or merge the two companies.

2. **A change in home care payroll explains why a new multibillion-dollar recipient appeared.** DSHS made $1.674 billion in direct provider payments to Public Partnerships in FY2021. In FY2022 it recorded $1.391 billion there and $477.8 million at Consumer Direct. In FY2023 those amounts were $9.3 million and $2.102 billion. Together they went from $1.868 billion to $2.111 billion, an increase of $242.8 million while the Consumer Direct line alone rose $1.624 billion. By FY2026 Consumer Direct received $3.083 billion in DSHS direct payments. The [Legislature](https://lawfilesext.leg.wa.gov/biennium/2017-18/Pdf/Bill%20Reports/Senate/6199-S.E%20SBR%20FBR%2018.pdf) describes the earlier individual contracts. [DSHS's webinar](https://www.dshs.wa.gov/sites/default/files/ALTSA/stakeholders/documents/CDE/12_15_20_Public_Webinar_FINAL.pdf) identifies Public Partnerships with IPOne. Its [transition guidance](https://www.dshs.wa.gov/sites/default/files/2026-04/Condensed%2520CDE%2520Questions%2520and%2520Answers.pdf) and [current employer page](https://www.dshs.wa.gov/adult-and-aging-services/information-long-term-care-professionals-and-providers/consumer-directed-employer) document the shift to Consumer Direct. A much earlier break is visible too. Public Partnerships went from $111,805.61 in February 2016 to $69,838,547.77 in April as distinct DSHS direct-provider names in the cache fell from 30,462 to 13,997. That timing is consistent with payroll consolidation. We cannot identify which earlier payees were individual home care workers, or how much of the change represents new services. Never add these two names to the plan total and label it Medicaid.

3. **One state insurance account received 61.9% of the children's department's payments in the first five months of FY2027.** Two entries, $715,767,252.83 in July and $481,429,802.99 in October, account for $1,197,197,055.82 of $1,932,754,042.66. The full prior year's insurance entries for that account were $102,929,250.20. [Enterprise Services](https://des.wa.gov/policies-legal/risk-management/state-agency-self-insurance-liability-program) explains how agencies fund state self-insurance. The checkbook does not establish the cause of these particular entries or what individual claimants received. Do not annualize July through November.

4. **A payment to a contractor can include aid that reaches thousands of businesses.** Commerce recorded $238,882,943.21 under grants, benefits and client services for Submittable in FY2021 and $3,136,943.40 the next year. In May 2021 [Commerce announced](https://www.commerce.wa.gov/commerce-awards-234-million-in-fourth-round-of-working-wa-small-business-grants/) $234 million in pandemic grants for 11,697 businesses and named Submittable and Payoneer as distribution contractors. The announcement supports the role, but the figures differ. The checkbook cannot identify the exact COVID share or contractor fee. Commerce payments overall rose from $518.2 million in FY2020 to $1.737 billion in FY2021. A temporary grant round cannot explain the entire change through FY2026.

5. **Ninety agencies recorded $238,143,125.46 under one U.S. Bank purchasing card name in FY2026.** The 54 subcategories included $109,724,844.45 of supplies and materials. [Enterprise Services](https://des.wa.gov/purchase/purchase-cards) describes the program. The card name can obscure the merchant. Counting the entire sum as banking fees would be misleading.

## Other breaks in the series

- [The behavioral health transfer law](https://lawfilesext.leg.wa.gov/biennium/2017-18/Pdf/Bills/Session%20Laws/House/1388-S.SL.pdf) moved purchasing duties from DSHS to the Health Care Authority and licensing responsibilities to Health in July 2018. [The children's department law](https://lawfilesext.leg.wa.gov/biennium/2017-18/Pdf/Bills/Session%20Laws/House/1661-S2.SL.pdf), sections 802–804 and 825–826, moved early learning and child welfare in July 2018 and juvenile justice in July 2019. From FY2018 to FY2019 DSHS fell $420.7 million, the authority rose $1.094 billion and the new department reported $545.0 million. Combining these three agencies with Early Learning and Health gives $15.141 billion then $16.162 billion. Transfers between these agencies can themselves appear as payments. The combined figure does not eliminate them.
- The generic King County label jumped from $61.3 million in FY2024 to $532.7 million in FY2026. Four separately named county accounts had $429.4 million in FY2024 and no entries in FY2026. Together the five names rose from $490.7 million to $532.7 million. This suggests a reporting change. Separate county accounts stay separate because the checkbook supplies no crosswalk.
- Subobject EB changed from Communications ($133.3 million in FY2017) to Communications/Telecommunications ($116.8 million in FY2018). The same code stayed in Goods and Services. This label change cannot explain an increase in the checkbook total. No estimate of a reporting-only share of statewide growth is defensible from these files.

## Build without personal names

Run `python3 pipeline/build.py` from the repository root. The public file contains the same columns as the private extract. When the private extract exists, the builder applies the same privacy rule before inserting rows. Both routes produce the same database.

We keep only organization names. For each year, agency, category and subcategory, we combine all other rows under `Name withheld (may be a person)`. We add amounts in integer cents, including credits. Sum `payments` for the source row count. Counting rows or distinct names in the public file gives a different number.

We rank the annual top 100 before combining withheld entries. The shared label can therefore appear once for several entries in the same year. It represents only the withheld entries in that top 100, not all withheld payments. The search summary in `vendor_privacy.json` counts names over the search threshold before combining them.

## Rebuild and verify as a maintainer

Keep the workbooks and private cache outside the repository. The extractor writes the private detail file only under the ignored `build/` folder. Never upload that folder or a list of withheld spellings or their hashes. After a review, regenerate the source including the annual rankings. If only the public detail and search summary need rebuilding, use `python3 pipeline/public_payments.py`.

Run from the repository root with Python 3.10 or newer. The read-only cache contains the seven XLSX downloads and the database made by the two-sheet parser. The inputs are pinned to this release. A later monthly refresh requires a new worksheet count, cent totals and dashboard review.

```sh
python3 -B pipeline/sources/state_payments/extract.py
python3 -B pipeline/sources/state_payments/verify.py
python3 pipeline/check_privacy.py --all > build/privacy-locations.txt
python3 pipeline/build.py
sqlite3 -readonly build/public-money.db < pipeline/sources/state_payments/findings.sql
```

The final command needs a database built by the shared pipeline. To reproduce the two monthly observations and the EB label change, run these against the **source** database in read-only mode.

```sql
SELECT calendar_month, count(DISTINCT vendor_name),
       sum(CASE WHEN vendor_name='PUBLIC PARTNERSHIPS LLC' THEN round(amount*100) END) AS cents
FROM payments WHERE agency_code='300' AND subcategory='Direct Payments to Providers'
AND calendar_month BETWEEN '2016-02' AND '2016-04' GROUP BY 1;

SELECT calendar_month, amount FROM payments WHERE agency_code='307'
AND fiscal_year=2027 AND vendor_name='DES RISK MGMT SELF INSUR CLAIM'
AND subcategory='Insurance';

SELECT fiscal_year, category, subcategory, sum(round(amount*100)) AS cents
FROM payments WHERE subobject_code='EB' AND fiscal_year IN (2017,2018) GROUP BY 1,2,3;
```

The private detail file preserves case, spelling, punctuation, truncation and interior spacing from column J. Only field padding is stripped. The cache collapses consecutive spaces and sometimes loses leading zeros in agency codes. The extractor restores the published name for every row, pads numeric codes to three digits, and orders years newest first so the shared loader retains the latest agency title. Both CSVs keep the original year's agency title. The payment count is the number of source rows, which can already group transactions.

The alias table classifies **245 display names covering 260 raw labels**. It covers 242 of the top 250 raw names by all-period net dollars. Eight are left as published because the name is ambiguous, a reliable kind could not be verified or the allowed kinds lack a federal category. The figures flag federal recipients separately. An ellipsis preserves an unresolved ending. Kinds describe the role indicated by the name, payments and linked sources, not a corporate registration or a finding about who ultimately kept the money. Null flags mean no special role was established. No fuzzy matching is used. Separate departments, different legal entities and payroll successors remain distinct. Display names do not replace raw names in the database.

The 25 largest agencies are fixed across all 14 years. The top 100 recipients are ranked independently each year. Missing from the top 100 does not mean zero. Each measure is a separate view. The partial year ends in November 2026. The checkbook is unaudited.

## Release checks

The supplied benchmarks are rounded billions. Independently summing column K of each sheet, summing the read-only database and reading back the output gave identical cents. Each year also rounds to the supplied benchmark.

| FY | Source rows | Output groups | XLSX dollars | Database and output dollars | Supplied billions |
|---|---:|---:|---:|---:|---:|
| 2014 | 783,330 | 204,720 | 15,706,773,287.75 | 15,706,773,287.75 | 15.71 |
| 2015 | 812,514 | 205,438 | 18,142,180,047.15 | 18,142,180,047.15 | 18.14 |
| 2016 | 792,711 | 210,855 | 18,419,780,569.52 | 18,419,780,569.52 | 18.42 |
| 2017 | 645,085 | 191,153 | 20,086,138,242.45 | 20,086,138,242.45 | 20.09 |
| 2018 | 616,329 | 174,261 | 20,431,537,992.56 | 20,431,537,992.56 | 20.43 |
| 2019 | 616,825 | 181,220 | 21,701,079,323.48 | 21,701,079,323.48 | 21.70 |
| 2020 | 555,203 | 159,147 | 23,381,861,247.02 | 23,381,861,247.02 | 23.38 |
| 2021 | 426,264 | 99,712 | 28,615,073,000.13 | 28,615,073,000.13 | 28.62 |
| 2022 | 451,029 | 112,065 | 29,535,369,459.65 | 29,535,369,459.65 | 29.54 |
| 2023 | 484,824 | 143,318 | 33,711,812,451.38 | 33,711,812,451.38 | 33.71 |
| 2024 | 496,769 | 152,567 | 34,960,860,261.78 | 34,960,860,261.78 | 34.96 |
| 2025 | 499,939 | 151,188 | 40,879,535,891.13 | 40,879,535,891.13 | 40.88 |
| 2026 | 466,526 | 128,776 | 41,745,707,965.05 | 41,745,707,965.05 | 41.75 |
| 2027 | 201,626 | 85,459 | 20,968,239,117.52 | 20,968,239,117.52 | 20.97 |

Fiscal WA's embedded reports show rounded dollars. The table uses the cent amounts behind each unfiltered Total Dollars visual. Five biennia match exactly. For the two earlier reports the Agencies Ranked data account for the entire difference. The Charter School Commission adds $360,043.09 and the Turf Grass Seed Commission adds $3,362.12 in 2013–15. The Charter School Commission adds $578,196.08 in 2015–17. The workbooks lack those rows. We do not add them to the data.

| Biennium | Workbook dollars | Dashboard dollars | Dashboard only |
|---|---:|---:|---:|
| [2013–15](https://fiscal.wa.gov/Spending/Checkbook1315.aspx) | 33,848,953,334.90 | 33,849,316,740.11 | 363,405.21 |
| [2015–17](https://fiscal.wa.gov/Spending/Checkbook1517.aspx) | 38,505,918,811.97 | 38,506,497,008.05 | 578,196.08 |
| [2017–19](https://fiscal.wa.gov/Spending/Checkbook1719.aspx) | 42,132,617,316.04 | 42,132,617,316.04 | 0.00 |
| [2019–21](https://fiscal.wa.gov/Spending/Checkbook1921.aspx) | 51,996,934,247.15 | 51,996,934,247.15 | 0.00 |
| [2021–23](https://fiscal.wa.gov/Spending/Checkbook2123.aspx) | 63,247,181,911.03 | 63,247,181,911.03 | 0.00 |
| [2023–25](https://fiscal.wa.gov/Spending/Checkbook2325.aspx) | 75,840,396,152.91 | 75,840,396,152.91 | 0.00 |
| [2025–27 through November 2026](https://fiscal.wa.gov/Spending/Checkbook.aspx) | 62,713,947,082.57 | 62,713,947,082.57 | 0.00 |

Across 7,848,974 rows the source and output both total $368,285,948,856.57. All 2,199,879 private detail groups match the 2,191,377 corresponding cache groups after applying the same agency padding and whitespace conventions. The difference is 8,502 groups split by interior name spacing. The private extract has 443,816 raw labels. The public file contains 708,442 groups and 56,243 labels including the shared label. The six measures contain 6,006 figures. All 418 FY2027 figures are partial.
