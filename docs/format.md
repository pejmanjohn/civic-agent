# The file format

One source is one folder. This page is the whole contract. `./civic check` enforces it. Riverton, Idaho, is made up, and so are its numbers.

```
places/id/riverton/budget/        civic.sh/id/riverton/budget
  source.json       always
  figures.csv       numbers
  entries.csv       dated items that are not numbers
  votes.csv         who voted which way, when the list is too long for an entry. In places/us/, and where a program reads a council
  members.csv       the people votes.csv names by number
  words.csv.gz      what each bill's official summary is about, so that a question can find it
  proof.json        always, when there are figures or entries
  corrections.csv   published numbers that were fixed
  notes.json        warnings about single figures
  extract.py        how the files were made, if a script made them
```

## The folder's name

`<record>` or `<record>-<words>`. The record is one of these:

| Who decided? | What did it cost? | What came of it? | |
|---|---|---|---|
| `officials` `meetings` `laws` `elections` | `budget` `spending` `taxes` `payments` | `services` `results` `audits` `lawsuits` | `about` |

`about` is for facts about the place itself, such as population. [records/](../records) says what belongs in each.

Riverton's budget is `places/id/riverton/budget/`. Next year's budget goes in the same folder. A second source for the same record needs a longer name, such as `spending-police`, and `"beside"` in its `source.json` says why both are needed. Years never go in a name.

A folder writes about its own place and the places inside it. A state's folder can cover its cities. Only `places/us/` covers every state.

## source.json

```json
{
  "title": "Riverton's adopted budget",
  "publisher": "City of Riverton",
  "url": "https://www.riverton.example/budget",
  "records": ["budget"],
  "covers": "What the council approved for each department, 2024 to 2027.",
  "leaves_out": "Money approved after the budget passed. The airport's separate budget.",
  "updates": "every September",
  "next": "2027-09-30",
  "retrieved": "2026-12-24",
  "license": "public record",
  "year_ends": "09-30",
  "measures": {
    "approved": {
      "record": "budget",
      "label": "Approved spending",
      "unit": "usd",
      "basis": "enacted_budget",
      "definition": "All funds. Transfers between funds are taken out.",
      "same_as": "budget/total",
      "topic": "general"
    }
  }
}
```

| Field | |
|---|---|
| `title` `publisher` `url` `records` `covers` `leaves_out` `retrieved` | Always needed |
| `updates` `next` | When the publisher puts out a new one. `next` is a date |
| `measures` | Needed with `figures.csv` |
| `headline` | The one thing to know in this record. It opens the place's page. Asked for with figures or dated items: see below |
| `year_ends` | The last day of its fiscal year, as `06-30`, when every figure shares it. Otherwise fill in `through` on each row. You never need both |
| `beside` | Why a second source for the same record is needed, and which one it stands beside. Also needed when two sources use the same document |
| `not_private` | To clear a false alarm about a private name: `{"the exact words": "how you know it is an organization"}` |
| `added_by` | Your GitHub name, only if you want it shown. It gives credit, not ownership. Anyone can bring the folder up to date |
| `none`, `see` | Instead of figures: "Riverton does not run a jail. River County does." and the county's address. `url` must show it |
| `adapter` | Only in a folder that a program makes from a council's meeting system: which one. [councils.md](councils.md) says how. Never add it by hand. `body` is the council's own name there, such as Select Board |
| `wanted` | The line of [registry/wanted](../registry/wanted) this came from, such as `mn/spending-jobs`. `./civic new` writes it, and then nobody is given that line again |
| `files` | Only for very large national files: where to download them, with their fingerprint |

**headline** is one question and its answer:

```json
"headline": {"asks": "What is Riverton spending more on?",
             "answers": "The airport. Its budget doubles to $46 million in 2027."}
```

`asks` ends with a question mark. `answers` has at most 25 words, and people keep one or two numbers. Every number in it has to be a figure in this folder, rounded fairly, a plain comparison of two (two years, a part and its total, or how many times one is the other), or one that `./civic words` counted. Don't say why.

