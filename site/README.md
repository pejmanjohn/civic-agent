# civic.sh: the website

Static Astro site for every government in the United States. It reads what `./civic build` leaves in `../build`: `us.db` for the country, `cards/` for each place, and `site/` for Washington's answers. Every page is complete without JavaScript. Small scripts add search, exact values on charts, and copy buttons.

```sh
npm ci
npm run dev            # http://localhost:4321
npm run build          # gets the story videos, type check, then dist/
npm run serve          # dist/ as Cloudflare will serve it, on 4321
npm run check:data     # our number words match the engine's
npm run check:pace     # the keep-up arithmetic, the rules every chart shares, and that every mark is drawn to scale
npm run check:answer   # the end of an answer on a phone: how we know, a number and its source, sending. Needs agent-browser and npm run serve.
npm run check:stories  # every slide of every story: words that fit, marks drawn to scale, blocks that carry over
npm run check:council  # a council's first lines on every kind of day, and that every sentence its program wrote is understood
npm run check:text     # every built page: broken links, unfilled figures, long dashes, bad data, one h1, under 150 KB
npm run check:bills    # types two tax bills into three pages and stops when a number leaves the browser. Needs a build and Chrome.
npm run check:receipts # who gets the property tax, in ten towns of every state: the box, the page and an agent have to say the same. Needs a build, no browser.
npm run check:openings # what the page of every place says first, its title and its description: each kind of mistake somebody once read there
npm run check:kinds    # every kind of sentence on the pages and in the answers, about 3,800. Stops when there is one that nobody has read yet
npm run check:box      # once a number to call has stood on a page, no later message takes it away. In Chrome, on three pages. Needs a build.
npm run check:places   # opens 1,500 places at random and the hard cases, the way a visitor would. Needs npm run serve.
npm run check:layout   # overlaps, clipped words and sideways scroll at five widths. Needs agent-browser and npm run serve.
npm run check:clash    # whether a style of the country's pages lands on one of Washington's older pages. Needs agent-browser and npm run serve.
npm run check:pickers  # every blank in a question: opens, picks, types and leaves. Needs agent-browser and npm run serve.
npm run check:map      # presses the map with a thumb, a mouse and the keyboard: into a state, one step closer, a town, and Back. Needs a build and Chrome.
npm run check:aim      # presses beside the 60 best known towns of every state, a finger's width off, and counts who finds theirs. Needs a build, no browser.
npm run check:paths    # what people come to do: find a town, copy the words, change states, ask, come back, report a number. Needs a build and Chrome.
DESIGN=1 npm run build:fast   # also makes /design (every component) and /design-deep (a long answer)
```

`DIST` points `serve`, `check:text` and `check:layout` at another folder. `SITE_DATA`, `US_DB` and `CIVIC_PLACES` point the build at other data. Two builds in this folder at the same time break each other, so copy the folder first.

If a file in `build/site` is missing, run `./civic build wa` from the repo root. The site's name, address, navigation and the address of the code are in `site.config.ts` and nowhere else.

The build stops with a list of what to fix when `src/answers.ts` names a figure, chart or answer that is gone, and when a source has no description in `src/lib/source-words.ts`.

## The country

**Every light is a place to look up.** A place is on when it has at least one loaded record of its own. National figures never turn a light on. In words people see, a city, county or school district is never "a government".

**A council that a program keeps up to date** has `adapter` in its `source.json`. Its place opens with the next meeting, then the newest split vote, the calendar, what else the council decided, and who is on it.

- The build writes full dates, which are right on any day. `src/scripts/council.ts` works out "tomorrow", what is next and what is over from today's date in the city. A meeting whose day has passed is never shown as next.
- A split vote has one mark for each member, from `votes.csv`: filled is yes, a ring is no, dotted is abstained or stepped aside, a dash is away. Each side is counted and named in words. Being away is never a no.
- "Turned down, 4 to 1" says what a yes was for. A new outcome in `engine/council.py` needs its words in `FOR`, in `council.ts`, and `npm run check:council` stops until it has them.

**A page leads with the place's news, not with a count of ourselves.** First the news and one picture, then the twelve records, then who added them, then the rest. No page asks a person to check anything.

| | |
|---|---|
| Night page | A place with nothing of its own. The body has the class `night` |
| Day page | A place with records |
| Lamp yellow (`--lamp`) | A light that is on, a record that is here, or the one button that adds a record. Nothing else is this color |
| The page of a place | One for all of them, in `PlacePage.astro`. The first screen has whose page it is, a question, its answer, one thing to hold it against, where it is from, and a button to send it. Then this week, three questions, who decides, and what isn't here yet with one line to paste |

**Which pages are built and which are drawn on request**

