# civic.sh

**[civic.sh](https://civic.sh)**

Plain answers to the questions Washington residents have about public money, worked out from official records.

- Why is Washington in a budget deficit?
- How much are we spending on police, and is crime going up?
- We spend more on schools. Are students doing better?
- Who raised my property tax?

Government sites publish the numbers, but they are hard to find, hard to read, and rarely lined up. We line them up: many years at once, compared with inflation and population growth, next to what the money was meant to do.

There are two ways to use it.

- **The website** answers questions that have already been worked out and checked. It has a page for each city, county and school district, a compare tool, and a search of who the state pays. It has no chat box and runs no AI.
- **The MCP server** lets you add the same data to Claude, ChatGPT or another AI agent and ask your own questions. The address is `https://civic.sh/mcp` and it needs no key. See [mcp/README.md](mcp/README.md).

This is an independent project. It is not a government website.

## See a mistake?

Please tell us, or fix it yourself. You do not need to be a programmer. [CONTRIBUTING.md](CONTRIBUTING.md) shows how to report a mistake, or edit a sentence in your browser.

If you see a private person's name, [report it privately](SECURITY.md).

## Where the numbers come from

Every number on the site comes from a query on official records. The build stops if a page has a number typed by hand, a figure with no source, or nothing about what it leaves out. [pipeline/sources](pipeline/sources) has one folder for each source, with where it came from, what it covers and what it leaves out.

State payment records include private people, such as foster parents and caregivers. We do not publish their names, in the site, the MCP server or this repository.

AI models did most of the research, writing and code, directed by a person. Different models checked each other's work. No accountant or outside auditor has reviewed it, so please check anything you plan to rely on, and tell us what you find.

## Build it yourself

You need Python 3.12 and Node.js 24.

```sh
python3 pipeline/build.py         # check every source and build the database
python3 pipeline/answers.py       # work out every answer
python3 pipeline/export_site.py   # write the files the site reads
cd site && npm ci && npm run dev  # open http://localhost:4321
```

| Folder | What it holds |
|---|---|
| [pipeline/answers](pipeline/answers) | One folder per question. `page.md` is the words and `data.py` is the queries |
| [pipeline/sources](pipeline/sources) | One folder per official source |
| [site](site) | The website |
| [mcp](mcp) | The MCP server, which also serves the website |
| [docs/public-money](docs/public-money) | How we choose, write and check answers |

## The earlier version

This repository began as Civic Agent, a set of skills that taught AI agents how to look up budget data for Seattle, King County, Pierce County and Washington State. That version still works. It lives in `skill.md`, `skills`, `plugins`, `jurisdictions`, `scripts`, `tests` and `benchmarks`, and [docs/skills/README.md](docs/skills/README.md) explains it.

## License

You may copy, change and share all of this.

- **Code.** [MIT License](LICENSE).
- **Writing and charts.** [CC BY 4.0](licenses/CC-BY-4.0.txt). Credit civic.sh and link to the page.
- **Our copies of the data.** [CC0](licenses/CC0-1.0.txt). No conditions.

The original government records are not ours to license. [licenses/README.md](licenses/README.md) says which part is which.
