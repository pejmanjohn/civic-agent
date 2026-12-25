import type { Databases } from "./data.ts";
import { ago, enough, minute, today } from "./live.ts";
import { starting } from "./wanted.ts";

/* How many answers each record was cited in. The question isn't here, nor who asked. */

const cites = new RegExp(
  `https://civic\\.sh/((?:[a-z]{2}|tribes)(?:/[a-z0-9-]+){0,2}/(?:${[...starting, "payments", "about"].join("|")})(?:-[a-z0-9-]+)?)(?![a-z0-9/-])`,
  "g",
);
/** The records whose pages an answer names. */
export const cited = (text: string) => [...new Set([...text.matchAll(cites)].map((m) => m[1]))].slice(0, 40);

/** One more for each record in this answer. Nobody's answer waits for it. */
export async function serve(env: Databases, text: string) {
  const sources = cited(text);
  if (sources.length)
    await env.LIVE.prepare(
      "INSERT INTO served SELECT value,?1,1 FROM json_each(?2) WHERE true ON CONFLICT(source,day) DO UPDATE SET times=times+1",
    )
      .bind(today(), JSON.stringify(sources))
      .run()
      .catch(() => {});
}

/** The last 30 days, for the order in which published records are read again. */
export const used = (env: Databases, ctx: ExecutionContext) =>
  minute(ctx, "served", async () => {
    const { results } = await env.LIVE.prepare(
      "SELECT source,sum(times) times FROM served WHERE day>? GROUP BY source",
    )
      .bind(ago(30))
      .all<{ source: string; times: number }>();
    return Object.fromEntries(results.map((r) => [r.source, r.times]));
  }).catch((): Record<string, number> => ({}));

/** GET /served.json?month=2027-01, for the comment that somebody gets once a month on their own pull request. A small count is left out. */
export async function servedJson(request: Request, env: Databases) {
  const month = new URL(request.url).searchParams.get("month") ?? today().slice(0, 7);
  if (!/^\d{4}-(?:0[1-9]|1[0-2])$/.test(month))
    return Response.json({ error: "Give month as 2027-01." }, { status: 400 });
  const { results } = await env.LIVE.prepare(
    "SELECT source,sum(times) times FROM served WHERE day LIKE ?||'-%' GROUP BY source HAVING sum(times)>=? ORDER BY times DESC,source",
  )
    .bind(month, enough)
    .all<{ source: string; times: number }>();
  return Response.json(
    { month, served: Object.fromEntries(results.map((r) => [r.source, r.times])) },
    { headers: { "Cache-Control": "public, max-age=3600" } },
  );
}
/** Long enough to count the whole month before this one. */
export const oldServed = (db: D1Database) => db.prepare("DELETE FROM served WHERE day<?").bind(ago(65));
