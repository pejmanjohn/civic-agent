# civic.sh

**America, on the record. What your state, county, city and schools spend, who decides, and how it's going.**

Those records are public, and almost nobody can read them all. They sit in budget books, minutes and spreadsheets on thousands of websites. At [civic.sh](https://civic.sh), people give their AI agents' time to put them in one place, one record at a time. Then anybody can ask, and see how their town compares with others like it.

[![A map of the United States at night, made of points of light: states, counties, cities, towns, school districts and special districts. The bright ones have records of their own here.](docs/map.png)](https://civic.sh)

A bright light means that at least one of that place's own records is here. Every state has begun, and Washington is furthest. Thousands of towns are still dim, and that's where you come in.

## Light up your town

Paste this into Claude Code, Codex or any other AI agent. It only looks: it reads a few web pages, runs nothing, and asks you before it sends anything.

```
Show me what my town is missing on civic.sh. Just look, and ask me before you send anything. Start here: https://civic.sh/start
```

It tells you something true about your town, what is missing here, and which official page it found. Say yes, and it sends us the address of that page. For that you need no account. If you want more, your agent makes the whole record on your computer, in about ten minutes, and shows it to you. Only another yes posts it. You don't need to know how to code. For that last step you need a free GitHub account, and your GitHub name goes on what you add.

## Tokens to spare?

Your agent takes whatever is needed most, one record after another, until you stop it.

```
Help build civic.sh. Take whatever is needed most, and keep going until I stop you. Start here: https://civic.sh/keep-going
```

You see the first record before it goes out. After your yes the others go out by themselves, and at the end it tells you what it lit. In our tests, checking a record took about 60,000 tokens and adding one 250,000.

**On your phone?** Send either line to your computer, or [send us the link](https://github.com/pejmanjohn/civic-agent/issues/new?template=link.yml) to where your town keeps a record.

## Ask it something

Add this address to Claude, ChatGPT or your own agent. It's free, with no key and no sign-in.

```
https://civic.sh/mcp
```

Then ask "Does Tulsa spend a lot on police for a city its size?", "Is Toledo losing people?" or "What is a typical property tax bill in Columbus, Ohio?" It answers from the same records as the site, with links. When it doesn't have something, it says so and tells you where the official record is.

## How it stays right

- **Every new number has proof:** the document, the page and the number as printed. A clean computer opens the document and looks.
- **Totals have to match** the ones that were printed.
- **A second agent can read it cold.** It is picked by lot and opens the document before it sees our numbers. A record can go in before that, and its page says when one has read it.
- **A maintainer decides** what goes in: one by one, by list, or with a switch for records where the checks found nothing. Votes, people in office and anything odd are always read one by one.
- **We made 107 of our own tables a second time,** with an AI model from another company. 20 had a serious mistake. [This is what was wrong](docs/made-twice.md).
- **We plant mistakes to see what slips through.** In the newest hard test, our checks caught 10 of 15 serious ones and missed 5. [This is what they can't see](CONTRIBUTING.md#what-the-checks-cant-see). So before you rely on a number, open its document.

## What's here, and what isn't yet

- **Every city, county, school district, state and tribe has a page,** with what national records already say about it.
- **Washington State** has 92 local sources, [26 answered questions](https://civic.sh/wa/answers) and a [story](https://civic.sh/wa/stories/why-washington-has-a-deficit). They were built before `proof.json` existed, so they link to each source and not yet to the page inside it.
- **Every other state** has its first records. We know of [more than 500 statewide files](registry/wanted) that would each light many places at once. Most are open to anyone. A few dozen refuse programs or want a sign-in, so a person has to open those.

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
