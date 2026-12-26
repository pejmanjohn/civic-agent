# Build data

Run `./civic build wa` for the national and Washington databases and static JSON under `build/`. The build checks all sources. During development it lists and skips national sources that fail. Use `--release` to stop on any failure. Set `CIVIC_CACHE` to the folder holding downloaded national files.

## What a build keeps

The first build makes everything. The next one is much shorter, because `build/kept` holds what only national records go into:

| Kept | Made from | Used for |
| --- | --- | --- |
| checked | each folder's files, what `main` has of it, the registry, the engine | a folder that passed exactly as it is isn't checked again |
| national.db | `places/us`, the large national files, the registry, the engine | copied into `us.db` and each state's database |
| facts.db | national.db | the `facts` table of `us.db` |
| us-answers | national.db, where the records a page asks about are loaded, the names of Washington's pages | `build/answers/us` |

Each one is kept with a fingerprint of everything it was made from, and of itself. If a file under `engine/`, `registry/`, `records/` or `places/us/` differs in one byte, or Python or SQLite is another version, it is made again. A town's new record changes none of these, so only the checks, `us.db`, that state's database and the site's files are made again. A change to any folder checks every state's and town's folder again, because a check holds a folder against the others.

So the work that is kept may read nothing else. A page about the country sees national records only. If it has to know where a record of the places' own is loaded, its `data.py` says `LOADED = ("results",)` and reads the table `coverage(place, record, own)`. A page that needs more of what states and towns added, such as the property tax receipts, says `ALL_RECORDS = True`: it is made from `us.db` in every build and never kept. The receipts themselves are added to `us.db` in every build too, after the kept sentences. `engine/tests/test_kept.py` watches which files that work opens.

To start from nothing, delete `build/kept`. To see that a change to the build leaves every result as it was, run `python3 -I scripts/sums.py make build before.json` before and after, then `python3 -I scripts/sums.py same before.json after.json`.

On GitHub, `publish.yml` stores `build/kept` between builds of `main`, named by `./civic build --kept`. The check of a pull request, `code.yml`, fetches that folder and can't store one. A pull request that changes the engine, the registry or a national record finds nothing under its name and builds from nothing. GitHub gives a stored folder back to the branch that stored it and to branches made from it, never the other way. So a pull request can't put anything there.

IDs are addresses without the leading slash. A measure ID appends its local name to its source ID. For example, `wa/spending-cities-and-counties/sao_spending` comes from `wa/spending-cities-and-counties`.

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
| figures (view) | place INTEGER, measure INTEGER, category, period_type, period, value, status, through, doc. National publications only. |
| observations | place INTEGER, measure INTEGER, category INTEGER, period INTEGER, value REAL, edition INTEGER |
| categories | pk INTEGER PRIMARY KEY, category |
| periods | pk INTEGER PRIMARY KEY, period_type, period |
| editions | pk INTEGER PRIMARY KEY, status, through, doc |
| notes | place INTEGER, measure INTEGER, category, period, kind, note |
| leads | place INTEGER, record, topic, title, url, updated |
| facts | place INTEGER PRIMARY KEY, json. Sentences from national records for places with facts to show. The facts called receipt and who-spends also hold a finished slip, from engine/receipts.py. |
| entries | source INTEGER, id, place INTEGER, record, date, until, title, text, status, url, doc, location |
| votes | source INTEGER, entry (an id in entries), vote (yes, no, present, absent), members (their official numbers, with a space between). National publications only. A state's database has a table `votes` for its councils, with one row for each member: source_id, entry, government_id, seat, member, name, vote. |
| members | source INTEGER, member (the official number), period, name, place INTEGER (the state), seat |
| words | source INTEGER, bill, period, parts (acts inside it with a name of their own), words (from the official summary, the most telling first) |
| cards | id TEXT PRIMARY KEY, json |

The figures view joins observations to categories, periods and editions by their integer keys. Copy the view when copying the database.

Each card has `id, name, kind, state, county, population, website, squares, about, lit, leads, notes`. The keys of `squares` are applicable record names. An empty object for a record means no source has covered it. A filled object has `own, first_period, last_period, sources, national, elsewhere`. Source IDs in a card are strings. The about object follows the same format. Only loaded local and state records count toward lit. Coverage has one row per contributing source, including national sources. No row means no coverage. The national rows have own set to none.

Card notes have `measure, category, period, kind, note` for matching national figures. The measure is its full ID. Each card includes up to five recent leads with all fields except place and a status of "found by machine, not checked". A lead never counts as a source or changes a square.

## State databases

`wa.db` uses text IDs. The tables are `governments, sources, measures, figures, notes, agencies, vendors, payment_kinds, payment_rows`. The payments view joins the four payment tables. See [the schema](../engine/build.py) for columns. The figures key is `government_id, measure_id, category, period_type, period`. The last day covered is `data_through`. A source can cover many places. The identifiers for national measures start with `us/`.

The Washington crime series has 36,653 published notes, larger than the source reader allows in one JSON file. The build checks the archived file's fingerprint before reading it. New notes belong in `notes.json`.

## Place cards

`build/cards/<state>/<nn>.json` holds every place's card, 64 files for each state. `<nn>` is the FNV-1a hash of the ID, modulo 64, in two digits. A new source changes only the files that hold its places, and that state's own database. The national database stays the same, so publishing a town's budget takes one small upload.

## Static files

The site loads JSON from `build/site`. Each row below describes one file or family of files. The HTML build reads IDs as strings and never joins on a display name.

| File | Contents |
| --- | --- |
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

## The pictures of the repository

Run this after a publish that adds a state or a file for many places, and whenever the map on the home page changes its look:

```sh
cd site && npm run build:fast && npm run readme-map
```

It draws two files from the build in `site/dist`. `DIST` names another build.

| File | Where people see it |
| --- | --- |
| docs/map.png | At the top of the README. Commit it. |
| docs/social.png | When somebody pastes a link to the repository into a message. Commit it, then upload it by hand on GitHub: Settings, General, Social preview. No command can do that. |

Neither has a number in it, so an older one is behind and not wrong.
