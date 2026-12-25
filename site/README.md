# civic.sh: the website

Static Astro site for every government in the United States. It reads what `./civic build` leaves in `../build`: `us.db` for the country, `cards/` for each place, and `site/` for Washington's answers. Every page is complete without JavaScript. Small scripts add search, exact values on charts, and copy buttons.

```sh
npm ci
npm run dev            # http://localhost:4321
npm run build          # gets the story videos, type check, then dist/
npm run serve          # dist/ as Cloudflare will serve it, on 4321
npm run check:data     # our number words match the engine's
npm run check:pace     # the keep-up arithmetic, the rules every chart shares, and that every mark is drawn to scale
npm run check:stories  # every slide of every story: words that fit, marks drawn to scale, blocks that carry over
npm run check:text     # every built page: broken links, unfilled figures, long dashes, bad data, one h1, under 150 KB
npm run check:openings # what the page of every place says first, its title and its description: each kind of mistake somebody once read there
npm run check:places   # opens 1,500 places at random and the hard cases, the way a visitor would. Needs npm run serve.
npm run check:layout   # overlaps, clipped words and sideways scroll at five widths. Needs agent-browser and npm run serve.
npm run check:clash    # whether a style of the country's pages lands on one of Washington's older pages. Needs agent-browser and npm run serve.
npm run check:pickers  # every blank in a question: opens, picks, types and leaves. Needs agent-browser and npm run serve.
npm run check:paths    # what people come to do: find a town, copy the words, change states, report a number. Needs agent-browser and npm run serve.
DESIGN=1 npm run build:fast   # also makes /design (every component) and /design-deep (a long answer)
```

`DIST` points `serve`, `check:text` and `check:layout` at another folder. `SITE_DATA`, `US_DB` and `CIVIC_PLACES` point the build at other data. Two builds in this folder at the same time break each other, so copy the folder first.

If a file in `build/site` is missing, run `./civic build wa` from the repo root. The site's name, address, navigation and the address of the code are in `site.config.ts` and nowhere else.

The build stops with a list of what to fix when `src/answers.ts` names a figure, chart or answer that is gone, and when a source has no description in `src/lib/source-words.ts`.

## The country

**Every light is a place to look up.** A place is on when it has at least one loaded record of its own. National figures never turn a light on. In words people see, a city, county or school district is never "a government".

**A page leads with the place's news, not with a count of ourselves.** First the news and one picture, then the twelve records, then who added them, then the rest. No page asks a person to check anything.

| | |
|---|---|
| Night page | A place with nothing of its own. The body has the class `night` |
| Day page | A place with records |
| Lamp yellow (`--lamp`) | A light that is on, a record that is here, or the one button that adds a record. Nothing else is this color |
| The twelve records | `twelve.ts`. One that is here is lit and holds its number. A missing one opens in place: what it would answer, where it usually is, the line that asks for exactly that one, and a box for a link |

**Which pages are built and which are drawn on request**

| Address | Made by |
|---|---|
| `/` `/us` `/tribes` `/build` `/send` `/records/…` `/about` `/accuracy` `/ask` | Built |
| `/<state>`, all 56 | `src/pages/[state].astro`, built |
| `/wa/…` | Built. Cities, counties, schools and districts have pages of their own, with the twelve in `Squares.astro` |
| A place with its own folder in `places/` | `src/pages/[state]/[...place].astro`, built |
| A source, at the address of its folder | `src/pages/[...source].astro`, and `src/pages/wa/[...source].astro` for Washington |
| `/address` | Built, with a form that works without a script. The Worker takes what it posts and fills `/_who`, with `overSlots()` from `src/country/`. So `npm run serve` shows the form and can't answer it |
| `/who/<town>` | The Worker fills `/_who` |
| Every other place, about 90,000 | The Worker fills `/_place` when somebody opens it, with `view()` and `slots()` from `src/country/` |

`npm run serve` does what the Worker does, through `scripts/place.mjs`.

**In `src/country/`**

