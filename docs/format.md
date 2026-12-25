# The file format

One source is one folder. This page is the whole contract. `./civic check` enforces it. Riverton, Idaho, is made up, and so are its numbers.

```
places/id/riverton/budget/        civic.sh/id/riverton/budget
  source.json       always
  figures.csv       numbers
  entries.csv       dated items that are not numbers
  votes.csv         who voted which way, when the list is too long for an entry. Only in places/us/ so far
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
| `files` | Only for very large national files: where to download them, with their fingerprint |

**headline** is one question and its answer:

```json
"headline": {"asks": "What is Riverton spending more on?",
             "answers": "The airport. Its budget doubles to $46 million in 2027."}
```

`asks` ends with a question mark. `answers` has at most 25 words. Every number in it has to be a figure in this folder, rounded fairly, or a plain comparison of two: two years, a part and its total, or how many times one is the other. Don't say why.

`leaves_out` has up to 600 characters, because naming the largest thing that is missing takes room. `covers` and a `definition` have up to 300, and other sentences up to 200. Say what the record says. Don't say why something happened or who is to blame.

A measure about payments also says what its categories are: `"lists": "payees"` or `"lists": "departments"`. Payees must be organizations.

`"whose": "id"` on a measure says the numbers belong to that government, even though each row names another place. A state's building projects in a county are the state's budget, so they don't fill the county's square.

**unit**: `usd` `usd_per_1000_av` `people` `students` `fte` `households` `offenses` `claims` `percent` `index` `count` `minutes`

A property tax rate is a `percent`: $0.55 for each $100 of value is 0.55. Use `taxes/rate`. `usd_per_1000_av` is for states that print dollars for each $1,000, such as Washington. Divide by 10 to compare the two.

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
| `value` | A plain number, as printed, cents included. No commas. "In thousands" is multiplied out. Leave the row out if there is no value |
| `status` | `final`, `partial`, `provisional`, `proposed`, or `estimated` if the publisher filled it in. "Working", "preliminary", "unaudited" and "subject to change" all mean `provisional` |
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

`id` is the publisher's own number if there is one. If not, use the meeting's number and the item, such as `130-8c`. It stays the same when the date or title changes. For a vote, `text` starts with the count, then the names on each side if the document lists them. `status` is `planned`, `done` or `cancelled`. For an official, `title` is the office and district, `text` is the name, and `date` and `until` are the term. Name only people in public office. For a state's legislature, copy `places/id/officials-legislature`: each id is `upper-` or `lower-`, the Census number of the district and the seat, such as `lower-16014-a`, and each `title` is the office, the district and the party. [legislatures.md](legislatures.md) says what to watch for.

## votes.csv, members.csv and words.csv.gz

```
entry,vote,members                                         votes.csv, or votes.csv.gz
house-2025-190,no,A000148 A000370 A000371 B001315

member,name,place,seat,period                              members.csv
B001315,Nikki Budzinski,il,Congressional District 13,2025-27

bill,period,parts,words                                    words.csv.gz
H.R. 5371,2025-27,"Continuing Appropriations Act, 2026",hemp usda permits farm continuing shutdown
```

`votes.csv` has one line for each side of a vote in `entries.csv`: `yes`, `no`, `present` or `absent`, and the official numbers of the members on it. A number can't be mixed up when somebody changes their name, shares it or moves to the other chamber. The sides have to add up to the count in the entry's `text`, and `check --online` reads each member again in the official list. `members.csv` says who has that number and which seat they held in that term. `words.csv.gz` holds the names of the acts inside a bill, and the telling words of its official summary, the most telling first. A question about "the shutdown" finds bills that way, because no title says it. Nobody types these words. A script takes them from the summary.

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
- **For entries: only `documents`.** What proves an entry is its own `doc` and `where`. `check --online` opens that page and looks for the count, each name and the side it is on, and any bill number.
- `page` counts from the first page of the file, whatever is printed on it.
- `./civic fingerprint <file>` gives the `sha256`.
- `place` can be left out when it is the folder's own place. `"place": "*"` adds up every place, and `"kind": "city"` narrows it.
- `"category": "*"` adds up every category. Leave `category` out to check the total row itself.
- If the checker reads the wrong column of a PDF table, add `column`: the heading as printed.
- A source with only rates or percents has no totals. Give ten single figures instead.
- A spreadsheet uses `sheet` and `cell`. Add `near`, the name of the row, so a person can find it too. A CSV or an API answer uses `row` (text found in that row) and `column`.
- `official` is needed when the address isn't on a `.gov`, a state's own domain or the website `./civic show` prints for the place: say how you know. `official_url` holds the government's own page that links to it.
- `approved_by` is needed when a document still looks like a proposal but was adopted: say when, and by whom. `approved_url` can hold the address of the ordinance or the minutes.
- **Rounding is not a disagreement.** A sum may be off by one in the last printed place for each number in it. `check` allows that and no more.
- `file` names one file inside a ZIP.
- An address that gives a new answer each time, such as an API, uses `changes` instead of `sha256`: say how often.

**A big table** (over 200 figures) says in `replay` how to read the whole official file. The checker then reads it too, without your script, and compares every number. When `replay` covers every figure, two printed totals aren't needed. Without them, `checks` needs ten single figures instead of five.

```json
"replay": {"doc": "rates-2025", "sheet": "Statewide", "header_row": 4, "id_column": "Unit",
           "period": "2025", "columns": {"rate": "Total rate"},
           "places": {"101-01": "id/riverton", "101-02": "id/river-county"}}
