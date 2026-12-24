-- Seattle's electric or gas utility compared with police and fire together.
SELECT SUM(CASE WHEN category = 'Electric or gas utility' THEN value END) AS utility,
       SUM(CASE WHEN category IN ('Police and sheriff','Fire and emergency medical services')
                THEN value END) AS police_and_fire
FROM figures
WHERE government_id = 'city:seattle' AND period = '2024' AND measure_id = 'sao_spending';

-- Spokane's two largest service categories.
SELECT category, value FROM figures
WHERE government_id = 'city:spokane' AND period = '2024'
  AND measure_id = 'sao_spending' AND category <> ''
ORDER BY value DESC LIMIT 2;

-- Bellevue utility bills compared with two large sources of tax revenue.
SELECT category, value FROM figures
WHERE government_id = 'city:bellevue' AND period = '2024' AND measure_id = 'sao_revenue'
  AND category IN ('Utility charges','Property tax','Sales and use tax')
ORDER BY value DESC;

-- Residents living outside incorporated cities and towns.
SELECT a.government_id, a.value AS outside_cities, b.value AS all_residents,
       ROUND(100.0 * a.value / b.value, 1) AS percent_outside
FROM figures a JOIN figures b USING (government_id, period_type, period)
WHERE a.government_id IN ('county:king','county:pierce') AND a.period = '2026'
  AND a.measure_id = 'population_unincorporated' AND b.measure_id = 'population'
  AND a.category = '' AND b.category = '';

-- These two governments provide different services. Both use GAAP and end the year on December 31.
SELECT g.name, f.value FROM figures f JOIN governments g ON g.id = f.government_id
WHERE f.government_id IN ('special:1800','county:pierce') AND f.period = '2024'
  AND f.measure_id = 'sao_spending' AND f.category = ''
ORDER BY f.value DESC;
