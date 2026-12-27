# Councils, every day

Who sits on the council, what is on the next agenda, what was decided, and who voted no. A program reads it from the city's own meeting system once a day. No AI is involved.

```sh
./civic next "council meetings for columbus, ohio"   # says if a program can do it, and prints every step
./civic new oh/columbus/meetings       # makes the folder and checks it. Also officials and laws
./civic councils                       # what the daily job runs: every council on the site
```

| File | What it does |
| --- | --- |
| [registry/systems.tsv](../registry/systems.tsv) | Which system each place uses, how we know, and whether a program may read it |
| [engine/legistar.py](../engine/legistar.py) | Asks Legistar's public service |
| [engine/agendacenter.py](../engine/agendacenter.py) | Reads the agenda page on a city's own CivicPlus site: dates, boards and links |
| [engine/council.py](../engine/council.py) | The same rows from either one, and every rule for what is left out |
| [engine/motion.py](../engine/motion.py) | Reads what a vote was on, from the clerk's own words |
| [engine/notes.py](../engine/notes.py) | Takes the votes out of a clerk's note, and nothing else |
| [engine/plain.py](../engine/plain.py) | Reads the city's title down to what is decided, with a verb first |
| [engine/easy.py](../engine/easy.py) | Takes the capitals out of the middle of that title, and leaves the names |
| [engine/councils.py](../engine/councils.py) | The daily run |
| [.github/workflows/councils.yml](../.github/workflows/councils.yml) | Runs it on GitHub's free computers. The job that asks the cities can't write. The other one checks what came, writes the branch `councils`, which has no history. It starts no publish, because each one still costs money. What is new goes live with the next one |
| [mcp/src/council.ts](../mcp/src/council.ts), [council-answer.ts](../mcp/src/council-answer.ts) | The answers, for `find_data`, `search`, the question box and the page of an address |
| [mcp/src/hide.ts](../mcp/src/hide.ts) | Takes a line off everywhere at once |

## What is in, and what isn't

