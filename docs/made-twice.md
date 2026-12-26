# 107 of our tables, made a second time

**20 of the 107 had a serious mistake.** They had 31 in all. The second tables showed only 14 of them.

**Where two tables agree and both are wrong, look at the official file.** In the national tables that was so for all 9 such mistakes. Two agents who read the same wrong file agree on it. Another office's count shows it, or the same place a few years earlier.

Serious means that a reader would believe something false about a place or a year. [The page on our mistakes](https://civic.sh/accuracy) says how many are corrected. A corrected number has its line in `corrections.csv`, in the folder of its record.

On December 25, 2026, a model from another company (gpt-6.3-astra) made 87 of our tables for states and places again, and 20 national ones. It had the same official documents and didn't see ours, which Claude agents had made. A program compared the 8,868,265 numbers that stand in both. 182,910 were different. Somebody looked at each kind of difference, and not at every number.

## National tables: 8 of 20 were wrong

| | Where | What we showed | What is right |
|---|---|---|---|
| **The official file is wrong or not whole.** The second table had all 9, too | [Local budgets](../places/us/spending-governments), debt | Hereford, Texas, in 2016: $923 million | $1.7 million, says the state's list |
| | Local budgets, property tax | Old Bridge, New Jersey, in 2023: $203 million. That has the county's and the schools' tax in it | $43 million is the town's own |
| | Local budgets, spending | Boone, North Carolina, in 2024: $5.8 million. The file has only a part of that year | Nobody knows. In 2017 it was $24.6 million. 170 pages were like that |
| | [School money](../places/us/spending-schools), debt | Ysleta, Texas, in 2024: $33 million | $865.7 million, says the state's list. 6 districts were wrong |
| | School money, no debt | Danbury, Connecticut, in 2023-24: $0 | It wasn't reported. 84 zeros were like that |
| | School money, for each student | Mitchell, Indiana, in 2023-24: $36,745, divided by 650 students | About $16,300. The years around it have about 1,450 students |
| | [Elections](../places/us/elections-run), mail ballots | Indiana in 2024: 1,607,247 sent back. The state counts early voters among them | At most about 217,000 |
| | [Crime](../places/us/results-crime) | Los Angeles in 2024: 56,335 property crimes | 102,289, says the state |
| | Crime | Oakland in 2023: 15,490 violent crimes. The city took that count back | 10,190 |
| **We could have had it right from the same files.** The second table showed all 9 | [Drinking water](../places/us/results-drinking-water) | Arizona: 746 water systems, without the tribal ones | 915. 748 systems were missing |
| | Drinking water | Duncan, Oklahoma, had the system of its neighbor, with 6,426 people | Its own serves 23,000. 42 cities were wrong, and the second table showed 19 of them |
| | School money, debt | Greenport, New York, in 2023-24: $4.2 million, without short-term debt | $21.2 million. 4,930 numbers were too low |
| | School money, local | Nebraska in 2023-24: $1.2 billion | $3.4 billion. The Census Bureau printed both |
| | [Who spends it](../places/us/spending-who-spends-it) | Lee County, Florida, in 2022: $4.1 billion, without bodies that have closed or changed since | $6.4 billion. 717 counties missed some |
| | [Who gets the property tax](../places/us/taxes-who-gets-it) | Hennepin County, Minnesota: $338.8 million for special districts. Development areas were in it | $235.2 million. In 285 places the areas were more than half |
| | Who gets the property tax | Collingsworth County, Texas: 23 cents of each dollar for a community college | It's a hospital. We went by the letters "Coll" |
| | Elections, voters | East Hartford, Connecticut, in 2024: 36,318 people voted | 33,609 were registered. The file has that state's rows mixed up |
| | [Federal money](../places/us/about-federal-money) | Loans for veterans' homes in 2025: $51 billion, without those the government makes itself | $55.9 billion |

**How often is the Census Bureau's file of local money off by two times or more?** Some states count the same thing for the same places. On that day our pages differed from them this often:

| | Checked | Off by two times or more |
|---|---|---|
| Debt, cities in Texas | 338 | 55 |
| Debt, cities in Minnesota | 134 | 10 |
| Property tax, cities in Illinois | 435 | 91 |
| Property tax, towns in New Jersey | 257 | 47 |
| Property tax, Wisconsin | 926 | 31 |
| Property tax, New York | 1,249 | 7 |
| *For comparison: crime* | 3,936 | 4 |
| *Students, and spending on each of them* | 2,172 | 2 |

## Tables for states and places: 12 of 87 were wrong

| | Where | What we showed | What is right |
|---|---|---|---|
| **A column that holds something else than its name says.** The second table showed 0 of 4 | [New Jersey, town budgets](../places/nj/budget) | Swedesboro's tax for 2025: $3.6 million. Our column had other funds in it | $2.1 million. 136 taxes were wrong |
| | [New York, school taxes](../places/ny/taxes-schools) | Elmont's tax for 2023-24: $113.9 million. That had the high school district's tax in it | All of Elmont's local money was $59.6 million. 11 districts were wrong |
| | [Washington, property tax](../places/wa/taxes-property) | Vancouver's rate for 2024: 4.258. We had added a levy on only 0.9% of the city's value | 2.364. 33 rates were wrong |
| | [Washington, what voters approved](../places/wa/taxes-property-votes) | King County for 2025: $1,145.5 million. Bellevue's whole city tax was in it | $1,073.6 million. 11 years were wrong |
| **The wrong place, or one part taken for the whole.** The second table showed 4 of 4 | [Illinois, sales tax](../places/il/taxes-sales-rates) | Orland Park, from January 2027: 8.5%, the rate of a small part | 10.5%. 12 cities were wrong |
| | [Missouri, sales tax](../places/mo/taxes-sales-rates) | Prathersville: 5.975%, the rate of a town with the same name | 5.475%. 3 towns were wrong |
| | [Washington, sales tax](../places/wa/taxes-sales-rates) | Snohomish County, outside the cities: 9.3% | 10.5% in the transit area, 9.3% outside it. 12 counties had only the lower rate |
| | [Texas, debt](../places/tx/taxes-debt) | Sienna MUD 5 for 2025: $9.4 million. The state's list has it under two names | $86.3 million. 2 districts were wrong |
| **The state had corrected itself, and we still used the old number.** The second table showed 1 of 3 | [Washington, crime](../places/wa/results-crime) | Pullman's thefts in 2016: 153 | 447, says a note in the state's report |
| | [Washington, other crimes](../places/wa/results-other-offenses) | Pullman's fraud cases in 2016: 21 | 209, says the same note |
| | [Washington, lawsuits](../places/wa/lawsuits-payouts) | Corrections in 2022: $9.6 million | $16.8 million. 3 agencies were interchanged |
| **An error in the state's own file, and we didn't say so.** The second table had it, too | [Washington, schools](../places/wa/results-schools) | Central Valley's graduates in 2022: 5.8% | Nobody knows. The year after has 89.9% |
| **An incomplete count called final.** The program compares numbers, and not such marks | [Washington, crime](../places/wa/results-crime) | 375 county totals, such as Okanogan's 184 property crimes in 2023 | The sheriff had sent only six months |

## What showed the other seventeen

- **Another office's count:** 7.
- **Doubts that the second maker wrote down:** 5. It took the same wrong number, and wrote that something is odd there.
- **The same place in other years:** 2.
- **Our own sums,** such as a bill divided by the value of the home: 1.
- **Another record of ours:** 1.
- **A look at our own marks:** 1.

## A find can be wrong, too

Twice somebody else read the documents again, and ours was right. The state's newer reports on what defending Washington cost add the outside lawyers twice. And the Census Bureau's manual says that an amount below zero is subtracted, as we do.

## What this can't see

- **A mistake that both make.** 16 of the 31 were in both tables. There can be more that nobody has found.
- **An error in the official file, where nobody else counts.** For what towns owe, that is everywhere but in Texas and Minnesota.
- **Words and marks.** The program compares numbers. One agent read the words beside the second maker's.
- **Tables that weren't made twice.** That is 66 of our 153 for states and places. Agents looked up 3,343 of their numbers instead. 465 they couldn't find, five are still open, and one pair was wrong: [two kinds of care in Washington](../places/wa/spending-home-care) had each other's cost.
- **Who judged.** In the national tables, agents who didn't know which table was ours settled 114 of the differences. One agent settled most of the others, and knew. For every serious mistake there is a line in an official document.
