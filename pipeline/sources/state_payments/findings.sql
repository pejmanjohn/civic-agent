-- Run against build/public-money.db. Each query counts source amounts once.
-- 1. HCA direct provider payments to the five current Apple Health plans.
-- Keep Coordinated Care Corporation separate to show sensitivity to historical scope.
SELECT fiscal_year,
       CASE WHEN vendor = 'COORDINATED CARE CORPORATION' THEN 'separate corporation'
            ELSE 'five plans' END AS cohort,
       sum(CAST(round(amount * 100) AS INTEGER)) AS cents
FROM payments
WHERE agency_code = '107' AND subcategory = 'Direct Payments to Providers'
  AND vendor IN ('MOLINA HEALTHCARE OF WASHINGTON', 'MOLINA HEALTHCARE OF WA INC',
                 'COMMUNITY HEALTH PLAN OF WASHING', 'COMMUNITY HEALTH PLAN OF WASH',
                 'UNITED HEALTH CARE OF WASHINGTON', 'UNITEDHEALTHCARE OF WASHINGTON',
                 'COORDINATED CARE OF WASHINGTON I', 'COORDINATED CARE OF WA INC',
                 'AMERIGROUP WASHINGTON INC', 'WELLPOINT WASHINGTON INC',
                 'COORDINATED CARE CORPORATION')
GROUP BY 1, 2 ORDER BY 1, 2;

-- 2. Two different payroll intermediaries. No assumption that every dollar is wages.
SELECT fiscal_year, CASE WHEN vendor = 'PUBLIC PARTNERSHIPS LLC'
                         THEN 'Public Partnerships' ELSE 'Consumer Direct' END AS recipient,
       sum(CAST(round(amount * 100) AS INTEGER)) AS cents
FROM payments
WHERE agency_code = '300' AND subcategory = 'Direct Payments to Providers'
  AND vendor IN ('PUBLIC PARTNERSHIPS LLC', 'CONSUMER DIRECT CARE NETWORK WAS',
                 'CONSUMER DIRECT CARE NETWORK WA')
GROUP BY 1, 2 ORDER BY 1, 2;

-- 3. Payments to a state insurance account, including the five months of FY2027.
SELECT fiscal_year, sum(CAST(round(amount * 100) AS INTEGER)) AS all_dcyf_cents,
       sum(CASE WHEN vendor = 'DES RISK MGMT SELF INSUR CLAIM' AND subcategory = 'Insurance'
                THEN CAST(round(amount * 100) AS INTEGER) ELSE 0 END) AS insurance_cents
FROM payments WHERE agency_code = '307' AND fiscal_year IN (2026, 2027)
GROUP BY 1 ORDER BY 1;

-- 4. Commerce payments through a pandemic grant contractor.
SELECT fiscal_year, subcategory, sum(CAST(round(amount * 100) AS INTEGER)) AS cents
FROM payments WHERE agency_code = '103' AND vendor = 'SUBMITTABLE HOLDINGS INC'
GROUP BY 1, 2 ORDER BY 1, 2;

-- 5. The purchase card program covers many agencies and types of goods and services.
SELECT fiscal_year, count(DISTINCT agency_code) AS agencies, count(DISTINCT subcategory) AS types,
       sum(CAST(round(amount * 100) AS INTEGER)) AS cents,
       sum(CASE WHEN subcategory = 'Supplies and Materials'
                THEN CAST(round(amount * 100) AS INTEGER) ELSE 0 END) AS supply_cents
FROM payments WHERE vendor = 'US BANK PURCHASING CARD PROGRAM' AND fiscal_year = 2026
GROUP BY 1;

-- Reproduce the three growth rankings from all rows, including recipients outside each top 100.
-- Bind the vendor aliases with the SQLite shell's readfile function if grouping display names.
SELECT category, sum(CAST(round(amount * 100) AS INTEGER) *
       CASE fiscal_year WHEN 2026 THEN 1 ELSE -1 END) AS change_cents
FROM payments WHERE fiscal_year IN (2014, 2026) GROUP BY 1 ORDER BY 2 DESC;

SELECT agency_code, agency, sum(CAST(round(amount * 100) AS INTEGER) *
       CASE fiscal_year WHEN 2026 THEN 1 ELSE -1 END) AS change_cents
FROM payments WHERE fiscal_year IN (2014, 2026) GROUP BY 1, 2 ORDER BY 3 DESC;

-- This last query uses the sqlite3 shell from the repository root.
WITH alias AS MATERIALIZED (
    SELECT n.value AS raw, a.value ->> 'display_name' AS display
    FROM json_each(readfile('pipeline/sources/state_payments/vendor_aliases.json')) a,
         json_each(a.value, '$.raw_names') n
)
SELECT coalesce(alias.display, p.vendor) AS payee,
       sum(CAST(round(amount * 100) AS INTEGER) *
       CASE fiscal_year WHEN 2026 THEN 1 ELSE -1 END) AS change_cents
FROM payments p LEFT JOIN alias ON alias.raw = p.vendor
WHERE p.vendor <> 'Name withheld (may be a person)'
  AND fiscal_year IN (2014, 2026) GROUP BY 1 ORDER BY 2 DESC LIMIT 15;