- **Votes count when the city marks its minutes final.** Legistar's service also gives out draft votes and hidden agendas. The city's own page doesn't show them, so we don't either.
- **A vote is on a motion, not on the item.** "Motion to table the ordinance. The motion carried" means the ordinance was put off, and some clerks still file it under "Approve". So the clerk's sentence comes first (`EventItemActionText`) and the name of the action second. Only a motion to approve the item itself lets us say it passed or failed. Everything else says what the motion did: "Put off to January 11", "A try to put it off failed", "Sent to a committee".
- **Some votes are only in the clerk's notes.** Legistar has a list of votes for an item, and beside it a note where the clerk writes freely (`EventItemMinutesNote`). Seattle's amendments, St. Paul's motions to wait and Fresno's noes to one item of a list stand only there. The note comes with the same question, so it costs nothing more. We ask for it once the minutes are final.
- **Of a note we take the count, the result and the members, and nothing else.** Notes name people who came to speak, and what happened to them. `engine/notes.py` reads a note and gives back numbers. One of them is the number of a change to the budget, such as 8A, when it stands right before the count. Its form allows digits and one letter, so it can't be a word. Nothing keeps the note: no file, no log, no error, no test. A name counts only when it is on the council's list of members for that day. When one name of a side isn't, that side has no names. Never print a note to find out why it can't be read. Replace each word that isn't about voting with an "x" first.
- **The record says where a vote comes from.** "This vote is from the clerk's notes." When the list and the note count one vote differently, the line gives both: "Failed, 3 to 4. This vote is from the clerk's notes. The city's list of votes says it passed, 6 to 1." The city's list gives every item of a consent calendar the vote on the whole calendar. So there the note is right about the item. Everywhere else the list counts, and the line says what the note has.
- **A vote that we can't read is counted and named as such,** in the line of its meeting and in `leaves_out` of the votes.
- **When we can't tell, we quote.** `A motion "to give staff until spring" passed, 4 to 1.` That is about 3 votes in 100. When the quote could name a private person, the vote says so little that nothing can be wrong: "A motion about it passed. The city's page has its words."
- **A title says what is decided.** `Approve override of the Mayor's veto of "RESOLUTION - Approving an Amendment to …"` is "Override the mayor's veto of a change to …". A title that no rule fits stays as the city wrote it. The rules cut and turn around, and they never guess. "Between the City of Edmond and the Board" is shortened only in Edmond's own record. The city's words are behind the link.
- **Capitals go last.** The check for private names finds a person by the capitals, so `engine/easy.py` runs after it. A word that is also a name, a place or a brand keeps its capital. When you add a rule, read every title that it changes, in all cities.
- **The page of a place shows the newest thing that was decided** (`newest()` in `engine/council.py`). Calendars, minutes, the agenda itself, lists of bills and who may speak stay in the list of votes and never come first. Neither does what is only planned, sent on or put off with nobody against it. On one evening an overridden veto comes first, then what somebody voted against, then what is about streets, homes, money and the like. When there was only paperwork, nothing is shown.
- **Votes stand in the order of the minutes** (`EventItemMinutesSequence`), never by their numbers. The last vote on the item itself is its result. An earlier one says what came of it: "It passed later in the meeting."
- **"The agenda is out" needs an agenda.** A city can mark one final weeks before anybody can open it. So without a file, we look at the city's own page of the meeting.
- **An agenda page says nothing about the next meeting.** On an AgendaCenter page we see which agendas are out, and a sooner meeting may have none yet. So no sentence says "next meeting", "last meeting" or "calendar" there. It says "No agenda for its next meeting is out yet", and "last met, by its agendas". `./civic check` refuses anything else.
- **We don't read these towns' calendars.** Their robots.txt lets programs open `/Calendar.aspx` and shuts out AI crawlers by name, on all 35 sites that we looked at on December 27, 2026. That is an "ask" in [registry/README.md](../registry/README.md), so the owner decides first. Until then nobody opens one, and no agent is sent there.
- **Clerks file more than agendas there:** letters from residents, handouts, bids, private minutes, notices. A row counts only when its name leaves no doubt that it is the agenda of a meeting of that board (`named()` in `engine/agendacenter.py`). In doubt it stays out, and then nothing is said about whether an agenda is out. Its name is never copied. A word that we don't know may stand only where a topic belongs, and a word for something from a resident keeps the row out wherever it stands. A cancelled meeting links to the town's agenda page and never to a file.
- **Whose council is it?** A county's page can hold the councils of small towns, and a town's page the trustees of a club. A name right before the word for a council has to be this place's own (`is_council()` in `engine/council.py`).
- **Before you change these rules, look at real pages:** 45 councils by lot, every row beside what the clerk calls it, and draw new ones after each fix. It took nine lots in December 2026, 327 councils, until one had nothing wrong. Open the files, too: 3 of 839 agendas gave another day than their page, and 6 of 456 minutes were of another meeting. No page shows either.
- **When a row gives two days, it stays out.** One town had its meeting of November 9 under November 6.
- **Two meetings on one day are two lines,** each with its kind: "A work session." Two editions of one agenda are one line, and the newest one stands.
- **The site's own agenda tool makes empty pages for a whole year ahead.** So for a coming meeting we open that page, at the pace the site asks for. When it is empty, the line says that the agenda isn't out yet.
- When a result looks wrong, fix `engine/motion.py` and add the clerk's sentence to [its test](../engine/tests/test_motion.py). Never fix one row by hand.
- **A vote that somebody opposed is news.** It gets every member's vote. What passed with nobody against is one line. Licenses, honors, claims and lists passed together are only counted.
- **One "no" against a whole list** is one line on the meeting, not forty split votes.
- **Private people's names stay out.** Where people stand (appointments, claims, zoning, licenses, appeals, property, jobs, honors, resignations), two capitals in a row that we can't place are enough to say less: "An appeal", "A license or permit". Everywhere else it takes a run that looks like a person. A label has to be right, so a title that fits none is only "A resolution. The city's page has its title". We know companies, streets, places and people in office, and the words in [plain_words.txt](../engine/plain_words.txt) and [plain_capitals.txt](../engine/plain_capitals.txt). A word that is somebody's name never goes into those two. The clerk's sentences are never printed whole for the same reason. The members' own names are public, and only the ones in the record's `members.csv` count as members.
- **`./civic check` refuses such a title,** also in a folder that somebody made by hand. It gives the entry's id and a plain title to use, and it never repeats the title, because everybody can read what a check says on GitHub.
- **What could still get through:** a last name alone in a place we didn't think of, a name in small letters, and a person whose first and last name are both ordinary words. A company named after somebody stays, because it is a company.
- **When a name gets through,** the page's "Say it's wrong" sends the address of that line, and [docs/owner.md](owner.md) has the one line that takes it off in two minutes. A title that we already have passes today's rule for names again each day, whoever wrote it.
- **A link has to be on the council's own meeting site.** A row that leads anywhere else stays out.
- **We never ask for addresses, phones or email.** The service has them for members, and some are homes. A city can keep a member's district in a free field (`OfficeRecordExtraText`). We take a district from it and nothing else.
- **We link to the city's pages and never open its files.** Legistar's own service and pages let in a program that gives a name of its own, as ours does (`civic-data-client/1.0`). Both refuse `curl` and Python's library under their standard names, with "403 Access Denied" (seen on December 25, 2026). So let `./civic` ask. If it is refused itself, that is a no: stop, and don't try other names. The websites that hold its attachments (`legistar1.com`, `legistar2.granicus.com`) say no in their robots.txt.

