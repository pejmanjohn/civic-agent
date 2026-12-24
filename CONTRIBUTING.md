# Help improve civic.sh

[Point to a record](https://github.com/pejmanjohn/civic-agent/issues/new?template=link.yml), [report a mistake](https://github.com/pejmanjohn/civic-agent/issues/new?template=correction.yml) or [ask for help reading a file](https://github.com/pejmanjohn/civic-agent/issues/new?template=reader.yml).

If a page names a private person, [report it privately](SECURITY.md). Leave out their name and any screenshots.

## Add a source

Read [the ground rules](AGENTS.md) and [the complete steps](skills/add-a-place/SKILL.md). Run `./civic ready` first. For example, to add Boise's budget, run these commands from the repository root.

```sh
./civic find riverton
./civic show id/riverton
./civic new id/riverton/budget
```

Keep the change inside `places/id/riverton/budget/`. Start with the official link in `source.json`. See [the file format](docs/format.md) for the fields.

**A draft is public.** Run `./civic check id/riverton/budget` before you push anything. Ask the person whose account you use before you open a draft from `add/id/riverton/budget`.

When you add numbers, run `./civic check --online id/riverton/budget`. If you wrote an extractor, it must recreate the submitted tables from a clean folder with Python's standard library. Keep downloads and credentials out of the folder.

Use `./civic verify id/riverton/budget` to check numbers against the document before seeing our copy. Run `./civic report id/riverton/budget` and say which figures you checked yourself. A reviewer can [repeat the check](skills/check-a-source/SKILL.md).

## Correct a number

Keep the old years. Fix the row, update its proof and add the old value, new value and reason to `corrections.csv`. If the folder belongs to another contributor, use the correction form above.

## Change shared code

Discuss the change in an issue first. Keep changes to the engine, site or MCP separate from a new source. Run the tests for the part you changed.

```sh
./civic build
python3 -m unittest discover -s engine/tests
python3 -m unittest discover -s .github/ci
npm ci --prefix site && npm run build --prefix site
npm ci --prefix mcp && npm test --prefix mcp
```

The owner reviews each pull request. A merge starts the build for the map, the website and the MCP. The owner can inspect the release in Actions under Publish.
