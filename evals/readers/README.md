# Do readers find what was wrong?

Nine records, exactly as strangers first sent them, are in `places/`. A second model checked each one, and `key.json` lists what it found: 72 problems with the words, 33 of them bad enough to hold the record, and 21 wrong rates in Texas's own file. No number was copied wrong.

```
python3 evals/readers/run.py prepare /tmp/readers 10     a folder for each reader, with BRIEF.md
python3 evals/readers/run.py score /tmp/readers          minutes, rows, problems found, false alarms
```

Give each reader only their `BRIEF.md`. Their copy of the project leaves out this folder, so the answers aren't there. Documents this computer already has are copied in, so the clock times reading and not a slow website. Commit first: `prepare` packs the newest commit.

**The bar:** 8 of 10 finish in under 5 minutes, 9 of 10 rows are found where they said, half of the problems that had to be fixed are found.

How it scores
- A problem counts as found when the reader said "misleads" about those words and gave the reason in the key. A name that hides something counts with any reason.
- "In view" is how many of a record's problems were among the words that reader was shown. A long record shows 18 names of 40.
- A false alarm is "misleads" about words the second check called fine. Anything else that isn't in the key is printed for a person to judge. Put the answers in `rulings.json` beside the readers' folders.
- `tx/taxes` asks for a second source on one of twelve suspicious rates. Four of the twelve are wrong in the state's file, so most readers can't find that problem.

New questions every round: another folder name gives other draws.
