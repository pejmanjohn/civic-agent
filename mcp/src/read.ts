import { z } from "zod";
import type { Databases } from "./data";
import { minute, today } from "./live";
import { matches, typed } from "./numbers";
import { published } from "./wanted";

/** For each source, the numbers its author found on a page: [as printed, what it is multiplied by]. */
type Readable = Record<string, Record<string, [number, number]>>;
const source = /^(?:[a-z]{2}|tribes)(?:\/[a-z0-9-]+){1,3}$/;
const form = z.strictObject({
  source: z.string().regex(source),
  figure: z.string().min(1).max(400),
  answer: z.string().trim().min(1).max(60),
});
// 12.3 times 1000 is 12300 and a hair.
const full = ([printed, times]: [number, number]) => String(Number((printed * times).toPrecision(15)));
const ours = async (env: Databases, id: string) =>
  (await published<Readable>(env.ASSETS, "/readable/" + id.split("/")[0] + ".json", {}))[id];
const no = (error: string, status = 400) =>
  Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });

export async function read(request: Request, env: Databases, ctx: ExecutionContext, address: string) {
  const url = new URL(request.url);
  if (request.method === "GET") return counts(url, env, ctx);
  if (request.method !== "POST") return new Response(null, { status: 405, headers: { Allow: "GET, POST" } });
  if (request.headers.get("origin") !== url.origin) return no("Send this from a page of civic.sh.", 403);
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json")
    return no("Send JSON.", 415);
  if (Number(request.headers.get("content-length") ?? Infinity) > 2000) return no("Too long.", 413);
  const sent = form.safeParse(await request.json().catch(() => undefined));
  if (!sent.success) return no("Give source, figure and answer.");
  const { source: id, figure, answer } = sent.data;
  const known = (await ours(env, id)) ?? {};
  const number = Object.hasOwn(known, figure) ? known[figure] : undefined;
  if (!number) return no("This isn’t a number we publish with its page.", 404);
  const said = typed(answer);
  if (!said) return no("Type the number as it is printed.");
  if (!said.sure) return no("Type the whole number, as it is printed.");
  if (!(await env.READINGS.limit({ key: address })).success)
    return no("That is a lot of numbers in one minute. Try again soon.", 429);
  const same = matches(said, number);
  const kept = same ? full(number) : String(said.value);
  const [, total] = await env.LIVE.batch<{ times: number }>([
    env.LIVE.prepare(
      "INSERT INTO readings VALUES(?,?,?,?,1) ON CONFLICT(source,figure,day,answer) DO UPDATE SET times=times+1",
    ).bind(id, figure, today(), kept),
    env.LIVE.prepare("SELECT sum(times) times FROM readings WHERE source=? AND figure=? AND answer=?").bind(
      id,
      figure,
      kept,
    ),
  ]);
  return Response.json(same ? { same, times: total.results[0].times } : { same }, {
    headers: { "Cache-Control": "no-store" },
  });
}

type Reading = { source: string; figure: string; answer: string; times: number; days: number };
/** How often each number of a source was read, and what two days of readers agree on that isn't ours. */
async function counts(url: URL, env: Databases, ctx: ExecutionContext) {
  const id = url.searchParams.get("source");
  if (id === null && !url.searchParams.has("differ")) return no("Give source, or differ=1.");
  if (id !== null && !source.test(id)) return no("Give the address of a source, such as id/boise/budget.");
  const said = await minute(ctx, "read/" + (id ?? "differ"), async () => {
    const { results } = await env.LIVE.prepare(
      "SELECT source,figure,answer,sum(times) times,count(DISTINCT nullif(day,'')) days FROM readings WHERE ?1 IS NULL OR source=?1 GROUP BY source,figure,answer" +
        (id === null ? " HAVING days>1 ORDER BY times DESC LIMIT 500" : ""),
    )
      .bind(id)
      .all<Reading>();
    if (id !== null) {
      const known = (await ours(env, id)) ?? {};
      const figures: Record<string, { same: number; different: number }> = {};
      for (const r of results) {
        if (!Object.hasOwn(known, r.figure)) continue;
        const f = (figures[r.figure] ??= { same: 0, different: 0 });
        f[r.answer === full(known[r.figure]) ? "same" : "different"] += r.times;
      }
      return { source: id, figures };
    }
    const differ = await Promise.all(
      results.map(async (r) => {
        const number = (await ours(env, r.source))?.[r.figure];
        return number && full(number) !== r.answer ? [{ ...r, ours: full(number) }] : [];
      }),
    );
    return { differ: differ.flat() };
  });
  return Response.json(said, { headers: { "Cache-Control": "public, max-age=60" } });
}
