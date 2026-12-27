import type { Databases } from "./data.ts";
import { early, held, sent, today, type Written } from "./live.ts";
import { neighborly, settled } from "./links.ts";
import { look, notYet, resting, tries, turn, type Tries } from "./tried.ts";
import { used } from "./served.ts";
import { aboutLists, brings, published, type Council, type Item } from "./wanted.ts";
// What comes first. Somebody who wants another order moves a line there.
import table from "../../registry/order.json" with { type: "json" };

/** What engine/wanted.py writes for agents that keep going, each list in its own order. */
type Index = {
  /** Of the question that the owner put before all others. */
  first: Item[];
  sets: Item[];
  files: Item[];
  /** A newer one is out, and our weekly job couldn't bring it in alone. */
  due: Item[];
  /** Without that job: published records, and the day on which a newer one may be out. */
  dated: (Item & { next: string })[];
  finds: Item[];
  /** Only ids. There can be thousands. */
  confirms: string[];
  /** Published, and never read again. */
  reads: Item[];
};
const none: Index = { first: [], sets: [], files: [], due: [], dated: [], finds: [], confirms: [], reads: [] };
/** Something to hand out. One with no title is made when somebody gets it. */
export type Offer = Item | { id: string; kind: "load" | "confirm"; title?: undefined };
type Line = "reads" | "first" | "due" | "sets" | "files" | "confirms" | "finds" | "asked" | "again";
export type Lists = Record<Line, Offer[]>;
export const order = table.map((line) => line.take as Line);
export type Hold = { id: string; at: number; begun?: number | null };
/** What one loop may have out. Each thing that comes back lets it have one more. */
const atFirst = 5;
const atMost = 20;
/** Nobody hears when a published record has been read again, so it counts as out for as long as a read may take. */
const reread = 15 * 60_000;
/** "check:" is somebody's pull request to read. "again:" is a published record. Neither adds one. */
export const key = (i: { id: string; kind: string; pull?: number | null }) =>
  (i.kind !== "check" ? "" : i.pull ? "check:" : "again:") + i.id;
export const bare = (id: string) => id.replace(/^(?:check|again):/, "");
export const isReading = (id: string) => id !== bare(id);

/** Says if something came back: a pull request that adds it, or one that no longer waits for a reader. With no word from
    the workflow, nothing has. */
function returned(said: Written) {
  const waiting = new Set(said.now.filter((n) => n.step === "checked").map((n) => "check:" + n.id));
  const on = new Set(said.new.flatMap((n) => [n.id, n.wanted ?? n.id]));
  return (h: Hold) =>
    !!said.at &&
    h.at > 0 &&
    (h.id.startsWith("check:")
      ? !waiting.has(h.id)
      : !isReading(h.id) && (on.has(h.id) || !!sent(said.now, h)));
}

/** How many more things this loop may take now, and how many holds it may then have in all. A thing let go has a time
    below zero. A few of those are free. More than that use up room, or a loop could go through the whole list. */
export function room(mine: Hold[], said: Written, now = Date.now()) {
  const back = returned(said);
  const brought = mine.filter(back).length;
  const active = mine.filter((h) => h.at > now - held).length;
  // What nobody began is free for others after 15 minutes. It still counts here, or a loop could empty the list.
  const given = (h: Hold) => (h.begun || h.at < 0 ? h.at : h.at + early);
  const out = mine.filter(
    (h) => given(h) > now - (h.id.startsWith("again:") ? reread : held) && !back(h),
  ).length;
  const dropped = mine.filter((h) => h.at < 0 && -h.at > now - held).length;
  const free = Math.min(atFirst + brought, atMost) - out - Math.max(0, dropped - atFirst);
  return { free, atMost: active + free };
}

export async function mineOf(env: Databases, loop: string) {
  const { results } = await env.LIVE.prepare(
    "SELECT h.id,h.at,b.at begun FROM holds h LEFT JOIN begun b ON b.token=h.token WHERE h.token>?1||'.' AND h.token<?1||'/' ORDER BY abs(h.at) DESC",
  )
    .bind(loop)
    .all<Hold>();
  return results;
}

/** What nobody else has. `since` is 90 minutes ago. A published record that somebody began to read is left alone for a day,
    because until the next publish the list doesn't know that it was read. */
export const unheld = (since: string) =>
  `c.value NOT IN (SELECT id FROM holds WHERE at>${since}) AND c.value NOT IN
    (SELECT h.id FROM holds h JOIN begun b ON b.token=h.token WHERE h.id LIKE 'again:%' AND h.at>${since}-${22.5 * 3_600_000})`;

