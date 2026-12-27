import { z } from "zod";
import type { Databases, Lost } from "./data.ts";
import { fingerprint, given, oldLinks } from "./links.ts";
import { oldServed } from "./served.ts";
import { forget } from "./tried.ts";

/** Something is held for 90 minutes from when work begins. Until then it is only held for 15, because anybody can open
    /next, and a crawler or a joker shouldn't keep a record from the person who would add it. */
export const held = 90 * 60_000;
export const waits = 15 * 60_000;
/** `holds.at` is when a hold ends, less 90 minutes. One that nobody has begun is written this much back. */
export const early = held - waits;
const day = 24 * 60 * 60_000;
/** Fewer than this many people asking is never shown. */
export const enough = 5;
export const today = (at = Date.now()) => new Date(at).toISOString().slice(0, 10);
/** 2026-12-26T00:32:00Z */
export const stamp = (at = Date.now()) => new Date(at).toISOString().slice(0, 19) + "Z";
export const ago = (days: number) => today(Date.now() - days * day);

const words = z.string().max(400);
const count = z.number().nonnegative().catch(0);
const at = z.number().nullish().catch(null);
const id = z.string().regex(/^(?:[a-z]{2}|tribes)(?:\/[a-z0-9-]+){1,3}$/);
/** The GitHub name of somebody who let it be shown. */
const by = z
  .string()
  .regex(/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/)
  .nullish()
  .catch(null);
const some = <T extends z.ZodType>(item: T) =>
  z
    .array(z.unknown())
    .catch([])
    .transform((list) =>
      list.flatMap((x) => {
        const said = item.safeParse(x);
        return said.success ? [said.data as z.infer<T>] : [];
      }),
    );
/** The workflow's file. A line that isn't in this shape is left out, and the rest still counts. */
const shape = z.object({
  at: words,
  counts: z.object({
    lit: count,
    states: count,
    sources: count,
    people: count,
    sent_7d: count,
    merged_7d: count,
    hours_to_merge: z.number().nullable().catch(null),
  }),
  now: some(
    z.object({
      id,
      place: words,
      name: words,
      record: words,
      step: z.enum(["sent", "checked", "ready"]),
      since: words,
      lat: at,
      lon: at,
      pull: z.number().int().positive(),
      by,
      /** The line of registry/wanted it came from, when its folder has another name. */
      wanted: id.optional().catch(undefined),
    }),
  ),
  new: some(z.looseObject({ id, name: words, wanted: id.optional().catch(undefined) })),
  fixed: some(z.looseObject({ id, name: words })),
  /** Lines of registry/wanted that somebody made better lately. They aren't among the new records, or the file that a line
      leads to would look as if it were in. */
  rows: some(z.object({ id, merged: words })),
  readers_wanted: count,
  /** Lines the owner took off the site. A source and the ids in it. See hide.ts. */
  hidden: z.record(id, z.array(z.string().max(120)).max(200)).catch({}).optional(),
  /** What our program said of the websites that people sent. `website` is empty when it couldn't tell whose it is. Then only `print` says which one it was, because a stranger chose the name. */
  websites: some(
    z.object({
      place: id.or(z.string().regex(/^[a-z]{2}$/)),
      print: z.string().regex(/^[0-9a-f]{16}$/),
      website: z.union([z.literal(""), z.string().regex(/^https?:\/\/[a-z0-9.-]{4,120}\/$/)]),
      at: words,
    }),
  ),
  /** Pages that people pointed to with the form on GitHub. `needs` is on one that waits, because we don't know whose website it is on. Never the address, because a stranger typed it. */
  links: some(z.object({ place: z.string().max(120), record: z.string().regex(/^[a-z]{2,20}$/), since: words, by, needs: z.literal("website").optional() })),
  /** Pages on a strange website that the front page of the town's own links to, by their fingerprint. Then /send takes them. */
  pages_proven: some(z.string().regex(/^[0-9a-f]{16}$/)),
  /** The other pages that waited at /send, by their fingerprint: how often our program looked at the town's own front page, and when last. */
  pages_tried: z.record(z.string().regex(/^[0-9a-f]{16}$/), z.tuple([z.number().int().nonnegative(), words])).catch({}),
  /** Places with an address that leads nowhere by now, or to a stranger. */
  websites_lost: some(z.string().max(120)),
  /** Which address that is, by its fingerprint. An older workflow writes none. One odd line, and it is as if there were none, so that nothing lost is ever shown. */
  websites_lost_prints: z.array(z.string().regex(/^[0-9a-f]{16}$/)).optional().catch(undefined),
  /** Places whose website the owner holds back, whoever said that it is theirs. */
  websites_held: some(z.string().max(120)),
});
export type Written = z.infer<typeof shape> & {
  /** Nobody can say which websites are lost: there was never a file, or it came without that list. */
  lost_unknown?: true;
};
export type Now = Omit<Written["now"][number], "step" | "pull" | "wanted"> & {
  step: "held" | Written["now"][number]["step"];
  pull: number | null;
};

