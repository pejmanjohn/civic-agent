# civic.sh: the website

Static Astro site. It reads `../build/site` and makes plain pages. Every page is complete without JavaScript. Small scripts add search, exact values on charts, and copy buttons.

```sh
npm ci
npm run dev            # http://localhost:4321
npm run build          # type check, then dist/
npm run serve          # dist/ as Cloudflare will serve it, on 4321
npm run check:data     # our number words match the pipeline's
npm run check:pace     # the keep-up arithmetic, the rules every chart shares, and that every mark is drawn to scale
npm run check:stories  # every slide of every story: words that fit, marks drawn to scale, blocks that carry over
npm run check:text     # every built page: broken links, unfilled figures, long dashes, bad data, one h1, under 150 KB
npm run check:layout   # overlaps, clipped words and sideways scroll at five widths. Needs agent-browser and npm run serve.
npm run check:pickers  # every blank in a question: opens, picks, types and leaves. Needs agent-browser and npm run serve.
DESIGN=1 npm run build:fast   # also makes /design (every component) and /design-deep (a long answer)
```

`DIST` points `serve`, `check:text` and `check:layout` at another folder. `SITE_DATA` points the build at other data. Two builds in this folder at the same time break each other, so copy the folder first.

If a file in `build/site` is missing, run `python3 pipeline/answers.py && python3 pipeline/export_site.py` from the repo root. The site's name, address, navigation and the address of the code are in `site.config.ts` and nowhere else.

The build stops with a list of what to fix when `src/answers.ts` names a figure, chart or answer that is gone, and when a source has no description in `src/lib/source-words.ts`.

## Add a page

```astro
---
import Page from '../layouts/Page.astro';
import QA from '../components/QA.astro';
import Chart from '../components/Chart.astro';
import { load } from '../data.ts';
const place = load<Place>('places/spokane.json');
---
<Page title="Spokane" path="/places/spokane" description="One sentence with a number." bar={bar}>
  <div class="wrap"><QA as="h1" size="big" question="What does Spokane spend?" answer={[{ text: money, n: true }, { text: ' in 2024.' }]} /></div>
  <div class="wrap stories">
    <article class="story s7">…</article>
    <article class="story s5">…</article>
  </div>
</Page>
```

Use one `h1`. Links have no `.html` and no slash at the end. Search and the sitemap pick pages up by themselves. When a page is replaced, add its old address to `public/_redirects`. The routes other parts link to are `/places/<slug>`, `/schools/<code>`, `/districts/<mcag>`, `/payments/<slug>`, `/sources/<id>`, `/state`, `/compare` and `/use-your-ai`.

## Components, in `src/components`

