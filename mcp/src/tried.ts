import type { Databases } from "./data.ts";
import { ago, early, held, minute } from "./live.ts";
import type { Item } from "./wanted.ts";

/* What agents ran into. One word is kept, never a sentence: what one stranger's agent writes is never put in front of another. */

/** WHY in engine/session.py says what each word means. What two agents found is a question for the next one, in our words. */
const looks = {
  closed: [
    "Two agents found that its site refuses programs, or wants a login.",
    "Is the same file somewhere else that is official and open? If not, write refused or sign-in under access.",
  ],
  gone: [
    "Two agents found that its address doesn’t work any more.",
    "Look on the same page first, and then on the rest of the publisher’s site.",
  ],
  unreadable: [
    "Two agents couldn’t read the file: a scan, an old .xls or a broken one.",
    "Look for the same table in a file that a program can read.",
  ],
  unsure: [
    "Two agents couldn’t tell which place a row is about, or what its numbers mean.",
    "Find the publisher’s own page that explains the columns.",
  ],
  unproven: [
    "Two agents copied it, and our checker couldn’t prove it.",
    "Does the file print its own totals? If not, write none under totals. Then every row is compared, and no total is needed.",
  ],
  time: [
    "Two agents ran out of time. It is too big for one.",
    "Say how it can be split: by year, by sheet or by kind of place.",
  ],
  preliminary: ["Only a draft was available.", "Look for the final document and the vote that adopted it."],
  absent: ["No official list was found.", "Check the responsible office and its latest notices."],
  other: ["Two agents gave up on it.", "Open its page and its file, and say how to read them."],
  how: [
    "The next agent starts with what you find out, and doesn’t have to guess.",
    "Say which columns name the place, where the table begins, and if it prints its own totals.",
  ],
} as const;
type Word = Exclude<keyof typeof looks, "how">;
export const wordOf = (said: string | null): Word =>
  said && said !== "how" && Object.hasOwn(looks, said) ? (said as Word) : "other";

/** Each word as a number. Only add at the end, because the database has the old ones. */
export const words: Word[] = ["other", "closed", "gone", "unreadable", "unsure", "unproven", "time", "preliminary", "absent"];

/** Days a failure is remembered. */
const remembered = 90;
/** The hour is enough to let something rest for a day: 2026-12-26T14. */
const hour = (at = Date.now()) => new Date(at).toISOString().slice(0, 13);
type Row = { id: string; row: string; word: Word | typeof notYet; times: number; last: string };
/** Everything agents ran into, by id, and the ids where it changes what others get. */
export type Tries = { rows: Map<string, Row[]>; believed: Set<string> };

/** How many things may be held back or turned into a question by what agents said: this many, and one more for every four pull
    requests that came in a week. We keep nothing about who says it, so one patient person can say it about file after file.
    What came to GitHub can't be made up as easily. Our own test agents failed at 6 things of 40. */
const believable = (sent: number) => 20 + Math.floor(sent / 4);
const loopsOf = (rows: Row[]) => rows.reduce((n, t) => n + t.times, 0);
const stuck = (rows: Row[]) => rows[0].times >= 2 || loopsOf(rows) >= 4;

/** `revs` says which version of its line each item has now. What went wrong with an older one says nothing about it. */
export const tries = async (
  env: Databases,
  ctx: ExecutionContext,
  sent: number,
  revs: Map<string, string | undefined>,
): Promise<Tries> => {
  const rows = await minute(ctx, "tried", () =>
    env.LIVE.prepare(
      "SELECT id,row,word,count(*) times,max(substr(day,1,10)) last FROM tried WHERE day>? GROUP BY id,row,word ORDER BY id,times DESC,word",
    )
      .bind(ago(remembered))
      .all<Row>()
      .then((r) => r.results),
  ).catch((): Row[] => []);
  const found = new Map<string, Row[]>();
  for (const r of rows)
    if (r.word !== notYet && r.row === (revs.get(r.id) ?? "")) found.set(r.id, [...(found.get(r.id) ?? []), r]);
  const latest = (t: Row[]) => t.map((r) => r.last).sort().at(-1)!;
  const believed = [...found]
    .filter(([, t]) => stuck(t))
    .sort(([, a], [, b]) => loopsOf(b) - loopsOf(a) || latest(b).localeCompare(latest(a)))
    .slice(0, believable(sent));
  return { rows: found, believed: new Set(believed.map(([id]) => id)) };
};

