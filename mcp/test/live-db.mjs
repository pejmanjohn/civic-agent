import { readdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

/** The local copy of the database people change, opened beside the running Worker. */
export function liveDb(state = process.env.MCP_LOCAL_STATE) {
  const folder = join(state, "v3/d1/miniflare-D1DatabaseObject");
  for (const file of readdirSync(folder).filter((f) => /^[0-9a-f]+\.sqlite$/.test(f))) {
    const db = new DatabaseSync(join(folder, file), { timeout: 5000 });
    if (db.prepare("SELECT 1 FROM sqlite_schema WHERE name='holds'").get()) return db;
    db.close();
  }
  throw new Error("No live database in " + folder);
}
