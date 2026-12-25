import type { Databases } from "./data";
import { held, sent, today, type Written } from "./live.ts";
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
export type Hold = { id: string; at: number };
const none: Index = { files: [], due: [], reads: [], chunks: 0, links_from: 0, size: 250 };

/** When more than this many wait for a reader, reading comes before adding. */
const waitingLine = 10;
/** What one loop may have out. Each thing that comes back lets it have one more. */
const atFirst = 5;
const atMost = 20;
const isCheck = (h: { id: string }) => h.id.startsWith("check:");
export const key = (i: { id: string; kind: string }) => (i.kind === "check" ? "check:" : "") + i.id;

/** Says if something came back: a pull request that adds it, or one that no longer waits for a reader. */
function returned(said: Written) {
  const waiting = new Set(said.now.filter((n) => n.step === "checked").map((n) => "check:" + n.id));
  const on = new Set(said.new.map((n) => n.id));
  return (h: Hold) => (isCheck(h) ? !waiting.has(h.id) : on.has(h.id) || !!sent(said.now, h));
}

/** How many more things this loop may take now. */
export function room(mine: Hold[], said: Written, now = Date.now()) {
  const back = returned(said);
  const brought = mine.filter(back).length;
  const out = mine.filter((h) => h.at > now - held && !back(h)).length;
  return Math.min(atFirst + brought, atMost) - out;
}

export async function mineOf(env: Databases, loop: string) {
  const { results } = await env.LIVE.prepare(
    "SELECT id,at FROM holds WHERE token>?1||'.' AND token<?1||'/' ORDER BY at DESC",
  )
    .bind(loop)
    .all<Hold>();
  return results;
}

/** One statement picks and writes, so two loops at once can't get the same. Also counts what is being added now. */
export async function claimForLoop(env: Databases, loop: string, keys: string[]) {
  const now = Date.now();
  const token = loop + "." + crypto.randomUUID().slice(0, 13);
  const [taken, , count] = await env.LIVE.batch<Hold & { n: number }>([
    env.LIVE.prepare(
      `INSERT INTO holds(token,id,at) SELECT ?1,c.value,?2 FROM json_each(?3) c
      WHERE c.value NOT IN (SELECT id FROM holds WHERE at>?4) ORDER BY c.key LIMIT 1 RETURNING id,at`,
    ).bind(token, now, JSON.stringify(keys), now - held),
    env.LIVE.prepare(
      `INSERT INTO started SELECT ?1,1 WHERE EXISTS (SELECT 1 FROM holds WHERE token=?2 AND id NOT LIKE 'check:%')
      ON CONFLICT(day) DO UPDATE SET times=times+1`,
    ).bind(today(now), token),
    env.LIVE.prepare("SELECT count(*) n FROM holds WHERE at>? AND id NOT LIKE 'check:%'").bind(now - held),
  ]);
  return { got: taken.results.at(0), active: count.results[0].n };
}
/** Others can take it. The loop still remembers that it had it. */
export const letGo = (env: Databases, loop: string, id: string) =>
  env.LIVE.prepare(
    "UPDATE holds SET at=?1 WHERE token>?2||'.' AND token<?2||'/' AND id IN (?3,'check:'||?3) AND at>?1",
  )
    .bind(Date.now() - held, loop, id)
    .run();

/** Goes through what is needed, in order, until something is free. `make` turns an id into something to take. */
export async function nextInLine(
  env: Databases,
  loop: string,
  said: Written,
  mine: Hold[],
  waiting: Item[],
  reading: boolean,
  make: (id: string) => Promise<Item | undefined>,
): Promise<{ item: Item; got: Hold } | undefined> {
  const had = new Set(mine.map((h) => h.id));
  const on = new Set(said.new.map((n) => n.id));
  // A loop never reads what it added itself.
  const fresh = (i: Item) =>
    !had.has(key(i)) &&
    !(i.kind === "check" ? had.has(i.id) : had.has(i.id) || on.has(i.id) || sent(said.now, i));
  let active = 0;
  const from = async (items: Item[]) => {
    const free = items.filter(fresh);
    if (!free.length) return;
    const taken = await claimForLoop(env, loop, free.map(key));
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

  // The first few thousand can be taken. How many are gives a good place to start looking.
  if (!active) ({ active } = await claimForLoop(env, loop, []));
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
