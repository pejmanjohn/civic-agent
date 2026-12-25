# Do readers find what was wrong?

Nine records, exactly as strangers first sent them, are in `places/`. A second model checked each one, and `key.json` lists what it found: 72 problems with the words, 33 of them bad enough to hold the record, and 21 wrong rates in Texas's own file. No number was copied wrong.

```
python3 evals/readers/run.py prepare /tmp/readers 10     a folder for each reader, with BRIEF.md
python3 evals/readers/run.py score /tmp/readers          minutes, rows, problems found, false alarms
```

Give each reader only their `BRIEF.md`. Their copy of the project leaves out this folder, so the answers aren't there. Documents this computer already has are copied in, so the clock times reading and not a slow website. `prepare` packs the project as it is now, also what you haven't committed.

**The bar:** 8 of 10 finish in under 5 minutes, 9 of 10 rows are found where they said, half of the problems that had to be fixed are found.

**December 24, 2026.** Cold agents, half Sonnet and half Opus, each with only a `BRIEF.md`. Every reason was read against the document before it counted.

| | Serious problems found | False alarms a read | In under 5 minutes | Tokens a read, middle |
| --- | --- | --- | --- | --- |
| First reader, this set | 14 of 38 | | 8 of 10 | 46,000 |
| First reader, the sealed set | 2 of 36 | | | |
| This reader, this set | 25 of 48 | 0.2 | 12 of 12 | 48,000 |
| This reader, planted mistakes in two practice sets | 24 of 30 | 0.1 | 18 of 20 | 59,000 |
| This reader, corrected records | none left to find | 0.5 | 4 of 4 | 58,000 |
| This reader, 20 new records as first sent | 10 of 32 | 0.5 | 17 of 20 | 77,000 |
| With counts and program-written sentences, planted mistakes in ten newer records | 14 of 16 | 0.6 | 10 of 10 | 65,000 |
| The same ten records, other models, after our own notes stood beside the counts | 14 of 16 | 0 | 9 of 10 | 54,000 |
| 20 records with mistakes planted by another model, check and reader together | 15 of 21 | 0.2 | | 55,000 |
| The ten records again, when each flag says if it is serious | 14 of 16, and 11 called false | 0.1 | 10 of 10 | 56,000 |

About 35,000 of the tokens are the agent's own instructions, before it reads a word of ours. This set shaped the reader, so its number is the kindest one. Planted mistakes are plainer than real ones.

**What the 20 new records taught us.** Of 18 kinds of misses, 11 needed a count. So a program counts now (`engine/counts.py`), `./civic check --online` says it to the author first, and the reader gets what is left. For whoever writes the headline and what a record leaves out, `./civic words` shows those counts. The rows with ten records have mistakes of just those kinds, planted by whoever wrote the counts, so they are the kindest number here. Only new records can say how much it helps.

**Is it serious?** All 17 reads of the fair test flagged something, clean records too. So each flag says now whether a neighbor would believe something false, which holds the record, or only miss something. In the last round nobody called anything false in the three clean records. Three of the 16 planted mistakes were called "misses", so those records would have gone in.

**What no reader can find** is a mistake that no screen shows: two lines swapped, a number from the next column, two people with each other's dates. `engine/compare.py` compares every number with the printed table instead, and the report says how many it compared.

**Practice sets.** `run.py` takes any folder with `places/` and `key.json`: corrected records, most with two or three mistakes planted in their words, a few left alone. Plant what real authors got wrong: "every" when some are missing, a total that isn't the whole, planned called spent, two lines that disagree, a year the publisher changed. Leave some correct, or false alarms mean nothing.

**The sealed set** was outside this repository, and `sealed.txt` holds its fingerprint. `run.py` refuses it if a byte has changed. It was used in the second round (2 of 36, before the reader was built anew), so the next fair test needs records that nobody who changes `engine/read.py` has seen.

**What a round is good for.** `run.py` finds a reason with a few words from the key, and it is wrong about one time in seven. Read every reason yourself before you write down a number.

How it scores
- A problem counts as found when the reader said "misleads" about those words and gave the reason in the key. A name that hides something counts with any reason.
- "In view" is how many of a record's problems were among the words that reader was shown. A long record shows 18 names of 40.
- Something the reader noticed and settled with "no" counts when it gives the reason in the key.
- The script prints each reason. Read them: a find with the wrong reason doesn't count. Put `"r01 > its name": "false"` in `rulings.json`.
- A false alarm is "misleads" about words the second check called fine. Anything else that isn't in the key is printed. Open the document for each. Put the answers in `rulings.json` beside the readers' folders.
- `tx/taxes` has 21 rates that are wrong in the state's own file. A reader finds one only when the lot gives it to them.

New questions every round: another folder name gives other draws.
