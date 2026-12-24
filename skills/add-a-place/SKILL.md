---
name: add-a-place
description: Add an official government record to civic.sh for a US city, county, state, school district or other government. Use when someone wants their place on the civic.sh map, wants to fill a square, or wants to update a record that has gone out of date.
---

# Add a record to civic.sh

You do the digging. The person makes the choices only someone who lives there can make. Aim for one good source, not many.

Read `AGENTS.md` first if you haven't. Its list of things to stop for applies all the way through. Riverton is made up, and so are its numbers.

## 1. See what is there

```
./civic show "<what the person called it>"
./civic ready
```

`show` opens with a sentence or two about their town. **Tell them that first,** before you ask for anything. Then it says what the place has, what is missing, who is already working on something, and the source that would help most. If two places fit the name, ask which one.

`ready` says whether this computer has what you need, and the exact fix if it doesn't. On Windows, write `python civic` in place of `./civic`.

**Check who does the job.** A city's roads, water, schools or jail often belong to another government. `show` names the ones in the same county. If the record belongs to one of them, add it there.

**Check the state first.** Many states publish one file that covers every city and county: the state auditor's filings, the education department's district data, the elections office's results. Adding one lights many places at once, and it is still one source in one folder. Say so, and offer it beside the local options. If a few minutes on the state's site turn up no such file, go on with the town.

## 2. Find the official records

Look for up to three. Start with what `show` and `records/<record>.json` tell you about where to look. For each one, open it and note who publishes it, what years it covers, whether it is a file, a table or a PDF, and one thing it leaves out.

A source is official when the government that made the record publishes it, or the body that collects it by law. The website `show` prints for the place comes from a national list, and is its own even when it ends in `.org`. Open it first. A few have moved or closed, and those prove nothing. For any other site that isn't on `.gov`, find the government's own page that links to it. If that page exists and blocks you, say so in `official`, and a person will open it. If there is no such page, leave the source out.

## 3. Ask, and wait

Show the person what you found and recommend one, in a few lines:

> **Riverton isn't on civic.sh yet.** Nobody is working on it.
>
> 1. **Riverton's adopted budget, 2027.** PDF, 90 pages. Would answer "What will the city spend more on next year?" Recommended.
> 2. **Idaho cities' yearly reports.** One state file that covers most cities, Riverton included. More work, much more reach.
> 3. **Council votes.** On the council's meeting site, since 2019.
>
> Which one? And do you work for this government, a campaign, or a company that sells to it? Any answer is fine. The reviewer will see it.

Do nothing more until they choose. If they'd rather not go further, offer to add only the link. That takes five minutes and still helps.

## 4. Claim it

Ask before this step, because it is public and carries their GitHub name. This is the first time you need GitHub: `./civic ready --send` says what is missing.

```
git switch -c add/<place>/<record>        for example add/id/riverton/budget
./civic new <place>/<record>
```

Name the folder after the record: `budget`, not `adopted-budget-2027`. That way two people adding the same thing find each other. Next year's numbers go in the same folder.

`new` makes the folder with one file, `source.json`. Fill it in, run `./civic check <place>/<record>`, then commit, push to their fork, and open a **draft** pull request. Check before you push, every time. Anything you push is public at once.

The map now shows that someone is on it. A draft that sits still for seven days stops counting, so nobody blocks anybody.

**Only adding a link?** You're done. Mark the pull request ready and go to step 8.

## 5. Get the numbers

Save the official file outside the repository. Then get the empty files to fill:

```
./civic new <place>/<record> --numbers      figures.csv and proof.json
./civic new <place>/<record> --entries      entries.csv and proof.json, for votes, meetings and officials
```

[docs/format.md](../../docs/format.md) has every column.

- Copy numbers as printed. Turn "in thousands" into whole dollars, and say so in `proof.json`.
- Use the publisher's own categories, and read each name alone, as a neighbor would. If it doesn't say what the money pays for, say that and keep the publisher's name in brackets: "Rides for older people (Silver Fund)". Leave a blank as a blank. It is not a zero.
- Use `same_as` when a measure means the same as a shared one in `records/`. That's what lets people compare two towns. If you're not sure it means the same, leave it off.
- When there are two versions of a number, choose one and say so. If two official documents differ, the law as amended wins over the budget book or a press release. If a file counts by federal rules and by state rules, name the one you used. `leaves_out` says how the other differs.
- A school year needs its class or season in `covers`: "the class of 2025", "fall of 2025".
- Start with the newest year, then go back as far as the same document or series goes without changing its definitions. Two good years beat ten doubtful ones.
- If you wrote a script to do it, keep it as `extract.py`. It has to run alone, with Python's standard library, no arguments and nothing from this repository but its own folder. If it needs more, to read a PDF for example, leave it out and say in the pull request how the numbers were read.

## 6. Prove it

Fill in `proof.json` with the document, its fingerprint (`./civic fingerprint <file>`), at least two totals the government printed, and five single figures from different parts of the document. Dated items need only the documents, and the page of each in `where`.

```
./civic check <place>/<record>
./civic check --online <place>/<record>
```

Fix what it finds in your folder. `check` allows for rounding. If totals still don't match and the document doesn't explain why, stop and tell the person. That is a finding, not a failure. One bad year doesn't stop the good ones: leave that year out, say so in `leaves_out`, and go on.

**Then ask if it makes sense.** An official file can be wrong. Look at the year before, the file's other columns, and anything `check` calls worth a look. docs/format.md says what to do when the file is wrong.

## 7. Let the person check you

First show them their own place as it will look, even when the source is the state's:

```
./civic preview <place>
```

Tell them what is there now and the question it answers. Leave the empty squares for later.

Then have them read three things from the document themselves:

```
./civic verify <place>/<record>
```

It picks them, gives you the link and where to look, and keeps ours hidden. Ask what they see. Then run it again with what they said: `--answers "12,000" "3 yes, 1 no" "Hart"`. If one differs, find out why before going on. If they don't want to do this, that's fine. Say in the pull request that nobody read it by hand.

Last, read them the title, what it covers and what it leaves out, and ask: would your neighbor understand this?

## 8. Send it

```
./civic report <place>/<record>
```

Put the report in the pull request, say which agent you are and what the person checked, and mark it ready. One pull request, then stop. If the automatic checks fail, fix your folder and push again.

Tell the person what happens next: machines check it again, a person reads it, and when it's merged their place gets brighter on the map. Give them the address, and one question it can now answer.

## When it goes wrong

| What you see | What to do |
|---|---|
| Someone has an open draft for the same thing | Offer to check theirs instead: `skills/check-a-source` |
| The site or its `robots.txt` turns you away, or it needs a login | Don't go around it. Add the link only, and say so in `leaves_out` |
| The PDF is a scan | Say so. Read only the pages you can prove, and have the person read more of them |
| The document changed since last time | Keep the old figures, add the new ones, and note it in `notes.json` |
| This government doesn't do that job | Say so: `"none"` and `"see"` in `source.json`. "Riverton does not run a jail. River County does." is a useful answer |
