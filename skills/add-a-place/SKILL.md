---
name: add-a-place
description: Add an official government record to civic.sh for a US city, county, state, school district or other government. Use when someone wants their place on the civic.sh map, wants to fill a square, or wants to update a record that has gone out of date.
---

# Add a record to civic.sh

You do the digging. The person makes the choices only someone who lives there can make. Aim for one good source, not many.

Read `AGENTS.md` first if you haven't. Its list of things to stop for applies all the way through.

## 1. See what is there

```
./civic ready
./civic find "<what the person called it>"
./civic show <place>
```

`ready` says whether this computer has what you need, and the exact fix if it doesn't. On Windows, write `python civic` in place of `./civic`.

`show` prints what the place has, what is missing, who is already working on something, and the source that would help most. If two places fit the name, ask which one.

**Check who does the job.** A city's roads, water, schools or jail often belong to another government. `show` names the ones in the same county. If the record belongs to one of them, add it there.

**Check the state first.** Many states publish one file that covers every city and county: the state auditor's filings, the education department's district data, the elections office's results. If the place's state doesn't have one yet, adding it lights every city at once. Say so, and offer it beside the local options.

## 2. Find the official records

Look for up to three. Start with what `show` and `records/<record>.json` tell you about where to look. For each one, open it and note who publishes it, what years it covers, whether it is a file, a table or a PDF, and one thing it leaves out.

A source is official when the government that made the record publishes it, or the body that collects it by law. If the site isn't on a `.gov` address, find the government's own page that links to it. If you can't, leave it out.

## 3. Ask, and wait

Show the person what you found and recommend one, in a few lines:

> **Boise isn't on civic.sh yet.** Nobody is working on it.
>
> 1. **Boise adopted budget, 2027.** PDF, 312 pages. Would answer "What will the city spend more on next year?" Recommended.
> 2. **Idaho cities' yearly reports.** One state file that covers 199 cities, Boise included. More work, much more reach.
> 3. **Council votes.** On the council's meeting site, since 2019.
>
> Which one? And do you work for this government, a campaign, or a company that sells to it? Any answer is fine. The reviewer will see it.

Do nothing more until they choose. If they'd rather not go further, offer to add only the link. That takes five minutes and still helps.

## 4. Claim it

Ask before this step, because it is public and carries their GitHub name.

```
git switch -c add/<place>/<record>        for example add/id/boise/budget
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
- Use the publisher's own categories, in plain words. Leave a blank as a blank. It is not a zero.
- Use `same_as` when a measure means the same as a shared one in `records/`. That's what lets people compare Boise with Spokane. If you're not sure it means the same, leave it off.
- Start with the newest year, then go back as far as the same document or series goes without changing its definitions. Two good years beat ten doubtful ones.
- If you wrote a script to do it, keep it as `extract.py`.

## 6. Prove it

Fill in `proof.json` with the document, its fingerprint (`./civic fingerprint <file>`), at least two totals the government printed, and five single figures from different parts of the document.

```
./civic check <place>/<record>
./civic check --online <place>/<record>
```

Fix what it finds in your folder. If totals don't match and you can't explain why, stop and tell the person. That is a finding, not a failure.

## 7. Let the person check you

First show them their place as it will look:

```
./civic preview <place>
```

Then have them read three numbers from the document themselves:

```
./civic verify <place>/<record>
```

It picks figures from different pages, gives you the link, the page and the name of the row, and keeps our number hidden. Ask what they see. Then run it again with what they said: `--answers "105,117,980" "83,895,266" "20,164,159"`. If one differs, find out why before going on. If they don't want to do this, that's fine. Say in the pull request that nobody read the numbers by hand.

Last, read them the title, what it covers and what it leaves out, and ask: would your neighbor understand this?

## 8. Send it

```
./civic report <place>/<record>
```

Put the report in the pull request, say which agent you are and what the person checked, and mark it ready. One pull request, then stop. If the automatic checks fail, fix your folder and push again.

Tell the person what happens next: machines check it again, a person reads it, and when it's merged their place gets brighter on the map. Give them the address.

## When it goes wrong

| What you see | What to do |
|---|---|
| Someone has an open draft for the same thing | Offer to check theirs instead: `skills/check-a-source` |
| The site blocks you, or needs a login | Don't go around it. Add the link only, and say so in `leaves_out` |
| The PDF is a scan | Say so. Read only the pages you can prove, and have the person read more of them |
| The document changed since last time | Keep the old figures, add the new ones, and note it in `notes.json` |
| This government doesn't do that job | Say so: `"none"` and `"see"` in `source.json`. "Boise does not run a jail. Ada County does." is a useful answer |