| File | |
|---|---|
| `db.ts` | Reads `us.db` while building. Not for the Worker |
| `map.ts` `geo.ts` | Draw the points of the country and one upright map per state. While fewer than ten are on in a state, each is drawn large and named. A district without an address is put near a town of its county |
| `near.ts` | What the pages of a state's places need beside the database: the map, where the lights stop at a state line, how places compare, the state's best files, who added what, and three examples. Written to `/near/<state>.json` |
| `news.ts` | For a place with a folder of its own: the `headline` of its record, the figure or vote it is about, one picture, and the page it is printed on |
| `votes.ts` | Who voted how, read out of an entry's words, and the grid every vote record has |
| `twelve.ts` | The twelve records, and the people behind them. Runs in both |
| `credits.ts` `reads.ts` | Who added and who read each record, from `added_by` and from the `ledger` branch. Set `CIVIC_LEDGER` to its folder |
| `wanted.ts` | What is needed most, from `build/site/wanted/` |
| `view.ts` | Everything one page needs. Runs in the build and in the Worker |
| `slots.ts` | The parts of a place's page as HTML. Runs in both |
| `numbers.ts` | A place's own numbers, from its facts: which come first, what each is held against, and what a resident would tell a neighbor. Runs in both |
| `coming.ts` | What a page says while a record is on its way, for each step in `/live.json`. `npm run check:coming` opens a page at every step |
| `state-lines.ts` | The questions a state's page opens with, from the national answers |
| `sharepic.ts` `draw.ts` | The share picture of any place, painted without a browser. `/card/<id>.png` in the Worker, `npm run serve` and the build. `letters.json` holds the shapes of the letters, and `scripts/letters.mjs` makes it |
| `over.ts` `typed.ts` | Everybody who decides something at an address: the shape and its HTML, and whether what somebody typed is an address. Run in both |
| `lit.ts` | The second line over the map, worked out from what is on |
| `where.ts` | The trail in the header, worked out from the address |
| `sources.ts` | Reads the folders in `places/` for source pages |

`slots.ts`, `view.ts`, `numbers.ts`, `sharepic.ts` and `draw.ts` must never import Node, Astro or a database.

**Things that must stay true**

- "The lights stop at the river" is only said when they do: a lit place within 25 miles across the line, and none on this side within 60.
- A record that is here never shows the question of a missing one.
- A place that isn't on the registry's map gets no pin. A special district's point sits somewhere in its county, and the home page says so.
- Style names in `country.css` are global, and Washington's older pages use short names too. `npm run check:clash` asks a browser whether any of them lands on an older page.
- A street address is never in a link, a page's address, `localStorage` or a request to anything but `/address`. The list shows it only behind a tap, because people send pictures of their screen.
- Astro ignores `set:html` inside a spread. Write it out.

`src/lib/pictures.ts` draws the pictures people see when an address is pasted into a message, and the map at the top of the repository's README. `npm run readme-map` puts that one in `docs/map.png` after a build.

## Add a page

```astro
---
import Page from '../layouts/Page.astro';
import QA from '../components/QA.astro';
import Chart from '../components/Chart.astro';
import { load } from '../data.ts';
const place = load<Place>('places/spokane.json');
---
<Page title="Spokane" path="/wa/spokane" description="One sentence with a number." bar={bar}>
  <div class="wrap"><QA as="h1" size="big" question="What does Spokane spend?" answer={[{ text: money, n: true }, { text: ' in 2024.' }]} /></div>
  <div class="wrap stories">
    <article class="story s7">…</article>
    <article class="story s5">…</article>
  </div>
</Page>
```

Use one `h1`. Links have no `.html` and no slash at the end. Search and the sitemap pick pages up by themselves. An address is the place's id from the registry. The header works out its own trail from it.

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

