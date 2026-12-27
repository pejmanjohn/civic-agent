# Government directory

Each state file has one row per place, sorted by address. Read all codes as text. A blank means the source did not supply a usable value. `changes.csv` is the history, so skip it when reading places.

## Rebuild

Run from the repository root with Python 3.11 or later and curl.

```sh
python3 -I registry/build.py --cache "$HOME/.cache/government-roster"
python3 -I registry/test_registry.py
python3 -I records/test_records.py
```

The build reads the [locked inputs](evidence/sources.tsv) and downloads missing files outside the repository. It checks SHA-256 before reading them. A publisher can replace a file at the same URL. Keep the original cache for exact replay. Review a changed file before updating its hash. Two rows with a dash in the URL column identify local extracts.

* [State websites](evidence/state-web.json) pairs each USA.gov state profile with the government link it listed. Links can change owners. Check a link before treating it as proof.
* [Washington](evidence/washington.tsv) preserves the public government fields from the old government directory. The state auditor's [filing roster](https://portal.sao.wa.gov/FIT/api/Snapshots(34)/LocalGovernments) supplies the numbered special districts. The state school code comes from the Office of Superintendent of Public Instruction. Police agencies have separate reporting IDs. The keys in `aka` connect these rows to earlier Washington figures.

## Which governments count