**Before you write `answers` and `leaves_out`, run `./civic words <source>`.** It changes nothing. It counts in the figures and in the official file: who comes first and next, who had more and isn't here, a year that ends on another day, how many names match no place and with how much money, years that are thin, and the publisher's own total beside yours. A "!" stands before what a neighbor gets wrong when your words don't say it. Write both the way you'd tell a neighbor, and run it again: it looks at each number.

In a new record that was compared with an official file, the checker refuses three things here: an amount of money or a count of places that nobody counted, words like "some districts" where the program has the number, and a `leaves_out` that doesn't say how much is missing when that is a twentieth of the money or a tenth of the names. A number out of the document may stand beside the count's own, and then somebody looks at it. How you put it is never a reason to refuse. `leaves_out` has up to 600 characters, because naming the largest thing that is missing takes room.

`covers` and a `definition` have up to 300, and other sentences up to 200. Say what the record says. Don't say why something happened or who is to blame.

A measure about payments also says what its categories are: `"lists": "payees"` or `"lists": "departments"`. Payees must be organizations.

`"whose": "id"` on a measure says the numbers belong to that government, even though each row names another place. A state's building projects in a county are the state's budget, so they don't fill the county's square.

`"paid_to": "employees"` belongs on every measure of what people earn. It names the measure in this folder that counts them, or two: `"full_time + part_time"`. If only the document counts them, say where in a few words. **We don't show the pay of one person.** Where the count is one or less, leave out the pay and keep the count. Where the total stands there, too, leave out other parts, the smallest that is large enough, because the rest would give it away. `./civic check` says which. The large national tables do this by themselves. An average or a typical amount over fewer than three homes or people isn't shown either.

**unit**: `usd` `usd_per_1000_av` `people` `students` `fte` `households` `offenses` `claims` `percent` `index` `count` `minutes`

A property tax rate is a `percent`: $0.55 for each $100 of taxable value is 0.55. If a state taxes only a part of what a home is worth, say so in the definition. Use `taxes/rate`. `usd_per_1000_av` is for states that print dollars for each $1,000, such as Washington. Divide by 10 to compare the two.

**basis**, so that a plan is never compared with a payment:

| | |
|---|---|
| `enacted_budget` | what was approved: by a council, a school board or lawmakers |
| `proposed_budget` | what somebody proposed |
| `filed_actual` | what the government reported it took in or spent |
| `payment` | what was paid out |
| `contract` | what was agreed, which can differ from what is paid |
| `levy` | property tax billed |
| `forecast` | an estimate of the future |
| `count` | a count of people, students, jobs or things |
| `context` | a fact about life there |

**same_as** points to a shared measure in `records/`. Use it only when yours really means the same thing. It is what lets people compare two places.

## figures.csv

```
place,measure,category,period_type,period,value,status,through,doc
id/riverton,approved,,fiscal_year,FY2027,50000000,final,,book-2027
id/riverton,approved,Police,fiscal_year,FY2027,12000000,final,,book-2027
```

| Column | |
|---|---|
| `place` | The address, in full |
| `measure` | A name from `source.json` |
| `category` | Blank for the total. Otherwise the publisher's own words, made plain |
| `period_type`, `period` | `calendar_year` 2025, `fiscal_year` FY2025, `school_year` 2024-25 (the class of 2025), `biennium` 2025-27 or 2025-26, as the publisher writes it, `tax_year` 2025, `quarter` 2026-Q2, `month` 2026-11 |
| | **A fiscal year has the name of the year in which it ends.** July 2026 to June 2027, which many offices write as 2026-27, is FY2027 |
| `value` | A plain number, as printed, cents included. No commas. "In thousands" is multiplied out. Leave the row out if there is no value |
| `status` | `final`, `partial`, `provisional`, `proposed`, or `estimated` if the publisher filled in more than half of it. "Working", "preliminary", "unaudited" and "subject to change" all mean `provisional` |
| `through` | The last day the number covers. Only when it is partial, or when rows close their year on different days. Otherwise `year_ends` says it once |
| `doc` | Which document in `proof.json` it came from. Needed when there is more than one |

