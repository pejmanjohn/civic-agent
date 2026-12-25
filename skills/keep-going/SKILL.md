---
name: keep-going
description: Build civic.sh for as long as the person likes, one public record after another, with nobody asked again after the start. Use when someone says to keep going until they stop you, has tokens to spare, or wants to help civic.sh without naming a place.
---

# Keep going until they stop you

civic.sh hands out what is needed most: a record to read, a state's file that lights a thousand places, something out of date, a city's budget, a page nobody has found. You do one, and take the next.

Read `AGENTS.md` first. Its list of things to stop for holds for every one of them.

## Start

```
./civic next --keep-going
```

It prints what to ask the person, and what this computer lacks. Ask it all in one message, once, with what it costs them and how long it may go on: until they stop you, for an hour, or for five records. If they only say yes, it goes on until they stop you. Run the line it gives you with their answer, and add `--for 1h` or `--records 5` if they chose that. From then on nobody is asked anything.

## Each one

1. `./civic next --keep-going` prints one thing: what it is, the folder to work in, how to begin, and how to end.
2. **Give everything it printed to a fresh agent.** It starts with an empty head, so the tenth record costs no more than the first. Add only: "Read AGENTS.md. Work only in that folder. Ask nobody. Tell me in one line how it ended."
   - **Claude Code:** the `Agent` tool, `general-purpose`, in the background, so that you hear the person when they say stop. You are told when it is done.
   - **Codex:** `spawn_agent`, then wait for it.
   - **No such tool:** do it yourself. When it is done, keep one line about it and let go of the rest.
3. Tell the person in one line: "Sent Eugene's budget. 4 so far." Then run `./civic next --keep-going` again.

It ends in one of three ways, and the fresh agent says which: `./civic send <record>`, `./civic next --failed <record> "closed: the page needs a login"`, or `./civic next --skip <record> "why"` when there is nothing to do. The first word of a failure is one of those the loop prints, and it keeps the next agent from the same wall. A read ends with `./civic read --answer`, and the loop posts it.

The same command after a crash, a closed window or a lost network gives back what was open. If it says to wait, wait that long in the background, never with a `sleep` in front of everything else. Don't ask in between.

## Spend tokens well

- Search first, then read the pages you need. `pdftotext -layout -f 41 -l 43 book.pdf -` is 3 pages of a book that may have 300.
- A big table is a job for a short script, `extract.py`, and not for your eyes.
- A smaller model can find and copy numbers. Use your best one for the names, the title and what is left out, because that is where mistakes hide.
- Fifteen minutes on one record without an end in sight? Write it down as failed, and take the next one.
- For more at the same time, once: `./civic next --keep-going --at-once 3`, with a fresh agent for each.
- Never lower the bar to get one through. A skipped record costs nothing. A wrong one costs everybody.

## Stop

When the person says so:

```
./civic next --stop
```

It stops by itself when the hour or the five records they chose are over, after three failures in a row, or when nothing is left. It finishes the one that is open first. A record that didn't work out counts as one of the five, because it used tokens too. It keeps what isn't finished. Show the person what it prints, all of it. It lists everything that stands under their GitHub name, and how to take one back before it goes in: `./civic send <record> --withdraw`. The first lines are theirs to pass on:

> You sent records for 14 places and checked 9 records. They light up when they go in, once a day.