/** One statement counts, picks and writes, so two loops at once can't get the same, and one loop that asks many times at
    once can't get more than its room. What didn't work out for somebody rests, and never comes back to them. Also says how
    much is being added now. */
export async function claimForLoop(env: Databases, loop: string, keys: string[], most: number, sent: number) {
  const now = Date.now();
  const token = loop + "." + crypto.randomUUID().slice(0, 13);
  const [taken, count] = await env.LIVE.batch<Hold & { n: number }>([
    env.LIVE.prepare(
      `INSERT INTO holds(token,id,at) SELECT ?1,c.value,?2 FROM json_each(?3) c
      WHERE ${unheld("?4")}
        AND c.value NOT IN (SELECT id FROM holds WHERE token>?5||'.' AND token<?5||'/')
        AND c.value NOT IN (${resting(sent)}) AND c.value NOT IN (SELECT id FROM tried WHERE loop=?5 AND word<>'${notYet}')
        AND (SELECT count(*) FROM holds WHERE token>?5||'.' AND token<?5||'/' AND at>?4)<?6
      ORDER BY c.key LIMIT 1 RETURNING id,at`,
    ).bind(token, now - early, JSON.stringify(keys), now - held, loop, most),
    env.LIVE.prepare("SELECT count(*) n FROM holds WHERE at>? AND instr(id,':')=0").bind(now - held),
  ]);
  return { got: taken.results.at(0), token, active: count.results[0].n };
}
/** Nobody tried it: the lot chose another record to read. It is as if it had never been handed out, so it takes no room. */
export const giveBack = (env: Databases, loop: string, id: string) =>
  env.LIVE.prepare("DELETE FROM holds WHERE token>?1||'.' AND token<?1||'/' AND id IN ('check:'||?2,'again:'||?2)")
    .bind(loop, id)
    .run();
/** Others can take it. The loop still remembers that it had it. */
export const letGo = (env: Databases, loop: string, id: string) =>
  env.LIVE.prepare(
    "UPDATE holds SET at=-?1 WHERE token>?2||'.' AND token<?2||'/' AND id IN (?3,'check:'||?3,'again:'||?3) AND at>?4",
  )
    .bind(Date.now(), loop, id, Date.now() - held)
    .run();
/** Somebody stops. What they hold is free again, and gone from the map. `open` names what they haven't finished. The rest was
    sent or read a moment ago, so it stays theirs until GitHub shows it, or somebody else would do the same again. */
export async function letAllGo(env: Databases, token: string, open?: string[]) {
  const now = Date.now();
  const which = `at>?3 AND (?4 IS NULL OR replace(replace(id,'check:',''),'again:','') IN (SELECT value FROM json_each(?4)))`;
  const given = [now, token, now - held, open ? JSON.stringify(open) : null] as const;
  const [loop, single] = await env.LIVE.batch([
    env.LIVE.prepare(`UPDATE holds SET at=-?1 WHERE token>?2||'.' AND token<?2||'/' AND ${which}`).bind(...given),
    env.LIVE.prepare(`DELETE FROM holds WHERE token=?2 AND ?1>0 AND ${which}`).bind(...given),
  ]);
  return loop.meta.changes + single.meta.changes;
}

