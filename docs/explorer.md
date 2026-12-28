# The numbers behind the explorer

Every town's page has an explorer: a few numbers beside other places and over the years. Its numbers stand in files that `site/scripts/explore.mjs` writes at each build, right after `homes.mjs`. No database has them, and nothing works them out later. Whoever else needs a number for all places of a state should read it here, so that two parts of a page can't disagree.

The shape is in `site/src/country/explore.ts` (`ExploreFile`, `Rows`, `WideFile`). It stays as it is. A new number is a new name under `rows`, and the explorer leaves out names it doesn't know. Anything else gets a new `FORMAT`, and then a page leaves out a file it can't read.

## `/homes/explore/<state>.json`

```
{ "v": "e3", "state": "Washington",
  "places": { "city": [["seattle", "Seattle", 780995, 0], …], "town": […], "county": […], "schools": […] },
  "rows": { "tax.city": { "y": ["2002", …, "2025"], "by": "Washington State Department of Revenue", "r": { "0": [423, …, 978] }, "worth": [1.7896, …, 1] } },
  "wide": { "city": { "0": [97, "bill violent theft police jobs water"] } } }
```

- **`places`**: the end of the address, the name, how many live there (pupils, for schools), and the number of its county in the list of counties, or -1. `schools` also has the counties and towns that run schools themselves. The schools of a county have the name of its system, and where it has two or three, the largest has the county's address and the others an address without a page (`orange-county/orange-county-schools`). Two of one name in a state have their county behind it.
- **`kinds`**: what each place of a list is, one letter for each. `KINDS` in `explore.ts` has the words. The word for a group, such as "cities and villages", comes from who is in it.
- **`rows`**: the name of a number, a dot, and the list it is about. In `r` stands the place's number in that list, and then one value for each year in `y`. `null` is a year without a number, and nobody fills it.
- **`y`**: `2025`, `2025-26` for a school year, or `2027-Q1` for a rate that begins with a quarter.
- **`by`**: who counted. It is never empty.
- **`worth`**: for amounts, what a dollar of each year is worth in the last one. `r` has what was really paid, so an amount times its `worth` is that amount after inflation.
- **`m`**: how far a survey can be off, for `bill`, in the dollars of its year.
- **`c`**: beside a rate for 1,000 people, how many officers, workers or crimes there were. A few more or less are no trend.
- **`us: 1`**: counted the same way in every state. **`bare: 1`**: without construction. **`officers: 1`**: officers, not everybody who works for the police. **`active: 1`**: divided by active registered voters, not by everybody registered. **`own`**: the states whose own pages have this number from another office, so that no link leads there. **`least`**, **`hides: 1`**: smaller graduating classes are left out here, or by the state.
- **`wide`**: places with fewer than ten others of their size in the state, with the number of the file that has them from the whole country (`/homes/explore/city-97.json`), and the numbers for which there are ten in it. That file has about 200 places with their whole address, and the same `rows` without the dot.

| Name | What it is |
|---|---|
| `tax` | its own property tax for each resident |
| `sales` | the sales tax in a shop, in percent |
| `bill` | the typical property tax bill. 10000 means "$10,000 or more" |
| `spend` | what it spends for each resident |
| `plan`, `owe` | its budget, and its debt, for each resident |
| `debt` | what goes to debts of every $100 it takes in |
| `student`, `class`, `grad` | spent on each student, students for each teacher, percent who finish in four years |
| `police`, `jobs` | for every 1,000 people |
| `violent`, `theft` | crimes for every 1,000 people, from 2,500 people on |
| `violent-few`, `theft-few` | plain counts, below that |
| `water` | violations of health rules in five years, and one rule can be broken many times |
| `vote` | percent of registered voters who voted |

## Rules

- The last year of a number is what `/ask` says. `npm run check:explore` holds every place of every state against it.
- Who stands in a line of schools is what `/ask` compares: `runsFew` in `mcp/src/book.ts` and `sharesStudents` in `mcp/src/subjects.ts` say who doesn't. A district of fewer than 50 students isn't in it either, and a graduating class of fewer than ten where the state says how many there were. The page says both limits. `npm run check:beside` holds all of this, and the names and the links, against the databases.
- A line has only years that can stand beside each other. `site/scripts/since.mjs` knows from when on: a note of the kind `series_break` marks the first period that is counted in the new way, `registry/changes.csv` has the day on which one district joined another, and `mcp/src/counted.ts` has what California's new count of students does to every number that is divided by it. `/ask`, the lists and the side-by-side tool ask that last one, too. Whatever compares two years of one place asks there. `check:explore` reads the same marks again and lets no line go over one.
- An amount is what was really paid in its year. A sentence through the years has the real dollars of both years first, and what became of it only with the words "After inflation".
- `its size` is from half as many people to twice as many, and at least ten others. A place that has too few of them in its state stands beside places of the whole country, and where there are too few, too, the page offers no such view.
- The Census Bureau fills in some numbers itself. A number that it marks as estimated is in no file, neither as a place's own nor as one of the others. Where that is a place's newest number, the place has no row, because `/ask` tells the estimate, and an older number would contradict it. So Alaska and New York have no school spending here.
- Money from a state's own office is divided by the residents that the state counted, where it counts them (Washington). A federal count is divided by the Census Bureau's. A year without a count of residents isn't there.
- Left out: totals that the publisher prints although they can't be right, numbers marked as a likely slip, numbers that lie far from those of places like it, crimes that the FBI leaves out of its own yearly tables, and rates that would be divided by fewer than 2,500 people. A county that runs only a few of the schools in it never speaks for all of them, and one system of several speaks under its own name.

## The address of a view

What follows the `#` on a town's page. These stay as they are, because other parts of the page lead to them.

```
#property-tax/since-2002/washington
#police/in-2025/king-county/bellevue
#violent-crime/since-2022/its-size
```

The number, then `in-` a year or `since-` a year (with `-to-` another one). A change can count from any year that has a number: `#property-tax/since-2020/washington`. Then comes whom it stands beside: the state, the county, `its-size` or `its-size-in-the-country`. Last, if somebody was chosen, the end of that place's address, with `~` for `/`. The number alone is enough: `#tax-bill`. The names are the `key`s in `MEASURES`.
