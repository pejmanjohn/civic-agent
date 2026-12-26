# Adding a national file

Only maintainers add to `places/us/`. A national file reaches thousands of places at once, so a mistake does too. If you know of a good one, [send the link](https://github.com/pejmanjohn/civic-agent/issues/new?template=link.yml).

A good national file comes from the body that collects it by law, covers most of the country, uses codes we can match, and has a date for the next one.

1. **Match by code, not by name.** `extract.py` reads `registry/<st>.csv` and joins on `census_id`, `geoid` or `nces_id`. A city and a school district can share digits, so match within one kind of place. Write down how many places found no match, and why.
2. **Follow [the file format](format.md).** Two things differ. The script may read the registry, and it can take the folder with the downloads as an argument: `python3 -I places/us/about-population/extract.py ~/Downloads/census`.
3. **Say who the figure belongs to.** National figures never light a square. If a figure is about a place but is another government's doing, put `"whose"` on the measure.
4. **Large tables** (over 5 MB) don't go in Git. Put one CSV per state in a ZIP, attach it to a [release](https://github.com/pejmanjohn/civic-agent/releases) named `data-<date>`, and point to it with `files` in `source.json`: `name`, `size`, `url` and `sha256`. Never replace a file in a release. Add a new one. For a few wrong numbers, a line in `corrections.csv` is enough: it holds for the table in the release, too.
5. **Name people by their official number.** `us/laws-congress` says how every member voted in this Congress, and `where` in `us/officials-congress` holds the numbers of the person in each seat. `us/officials-house-districts` says which seats are a town's, in this Congress and the next. `us/officials-legislative-districts` does the same for the states' own legislatures: [legislatures.md](legislatures.md). **Ask slowly.** The House's and the Senate's websites turn your address away for some minutes, sometimes longer, after a few hundred quick requests. The scripts ask for one file at a time, keep each one, and stop when a site says no. Don't work around it. Wait and run again.
6. **Write `proof.json`** with `replay` for each document it can read, or ten single figures from different states.
7. **Check it.** Run `./civic check --online us/<name>`, then `./civic build --release`, then `./civic show` for a city, a county, a school district and a tribe. Read the sentences aloud. `engine/facts.py` writes them.

To try the download as a newcomer will, point `CIVIC_CACHE` at an empty folder and build.

## When two official numbers don't fit together

[registry/pairs.json](../registry/pairs.json) lists pairs of measures that have to fit together, such as what a place spent on police and what it paid its police. `engine/contradict.py` tests every place against each row when the database is made, and `./civic check` tests a contributor's numbers against the same rows. To add a pair, add a row. No page or answer needs a rule of its own.

[registry/rulers.json](../registry/rulers.json) says which state counts the same money as the Census Bureau's file, and `python3 -m engine.ruler` counts how often the two are far apart. [registry/rulers.md](../registry/rulers.md) has the result, and what a page may say because of it. Run it after each new file. A state in [registry/rulers-wanted.json](../registry/rulers-wanted.json) has no such list here yet, and is a good thing to add.

| Row | The test | When it fails |
| --- | --- | --- |
| `spending-and-pay`, `purpose-and-pay` | Spending is at least ten times the March payroll, for the whole and for each purpose. That is 85% of a year at that rate, from $5,000 a month up. | Both are marked |
| `interest-above-debt` | Interest is at most a fifth of the debt, from $10,000 up. | Both are marked |
| `interest-below-debt` | Interest is at least 0.2% of a debt of $1 million or more. A debt that is new since the count before may have less, up to three years of income. | Both are marked |
| `registered-above-residents` | No more registered voters than residents. | Only the voter list is marked |
| `residents-and-survey` | The yearly estimate is 0.8 to 1.25 times the five-year survey, or inside the survey's own margin, for places of 1,000 or more. | Both get a note |
| `property-tax` | What a state's own table has for a government's property tax is 0.5 to 2 times the Census Bureau's count, from $100,000 up. | The Bureau's number is marked |
| `school-tax-and-local-money` | A school district's property tax is at most 1.7 times all its local money. | Nobody but the contributor is asked |
| The other rows with `ask`: students, teachers, police, the money and debt of schools, residents, crimes, the towns of New Jersey, the schools of New York | Two official tables count the same thing. The row has the width. | Nobody but the contributor is asked |

- **A mark** is a note of the kind `contradicts`. A marked number opens no page. It is never divided by residents, compared, ranked, or counted in the middle of places of similar size, and leaving it out never changes which group a place stands beside. Somebody who asks for it gets it, with the sentence of the row.
- **A note** of the kind `context` only stands beside the number.
- **A question** of `./civic check` is all that a row with `ask` leads to. Two careful readers took the same wrong column in New Jersey and the same wrong sum in New York, so their tables agreed. Only another official number showed it. When most places of a record fail a row, the measure counts something else, and that is one question.
- The sentence never says which of the two is wrong, because nobody knows. For Louisville's police in 2024 the city's audit shows more than the count of spending. For Colfax, Washington in 2022 the city's own accounts show much less pay than the count of jobs. Where both can be true, as with a voter list, the sentence says so and names the official source that explains it.
- `because` says why the line is where it is, for whoever changes it.

Before you add a row, look at five places that fail it. Two pairs looked wrong and weren't. A state's file and the Census Bureau's total for a city differ because one leaves out schools, water or power, or is of another year. So all spending of a town has no row, and its property tax does. One table left a school district's short-term notes out of its debt, and said so.

A new reader of a marked measure has to follow the mark. `test_two_counts_that_contradict_each_other_lead_nowhere` checks the pages.
