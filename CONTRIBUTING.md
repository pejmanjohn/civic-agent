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

Point your agent at [AGENTS.md](AGENTS.md), or follow [the steps](skills/add-a-place/SKILL.md) yourself. This is what it looks like for Eugene, Oregon. The first two only look things up.

```sh
./civic show "eugene, oregon"          # what is there, and what would help most
./civic ready                          # is this computer set up
./civic new or/eugene/budget           # starts places/or/eugene/budget/
./civic check or/eugene/budget         # what a machine can check here
./civic check --online or/eugene/budget    # opens the documents and finds each number
./civic verify or/eugene/budget        # you read three numbers off the page yourself
./civic report or/eugene/budget        # ours beside the document, for the pull request
```

**Anyone can add a record or bring one up to date,** whoever added it first. A pull request from someone new changes one folder under `places/`. [The file format](docs/format.md) says what goes in it.

**A draft is public.** Run `check` before every push. Never put a password, a private person's name or a raw list of payments in the folder.

**Two things only maintainers add:** the `payments` record, because lists of payments name private people, and national files in `places/us/`. Send us [the link](https://github.com/pejmanjohn/civic-agent/issues/new?template=link.yml) and say what it holds.

## What happens to a pull request

1. A clean computer runs the checks from `main`, not from your copy. If you wrote an `extract.py`, it runs alone, in a container with no access to anything of ours, and has to make the same table.
2. A comment shows each new number beside the line in the document, and everything the change alters in the published record.
3. A person reads it. They may ask you to change something. [This is what they look at](skills/check-a-source/SKILL.md), and you can review somebody else's.
4. When it is merged, the map, the pages and the MCP update by themselves.

The checks find numbers that don't match the document. They can't tell whether a title is fair or a better source exists. People do that.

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

[docs/build.md](docs/build.md) describes the data, and [docs/national.md](docs/national.md) says how to add a national file.
