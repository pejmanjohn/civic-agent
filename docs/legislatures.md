# Who sits in a state's legislature

`places/<state>/officials-legislature/` has one row for each seat in the state's senate and house: who holds it, their party, the district, and when the term ends. `places/us/officials-legislative-districts/` says which districts each town, county and school district is in. The Census Bureau's number for the district joins the two. That is how a town, or an address, leads to a name.

## Bring one state up to date

New members start on a day the state's law sets, most often in January after an election. That day is `next` in `source.json`, and the state then comes up in `./civic next --keep-going`. A seat can also change hands on any other day.

1. In the state's folder, run `python3 -I extract.py`. It reads the state's own list and writes `entries.csv`.
2. If a new term has started, make sure that the list shows the new members. The state's site can be days late. If it still shows the old ones, say so and let it go.
3. Change the days of the term at the top of `extract.py`, and run it again.
4. In `source.json`, change `retrieved`, `next`, and what `covers` says about new and old members.
5. Run `./civic check --online <state>/officials-legislature`. It stops if a seat is missing, if a seat is there twice, or if a district isn't one of the Census Bureau's.

If the state's site has changed and the script stops, mend the script. Never type in a name.

## Add a state that is missing

`registry/wanted/<state>.csv` says where its list is and what to look out for. [Idaho's folder](../places/id/officials-legislature) is a good one to copy.

- Take the names from the legislature's own list, or from the state's Secretary of State. Open States, Ballotpedia and Wikipedia are not sources.
- If the site's `robots.txt` says no, or the site turns programs away, stop there.
- Never copy a home address, a private phone number or a birthday, even when the state prints them.

## The rows

| Column | |
|---|---|
| `id` | `upper-` for the senate or `lower-` for the house, then the Census number of the district: `upper-16014`. Several people for one district each add their own seat: `lower-16014-a`. If the seats have no names, the last name does it: `lower-34014-smith`. A seat that a whole state elects, or that lies over several districts, starts with the state's two digits: `upper-72-at-large-smith`. Nebraska's one chamber and D.C.'s Council are `upper` |
| `title` | The office, the district and the party, in that order: `State Senator, District 14. Republican.` One short fact can follow, such as `In the Senate since 2019.` The party is written the way the state means it. Nebraska's says `Elected without a party label.` |
| `text` | The name as the state prints it, or `Vacant` |
| `date` | The day the person's term in this seat began. Blank if no official page says it |
| `until` | The day the term ends |
| `url` | The member's own official page |

`registry/legislatures.json` has the name of each chamber and how many seats it has.

## What it can't say

- How many people live in each part of a split town. Land isn't people, so only the address is sure.
- Which towns share a "floterial" seat in New Hampshire's House. The Census Bureau has no borders for those.
- How members voted.