const nothing: Written = {
  at: "",
  counts: { lit: 0, states: 0, sources: 0, people: 0, sent_7d: 0, merged_7d: 0, hours_to_merge: null },
  now: [],
  new: [],
  fixed: [],
  websites: [],
  links: [],
  pages_proven: [],
  pages_tried: {},
  websites_lost: [],
  websites_held: [],
  rows: [],
  readers_wanted: 0,
};

async function kept(env: Databases) {
  const row = await env.LIVE.prepare("SELECT json FROM kept WHERE name='live'").first<{ json: string }>();
  // One that an older Worker kept doesn't have everything.
  const said = row && (JSON.parse(row.json) as Partial<Written>);
  return said ? { ...nothing, ...said, ...(!said.websites_lost && { lost_unknown: true as const }) } : nothing;
}

/** What the workflow wrote, or the last good copy when GitHub is silent, or an empty one when there has never been any. */
async function fromWorkflow(env: Databases): Promise<Written> {
  if (env.LIVE_FILE)
    try {
      const response = await fetch(env.LIVE_FILE, {
        headers: { "User-Agent": "civic-data-client/1.0" },
        signal: AbortSignal.timeout(2500),
      });
      if (response.ok) {
        const written = (await response.json()) as { websites_lost?: unknown };
        const said: Written = {
          ...shape.parse(written),
          ...(!Array.isArray(written.websites_lost) && { lost_unknown: true as const }),
        };
        // People who asked for credit are named in the file, and never in our database. And what spoke for a page yesterday can be taken back by now,
        // so when GitHub is silent no page is proven.
        const nameless = <T,>(list: T[]) => list.map((n) => ({ ...n, by: null }));
        const copy = { ...said, now: nameless(said.now), new: nameless(said.new), links: nameless(said.links), pages_proven: [] };
        await env.LIVE.prepare(
          "INSERT INTO kept VALUES('live',?1,?2) ON CONFLICT(name) DO UPDATE SET json=?1,at=?2 WHERE kept.at<?2",
        )
          .bind(JSON.stringify(copy), said.at)
          .run()
          .catch(() => {});
        return said;
      }
    } catch {
      // The copy we kept is the answer.
    }
  return kept(env).catch(() => nothing);
}

/** Keeps one answer for a minute in this location. The key is an address that nobody can ask for. */
export async function minute<T>(ctx: ExecutionContext, name: string, make: () => Promise<T>): Promise<T> {
  const key = new Request("https://civic.sh/_kept/" + name);
  const before = await caches.default.match(key);
  if (before) return before.json<T>();
  const made = await make();
  ctx.waitUntil(
    caches.default.put(key, Response.json(made, { headers: { "Cache-Control": "public, max-age=60" } })),
  );
  return made;
}
export const file = (env: Databases, ctx: ExecutionContext) => minute(ctx, "file", () => fromWorkflow(env));

/** Which places have the lost address in our own database. The list on GitHub gets the right one weeks before a publish brings it here, so the address decides, and not that
    list. Without fingerprints only the place is known, and that has to do. The same when the database doesn't answer. */
export function lostOf(env: Databases, said: Written): Lost {
  const places = new Set(said.websites_lost), prints = said.websites_lost_prints, asked = new Map<string, Promise<boolean>>();
  const same = async (id: string, website: string) => prints!.includes(await fingerprint(id, website, ""));
  const looked = (id: string) =>
    env.DB_us.prepare("SELECT website FROM places WHERE id=?").bind(id).first<{ website: string }>().then((row) => same(id, row?.website ?? "")).catch(() => true);
  return {
    has(id, website) {
      if (!prints || !places.has(id)) return places.has(id);
      if (website !== undefined) return same(id, website);
      if (!asked.has(id)) asked.set(id, looked(id));
      return asked.get(id)!;
    },
  };
}