```

`./civic match` makes `places` for you: first by a number that the state, NCES or the Census Bureau gives a place, then by name and county. It never takes a name alone when a second place has it. What it isn't sure of, it lists. This table is everything the checker does with `replay`. You don't have to open our code.

| Key | What it does |
|---|---|
| `doc` | The id of a document in this file. Needed |
| `id_column` | The column that says which place a row is about. Needed. A row where it is blank is skipped. Two columns together are written `"County + Code"`, and in `places` a bar stands between them: `"Ada|07"` |
| `columns` | Which column holds each number: `{"spending": "TOT_EXP"}`, or `{"spending/Police": "POL_EXP"}` for one category. Needed |
| `places` | The publisher's name or number for each place, and ours: `{"101-01": "id/riverton"}`. It has to be written as in the file, with its zeros and spaces inside. It wins over `matches` |
| `matches` | Instead of `places`, when the column holds a number we have for every place: `census_id`, `geoid`, `nces_id`, `geo_id` (such as 1600000US1608830), `aka` or `name` |
| `kind` | With `matches`: only places of this kind, such as `city`, when a city and a county share a name |
| `period` | The period of every row, as in `figures.csv`: `"FY2025"` |
| `period_column`, `period_as` | Instead of `period`: the column that says it, and how ours is written. `"period_as": "FY{}"` turns 2025 into FY2025 |
| `category_column`, `categories` | The column that says what each number is for. Without `categories`, its words are our category. With `{"E52": "Libraries"}`, each code gets our name, and other codes are skipped |
| `where` | Keep only the rows where a column says exactly this: `{"Year": "2025"}` |
| `adds` | `true` adds up the rows of one place, period and category. Without it, a second row for the same place stops the check |
| `times` | What a printed number is multiplied by: `1000` for a table in thousands. 1 when it isn't there |
| `sheet`, `header_row` | For a spreadsheet: its name, and the row with the columns' names, counted from 1. A text file can have `header_row`, too |
| `file` | The name of the file inside a ZIP |
| `fixed` | For a text file with no commas: the first and last character of each column, `{"GovID": [1, 8]}` |

- **It reads** `.xlsx`, CSV, text with tabs, semicolons or bars, JSON, and those inside a ZIP. It can't read `.xls`, `.pdf` or a web page. Look for the same table in another form first.
- **A column's name** is matched exactly, after several spaces in a row become one. A column with no name has its letter, such as `C`.
- **A blank** is a cell with no number in it: empty, `-`, `N/A`, `*`. It is skipped, and your row for it has to be gone, too. `0` is a number. `(1,234)` and `1,234-` are below zero. `$` and `%` are ignored.
- **Rounding:** an amount may be off by less than half a cent, or by half when yours has no cents, and by half of `times` when that is 1000 or more. A rate has to be right to its last digit, and never more than 1% off.
- **Several documents or sheets:** make `replay` a list, one block for each. A number is compared with every table that holds it, whatever `doc` its row names.
- **What it says at the end:** how many figures it compared, which of yours no table has, which of theirs you don't have, how many names match no place, and the largest of them. Put that one in `leaves_out`, with its number.

## extract.py

`python3 -I extract.py`, run inside its folder, has to make the same tables again. It gets no arguments, no registry and no engine: only the files beside it, Python's standard library and the official addresses. If it needs to know which id is which place, it can read `places` from `proof.json`.

The national sources in `places/us/` are the exception. Their scripts read the registry, and [national.md](national.md) says how to run them.

## corrections.csv

When a published number was wrong:

```
place,measure,category,period_type,period,was,now,doc,where,reason,date
id/riverton,approved,Fire,fiscal_year,FY2026,7123000,71230000,book-2026,page 46,A zero was dropped,2026-12-24
```

Fix the row in `figures.csv` too, so it equals `now`. The page shows the correction and its date. A number can't change without a line here, whoever added it first.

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
- An `archived` address that isn't web.archive.org's copy of the same website.
- A folder the site can't load, such as one that lists a record twice.

It warns, and shows the reviewer: a number four times the year before, a tax rate 1.7 times, two neighbors with the same rate to the last digit, a name the file lists twice, spending per person far from similar places, a website that isn't a government's, places that nothing checks, a number nobody can see on the page, and a description that doesn't fit the figures.

## What earns "look closely"

A pull request gets that label when a machine has a doubt it can't settle, or when it changes something already published. Everything else is `ready`, and small remarks are listed under "Also noted".

You can settle most doubts yourself:

- A number that jumps: give both years in `checks`, or say why it moved in `notes.json`.
- A document on another website: put the government's own page that links to it in `official_url`.
- Places that nothing checks: add `replay`.
- `extract.py`: read only the documents' own websites, with Python's ordinary modules.