One row for each place, measure, category and period.

## entries.csv

For meetings, votes, officials, findings and other dated items.

```
id,place,record,date,until,title,text,status,url,doc,where
2026-311,id/riverton,laws,2026-12-15,,Adopt the 2027 budget,"Passed 3 to 1. Yes: Lee, Diaz, Moss. No: Hart.",done,https://…,minutes-1215,page 4
seat-3,id/riverton,officials,2026-01-06,2030-01-08,"Council member, District 3",A. Name,done,https://…,roster,row 3
```

`id` is the publisher's own number if there is one. If not, use the meeting's number and the item, such as `130-8c`. It stays the same when the date or title changes. For a vote, `text` starts with the count, then the names on each side if the document lists them. `status` is `planned`, `done` or `cancelled`. For an agenda item, use `planned`, put the proposal in the title and write “Nothing is decided yet.” in `text`. Cite the minutes for a decision. For an official, `title` is the office and district, `text` is the name, and `date` and `until` are the term. Give a separate row for a council member’s other office such as mayor. Copy council dates to that row only if the document gives them for that office too. If a local term ends in a printed month such as March 2027, put `2027-03` in `until`. Never invent a day. Leave unknown dates blank. Name only people in public office. For a state's legislature, copy `places/id/officials-legislature`: each id is `upper-` or `lower-`, the Census number of the district and the seat, such as `lower-16014-a`, and each `title` is the office, the district and the party. [legislatures.md](legislatures.md) says what to watch for.

## votes.csv, members.csv and words.csv.gz

```
entry,vote,members                                         votes.csv, or votes.csv.gz
house-2025-190,no,A000148 A000370 A000371 B001315

member,name,place,seat,period                              members.csv
B001315,Nikki Budzinski,il,Congressional District 13,2025-27

bill,period,parts,words                                    words.csv.gz
H.R. 5371,2025-27,"Continuing Appropriations Act, 2026",hemp usda permits farm continuing shutdown
```

`votes.csv` has one line for each side of a vote in `entries.csv`: `yes`, `no`, `present` or `absent`, and the official numbers of the members on it. A number can't be mixed up when somebody changes their name, shares it or moves to the other chamber. The sides have to add up to the count in the entry's `text`, and `check --online` reads each member again in the official list. `members.csv` says who has that number and which seat they held in that term. `words.csv.gz` holds the names of the acts inside a bill, and the telling words of its official summary, the most telling first. A question about "the shutdown" finds bills that way, because no title says it. Nobody types these words. A script takes them from the summary. For a council, `place` is the city, `period` stays empty, and a side can also be `abstained` or `recused`. A program writes both files.

## proof.json

```json
{
  "documents": [
    {"id": "book-2027", "url": "https://www.riverton.example/…/fy27.pdf", "sha256": "…",
     "official": "Linked from the city's budget page", "archived": "https://web.archive.org/…"}
  ],
  "totals": [
    {"says": "Total, all funds", "doc": "book-2027", "page": 41, "near": "Total expenditures", "as_printed": "50,000", "times": 1000,
     "adds_up": {"measure": "approved", "period": "FY2027", "category": "*"}}
  ],
  "checks": [
    {"measure": "approved", "category": "Police", "period": "FY2027",
     "doc": "book-2027", "page": 44, "near": "Police Department", "as_printed": "12,000", "times": 1000}
  ]
}
```

