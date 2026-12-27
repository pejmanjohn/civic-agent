# What a place's page opens with

The page of a city, town, county or school district opens with something whole: a sales tax that is about to change, where a property tax dollar goes, or who pays for the schools. Where we know none of these, it opens with one sentence about what is different there. Programs pick the opening for every place at each build, and nobody writes any by hand. No database has them.

## Something whole comes first

Readers taught us why: one surprising number sounds like a complaint, even when it is true. A whole dollar with all of its parts names nobody as high or low. `site/scripts/dollars.mjs` runs last of the five programs in `site/astro.config.mjs` (`homes`, `explore`, `scenes`, `parts`, `dollars`) and puts one or two openings in front of the sentences of a place. It takes the first of these that a place has:

| | What opens the page | Only where | Pages, December 27, 2026 |
|---|---|---|---|
| 1 | A sales tax that changes on a day, and what the new tax is for | from 90 days before the day until 30 days after it, and not where only a part of the city pays it | 222 |
| 2 | Where the place's own property tax dollar goes | its receipt has at least two lines, is at most three years old and isn't in `registry/receipts-off.json` | 12,648 |
| 3 | Who pays for its schools: the state, local taxes and fees, the federal government | at least three of four people of the town live in the one school system | 33,095 |
| 4 | The property tax dollar of its county | a city or town without 2 and 3 | 1,537 |
| 5 | What is different there, by the rule further down | | 3,774 |

A page with a tax that changes has its dollar, too: it stands in the building of its subject.

- **The words:** `site/src/country/whole.ts` makes them out of numbers alone, for the page and for the check. Every part is named with its cents, the largest first, and what is left for "others" is never larger than a part with a name. It says how sure the cents are: as charged, by the rates of a year, or going by how all of it was divided.
- **What a new sales tax is for:** `registry/sales-reasons.json`, with the state's notice for each.
- **The lights:** `site/src/country/dollar.ts`. One light is one cent and hangs over the building that gets it. For a sales tax it is ten cents of the tax on $100. No part is brighter than another, except what is new.
- **A press on a part** sets it among the same part elsewhere, and names the group: `site/src/country/middle.ts`. One number has one yardstick on the whole site. A tax dollar stands beside places on the same side of 2,500 people, as on the receipt. A school dollar stands beside all districts of the state, as on the doors.
- **"Typical"** is the middle one: "typical Ohio town $1,652". Not "usual", which sounded like a judgment, and not "middle town", which readers took for the name of a place.
- **What stands under it** doesn't say the same again. Under who pays for the schools it is how many students there are, and under a tax it is the bill of a home (`begins` in `site/src/country/town.ts`). It goes by the kind of opening, and never by whether a number looks good or bad.

Checks:

- `npm run check:dollars` reads the finished sentences back into numbers and holds them against the receipts, the Census Bureau's school money, the states' lists of rates and the map of who lives in which district. It uses nothing of the program that made them.
- `npm run check:charged` does the same with every "charged 26% more". Those words never stand without the dollars of both years, the inflation, and that the record doesn't say why.
- `check:one` holds that one thing has one number on the whole page, `check:empty` that no picture is empty, `check:street` that the doors fit, and `check:coming` what the page says while a record is on its way.
- `TODAY=2027-02-01 node scripts/dollars.mjs <folder>` shows the openings of another day.

## What is different there

One sentence opens the page where there is nothing whole, and up to three more follow. On all other pages they stand in their buildings. `site/scripts/scenes.mjs` works them out, right after `explore.mjs`.

- The words: `site/src/country/scenes.ts`, a few forms for each kind, so that neighbors don't read the same sentence.
- Who decides it: `site/src/country/deciders.ts`, with the names of boards and the rules of each state in `registry/deciders.json`. Each has the page and the words that prove it. `python3 -I registry/deciders.py --check` opens every page and looks for them.
- The numbers, the ranks and the choice: `site/scripts/scenes.mjs`. The whole country takes about 40 seconds. It says which kinds had no sentence that fits on a phone.
- The check: `npm run check:scenes`. The edges, such as a tie or a day that has passed: `mcp/test/scenes.test.mjs`.
- To read some aloud: `npm run read:scenes -- 100`, with `SEED=2` for others, `IDS=oh/dayton` for one place, `KIND=cents.low` for one kind, `--forms` for how often each form appears.

## The rule

Only what somebody in office decided, pays for or answers for takes part. Rent, income and what homes are worth never do.

