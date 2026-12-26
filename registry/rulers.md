# How often the Census Bureau's file of local money is right

`python3 -m engine.ruler` holds the numbers of `places/us/spending-governments` against the lists that some states keep of the same money. `rulers.json` says which list goes with which number, and why. Run it after each new file of the Bureau.

A sentence stays on the pages when at most 1 place in 50 is off by two times or more, and at most 1 in 10 by a quarter or more.

## The result on December 25, 2026

| Sentence | Kind | Checked | Off by two times or more | Off by a quarter or more | Without Illinois |
|---|---|---|---|---|---|
| Spent | cities | 1,539 | 0.8% | 8.0% | 1.5%, 14.5% |
| | towns | 1,161 | 1.8% | 8.1% | 0.9%, 19.1% |
| | counties | 164 | 1.2% | 9.1% | 1.4%, 9.7% |
| | special districts | 1,948 | 1.9% | 8.3% | 2.0%, 10.4% |
| Taken in | cities | 1,251 | 0.2% | 1.1% | 0.0%, 2.6% |
| | towns | 1,177 | 1.1% | 2.7% | 0.0%, 0.0% |
| | counties | 132 | 0.8% | 5.3% | 0.0%, 2.6% |
| | special districts | 1,980 | 1.3% | 4.9% | 2.3%, 10.5% |
| Police | cities | 948 | 0.6% | 3.8% | 1.2%, 3.4% |
| | towns | 49 | 2.0% | 24.5% | 2.5%, 30.0% |
| | counties | 124 | 1.6% | 7.3% | 0.0%, 5.1% |
| Property tax | school districts | 2,111 | 0.3% | 5.3% | |

**"Spent" passes the second bar only with Illinois.** The numbers with Illinois can't be made again with this program: the state's comptroller publishes them as files for Microsoft Access, and nobody has turned them into a table here yet. `rulers-wanted.json` says where they are. In 20 differences taken by lot, 16 were another way of counting, such as loans paid back, linked bodies or one-time building, and one was a real slip of the Bureau.

"Police" stays for towns although it's off by a quarter in 1 of 4. 11 of those 12 towns are in Rhode Island, 6 too low and 5 too high.

## What the pages don't say

| Number | Kind | Checked | Off by two times or more | Off by a quarter or more | What a page says |
|---|---|---|---|---|---|
| Owed | cities | 616 | 15.9% | 34.7% | the state's own number in Texas and Minnesota, nothing elsewhere |
| | counties | 81 | 11.1% | 37.0% | the same |
| | special districts | 320 | 9.7% | 20.3% | the same |
| | school districts | 959 | 2.5% | 7.6% | the same |
| Property tax | cities | 2,858 | 8.3% | 31.7% | the state's own number where it has a list, nothing elsewhere |
| | towns | 3,916 | 3.4% | 20.3% | the same |
| | counties | 334 | 2.7% | 15.0% | the same |
| | special districts | 1,376 | 2.9% | 17.7% | the same |
| Fire | cities | 270 | 3.0% | 10.0% | never named as the largest part |
| | towns | 31 | 19.4% | 25.8% | the same |
| Roads | counties | 130, with Illinois | 2.3% | 10.0% | never named as the largest part |

`mcp/src/unsure.ts` has these shares in the sentences of the box.

## A year counts only if it looks whole

`extract.py` leaves a year out of the numbers and keeps it as `not_whole` when
- **many services are missing:** at most half of those in another year, and less than 0.8 of its amount
- **far less goes out than came in:** under 0.4 of it, and under half of what another year has
- **far more goes out:** three times what came in and was borrowed, or more

Special districts have only the last two, with 0.6 and 0.9 in the second one, because without them they stay above the bar. So does New Jersey, where all 12 years that this throws out were wrong beside the state's budgets.

**Why the limits aren't wider.** In Illinois, Washington, Wisconsin, Minnesota and Michigan the state itself hands in what every place reported, so a part of a year hardly happens there. How often a rule fires there is how often it's a false alarm:

| Rule, for cities, towns and counties | In those five states | Elsewhere | So real alarms there |
|---|---|---|---|
| many services missing | 0.2% | 3.0% | 94% |
| under 0.4 of what came in, and under half of another year | 0.2% | 1.4% | 88% |
| under 0.6 of what came in, and under half of another year | 0.8% | 2.6% | 70% |
| under 0.6 of what came in, and under 0.9 of another year, but not under half | 2.6% | 3.8% | 31% |
| three times what came in, or more | 0.2% | 1.5% | 85% |
| 1.75 times what came in, or more | 1.5% | 3.8% | 62% |

A first version had the wider limits. It threw out 15,859 years, and in Illinois 64 of 66 cities it called "a part" were right. That's also why a page says that the file "seems to have" only part of the money.