The [2026 Census listing](https://www.census.gov/data/datasets/2026/econ/gus/public-use-files.html) includes dormant units. The build compares both the 2022 and 2026 lists with their own Table 2. It checks five types and the total for the country, the states and DC. [Counts](evidence/counts.tsv) records all 624 comparisons. DC counts as a municipality in those tables and has one state page here. A municipal town is a city here. A Census township is a town. Puerto Rico's municipios are cities.

[Dependent school systems](evidence/dependent-schools.tsv) point to the government responsible for each. Hawaii's public schools belong to the state. [Older Census numbers](evidence/prior-only.tsv) have no current match. A missing number alone cannot tell us whether a government closed. [School status](evidence/school-status.tsv) lists historical school finance IDs missing from the current directory or with a status other than open. Check those before attaching new data.

[Open districts](evidence/open-districts.tsv) is every open school district in the newest federal list, and why one isn't here when it isn't. The Census Bureau files a district that a state has taken over under the state, so build.py adds each that has land on the Bureau's school map and runs a school. A district that a city, town or county runs is on that government's page.

The [federal tribal list](https://www.federalregister.gov/documents/2026/01/30/2026-01899/) and BIA directory contain two joint headings as well as their members. We count Arctic Village, the Village of Venetie, St. George Island and the Aleut Community of St. Paul Island separately. We omit the two joint headings. Confirm this grouping with BIA and the governments before treating it as a legal distinction. State recognition alone and local governments in island territories outside Puerto Rico remain outside this list.

## Which meeting system each council uses

`systems.tsv` has a row for each place and system we found, with the client's name there, how we know it is that place's, and `may_read`. A `yes` means its rules let a program in. `found_on` is the page of the place's own site that links there. A `no` means they don't, or its service refused us, and nobody should try again. `ask` means it lets programs in and shuts out AI crawlers by name, so the owner decides first. `unknown` means nobody has read its rules yet. `ended` means its newest meeting was long ago when we looked, because the council moved to another system. Nobody is sent there, and `how` says when that meeting was. `seats` is how many members the city says it has, when it says so. `bodies` lists the council's own number in Legistar, and its special meetings. Many places are missing, because their website's address was old or the link was three pages deep. Add a row when you find one. [docs/councils.md](../docs/councils.md) says what uses it.

## Which numbers have to fit together

[pairs.json](pairs.json) lists pairs of measures that can't both be right when they are too far apart. Each row has the same fields:

* `one` and `other` are the two sides, each with its `measure` and `category`. A `*` stands for every purpose that both have. `least` is the smallest number that says anything.
* `held_by` stands in place of a `measure` when the states' own tables have that side. It lists each table's measure with the category that means the same. Add a new state's table here. With `share`, a side is only the part of a whole tax that belongs to one government, by its part of the rate.
* `same_as` is the shared measure in `records/` that a contributor's number points to when it means the same. `like` also takes a contributor's number that points to nothing, by its record, basis and unit, when its category has the Census Bureau's name.
* `when` says which period of the other side a number is held against. "The Census Bureau's year" goes by the day a year ended, because the Bureau's 2022 holds every year that ended from July 2021 to June 2022. `since` leaves out years before one.
* `at_least` and `at_most` are the test: how many times the other number the one may be. `beyond` names a margin of error, and a gap inside it says nothing. `unless_new` leaves out a debt that wasn't there in the count before, unless it is larger than a new loan can be beside the place's income.
* `says` is the sentence a reader gets beside that side's number. A side without one isn't marked. `also` lists other measures that get the same sentence. `page` tells both numbers to somebody who has seen neither.
* `mark` is `contradicts` when the number may not be compared, or `context` for a note. `ask` marks nothing: only `./civic check` asks the contributor. With `refuse` it doesn't let the number in until a note explains it.
* `leave_out` lists places where the two sides aren't about the same people or area, and measures with another meaning, each with the reason.

[docs/national.md](../docs/national.md) says what a mark does.

## Places with no government of their own

Millions of people name a place that no government is called after, such as Bethesda, Silver Spring or Paradise, where most of the Las Vegas Strip is. The Census Bureau calls each a census designated place. [named-places.tsv](evidence/named-places.tsv) has all of them in the 50 states and Puerto Rico, and says who runs the ground there. D.C. has none. They aren't places in our sense: no row in a state file, no folder and no page.

* `county` and `town` are addresses here, the one with the most of its residents first. A county that a city runs is that city, such as `hi/honolulu`. Connecticut, Rhode Island and most of Massachusetts have no county governments, so there the town is all there is. In Alaska's unorganized borough both are blank, and the state does what a borough would.
* `residents` comes from the five-year survey, 2020 to 2024. It is blank for places that are newer than the survey, and their county is the one at their middle point. A 0 is what the survey found.
* `same_name` lists the cities and towns of that name in the same state, cities first. Somebody who names one means that city or town first, so ask or show it before this row.
* Two places in one state can share a name. California has two called Bayview. Their counties tell them apart.

[named_places.py](named_places.py) makes it from the locked place list that `build.py` uses and table B01003, which us/about-people-and-homes opens. Run it after `build.py`:

```sh
python3 -I registry/named_places.py --cache "$HOME/.cache/government-roster"
```

## Which districts serve a town

[town_schools.py](town_schools.py) writes [town-schools.tsv](evidence/town-schools.tsv) from the locked school geography file. It lists a district when it covers nearly all of a town, or when about 1,000 people or more live in both. Smaller overlaps are left out on purpose: a link that named one could point at a few homes. Run it after each rebuild.

[water_areas.py](water_areas.py) writes [water-areas.tsv](evidence/water-areas.tsv) from the Census Bureau's Gazetteer Files of 2024. It lists a town when at least 15% of its area is water. The page of such a town has water in front of its street.

```sh
python3 -I registry/town_schools.py "$HOME/.cache/government-roster"
```

[town_districts.py](town_districts.py) counts how many people of each town live in each school district: every block of the 2020 Census with its residents, by its inner point on the Census Bureau's maps of 2026. [town-districts.tsv](evidence/town-districts.tsv) has all towns with the federal numbers of their districts. [town-districts.json](town-districts.json) has the 10,600 towns where people live in more than one, for `/ask`, the pages and the explorer (`mcp/src/teach.ts`). None of them calls a district the only one of such a town, and each names the others. Where a county, a city or a town runs the schools, the name of its system is there, too, with the few spellings of [system-names.json](system-names.json). It fetches 1.2 GB the first time and takes half a minute after that.

```sh
python3 -I registry/town_districts.py <folder outside the repository> [nc,az]
```

[school_levels.py](school_levels.py) writes [school-levels.json](school-levels.json) from the same folder: which districts have only the lower or only the upper grades, where that isn't what `function` says. Two such districts lie on top of each other, and a home there has both. The grades come from the Census Bureau's gazetteer, and the program holds them against the land of every town: no town may have a grade twice. Run it after `town_schools.py`.

## When a district started

When school districts merge, the Census Bureau can keep the number of one old district for the new one. Henry Hudson, New Jersey is three districts that became one in July 2024, and its spending of 2017 was one old district's. [district-starts.tsv](evidence/district-starts.tsv) has the day each of our districts started, for those since July 2014, from the federal directory of each school year. The national records leave out what is older. [district_starts.py](district_starts.py) makes it. Add each new directory to its list and run it after a rebuild.

```sh
python3 -I registry/district_starts.py --cache "$HOME/.cache/government-roster"
```

## What a row means

* `census_id` is the six-digit government number. `geoid` identifies an area. Match at the right geographic level because a city and a school district can share digits.
* A few governments have a number that isn't on the Census Bureau's map as a working government. [Positions](evidence/positions.tsv) lists each one and where it stands instead. A city that joined with its county has the number and the residents of the whole, and the position of its "balance", which is the city without the towns inside it that kept a government. Terrebonne governs its whole parish, so it has the parish's number, residents and position. The build holds every city, town and county against the outline of its own state. The tests hold them against the [box around it](evidence/state-boxes.tsv).
* `county` lists existing county government addresses separated by `|`. Cities use Census place parts and schools use NCES county intersections when available. Otherwise the list can contain only the primary county. A link can reflect a mailing address or a small overlap. It does not establish who provides a service. Independent cities and places without county governments can have no county link.
* Population counts residents. School enrollment is separate. Read the year on each row. Never add overlapping areas. Coordinates are official internal points or tribal directory locations.
* `active` uses Y or N where reported. A blank for a Washington agency means its status is unknown. A [function lookup](functions.tsv) groups school and district functions by topic. General includes mixed or unknown services.

## Official websites

The Census and NCES lists hold many addresses that are years old. [websites/checked.csv](websites/checked.csv) has each one that was found dead: what it was, what happened, the address that took its place, how that was proven, and the day. Without a proven one the website is blank, and the page offers a search for that office. `build.py` applies the file, and a newer address in the official lists wins over it.

A town can let its name go, and then anybody can buy it. [websites.py](websites.py) opens each address and says whose page it is:

| Kind | When | What happens |
| --- | --- | --- |
| Its own | The page has the place’s name and state, and its offices, ZIP code or mail. Or the federal list of .gov names gives the name to this place. | It stays. |
| Lost | There is no such name, no page (404, 410, or a web company’s empty one), a seller of names, or a page of somebody else: it says neither the place’s name and state nor a word about its offices, or it is full of bets, ads or another place. | It comes off our pages. |
| Refuses | The website lets no program in. | It stays. Pages say “website” and not “own website”. |
| Can’t tell | Anything else. Many pages are built by scripts, and we run none. | The same. |

One look is never enough. A lost address is opened again at least half an hour later, and it has to be lost both times. An official name, such as one that ends in .gov, is never called somebody else’s. Of a visit we keep only counts, addresses and the verdict, and no word that a stranger wrote. [websites/unsure.csv](websites/unsure.csv) lists the places where it stays "Refuses" or "Can’t tell", and the ones that nobody has looked at yet, made with `websites.py all`, `settle` and `settled`.

An address counts as proven when the federal list of .gov names gives it to that place. Otherwise the page has to have the place's name in its title or a heading, name the state, and stand on an official domain or a website service that only governments use, or show the place's own ZIP code with its offices and mail on its own domain, or be linked from the county or the state. A chamber of commerce, a visitors' guide and a neighbor with the same name don't count.

[websites.py](websites.py) does the visiting. `.github/workflows/monthly.yml` runs it on the third of each month, over every address here and every one that people sent. What it finds lost leaves the pages within the hour, and nobody has to look: `live.json` names those places in `websites_lost`, and each address by a fingerprint. It comes back when a later round sees the place’s own page there. When you put an address right here, the pages show none until the next publish brings the new one, and never the lost one again. "Today" lists them, and `python3 -I registry/websites.py take websites.json` takes them out of these files, too. To add a new address, write its row in `checked.csv` with the proof and run `python3 -I registry/websites.py apply`.

**Addresses that people send.** Two lists say whose a name is, and nobody outside can write in them. Make them again every few months.

| File | From | What it settles |
| --- | --- | --- |
| [websites/by-eye.csv](websites/by-eye.csv) | Somebody opened the page and knew whose it is | Real websites that say so little about whose they are that the monthly look would take them for a stranger's. A line counts for a year, and never for a page that is for sale, gone or has bets in it. |
| [websites/gov.csv](websites/gov.csv) | The federal [list of .gov names](https://github.com/cisagov/dotgov-data) with `websites.py gov current-full.csv` | A .gov name with exactly one place that fits. The Worker takes its word at once, when we know no website of the place. |
| [websites/water.csv](websites/water.csv) | `SDWA_PUB_WATER_SYSTEMS.csv` in the EPA’s [file of public water systems](https://echo.epa.gov/files/echodownloads/SDWA_latest_downloads.zip) with `websites.py water` | At which name a town’s own water system gets its mail, when that name is the town’s and nothing else. `websites.py sent` still opens the page, the page has to fit, and the registry of .com, .net, .org or .us has to say that nobody bought the name in the last two years. |

Neither file has the name or the address of a person.

## Which schools and counties a place belongs to

* `main-schools.tsv` names the school district that a home in a city or town pays, for its receipt, or the two of them, one for the lower grades and one for the upper: those where more than half of the people live (`town-districts.tsv`), or those that Illinois's own rate table has for it. `python3 registry/main_schools.py <folder>` makes it from the same folder as `school-levels.json`, with Illinois's table as `il-cities`. Run `town_districts.py` first. That table has a district only by its number, and 220 is Barrington's and Reavis Township's. So people of the city also have to live in it, and the rate in the table has to be its own. `others` says what else a receipt has to know: `Y` when somebody lives in another district, `most` when more than a tenth do, `or` for two that divide the town, `corner` where the table only has the rate of a district with no more than half of the people, and `stranger` where nobody of the city lives in the one it has. On a receipt the last two go without a name.
* `receipts-off.json` comes from the same run: the cities whose row in that table has the school rate of another district, with the cents that schools get by the row and by the rate of the district where most of the city lives. A receipt that would be off by two cents or more isn't made, and the city has its county's. The figures in `places/us/taxes-who-gets-it` are read for it, so once they have the right rates the list is empty.
* `bills-right.json` has the answers of 835 towns that were published with a wrong district, its cents or its rates, and what is right. The Worker puts them in front of the data until the next publish ([mcp/src/bills.ts](../mcp/src/bills.ts)). `bills_right.py` made it and can go with it.
* `county-shares.tsv` says how a city or a school district that crosses a county line divides between its counties: a city by its residents, a school district by the value of homes. `python3 registry/county_shares.py` makes it.

## Names and addresses

Use Gazetteer spelling for matched cities, counties, towns and schools. Keep charter townships and official school labels. Clean upper-case roster text, keep short connecting words lower case, restore Mc, selected Mac names, apostrophes, St., numbered districts and Roman numerals, and expand common abbreviations. The word list lives in `build.py`. Keep ambiguous initials when the source gives no expansion. The name check sampled 300 rows in address order with Python's random seed 260624.

School addresses drop endings such as “Unified School District” and trailing numbers only when the short form is unique in that state. For collisions keep the fuller name, then add the county and, if needed, the Census number. Keep Index at `wa/index`. No final address segment can start with a record name followed by a hyphen or the end of the segment.

The builder reads the previous CSVs before it writes. Keep them in place for updates. A returning government keeps its address. A newcomer that would take it gets a longer address. Record a rename, merger or end in [changes.csv](changes.csv) with a date, action (`rename`, `merge`, `end`), old address, successor if applicable and official source. The builder marks a place that merged or ended as not active, because the Census list can keep it for a while. When no office announces it, the Bureau's map can show it: Callimont and South New Castle are gone from the 2026 map, and the land of the townships around them grew by exactly theirs. A school district ends when the federal directory calls it closed. The directory gives the school year, so the date is the July 1 it began, and the successor is the district that has all of its land on the Bureau's next map. A district that the directory calls inactive stays. It runs no school and is still a government: Inlet, New York took in $1.1 million in 2024 and has its land on the map. Review changes in identity separately. A merger does not transfer the old government's historical figures to the successor.

## Washington review

The auditor number identifies the state filing. The Census list has no auditor number. Schools join by state code to NCES and then by the school finance file to Census. Other matches require the same kind and a unique normalized name in a shared county. Normalization allows punctuation, number markers, common abbreviations and word order in housing and utility names. Two state IDs claiming one match stay separate.

[Review list](evidence/washington-review.tsv) includes every Washington-only row and the one matched district Census marked inactive. It identifies conflicting counties, repeated names and partial labels, including parenthetical names. A possible match is a lead only. Do not combine figures until an official record connects the two IDs.

[sales_reasons.py](sales_reasons.py) writes [sales-reasons.json](sales-reasons.json): what each sales tax is for that changes on January 1, 2027 in Washington and Missouri. The two states' lists of rates don't say it, and their notices do. Each notice stands there once, with who added the tax, how much, the state's own words, the address of the notice and the places that pay it. A place is in the file only when its parts add up to the change in its state's list. Left out are cities in two counties, which have two rates, and four cities in Lawrence County, Missouri, whose change isn't in the state's notice.

## Late tests of drinking water

[late_tests.py](late_tests.py) writes [late-tests.json](late-tests.json): which test of the water wasn’t done or reported as required in each of 7,993 places, how often, when the last time was, and how the EPA lists it. Our figures have only a count of the EPA's entries, and one missed sample can be twenty entries, one for each substance. So this file counts times: one water system, one kind of test, missing from one day on. It reads the same file of the EPA as [our record of drinking water](../places/us/results-drinking-water/source.json), and writes nothing unless every place has as many entries as our figures say.

The months are those of the EPA's entry. For samples of lead and copper from taps, the entry often begins when the time for sampling is over: in Mendota, Illinois the samples were for January to June 2025, and the entry begins on July 1. So the sentence says "the EPA lists it from July", and not that this was the month of the test.

A late test is not a result. What a test found isn't in the EPA's list, and [late-tests.ts](../mcp/src/late-tests.ts) says so each time. "Resolved" says that the case is closed. "Archived" stands there without an explanation, because the EPA describes it as old cases, and its own file has thousands from 2026 among them.

[check_late_tests.py](check_late_tests.py) reads the finished sentences back and works each one out again from the EPA's rows, by the EPA's own names for its rules and tests: which test, how often, from when to when, and how it is listed. Run it after every new file:

```sh
python3 -I registry/late_tests.py SDWA_latest_downloads.zip
python3 -I registry/check_late_tests.py SDWA_latest_downloads.zip
```
