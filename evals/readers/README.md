# Do readers find what was wrong?

Nine records, exactly as strangers first sent them, are in `places/`. A second model checked each one, and `key.json` lists what it found: 72 problems with the words, 33 of them bad enough to hold the record, and 21 wrong rates in Texas's own file. No number was copied wrong.

```
python3 evals/readers/run.py prepare /tmp/readers 10     a folder for each reader, with BRIEF.md
python3 evals/readers/run.py score /tmp/readers          minutes, rows, problems found, false alarms
```

Give each reader only their `BRIEF.md`. Their copy of the project leaves out this folder, so the answers aren't there. Documents this computer already has are copied in, so the clock times reading and not a slow website. Commit first: `prepare` packs the newest commit.

**The bar:** 8 of 10 finish in under 5 minutes, 9 of 10 rows are found where they said, half of the problems that had to be fixed are found.

**First round, December 24, 2026:** 8 of 10 in time, 25 of 25 rows, 14 of 38 serious problems. Five readers wrote a problem down and then called our words fair. So what they write now comes back as a numbered item they have to settle, and this set has done its work: the reader was changed by it. Keep it as a check that nothing gets worse.

**The second set** is sealed, outside this repository, and `sealed.txt` holds its fingerprint. `run.py` refuses it if a byte has changed. Use it with `--set <folder>`. Whoever changes `engine/read.py` doesn't open it. Once it has been used to change something, make a third.

How it scores
- A problem counts as found when the reader said "misleads" about those words and gave the reason in the key. A name that hides something counts with any reason.
- "In view" is how many of a record's problems were among the words that reader was shown. A long record shows 18 names of 40.
- Something the reader noticed and settled with "no" counts when it gives the reason in the key.
- The script prints each reason. Read them: a find with the wrong reason doesn't count. Put `"r01 > its name": "false"` in `rulings.json`.
- A false alarm is "misleads" about words the second check called fine. Anything else that isn't in the key is printed for a person to judge. Put the answers in `rulings.json` beside the readers' folders.
- `tx/taxes` asks for a second source on one of twelve suspicious rates. Four of the twelve are wrong in the state's file, so most readers can't find that problem.

New questions every round: another folder name gives other draws.
