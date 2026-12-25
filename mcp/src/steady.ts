import { AsyncLocalStorage } from "node:async_hooks";
import type { Databases } from "./data.ts";
import { UserError } from "./errors.ts";

/* What couldn't be looked up is never "We don't have it". A database that is asked by many people at once can refuse one
   question of thousands. So every read gets one more try, and when that fails too, the visit remembers it. Then nobody hears
   that something is missing: they hear that it didn't work just now. */

/** "failed" is a read that failed twice, "busy" one that this visitor's limit refused. */
type Slip = "failed" | "busy";
const visits = new AsyncLocalStorage<{ slip?: Slip }>();
/** Everything that answers one request runs in here. */
export const visited = <T>(work: () => T): T => visits.run({}, work);
export function note(slip: Slip) {
  const visit = visits.getStore();
  if (visit) visit.slip ??= slip;
}
/** Whether something in this visit couldn't be looked up. */
export const slipped = (): Slip | undefined => visits.getStore()?.slip;

export const AGAIN = "That didn’t work just now. Try again.";
export const LATER = "That was a lot of questions. Try again in a minute.";
/** For the end of a `.catch()`: goes on with nothing, and the visit knows why nothing is there. A message for whoever asked,
    such as "Unknown place", is an answer and no failure. */
export function nothing(error: unknown): undefined {
  if (!(error instanceof UserError)) note("failed");
}

/** The question itself is wrong, or a table isn't there. The same question fails the same way. */
const same =
  /no such (?:table|column|function)|syntax error|SQLITE_(?:ERROR|AUTH|RANGE|MISMATCH|CONSTRAINT)/i;
/** It was too much work once, and it would be again. */
const tooMuch = /exceeded|time limit/i;
async function twice<T>(read: () => Promise<T>): Promise<T> {
  try {
    return await read();
  } catch (first) {
    if (same.test(String(first))) throw first;
    let error = first;
    if (!tooMuch.test(String(first)))
      try {
        await new Promise((go) => setTimeout(go, 40));
        return await read();
      } catch (second) {
        error = second;
      }
    note("failed");
    throw error;
  }
}

const inside = new WeakMap<object, D1PreparedStatement>();
function statement(real: D1PreparedStatement): D1PreparedStatement {
  const own = {
    bind: (...values: unknown[]) => statement(real.bind(...values)),
    all: () => twice(() => real.all()),
    first: (column?: string) => twice(() => (column === undefined ? real.first() : real.first(column))),
    raw: (options?: { columnNames: true }) => twice(() => (options ? real.raw(options) : real.raw())),
    run: () => real.run(),
  } as unknown as D1PreparedStatement;
  inside.set(own, real);
  return own;
}
const reader = (real: D1Database) =>
  ({
    prepare: (sql: string) => statement(real.prepare(sql)),
    batch: (list: D1PreparedStatement[]) => twice(() => real.batch(list.map((s) => inside.get(s) ?? s))),
  }) as unknown as D1Database;
/** A file that isn't there is an answer. A server that broke is none. */
const files = (real: Fetcher) =>
  ({
    fetch: (asked: string | URL | Request, init?: RequestInit) =>
      twice(async () => {
        const response = await real.fetch(asked as Request, init);
        if (response.status >= 500) throw new Error("A file of the site didn’t load.");
        return response;
      }),
  }) as unknown as Fetcher;

const kept = new WeakMap<object, unknown>();
const once = <T extends object>(real: T, make: (real: T) => T): T =>
  (kept.get(real) ?? kept.set(real, make(real)).get(real)) as T;
/** The same databases, each of them asked once more when a read fails. The one that is written to is left as it is. */
export function steady<E extends Databases>(env: E): E {
  const all = { ...env } as Record<string, unknown>;
  for (const [name, binding] of Object.entries(env))
    if (/^(?:DB|ANALYTICS)_/.test(name) && binding) all[name] = once(binding as D1Database, reader);
  if (env.ASSETS) all.ASSETS = once(env.ASSETS, files);
  return all as E;
}