/** Places whose website somebody else has by now. When that can't be known, every place counts as one, so that no website is
    named by mistake. A server without a workflow to ask, as on a laptop, has none. */
export async function lostWebsites(env: Databases, ctx: ExecutionContext): Promise<Lost> {
  const said = await file(env, ctx).catch(() => undefined);
  if (env.LIVE_FILE && (!said || said.lost_unknown || !said.at)) return { has: () => true, unknown: true };
  return lostOf(env, said ?? nothing);
}

export type Asked = { id: string; place: string; name: string; record: string; times: number };
/** What enough people looked for in the last 30 days and didn't find. Counting reads every row of those days, and every page of a
    place asks for this. So somebody counts once an hour for everybody, and not once a minute in each location. */
export const asked = (env: Databases, ctx: ExecutionContext) =>
  minute(ctx, "asked", async (): Promise<Asked[]> => {
    const before = await env.LIVE.prepare("SELECT json FROM kept WHERE name='asked' AND at>?")
      .bind(stamp(Date.now() - 3600_000))
      .first<{ json: string }>();
    if (before) return JSON.parse(before.json) as Asked[];
    const made = await addUp(env);
    await env.LIVE.prepare("INSERT INTO kept VALUES('asked',?1,?2) ON CONFLICT(name) DO UPDATE SET json=?1,at=?2")
      .bind(JSON.stringify(made), stamp(Date.now()))
      .run();
    return made;
  }).catch((): Asked[] => []);
async function addUp(env: Databases): Promise<Asked[]> {
    const { results } = await env.LIVE.prepare(
      "SELECT place,record,sum(times) times FROM asked WHERE day>? GROUP BY place,record HAVING sum(times)>=? ORDER BY times DESC,place,record LIMIT 200",
    )
      .bind(ago(30), enough)
      .all<{ place: string; record: string; times: number }>();
    const where = await spots(
      env.DB_us,
      results.map((r) => r.place),
    );
    return results.flatMap((r) => {
      const spot = where.get(r.place);
      return spot
        ? [
            {
              id: r.place + "/" + r.record,
              place: r.place,
              name: spot.name,
              record: r.record,
              times: r.times,
            },
          ]
        : [];
    });
}

/** Names and points come from our own list of governments. */
async function spots(db: D1Database, ids: string[]) {
  const { results } = ids.length
    ? await db
        .prepare(
          `SELECT p.id,p.lat,p.lon,CASE WHEN p.kind IN ('state','country','tribe') THEN p.name ELSE p.name||', '||s.name END name
          FROM places p LEFT JOIN places s ON s.id=p.state WHERE p.id IN (SELECT value FROM json_each(?))`,
        )
        .bind(JSON.stringify([...new Set(ids)]))
        .all<{ id: string; name: string; lat: number | null; lon: number | null }>()
    : { results: [] };
  return new Map(results.map((r) => [r.id, r]));
}

const parent = (id: string) => id.slice(0, id.lastIndexOf("/"));
const recordOf = (id: string) => id.slice(id.lastIndexOf("/") + 1).split("-")[0];
/** The open pull request for the same thing. A state can have two files for one record, so there the folder has to match, or
    say which line of the list it came from. */
export const sent = <T extends { id: string; place: string; record: string; wanted?: string }>(
  now: T[],
  { id }: { id: string },
) =>
  now.find(
    (n) =>
      n.id === id || n.wanted === id || (n.place.includes("/") && n.place === parent(id) && n.record === recordOf(id)),
  );

/** What somebody began went in after they began it. The hold runs its 90 minutes, and nobody is adding it any more. */
export const wentIn = (added: Written["new"], hold: { id: string; at: number }) =>
  added.some((n) => {
    const merged = (n.steps as { merged?: string | null } | undefined)?.merged;
    return (n.id === hold.id || n.wanted === hold.id) && !!merged && Date.parse(merged) >= hold.at;
  });