| Address | Made by |
|---|---|
| `/` `/us` `/tribes` `/build` `/send` `/records/…` `/about` `/accuracy` `/ask` | Built |
| `/<state>`, all 56 | `src/pages/[state].astro`, built |
| `/wa/…` | Built. Its cities, counties, schools and districts open like every other place, and everything else the state's records say is behind one line, in `DeepPlace.astro` |
| A place with its own folder in `places/` | `src/pages/[state]/[...place].astro`, built |
| An official document, at the address of its folder | `src/pages/[...source].astro`, and `src/pages/wa/[...source].astro` for Washington. Both turn what they read into one shape, `Doc` in `src/lib/document.ts`, and `components/country/Document.astro` draws it |
| `/address` | Built, with a form that works without a script. The Worker takes what it posts and fills `/_who`, with `overSlots()` from `src/country/`. So `npm run serve` shows the form and can't answer it |
| `/who/<town>` | The Worker fills `/_who` |
| Every other place, about 90,000 | The Worker fills `/_place` when somebody opens it, with `view()` and `slots()` from `src/country/` |

`npm run serve` does what the Worker does, through `scripts/place.mjs`.

**The map lets you in**

| Where | What a press does |
|---|---|
| The country, on the home page | A state fills the map, on the spot, in half a second. The address becomes `/#ca`, and Back leads out |
| A state, with a mouse | A name or a point opens that town, and pointing at one says its name. Any other press goes to the county under it (`/#tx/presidio-county`), and in a county with more than twelve towns a second press shows the nine nearest |
| A state, with a finger | A press right on a named point opens it, and so does one on a place that stands alone. Any other press shows what lies around it, across county lines (`/#in/gary`), because a finger means "around here" and people landed one county too far. A press on a name opens the town. A press between names goes closer again |
| The Northeast and the islands, under a thumb | They come closer first, with a name beside each state |

The same drawing stands on a state's page (`<StateMap id name />`) and on a county's page, which begins one step in.

- `src/country/closeup.ts` draws a state and names its places. `camera.ts` is the arithmetic of the flight. Both run in the build and in the browser, so neither may import Node or a database.
- `src/country/closer.ts` makes `/map/<state>.json`: counties, towns and nothing else, at most 45 KB on the wire. It is loaded when somebody points at a state or presses it. The flight begins without it.
- `src/country/aim.ts` decides what a press means, without a browser. `src/scripts/closeup.ts` does it. `src/scripts/home/map.ts` adds the country, `src/scripts/state-map.ts` the pages of states and counties, and `src/scripts/town-box.ts` the box that knows its state.
- The best known places come first: cities by size, and outside New England a township counts a tenth, or Indiana would show townships and leave out Gary.
- Townships of fewer than 25,000 people show one step closer. All at once they lay over Ohio like a carpet.
- Up to four large cities across the state line are landmarks: Washington, D.C. for Maryland, Chicago for Indiana. They are there to be read and are no links.
- All dots inside a state are alike. How much there is to read about a place shows on the country's map only.
- The line about each state comes from `worth()` in `src/components/home/opening.ts`. It has to be fair to the place it names.
- Without a script every state, county and name is a plain link.

**In `src/country/`**

| File | |
|---|---|
| `db.ts` | Reads `us.db` while building. Not for the Worker |
| `map.ts` `geo.ts` | Draw the points of the country and one upright map per state. While fewer than ten are on in a state, each is drawn large and named. A district without an address is put near a town of its county |
| `near.ts` | What the pages of a state's places need beside the database: the county each one is in, the schools that serve a town, how places compare, and who added what. Written to `/near/<state>.json` |
| `news.ts` | For a place with a folder of its own: the `headline` of its record, the figure or vote it is about, one picture, and the page it is printed on |
| `votes.ts` | Who voted how, read out of an entry's words, and the grid every vote record has |
| `council.ts` | A council from its three folders: meetings, votes and members, and the pictures and lines made of them. Not for the Worker |
| `council-words.ts` | The sentences about a council that depend on the day. Runs in the build and in the browser |
| `civic.ts` | Which subjects are background, such as rent, income and how many people there are. They never stand before something civic, on a page, in the box or in the MCP, unless somebody asks for them. `mcp/test/civic.test.mjs` holds that. Runs in both |
| `rows.ts` | The questions people ask about a place, each answered in a line, and the way to the page of its answer. Runs in both |
| `twelve.ts` | What isn't here yet, the one line that asks for it, and the people behind what is. Runs in both |
| `credits.ts` `reads.ts` | Who added and who read each record, from `added_by` and from the `ledger` branch. Set `CIVIC_LEDGER` to its folder |
| `wanted.ts` | What is needed most, from `build/site/wanted/` |
| `view.ts` | Everything one page needs. Runs in the build and in the Worker |
| `slots.ts` | The parts of a place's page as HTML. Runs in both |
| `receipt.ts` | The slip that opens the page of every city, town and county that has one printed from real figures: who gets the property tax. The numbers and words are finished by `engine/receipts.py`. Styles in `styles/receipt.css`. Runs in both |
| `numbers.ts` | A place's own numbers, from its facts: which one opens the page, and what it is held against. Runs in both |
| `coming.ts` | What a page says while a record is on its way, for each step in `/live.json`. `npm run check:coming` opens a page at every step |
| `state-lines.ts` | The questions a state's page opens with, from the national answers |
| `sharepic.ts` `draw.ts` | The share picture of any place, painted without a browser. `/card/<id>.png` in the Worker, `npm run serve` and the build. `letters.json` holds the shapes of the letters, and `scripts/letters.mjs` makes it |
| `over.ts` `typed.ts` | Everybody who decides something at an address: the shape and its HTML, and whether what somebody typed is an address. Run in both |
| `explore.ts` | The explorer: which numbers there are, who stands beside whom, the sentence of a view and its address. Runs in the build, in the Worker and in the browser. `src/scripts/explore.ts` draws it |
| `lit.ts` | The second line over the map, worked out from what is on |
| `where.ts` | The trail in the header, worked out from the address |
| `sources.ts` | Reads the folders in `places/` for source pages |

