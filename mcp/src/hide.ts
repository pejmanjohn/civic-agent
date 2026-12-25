import { minute } from "./live.ts";
import type { Databases } from "./data.ts";

/** Lines the owner took off: {"wi/milwaukee/laws": ["item-500394"]}. */
export type Hidden = Record<string, string[]>;
/** What stands in a hidden line's place. The next publish writes the same words into the tables. No straight quote, because
    this also lands inside attributes and strings. */
export const NOT_SHOWN = "A line that isn’t shown";

const KEEP = 60_000;
const SOURCE = /^[a-z]{2}(?:\/[a-z0-9-]+){1,3}$/;
/** A title is found again by its beginning, because many pages cut a long one. This many letters have to be there. */
const SURE = 24;
/** What may stand between two words, also after a program escaped it: a space, “, &amp;, &#39;, \" or \u2019. */
const BETWEEN = String.raw`(?:&(?:[a-z]{2,8}|#x?[0-9a-f]{1,6});|\\+u[0-9a-f]{4}|\\+n|[^\p{L}\p{N}&]|&){1,8}?`;

const word = /[\p{L}\p{N}]+/gu;
const plain = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Finds one title in a page, a table or an answer. Nothing when it has no words. */
export function finder(title: string): string | undefined {
  const words = title.match(word) ?? [];
  let length = 0;
  const sure = words.findIndex((w) => (length += w.length + 1) > SURE) + 1 || words.length;
  if (!words.length) return;
  const rest = words
    .slice(sure)
    .reduceRight((after, w) => `(?:${BETWEEN}${plain(w)}${after})?`, "");
  return `(?<![\\p{L}\\p{N}])${words.slice(0, sure).map(plain).join(BETWEEN)}${rest}`;
}

/** The words of these lines, as the site has them now. After the next publish there are none left to find. A text that many
    lines share, such as "The council voted 3 times.", names nobody and stays. */
async function wordsOf(env: Databases, hidden: Hidden) {
  const found = await Promise.all(
    Object.entries(hidden).map(async ([source, ids]) => {
      const db = env[`DB_${source.slice(0, 2)}`];
      if (!db) return [];
      const { results } = await db
        .prepare(
          `SELECT title,CASE WHEN length(text)>40 AND (SELECT count(*) FROM entries o WHERE o.source_id=e.source_id AND o.text=e.text)=1 THEN text END own
          FROM entries e WHERE source_id=? AND id IN (SELECT value FROM json_each(?))`,
        )
        .bind(source, JSON.stringify(ids))
        .all<{ title: string; own: string | null }>();
      return results.flatMap((r) => [r.title, r.own ?? ""]);
    }),
  );
  return found.flat().filter((t) => t && t.replace("'", "’") !== NOT_SHOWN);
}

/** Two places say what is hidden: the owner's word on "Today", which a workflow writes to live.json, and one line in the
    database `civic-live`, which works at once. Every visit to the map brings a copy of the first one here, so no page waits for GitHub. */
async function said(env: Databases): Promise<Hidden> {
  const [rows, written] = await env.LIVE.batch<{ source: string; line: string; json: string | null }>([
    env.LIVE.prepare("SELECT source,line FROM hidden LIMIT 500"),
    env.LIVE.prepare("SELECT json_extract(json,'$.hidden') json FROM kept WHERE name='live'"),
  ]);
  const all: Hidden = JSON.parse(written.results[0]?.json ?? "{}");
  for (const { source, line } of rows.results)
    if (SOURCE.test(source)) all[source] = [...new Set([...(all[source] ?? []), line])];
  return all;
}

let kept: { at: number; pattern?: RegExp } | undefined;
let asking: Promise<void> | undefined;
const look = (env: Databases, ctx: ExecutionContext) =>
  (asking ??= minute(ctx, "hidden", () => said(env))
    .then((hidden) => wordsOf(env, hidden))
    .then((list) => {
      const found = list.flatMap((t) => finder(t) ?? []);
      kept = { at: Date.now(), pattern: found.length ? new RegExp(found.join("|"), "giu") : undefined };
    })
    .catch((error) => {
      // What was hidden stays hidden, and we ask again soon.
      console.error("hidden", error instanceof Error ? error.message : "");
      kept = { at: Date.now() - KEEP + 10_000, pattern: kept?.pattern };
    })
    .finally(() => {
      asking = undefined;
    }));
/** Looks once a minute in each of our computers, behind an answer that goes out. Only the first one, and one after a long
    rest, waits for it. */
async function pattern(env: Databases, ctx: ExecutionContext) {
  const age = kept ? Date.now() - kept.at : Infinity;
  if (age > 5 * KEEP) await look(env, ctx);
  else if (age > KEEP) ctx.waitUntil(look(env, ctx));
  return kept?.pattern;
}

const TEXT = /^(?:text\/|application\/(?:json|ld\+json|xml|rss\+xml|atom\+xml|javascript)|image\/svg)/i;

/** Every answer leaves through here, so a line that is hidden is gone from pages, tables, the MCP and the question box in
    the same minute. With nothing hidden it costs nothing. */
export async function without(
  request: Request,
  env: Databases,
  ctx: ExecutionContext,
  answer: (request: Request) => Promise<Response>,
): Promise<Response> {
  const hide = await pattern(env, ctx);
  if (!hide) return answer(request);
  // A browser that has the old page must not be told that it is still the same one.
  const asked = new Request(request);
  asked.headers.delete("If-None-Match");
  asked.headers.delete("If-Modified-Since");
  const response = await answer(asked);
  if (!response.body || !TEXT.test(response.headers.get("Content-Type") ?? "")) return response;
  const before = await response.text();
  const after = before.replace(hide, NOT_SHOWN);
  const headers = new Headers(response.headers);
  if (after !== before) {
    headers.set("Cache-Control", "no-store");
    for (const name of ["ETag", "Last-Modified", "Content-Length"]) headers.delete(name);
  }
  return new Response(after, { status: response.status, statusText: response.statusText, headers });
}