- **For figures: at least two totals the government printed,** and five single figures, or all of them if there are fewer. Take them from different pages, years and categories.
- If a table of at most 40 figures has no printed sum of the parts you copied, put every figure in `checks`, once each, and omit `totals`. Run `./civic check --online` so the program can read them all again. A printed sum of those parts still belongs in `totals`.
- A new budget needs the whole amount approved for at least one year. Copy the printed amount with an empty `category` in `figures.csv`. If a newer document gives only the parts, keep the last adopted total and explain the gap in `leaves_out`.
- **For entries: only `documents`.** What proves an entry is its own `doc` and `where`. `check --online` opens that page and looks for the count, each name and the side it is on, and any bill number.
- **For a rule or a law: `words`.** Copy the law's own words, 2 to 40 of them, with the number, the age or the limit in them. `check --online` looks for them each time. When the law changes they are gone, and that is how the next agent finds out:

  ```json
  "words": [{"entry": "over-65", "doc": "11-6b-3", "as_printed": "the first $20,000 of assessed value of a homestead"}]
  ```

  Add `page` for a PDF. Every amount, percent, age and day in the entry's `title` and `text` has to stand in these words, in digits or as the law spells it: "seven and one-half per cent" is 7.5%. A number of three digits or more may also stand on the page that `where` names. A short one, such as 65 or 10%, is on nearly every page and proves nothing there. They come from the document in `doc`. A sum such as "A $200,000 home is taxed on $120,000" is worked out again, and isn't looked for. The check names every number that nobody has compared, with the sentence of the page that has it. A state's tax rules have a page of their own: [tax-rules.md](tax-rules.md).
- `page` counts from the first page of the file, whatever is printed on it.
- `./civic fingerprint <file>` gives the `sha256`.
- `place` can be left out when it is the folder's own place. `"place": "*"` adds up every place, and `"kind": "city"` narrows it.
- `"category": "*"` adds up every category. Leave `category` out to check the total row itself.
- A rate printed as a share, such as 0.0825, takes `"times": 100`.
- On a web page use `near` for the words beside the number and, for several columns, add `column` with its heading as printed.
- If the checker reads the wrong column of a PDF table, add `column`: the heading as printed.
- A source with only rates or percents has no totals. Give ten single figures instead.
- A spreadsheet uses `sheet` and `cell`. Add `near`, the name of the row, so a person can find it too. A CSV or an API answer uses `row` (text found in that row) and `column`.
- `official` is needed when the address isn't on a `.gov`, a state's own domain or the website `./civic show` prints for the place: say how you know. `official_url` holds the government's own page that links to it. A `.gov` directory of its state or county can also confirm the town's website when the link names the town.
- **When a site's `robots.txt` says no, it decides, with one exception.** If the publisher invites programs in writing, on its own page, to that exact address, the invitation counts more: a `robots.txt` speaks to search engines about the whole site. Name the page in `official_url` and what it says in `official`. The Bureau of Labor Statistics does this for its [pay files](https://www.bls.gov/cew/additional-resources/open-data/csv-data-slices.htm). A site that turns the program away has still said no, whatever its pages say.
- `approved_by` is needed when a document still looks like a proposal but was adopted: say when, and by whom. `approved_url` can hold the address of the ordinance or the minutes.
- **Rounding is not a disagreement.** A sum may be off by one in the last printed place for each number in it. `check` allows that and no more.
- `file` names one file inside a ZIP.
- An address that gives a new answer each time, such as an API, uses `changes` instead of `sha256`: say how often.

**A big table** (over 200 figures) says in `replay` how to read the whole official file, and the checker compares every number. Then two printed totals aren't needed, and `checks` needs ten single figures instead of five. [table.md](table.md) has every key of `replay`.

**Every number is compared, or the record says that nobody has.** Without `replay`, `./civic check --online` reads the printed tables on the pages that your proof points to. It finds each line by its name and each column by the numbers in it, and compares where the two meet. The report begins with the result: "All 151 numbers compared with the document", or "148 of 151". That shows the copying is right. Whether a number was copied from the right line is another question, so the report also says how many stand in a line with the name we give them. It names what is left. Give each of those its page and the words of its line in `checks`, and the record can say "all". The dates of people are compared by their number in the publisher's list.

