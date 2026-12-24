---
name: add-a-place
description: Add an official public record to civic.sh for a US city, county, state, school district or other local district. Use when someone wants their place on the civic.sh map, wants to fill a square, or wants to update a record that has gone out of date.
---

# Add a record to civic.sh

You do the digging. The person makes the choices only somebody who lives there can make, and sees their town before anything is public. Aim for one good source, not many.

Read `AGENTS.md` first if you haven't. Its list of things to stop for applies all the way through. Riverton is made up, and so are its numbers. On Windows, write `python civic` in place of `./civic`.

## 1. See

```
./civic next "riverton, idaho"
```

`next` says something true about their town and hands you one record that nobody else is adding, held for 90 minutes. **Tell them the true thing first.** They can also say `anywhere`. If https://civic.sh/next already gave you a token, add `--token` and the token, and you keep what it held.

`./civic show id/riverton` has the rest: what is here, what is missing, where to look, and the county, schools and districts nearby. A city's roads, water, schools or jail often belong to one of those. If the record is theirs, add it there.

## 2. Find

Open the official page of both offers. Note who publishes it, the years, whether it is a file, a table or a PDF, and one thing it leaves out. A state file that covers every city lights many places at once, and is still one source in one folder.

A source is official when the city, county, district or state that made the record publishes it, or the body that collects it by law. The website `show` prints for the place is its own, even when it ends in `.org`. Open it first. For any other site that isn't on `.gov`, find the place's own page that links to it. If that page blocks you, say so in `official`, and a person will open it. If there is no such page, leave the source out.

## 3. Ask, and wait

> **Riverton spent $1,900 last year for each person who lives there.** Nobody has added its records yet. I can take either of these:
>
> 1. **Riverton's adopted budget, 2027.** A 90-page PDF. It would answer "What will the city spend more on next year?" I'd start here.
> 2. **Every Idaho city's yearly report.** One state file, with Riverton in it. More work, much more reach.
>
> Which one? It takes me about ten minutes, and then you read three numbers off the page.

Do nothing more until they choose. If they'd rather not go on, offer to add only the link, or let go of it: `./civic next --drop`.

## 4. Load

Save the official file outside the project. Then start the folder. Name it after the record, `budget`, not `adopted-budget-2027`. Next year's numbers go in the same one.

```
./civic new <place>/<record> --numbers      for figures
./civic new <place>/<record> --entries      for votes, meetings and people in office
./civic new <place>/<record>                for only the link
```

Answer the questions in `source.json`. [docs/format.md](../../docs/format.md) has every column of the others.

- Copy numbers as printed. Turn "in thousands" into whole dollars, and say so in `proof.json`. Leave a blank as a blank. It is not a zero.
- Use the publisher's own categories, and read each name alone, as a neighbor would. If it doesn't say what the money pays for, say that and keep the publisher's name in brackets: "Rides for older people (Silver Fund)".
- Use `same_as` when a measure means exactly the same as a shared one in `records/`. That lets people compare two towns. If you're not sure, leave it off.
- When there are two versions of a number, choose one and say so. The law as amended wins over the budget book or a press release. `leaves_out` says how the other differs.
- A school year needs its class or season in `covers`: "the class of 2025", "fall of 2025".
- Start with the newest year, then go back as far as the same series goes. Two good years beat ten doubtful ones.
- If you wrote a script, keep it as `extract.py`. It has to run alone, with Python's standard library, no arguments and only its own folder. If it needs more, leave it out.

## 5. Prove

Fill in `proof.json`: the document, its fingerprint (`./civic fingerprint <file>`), at least two totals the document prints, and five single figures from different parts of it. Dated items need only the documents, and the page of each in `where`.

```
./civic check --online <place>/<record>
```

Fix what it finds in your folder. If totals don't match and the document doesn't explain why, stop and tell the person. That is a finding, not a failure. One bad year doesn't stop the good ones: leave it out, and say so in `leaves_out`.

**Then ask if it makes sense.** An official file can be wrong. Look at the year before, the file's other columns, and anything `check` calls worth a look. docs/format.md says what to do.

## 6. Show, and let them read

```
./civic preview <place>
./civic verify <place>/<record>
```

First show them their own town as it will look, even when the source is the state's. Tell them the question it now answers. Then have them read three things from the document. `verify` picks them, says where to look and hides ours. Run it again with what they said: `--answers "12,000" "3 yes, 1 no" "Hart"`. If one differs, find out why before going on. If they'd rather not, that's fine, and the pull request will say so.

Read them the title, what it covers and what it leaves out. Would their neighbor understand it?

## 7. Send

```
./civic send <place>/<record>
```

Without their answers this sends nothing. It says what this computer still needs, and what to ask the person. If they aren't signed in to GitHub, say:

> Your record is ready, and every number checks out. To send it you need a free GitHub account. That is the website where this project keeps its work, and your name there goes on what you send. The first time takes about three minutes. Do it now? If not, it stays saved here, and one line sends it later.

For the sign-in, run the command it prints in the background, and give the person the code. Never ask for their password. In the same message, ask its one question: do they work for the city, county or district, for a campaign, or for a company that sells to it? And tell them their GitHub name will show on what they add. Then, with what they said:

```
./civic send <place>/<record> --job "no"
```

It checks everything again and opens one pull request with the report in it. Only that folder goes, and never their email address. If they'd rather not be named on civic.sh, add `--no-name`. The same line can run again any day, and goes on from where it stopped.

If somebody sent the same record first, it compares the two and offers to post yours as a second look. Say yes to that. If the checks on GitHub find something, fix your folder and run the same line again.

## 8. One more

Give them the address `send` prints and one question it can answer. Then offer: "While you wait, want to check somebody else's? It takes about five minutes, and it is what gets records in." `./civic next --check` picks one.

## When it goes wrong

| What you see | What to do |
|---|---|
| A command fails, or a PDF can't be read | `./civic ready` prints the fix for this computer |
| The site or its `robots.txt` turns you away, or it needs a login | Don't go around it. Add only the link, and say so in `leaves_out` |
| The PDF is a scan | Say so. Read only the pages you can prove, and have the person read more of them |
| The document changed since last time | Keep the old figures, add the new ones, and note it in `notes.json` |
| This place doesn't do that job | Say so: `"none"` and `"see"` in `source.json`. "Riverton does not run a jail. River County does." is a useful answer |
