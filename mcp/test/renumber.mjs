// Changes a national build the way the engine would on its next run. The engine numbers places in the order of
// its lists, so a new place in the middle gives every later place the next number, in every table.
import { DatabaseSync } from "node:sqlite";

// Every column that holds a place's number, found by its name and not from the loader's own list.
function holders(db) {
  return db
    .prepare(
      `SELECT m.name tbl, p.name col FROM sqlite_schema m, pragma_table_info(m.name) p
       WHERE m.type='table' AND (p.name='place' OR (m.name='counties' AND p.name='county') OR (m.name='places' AND p.name='pk'))`,
    )
    .all();
}

// Twice, by way of negative numbers, because a table's key may hold the number.
function shift(db, from, by) {
  for (const { tbl, col } of holders(db)) {
    db.prepare(`UPDATE ${tbl} SET ${col}=-(${col}+?) WHERE ${col}>=?`).run(by, from);
    db.exec(`UPDATE ${tbl} SET ${col}=-${col} WHERE ${col}<0`);
  }
}

const pk = (db, id) => db.prepare("SELECT pk FROM places WHERE id=?").get(id).pk;

/**
 * `add` is { id, name, after }: a new place right after the place `after`, with that place's own rows as its
 * first ones. `close` is an id that is gone, with every row about it. `rename` is { id, name }.
 * Returns how many rows of each table are about the three, before or after.
 */
export function change(path, { add, close, rename }) {
  const db = new DatabaseSync(path);
  db.exec("PRAGMA foreign_keys=OFF; BEGIN");
  const theirs = {};
  const count = (ids) => {
    for (const { tbl, col } of holders(db))
      theirs[tbl] = (theirs[tbl] ?? 0) + db.prepare(`SELECT count(*) n FROM ${tbl} WHERE ${col} IN (${ids.join(",")})`).get().n;
  };
  count([pk(db, close), pk(db, rename.id)]);

  const gone = pk(db, close);
  for (const { tbl, col } of holders(db)) db.prepare(`DELETE FROM ${tbl} WHERE ${col}=?`).run(gone);
  db.prepare("DELETE FROM cards WHERE id=?").run(close);
  shift(db, gone + 1, -1);

  const like = pk(db, add.after),
    at = like + 1;
  shift(db, at, 1);
  for (const { tbl, col } of holders(db)) {
    const columns = db.prepare(`SELECT name FROM pragma_table_info('${tbl}')`).all().map((c) => c.name);
    // A name of its own, where the table's key would not take the neighbor's twice.
    const copied = columns.map((c) =>
      c === col ? "?" : tbl === "places" && c === "id" ? `'${add.id}'` : tbl === "places" && c === "name" ? `'${add.name}'`
        : tbl === "aliases" && c === "name" ? `'${add.name.toLowerCase()}'` : c === "zip" ? "'00000'" : c,
    );
    if (tbl === "counties" && col === "county") continue;
    db.prepare(`INSERT OR IGNORE INTO ${tbl}(${columns.join(",")}) SELECT ${copied.join(",")} FROM ${tbl} WHERE ${col}=?${tbl === "aliases" || tbl === "zips" ? " LIMIT 1" : ""}`).run(at, like);
  }

  db.prepare("UPDATE places SET name=? WHERE id=?").run(rename.name, rename.id);
  count([at, pk(db, rename.id)]);
  db.exec("COMMIT");
  db.close();
  return theirs;
}

/** Keeps one place in `every`, with the states, the places that have a nickname and the ones named, so a test is quick. */
export function trim(path, every, keep) {
  const db = new DatabaseSync(path);
  db.exec("PRAGMA foreign_keys=OFF; BEGIN; CREATE TEMP TABLE stay(pk INTEGER PRIMARY KEY)");
  db.prepare(
    `INSERT INTO stay SELECT pk FROM places WHERE pk % ? = 0 OR kind IN ('state','country') OR id IN (SELECT value FROM json_each(?))`,
  ).run(every, JSON.stringify(keep));
  for (const { tbl, col } of holders(db)) db.exec(`DELETE FROM ${tbl} WHERE ${col} NOT IN (SELECT pk FROM stay)`);
  db.exec("DELETE FROM cards WHERE id NOT IN (SELECT id FROM places); COMMIT; VACUUM");
  db.close();
}
