# civic.sh MCP server

The Worker serves the built website and a public, read-only MCP endpoint at `/mcp`. Both use the same Washington public finance snapshot. There is no API key. The public address is `https://civic.sh/mcp`. The display name and base URL live in [src/config.ts](src/config.ts). Links in results always point to civic.sh, including during local development.

## Run locally

Use Node.js 24 and Python 3.11 or newer. Run these commands from `mcp/`. The lockfile pins the Cloudflare CLI and Vite plugin. Local development needs no Cloudflare login.

```sh
npm ci
npm run load
npm run dev
```

Open <http://127.0.0.1:8797/>. The MCP endpoint is `http://127.0.0.1:8797/mcp`. Connect an MCP client to that URL. An ordinary browser GET returns 405.

- Build the database, checked answers and site data first. The loader reads the actual payee paths in `../build/site/payments` and checks each payee against the publishing policy. A missing privacy label or unpublished name stops the import. For an isolated synthetic dataset, use `npm run fixture`.
- After answer edits alone, stop the local server and run `npm run load:answers`. It rebuilds the answers, checks their calculations and replaces only the answer catalogue in each local database. For changed figures, use the full load.
- Stop the dev server before loading. Both commands replace the local D1 tables. If a load stops partway through, repeat it before starting the Worker.
- [Vite](vite.config.ts) serves `../site/dist` when it contains an index page. Otherwise it uses [a local placeholder](placeholder/index.html). Restart after building the site. [Route rules](src/routes.ts) link each figure to its place, school, district, state, vendor or source page.
- `npm run dev` uses `cf dev` on loopback. `npm run build` runs `cf build` and writes local output under `.cloudflare/output/`. Neither publishes anything.

## Connect a client

Use `https://civic.sh/mcp`. For a local server, use `http://127.0.0.1:8797/mcp` from a client on the same machine. Hosted services cannot reach that one. Workspace policies may restrict custom connectors.