| Component | What it does | Props |
|---|---|---|
| `Page` (layouts) | Head, masthead, thin bar, footer | `title` `description` `path` `image` `imageAlt` `bar` `listed` `fix` |
| `QA` | Question in regular, answer in heavy, number in blue | `question` `answer` (text or `{text, n}[]`) `size` (`xl` `big` `l` `m` `s`) `as` `href` `stack` |
| `MoneyBar` | The bar as wide as the page. `Page` draws the thin one | `bar` `tall` `animate` |
| `Chart` | Any chart with its title, note, source line and table | `chart` `title` `leavesOut` `id` |
| `Story` | One answer in brief with a chart, linked to its page | `slug` `chart` `span` (5, 6, 7, 12) `size` `parts` (sections to name) |
| `Sections` | A few of the small questions inside a long answer, with links to them | `a` `names` (their `contents`) |
| `Correct` | "See something wrong?" with a form that knows the page. `Page` adds it above the footer. Pass `fix={false}` to `Page` and place it beside the sources when the page has a spot for it | `path` `slug` (adds "Edit this page") |
| `Blank` | A blank in a question that the reader can change | `id` `value` `label` |
| `StoryLink`, `StoryCard` | The two ways from an answer page into its story | `a` `story` |
| `Quote` | Words to paste, and a copy button. A page with a story has `StoryCard` instead | `text` `id` |
| `AskAI` | The dark band with questions and the connector address | `questions` `question` `missing` (asks "Is your question missing?" and links the form) |
| `Related` | Three answers to read next | `answers` |
| `Prose` | A section of an answer: heading and paragraphs | `section` `size` `dek` |
| `AnswerPage` | A whole answer page, short or long | `a` `path` `listed` |
| `YourPlace` | A question about the reader's own place. The sentence and chart rewrite themselves | `block` `size` `as` |
| `StandsOut` | "What stands out" at the top of a place page | `items` (`headline` with the number in `**bold**`, `text`, `chart`, `link`) `heading` |
| `Contents` | Contents list for a long page. `AnswerPage` adds it | `sections` `where` |
| `Say`, `Beside` | A paragraph, list or set of dates, and the notes that belong to it | `words` `class` `row` `until` `bare` |
| `From` | "Source: ..." with links and dates | `sources` |
| `Pace` | The money-over-time chart with its switch. `Chart` uses it for `kind: 'pace'` | `chart` |
| `PlaceClose`, `PlaceNotes`, `PlaceTax` | The end, the cautions and the property tax of a place page | |
| `PayeeYears` | What one recipient got each year | `p` |

Classes that need no component: `wrap`, `field` (darker band), `stories` with `s4` to `s12`, `story`, `split` (5 and 7 columns), `rows` with `facts` (label and value), `dek`, `note`, `btn`, `more`, `links`, `choice` (two or three options), `find` (search box).

## Charts

A chart is data: `{ kind, title, unit, series: [{ name, points: [{ label, value }] }], source_ids, note }`. This is the shape in `pipeline/answers.py`. Points can also have `highlight`, `partial`, `note`, `link`, `sub` and `more` (extra tooltip lines). `src/charts/types.ts` lists every field.

Three things work the same on every chart over time:

- **A missing year is a gap.** Leave the point out. `src/charts/timeline.ts` keeps the year on the axis, breaks the line, and says "No figure" in the tooltip and the table. A count made every second year stays joined.
- **A partial year and a forecast are different.** `partial` on a point means the count is not complete: stripes or dashes. `forecast: { from: '2027', note: 'staff projections' }` on the chart means it has not happened: pale boxes or dots on a lighter band. Neither is ever the end point of a comparison.
- **Decimals are chosen once for the chart,** by `digits()` in `src/charts/base.ts`, so no value reads as zero and no two different values read the same. Do not round first.

| `kind` | Use it for | Extra fields |
|---|---|---|
| `bars` | Ranked amounts. Handles amounts below zero | `ref` (dashed line), `second` on a point (drawn in ink), `part_of` on a point (the name of a total, which is added up and drawn above its parts), `callouts` |
| `columns` | One amount per period. The scale goes away when every column has room for its own value | `partial` on a point, `forecast`, `callouts`, `ref` (a dashed line at an amount to hold the columns against) |
| `lines` | Up to four series over time, named on the lines | `lead` (the blue one), `plus` (signs, for changes), `forecast`, `callouts`. `highlight` on a point adds a dot with its value and year |
| `dots` | Every place on one scale | `size` (circle area), `named`, `second`, `ref`, `zero` |
| `steps` | How one number becomes another | A total comes first and last. Any piece can be blue, totals and losses too |
| `shares` | Parts of one whole | `marks` (amounts to hold the whole against, drawn over it to the same scale), `callouts` |
| `pace` | **The house chart.** Money over time against inflation and population growth | See below |
| `grew` | What grew, ranked, and whether each part beat inflation | Two series, then and now. `ref` is inflation with its label |
| `multiples` | Many places, one scale | `lead`, `compare` (one line in every panel). `highlight` on a point adds its value and year |
| `scatter` | Two measures for every place | `x` on each point, `x: { label, unit, log }` on the chart, `named` |
| `map` | Counties shaded by value. Labels are county names | `breaks` (worked out if left out), `named`, `highlight` |
| `versus` | Two places side by side | Two series with the same labels. `unit` on a point |

