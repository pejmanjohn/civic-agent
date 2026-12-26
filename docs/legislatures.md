# Who sits in a state's legislature

[Idaho](../places/id/officials-legislature) is the example to copy: one row for each seat, a small script that reads the state's own list, and the day the terms end. `places/us/officials-legislative-districts/` says which districts each town is in. The Census Bureau's number for the district joins the two. So once a state's folder is merged, its towns, its addresses and the MCP all name the members, with nothing else to change.

## Add a state

1. `registry/wanted/<state>.csv` says where its list is, how many seats there are, when new members start and what makes it hard.
2. `./civic new <state>/officials-legislature --entries`. Then copy Idaho's `extract.py`, and change how it reads the page.
3. Write one row for each seat:

| Column | |
|---|---|
| `id` | `upper-` for the senate or `lower-` for the house, the Census number, and the seat if a district has several: `lower-16014-a`. If the seats have no names, use the last name: `lower-34014-smith`. A seat that everybody in the state elects, or that lies over several districts, has only the state's two digits: `upper-72-at-large-smith`. Nebraska's one chamber and D.C.'s Council are `upper` |
| `title` | `State Senator, District 14. Republican.` The party is written the way the state means it. One short fact can follow: `In the Senate since 2019.` |
| `text` | The name, or `Vacant` |
| `date` | The day this person's term in this seat began. Blank if no official page says it |
| `until` | The day the term ends |
| `url` | The member's own official page |

4. In `source.json`, `covers` says if these are the old or the new members, and `next` is the day new ones start.
5. `./civic check --online <state>/officials-legislature`. It stops if a seat is missing or a district isn't one of the Census Bureau's.

## Watch out

- **The list can be ahead or behind.** Some show the winners before they start. Write down who sits there today.
- **Never guess a first day.** Look for who was appointed or won a special election. Leave the day blank if no official page has it.
- **Half a senate at a time.** Find out from the election results which districts end when.
- **Districts with names.** In Alaska, Massachusetts, New Hampshire and Vermont the Census numbers aren't the district's own. The Bureau's tables, linked in `places/us/officials-legislative-districts/proof.json`, have the name beside each number.
- **Private things.** Many lists print home addresses, phones, birthdays and families. Take the name, the seat and the party.
- **A site that says no.** If `robots.txt` or the site turns programs away, stop there, and look for another official list: the Secretary of State, or the state's map office. Open States, Ballotpedia and Wikipedia are not sources.

## Bring a state up to date

On the day in `next`, the state comes up in `./civic next --keep-going`. Open the state's own list. If it still has the old members, let it go and try again later. If it has the new ones, bring `entries.csv` up to date from the list, change the days of the term at the top of `extract.py`, and change `retrieved`, `next` and `covers`. Don't run the script. Somebody else wrote it, and on your computer it could do whatever you can. After you send, GitHub runs it in a closed container, and says which lines come out differently.
