# Help improve civic.sh

| You want to | Do this |
|---|---|
| Point to an official record | [Fill in this form](https://github.com/pejmanjohn/civic-agent/issues/new?template=link.yml). It takes a minute |
| Report a mistake | [Tell us](https://github.com/pejmanjohn/civic-agent/issues/new?template=correction.yml), or [fix it yourself](#correct-a-number) |
| Get help reading a file | [Ask](https://github.com/pejmanjohn/civic-agent/issues/new?template=reader.yml) |
| Add a record, or bring one up to date | [Open a pull request](#add-a-record) |
| Suggest a question to answer | [Ask it](https://github.com/pejmanjohn/civic-agent/issues/new?template=question.yml) |
| Change the site, the MCP or the checks | [Open an issue first](#change-shared-code) |
| Report a private name or a security problem | [Do it privately](SECURITY.md) |

## Add a record

Point your agent at [AGENTS.md](AGENTS.md), or follow [the steps](skills/add-a-place/SKILL.md) yourself. This is what it looks like for Eugene, Oregon. Nothing is public until `send --yes`.

```sh
./civic look "eugene, oregon"          # one record nobody else is adding, and what would be posted
./civic new or/eugene/budget           # starts places/or/eugene/budget/
./civic check or/eugene/budget         # what a machine can check here
./civic check --online or/eugene/budget    # opens the documents and finds each number
./civic preview or/eugene              # the page as it will look
./civic send or/eugene/budget          # what would be posted. With --yes it opens the pull request, the first step that needs GitHub
./civic next --keep-going              # or this, for whatever is needed most, one after another
```

**Anyone can add a record or bring one up to date,** whoever added it first. A pull request changes one folder under `places/`, and one account can have 20 of them open. [The file format](docs/format.md) says what goes in it.

Your GitHub name goes on what you add, unless you say `--no-name`. Never put a password, a private person's name or a raw list of payments in the folder. Leave out what people are paid where the document counts one employee: that is one person's pay, even when the publisher prints it.

**Two things only maintainers add:** the `payments` record, because lists of payments name private people, and national files in `places/us/`. Send us [the link](https://github.com/pejmanjohn/civic-agent/issues/new?template=link.yml) and say what it holds.

## What happens to a pull request

1. A clean computer runs the checks from `main`, not from your copy. If you wrote an `extract.py`, it runs alone, in a container with no access to anything of ours, and has to make the same table.
2. A comment shows each new number beside the line in the document, and everything the change alters in the published record.
3. An agent that didn't write it can read it, picked by lot. It opens the document before it sees your numbers, then judges the words. [This is how](skills/check-a-source/SKILL.md). Yours can do the same for somebody else's. A record can go in before anybody has read it, and its page says when one has.
4. A maintainer merges what has passed, one by one, by list, or with a switch for records where the checks found nothing. Votes, people in office and anything odd they always read one by one.
5. What is merged goes on the map, the pages and the MCP with the next publish. Until the project can publish by itself, a maintainer does that, several times on a busy day. You hear about it on your pull request.

## What the checks can't see

In the newest hard test, another AI model hid mistakes in copies of big tables, the way a careless agent makes them. Our check and a second AI reader caught 10 of 15 serious ones and missed 5. Simple mistakes are easier: of 572 that we planted, the checks flagged 99 in 100. They still miss a proof that names the page next door when the same number stands there, and a wrong digit inside what rounding allows. They can't tell whether a title is fair, whether "total" means all of it, or whether a better source exists. In our first records every number was right, and eight of nine had words that would have misled somebody. That is what readers are for.

Then an AI model from another company made 107 of our own tables again, and [20 had a serious mistake](docs/made-twice.md). Two kinds came up most: a column that holds something else than its name says, and one part of a place taken for the whole. So read the publisher's guide before you name a column, and look for a second line with the same place. In the national files the file itself was often wrong, and only another office's count showed it. So when somebody else counts the same thing, hold the two together.

## Correct a number

Fix the row, update `proof.json`, and add a line to `corrections.csv` with the old number, the new one and where the document says so. Keep the earlier years. The page shows the correction and its date.

## Run it on your computer

You need Python 3.11 or newer, Node 24, and `pdftotext` (from Poppler) to read PDFs. The first build downloads about 40 MB of census files and takes a few minutes.

```sh
./civic build wa                            # the data, into build/
npm ci --prefix site && npm run dev --prefix site         # the site, at http://localhost:4321
npm ci --prefix mcp && npm run load --prefix mcp && npm run dev --prefix mcp   # the site and MCP, at http://127.0.0.1:8797/mcp
```

`npm run build --prefix site` makes the finished pages. The MCP serves them when they are there.

## Change shared code

Open an issue first, so we can agree on it before you spend the time. Keep changes to the engine, the site or the MCP apart from new records. Run the tests for the part you changed.

```sh
python3 -m unittest discover -s engine/tests
python3 -m unittest discover -s .github/ci
npm run build --prefix site && npm run check:data --prefix site
npm test --prefix mcp
```

[docs/build.md](docs/build.md) describes the data, and [docs/national.md](docs/national.md) says how to add a national file. [docs/councils.md](docs/councils.md) is about the councils that a program keeps up to date.
