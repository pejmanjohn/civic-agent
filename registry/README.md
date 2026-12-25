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

The [federal tribal list](https://www.federalregister.gov/documents/2026/01/30/2026-01899/) and BIA directory contain two joint headings as well as their members. We count Arctic Village, the Village of Venetie, St. George Island and the Aleut Community of St. Paul Island separately. We omit the two joint headings. Confirm this grouping with BIA and the governments before treating it as a legal distinction. State recognition alone and local governments in island territories outside Puerto Rico remain outside this list.

## Which districts serve a town

[town_schools.py](town_schools.py) writes [town-schools.tsv](evidence/town-schools.tsv) from the locked school geography file. It lists a district when it covers nearly all of a town, or when about 1,000 people or more live in both. Smaller overlaps are left out on purpose: a link that named one could point at a few homes. Run it after each rebuild.

```sh
python3 -I registry/town_schools.py "$HOME/.cache/government-roster"
```

## What a row means

* `census_id` is the six-digit government number. `geoid` identifies an area. Match at the right geographic level because a city and a school district can share digits. A missing area stays blank. For example, the county code for Pomfret in the government list differs from its Connecticut planning region in the geographic file.
* `county` lists existing county government addresses separated by `|`. Cities use Census place parts and schools use NCES county intersections when available. Otherwise the list can contain only the primary county. A link can reflect a mailing address or a small overlap. It does not establish who provides a service. Independent cities and places without county governments can have no county link.
* Population counts residents. School enrollment is separate. Read the year on each row. Never add overlapping areas. Coordinates are official internal points or tribal directory locations.
* `active` uses Y or N where reported. A blank for a Washington agency means its status is unknown. A [function lookup](functions.tsv) groups school and district functions by topic. General includes mixed or unknown services.

## Names and addresses

Use Gazetteer spelling for matched cities, counties, towns and schools. Keep charter townships and official school labels. Clean upper-case roster text, keep short connecting words lower case, restore Mc, selected Mac names, apostrophes, St., numbered districts and Roman numerals, and expand common abbreviations. The word list lives in `build.py`. Keep ambiguous initials when the source gives no expansion. The name check sampled 300 rows in address order with Python's random seed 260624.

School addresses drop endings such as “Unified School District” and trailing numbers only when the short form is unique in that state. For collisions keep the fuller name, then add the county and, if needed, the Census number. Keep Index at `wa/index`. No final address segment can start with a record name followed by a hyphen or the end of the segment.

The builder reads the previous CSVs before it writes. Keep them in place for updates. A returning government keeps its address. A newcomer that would take it gets a longer address. Record a rename, merger or end in [changes.csv](changes.csv) with a date, action (`rename`, `merge`, `end`), old address, successor if applicable and official source. Review changes in identity separately. A merger does not transfer the old government's historical figures to the successor.

## Washington review

The auditor number identifies the state filing. The Census list has no auditor number. Schools join by state code to NCES and then by the school finance file to Census. Other matches require the same kind and a unique normalized name in a shared county. Normalization allows punctuation, number markers, common abbreviations and word order in housing and utility names. Two state IDs claiming one match stay separate.

[Review list](evidence/washington-review.tsv) includes every Washington-only row and the one matched district Census marked inactive. It identifies conflicting counties, repeated names and partial labels, including parenthetical names. A possible match is a lead only. Do not combine figures until an official record connects the two IDs.