1. **How far out.** One of 4 gets 1 point, one of 8 gets 2, one of 16 gets 3, up to 7. A place stands among all of its kind in its state that have the number, and there have to be ten. A change stands among the changes of the others.
2. **How sure.** Whoever is inside both margins of a survey counts as just as far out, so doubt lowers the rank. A change of a survey has to be one and a half times its margin.
3. **How large.** A number that is rare but close to the middle one is no news. Each has its own measure in `LARGE` and `POINTS`.
4. **How much it matters.** A weight for each kind. A county's number counts 0.65 on the page of a town, and its schools' 0.85.
5. **One of each subject**, four at most. Below 8 of 10 nothing is called different. When there are fewer than three, plain facts fill up.
6. **Never first:** crime that is high or rising. There is at most one such thing on a page, and it says how it changed.
7. **What opens the page** is what is decided there, before who works there and before what is true of the whole county (`OPENS` and `PLAIN`). A place's own share of the property tax, its tax against the year before or a sales tax that changes can come first even when it is ordinary. How many people work for a place counts half, and so does a number of its county. A count from before 2020 opens a page only when there is nothing else.

An ordinary place opens with a plain fact and its number: "For 2025, city hall got **27 cents** of each property tax dollar." When the number is close to the middle one, the scene has `plain: 1`, and the page can say "About the usual here" over it.

Left out in every place where they could count, as a place's own number and as one of the others: what the Census Bureau filled in itself, all of it or most. That is a third of the counts of workers, and the school spending of all of New York. So are, for the number of students for each teacher, 40 districts that report at least one and a half times as many teachers as all of their schools together, those where a tenth of the students or more learn online, and 231 where a tenth or more are in none of the district's schools, because it pays for them in another one (`registry/doubted_teachers.py` finds all three).

Left out, because they are more often a slip in a file than a fact: a tax that changes by almost half or nearly doubles in a year, anything that more than doubles from a first number of long ago, a tenth or ten times the usual tax or spending, more than ten times the usual debt, school spending far from the usual (an online school for the whole state), property crime that falls by more than 70% (the police stopped reporting), a number of students that jumps between two counts (a merger, or a school on the internet), and every number that `far` names.

## How it is said

Ten residents read the first four towns. This is what they taught:

- **Nothing leans.** Never "only", "just", "still", "even", "anyway" or "that's ordinary". The thing itself is as strong.
- **Dollars as they were.** A change names what was paid in both years, and "after inflation" stands in the same sentence as the percent. Who stands beside whom is worked out after inflation. When more dollars buy less, the headline says "grew less than inflation".
- **Who decides it** stands in each scene, and never the name of a person.
- **A survey that can't tell says so.** "About the usual" is said only of a number that lies within a quarter of the middle one with its margin, and "as most towns did" only when more than half did about the same. A margin of more than a quarter is named.

Then a reader from another company held 90 openings against the offices, and asked of each: could somebody at that office say that this isn't so? 18 were true, 63 not quite, and nine false. Since then:

