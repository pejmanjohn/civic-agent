---
case: sound-transit-car-tabs
surface: repo-skills+lane2
answer_mode: exact
session: fresh
---

**Conclusion:** In 2024 — the most recent complete filed year — Sound Transit took in about **$2.60 billion** in total revenues and spent about **$1.39 billion** in total expenditures, as filed with the Washington State Auditor. Its early-cycle 2025 filing shows roughly **$2.92 billion** in and **$1.48 billion** out. Revenues have consistently run well above expenditures on this basis: the agency collects taxes (including the car-tab MVET you pay, plus sales tax and other sources) ahead of a multi-decade capital construction program, so the gap largely reflects money being banked and bonded against future light-rail and transit buildout — not surplus being left idle. Note this filed-actuals basis excludes internal service funds and is not the same as Sound Transit's much larger adopted budget figures, which include capital project authority.

**Numbers** (filed actual totals, rounded to $ millions; Sound Transit files in round thousands):

| Year | Total revenues | Total expenditures |
|---|---:|---:|
| 2015 | $910 | $354 |
| 2016 | $970 | $423 |
| 2017 | $1,674 | $738 |
| 2018 | $1,987 | $537 |
| 2019 | $2,150 | $596 |
| 2020 | $2,131 | $616 |
| 2021 | $2,399 | $699 |
| 2022 | $2,554 | $762 |
| 2023 | $2,616 | $1,219 |
| 2024 | $2,599 | $1,385 |
| 2025* | $2,918 | $1,482 |

*2025 is from the early filing cycle — treat as preliminary. The 2017 revenue jump reflects the ST3 taxes (approved Nov 2016) coming online; expenditures roughly doubled from 2022 to 2024 as major construction ramped up.

**How to read this:** These are **actual revenues and expenditures as filed** with the State Auditor — not Sound Transit's budget, and not checkbook transactions. What I can't tell you from this reviewed source is the *breakdown* — how much of revenue comes specifically from car tabs (MVET) versus sales tax, property tax, grants, and fares, or what the spending buys. That category detail isn't a reviewed claim here; for it, see Sound Transit's adopted budget and financial plan documents and the FIT portal's category views (https://portal.sao.wa.gov/FIT/). Your car tabs are one of several ST3/ST2 voter-approved revenue streams flowing into these totals.

**Trace:**
- **Source card:** `washington.fit_filed_actuals` (FIT Filed Annual Actuals, reviewed governments)
- **Provider / public source:** Washington State Auditor's Office Financial Intelligence Tool — https://portal.sao.wa.gov/FIT/
- **Snapshot:** `milestone-2025-published-2026-06-30` (FIT milestone Snapshot 33, published 2026-06-30), read from `jurisdictions/washington/data/fit-filed-actuals/milestone-2025-published-2026-06-30/normalized/government-annual-totals.jsonl`
- **Data-through:** filed years 2015–2024 complete; 2025 early-cycle partial
- **Grain:** government × year totals (`government = "Sound Transit"`, MCAG 0987)
- **Measure:** `total_revenues`, `total_expenditures`
- **Amount basis:** FIT headline basis (`filed_actuals_excl_internal_service`); Sound Transit files in round thousands
- **Check:** snapshot spot check passed — Sound Transit 2024 revenues = $2,599,304,000 matches `summary.json` fingerprint; file row count 110 matches summary
- **Caveats:** filed actuals, not budget or checkbook; no vendor/category detail at this grain; revenue-vs-expenditure gap should not be read as waste or surplus without the capital-plan context; 2025 preliminary
- **Lane-2 citations:** none used

**Answer mode:** `exact` — the totals question is fully answered by the accepted source; the car-tab share of revenue is explicitly flagged as outside the reviewed claim, with the official path named.