`slots.ts`, `view.ts`, `rows.ts`, `numbers.ts`, `sharepic.ts` and `draw.ts` must never import Node, Astro or a database.

**Things that must stay true**

- A page stays calm. `npm run check:calm` opens every kind of page on a phone in a real Chrome, about 50 in 20 seconds, and stops when one goes over its limits in `scripts/calm.json`. What is over today stands there under `still`, and may only go down: `npm run check:calm -- --lower`. A story carries `data-telling` on its telling, and only what stands before and after it is measured.
- The explorer under a town's street never says more than was counted. `npm run check:explore` says every view of every place in the country, about 1.6 million in a minute or two, reads each claim in it and holds it against the numbers, and the numbers against `/ask`. A claim that it doesn't know is wrong, so whoever writes a new kind of sentence teaches it that one, too. An amount through the years has the dollars that people really paid, and "less" only after "After inflation". `npm run check:beside` holds who stands beside whom, under which name and from whose count against the databases, in about 20 seconds. `npm run check:thumb` touches everything in it on a phone in a real Chrome. [docs/explorer.md](../docs/explorer.md) has its files and rules.
- On a wide screen the colors run to the edges and the words stay in a column in the middle. Everything keeps away from an edge by `--gut` in `tokens.css`, and by no other width. `npm run check:wide` looks at 24 pages at 1920, 2560 and 3440 wide.
- Somebody has read every kind of sentence. `npm run kinds` writes them to `build/kinds.txt`, once each with a real example, the new ones first: a number is #, a name is X. A word that is right for one kind of number can be false for another, and no other check sees that. Read each new one as somebody who lives there, fix what is false or odd, and then store the list with `npm run kinds -- --read`. It takes about a minute.
- A part of a place's page is there when a neighbor would want to know it. How we work, where numbers come from and what is missing is one line, or closed.
- Readers never see "record", "source", "lit" or "dim". They see what they can find out.
- **The slip comes first,** above the news, and its picture is the place's share picture. Blue on it is only what city hall got. A county's or a state's slip has its own name, divides $100, says whose number it is in the sentence people quote, and never says "your bill". **Never lead with a blank one:** none of five simulated readers would send it, and most would send one with their own town's or county's numbers. Who spends the money is folded away, because next to the first slip most took it for another bill.
- A place that isn't on the registry's map gets no pin. A special district's point sits somewhere in its county, and the home page says so.
- Style names in `country.css` are global, and Washington's older pages use short names too. `npm run check:clash` asks a browser whether any of them lands on an older page.
- A street address is never in a link, a page's address, `localStorage` or a request to anything but `/address`. The list shows it only behind a tap, because people send pictures of their screen.
- Astro ignores `set:html` inside a spread. Write it out.