- **Every number is told as of its time**, in the past and with its year: "In 2022, this village had no full-time workers." When the headline has no room for the year, the line under it has it. A headline without a verb always has its year. The survey behind a bill, the EPA's list and the count of public bodies have their time in `when`, which stands under the sentence with `from`: "Census Bureau survey, 2020 to 2024". So the page has to print both. Only a tax that changes on a day to come is told ahead. Nothing says "this year" or "a year ago".
- **A share says of whom.** "77 of 100 active voters" where a state's counties keep their lists of active voters alike and only those are counted, and "registered voters" everywhere else.
- **A mail ballot didn't always come by mail.** The office counts ballots of that kind, and many are brought to a drop box. So "71 of 100 votes in the county were on mail ballots."
- **"More than half" is counted**, and never taken from the middle. "Most" isn't said at all.
- **The bill is the Census Bureau's survey** of five years, and says so below. What a bill is beside the value of homes compares two middle numbers, so it is never called a tax rate.
- **Whose tax dollar it is.** Eleven states print rates, and there the split holds for a home and not for a farm or a shop: "City hall got 22 cents of a home’s property tax dollar." In Arizona, Michigan, South Dakota and Vermont it holds only where the owner lives in the home, and the sentence says so. A township's share holds "outside its village", where the same home doesn't pay the village, too (`registry/towns_with_places.py`). A tax is told *for* its year and not *in* it, because in many states it is paid in the next one. South Dakota's sentences name that year. A rate of zero is "no property tax", and "less than a cent" is a small tax.
- **"The usual" needs somebody near it.** At least three places, and three of a hundred, have to be within a fifth of the middle one (six points of a share, two of a change, one of what is counted whole). Ten cities in Nevada had from 37 to 2,797 workers and none near 375, so nothing is compared there. And who has no number for a reason counts all the same: the Census Bureau says of some bills only that they are below $200 (`registry/low_bills.py`). They count at the low end. In Louisiana that is more than half of the cities, so none of them has a usual bill.
- **Counts of crime have all their months.** The FBI's file of monthly reports marks a month that wasn't reported. Where other months rule out that nothing happened, that year is left out of every line, and a town whose newest year it is has no crime scene (`registry/crime_months.py`). What a department leaves out of a month that it did report has no mark: Jackson, Mississippi is in the list by hand.
- **"For its size" isn't said.** The others are of every size. A rate is called a rate, or "for each resident".
- **"Counted" stands where some are missing**: "one of 109 counties counted in Missouri", which has 114.
- **What the money was for.** A building boom, a tax that jumps, a debt and a vote on borrowing ask what for. Our records hold the amounts, so the line says "The record doesn’t say what for." Washington's file tells streets apart, and nothing else.
- **Whose part of a sales tax changes** is said only where the state's list prints it. All of Moniteau County, Missouri goes up by half a cent, and it is an ambulance district of two counties. Elsewhere: "The state’s list doesn’t say whose part it is."
- **Crime falls by what the police counted**, "253 in 2022 and 176 in 2025", and the rate for every 1,000 people stands beside it. Where many people have moved in, the rate falls much faster.
- **A place that lies in no county** has no county beside it. The registry leaves `county` empty for Virginia's cities, and for a city that is its own county.
- **One of several school districts** is named in the headline, and a county's page tells nothing about one. "Schools" stands alone only where the federal map has exactly one district with land in the place (`registry/school_areas.py`). Any land at all counts, because 40 people of one township in Ohio live in a thousandth of it that belongs to another district. A county that runs several systems says nothing about them.
- **A county's sales tax** is the rate outside its cities, and the headline says so. A tax that changes in one part of a city and not in another isn't told (`registry/sales_parts.py`).
- **Lead stands under every number of violations**, in the words of `lead.ts`: too much of it isn't a broken rule, so Mendota had none while its own report had lead over the limit. "No violation" never opens a page, and nothing says "safe". `check:water` asks the same of every page.
- **Violations are counted, not rules**, with how the EPA lists them: resolved, archived or not resolved. Where nothing is resolved, it says that the list doesn't tell if they were fixed. Nine systems on tribal land have a number of an EPA office instead of a state, and that office enforces the rules there, as in Wyoming.
- **Who decides** is "the people elected to run the township" where we don't hold the name of the board. Where the law differs from town to town, as in most of New England, or where two bodies pay for one school system, nothing is said.
- **Two bodies with one name.** The page of the City of Groton says that the Town of Groton runs the schools.

### Whom it stands beside

A neighbor is of about the place's size, and near. Twice as large counts like being almost twice as far away. The state's largest city never stands beside a place with less than half its people, because it makes each of them look small or strange. The first scene brings a few of them in `near`, and the picture names those, and nobody for being large. A school district is known without "School District", as Mercer Island, unless another one in the state would be called the same: then its number, its whole name or its county stands there (`calls` in `site/src/country/sky.ts`).

A vote says what it was about: "57 of 100 voted to borrow for schools. It needed 60." A tax for each resident says that homes and businesses pay it, because a town with many offices has more of it.

### Short enough for a phone

A headline, at most two short sentences, and one comparison. A phone's first screen has 64 words on the usual page and never more than 80, all of the page's own words counted, and `check:scenes` holds that. `scenes.mjs` counts them, too: what doesn't fit stands in its building, and the page opens with the next best. What only a specialist needs stands behind the number: when a violation counts, what else a debt could hold, how many have a number. What keeps somebody from taking away something false stays.

"The usual" is the middle one: half have more, and half have less. `inPicture()` in `scenes.ts` says of each sentence whether the lights show it, too. A phone leaves those out.

## `/homes/scenes/<state>/<nn>.json`

In the same sixty-four groups as the answers. Read it with `scenesIn(file, id)`: what many places share stands once in `said`. A place takes about 1.3 KB and never more than 2. Whoever would need more has three scenes instead of four.