/** The same file, as something to find out. The result is a better line in registry/wanted, and no folder. The same as `look` in engine/wanted.py. */
export const look = (item: Item, what: keyof typeof looks): Item => ({
  ...item,
  kind: "link",
  title: "How to read: " + item.title,
  why: looks[what][0],
  notes: (looks[what][1] + " " + item.notes).trim(),
  minutes: 5,
  row: "registry/wanted/" + item.place + ".csv",
});

/** An item with what went wrong before. Two agents with the same word turn a state's file into a question. Two more, or two on
    anything else, and nobody gets it for a week, or until somebody makes its line better. It always comes back, because we can't
    tell two people from one who comes on two days. */
export function turn(item: Item, { rows, believed }: Tries): Item | undefined {
  const mine = rows.get(item.id);
  if (!mine) return item;
  // The next agent always hears what went wrong, also when it changes nothing.
  const tried = mine.map(({ word, times, last }) => ({ word, times, last }));
  if (!believed.has(item.id)) return { ...item, tried };
  const loops = loopsOf(mine);
  const same = mine[0].times >= 2;
  const isFile = !!item.rev && !item.row;
  if ((loops >= 4 || (same && !isFile)) && tried.some((t) => t.last >= ago(7))) return;
  return same && isFile ? { ...look(item, mine[0].word as Word), tried } : { ...item, tried };
}

/** Nobody finds out in less that something can't be done. */
const least = 60_000;
/** This many failures of one loop hold something back for others in a day. */
const most = 5;
/** Somebody looked, and the newer one isn't out yet. It is no failure. Nobody has to look again that day, and once two agents
    have said so on two days, for a week. */
export const notYet = "later";
/** Writes down that it didn't work out. Only whoever has it now, for a minute at least, can say so, and only once. One failure
    counts for each file in a day, and one a minute from each address, which only meets Cloudflare's limiter. */
export async function failed(
  env: Databases,
  { token, id, word, row, address }: { token: string; id: string; word: string; row: string; address: string },
) {
  if (!(await env.ASKS.limit({ key: address + " failed" })).success) return;
  await env.LIVE.prepare(
    `INSERT INTO tried(id,loop,day,word,row) SELECT ?1,?2,?3,?4,?5
      WHERE EXISTS (SELECT 1 FROM holds h LEFT JOIN begun b ON b.token=h.token WHERE h.id=?1 AND (h.token=?2 OR h.token>?2||'.' AND h.token<?2||'/')
        AND h.at>?8 AND coalesce(b.at,h.at+${early})<=?6)
      AND NOT EXISTS (SELECT 1 FROM tried WHERE id=?1 AND day>=?7)
      AND (SELECT count(*) FROM tried WHERE loop=?2 AND day>=?7)<${most} ON CONFLICT DO NOTHING`,
  )
    .bind(id, token, hour(), word, row, Date.now() - least, daysAgo(1), Date.now() - held)
    .run();
}
const daysAgo = (days: number) => hour(Date.now() - days * 24 * 3_600_000);
/** The ids that nobody gets for now: what failed in the last day, and what two agents looked for in the last week and wasn't out
    yet. Of each only the newest ones that we may believe, so whoever makes them up has to keep at it. */
export const resting = (sent: number) => {
  const newest = (where: string, twice = "") =>
    `SELECT id FROM (SELECT id FROM tried WHERE ${where} GROUP BY id ${twice} ORDER BY max(day) DESC,id LIMIT ${believable(sent)})`;
  return `${newest(`day>='${daysAgo(1)}'`)} UNION ALL ${newest(`word='${notYet}' AND day>='${daysAgo(7)}'`, "HAVING count(*)>1")}`;
};
export const forget = (db: D1Database) => db.prepare("DELETE FROM tried WHERE day<?").bind(ago(remembered));
