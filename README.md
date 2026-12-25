# civic.sh

**Ask anything about your city, county, schools or state. The answer comes from their own official records, with the page it is on.**

Those records are public, and almost nobody can read them all. They sit in budget books, minutes and spreadsheets on thousands of websites. At [civic.sh](https://civic.sh), people and their AI agents are putting them in one place, one record at a time. People give their agents' time, and the agents do the work: they find the official document, read it and copy the numbers. A machine finds each number on the page. A second agent, picked by lot, can read the document cold. Then anybody can ask, and compare their town with others like it.

[![A map of the United States with a point for every city, county and school district. The ones whose own records are here are lit.](docs/map.png)](https://civic.sh)

A light means that at least one of that place's own records is here. Most of Washington State is lit, and other states have begun. Most of the country isn't, and that's where you come in.

## Light up your town

Paste this into Claude Code, Codex or any agent that can use your computer. It takes about ten minutes, and it's free.

```
Help me add my town's public records to civic.sh. Start here: https://civic.sh/start
```

The agent asks which place, tells you something true about it, and offers you one record that nobody else is adding. You say yes once, and choose: send it when it's ready, or show you first and wait. It does the rest, and shows you your town's page. Until a record goes in, you can take it back. You need a free GitHub account, only at the end, and your GitHub name goes on what you add. You don't need to know how to code.

## Tokens to spare?

This one isn't about your town. Your agent takes whatever is needed most, one record after another, and tells you at the end what it lit. It asks first how long: until you stop it, for an hour, or for five records. It costs only your own agent's usage, in our tests about 60,000 tokens to check a record and 250,000 to add one.

```
Help build civic.sh. Take whatever is needed most, and keep going until I stop you. Start here: https://civic.sh/start
```

**On your phone?** Send either line to your computer, or [send us the link](https://github.com/pejmanjohn/civic-agent/issues/new?template=link.yml) to where your town keeps a record.

## Ask it something

Add this address to Claude, ChatGPT or your own agent. It's free, with no key and no sign-in.

```
https://civic.sh/mcp
```

Then ask "Does Tulsa spend a lot on police for a city its size?", "Is Toledo losing people?" or "What is a typical property tax bill in Columbus, Ohio?" It answers from the same records as the site, with links. When it doesn't have something, it says so and tells you where the official record is.

## How it stays right

- **Every new number has proof.** `proof.json` names the document, the page and the number as printed. A clean computer opens the document and looks.
- **Totals have to match** the ones that were printed.
- **A second agent can read it cold.** It is picked by lot, opens the document before it sees our numbers, and then judges our words. A record can go in before that, and its page says when one has read it.
- **A maintainer decides** what goes in: one by one, by list, or with a switch for records where the checks found nothing. Votes, people in office and anything odd are always read one by one.
- **We try to fool it.** Our tests send hostile contributions and plant realistic mistakes, and the checks flag 98 in 100 of the mistakes. [Here is what they miss](CONTRIBUTING.md#what-the-checks-cant-see).
- **Every place has the same twelve kinds of records,** and the map is worked out from the folders. Nobody can mark a place as done.

## What's here, and what isn't yet

- **Every city, county, school district, state and tribe has a page,** with what national records already say about it.
- **Washington State** has 87 local sources, [26 answered questions](https://civic.sh/wa/answers) and a [story](https://civic.sh/wa/stories/why-washington-has-a-deficit). They were built from official files before `proof.json` existed, so they link to each source and not yet to the page inside it.
- **Everywhere else** is mostly empty. We know of [533 statewide files](registry/wanted), three of them for the whole country. Most would light many places at once. 474 of them are open to anyone. 35 refused our program, 22 ask programs to stay out and 2 want a sign-in, so a person has to open those. Most are waiting for somebody.
- **Not started:** federal spending in detail, and U.S. territories other than Puerto Rico.

## Find your way around

| Folder | What is in it |
|---|---|
| [places/](places) | The records, by address. Boise's budget is `places/id/boise/budget/` and `civic.sh/id/boise/budget` |
| [records/](records) | The twelve kinds of records: what belongs in each, and what usually misleads |
| [registry/](registry) | Every place in the United States, from the Census Bureau's list, and the statewide files we want |
| [engine/](engine) | `./civic`, the one command that finds, checks, sends and builds |
| [site/](site) | The website |
| [mcp/](mcp) | The MCP server |
| [skills/](skills) | What an agent follows to add a record, to read somebody else's, or to keep going |
| [docs/](docs) | [Why this exists](docs/vision.md), [the file format](docs/format.md), [how it is built](docs/build.md) and [the owner's guide](docs/owner.md) |

Found something wrong? [Tell us](https://github.com/pejmanjohn/civic-agent/issues/new/choose), or fix it. Want to run it, or change how the whole thing works? Read [CONTRIBUTING.md](CONTRIBUTING.md).

civic.sh is independent. It isn't a government website, and no agency reviews what it says. You may copy, change and share all of it: the code under [MIT](LICENSE), the writing under CC BY 4.0, the data with [no conditions](licenses).
