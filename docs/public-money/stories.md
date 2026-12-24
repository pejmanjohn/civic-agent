# How to write a story

A story is a page's answer told in about nine slides, for someone on a phone who may never open the page. It lives in `story.md`, beside the page's `page.md` and `data.py`. The first one is [why Washington has a deficit](../../pipeline/answers/why-washington-has-a-deficit/story.md). Read it before you write one.

A story can use only the figures and charts of its own page. So it can't say a number that the page doesn't, and it changes when the page does. Finish and fact-check the page first.

## What makes one work

- **One chain of reasons.** Write the argument as one sentence for each slide. If a slide can be taken out without breaking the chain, take it out.
- **One idea for each slide.** The headline says it. The picture proves it. Above the picture there is only the headline and at most one line under it. If a slide needs more, it is two slides, or the picture isn't doing its job.
- **The same money is the same block.** When two slides show the same amount, `From:` makes the block travel from one to the next. Never use it for two different amounts.
- **Ask before you tell, twice at most.** Ask where people's first guess is usually wrong. That is where the answer sticks. Never ask on two slides in a row, and never ask for something a reader can only shrug at.
- **Head off the wrong ending.** Decide what a careless reader would tell a neighbor, and use a slide to stop it. In the deficit story that is slide 4: a yearly deficit is not an empty account.
- **Every slide has to make sense alone.** People send one slide without the others. It needs its dates, and it needs to say whose money it is.
- **Blue is the answer.** Slides use it only for what the story is about, and the last slide is all blue.

A chart that only the slides need goes in `story_charts` in `data.py`.

Test it on people who have not read the page. Ask them what they would tell a neighbor, where they would have stopped, and which slide they would send.

## The file

Three lines come first. `Source:` is printed on every slide. `Teaser:` is the invitation on the answer page. `Picture:` is the number of the slide shown there.

```text
Source: state budget records and forecasts, December 2026
Teaser: From {peak} left over to {staff} short. See how it happened.
Picture: 7
```

Each slide is a `##` headline, one thing to show in brackets, lines that start with a name, and up to three sentences. A headline that ends with a question mark is set light, and its answer is set heavy.

| Slide | Use it for | It needs |
|---|---|---|
| `[cover: chart]` | The question, over a chart of the page. Always first | `Label:` |
| `[level: figure]` | An amount as the height of the slide | `Label:` finishes the number. `Line:` adds an earlier amount to compare with |
| `[columns: chart]` | One amount for each year | `Label:`, `Mark:` (labels with commas, or `below zero`). `Note:` goes beside the marked columns |
| `[gap: chart]` | What came in beside what went out, in two years. The part beyond is blue | `Label:`, `Mark: 2022, 2025` |
| `[steps]` | How one amount becomes another | Rows: `- {figure}: words`, `- less {figure}: words`, `- plus {figure}: words`. They have to add up |
| `[bars: chart]` | One amount held against another. Only the two you name are drawn | `Label:`, `Mark:`, `Against:`, and `Rest:` for the part beyond it |
| `[dollar]` | Where each dollar goes | Rows from largest to smallest: `- {percent figure}: words`, then `- rest: words` |
| `[count: small of large]` | A number up to 120 as squares | `Label:`, `Unit:`, `Ask:`, `Key: what is lit / what is not` |
| `[short: figure of scale]` | An amount missing, below zero, at the scale of a level | `Label:`. `Line:` shows what was left before |
| `[answer]` | The answer. Always last | A sentence on what happens next |

Three lines work on most slides:

- `From: name` carries a block over from the slide before. A name is a label on that slide's chart, `level`, `left` (the lit squares) or `short`.
- `Ground: paper` or `Ground: ink` changes the color behind the slide. It stays that way until the next `Ground:`. Change it when the story turns, not to add variety.
- `Ask: question?` makes the reader guess first, on `[steps]`, `[dollar]` and `[count]`. A sentence before the question is set small above it. On `[steps]`, add three guesses. Each line has a reply for someone who picks it. The right one starts with `*`:

```text
? Nothing: Not quite. It used up some of what it had, and some was still there.
* Billions of dollars: Yes. A deficit is about one year.
```

## Check it

```sh
python3 pipeline/answers.py <slug>
python3 pipeline/export_site.py
cd site && npm run check:stories
```

The build stops when words run off a slide or into each other, when a number is typed by hand, when steps don't add up, and when a block has nothing to come from. `check:stories` measures that every mark is drawn to scale.