/** Everything that is needed anywhere, by the lines of registry/order.json, and `counted`, which brings the set of an item up to this minute. */
export async function needed(
  env: Databases,
  ctx: ExecutionContext,
  said: Written,
  waiting: Item[],
  sought: Item[],
): Promise<{ lists: Lists; counted: (items: Item[]) => Item[]; all: Tries }> {
  const [index, { confirm: pages }] = await Promise.all([
    published(env.ASSETS, "/wanted/keep/index.json", none),
    aboutLists(env.ASSETS),
  ]);
  const programs = new Map(index.confirms.map((id) => [id, brings(pages[id] ?? "")]));
  const councils = (record: Council): Offer[] =>
    index.confirms.filter((id) => programs.get(id)!.includes(record)).map((id) => ({ id: `${id}/${record}`, kind: "confirm" }));
  // A page that has only the calendar has the simpler one, so those come first.
  const alone = (i: Offer) => Number(programs.get(i.id.slice(0, i.id.lastIndexOf("/")))!.length > 1);
  const revs = new Map([...index.first, ...index.sets, ...index.files, ...index.finds].map((i) => [i.id, i.rev]));
  const [all, times, links] = await Promise.all([
    tries(env, ctx, said.counts.sent_7d, revs),
    used(env, ctx),
    neighborly(env),
  ]);
  const ready = [...index.first, ...index.sets, ...index.files].filter((i) => i.kind !== "update");
  const turned = (items: Item[]) => items.flatMap((i) => turn(i, all) ?? []);
  const adds = (items: Item[]) => turned(items).filter((i) => !i.row);
  // Pieces that went in since the lists were written, and if somebody had read them.
  const since = new Map(
    said.new.flatMap((n) => {
      const was = !!(n.steps as { read?: string | null } | undefined)?.read;
      return [[n.id, was] as const, [n.wanted ?? n.id, was] as const];
    }),
  );
  const grown = new Map<string, { have: number; unread: number; coming: number }>();
  for (const { id, set, kind } of [...index.first, ...index.sets]) {
    // A record that needs another year was new once, and that isn't the year it needs.
    const came = kind !== "update" && since.has(id);
    const now = came ? (since.get(id) ? "have" : "unread") : sent(said.now, { id }) && "coming";
    if (!set || !now) continue;
    const more = grown.get(set.id) ?? { have: 0, unread: 0, coming: 0 };
    more[now]++;
    grown.set(set.id, more);
  }
  const counted = (items: Item[]) =>
    items.map((i) => {
      const more = i.set && grown.get(i.set.id);
      if (!i.set || !more) return i;
      const { have, unread } = i.set;
      return {
        ...i,
        set: { ...i.set, have: have + more.have, unread: unread + more.unread, coming: more.coming },
      };
    });
  const lists: Lists = {
    reads: waiting,
    first: counted(turned(index.first)),
    due: turned(index.due),
    sets: counted(adds(index.sets)),
    files: [...adds(index.files), ...turned(index.dated.filter((i) => i.next <= today()))],
    confirms: [...councils("meetings").sort((a, b) => alone(a) - alone(b)), ...councils("officials"), ...councils("laws")],
    // What two agents couldn't read comes first, because somebody needs it. How to read what nobody has tried is last: whoever takes the file finds that out as well.
    finds: counted([
      ...turned(ready).filter((i) => i.row),
      ...turned(index.finds),
      ...turned(ready)
        .filter((i) => !i.row && i.file && !(i.key && i.totals && i.like))
        .map((i) => look(i, "how")),
    ]),
    // Somebody took the trouble to look these up.
    asked: [...turned(sought), ...links.map((id) => ({ id, kind: "load" as const }))],
    again: [
      ...waiting,
      ...counted(index.reads).sort(
        (a, b) => Number(!a.set) - Number(!b.set) || (times[b.id] ?? 0) - (times[a.id] ?? 0),
      ),
    ],
  };
  return { lists, counted, all };
}

/** Goes through what is offered until something is free. `make` turns an id into something to take. */
export async function nextInLine(
  env: Databases,
  loop: string,
  said: Written,
  mine: Hold[],
  most: number,
  offers: Offer[],
  make: (offer: Offer) => Promise<Item | undefined>,
): Promise<{ item?: Item; got?: Hold; active: number }> {
  const had = new Set(mine.map((h) => h.id));
  const on = new Set(said.new.flatMap((n) => [n.id, n.wanted ?? n.id]));
  // A loop never reads what it added itself, also when its folder got another name than the line it came from.
  const own = new Set(said.now.flatMap((n) => (n.wanted && had.has(n.wanted) ? [n.id] : [])));
  const fresh = (i: Offer) =>
    !had.has(key(i)) &&
    !had.has(i.id) &&
    !own.has(i.id) &&
    // What went in lately is a new record. One that needs another year still needs it.
    (i.kind === "check" || !((i.kind !== "update" && on.has(i.id)) || sent(said.now, i)));
  const free = new Map<string, Offer>();
  for (const i of offers) if (!free.has(key(i)) && fresh(i)) free.set(key(i), i);
  for (;;) {
    const { got, token, active } = await claimForLoop(env, loop, [...free.keys()], most, said.counts.sent_7d);
    if (!got) return { active };
    const offer = free.get(got.id)!;
    const item = offer.title === undefined ? await make(offer) : offer;
    if (item) return { item, got, active };
    // It came in since somebody sent the page.
    free.delete(got.id);
    await Promise.all([
      settled(env, got.id),
      env.LIVE.prepare("DELETE FROM holds WHERE token=?").bind(token).run(),
    ]);
  }
}
