# Writing an answer

Read [what makes an answer interesting](interesting.md) first. Answers are shared pages, so [open an issue](https://github.com/pejmanjohn/civic-agent/issues/new?template=question.yml) with the question before you write one.

Each question has a folder, `places/wa/answers/<slug>/`, with two files:

- `page.md` holds the words. Figures appear as names in braces, such as `{total}`, and charts as `[chart: name]`. [Why Washington has a deficit](../places/wa/answers/why-washington-has-a-deficit/page.md) uses all of it.
- Under `## When we wrote this`, `page.md` has one day, such as `- December 27, 2026`. It stands at the top of the page, beside the time that the number in the answer is from. Change it when you change what the page says. So far only the stories about the country have one.
- `data.py` holds the queries behind those figures and the charts. `engine/answers.py` defines what it can return, and [site/README.md](../site/README.md) lists the charts.

Run `python3 -m engine.answers <slug>`. It prints the page as a reader will see it. Read it aloud. Then look at it on the real site.

## A page about the whole country

It works the same way, with four differences.

- **The folder is `places/us/answers/<slug>/`**, and the page is at `civic.sh/us/answers/<slug>`. Print it with `python3 -m engine.answers us/<slug>`. The `us/` is needed only when Washington has a page by the same name.
- **It reads `build/us.db` through one table called `f`**, a row for each number: `id` `name` `kind` `state` `active` `reg_pop` for the place, `measure` `category` `period_type` `period` for what it is, then `value` `status` `through`. `measure` leaves out `us/`, as in `measure = 'spending-schools/current'`. A total has `category = ''`. `f` also holds governments that have closed, so say `active = 1` when you count places. `places` and `counties` are there too. Sources are named in full: `source_id="us/spending-schools"`.
- **The answer under the question has at most 20 words.** The next paragraph says the rest. A test score or a change in one has the unit `index`, which keeps a tenth of a point.
- **"Your place" comes second.** Put `[place: my-schools]` in the page once, with a name no other story uses. The site shows it right under the first picture. One block holds every place and also each state's own line, which readers in that state see without typing.

Inflation is in `f` too, for the country: `id = 'us' AND measure = 'about-inflation/cpi_us'`, by `calendar_year`, `fiscal_year` and `school_year`. `db.prices("school_year")` gives the line for a chart.

`db.place_rows()` makes the rows from a query with an `id` and one column for each figure. Names, kinds and counties come from the registry. Leave out places whose number can't be trusted: a reader who picks one is told that we have nothing for it.

```python
def say(row):
    return "**{now}** students go to {place}, {change} " + ("fewer" if row["down"] else "more") + " than ten years ago."

spec = dict(now=dict(unit="count", period="fall 2025", source_id="us/services-schools"),
            change=dict(unit="percent", period="2015 to 2025", source_id="us/services-schools"))
rows = [*db.place_rows(DISTRICTS, say=say, **spec), *db.place_rows(STATES, say=say_state, **spec)]
places = {"my-schools": Places("Is {place} losing students?", "", "oh/schools/olentangy", {}, rows)}
```

To see it on the site: `python3 -m engine.answers us/<slug> && python3 -m engine.export us`, then `npx astro build` in `site/`.

## What a good page does

1. **Settles the question in the first sentence, with a number.** The question appears right before it in lighter type, so do not repeat it. Two sentences at most.
2. **Shows it.** The main chart comes next. For money over time that is the `pace` chart: the amount as spent against what inflation and population growth explain.
3. **Reads like a stack of small answers.** Each section is a question a resident would ask next, a one-sentence answer with a number in it, and one chart or a short paragraph. Someone who reads only the headings and their answers still learns the whole story.
4. **Goes deep enough to be worth ten minutes.** Expect 600 to 1,500 words, four to eight charts, and at least one thing the reader did not know they wanted to know. Stop when it stops being interesting.
5. **Answers "is that a lot?", "what grew?" and "what did we get?"** wherever they apply.
6. **Stays at the right level.** Most pages are about the whole state. Add a "your place" block only when the local answer is really different and the data is good. A page about the country always has one.
7. **Stops the wrong conclusion** at the point where a reader might draw it, in one plain sentence.
8. **Ends honestly:** `how_we_know` in three or four short points, and `not_found` for what we looked for and could not establish.

## Make it easy to follow

Most readers have never seen a budget. These rules came from testing one page on about 100 cold readings.

- **Answer the next "why" right away.** "Tax money poured in" leaves people asking why. Say it in the same breath: many services were shut, so people bought things, and Washington taxes things.
- **Name the pot.** Every amount says which account it is in, for what date, and whose number it is. Use one name for each account from start to finish. Never bring in a new account just to be complete. Put it in the notes.
- **Tell it in order.** How we got here, where things stand, what can be done. Group the sections with `Part:`.
- **Start a long page with a short version.** Five or six numbered steps, each with its reason.
- **One or two numbers to a section.** Move the accounting to **How we know**.
- **Put the reasons on the picture.** One chart with a few words at the years where things happened tells the story faster than paragraphs around it. Write them with `@`, headline first. In a test, nobody who saw only the plain chart could say why the bars rose or fell. Everybody who saw the one with words could.
- **Never put a guess on a chart.** Words beside a jump read as its cause. If the page says the reason is not known, leave them off.
- **Set a caveat beside its sentence.** A true exception stops readers when it is in the text and helps nobody at the end of the page. Write it with `^` right under the paragraph.
- **Do not let two numbers clash.** People add up what they see. If a sum looks wrong because of rounding, or two amounts happen to match, say so right there or leave one out.
- **Say inflation, not prices.** "Kept up with inflation", "after inflation", "inflation was 25%". Keep "prices" for actual prices, such as a month whose prices were never published. `check-text.mjs` stops the build on the common slips.
- **Label the paragraphs of a long section.** Start each with a few words in bold, such as `**Colleges.**`, so people can find the part they came for.
- **Shorten the bold answers.** They sit in a narrow column, and four lines is plenty.
- **Check the facts again after simplifying.** Plain words can turn a true sentence into a false one.

To test a page, give its text to several people or models that have not seen it, with the instructions in [cold-read.md](cold-read.md). Use the list of places where they got lost, not the score. Strict readers rarely go above 8 out of 10, even for a few plain paragraphs.

## Words

- Write for someone who is curious and smart and has never read a budget. Explain a term the first time or do without it. "The year ending June 2028" is better than "FY2028" in a sentence.
- Short sentences. No long dashes. No hype, no scolding, no hinting at blame.
- Say what the numbers show. If the reason is not proven, say that.
- People on every side of an issue should find the page fair. Give the strongest version of each side where there is a real argument.

## Rules

- Every number comes from SQL on `build/wa.db`, or on `build/us.db` for a page about the country. Dates and names such as "2024" go in `literals`. A number from an official page that is not in the database cannot be used until someone adds it to a source.
- A fact the data cannot prove goes in `outside`, with a primary source you opened yourself.
- Check the `notes` table for every series. Leave out `likely_error`. Never present a `series_break` as a real change. Never join two counting systems into one line.
- Never add a total (category is empty) to its own parts.
- Never compare budgets with actual spending, or a partial year with a full one.
- Use the national CPI-U through `db.prices(...)` for every inflation comparison, so pages agree with each other. The newest fiscal and school year is provisional because October 2025 prices were never published. Say so once on the page.
- Per-person figures use the population of the same year.
- Test your main claim from several starting years. If the answer changes, say so on the page.
- Put spending and results in separate panels on the same years, and say plainly that one does not prove the other.

## Check your own work

Recompute the main figure a second way, for example from the official file. Report both values.
