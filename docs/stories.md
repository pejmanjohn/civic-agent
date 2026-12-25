# How to write a story

A story is a page's answer told in about nine slides, for someone on a phone who may never open the page. It lives in `places/<state>/stories/<slug>/story.md`, and `<slug>` is the name of the answer it tells. The first one is [why Washington has a deficit](../places/wa/stories/why-washington-has-a-deficit/story.md). Read it before you write one.

A story can use only the figures and charts of its own page. So it can't say a number that the page doesn't, and it changes when the page does. Finish and fact-check the page first.

## What makes one work

- **Tell it in the order it happened.** Say first what the word in the question means and that it is true today. Then go back to where it started, and say that you are going back. The first version of the deficit story opened on "The leftover money more than tripled." A reader asked: what leftover money, and is that now or in the past?
- **Give the reason for every turn.** "Tax money slowed" makes people ask why. If the page doesn't know why, find out before you write the story.
- **Each slide answers the question the last one left.** After a pile of money, people ask where it went. Don't tell them about inflation there.
- **A headline makes sense without anything else.** Many people read only the headlines. Each one has to say what money, and when.
- **One idea for each slide.** The headline says it. The picture proves it. Above the picture there is only the headline and at most one line under it. The words under the picture give the reason, with one or two numbers at most.
- **Numbers must not fight.** If one slide says $23 million was expected and the next says $440 million, people stop and look for the mistake. Explain the difference or leave one out.
- **Use a unit people can feel.** "79 days of spending, down to about 4" stays with people. Billions don't. Keep the same unit through the story.
- **Name nothing in passing.** "Even with higher taxes" makes people ask which taxes. Say it in a few words, or leave it to the page.
- **Never quiz the reader.** A story is for watching. The picture moves by itself and shows the answer.
- **The same money is the same block.** When two slides show the same amount, `From:` makes the block travel from one to the next. Never use it for two different amounts.
- **Green is money the state has. Blue is money that is missing.** Never use blue for anything else. The last slide is all blue.
- **Every slide has to make sense alone.** People send one slide without the others. It needs its dates, and it needs to say whose money it is.

A story can't be truer than its page. Fact-check the story as well, one slide at a time, because short sentences lose their conditions. "Lawmakers planned to use it up" was wrong. "The state expected nearly all of it to be gone" was right.

A chart that only the slides need goes in `story_charts` in `data.py`.

## The file

Three lines come first. `Source:` is printed on every slide. `Teaser:` is a short invitation to the story, which no page shows at the moment. `Picture:` is the number of the slide shown at the end of the answer page.

```text
Source: state budget records and forecasts, December 2026
Teaser: The state had {left_2019} left over in 2019. How much did it have three years later?
Picture: 7
```

Each slide is a `##` headline, one thing to show in brackets, lines that start with a name, and up to three sentences. A headline that ends with a question mark is set light, and its answer is set heavy.

| Slide | Use it for | It needs |
|---|---|---|
| `[cover: chart]` | The question, over a chart of the page. Always first | `Label:` |
| `[level: figure]` | An amount as the height of the slide | `Label:` finishes the number. `Line:` adds an earlier amount to compare with |
| `[columns: chart]` | One amount for each year | `Label:`. `Mark:` makes some years stand out (labels with commas, or `below zero`). `Note:` goes beside the marked columns |
| `[gap: chart]` | What came in beside what went out, in two to four years. The part beyond is blue | `Label:`, `Mark: 2022, 2025`. With three or four years, `Label:` is the name of the blue part, such as `Deficit` |
| `[steps]` | How one amount becomes another | Rows: `- {figure}: words`, `- less {figure}: words`, `- plus {figure}: words`. They have to add up |
| `[bars: chart]` | One amount held against another. Only the two you name are drawn | `Label:`, `Mark:`, `Against:`, and `Rest:` for the part beyond it |
| `[dollar]` | Where each dollar goes | `Label:`, and rows from largest to smallest: `- {percent figure}: words`, then `- rest: words` |
| `[count: small of large]` | A number up to 120 as squares, or money: `Unit: $100 million` is what one square stands for | `Label:`, `Key: what is lit / what is not`, and `Unit:` for money. The pile starts full and drains |
| `[grow: now from before]` | The same squares for an amount that got bigger | `Label:`, `Key: what was there / what was added`, and `Unit:` for money. The pile fills up |
| `[short: figure of scale]` | An amount missing, below zero, at the scale of a level | `Label:`. `Line:` shows what was left before |
| `[answer]` | The answer. Always last | A sentence on what happens next |

Two lines work on most slides:

- `From: name` carries a block over from the slide before. A name is a label on that slide's chart, `level`, `left` (the lit squares), `pile` (squares that grew) or `short`. On a `[gap]`, it is the column and its year, such as `Collected 2022`.
- `Ground: paper` or `Ground: ink` changes the color behind the slide. It stays that way until the next `Ground:`. Change it when the story turns, not to add variety.

## Test it on readers

First write what the story has to get across in `beats.txt`, beside `story.md`: about ten lines, with the reasons. Then build the site, serve it, and run:

```sh
site/scripts/story-read/shoot.sh <slug> build/story-read/<slug>
python3 site/scripts/story-read/grade.py build/story-read/<slug> places/wa/answers/<slug>/beats.txt
```

Eight AI readers open the slides one at a time. After each slide they say what money it is about, when, how it follows from the last one, what lost them, and what they now want to know. Four more see only the headlines. At the end everyone retells the story, and a judge marks which beats they told, without knowing what the story said. It takes about two minutes and prints:

- `follows`: how often a slide was understood at once.
- `answers`: how often a slide answered the question the reader had after the one before.
- `retold` and `skimmed`: how much of the story people could tell after reading it, or after its headlines alone.
- `stands`: how often a headline made sense to someone who reads only headlines.
- `total`, out of 100. It moves by 2 or 3 between runs of the same story, so run it twice. The first deficit story scored about 57, and the same slides in a scrambled order about 50. The one that replaced it scored 78 twice.

Read the words before the score. When most readers name the same missing thing under GAPS, it is missing. Change one thing at a time, and go back if it didn't help. Then compare with the version before, without saying which is new:

```sh
python3 site/scripts/story-read/versus.py <folder of the old one> <folder of the new one>
```

The score can't tell you whether a story is fun. This can.

These readers are not people. Show the story to a real one before you call it done.

## The video

Every story has a video that people can download: the same slides, 1080 by 1920, without sound. It is filmed from the built page, so nobody edits it.

```sh
cd site && npm run build:fast && npm run video
```

The video's name comes from everything that shapes it. When a slide changes, the old video no longer counts and the button is gone until you film again. Git ignores the videos. Publishing stops when a story has no current one.

## Check it

```sh
python3 -m engine.answers <slug>
./civic build wa
cd site && npm run check:stories
```

The build stops when words run off a slide or into each other, when a number is typed by hand, when steps don't add up, and when a block has nothing to come from. `check:stories` measures that every mark is drawn to scale.