async function join(env: Databases, ctx: ExecutionContext) {
  const [said, wanted, rows] = await Promise.all([
    file(env, ctx),
    asked(env, ctx),
    env.LIVE.batch<{ id: string; at: number; times: number }>([
      env.LIVE.prepare(
        // Opening an address isn't work. Only what somebody has begun shows on the map.
        "SELECT h.id,min(b.at) at FROM holds h JOIN begun b ON b.token=h.token WHERE h.at>? GROUP BY h.id ORDER BY at DESC LIMIT 200",
      ).bind(Date.now() - held),
      env.LIVE.prepare("SELECT coalesce(sum(times),0) times FROM started WHERE day>?").bind(ago(7)),
    ]).catch(() => undefined),
  ]);
  // Somebody reading a record isn't adding it.
  const taken = (rows?.[0].results ?? []).filter(
    (h) => !h.id.includes(":") && !sent(said.now, h) && !wentIn(said.new, h),
  );
  const where = await spots(
    env.DB_us,
    taken.map((h) => parent(h.id)),
  );
  const now: Now[] = taken.flatMap((h) => {
    const spot = where.get(parent(h.id));
    return spot
      ? [
          {
            id: h.id,
            place: spot.id,
            name: spot.name,
            record: recordOf(h.id),
            step: "held" as const,
            since: stamp(h.at),
            lat: spot.lat,
            lon: spot.lon,
            pull: null,
          },
        ]
      : [];
  });
  return {
    at: stamp(),
    counts: { ...said.counts, started_7d: rows?.[1].results[0].times ?? 0 },
    now: [...said.now, ...now],
    new: said.new,
    fixed: said.fixed,
    readers_wanted: said.readers_wanted,
    asked: wanted,
  };
}

/** With `?place=`, also what people gave for that one place. It is a few rows by their key, so every page can ask. */
export async function liveJson(env: Databases, ctx: ExecutionContext, place: string) {
  const everybody = await minute(ctx, "live", () => join(env, ctx));
  if (!/^(?:[a-z]{2}|tribes)(?:\/[a-z0-9-]+){0,2}$/.test(place))
    return Response.json(everybody, { headers: { "Cache-Control": "public, max-age=60", "Access-Control-Allow-Origin": "*" } });
  return Response.json(
    {
      ...everybody,
      given: await given(env, ctx, place).catch(() => []),
      ...((await lostOf(env, await file(env, ctx)).has(place)) && { website_lost: true }),
    },
    { headers: { "Cache-Control": "public, max-age=15", "Access-Control-Allow-Origin": "*" } },
  );
}

export type Miss = { place: string; record: string };
/** Adds one to what people looked for and didn't find: the place, the kind of record and the day. The address only meets
    Cloudflare's limiter, so that one person's agent asking again in the same minute counts once. */
export async function ask(env: Databases, address: string, { place, record }: Miss) {
  try {
    if (!(await env.ASKS.limit({ key: address + " " + place + "/" + record })).success) return;
    await env.LIVE.prepare(
      "INSERT INTO asked VALUES(?,?,?,1) ON CONFLICT(place,record,day) DO UPDATE SET times=times+1",
    )
      .bind(place, record, today())
      .run();
  } catch {
    // Nobody's answer should wait for this count.
  }
}

/** Old rows go. A loop's holds stay for a month, so that it never gets the same thing twice. */
export async function tidy(db: D1Database) {
  const now = Date.now();
  await db.batch([
    db.prepare("DELETE FROM holds WHERE at<? AND instr(token,'.')=0").bind(now - day),
    db.prepare("DELETE FROM holds WHERE abs(at)<?").bind(now - 30 * day),
    db.prepare("DELETE FROM begun WHERE token NOT IN (SELECT token FROM holds)"),
    db.prepare("DELETE FROM started WHERE day<?").bind(ago(31)),
    db.prepare("DELETE FROM asked WHERE day<?").bind(ago(31)),
    db.prepare("DELETE FROM looked_up WHERE day<?").bind(ago(31)),
    ...oldLinks(db),
    db.prepare("DELETE FROM tally WHERE day<?").bind(ago(1)),
    forget(db),
    oldServed(db),
    db.prepare("DELETE FROM trouble WHERE day<?").bind(ago(31)),
  ]);
}