## Two years of rates

`<state>/taxes` answers "Why is my property tax going up?" for every town in a state, by itself, as soon as it holds **two years in a row**. A bill is the home's taxed value times the rate, less what is taken off, so the rate is the part we can know. One row for each body and year, and `place` is the body that charges.

| `measure` | unit | |
|---|---|---|
| `rate` | `percent`, or `usd_per_1000_av` | This body's own rate, all its funds added, **as it stands on a bill** |
| `whole_rate` | the same | One rate for everybody together, when the file prints it so. `place` is the town |
| `levy` | `usd` | What the body charges all owners together, when the file has it |
| `value` | `usd` | The taxable value it is charged on, when the file has it |

- `category` is empty for the total. Under `whole_rate` the parts are called `Schools`, `City or town`, `County` and `Special districts`.
- `period` is the year the state gives the tax, the same way in both years.
- **Leave out a rate worked out on market value** ("equalized", "effective"). An owner looks for it on the bill in vain. Take `levy` then.
- When homes have a rate of their own, take that one.
- Where the town charges the whole tax, schools and all, as in Massachusetts, its rate is a `whole_rate`.
- Where a county charges another rate inside a town, the county's row has the rate outside of it. Give that town a `whole_rate`: its own and the county's rate inside it, added up, with the two parts beside it.
- A rate of zero is a row with 0. A body that isn't in the file has no row.

Two years in a state's `taxes-who-gets-it` do the same, with everybody's part. [in/taxes](../places/in/taxes) is an example of the first, and [engine/rise.py](../engine/rise.py) reads both.

## taxes-who-gets-it

A folder with this name prints receipts. Every town and county in it opens with a slip that says who gets its property tax, with no change to any code. It also lights the taxes square of each of them, so leave out `whose`.