| Field | What it is |
|---|---|
| `kind` | the number and what is said about it: `bill.high`, `cents.mid` |
| `head` | the sentence, with the part to light up between `**` |
| `line` | what stands under it. `{W}` is a place that the reader can change, `{V}` is its number |
| `set` | the lights: a file under `/homes/`, the rows in it, and the year |
| `since` | of a change, the year it is counted from. The sentence counts only who has a number for both years, and `lightsOf` in `lights.ts` leaves out the lights of all others |
| `me`, `w`, `near` | whose light is ours, who `{W}` is first, and the neighbors that the first scene's picture may name: numbers in `places` of `explore/<state>.json` |
| `own`, `unit`, `from`, `when` | our number as it is printed, what it counts, who says so, for when |
| `more` | the explorer's address with the same number, and for a change the year it counts from. Without a `/` in it, it is only the nearest that the explorer has |
| `ask` | the name of the answer that has the number |
| `fills` | what the answers don't have and this does, such as `debt`. The page never lists it as missing |
| `who` | `say`: who decides this in this state. `next`: when they meet, where we keep their calendar. It holds until the meeting begins, and `until` is that moment on the clock of its place: `2027-01-04T19:00:00-05:00`. `/who/<place>` says who they are |
| `day`, `then` | only for a tax that changes: from that day on, these two sentences hold |

## `/homes/scenes/numbers/<state>.json`

The rows that `explore/<state>.json` doesn't have, in its shape, for the same places. 2.8 MB for the country.

| Rows | What they are |
|---|---|
| `cents` | cents of a property tax dollar that go to the place's own hall |
| `homerate` | the typical bill for each $100,000 that a home is worth |
| `levy` | its property tax against the year before, in percent |
| `cars`, `burglary` | for every 1,000 people, from 2,500 people on |
| `staff` | who works full time for it, at the counts of March 2017, 2022 and 2025. A place stands beside those that were counted in the same year |
| `pupils`, `fed` | students in fall, and federal money of every $100 for the schools |
| `turnout`, `polls`, `early`, `mail` | how many adult citizens voted, and how, in percent. Counties |
| `bodies` | public bodies that tax or serve people in the county |
| `build`, `bus` | Washington's building work against six years before, after inflation, and Ohio's bus riders who go to a private school |

`wa-votes.json` has one place for each school vote that needed 60 of 100: the district, its name, the day and the amount.

## What the check holds

For every scene, and not for some by lot: our number against what `/ask` says, or against the tables where `/ask` has none like it. The middle one, how many there are, "9 of 10" and "704 of the other 1,424" are counted again from the files, and so are the dollars of both years and what inflation leaves. No form may open more than one page in ten, no word may lean, and nothing that stands here may be listed as missing. Every number has its year and no verb of today, a number that is turned into words ("twice the usual", "one for every 305 people") is worked out again, and the violations that the EPA lists as resolved, archived or neither add up. `TODAY=2027-01-01 node scripts/scenes.mjs <folder>` and the same day for the check show what holds on another day.

Amounts through the years come from `explore/<state>.json` as they were paid, with `worth` beside them: what a dollar of that year is worth in the last one.

## The sky over the street

The first scene opens the page, and its lights hang over the town's street. For something whole they are cents, and what follows here is about the lights of other places. The others are one line each in the building of their subject, and what stands behind each opens with a press (`also` in `site/src/country/sky.ts`). One whose number an answer in the same building says already is left out.

- `site/src/country/lights.ts` works out where each light stands. Left and right is its number and never anything else. Up and down is only room. Its size says how many people live there, or how many students a district has.
- `site/src/country/sky.ts` draws it as finished HTML, once for a phone and once for a wide screen. The build and the Worker run the same lines, so the page needs no script for it.
- `site/src/scripts/sky.ts` says whose light somebody pressed. It loads the same files and works out the same cloud, only when somebody touches it. So `/homes/explore` and `/homes/scenes/numbers` are open to every browser (`mcp/cloudflare.config.ts`), and everything else in `/homes` is not.
- The lights come on once, in 0.7 seconds, and then stand still. With reduced motion they are there at once.
- On a phone the sentences about the middle one and about the other place are left out, because the picture says both.
- Where lights lie past the end of the line, its end says "and more" or "and less". A year that isn't in the file gives no sky at all.
- A link into the explorer stands only on a page that has that number in its explorer.
- A place without a scene, or without the file of its numbers, keeps the opening it had before.

`mcp/test/sky.test.mjs` holds that every light is there, at its number, inside of the picture. `npm run check:wide` holds that no name over the lights is cut at the edge of the screen.
