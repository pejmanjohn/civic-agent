---
case: redmond-vs-kirkland-per-resident
surface: plugin
answer_mode: unsupported_with_path
session: fresh
---

Conclusion:

I can't answer this one from accepted sources, and I won't guess. No accepted budget or spending source covers the City of Redmond or the City of Kirkland yet — neither city is on the reviewed list for `washington.fit_filed_actuals` (the only accepted filed-actuals source for Washington cities), so there is no safe way to say which city government spends more per resident or to break down what each spends money on. What I CAN give you from accepted sources: both cities' official resident populations (the per-resident denominators are ready the moment a spending source exists) and each city's certified property-tax levy — a single revenue slice that must not be read as total spending. The official path to the real answer: each city's own adopted budget documents, and the State Auditor's Financial Intelligence Tool (https://portal.sao.wa.gov/FIT/), which publishes filed annual revenues and expenditures for every Washington local government — including both of these cities — on a comparable filed basis.

Numbers:

Accepted denominator context — official resident population (OFM April 1, 2025 estimates):

| City | Population (April 1, 2025) |
| --- | --- |
| Kirkland | 97,850 |
| Redmond | 82,380 |

Kirkland has roughly 19% more residents than Redmond.

Accepted revenue-slice context — certified city property-tax levies (DOR levy detail, amounts due; NOT spending, NOT the city budget):

| City levy line | 2024 | 2025 | 2025 rate / $1,000 AV |
| --- | --- | --- | --- |
| Redmond — regular levy (only city line) | $32,279,108 | $33,174,830 | $0.83466 |
| Kirkland — regular levy | $35,214,429 | $36,008,076 | $0.75969 |
| Kirkland — "Kirkland (no senior)" line | $7,628,691 | $7,933,807 | $0.16853 |
| Kirkland — city total (both lines) | $42,843,120 | $43,941,883 | — |

Do NOT divide those levies by population to manufacture a per-resident spending comparison. Property tax is one of several city revenue sources; a city's total spending is a different (and larger) figure, and comparing revenue slices tells you nothing reliable about who spends more.

How to read this:

- Why there is no answer yet: filed-actuals claims are limited to the reviewed governments in `washington.fit_filed_actuals` (Spokane, Tacoma, Walla Walla, Vancouver, Everett, King/Pierce/Snohomish counties, Sound Transit, KCRHA, plus two school districts). I checked the snapshot directly — neither Redmond nor Kirkland appears — and that source's rules forbid live-fetching non-reviewed governments.
- What the question needs, per city: a total-spending figure on the same accounting basis and year (numerator), a resident population (denominator — ready today from OFM), and a category/department breakdown for "what does each spend it on." The numerators and breakdowns are the missing pieces.
- Where to get it today: FIT (https://portal.sao.wa.gov/FIT/) lets you pull filed total revenues and expenditures for both cities on the same filed basis — the right surface for "who spends more per resident." For "what do they spend it on," use each city's adopted budget book, published on the cities' official sites (redmond.gov and kirklandwa.gov).
- Even with numbers in hand, mind service scope: the two cities do not necessarily deliver the same set of services with city dollars. One accepted-source hint: the King County levy rolls show a separate taxing district, "Fire Dist. #34-Redmond," levying $10,699,978 in 2025 in the Redmond area — a reminder that overlapping districts can carry costs in one city that sit inside the city budget in another. Raw per-resident totals can mislead without that scope check.
- If either city is a place you ask about often, the fix is structural: promoting Redmond and Kirkland onto the FIT reviewed list (adding their MCAGs to the `washington.fit_filed_actuals` snapshot) would make this exact question answerable with a full trace.

Trace:

- **Answer mode:** unsupported_with_path (recipe `budget_scale.cross_jurisdiction`: question -> recipe -> required claims -> available sources -> compatibility check -> mode; both spending numerators missing)
- **Attempted budget source:** `washington.fit_filed_actuals`, snapshot `milestone-2025-published-2026-06-30` — read `jurisdictions/washington/data/fit-filed-actuals/milestone-2025-published-2026-06-30/normalized/government-annual-totals.jsonl`; the 10 covered governments do not include Redmond or Kirkland; live FIT API fetch for non-reviewed governments is disallowed by the source card. Portal: https://portal.sao.wa.gov/FIT/
- **Population source:** `washington.ofm_population`, snapshot `2025-04-01` — read `jurisdictions/washington/data/ofm-population/2025-04-01/normalized/population-estimates.jsonl`, filter `value_kind="estimate"`, `estimate_date="2025-04-01"`, `row_type="city_town"`, `jurisdiction` in {Redmond, Kirkland}. Public source: https://ofm.wa.gov/data-research/population-demographics/estimates/april-1-official/
- **Population check:** 289 city_town rows in `summary.json`; known check Seattle 2025 = 816,600 reproduced exactly.
- **Levy context source:** `washington.dor_property_tax_levies`, snapshot `levies-due-2025` — read `jurisdictions/washington/data/dor-property-tax-levies/levies-due-2025/normalized/levy-detail.jsonl`, filter `district_type="city"`, `district_key` in {1703024 Redmond, 1703016 Kirkland}, `year_due` in {2024, 2025}; grain is one row per levy, so Kirkland's two lines are aggregated by `district_key` and named. Public source: https://dor.wa.gov/about/statistics-reports/data-statistics/local-taxing-district-levy-detail
- **Levy checks:** statewide 2025 total $18,450,110,007 and King County 2025 total $7,724,787,822 both reproduced exactly from the snapshot (match the source card's spot checks).
- **Caveats:** populations are resident estimates as of April 1, 2025 (not service population, households, or taxpayers); levies are certified amounts due per taxing district — not tax bills, not collections, not budgets, and never a proxy for total spending; no spending, budget, or category-breakdown claim is made for either city; city service responsibilities differ (separate districts such as Fire Dist. #34-Redmond appear on the levy rolls), so future per-resident comparisons will need a scope caveat even once spending sources exist.
