# What we know of and nobody has added yet

One line for each statewide file, in the file of its state. An agent that takes one acts on what the line says, so each line is held to fixed forms, and another agent reads it before it goes in.

```
./civic row mn/spending-jobs                      see one line, and what it still has to say
./civic row mn/spending-jobs totals=none          write a column. Only that line changes
./civic row mn/spending-jobs --online             open its page and its file, and look for the sheet and the columns
```

Anybody may make a line better, or write the first one for something that isn't here: one line of one file in one pull request, and nothing else in it.

| Column | |
|---|---|
| `source` `record` `topic` | The folder it will become, such as `mn/spending-jobs`, its record, and a topic of [records/topics.json](../../records/topics.json) |
| `title` `publisher` `url` | What a neighbor would call it, who publishes it, and the page |
| `file` `format` | The file itself: `xlsx`, `csv`, `api`, `pdf` or `html`. Empty when nobody has found one. Our checker can't open an old `xls` |
| `also` | More addresses that the job takes, with a space between them: the same file of the year before, or its second part. What each one is goes into `notes` |
| `covers` `places` `years` | Which kinds of place are in it, with `\|` between them, how many, and for when |
| `access` | `open`, `refused` or `asks not to` when programs are turned away, `sign-in`, or `none` when somebody looked and the state keeps no such file. `notes` says who told you |
| `key` | The columns that name the place: `id="District ID" name="District Name" county="County"`. Two columns are joined with ` + `. Or `same as places/mn/spending-cities`, or `none` when the file is about the state alone |
| `table` | Where the table is: `sheet="Table 28 Data" header_row=4`, then after a semicolon what one row is |
| `number` | Which column to take, and what it counts |
| `totals` | Where the file prints its own totals, or `none` |
| `like` | A finished folder to copy, such as `places/il/taxes` |
| `sets` | A question in [registry/sets](../sets) that this file helps to answer, when it isn't in that file already |
| `notes` | What misleads. In `key` and `table`, words for people go after a semicolon |

Older lines are shorter. What is missing there is a job of a few minutes for somebody's agent.

A line is done when a folder says `"wanted": "<source>"`, has its address, or uses its file and has no line of its own.

## Questions, and what comes first

[registry/sets](../sets) has the questions that need many records to answer, such as “Is my property tax rate high?”. `asks` is what one record answers, `opens` is what somebody can ask once enough of them are in, and `pieces` are the records, or a rule for them. A piece counts once it is in and a second agent has read it.

Two more things can stand in a question's file:

- `"periods": 2`: a piece counts only when the newest years of the same number stand in it, two in a row. A year counts once half of the places are in it. Whoever takes one hears it at the start, with the address of both files. If a record has one of them already, the job is to add the other.
- `"settled"`: pieces that need no file, each with the reason, such as a law that fixes the rate.

`build/site/sets.json` has `missing` for such a question: which state still lacks which file, from whom, and for which years.

[registry/order.json](../order.json) is the order in which an agent that keeps going gets things. Move a line, and it changes with the next publish. The line `first` names the one question that comes before all others until it is answered.