## Adding one is the easiest good deed

A program can read about 1,700 more councils. Each of those pages says so, with the one line to paste. An agent asks one question and runs two commands. On December 24, 2026, two fresh agents did Napa and Citrus Heights, drawn by lot, in 3 minutes and 1 minute, with about 54,000 tokens each. Most of those are what an agent loads before it begins. Votes take longer, about 15 minutes and 110,000 tokens, because somebody has to read their titles.

## Why no second agent reads each day's change

A person's record is read again because a person or an agent can misread a page. Here nothing is read by judgment. These things protect it instead:

1. The program was read and has [tests](../engine/tests/test_councils.py) for what goes wrong in real councils.
2. The word for a vote decides, never the code beside it. Some cities file "Absent" as a no. A word we don't know leaves the vote out.
3. Whoever votes has to be on the city's list of members. There can't be more votes than seats, or too few to decide anything.
4. The count has to fit the result. A motion can't pass with more no than yes. The clerk's words have to fit it too: "The motion failed", filed as passed, is left out, and the meeting says so.
5. When more than one vote in five fails these, that city stops for the day, and the others go on. Its records stay as they were, and the run says why. A new city that writes its motions in a way we can't read stops the same way, until somebody has read them and taught `engine/motion.py`.
6. If the shape of an answer changes, or half the members disappear, the city stops too. **When fewer are missing, nothing notices.** Around an election a system can leave out somebody who was elected again until the new term begins, as San Diego County's did in December 2026, or give a member an end that isn't one. Whoever adds a list of members holds it against the council's own page. The daily run doesn't.
7. `./civic check` reads every changed folder before it is saved, and takes back one that fails.
8. `check --online` asks the city's system again and compares a meeting with ours, vote by vote. One question gives all the votes of one member, so a few dozen questions stand for hundreds. Split votes, one vote of each meeting and whatever differs are asked for by themselves. Of the past meetings it counts the newest four again. It also counts every older one whose line differs from the one on the site, and all since the last split vote, because the headline says that there was none after it. It stops at 16 and says how many are left.

## Being a good guest

All Legistar cities share one service, so there is one line for all of them: one question, then a second's wait. We learned that the hard way. Thirteen cities read side by side got everybody refused for a few minutes. After three refusals in a row, the run asks nothing more that day. An AgendaCenter site is asked for its rules and for one page a day, and for at most two agendas that its own tool made for coming meetings, with the wait it asks for. The program calls itself `civic-data-client/1.0`.

## When a title could be better

Change only the `title` column in `laws/entries.csv`, and send it like any other fix. Say what the city's title says and no more. The daily run keeps your title, as long as it holds no name that we can't place.
