import type { Databases } from "./data.ts";

/* One question is told in several steps, and each of them looks up the same place again. "What about schools" asked the database 201 times, and
   nine times for the same thousand rows. Nobody writes to it while a question is answered, so the same statement with the same values has one
   answer for that long. Never longer: a read that is still running belongs to the request that began it (kept.ts). */
type Kept = D1PreparedStatement & { key: string; real: () => D1PreparedStatement };

export function once(db: D1Database): D1Database {
  const kept = new Map<string, Promise<D1Result>>();
  const keep = (key: string, made: Promise<D1Result>) => {
    kept.set(key, made);
    // An error isn't an answer.
    made.catch(() => kept.delete(key));
    return made;
  };
  // Whoever changes a row changes their own.
  const own = async <T>(made: Promise<D1Result>) => {
    const r = await made;
    return { ...r, results: r.results.map((row) => ({ ...(row as object) })) } as D1Result<T>;
  };
  const prepare = (sql: string, values: unknown[] = []): Kept => {
    const key = JSON.stringify([sql, values]),
      real = () => (values.length ? db.prepare(sql).bind(...values) : db.prepare(sql));
    const all = <T>() => own<T>(kept.get(key) ?? keep(key, real().all()));
    return {
      key,
      real,
      all,
      bind: (...to: unknown[]) => prepare(sql, to),
      first: async (column?: string) => {
        const row = ((await all<Record<string, unknown>>()).results[0] ?? null) as Record<string, unknown> | null;
        return column && row ? row[column] : row;
      },
      run: () => real().run(),
      raw: (options: { columnNames: true }) => real().raw(options),
    } as unknown as Kept;
  };
  return {
    prepare,
    batch: async <T>(list: D1PreparedStatement[]) => {
      const asked = list as Kept[], fresh = asked.filter((s, i) => !kept.has(s.key) && asked.findIndex((o) => o.key === s.key) === i);
      if (fresh.length) {
        const made = db.batch(fresh.map((s) => s.real()));
        fresh.forEach((s, i) => void keep(s.key, made.then((all) => all[i])).catch(() => {}));
      }
      return Promise.all(asked.map((s) => own<T>(kept.get(s.key)!)));
    },
  } as unknown as D1Database;
}

/** The same databases for as long as one question is answered. */
export function askedOnce<E extends Databases>(env: E): E {
  const all = { ...env } as Record<string, unknown>;
  for (const [name, db] of Object.entries(env)) if (/^DB_/.test(name) && db) all[name] = once(db as D1Database);
  return all as E;
}
