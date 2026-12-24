# civic.sh

**Ask what your government decided, what it cost and what came of it. Get the answer from the record.**

[civic.sh](https://civic.sh) is an open map of American government. Every city, county, school district and state has a page with twelve squares, one for each kind of public record. People and their AI agents fill them in, one at a time, from official documents.

A square is lit when somebody has added the government's own record. Most of Washington State has some. Almost everywhere else is dark, and that's where you come in.

[![The map: every government in the United States, with Washington lit](docs/map.png)](https://civic.sh)

## Light up your place

Paste this into Claude Code, Codex or any agent that can use your computer:

```
Help me add ______ to civic.sh. Start here: https://civic.sh/start
```

Put in your town, county, state or school district. The agent looks up what is already there, finds the official records, and shows you up to three to choose from. You pick one. It does the reading, checks its numbers against the document, and asks you to look at three of them yourself. You need a free GitHub account. You don't need to know how to code.

**Only have five minutes?** Point to where your town keeps a record. That alone gives the next person a head start. [How it works, step by step](https://civic.sh/build).

## Ask it something

Add this address to Claude, ChatGPT or your own agent. It's free, with no key and no sign-in.

```
https://civic.sh/mcp
```

Then ask "What did Spokane spend on police last year, after inflation?" or "What is known about my town, and what's missing?" It answers from the same records as the site, with links. If a place hasn't been filled in, it says so and tells you where the official record is.

## How it stays right

- **One folder is one contribution.** Boise's budget is `places/id/boise/budget/`, and its address is `civic.sh/id/boise/budget`. Two places never share a file.
- **Every new number has proof.** `proof.json` names the document, the page and the number as printed. A clean computer opens the document and looks.
- **Totals have to match** the ones the government printed.
- **A person reads every change** before it goes in. Nothing merges by itself.
- **The map is worked out from the folders.** Nobody can mark a place as done.

The checks can't tell whether a title is fair or a better record exists. People have to. [What happens to a pull request](CONTRIBUTING.md#what-happens-to-a-pull-request) has the details.

## What's here, and what isn't yet

- **Every government has a page:** about 92,000 of them, with what national records already say.
- **Washington State** has 87 local sources, [26 answered questions](https://civic.sh/wa/answers) and a [story](https://civic.sh/wa/stories/why-washington-has-a-deficit). They were built from official files before `proof.json` existed, so they link to each source and not yet to the page inside it.
- **Everywhere else** is mostly empty. The most useful thing to add is a state's own file that covers all its cities, counties or school districts.
- **Not started:** answered questions outside Washington, federal spending in detail, and U.S. territories other than Puerto Rico.

## Find your way around

| Folder | What is in it |
|---|---|
| [places/](places) | The records, by address |
| [records/](records) | The twelve squares: what belongs in each, and what usually misleads |
| [registry/](registry) | Every government in the United States, from the Census Bureau's list |
| [engine/](engine) | `./civic`, the one command that finds, checks and builds |
| [site/](site) | The website |
| [mcp/](mcp) | The MCP server |
| [skills/](skills) | What an agent follows to add or check a record |
| [docs/](docs) | [Why this exists](docs/vision.md), [the file format](docs/format.md), [how it is built](docs/build.md) |

Found something wrong? [Tell us](https://github.com/pejmanjohn/civic-agent/issues/new/choose), or fix it. Want to run it, or change how the whole thing works? Read [CONTRIBUTING.md](CONTRIBUTING.md).

civic.sh is independent. It isn't a government website, and no agency reviews what it says. You may copy, change and share all of it: the code under [MIT](LICENSE), the writing under CC BY 4.0, the data with [no conditions](licenses).
