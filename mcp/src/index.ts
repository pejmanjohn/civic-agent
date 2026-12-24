import { McpServer, type CallToolResult } from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";
import type { InferEnv } from "cf/config";
import type config from "../cloudflare.config";
import { displayName, publicBase } from "./config";
import { UserError, compare, comparison, getFigures, lookup } from "./figures";
import { findData, search } from "./search";
import { dictionary, query, queryInput } from "./sql";
import { clientLimit } from "./limits";
import { rank, ranking } from "./rank";
import { documentInput, documentOutput, listOutput, searchFigures, fetchFigure } from "./citations";

type Env = InferEnv<typeof config.worker>;

async function run(work: () => Promise<unknown>, structured = false): Promise<CallToolResult> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new UserError("Query timed out. Filter by period, government, vendor or agency.")),
        4000,
      );
    });
    const value = await Promise.race([work(), timeout]);
    const text = JSON.stringify(value);
    if (new TextEncoder().encode(text).length > 20000)
      throw new UserError("Result too large. Request fewer items or columns.");
    return {
      content: [{ type: "text", text }],
      ...(structured ? { structuredContent: value as Record<string, unknown> } : {}),
    };
  } catch (error) {
    const text =
      error instanceof UserError
        ? error.message
        : "Data unavailable. Try a narrower request or try again later.";
    return { isError: true, content: [{ type: "text", text }] };
  } finally {
    clearTimeout(timer);
  }
}

function server(env: Env, key: string, connector: boolean) {
  const mcp = new McpServer(
    { name: displayName, version: "1.2.0", websiteUrl: publicBase },
    {
      instructions:
        "Start with find_data and the whole question. When an answer matches, fetch its id for the checked explanation, sources, limitations and exact measure periods. Cite its page. Otherwise use next, check unmatched words and consult notes. Use compare for named places, rank for comparable groups and query for custom SQL. Keep filed spending, payments, levies, forecasts and budgets separate.",
    },
  );
  const annotations = {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  };
  mcp.registerTool(
    "find_data",
    {
      title: "Find Washington finance data",
      description:
        "Start with the whole question. Check answer first and fetch its id for sources and caveats. Also find exact government, measure, category and period keys or state vendors and agencies.",
      annotations,
      inputSchema: search,
    },
    ({ query }) => run(() => findData(env.DB, query)),
  );
  mcp.registerTool(
    "get_figures",
    {
      title: "Look up a reported figure",
      description:
        "Look up one exact figure with definition, source and omissions. Set per to resident or student. Set inflation to a period such as FY2026 for adjusted_value and adjusted_usd_per. Set keep_up for the total at target prices and population.",
      annotations,
      inputSchema: lookup,
    },
    (input) => run(() => getFigures(env.DB, input)),
  );
  mcp.registerTool(
    "compare",
    {
      title: "Compare reported figures",
      description:
        "Compare 2 to 8 matching figures. For real dollars set inflation:true. For real spending per person also set per:'resident'. Read adjusted_usd_per. Set keep_up for totals at ending prices and population. Read warnings.",
      annotations,
      inputSchema: comparison,
    },
    (input) => run(() => compare(env.DB, input)),
  );
  mcp.registerTool(
    "rank",
    {
      title: "Rank comparable governments",
      description:
        "Rank cities, counties, schools or one special district type for one reported period. Optional per resident or student, prior period (since), county and minimum ending count. Excludes filing errors and reports missing places and breaks.",
      annotations,
      inputSchema: ranking,
    },
    (input) => run(() => rank(env.ANALYTICS, input, connector ? env.CONNECTOR_QUERIES : env.QUERIES, key)),
  );
  mcp.registerTool(
    "query",
    {
      title: "Query Washington public money",
      description:
        "One SQLite SELECT, up to 100 rows. Supports CTEs, FROM and IN subqueries, CASE, windows and keyed joins. Bound each figures read by government_id or measure_id and period (7,000 combined). Join figures on government_id and period with fixed measures and categories. Use category='' for totals and likely_error=0 for rankings. Use payments_by_agency or payments_by_category across years. Rank vendor_totals or one fiscal_year of payments_by_vendor by amount DESC. Raw payments require vendor equality, selective vendor LIKE or agency/agency_code and optional fiscal_year (16,000 maximum). Tables " +
        JSON.stringify(dictionary),
      annotations,
      inputSchema: queryInput,
    },
    ({ sql }) =>
      run(() =>
        query(
          env.ANALYTICS,
          sql,
          connector ? env.CONNECTOR_QUERIES : env.QUERIES,
          connector ? env.CONNECTOR_LARGE : env.LARGE,
          key,
        ),
      ),
  );
  mcp.registerTool(
    "search",
    {
      title: "Search answers and figure citations",
      description:
        "Find checked answers and individual reported figures for fetch. For vendor discovery use find_data.",
      annotations,
      inputSchema: search,
      outputSchema: listOutput,
    },
    ({ query }) => run(() => searchFigures(env.DB, query), true),
  );
  mcp.registerTool(
    "fetch",
    {
      title: "Fetch an answer or figure",
      description:
        "Retrieve an answer with sources and caveats, or a figure. Pass the exact id from search or find_data.answer.id. A long answer returns body_ids, outside_ids or notes_ids instead of body, outside or notes. Fetch each in order for the full text, the outside sources and the side notes.",
      annotations,
      inputSchema: documentInput,
      outputSchema: documentOutput,
    },
    ({ id }) => run(() => fetchFigure(env.DB, id), true),
  );
  const uri = "data://wa/dictionary";
  mcp.registerResource(
    "Data dictionary",
    uri,
    { mimeType: "application/json", description: "Tables, columns, units and period conventions." },
    async () => ({
      contents: [
        {
          uri,
          mimeType: "application/json",
          text: JSON.stringify({
            tables: dictionary,
            figures:
              "Empty category is the total. USD values are dollars. Join figures.measure_id to measures.id and measures.source_id to sources.id.",
            periods:
              "Calendar and tax years use YYYY, fiscal years FYyyyy, school years and biennia YYYY-YY. Payments use integer fiscal_year.",
            coverage:
              "Partial figures stop at data_through. Consult sources.leaves_out. A missing row is unknown.",
            payments:
              "Sum amount for dollars and payments for transaction counts. The withheld label combines many recipients and can appear on multiple rows. Both vendor and raw_vendor omit private names.",
          }),
        },
      ],
    }),
  );
  return mcp;
}