### Words on a chart

`callouts: [{ from, to, text }]` puts words over the years they are about. They come from the `@` lines in `page.md`. The first sentence is the headline. A wide chart shows all of the text. A phone shows the headline on the chart and the rest in a list right under it. `src/charts/callouts.ts` finds the room, and a headline that has none goes to the list, so words never cover a bar or make a chart tall. On `bars` and `shares` the words go under the name of the part.

Use only what the page has already established. If the page says the reason is not known, leave the chart without one, because words beside a jump read as its cause.

### Money over time

```ts
{ kind: 'pace', title, unit: 'usd', series: [{ name: 'Police spending', points }],
  prices: { name, points }, people: { name, points } }
```

Pass dollars as spent and the yearly price index and population. The chart works out the rest: the line for keeping up, the gap, the sentence, and the views after inflation and per person. Do not adjust anything first. Every period needs the same label in all the series. A year with no price or population figure gets no keep-up value, and a partial year is never the end point.

- `keep_up: ['incomes']` with `incomes` compares taxes with pay.
- `people_words: { one: 'student', many: 'enrollment' }` is for schools.
- `verb: 'billed'` changes "spent" to "billed", "collected" or "paid" everywhere on the chart.
- `look: 'columns'` draws columns. `result: { title, unit, series, source_ids }` adds a second panel, with its own scale, for what the money bought.
- The reader's choice of dollars applies to every such chart and is kept in their browser.

The arithmetic is in `src/charts/pace-math.ts`. Made-up numbers for the gallery are in `src/samples.ts`. Never import that file from a public page.

`countyMap()` and `moneyBar()` are in `src/charts` too. The home page shows both. All of them are functions from data to an HTML string and run in the browser as well as the build. To redraw one, set `plot.innerHTML = chartHtml(chart)`. The hover, tap and arrow keys keep working. For a new plot, add `data-chart` and call `wireCharts()`.

`combo()` in `src/scripts/combo.ts` runs every box that finds names. `find()` handles misspellings. `src/scripts/home.ts` is a working example of a blank that redraws a chart. Write words into a page with `say()` from `src/scripts/dom.ts`.

## Long answers

`AnswerPage` turns a page into a stack of small answers when a heading in `body` has its own `answer`. Optional fields in the answer file:

```jsonc
"body": [
  { "heading": "Is that a lot?", "answer": "Yes. It is {gap} more than inflation explains.", "key": "gap", "contents": "Is it a lot?" },
  { "text": "..." }, { "chart": "over_time" }, { "place": "mine" }
],
"places": { "mine": { ...PlaceBlock } },
"how_we_know": ["..."],
"not_found": ["..."]
```

A text can have `notes: [{ at, text }]`, from the `^` lines in `page.md`. On a wide screen a note sits beside its paragraph, or under the chart when the paragraph has one next to it. On a phone a small mark opens it at the foot of the screen. That is the browser's own popover, so it needs no script. An item in `outside` with a `section` is listed in that section, behind "Documents behind this part". Two or more paragraphs in a row that open with a date and a colon become a list of dates.

Text can link to another page of the site with `[the words](/answers/slug)`. Only addresses on this site work. Pages elsewhere go in `outside`.

## Changing what the site does with an answer

`src/answers.ts` holds the site's choices. Nothing in it is a number.

- `GROUPS` puts each answer under what people wonder about, in reading order. Long answers come first by themselves. An answer that is not listed goes under the group for its topic.
- `key` names the blue figures. Each must be in the answer's opening words. Leave it out to use the first figure.
- `quick` is the answer in a few words, for the front page and the index. It must say nothing the page does not. "No." and other short openings are added from the answer itself.
- `bar` is what the bar across the page stands for. `charts` changes how a chart is drawn, by its id.