- **Measures:** `levied` (dollars charged in that place), `rate` (dollars for each $100 of taxable value, for homes when they have their own), `part` (percent), and `average_bill` (the state's own average for a home there).
- **Categories**, in these words: `Schools`, `Community college`, `County`, `City or town`, `Townships`, `Special districts`, `State`. Where one body charges the whole tax and runs the schools: `City or town, which runs the schools` or `County, which runs the schools`. Where nobody else charges it and the state pays for the schools with other money: the same with `which charges the whole tax`. [engine/receipts.py](../engine/receipts.py) has the few others. When the table says what a special district does, add it in a plain word: `Special districts: parks`. The slip adds them up and names the two largest, because "who are they?" is what people ask first.
- **A village inside a town** pays both. The village is `City or town`, and the town is `Town around the village`.
- **A district that every home pays isn't a detail.** A state may list a town's own road, police or fire tax on a row of its own. Divide its dollars by its rate: if that is nearly the whole town, it belongs on the slip. Leave out one that only some homes pay, and say so in `leaves_out`.
- **When a rate stands in two columns,** `replay` adds them up with `adds` and `categories`: what follows the slash in `columns` can then be any word. [vt/taxes-who-gets-it](../places/vt/taxes-who-gets-it/proof.json) does it.
- **A town that charges nothing gets a row with `0`,** when the table prints that zero. Without a row for the town itself there is no slip. Never write a zero for an empty cell.
- **It has to be right for a home.** `places/<state>/taxes-rules` says what a home there doesn't pay. Exemptions, discounts and rates that differ between homes and businesses go in `leaves_out`, or the place stays out.
- **Make sure that each town has its own numbers.** A state's file can hold a neighbor's, and a city that reaches into several townships has a row for each: take the one where most of it is. Hold the bill against what homeowners there told the Census Bureau, and the town's own line against its budget or last year's.
- Set it beside a few pages that counties and cities wrote themselves. If a kind of place is off by more than 5 cents of a dollar, and you can't prove why, leave it out.

**To bring a state up to date,** put its newest year in the state's own folder, such as `il/taxes-who-gets-it`. It takes over from the national folder, [us/taxes-who-gets-it](../places/us/taxes-who-gets-it), which has the newest year of 20 states and the code that reads each one. If the state has a folder already, add the new year there and keep the old ones. Each place shows its newest. A place that you leave out keeps its old slip. `./civic next il/taxes-who-gets-it` prints what is known about the file, and `./civic check` prints one slip and says how many places will change and which lines moved far from the year before. A total can start to include something new, and every sum still adds up: only the year before shows it.

[ct/taxes-who-gets-it](../places/ct/taxes-who-gets-it) is the smallest example.

## extract.py

`python3 -I extract.py`, run inside its folder, has to make the same tables again. You run your own that way. One that somebody else wrote runs only on GitHub, in a closed container. It gets no arguments, no registry and no engine: only the files beside it, Python's standard library and the official addresses. If it needs to know which id is which place, it can read `places` from `proof.json`.

**Write it so that next year comes in by itself.** Name the year beside a number or an order: "Boise had the largest budget in 2026" stays true, and "Boise has the largest budget" has to be read again each year. Each week a program looks for the publisher's next file, moves `replay` one period on, and runs your script as it is. That works when the script takes the addresses, sheets, columns, periods and places from `proof.json`, goes through every document and every block there, and has no year written in it. The program adds `renewed` to `proof.json`, with the day and what it couldn't settle. Leave that key to it.

The national sources in `places/us/` are the exception. Their scripts read the registry, and [national.md](national.md) says how to run them.

## corrections.csv

When a published number was wrong:

```
place,measure,category,period_type,period,was,now,doc,where,reason,date
id/riverton,approved,Fire,fiscal_year,FY2026,7123000,71230000,book-2026,page 46,A zero was dropped,2026-12-24
```

Fix the row in `figures.csv` too, so it equals `now`. The page shows the correction and its date. A number can't change without a line here, whoever added it first. When pay goes because it may be what one person earns, write `hidden` in `was` and leave `now` empty, so that the page doesn't repeat it. It is only for a measure with `paid_to`, and a reviewer looks at each.

**One line for a whole kind of mistake.** When the same mistake is in many numbers, add the column `count`, and write one line that says for how many it stands. The page shows it as one correction with its number beside it.

```
place,measure,category,period_type,period,was,now,doc,where,reason,date,count
ny/schools/greenport-union-free,debt,,school_year,2023-24,4210000,21150000,book-2024,column 66V,Short-term loans were left out.,2026-12-25,4948
us,,,,,,,,the marks beside each number,These zeros meant that the number is missing.,2026-12-25,310
us,payroll,,month,,hidden,,,the count of employees,The pay of one person could be read from them.,2026-12-25,88732
```

- **Numbers that changed** need an example, as in the first line: one of them, with the old and the new number. It counts, too.
- **Numbers that stay,** when only their name was wrong, need one, too. Write the same number for `was` and `now`.
- **Numbers that are gone** can do without. Write the place of the record, and leave the period empty. Leave `measure` empty when several have the same mistake.
- **Pay** never has an example, because it would say whose pay it was.

`./civic check` counts the published numbers that change without a line of their own, and stops when it isn't your `count`. In the national tables nobody counts them for you. A number that changed for another reason needs its own line. In the next pull request the line doesn't speak for new changes.

## notes.json

```json
[{"place": "id/riverton", "measure": "approved", "category": "Parks", "period": "FY2026", "kind": "moved",
  "note": "Golf moved into Parks this year, so it looks larger than the year before."}]
```

A note is about one figure. Something that is true every year goes in the measure's `definition` or beside the category's name.

`kind` is `moved`, `partial`, `restated`, `as_filed` (it looks wrong, and it is what they filed) or `other`.

## When the official file is wrong

- If the publisher's own other files contradict it, leave the row out and say so in `leaves_out`.
- If it only looks odd, keep it as printed, with an `as_filed` note.
- Never type in a corrected number that no official document has.

## What the check refuses

An unknown place, record, measure, unit or period. A folder that writes about places outside its own. A value that isn't a finite number. The same row twice. The same record of the same place in two folders without `beside`. The same document in two folders. A link that isn't `https`. A name that may belong to a private person. Totals that don't add up. A published number that changed without a correction. More than one source folder in one pull request, from a newcomer.

It also refuses:

- A blank value. If there is no number, leave the row out.
- A field this page doesn't have. Nobody would check what it says.
- A `sha256` that isn't 64 letters and numbers.
- A `times` other than 1, 1000, 1000000 or 1000000000 for money and counts.
- A column whose own heading names another year, or a proposal, when the figure says otherwise.
- A share that stands 60 points away from the years beside it, such as 5.8% between 88% and 90%, when no note says why. And 0% of nobody.
- An `archived` address that isn't web.archive.org's copy of the same website.
- A folder the site can't load, such as one that lists a record twice.

It warns, and shows the reviewer: a number four times the year before, one year that is half or twice both years beside it, a tax rate 1.7 times, two neighbors with the same rate to the last digit, a name the file lists twice, spending per person far from similar places, a website that isn't a government's, places that nothing checks, a number nobody can see on the page, a description that doesn't fit the figures, and a number that can't stand beside an official one for the same place, such as less spending on police than the Census Bureau's count of police pay. [registry/pairs.json](../registry/pairs.json) lists those pairs.

## What earns "look closely"

A pull request gets that label when a machine has a doubt it can't settle, or when it changes something already published. Everything else is `ready`, and small remarks are listed under "Also noted". What the program counted in the official file is such a remark, except for what makes a number or a sentence wrong:

- a number that seems to sit on the wrong place, or a row that the file calls a total taken for one of its group
- a count, a second count and their share that don't fit each other, or a part of a total in another unit
- another year's rows for a few of the places
- a headline whose first isn't the first in the file
- a name that is said to be missing and isn't, and a number in `leaves_out` that the count doesn't have
- rows that the file itself calls incomplete, when our words don't say so

You can settle most doubts yourself:

- A number that jumps: give both years in `checks`, or say why it moved in `notes.json`.
- A number that doesn't fit an official one: look at the document again. If it is right, say in `notes.json` what it counts, such as "Only the first six months."
- A document on another website: put the government's own page that links to it in `official_url`.
- Places that nothing checks: add `replay`.
- `extract.py`: read only the documents' own websites, with Python's ordinary modules.

## Questions a neighbor can ask

For a new or changed record, say what is covered in `covers`, what remains open in `leaves_out`, when to look again in `updates` or `next`, and what might trip someone up in `watch`. These go in source.json. A partial list is fine. Name the missing seats or years.

In proof.json give two or three questions with answers and one the record must leave unanswered. The check tries the exact lookups on this computer and on GitHub. Copy the value as it stands in the row. The wording of the question is for a person to judge.

```json
"examples": [
  {"ask":"What was approved for police in 2026?","measure":"approved","period":"2026","category":"Police","answer":"9925207"},
  {"ask":"What was approved for police in 2025?","measure":"approved","period":"2025","category":"Police","answer":"9491752"},
  {"ask":"What was approved for police in 2027?","measure":"approved","period":"2027","category":"Police"}
]
```

Give `place` for another place inside this one. Omit `category` for a total. For an entry use `{"ask":"When does Position 1 end?","entry":"seat-1","field":"until","answer":"2027-12-31"}`. Use `text`, `title`, `date`, `until` or `status`. Omit `answer` for an absent entry or blank field.

### Part of a record

In `source.json`, list the records that still need work in `partial`, for example `"partial": ["services", "spending"]` for one library’s figures. Say what is missing in `leaves_out`. The town keeps the answers and still asks for the rest. Use `"partial": []` for a complete record. Without this list, local services and spending with only custom measures and no `same_as` stay open.
