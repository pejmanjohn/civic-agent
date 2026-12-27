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

## Answers for the pages of towns

`site/scripts/homes.mjs` runs before each site build. It asks the code behind `/answer` for every short answer about each city, town, county, school district and tribe, and writes `site/.astro/homes/<state>/<nn>.json`, in the same 64 groups as the cards. The build copies them to `/homes`. The page of a town is drawn from these files, in the build and in the Worker, so it says what the answer says and reads no database. Without the file, the page is drawn from the tables. The same when the file is of another format, or when a line in it, or the line of its school district or its county, isn't complete. The format's name is made from the fields and questions that the reader in `site/src/country/home.ts` expects, so a change gives it a new one by itself.

The answers change only with a site build. After a data publish, build the site again. `npm run check:homes` in `site/` compares 200 places picked by lot with `/answer`. `npm run check:estimates` asks about every place that has a number with the status `estimated` ([format.md](format.md)). Such a number is told as the publisher's own estimate and with "about", and it stands in no list, in no ranking and beside nobody. The rule is `filledIn` in `mcp/src/unsure.ts`. A payroll that was reported is told without the number of jobs when that number is an estimate.

A page calls something missing only when `/ask` was asked for it and had no answer. `mcp/src/homes.ts` asks for each name under "Not here yet" while it works out the answers, and writes the questions without one into the place's line (`none`). A question that isn't in that list can't be called missing. `npm run check:gaps` reads the page of every place and asks `/ask` again for every fifth of them, at its own address. With `-- all` it asks for every place, which takes about three minutes. It also holds that a number of another body, such as a county that runs the schools, never stands without that body's name.

A page can be read weeks after it was built. So every page about a place goes through `site/src/country/gate.ts` before it leaves the Worker, whether the build made it, the Worker drew it, or a copy was kept:

- Two clocks decide what day it is. What ends at a place, such as a rate or a term on its council, ends at midnight there. A term in Congress ends at noon in Washington. A kept copy has both days in its name.
- `data-until` on a line is the last day on which it holds, such as a rate. The day after, the line is gone. `data-here` and `data-from` name the day from which an element says what is in `data-then`: `data-here` by the clock of the place, `data-from` by the clock of Congress. `mcp/src/homes.ts` finds these days by asking each answer that looks at the clock what it says next January 1, and each rule of a state what it says on the first of each of the next twelve months. After its day, a rule or a rate leaves the way to its answer, which has the new one.
- The street, its rows and its counts belong together. A built page has one version of them for each stretch of days, and the Worker sends the one for today.
- The website of a place leaves only when somebody can say, within a second, that it is still theirs. The rule stands at the top of the gate, and `mcp/test/lost.test.mjs` holds each line of it on a drawn page, a finished one, a kept copy and the JSON. A finished page names in its head whose websites it can lead to (`site/src/country/websites.ts`), so nothing else has to be read for it, and that line never leaves.

The Worker also answers 404 to anybody who asks for `/cards/…` or `/homes/…`. It draws pages from these files, and they are as old as the build.

`npm run check:days` draws 200 pages as they will be on later days and looks for anything that is over. `TODAY=2027-01-04 node scripts/serve.mjs` serves the site as it will be on that day.

## New words, and no new data

When only the words of answers changed (`page.md`), two commands bring them into a build that is there:

```
python3 -m engine.answers         # build/answers
python3 -m engine.export words    # build/site: answers, standouts, search.json and manifest.json
```

They read the databases and never write to them. `engine.export us` isn't enough, because the search box takes the questions from `search.json`. A new answer takes the whole export. Then build the site.

Washington's stories are also in the Washington database, where agents read them. `mcp/src/new-words.ts` puts new words in front of the old ones until that database is loaded again.

## Before the next data publish

Three files stand in front of the published data and put wrong answers right: `mcp/src/corrected.ts` for tax rates in Texas, `mcp/src/bills.ts` for the receipts of towns, and `mcp/src/months.ts` for years of crime. They should end by themselves when the right data is there. A reader from another company played such a publish in December 2026, and they didn't in every case. So do these first, in January 2027:

1. **Each correction has to hang on the exact old amount, or on the version of the source it was made for.** Rounded words aren't enough. Today a new rate for Austin of 0.571 would still become "52 cents" on its card, because the old one, 0.574017, was "57 cents" as well (`correctCard`). A new amount for Cameron County of $153,001,000 would still be hidden, because "$153 million" is what the old one said (`heldBack`). This is about all 49 rates and all nine counties.
2. **The 49 places skip the sentence "We haven't compared it with the county's own" in every year** (`nobodyCompared`). For the rates of 2026 they need it like all others.
3. **The page of the national answer has the year 2024 written into it** (`held` in `site/src/pages/data/your-place/us/[slug]/[part].json.ts`).
4. **`billsRight` still changes receipts of another year.** With the year set to 2029 it changed 49 receipts in Illinois, and all 57 that are taken away went although their schools were other ones. The words about homeowners and about the year in which a tax is due (`worded`) don't look at the data at all.
5. **Publish the right records in the same step:** `tx/taxes` without the 49 rates, and `tx/taxes-corrected` with the 46 that have a paper. The nine counties stay held back until `us/taxes-who-gets-it` has their amounts right, and so does the receipt of all of Texas without them (`wholeState`).

6. **Put the sentence about lead into the data as well.** Too much lead or copper isn't counted as a broken rule, and `site/src/country/lead.ts` says so in front of the published data. It belongs into `leaves_out` in `places/us/results-drinking-water/source.json` and into the first paragraphs of `places/us/answers/is-my-water-safe/page.md`. `npm run check:water` in `site/` asks about every place that has a water system, and looks for a claim about health rules without that sentence.

7. **Put the notes on 268 years of crime into the data.** The FBI's yearly tables have counts that lack months, although its method asks for twelve: Fairfax County, Virginia has no December 2025. `registry/crime_months.py` finds them in the FBI's file of monthly reports, `registry/evidence/crime-months.tsv` has them with the reason, and `registry/crime_told.py` makes the small file that `mcp/src/months.ts` reads. The branch `data/crime-months` has the notes for `places/us/results-crime` as one commit. With them `engine/facts.py` leaves the ready sentence out, too. `months.ts` stays: it says how many months there are, and each of its years ends by itself when the FBI's next file brings another count. Run both programs again then.

Then build the site, so that the middle rate and the number of places are counted anew (`site/src/country/near.ts`). Two parts look at exact amounts already: the rows of the database (`seen`) and the rows of the source's own page (`ownRows`).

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

It draws two files from the build in `site/dist`, and writes the first line of the README, both in the words of `site.config.ts`. `DIST` names another build.

| File | Where people see it |
| --- | --- |
| docs/map.png | At the top of the README. Commit it. |
| docs/social.png | When somebody pastes a link to the repository into a message. Commit it, then upload it by hand on GitHub: Settings, General, Social preview. No command can do that. |

Neither has a number in it, so an older one is behind and not wrong.