## Stories

`/stories/<slug>` tells an answer in slides. The words are in `pipeline/answers/<slug>/story.md`, and [stories.md](../docs/public-money/stories.md) says how to write one.

- `src/stories/draw.ts` draws each kind of slide at rest, on a sheet 1080 by 1920. `board.ts` sets the type and stops the build when words don't fit.
- `src/scripts/story.ts` plays them. A block marked `lands` starts where the block named in `From:` was on the slide before.
- `scripts/story-video.mjs` films each story from its own page, one frame at a time, with agent-browser and ffmpeg. `src/stories/video.ts` names the video after what shapes it, so an old one is never offered. Run `npm run video` after a build.
- `src/scripts/keep.ts` is the button that downloads it. On an iPhone it opens the share sheet, because a plain download ends up in Files.
- `src/styles/player.css` sizes the slide to the screen. Bands of color run past the slide to the edges of any screen.

Without scripts, and on a phone held sideways, a story is a column of slides to scroll, with the video to download.

## Your place

A `PlaceBlock` (`src/lib/place.ts`) is a question with `{place}` in it, a chart, and one row for each place with its finished sentence. The page becomes `/data/your-place/<id>.json`, loaded when the block is near the screen. Blocks come from an answer's `data.py`. To use one elsewhere, render `<YourPlace block={block} />` and make sure `allBlocks()` in `src/places.ts` returns it, or its file will not exist.

`src/scripts/remember.ts` keeps one city, one county and one school district in the reader's browser, and which kind was picked last. Call `remember({ id, kind, county })` when someone picks a place, and `kindsOf(saved())` to open on the right one.

The town of Index is at `/places/town-of-index`, because a page called `index` would answer for the whole folder. `src/data.ts` renames it as the data is read.

## Sources

Every link to a source uses the address in `sources()` from `src/data.ts`. When the address in the data opens a raw file or code, add the page for people to `READER_URL` there. `src/lib/source-words.ts` says what each source is and how far back it goes.

## Numbers

- Never type a number into a page. Use `load()` and the `display` strings in the data.
- For a number you work out, use `words()` ("$6.0 billion"), `short()` ("$6.0B") or `exact()` from `src/lib/format.ts`. They follow the pipeline's rounding.
- An answer with no entry in `src/answers.ts` still works: its first figure is blue and it has no bar.
- Years such as 2025-26 and amounts such as $6.0 billion never break across lines. `src/middleware.ts` does that for every page.

## Rules of the design

1. Blue is only ever the answer. It is never a link, a button or decoration. One blue mark per chart, or the few that add up to the answer.
2. A second place in a comparison is drawn in ink, not in a new color. Everything else is the quiet green.
3. Questions are in regular weight and answers in heavy weight. This goes for section headings too.
4. The width of the page is the money. The bar's caption says what the width is and what is blue.
5. Bars, columns and lines include zero. Dots can start higher. Never two scales on one chart.
6. Partial means striped or dashed. A forecast is pale or dotted on a lighter band. Missing means a gap that nothing crosses. The chart says so in words.
7. Every chart has its source, its table, and what it leaves out, on the chart or on the page.
8. Square corners, no shadows, no cards. Use a 5px rule on top of a story, a 1px ink rule between the questions of a long answer, and a hairline between rows. The heavy rule there means a new part starts.
9. Nothing below 13px. Colors come from `tokens.css`, and both themes meet WCAG AA.
10. Charts respond to the box they are in, not the screen, so test them in a narrow column.
11. Say a thing once. No scale beside values that are written out, no key for lines that carry their names, no legend where a word fits on the color itself.
12. On a phone, story text and a chart's small print must never look alike. Story text is 19px. Small print is 14px and gray, and says only the note and one line that opens the sources and the numbers.
13. The front page leads with one question and its chart, and answers seven more in a line beside it. Below, no two rows in a line have the same shape.
