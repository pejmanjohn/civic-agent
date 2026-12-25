import type { Databases } from "./data.ts";
import { early, held, sent, today, type Written } from "./live.ts";
import { neighborly, settled } from "./links.ts";
import { published, type Item } from "./wanted.ts";

/** What engine/wanted.py writes for agents that keep going. The chunks hold only ids, the most useful first. */
type Index = {
  files: Item[];
  due: (Item & { next: string })[];
  /** Published, and never read again. */
  reads: Item[];
  chunks: number;
  links_from: number;
  size: number;
};
export type Hold = { id: string; at: number; begun?: number | null };
const none: Index = { files: [], due: [], reads: [], chunks: 0, links_from: 0, size: 250 };

/** When more than this many wait for a reader, reading comes before adding. */
const waitingLine = 10;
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
  const on = new Set(said.new.map((n) => n.id));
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

/** One statement counts, picks and writes, so two loops at once can't get the same, and one loop that asks many times at
    once can't get more than its room. Also says how much is being added now. */
export async function claimForLoop(env: Databases, loop: string, keys: string[], most: number) {
  const now = Date.now();
  const token = loop + "." + crypto.randomUUID().slice(0, 13);
  const [taken, count] = await env.LIVE.batch<Hold & { n: number }>([
    env.LIVE.prepare(
      `INSERT INTO holds(token,id,at) SELECT ?1,c.value,?2 FROM json_each(?3) c
      WHERE c.value NOT IN (SELECT id FROM holds WHERE at>?4)
        AND c.value NOT IN (SELECT id FROM holds WHERE token>?5||'.' AND token<?5||'/')
        AND (SELECT count(*) FROM holds WHERE token>?5||'.' AND token<?5||'/' AND at>?4)<?6
      ORDER BY c.key LIMIT 1 RETURNING id,at`,
    ).bind(token, now - early, JSON.stringify(keys), now - held, loop, most),
    env.LIVE.prepare("SELECT count(*) n FROM holds WHERE at>? AND instr(id,':')=0").bind(now - held),
  ]);
  return { got: taken.results.at(0), active: count.results[0].n };
}
/** Others can take it. The loop still remembers that it had it. */
export const letGo = (env: Databases, loop: string, id: string) =>
  env.LIVE.prepare(
    "UPDATE holds SET at=-?1 WHERE token>?2||'.' AND token<?2||'/' AND id IN (?3,'check:'||?3,'again:'||?3) AND at>?4",
  )
    .bind(Date.now(), loop, id, Date.now() - held)
    .run();

/** Goes through what is needed, in order, until something is free. `make` turns an id into something to take. */
export async function nextInLine(
  env: Databases,
  loop: string,
  said: Written,
  mine: Hold[],
  most: number,
  waiting: Item[],
  reading: boolean,
  make: (id: string) => Promise<Item | undefined>,
): Promise<{ item: Item; got: Hold } | undefined> {
  const had = new Set(mine.map((h) => h.id));
  const on = new Set(said.new.map((n) => n.id));
  // A loop never reads what it added itself.
  const fresh = (i: Item) =>
    !had.has(key(i)) && !had.has(i.id) && (i.kind === "check" || !(on.has(i.id) || sent(said.now, i)));
  let active = 0;
  const from = async (items: Item[]) => {
    const free = items.filter(fresh);
    if (!free.length) return;
    const taken = await claimForLoop(env, loop, free.map(key), most);
    active = taken.active;
    const item = taken.got && free.find((i) => key(i) === taken.got!.id);
    return item && { item, got: taken.got! };
  };

  const first = reading || waiting.length > waitingLine ? await from(waiting) : undefined;
  if (first) return first;
  const index = await published(env.ASSETS, "/wanted/keep/index.json", none);
  if (reading) return from(index.reads);
  const ready = await from([...index.files, ...index.due.filter((i) => i.next <= today())]);
  if (ready) return ready;

  // Somebody took the trouble to look these up, so they don't wait behind the long list.
  const lookedUp = await from((await neighborly(env)).map((id) => ({ id, kind: "load" }) as Item));
  if (lookedUp) {
    const item = await make(lookedUp.got.id);
    if (item) return { got: lookedUp.got, item };
    await settled(env, lookedUp.got.id);
  }

  // The first few thousand can be taken. How many are gives a good place to start looking.
  if (!active) ({ active } = await claimForLoop(env, loop, [], most));
  const start = index.chunks && Math.max(0, Math.floor(active / index.size) - 1) % index.chunks;
  for (let i = 0; i < index.chunks; i++) {
    const chunk = (start + i) % index.chunks;
    const ids = await published<string[]>(env.ASSETS, `/wanted/keep/${chunk}.json`, []);
    const find = chunk >= index.links_from;
    const got = await from(ids.map((id) => ({ id, kind: "load" }) as Item));
    if (!got) continue;
    const item = await make(got.got.id);
    if (!item) continue;
    return {
      got: got.got,
      item: find
        ? {
            ...item,
            kind: "link",
            title: "The official page for " + item.title,
            why: "Nobody has found it yet. A link to it is all this one needs.",
          }
        : item,
    };
  }
  return (await from(waiting)) ?? from(index.reads);
}
