# Build data

The build writes SQLite databases and static JSON under `build/`. IDs are addresses without the leading slash. A measure ID appends its local name to its source ID. For example, `wa/spending-cities-and-counties/sao_spending` comes from `wa/spending-cities-and-counties`.

## us.db

Integer keys are local to a single build. JSON columns contain UTF-8 text. Search uses lowercase ASCII words separated by spaces.

| Table | Columns |
| --- | --- |
| places | pk INTEGER PRIMARY KEY, id UNIQUE, name, kind, state, county (place IDs separated by pipes), population, population_year, lat, lon, website, census_id, geoid, nces_id, function, active (0 or 1) |
| aliases | name, place INTEGER, PRIMARY KEY(name,place). Look up a word prefix with a range on name. |
| counties | county INTEGER, place INTEGER, PRIMARY KEY(county,place) |
| records | id PRIMARY KEY, json (the record file) |
| sources | pk INTEGER PRIMARY KEY, id UNIQUE, place INTEGER, title, publisher, url, retrieved, covers, leaves_out, updates |
| measures | pk INTEGER PRIMARY KEY, id UNIQUE, source INTEGER, record, label, unit, basis, definition, same_as, topic |
| links | place INTEGER, record, source INTEGER, none, see |
| coverage | place INTEGER, record, source INTEGER, own (loaded, link, none), first_period, last_period, national (0 or 1), elsewhere |
| figures | place INTEGER, measure INTEGER, category, period_type, period, value, status, through, doc. National publications only. |
| entries | source INTEGER, id, place INTEGER, record, date, until, title, text, status, url, doc, location |
| cards | id TEXT PRIMARY KEY, json |

Each card has `id, name, kind, state, county, population, website, squares, about, lit`. The keys of `squares` are applicable record names. An empty object for a record means no source has covered it. A filled object has `own, first_period, last_period, sources, national, elsewhere`. Source IDs in a card are strings. The about object follows the same format. Only loaded local and state records count toward lit. Coverage has one row per contributing source, including national sources. No row means no coverage. The national rows have own set to none.

## State databases

`wa.db` uses text IDs. The tables are `governments, sources, measures, figures, notes, agencies, vendors, payment_kinds, payment_rows`. The payments view joins the four payment tables. See [the schema](../engine/build.py) for columns. The figures key is `government_id, measure_id, category, period_type, period`. The last day covered is `data_through`. A source can cover many places. The identifiers for national measures start with `us/`.

The separate `leads(place INTEGER, record, topic, title, url, updated)` table contains machine-found links. Each card includes up to five recent leads as `leads`, with those fields except place and a status of "found by machine, not checked". A lead never counts as a source or changes a square.

## Static files

The site loads JSON from `build/site`. Each row below describes one file or family of files. The HTML build reads IDs as strings and never joins on a display name.

| File | Contents |
| --- | --- |
| cards/{address}.json | The matching card from us.db for a state, country, or place with its own link or record |
| manifest.json | build_date, counts, vendor_privacy, and files keyed by relative path with byte sizes |
| answers.json | List of slug, topic, question, answer, and main_figure |
| answers/{slug}.json | Question, answer, figures keyed by placeholder, body blocks, charts, limits, outside sources, related pages, optional place pickers and story slides. Each figure has value, unit, period, display, source_id, status, sql, and params. The build also keeps the originals under build/answers. |
| compare/{cities,counties,schools}.json | columns, periods, unit, flags_key, missing, and rows. Each row has name, slug, county, years keyed by period with arrays in column order, and flags by year and column index. |
| places/{slug}.json | City or county. Identity, county, population, property_tax, latest_complete_year, provisional_year, years, peers, notes, missing, and comparisons where available |
| schools/{slug}.json | District identity, type, county_slug, property_tax, statewide, years, peers, results where available, notes, and missing |
| districts/{slug}.json | Special district identity, type, county_slug, years, same_type, notes, and missing |
| map.json | viewBox, county shapes, city coordinates, and each publication |
| payments/{slug}.json | Organization, total, latest_full_year_amount, reviewed names, full_years, years, missing, notes, and source_id |
| payments/search/index.json | columns, full_years, latest_full_year, minimum, missing, shards, and prefix routing |
| payments/search/{prefix}.json | Organization rows in the column order of the search index. Only the largest have detail pages. |
| search.json | List of name, kind, path, aliases, and county where relevant |
| sources.json | Washington publications and the map reference. Each has the state database fields and measures with first_period and last_period. |
| state.json | Washington series by section, measure ID, then periods. Payments are grouped by fiscal year. Notes identify a figure by its key. |

Missing amounts are null. The display field holds formatted values. Dollar amounts are in dollars. The build reads only the public payment file.