`src/lib/pictures.ts` draws the pictures people see when an address is pasted into a message. The two pictures of the repository, `docs/map.png` and `docs/social.png`, come from `npm run readme-map`. It draws the home page's map out of a finished build. [docs/build.md](../docs/build.md#the-pictures-of-the-repository) says when to run it.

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
| `Page` (layouts) | Head, masthead, thin bar, footer. On an answer the bar stands under the answer instead | `title` `description` `path` `image` `imageAlt` `bar` `listed` `fix` |
| `QA` | Question in regular, answer in heavy, number in blue | `question` `answer` (text or `{text, n}[]`) `size` (`xl` `big` `l` `m` `s`) `as` `href` `stack` |
| `MoneyBar` | The bar as wide as the page. `Page` draws the thin one | `bar` `tall` `animate` |
| `Chart` | Any chart with its title, note, source line and table | `chart` `title` `leavesOut` `id` |
| `Story` | One answer in brief with a chart, linked to its page | `slug` `chart` `span` (5, 6, 7, 12) `size` `parts` (sections to name) |
| `Sections` | A few of the small questions inside a long answer, with links to them | `a` `names` (their `contents`) |
| `Correct` | "See something wrong?" with a form that knows the page. `Page` adds it above the footer. Pass `fix={false}` to `Page` and place it beside the sources when the page has a spot for it | `path` |
| `Blank` | A blank in a question that the reader can change | `id` `value` `label` |
| `council/Council` | The calendar, the votes and the members of a council. `only` shows one of them in full | `c` from `councilOf()` `only` `whole` |
| `Quote` | Words to paste, and a copy button | `text` `id` |
| `AskAI` | The dark band with questions and the connector address | `questions` `question` |
| `Related` | Three answers to read next | `answers` |
| `Prose` | A section of an answer: heading and paragraphs | `section` `size` `dek` |
| `AnswerPage` | A whole answer page, short or long | `a` `path` `listed` |
| `Fold` | A closed line that is part of the page, such as "How we know". Three on a page at most | `title` `held` (a few words on what is in it) `id` |
| `List` | A box that finds one, the first twelve rows, and one closed line with the rest. The box forgives spelling, and finds the small questions inside a long answer | `rows` `find` `things` `held` `show` `as` |
| `Document` (country) | The page of an official document | `doc` `image` |
| `AnswerEnd` | What stands after an answer's last sentence: send it, "How we know", three to read next | `a` `path` `parts` (the sections that list what is behind them) |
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
| `slip` | A property tax receipt, in the `your place` block of a page. `sub` on a point says who gets the line, `size` is its cents, and the highlighted one is city hall |  |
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

## Documents and lists

**A document's page shows that a number is in an official document, and what that document leaves out.** The document, who published it and "Open the original" come first. Then what it says: its `headline` with one picture, or its newest votes, or the answers that use it. Then what it leaves out, in three sentences, and a box to find a place in it. Everything else is in two closed lines: its figures, and "How it got here". To a reader a source and a record are both a **document**.

**A list opens with a box and twelve rows, the largest first or in the order to read them.** The rest is one closed line. Every row is in the page, so a search engine and a reader without a script get them all.

## Long answers

**An answer page tells its story, and little else.** The question, the answer with one number in blue, "Share this", then the first chart. The words come after the chart, and a paragraph that says "this chart" stays right under it (`pictureFirst` in `lib/layout.ts`). The telling is as long as it has to be, and is marked `data-telling`. After its last sentence there is at most one phone screen, `AnswerEnd`: send it, one closed line "How we know", and three questions to read next, each on one line. A question too long for a line gets a shorter one in `BRIEF` in `answers.ts`, and the build stops until it has one.

**Every number leads to where it came from in one tap.** Under each part, "Where this comes from" lists its documents, and the official numbers its text uses when no chart there names them. A link into a closed part opens it, and paper shows them all (`scripts/folds.ts`).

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

A text can have `notes: [{ at, text }]`, from the `^` lines in `page.md`. On a wide screen a note sits beside its paragraph, or under the chart when the paragraph has one next to it. On a phone a small mark opens it at the foot of the screen. That is the browser's own popover, so it needs no script. An item in `outside` with a `section` is listed in that section, behind "Where this comes from". Two or more paragraphs in a row that open with a date and a colon become a list of dates.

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
4. The bar is as wide as the page, and it is the money. Its caption says what the whole bar is and what is blue: "The whole bar is $40.7 billion". Never "the width of this page", which readers took for a riddle.
5. Bars, columns and lines include zero. Dots can start higher. Never two scales on one chart.
6. Partial means striped or dashed. A forecast is pale or dotted on a lighter band. Missing means a gap that nothing crosses. The chart says so in words.
7. Every chart has its source, its table, and what it leaves out, on the chart or on the page.
8. Square corners, no shadows, no cards. Use a 5px rule on top of a story, a 1px ink rule between the questions of a long answer, and a hairline between rows. The heavy rule there means a new part starts.
9. Nothing below 13px. Colors come from `tokens.css`, and both themes meet WCAG AA.
10. Charts respond to the box they are in, not the screen, so test them in a narrow column.
11. Say a thing once. No scale beside values that are written out, no key for lines that carry their names, no legend where a word fits on the color itself.
12. On a phone, story text and a chart's small print must never look alike. Story text is 19px. Small print is 14px and gray, and says only the note and one line that opens the sources and the numbers.
13. The front page leads with one question and its chart, and answers seven more in a line beside it. Below, no two rows in a line have the same shape.