const publicHost = new URL(publicBase).hostname;
const allowed = [publicHost, "localhost", "127.0.0.1"];
const connectorOrigins = ["https://claude.ai", "https://chatgpt.com"];

async function handle(request: Request, env: Env, ctx: ExecutionContext) {
  const url = new URL(request.url);
  if (url.protocol === "http:" && url.hostname === publicHost) {
    url.protocol = "https:";
    return Response.redirect(url.href, 308);
  }
  if (!["/mcp", "/mcp/"].includes(url.pathname)) return env.ASSETS.fetch(request);
  const { key, connector } = clientLimit(request.headers);
  if (!(await (connector ? env.CONNECTOR_REQUESTS : env.REQUESTS).limit({ key })).success)
    return new Response("Too many requests", { status: 429, headers: { "Retry-After": "60" } });
  const browser = request.headers.get("origin");
  if (
    browser !== null &&
    !connectorOrigins.includes(browser) &&
    (browser !== url.origin || !allowed.includes(url.hostname))
  )
    return new Response("Forbidden origin", { status: 403 });
  if (request.method !== "POST") return new Response(null, { status: 405, headers: { Allow: "POST" } });
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json")
    return new Response(null, { status: 415 });
  if (!request.body) return new Response(null, { status: 400 });
  const reader = request.body.getReader();
  const body = new Uint8Array(16384);
  let length = 0;
  for (;;) {
    const chunk = await reader.read();
    if (chunk.done) break;
    if (length + chunk.value.length > body.length) {
      await reader.cancel();
      return new Response(null, { status: 413 });
    }
    body.set(chunk.value, length);
    length += chunk.value.length;
  }
  const decoded = new TextDecoder().decode(body.subarray(0, length)).trimStart();
  if (!decoded.startsWith("{")) return new Response("Send one JSON-RPC object per POST.", { status: 400 });
  url.pathname = "/mcp";
  const incoming = new Request(url, {
    method: "POST",
    headers: request.headers,
    body: body.subarray(0, length),
  });
  const handler = createMcpHandler(() => server(env, key, connector), {
    allowedHostnames: allowed,
    allowedOriginHostnames: [...allowed, ...connectorOrigins.map((x) => new URL(x).hostname)],
    corsOptions: false,
    legacy: "stateless",
    responseMode: "auto",
    onerror: () => {},
  });
  const response = await handler(incoming, env, ctx);
  if (response.status >= 500) return new Response("Request failed", { status: 500 });
  const headers = new Headers(response.headers);
  headers.set("Cache-Control", "no-store");
  headers.set("X-Content-Type-Options", "nosniff");
  return new Response(response.body, { status: response.status, headers });
}

export default {
  async fetch(request, env, ctx) {
    try {
      return await handle(request, env, ctx);
    } catch {
      return new Response("Request failed", { status: 500 });
    }
  },
} satisfies ExportedHandler<Env>;
