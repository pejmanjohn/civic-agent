# The tax rules of a state

`places/<state>/taxes-rules/` answers what a homeowner asks each spring, for everybody who lives in the state. It has one line in `entries.csv` for each rule, and the start of its `id` says what it answers. The MCP picks by it, and each has an address, such as `/oh/columbus/ask/home-tax-seniors`.

| `id` | It answers |
|---|---|
| `value-taxed` | How much of my home's value is taxed? |
| `yearly-rise` | How fast can the taxed value, or the bill, go up? |
| `own-home` | Do I get a break for living in my own home? |
| `over-65` | Do I get a break when I'm 65? (Or 62, or 67: the text says which) |
| `disability`, `veterans` | Do I get a break with a disability, or as a veteran? |
| `appeal` | Who decides what my home is worth, and by when can I object? |
| `state-part` | Does the state take part of the tax? |
| `sales-tax` | What is the sales tax, and can my city add to it? |
| `coming-<one of these>` | A change that is already decided. `status` is `planned`, and `date` is the day it starts |

A second rule about the same thing gets a longer id, such as `over-65-freeze`.

**What isn't there.** When a page says that there is no limit or no break, quote it. When you only didn't find one, say that: "We found no limit in the law we read", and never "No limit". Somebody else may still find one.

**Votes.** Say how a vote went only when an official page says so, and quote it: the state's results file, the constitution with its new words, the tax department's bulletin, or an assessor's notice. News is a lead and never a source. If no such page opens for a program, say what was asked, that we couldn't open the result, and where the state keeps it. Leave the outcome out, even when you know it.

**The title is the short answer.** The question box shows it by itself, and `text` comes after it. "At 65, the first $50,000 isn't taxed" works. "The break at 65" doesn't.

- `date` is the first day of the tax year the rule holds for. A law seldom names a year. Quote words that do, from this year's notice or guide, in `words` too. Fill in `until` only when an amount is for one year. After that day the MCP says that it is the last one we read.
- `text` is at most 300 letters, in words a homeowner uses, and true for everybody it is said to. "Up to" and "if" matter more here than anywhere. So do the exceptions: only the home you live in, ends when you sell, the county may raise it, you have to ask for it, and by when.
- `where` is the section of law, or the page and its heading. Read the law on the state's own site, or the revenue department's page. A private tax site is a lead and never a source.
- `words` in `proof.json` are the law's own words. [format.md](format.md) says how.
- `leaves_out` ends with "This isn't tax advice." and who to ask. The MCP says it after each answer.

**Bringing one up to date.** `next` in `source.json` is the day to look again, most often just after the legislature goes home or the new amounts come out. On that day `./civic next --keep-going` hands the folder to somebody. Run `./civic check --online <state>/taxes-rules` first. It opens every page and names the words that are gone. Open those sections, change the entries, and quote the new words. Then look for amounts that are new this year. When a `coming-` rule has started, it becomes the rule, and the old one goes.

**Two readers.** Each state here was read twice. The second reader opened the same laws without seeing the first one's answers, and a third pass settled each difference by opening the section. Do the same with yours if you can: two agents who both know a law from memory can both be wrong.

`places/<state>/taxes-sales-rates/` has the total sales tax of each city or county, where the state prints one table for all of them. `total` is a city, or a county outside its cities. `total_all_county` holds for every town in a county. `added_all_county` with `state_rate` is for a state that prints only what the county adds. A rate for each quarter lets the MCP say what changes on January 1.
