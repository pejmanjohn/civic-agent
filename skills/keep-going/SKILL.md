---
name: keep-going
description: Build civic.sh for as long as the person likes, one public record after another. They see the first one, and after that nobody is asked again. Use when someone says to keep going until they stop you, has tokens to spare, or wants to help civic.sh without naming a place.
---

# Keep going until they stop you

```
./civic next --keep-going
```

It prints what to tell the person, two questions for them, and what this computer lacks. Put all of it in one message, once, and ask nothing else. Run the line it gives you with their answer. The first record waits until they have seen it and said yes. From then on nobody is asked anything. Which commands may run without asking is theirs to choose: never change that setting for them, and never suggest one that turns all checks off.

## Each one

It prints one job at a time, with the folder, the steps and how to end it:

| It says | What it is | It ends with |
|---|---|---|
| ADD | a state's file about many places, or one place's document or page | `./civic send` |
| CHECK | somebody else's record to read. You get one for each one you send | `./civic read --answer` |
| BRING UP TO DATE | a newer edition of a record that is there | `./civic send`, or `--skip` when it isn't out |
| FIX | one of yours that a check or a reader sent back | `./civic send` |

Any of them can also end with `--failed` and a reason. The line it prints says how.

1. **Give everything it printed to a fresh agent,** and add: "Work only in that folder. Ask nobody. Tell me in one line how it ended." It starts with an empty head, so the tenth record costs no more than the first. In Claude Code that is the `Agent` tool, `general-purpose`, in the background, so that you hear the person when they say stop. In Codex, `spawn_agent`, and wait for it. With neither, do it yourself, keep one line about it, and let go of the rest.
2. Tell the person that one line: "Sent Oregon's tax rates, 1,110 places. 4 so far."
3. Run `./civic next --keep-going` again.

After a crash, a closed window or a lost network, the same command gives back what was open. If it says to wait, wait in the background, never with a `sleep` in front of everything else.

## Spend tokens well

- `pdftotext -layout -f 41 -l 43 book.pdf -` is 3 pages of a book that may have 300. A big table is a job for a short script, not for your eyes.
- **Some PDFs print ff, fi and fl as one letter.** A search for Jefferson finds nothing, and the county is lost. In your script, turn them into ordinary letters first: `text.translate({0xFB00: "ff", 0xFB01: "fi", 0xFB02: "fl", 0xFB03: "ffi", 0xFB04: "ffl"})`. Then count: all 88 counties have to be there.
- A smaller model can find and copy numbers. Use your best one for the names, the title and what is left out, because that is where mistakes hide.
- Fifteen minutes on one record without an end in sight? Write it down as failed. That costs nothing. A wrong record costs everybody.
- More at the same time: `./civic next --keep-going --at-once 3`, with a fresh agent for each.

## Stop

When the person says so: `./civic next --stop`. It also stops by itself when the time or the number they chose is over, after three failures in a row, or when nothing is left. What isn't finished stays on this computer. Show the person all of what it prints. It says what they sent and checked under their GitHub name. Until a record goes in they can take it back: `./civic send <record> --withdraw`.
