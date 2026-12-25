# Adding a national file

Only maintainers add to `places/us/`. A national file reaches thousands of places at once, so a mistake does too. If you know of a good one, [send the link](https://github.com/pejmanjohn/civic-agent/issues/new?template=link.yml).

A good national file comes from the body that collects it by law, covers most of the country, uses codes we can match, and has a date for the next one.

1. **Match by code, not by name.** `extract.py` reads `registry/<st>.csv` and joins on `census_id`, `geoid` or `nces_id`. A city and a school district can share digits, so match within one kind of place. Write down how many places found no match, and why.
2. **Follow [the file format](format.md).** Two things differ. The script may read the registry, and it can take the folder with the downloads as an argument: `python3 -I places/us/about-population/extract.py ~/Downloads/census`.
3. **Say who the figure belongs to.** National figures never light a square. If a figure is about a place but is another government's doing, put `"whose"` on the measure.
4. **Large tables** (over 5 MB) don't go in Git. Put one CSV per state in a ZIP, attach it to a [release](https://github.com/pejmanjohn/civic-agent/releases) named `data-<date>`, and point to it with `files` in `source.json`: `name`, `size`, `url` and `sha256`. Never replace a file in a release. Add a new one.
5. **Name people by their official number.** `us/laws-congress` says how every member voted in this Congress, and `where` in `us/officials-congress` holds the numbers of the person in each seat. `us/officials-house-districts` says which seats are a town's, in this Congress and the next. `us/officials-legislative-districts` does the same for the states' own legislatures: [legislatures.md](legislatures.md). **Ask slowly.** The House's and the Senate's websites turn your address away for some minutes, sometimes longer, after a few hundred quick requests. The scripts ask for one file at a time, keep each one, and stop when a site says no. Don't work around it. Wait and run again.
6. **Write `proof.json`** with `replay` for each document it can read, or ten single figures from different states.
7. **Check it.** Run `./civic check --online us/<name>`, then `./civic build --release`, then `./civic show` for a city, a county, a school district and a tribe. Read the sentences aloud. `engine/facts.py` writes them.

To try the download as a newcomer will, point `CIVIC_CACHE` at an empty folder and build.
