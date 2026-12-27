/* Sentences that a national data publish wrote into every place, and that say more than the numbers do. The database keeps the old words until it is loaded again, so
   the new ones are put in when something is read from it. engine/ has them too, and once the database does, none of the old ones is found and this file can go. */
const NOW = "Spending includes pay, so it should be the larger one, and we don't know why it isn't.";
const WORDS: [was: string, now: string][] = [
  /* A year of spending held against twelve times the pay of one March. The two can be two years apart, and then both can be right: Dane County, Wisconsin spent
     $59 million on police in 2023, and its pay of March 2025 comes to $74 million a year. A reader from another company found it on December 27, 2026. */
  ["Spending includes pay, so at least one count is off, and we don't know which.", NOW],
  ["Spending includes pay, so at least one of them is off, and we don't know which.", NOW],
];
const OLD = "so at least one ";
export const inOtherWords = (text: string): string => (text.includes(OLD) ? WORDS.reduce((t, [was, now]) => t.replaceAll(was, now), text) : text);

const value = <T>(v: T): T => (typeof v === "string" ? (inOtherWords(v) as T) : v);
function row<T>(r: T): T {
  if (Array.isArray(r)) return r.map(value) as T;
  if (!r || typeof r !== "object") return value(r);
  // Few rows have such a sentence, and the others go on as they are.
  const own = r as Record<string, unknown>;
  for (const [k, v] of Object.entries(own)) if (typeof v === "string" && v.includes(OLD)) return Object.fromEntries(Object.entries({ ...own, [k]: v }).map(([key, x]) => [key, value(x)])) as T;
  return r;
}
const rows = <T extends { results?: unknown[] }>(r: T): T => (r?.results ? { ...r, results: r.results.map(row) } : r);

const inside = new WeakMap<object, D1PreparedStatement>();
function statement(real: D1PreparedStatement): D1PreparedStatement {
  const own = {
    bind: (...values: unknown[]) => statement(real.bind(...values)),
    all: async () => rows(await real.all()),
    first: async (column?: string) => row(await (column === undefined ? real.first() : real.first(column))),
    raw: async (options?: { columnNames: true }) => (await (options ? real.raw(options) : real.raw())).map(row),
    run: () => real.run(),
  } as unknown as D1PreparedStatement;
  inside.set(own, real);
  return own;
}
/** The same databases, in today's words. */
export function reworded<E extends object>(env: E): E {
  const all = { ...env } as Record<string, unknown>;
  for (const [name, db] of Object.entries(env) as [string, D1Database][])
    if (/^DB_[a-z]{2}$/.test(name) && db)
      all[name] = { prepare: (sql: string) => statement(db.prepare(sql)), batch: async (list: D1PreparedStatement[]) => (await db.batch(list.map((s) => inside.get(s) ?? s))).map(rows) };
  return all as E;
}