A chart is data: `{ kind, title, unit, series: [{ name, points: [{ label, value }] }], source_ids, note }`. This is the shape in `engine/answers.py`. Points can also have `highlight`, `partial`, `note`, `link`, `sub` and `more` (extra tooltip lines). `src/charts/types.ts` lists every field.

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
| `strands` | Every state over time, a few picked out, and the reader's own | `picked` (one to three names, blue), `place` on each series (`oh`), `note` on a last point that should be doubted. The reader changes their state above the chart |
| `dotmap` | One dot for each place in the country, in two colors | `dots` by state (`[latitude, longitude, 0 or 1]`), `sides` (0 is the first, and blue), one point for each state with its share. `at` on the rows of the place block puts a ring on the town a reader picks |
| `tally` | One mark for each thing counted, two counts side by side | Two series with the same labels, whole numbers. The first part is blue |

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

Text can link to another page of the site with `[the words](/wa/answers/slug)`. Only addresses on this site work. Pages elsewhere go in `outside`.

## Changing what the site does with an answer

`src/answers.ts` holds the site's choices. Nothing in it is a number.

- `GROUPS` puts each answer under what people wonder about, in reading order. Long answers come first by themselves. An answer that is not listed goes under the group for its topic.
- `key` names the blue figures. Each must be in the answer's opening words. Leave it out to use the first figure.
- `quick` is the answer in a few words, for the front page and the index. It must say nothing the page does not. "No." and other short openings are added from the answer itself.
- `bar` is what the bar across the page stands for. `charts` changes how a chart is drawn, by its id.

## Stories

`/stories/<slug>` tells an answer in slides. The words are in `places/wa/stories/<slug>/story.md`, and [docs/stories.md](../docs/stories.md) says how to write one.

- `src/stories/draw.ts` draws each kind of slide at rest, on a sheet 1080 by 1920. `board.ts` sets the type and stops the build when words don't fit.
- `src/scripts/story.ts` plays them. A block marked `lands` starts where the block named in `From:` was on the slide before.
- `scripts/story-video.mjs` films each story from its own page, one frame at a time, with agent-browser and ffmpeg. `src/stories/video.ts` names the video after what shapes it, so an old one is never offered. Run `npm run video` after a build.
- **The videos are not in Git.** They are on the GitHub release tagged `videos`, and `npm run build` downloads the ones it needs. If one isn't there, the build says so and the story goes out without it. When a story, or anything that shapes the film, changes, a maintainer films it and uploads it:

  ```sh
  npm run build:fast && npm run video      # needs agent-browser and ffmpeg. Prints the file's name
  gh release upload videos public/video/<name>
  ```

- `src/scripts/keep.ts` is the button that downloads it. On an iPhone it opens the share sheet, because a plain download ends up in Files.
- `src/styles/player.css` sizes the slide to the screen. Bands of color run past the slide to the edges of any screen.

Without scripts, and on a phone held sideways, a story is a column of slides to scroll, with the video to download.

## Your place

A `PlaceBlock` (`src/lib/place.ts`) is a question with `{place}` in it, a chart, and one row for each place with its finished sentence. The page becomes `/data/your-place/<id>.json`, loaded when the block is near the screen. Blocks come from an answer's `data.py`. To use one elsewhere, render `<YourPlace block={block} />` and make sure `allBlocks()` in `src/places.ts` returns it, or its file will not exist.

`src/scripts/remember.ts` keeps one city, one county and one school district in the reader's browser, and which kind was picked last. Call `remember({ id, kind, county })` when someone picks a place, and `kindsOf(saved())` to open on the right one.

The town of Index is at `/wa/index`, and its schools at `/wa/schools/index`. A file called `index.html` answers for its whole folder on most hosts, so the Worker and `scripts/serve.mjs` look for it by name.

## Sources

Every link to a source uses the address in `sources()` from `src/data.ts`. When the address in the data opens a raw file or code, add the page for people to `READER_URL` there. `src/lib/source-words.ts` says what each source is and how far back it goes.

## Numbers

- Never type a number into a page. Use `load()` and the `display` strings in the data.
- For a number you work out, use `words()` ("$6.0 billion"), `short()` ("$6.0B") or `exact()` from `src/lib/format.ts`. They follow the engine's rounding.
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
