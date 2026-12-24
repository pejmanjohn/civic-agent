# The file format

One source is one folder. This page is the whole contract. `./civic check` enforces it.

```
places/id/boise/budget/        civic.sh/id/boise/budget
  source.json       always
  figures.csv       numbers
  entries.csv       dated items that are not numbers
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

Boise's budget is `places/id/boise/budget/`. Next year's budget goes in the same folder. A second source for the same record needs a longer name, such as `spending-police`, and `"beside"` in its `source.json` says why both are needed. Years never go in a name.

A folder writes about its own place and the places inside it. A state's folder can cover its cities. Only `places/us/` covers every state.

## source.json

```json
{
  "title": "Boise's adopted budget",
  "publisher": "City of Boise",
  "url": "https://www.cityofboise.org/budget",
  "records": ["budget"],
  "covers": "What the council approved for each department, 2024 to 2027.",
  "leaves_out": "Money approved after the budget passed. The airport's separate budget.",
  "updates": "every September",
  "next": "2027-09-30",
  "retrieved": "2026-12-24",
  "license": "public record",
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
| `year_ends` | The last day of its fiscal year, as `06-30`, if every figure shares it |
| `beside` | Why a second source for the same record is needed, and which one it stands beside. Also needed when two sources use the same document |
| `not_private` | To clear a false alarm about a private name: `{"the exact words": "how you know it is an organization"}` |
| `added_by` | Your GitHub name, only if you want it shown |
| `none`, `see` | Instead of figures: "Boise does not run a jail. Ada County does." and `id/ada-county`. `url` must show it |
| `files` | Only for very large national files: where to download them, with their fingerprint |

`covers` and `leaves_out` have up to 300 characters. Other sentences have up to 200. Say what the record says. Don't say why something happened or who is to blame.

A measure about payments also says what its categories are: `"lists": "payees"` or `"lists": "departments"`. Payees must be organizations.

**unit**: `usd` `usd_per_1000_av` `people` `students` `fte` `households` `offenses` `claims` `percent` `index` `count` `minutes`

**basis**, so that a plan is never compared with a payment:

| | |
|---|---|
| `enacted_budget` | what lawmakers approved |
| `proposed_budget` | what somebody proposed |
| `filed_actual` | what the government reported it took in or spent |
| `payment` | what was paid out |
| `levy` | property tax billed |
| `forecast` | an estimate of the future |
| `count` | a count of people, students, jobs or things |
| `context` | a fact about life there |

**same_as** points to a shared measure in `records/`. Use it only when yours really means the same thing. It is what lets people compare two places.

## figures.csv

```
place,measure,category,period_type,period,value,status,through,doc
id/boise,approved,,fiscal_year,FY2027,612345000,final,2027-09-30,book-2027
id/boise,approved,Police,fiscal_year,FY2027,98765000,final,2027-09-30,book-2027
```

| Column | |
|---|---|
| `place` | The address, in full |
| `measure` | A name from `source.json` |
| `category` | Blank for the total. Otherwise the publisher's own words, made plain |
| `period_type`, `period` | `calendar_year` 2025, `fiscal_year` FY2025, `school_year` 2024-25, `biennium` 2025-27 or 2025-26, as the publisher writes it, `tax_year` 2025, `quarter` 2026-Q2, `month` 2026-11 |
| `value` | A plain number, in whole units. No commas, no "in thousands". Leave the row out if there is no value |
| `status` | `final`, `partial`, `provisional`, `proposed`, or `estimated` if the publisher filled it in |
| `through` | The last day the number covers. Needed when it is partial, or when places close their year on different days |
| `doc` | Which document in `proof.json` it came from. Needed when there is more than one |

One row for each place, measure, category and period.

## entries.csv

For meetings, votes, officials, findings and other dated items.

```
id,place,record,date,until,title,text,status,url,doc,where
2026-311,id/boise,laws,2026-12-15,,Adopt the 2027 budget,"Passed 5 to 1",done,https://…,minutes-1215,page 4
seat-3,id/boise,officials,2026-01-06,2030-01-08,"Council member, District 3",A. Name,done,https://…,roster,row 3
```

`id` is the publisher's own number if there is one, and stays the same when the date or title changes. `status` is `planned`, `done` or `cancelled`. For an official, `title` is the office and district, `text` is the name, and `date` and `until` are the term. Name only people in public office.

## proof.json

```json
{
  "documents": [
    {"id": "book-2027", "url": "https://www.cityofboise.org/…/fy27.pdf", "sha256": "…",
     "official": "Linked from the city's budget page", "archived": "https://web.archive.org/…"}
  ],
  "totals": [
    {"says": "Total, all funds", "doc": "book-2027", "page": 41, "as_printed": "612,345", "times": 1000,
     "adds_up": {"measure": "approved", "period": "FY2027", "category": "*"}}
  ],
  "checks": [
    {"measure": "approved", "category": "Police", "period": "FY2027",
     "doc": "book-2027", "page": 44, "near": "Police Department", "as_printed": "98,765", "times": 1000}
  ]
}
```

- **At least two totals the government printed,** and five single figures, or all of them if there are fewer. Take them from different pages, years and categories.
- `page` counts from the first page of the file, whatever is printed on it. Boise's page 56 has "54" at the bottom.
- `./civic fingerprint <file>` gives the `sha256`.
- `place` can be left out when it is the folder's own place. `"place": "*"` adds up every place, and `"kind": "city"` narrows it.
- `"category": "*"` adds up every category. Leave `category` out to check the total row itself.
- If the checker reads the wrong column of a PDF table, add `column`: the heading as printed.
- A source with only rates or percents has no totals. Give ten single figures instead.
- A spreadsheet uses `sheet` and `cell`. A CSV or an API answer uses `row` (text found in that row) and `column`.
- `official` is needed when the address isn't on a `.gov` or a state's own domain: say how you know.
- `approved_by` is needed when a document still looks like a proposal but was adopted: say when, and by whom.
- `file` names one file inside a ZIP.
- An address that gives a new answer each time, such as an API, uses `changes` instead of `sha256`: say how often.
- Entries need `documents`, and `doc` and `where` on every row.

**A big table** (over 200 figures) should say how to read the whole official file, so the checker can read it too, without your script:

```json
"replay": {"doc": "filings-2025", "id_column": "GovID", "matches": "census_id", "times": 1,
           "period": "FY2025", "columns": {"spending": "TOT_EXP"}}
```

`matches` is a registry column: `census_id`, `geoid`, `nces_id`, `aka` or `name`. For less simple tables, `replay` also takes `sheet`, `header_row`, `where` (rows to keep), `period_column`, `adds` (columns to add up), `places` (your own list of ids, when the publisher's match nothing) and `fixed` (column positions).

## corrections.csv

When a published number was wrong:

```
place,measure,category,period_type,period,was,now,doc,where,reason,date
id/boise,approved,Fire,fiscal_year,FY2026,7123000,71230000,book-2026,page 46,A zero was dropped,2026-12-24
```

Fix the row in `figures.csv` too, so it equals `now`. The page shows the correction and its date. A number can't change without a line here.

## notes.json

```json
[{"place": "id/boise", "measure": "approved", "category": "Parks", "period": "FY2026", "kind": "moved",
  "note": "Golf moved into Parks this year, so it looks larger than the year before."}]
```

`kind` is `moved`, `partial`, `restated`, `as_filed` (it looks wrong, and it is what they filed) or `other`.

## What the check refuses

An unknown place, record, measure, unit or period. A folder that writes about places outside its own. A value that isn't a finite number. The same row twice. The same record of the same place in two folders without `beside`. The same document in two folders. A link that isn't `https`. A name that may belong to a private person. Totals that don't add up. A published number that changed without a correction. More than one source folder in one pull request, from a newcomer.

It also refuses a blank value. If there is no number, leave the row out.

It warns, and shows the reviewer: a number four times the year before, spending per person far from similar places, and a website that isn't a government's.