- **[Claude](https://support.claude.com/en/articles/11175166-getting-started-with-custom-connectors-using-remote-mcp)**. Open Connectors, select **+ Add** and **Add custom connector**, enter the name and HTTPS URL, then add it without authentication. An organization owner may need to add the web connector in Organization settings first.
- **[ChatGPT](https://developers.openai.com/apps-sdk/deploy/connect-chatgpt/)**. Open [Plugins](https://chatgpt.com/plugins), select **+** and **Add custom MCP server**. Enter a name and description, set Connection to the public URL and choose no authentication. Review the warning and select **Create as a plugin**. Check that all seven tools appear.
- **[Claude Code](https://code.claude.com/docs/en/mcp)**. Run the command below and check the connection with `/mcp`.

```sh
claude mcp add --transport http public-money https://civic.sh/mcp
```

The [Cloudflare stateless handler](https://developers.cloudflare.com/agents/model-context-protocol/apis/handler-api/) creates a fresh SDK v2 server per request. [MCP 2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http) clients use `server/discover` without a session. The same endpoint accepts legacy initialization for previous clients.

## Ask about the data

Start with `find_data` and the input `{"query":"Spokane police 2024"}`. Check `coverage` and `unmatched` before using the suggested `next` tool name and arguments. The synthetic fixture uses different labels and IDs. Local governments report filed actual spending here. The snapshot has no local budgets.

[OpenAI's retrieval interface](https://developers.openai.com/api/docs/mcp/) uses `search` and `fetch` for deep research and company knowledge. Both `find_data` and `search` put a matching checked answer first. Search for “state budget shortfall forecast” and pass the returned answer ID to `fetch`. Its `text` contains JSON with figures, sources, limitations, notes that belong to one sentence of the page, and outside links. A long answer has `body_ids` in place of its text, and may have `outside_ids` in place of its outside links and `notes_ids` in place of its notes. Pass each id to `fetch`, in order, and join the lists. The `input_key` field explains how to read the compact references to measures and periods. For checkbook calculations, use the payment column and integer fiscal year in `query`.

The site and loader share [one vendor rule](../pipeline/privacy.py). Only identifiable organizations are searchable. All other recipients share the label `Name withheld (may be a person)` in both vendor fields. That row combines many recipients. Do not report it as one vendor. A missing name gives no information about whether someone was paid.

For the official filings, call `get_figures` with the following input.

```json
{
  "government_id": "city:spokane",
  "measure_id": "sao_spending",
  "category": "Police and sheriff",
  "period_type": "calendar_year",
  "period": "2024",
  "per": "resident"
}
```

An empty or omitted category selects the total. Include `period_type` when a label could refer to two kinds of year. Resident counts use April 1 within each fiscal or school year and the matching calendar year for tax and calendar data. Student counts must match the exact period. Missing, ambiguous, flagged or incomplete counts cannot supply a denominator.

For `compare`, pass 2 to 8 keys under `items` and set `per` once at the top level. Comparisons require the same measure, basis, category, period type and coverage. Matching national and Washington FBI estimates and NAEP results are the only cross-measure pairs. Keep crime systems, household and person exits, and Census and modeled incomes separate. Review notes on changes in reporting. Some years cannot be compared.

Set `inflation` to a target period such as `"FY2026"` on `get_figures`, `compare` or `rank`. Use `true` for the latest available index on a single period or the ending period of a comparison. The [price calculations](../pipeline/prices.py) use US CPI-U, with calendar prices for tax years and the average of both fiscal years for a biennium. FY2026 and 2025-26 use provisional matched months. A missing index stops the calculation.

Lookups and comparisons keep the filed value and return `adjusted_value` and, when requested, `adjusted_usd_per`. For annual dollar totals, `keep_up:true` also gives the amount at target prices and population. For example, to compare state spending per person in FY2026 dollars, pass this to `compare`.

```json
{"items":[{"government_id":"wa","measure_id":"governmental_spending","period":"FY2014"},{"government_id":"wa","measure_id":"governmental_spending","period":"FY2026"}],"inflation":true,"per":"resident"}
```

For ranks, `value` and `previous` use the selected dollars. With `since` and `keep_up:true`, rank city or county totals by how far they came above or below the amount needed to match both inflation and population growth. Omit `per` in this mode.

Use `rank` to sort one kind of government by a reported amount or change. For example, this ranks city library spending per resident for cities with at least 10,000 residents.

```json
{"kind":"city","measure_id":"sao_spending","category":"Libraries","period":"2024","per":"resident","min_population":10000,"limit":10}
```

Choose `city`, `county`, `school` or `special`. For special districts, supply one `district_type` from `governments.detail`, such as `Port/Airport District`. Schools support `min_enrollment` and `per:"student"`. Use `county` to narrow the group. Use `order:"bottom"` for the smallest values and `limit` for up to 50 places.

Supply `since` for an earlier period of the same type. The score is the ending value minus the earlier value. Set `change:"percent"` for percentage change over a positive baseline. Each period uses its own denominator. Minimum counts apply to the ending period. The result includes shared source information, links in row order, a count of missing figures and other exclusions, and warnings about reporting breaks, utilities and services delivered by other districts. A place without a figure is missing from the ranking even if its actual spending was zero.

Use `query` for custom aggregates such as the highest state payments to vendors in a fiscal year.

```json
{"sql":"SELECT vendor, sum(amount) AS dollars FROM payments WHERE fiscal_year=2025 GROUP BY vendor ORDER BY dollars DESC LIMIT 10"}
```

The resource `data://wa/dictionary` lists tables and columns. The `pages` array follows the same order as the result rows. The query tool reports warnings, D1 rows read, and the basis and status of the input figures before grouping, output limits and any outer CTE filter. Use `compare` for checked comparisons.

- For figure totals, use `category=''`. For the breakdown use `category<>''`. Exclude `likely_error=1` from rankings and trends. Read `notes` by government, measure, category and period.
- Filter `figures` by an exact `government_id`, `period` or `measure_id`. Add `measure_id` to a period or government to keep the input within 7,000 rows. For example, use `WHERE period='2024' AND measure_id='sao_spending' AND category='' AND likely_error=0`. Use simple AND conditions. Plain `SELECT * FROM figures` and `SELECT value FROM figures` sample the first 101 input rows.
- For payment trends, sum `amount` for dollars and `payments` for transaction counts. Use `payments_by_year`, `payments_by_agency` or `payments_by_category`. For vendor rankings, use `SELECT vendor,amount FROM vendor_totals ORDER BY amount DESC LIMIT 10`, or `SELECT vendor,amount FROM payments_by_vendor WHERE fiscal_year=2025 ORDER BY amount DESC LIMIT 10`. The server also recognizes common equivalent GROUP BY queries.
- Filter `payments_by_vendor`, `vendor_totals` or raw `payments` by a grouped `vendor` or selective `vendor LIKE '%SKANSKA%'`. LIKE needs a three-character fragment matching at most 2,000 candidate names. The whole pattern can match up to 64 grouped names. Raw payments also accept exact `agency` or quoted `agency_code` with optional integer `fiscal_year`. A year alone is too large. Keep raw inputs within 16,000 rows. Each row groups transactions. `raw_vendor` gives the filed name. See `vendor_groups` or query `vendor_aliases` for the reviewed spellings. Payments include transfers and intermediaries. They do not identify contracts.

Use one SQLite SELECT with single-quoted values. Aliases can omit AS. GROUP BY and ORDER BY accept column positions. Use multiple nonrecursive CTEs, derived tables in FROM, independent IN subqueries, CASE, round, coalesce or up to three independent windows. Keep filters inside the SELECT that reads each base table. If a filter finds no rows, look for suggested values in `warnings`.

```sql
SELECT g.name, round(f.value/p.value,2) per_resident
FROM figures f JOIN figures p ON f.government_id=p.government_id AND f.period=p.period
JOIN governments g ON g.id=f.government_id
WHERE f.measure_id='sao_spending' AND f.category='Libraries' AND f.period='2024'
  AND p.measure_id='population' AND p.category='' AND p.value>0 AND g.kind='city'
  AND f.likely_error=0 AND p.likely_error=0
ORDER BY 2 DESC LIMIT 10
```

Join dimensions by ID and figures on government and period with one measure and category per side. For comparisons across years, fix both periods explicitly. The planner validates each join key and compiles subqueries into independent scopes. It rejects correlated subqueries, cross joins, nested windows, recursive or compound selects, comments, writes, pragmas and arbitrary functions.

## Check the Worker

```sh
npm run check
npm test
npm run build
```

The test runner loads an isolated fixture under `.local/test-state` and starts `cf dev` on free loopback ports. It verifies both SDK generations, the seven tools and throttling. With the real snapshot loaded and the regular dev server running, run each of these checks in a separate minute. They share the local client's limits.

| Command | Check |
| --- | --- |
| `npm run test:real` | Source values and five timed client calls per example |
| `npm run test:answers` | Check every finished question against the loaded search and fetch results |
| `npm run test:everyday` | Ask questions the way people do and check which page comes first |
| `npm run test:expanded` | Check comparison refusals, national pairs and unrounded calculations against Python |
| `npm run test:questions` | Ten questions through the MCP SDK with checked follow-up calls |
| `npm run test:links -- /path/to/build` | Verify every distinct local page against its built HTML, payee search strings and the 404 response. Start the server with `SITE_DIR=/path/to/build npm run dev`. |
| `npm run test:regression` | Payment grouping, SQL warnings, comparison notes and school figures |
| `npm run test:rank` | Five rankings checked against SQLite, reporting breaks, likely errors and a vendor spelling hint |
| `npm run test:analysis` | [40 fixed questions and SQL statements](test/analysis.tsv) checked against the pipeline database. Waits across quota windows. |
| `npm run test:search` | 44 fixed questions and their first follow-up calls |
| `npm run test:search -- --holdout` | 20 separate questions reserved for final scoring |
| `npm run test:search -- --topics` | 30 new questions with checked follow-ups. Add `--holdout` for the 15 reserved questions. |
| `npm run test:cost` | Five rounds against the real endpoint, checked against SQLite. Waits between rounds to respect the limit. |
| `npm run test:largest` | Largest eligible vendor by input size, with concurrent figure lookups |
| `npm run test:largest -- --windows` | Two window calculations over the same vendor, with concurrent figure lookups |
| `npm run test:largest -- --subtotals` | Two window sums followed by grouping, with concurrent figure lookups |

The Worker accepts one JSON-RPC object up to 16 KiB per POST at `/mcp` or `/mcp/`. Hosted clients may omit Origin. The Worker also accepts the site origin and exactly `https://claude.ai` and `https://chatgpt.com`. The providers' public documentation does not guarantee an Origin value. The Worker sends no wildcard CORS headers and does not use Origin to assign quotas.

Cloudflare rate limit bindings count requests per IPv4 address or IPv6 /64 per minute per location. The limits are 120 requests, 30 combined rank and query calls and 6 large SQL calls. The [documented Anthropic connector networks](https://platform.claude.com/docs/en/api/ip-addresses), `160.79.104.0/21` and `153.61.216.0/21`, share higher limits of 240, 60 and 8 respectively per address. Only Cloudflare's edge-set client IP qualifies. Forwarded headers and client names do not qualify. Worker subrequests do not receive the higher limit.

Large SQL calls use more than three base reads or a combined input above one small allowance (300 figure rows, 600 raw payment rows or 500 vendor candidates, prorated). The loader records indexed slice sizes so the Worker can refuse oversized reads before sorting or grouping. Windows and extra joins reduce the available budget on large payments. SQL and rankings use a separate D1 binding so their queue cannot block lookups. Rate limits are approximate and local to a Cloudflare location. They are not a global spending cap. The [paid D1 read price](https://developers.cloudflare.com/d1/platform/pricing/) after the monthly allowance is $0.001 per million rows. Multiply rows read per call by calls per minute and 60, then divide by one billion for marginal dollars per hour.

SQL input is limited to 2,400 characters, 240 tokens, 24 opening parentheses, 30 commas and 10 levels of nesting. One statement can have six SELECT scopes and seven base reads, including at most four figures reads and one raw payments read. Results stop at 100 rows or 12,000 bytes including row links. The overall tool text limit is 20,000 bytes before MCP framing. A four-second response timeout cannot cancel a D1 statement. CPU time is separately capped in [cloudflare.config.ts](cloudflare.config.ts).

## Load a snapshot

[The loader](scripts/load.mjs) streams inserts of at most 80,000 bytes into two local Miniflare databases. It builds the search catalogue, slice counts, filing flags and payment summaries from the snapshot. The [reviewed names](../pipeline/sources/state_payments/vendor_aliases.json) match the pipeline's annual vendor figures. The loader checks table counts, payment counts and total cents in both copies. It reports used bytes. Local SQLite files can retain free pages from earlier loads.

[Cloudflare's D1 limits](https://developers.cloudflare.com/d1/platform/limits/) are 100,000 bytes per SQL statement, 100 bound parameters per statement, 5 GB per import and 500 MB per free database or 10 GB per paid database. Check the resulting database size including indexes. `cf d1 raw --local` works for spot checks.

## Publish

Only a maintainer signed in to the project's Cloudflare account can publish. Merging a pull request does not publish anything.

The Worker is named `public-money`. It answers for `civic.sh` and no other hostname. Other sites, such as grads.civic.sh, run as separate Workers in the same zone. Do not add a wildcard route, change a setting for the whole zone, or send a security header with `includeSubDomains`.

**When only words, charts or code changed**, build the site and deploy. If an answer changed, load new data too, because the MCP server reads answers from the database.

```sh
python3 ../pipeline/check_privacy.py
(cd ../site && npm run build && npm run video)
npm run deploy -- --dry-run
npm run deploy
```

The name scan prints places and districts that look like names, and exits with an error when it finds any. Read each match before you go on.

**When only the words of an answer changed**, replace the answers in both live databases. Then build and deploy as above. Each replacement is one transaction and takes a few seconds. The loader checks first that the database holds the same figures.

```sh
npm run load -- --answers <id>
```

**When the data changed**, load two new databases first. The live ones keep serving until the deploy.

1. Create them. The loader accepts only names that start with `public-money-`.

   ```sh
   npx cf d1 create --name public-money-lookups-2027-01-15 --primary-location-hint wnam
   npx cf d1 create --name public-money-queries-2027-01-15 --primary-location-hint wnam
   ```

2. Load both at once, each with its own id. The loader uses the CLI's sign-in and needs no separate token. It refuses a database that holds anything else, continues where it stopped if you run it again, and finishes by checking every count and the total payment dollars.

   ```sh
   npm run load -- --remote <id>
   ```

3. Put both ids in [cloudflare.config.ts](cloudflare.config.ts), then build and deploy as above. Keep the previous pair until the new one has been checked. To go back, restore the old ids and deploy again.
