// The databases that a local server uses, opened directly, so hundreds of questions take seconds. Set MCP_LOCAL_STATE to the
// folder that npm run load wrote, and SITE_DIR to the published files.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

const adapt = (db) => {
  const kept = new Map();
  const prepare = (sql, args = []) => {
    const statement = () => kept.get(sql) ?? kept.set(sql, db.prepare(sql)).get(sql);
    const all = async () => ({ results: statement().all(...args) });
    const first = async (column) => {
      const row = (await all()).results[0] ?? null;
      return column && row ? row[column] : row;
    };
    return { bind: (...a) => prepare(sql, a), all, first, run: async () => ({ meta: { changes: 0 } }) };
  };
  return { prepare, batch: (list) => Promise.all(list.map((s) => s.all())) };
};
export function databases(
  state = process.env.MCP_LOCAL_STATE,
  site = process.env.SITE_DIR ?? "../site/dist",
) {
  const folder = `${state}/v3/d1/miniflare-D1DatabaseObject/`;
  const env = {
    // Which setting of the box is asked: BOX=careful for what gives an answer straight, and without it what is online.
    BOX: process.env.BOX,
    lost: async () => new Set((process.env.LOST ?? "").split(",").filter(Boolean)),
    ASSETS: {
      fetch: async (url) => {
        const path = site + new URL(url.url ?? url).pathname;
        return existsSync(path) ? new Response(readFileSync(path)) : new Response("", { status: 404 });
      },
    },
  };
  for (const file of readdirSync(folder).filter((f) => /^[0-9a-f]+\.sqlite$/.test(f))) {
    const db = new DatabaseSync(folder + file, { readOnly: true, timeout: 10_000 });
    const tables = new Set(
      db
        .prepare("SELECT name FROM sqlite_master")
        .all()
        .map((r) => r.name),
    );
    if (tables.has("name_index") && tables.has("observations")) env.DB_us ??= adapt(db);
    else if (tables.has("catalogue") && tables.has("figures")) {
      const id = db
        .prepare("SELECT id FROM sources WHERE id LIKE '__/%' AND id NOT LIKE 'us/%' LIMIT 1")
        .get()?.id;
      if (id) env["DB_" + id.slice(0, 2)] ??= adapt(db);
    }
  }
  return env;
}
export const limiter = { limit: async () => ({ success: true }) };
/** A visit that nobody keeps. */
export const visit = {
  address: "test",
  ctx: { waitUntil() {}, passThroughOnException() {} },
  analysis: async () => true,
};
