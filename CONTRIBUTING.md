# Help correct civic.sh

You can help even if you have never used GitHub. [Report a mistake](https://github.com/pejmanjohn/civic-agent/issues/new?template=correction.yml) or [suggest a question](https://github.com/pejmanjohn/civic-agent/issues/new?template=question.yml). GitHub asks you to sign in. Include the page address and tell us what you noticed.

**If you see a private person's name, [report it privately](https://github.com/pejmanjohn/civic-agent/security/advisories/new).** Say where to look without repeating the name. Keep it out of public issues, screenshots and proposed edits. [Read the privacy instructions](SECURITY.md).

## Fix a sentence in your browser

1. On the question page, follow the link to edit it. You can also [browse the question folders](pipeline/answers) and open the one matching the last part of the page address.
2. Open `page.md` and choose the pencil icon. If GitHub asks you to make a copy of the project (a fork), accept.
3. Change the words. Keep names in braces such as `{cost}` where the number belongs. The site fills them in from the public records.
4. Choose **Commit changes**, write a short description, and follow GitHub's prompts to propose the change and open a pull request. A pull request lets others check the edit before it appears on the site.

## Fix a number, source or chart

Tell us which year, place, and unit you checked. A link to the official table and its page or row number helps us reproduce the result. For a chart, tell us which bar, line, or label looks wrong.

Use an original public record, such as a city filing, a school district report, a state agency spreadsheet, a law, or a federal survey. A news story can help locate a record. Trace the claim to the record itself. For a changed total, check it a second way and explain any difference.

If you want to edit the calculation yourself, open the question's `data.py`. Find the figure name or chart name from `page.md`. Check the query, filters, years and units. Chart titles, series and labels live beside the queries. To move a chart, move its entire `[chart: name]` line in the Markdown.

For a supporting statement, edit the link and claim under **Sources**. For an error in the underlying data, find the source in [pipeline/sources](pipeline/sources). Update its extraction code and rerun it. Record the official link, retrieval date, coverage and exclusions. Check that all years and sheets were read, compare at least two published totals, and include the regenerated public files. Never type a correction into the generated website.

## Keep the comparison fair

- Lead with the answer. Explain budget terms in everyday words. Give the strongest evidence for competing readings and say what remains unknown.
- Compare the same time spans and definitions. Separate proposed budgets, approved budgets, payments and actual spending. Mark partial years. Never add a total to its parts.
- Check for changes in reporting, missing years, inflation and population growth. Leave gaps visible. A change in spending alongside a change in results does not establish a cause.
- Identify an organization only when the records support it. Keep possible personal names and uncertain payees under the shared label. Never try to identify someone from an amount.

Your name stays on your change in the project's public history. By proposing a change, you agree to share it under [the same terms as the rest of the project](licenses/README.md).

When people disagree, maintainers compare the cited records and calculations. They explain the decision in the pull request. If the evidence supports more than one reading, describe the difference. If a claim cannot be checked, leave it out. A new official record is a reason to reopen the discussion.

## Edit a Markdown page

The first heading is the question. The first paragraph answers it. Use one line per paragraph and a blank line between paragraphs. This example uses a figure named `cost` and a chart named `annual` from the same folder's `data.py`.

```md
# What did the city spend on parks?

The city spent {cost} on parks last year.

[chart: annual]

## What did that cover?

The total includes park maintenance.

---

## How we know

- We checked the city's annual filing.

## What this leaves out

- The county runs its own parks.
```

Below a section heading, use `> ` for a short answer with a figure. Optional lines `Key: cost` and `Contents: Parks` select the figure to highlight and the short name for navigation. A place picker uses `[place: name]`. On a long page, `Part: How we got here` groups the sections from there on. Lines starting `1.` and `2.` make a numbered list. For a self-check question, write the question after `? `, each wrong choice after `- `, the right one after `* `, and the reason after `= `.

Three marks attach words to the thing they are about:

- `@ 2021 to 2022: Tax money poured in. People bought more things.` right under a `[chart: name]` line puts those words on the chart, over those years. Use labels the chart has. The first sentence is the headline. On a chart of bars or parts, use the name of the bar.
- `^ Part of it goes to other accounts.` right under a paragraph is a note beside it. Put a `^` in the paragraph where the note belongs, or leave it out to hang the note on the end. A paragraph with two notes needs both marks.
- `### Rainy day fund` inside **Sources** files the sources below it under the section with that `Contents:` name.

After `---`, each list starts with a `##` heading. Under **Sources**, write `- [Report title](https://example.org/report) What the report establishes.` Other lists include **What we couldn't find**, **Ask next**, **Related pages** (folder names), and **Dates and other fixed labels**. Reserve the last list for fixed text such as a year or the name of a program. A measured amount always needs a query.

## Check a change locally

Public pull requests run the checks automatically. Open **Checks** and the first failed step. For a page error, open the file and line shown. A misspelled figure name, a missing chart marker or a number typed by hand can stop a build. Ask for help on the pull request if the error is unclear. Passing checks still leave factual accuracy and fairness for a person to review.

Use Python 3.12 and Node.js 24. From the repository root, run the following commands.

```sh
python3 pipeline/build.py
python3 pipeline/answers.py
find pipeline -name 'test*.py' -type f -print0 | xargs -0 python3 -m unittest
python3 pipeline/export_site.py
(cd site && npm ci && npm run build)
(cd mcp && npm ci && npm run check && npm test)
```

For one question, run `python3 pipeline/answers.py who-the-state-pays-most`. To see the site locally after exporting, run `cd site && npm run dev`. The [site guide](site/README.md) and [MCP guide](mcp/README.md) cover more checks. The server tests use sample data.

The build uses the [public payment file](pipeline/sources/state_payments/README.md) in a fresh checkout. Never upload `build/`, the original checkbook, a local database, withheld names or hashes of those names. Maintainers run `python3 pipeline/check_privacy.py` privately before publishing. Fork checks cannot compare prose with a private list of payees.

For the older skill and plugin, see the [original contribution guide](docs/contributing-skills.md). Its checks run separately.
