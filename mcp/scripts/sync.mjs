// Makes a D1 database hold exactly what a SQLite file holds, and writes only the rows that differ.
// A row written costs a thousand times a row read, so this reads freely and writes as little as it can.
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";
import { tooFast } from "./local.ts";
import { anew, numbersOf } from "./numbers.mjs";

// A change to how parts are cut or hashed needs a new number, so that no older fingerprint is trusted.
const FORMAT = 1;
const PART = Number(process.env.SYNC_PART ?? 1024);
const STATEMENT = Number(process.env.SYNC_STATEMENT ?? 80_000);
const REQUEST = Number(process.env.SYNC_REQUEST ?? 1_000_000);
const WINDOW = Number(process.env.SYNC_WINDOW ?? 2_000_000);
const REFILL = Number(process.env.SYNC_REFILL ?? 10_000);
const OURS = ["civic_parts", "civic_release"];
const PARTS =
  "CREATE TABLE IF NOT EXISTS civic_parts(tbl TEXT NOT NULL, start TEXT NOT NULL, stop TEXT NOT NULL, hash TEXT NOT NULL, rows INTEGER NOT NULL, bytes INTEGER NOT NULL, PRIMARY KEY(tbl,start)) WITHOUT ROWID";
const RELEASE = "CREATE TABLE IF NOT EXISTS civic_release(digest TEXT)";
const SCHEMA =
  "SELECT type,name,tbl_name,sql FROM sqlite_schema WHERE name NOT LIKE 'sqlite\\_%' ESCAPE '\\' AND name NOT LIKE '\\_cf%' ESCAPE '\\' ORDER BY rowid";
// A row may point at a row of another table. This lets one request change both in any order.
const LATER = "PRAGMA defer_foreign_keys=on";

export function literal(value) {
  if (value === null) return "NULL";
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value !== "string" || value.includes("\0")) throw new Error("Unexpected cell in snapshot.");
  return "'" + value.replaceAll("'", "''") + "'";
}

const name = (id) => '"' + id.replaceAll('"', '""') + '"';
const tuple = (values) => "(" + values.map(literal).join(",") + ")";
const sum = (list, of) => list.reduce((n, item) => n + of(item), 0);

// A row begins a part when a number made from its key alone says so. A row added or taken away then
// changes its own part and no other, which counting rows could not promise.
function begins(key) {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 0x01000193);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) % PART === 0;
}

const objects = (db) =>
  db
    .prepare(SCHEMA)
    .all()
    .filter((o) => !OURS.includes(o.name));

/**
 * How each table's rows are told apart. A table filled in order has a hidden row number, and a plain
 * SELECT returns its rows in that order, so the number travels with the row. The database is then the
 * same whether it was filled at once or over a year. `moves` is a table that has a key of its own as
 * well: a row there can keep its key and change its number.
 */
function shapes(db) {
  return objects(db)
    .filter((o) => o.type === "table")
    .map(({ name: table, sql }) => {
      const info = db.prepare(`PRAGMA table_info(${name(table)})`).all();
      const pk = info.filter((c) => c.pk).sort((a, b) => a.pk - b.pk);
      const numbered = !/\bWITHOUT\s+ROWID\s*$/i.test(sql);
      const hidden = numbered && !(pk.length === 1 && /^INTEGER$/i.test(pk[0].type));
      const columns = [...(hidden ? ["rowid"] : []), ...info.map((c) => c.name)];
      const key = pk.length ? pk.map((c) => c.name) : ["rowid"];
      const indexes = db.prepare(`PRAGMA index_list(${name(table)})`).all();
      const trees = 1 + indexes.filter((i) => numbered || i.origin !== "pk").length;
      return {
        table,
        sql,
        columns,
        key,
        at: key.map((k) => columns.indexOf(k)),
        trees,
        moves: hidden && pk.length > 0,
      };
    });
}

const order = (t) => t.key.map(name).join(",");
const fields = (t, columns = t.columns) => columns.map(name).join(",");
const keyOf = (t, row) => JSON.stringify(t.at.map((i) => row[i]));
const keys = (t) => (t.key.length === 1 ? name(t.key[0]) : "(" + order(t) + ")");
const edge = (t, key) => (t.key.length === 1 ? literal(JSON.parse(key)[0]) : tuple(JSON.parse(key)));
function between(t, start, stop, after = false) {
  const where = [
    ...(start ? [keys(t) + (after ? ">" : ">=") + edge(t, start)] : []),
    ...(stop ? [keys(t) + "<" + edge(t, stop)] : []),
  ];
  return where.length ? " WHERE " + where.join(" AND ") : "";
}

function localRows(db, t, start = "", stop = "") {
  const rows = db.prepare(
    `SELECT ${fields(t)} FROM ${name(t.table)}${between(t, start, stop)} ORDER BY ${order(t)}`,
  );
  rows.setReturnArrays(true);
  return rows.iterate();
}

// The fingerprints of rows in key order, from `start`. A part ends where the next row begins one.
function* cut(t, rows, start = "") {
  let hash = createHash("sha256"),
    held = 0,
    bytes = 0;
  const close = (stop) => {
    const part = { start, stop, hash: hash.digest("hex").slice(0, 16), rows: held, bytes };
    hash = createHash("sha256");
    start = stop;
    held = bytes = 0;
    return part;
  };
  for (const row of rows) {
    const key = keyOf(t, row);
    if (key !== start && begins(key)) yield close(key);
    const text = JSON.stringify(row);
    hash.update(text + "\n");
    held++;
    bytes += text.length;
  }
  yield close("");
}

/** Writes each table's fingerprints into the file itself, and returns the one fingerprint of all of it. */
export function seal(path) {
  const db = new DatabaseSync(path);
  db.exec(`DROP TABLE IF EXISTS civic_parts; DROP TABLE IF EXISTS civic_release; ${PARTS}; ${RELEASE}; BEGIN`);
  const all = createHash("sha256").update(FORMAT + JSON.stringify(objects(db)));
  const add = db.prepare("INSERT INTO civic_parts VALUES (?,?,?,?,?,?)");
  for (const t of shapes(db))
    for (const part of cut(t, localRows(db, t))) {
      add.run(t.table, part.start, part.stop, part.hash, part.rows, part.bytes);
      all.update([t.table, part.start, part.stop, part.hash].join("\n"));
    }
  const digest = all.digest("hex").slice(0, 16);
  db.prepare("INSERT INTO civic_release VALUES (?)").run(digest);
  db.exec("COMMIT");
  db.close();
  return digest;
}

export function digestOf(path) {
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    return db.prepare("SELECT digest FROM civic_release").get().digest;
  } finally {
    db.close();
  }
}

function* grouped(prefix, tuples, suffix = "") {
  let sql = "";
  for (const text of tuples) {
    if (sql && Buffer.byteLength(sql) + Buffer.byteLength(text) + suffix.length + 1 > STATEMENT) {
      yield sql + suffix;
      sql = "";
    }
    sql += (sql ? "," : prefix) + text;
  }
  if (sql) yield sql + suffix;
}

// Rows as statements. D1 takes 100 kB a statement, so a row with more text than that sends the text beside it.
function* rows(prefix, list) {
  const short = [];
  for (const row of list) {
    const text = tuple(row);
    if (Buffer.byteLength(text) + prefix.length <= STATEMENT) {
      short.push(text);
      continue;
    }
    const long = (cell) => typeof cell === "string" && cell.length > 2000;
    yield { sql: prefix + "(" + row.map((cell) => (long(cell) ? "?" : literal(cell))).join(",") + ")", params: row.filter(long) };
  }
  yield* grouped(prefix, short);
}

function* requests(statements) {
  let list = [],
    bytes = 0;
  for (const one of statements) {
    const size = typeof one === "string" ? one.length : one.sql.length + sum(one.params, (p) => p.length);
    if (list.length && bytes + size > REQUEST) {
      yield list;
      list = [];
      bytes = 0;
    }
    list.push(one);
    bytes += size;
  }
  if (list.length) yield list;
}

const fingerprints = (table, parts) =>
  grouped(
    "REPLACE INTO civic_parts VALUES ",
    parts.map((p) => tuple([table, p.start, p.stop, p.hash, p.rows, p.bytes])),
  );

// The parts of one table as the file was sealed, in the order of their keys: each one stops where the next starts.
function sealed(db, table) {
  const by = new Map(db.prepare("SELECT start,stop,hash,rows,bytes FROM civic_parts WHERE tbl=?").all(table).map((p) => [p.start, p]));
  const parts = [];
  for (let part = by.get(""); part; part = part.stop ? by.get(part.stop) : undefined) parts.push(part);
  if (parts.length !== by.size) throw new Error("The file's fingerprints for " + table + " are not whole. Write the file again.");
  return parts;
}

async function pool(items, width, work) {
  const queue = items.values();
  await Promise.all(
    Array.from({ length: width }, async () => {
      for (const item of queue) await work(item);
    }),
  );
}

async function theirRows(target, t, w) {
  const size = Math.max(1, Math.floor(WINDOW / (w.rows ? w.bytes / w.rows : 200)));
  const all = [];
  for (let from = w.start, after = false; ; after = true) {
    const page = await target.read(
      `SELECT ${fields(t)} FROM ${name(t.table)}${between(t, from, w.stop, after)} ORDER BY ${order(t)} LIMIT ${size}`,
    );
    for (const row of page) all.push(row);
    if (page.length < size) return all;
    from = keyOf(t, page.at(-1));
  }
}

/**
 * Reads what the target holds and works out what to write. Nothing is written here.
 * `trust: false` reads every row and believes no fingerprint. `whole: true` only asks whether the target
 * holds all of it already, and stops reading at the first row that differs: then `differs` is set.
 * `refill` names tables to make again from nothing. `numbers` are the numbers the database the site reads gives
 * its places and the like, when that isn't the target: a file that would number them anew is refused here,
 * before anything is written, whoever calls and whatever the target.
 */
export async function plan(path, target, { trust = true, whole = false, refill = [], numbers } = {}) {
  const db = new DatabaseSync(path, { readOnly: true });
  const steps = { digest: digestOf(path), same: false, marks: false, written: 0, read: 0, older: [], drops: [], creates: [], tables: [], after: [], db };
  const want = objects(db),
    have = (await target.read(SCHEMA)).map(([type, name, tbl_name, sql]) => ({ type, name, tbl_name, sql }));
  const held = (o) => have.some((h) => h.name === o.name && h.type === o.type && h.sql === o.sql);
  const wanted = (o) => want.some((w) => w.name === o.name && w.type === o.type && w.sql === o.sql);
  const has = (table) => have.some((h) => h.type === "table" && h.name === table);
  const said = has("civic_release") ? (await target.read("SELECT digest FROM civic_release")).flat() : [];
  if (trust && said.includes(steps.digest)) return db.close(), { ...steps, same: true };
  const numbered = have.some((h) => h.type === "table" && /pk INTEGER PRIMARY KEY/.test(h.sql));
  const refused = anew(db, numbers ?? (numbered ? await numbersOf(target.read) : {}));
  if (refused) {
    db.close();
    throw new Error(refused);
  }

  // Fingerprints kept in an older shape are thrown away, and every row is read once.
  const older = have.some((h) => h.name === "civic_parts" && h.sql !== PARTS.replace(" IF NOT EXISTS", ""));
  if (older) steps.older = ["DROP TABLE civic_parts"];
  const known = new Map();
  if (has("civic_parts") && !older)
    for (const [tbl, start, stop, hash] of await target.read("SELECT tbl,start,stop,hash FROM civic_parts")) {
      if (!known.has(tbl)) known.set(tbl, new Map());
      known.get(tbl).set(start, stop + "\n" + hash);
    }

  const tables = shapes(db);
  // A table whose shape changed is made again. So is every table with rows that point into it.
  const fresh = new Set([
    ...refill,
    ...tables.filter((t) => !held({ type: "table", name: t.table, sql: t.sql })).map((t) => t.table),
  ]);
  const differs = () => (db.close(), { ...steps, db: undefined, differs: true });
  if (whole && (fresh.size || want.some((w) => !held(w)) || have.some((h) => !OURS.includes(h.name) && h.sql && !wanted(h))))
    return differs();
  for (let grew = true; grew; ) {
    grew = false;
    for (const t of tables)
      if (!fresh.has(t.table) && [...fresh].some((f) => new RegExp(`REFERENCES\\s+"?${f}\\b`, "i").test(t.sql)))
        grew = fresh.add(t.table);
  }
  const gone = have.filter((h) => h.type === "table" && !OURS.includes(h.name) && (fresh.has(h.name) || !wanted(h)));
  for (const h of have.filter((h) => h.type === "view" && !wanted(h))) steps.drops.push(`DROP VIEW ${name(h.name)}`);
  for (const h of have.filter((h) => h.type === "index" && h.sql && !wanted(h)))
    if (!gone.some((g) => g.name === h.tbl_name)) steps.drops.push(`DROP INDEX ${name(h.name)}`);
  for (const h of gone.toReversed()) {
    steps.drops.push(`DROP TABLE ${name(h.name)}`);
  }
  const staying = tables.filter((t) => !fresh.has(t.table)).map((t) => t.table);
  steps.drops.push(`DELETE FROM civic_parts WHERE tbl NOT IN (${staying.map(literal).join(",")})`);
  for (const [table, parts] of known) if (!staying.includes(table)) steps.written += parts.size;

  for (const t of tables) {
    const empty = fresh.has(t.table);
    if (empty) steps.creates.push(t.sql);
    const parts = sealed(db, t.table),
      theirs = (!empty && known.get(t.table)) || new Map();
    const right = (p) => theirs.get(p.start) === p.stop + "\n" + p.hash;
    const todo = parts.filter((p) => !trust || !right(p));
    // Parts side by side are read together, up to what one reply can carry.
    const windows = [];
    for (const part of todo) {
      const last = windows.at(-1);
      if (last && last.stop === part.start && (t.moves || last.bytes + part.bytes < WINDOW)) {
        last.parts.push(part);
        last.stop = part.stop;
        last.bytes += part.bytes;
        last.rows += part.rows;
      } else windows.push({ start: part.start, stop: part.stop, parts: [part], bytes: part.bytes, rows: part.rows });
    }
    const later = want.filter((w) => w.type === "index" && w.tbl_name === t.table && (empty || !held(w)));
    // When so much of a large table differs that making it again writes fewer rows, it is made again.
    // That also keeps the rows waiting to be sent from filling the memory.
    const rows = sum(parts, (p) => p.rows);
    let cost = 0,
      stop = false;
    await pool(windows, target.width ?? 1, async (w) => {
      w.add = [];
      w.put = [];
      w.drop = [];
      if (empty) return (w.written = w.rows * (t.trees - later.length));
      if (stop) return;
      const there = new Map();
      for (const row of await theirRows(target, t, w)) there.set(keyOf(t, row), JSON.stringify(row));
      steps.read += there.size;
      for (const row of localRows(db, t, w.start, w.stop)) {
        const key = keyOf(t, row),
          was = there.get(key);
        there.delete(key);
        if (was === JSON.stringify(row)) continue;
        if (was === undefined) w.add.push(row);
        w.put.push(row);
      }
      for (const key of there.keys()) w.drop.push(JSON.parse(key));
      // D1 counts a row put in once for the table and once for each index, and a row taken out once.
      // In a table that moves, a new row is put in first, under any number, and all get their numbers last.
      w.written = w.drop.length + (w.put.length + (t.moves ? w.add.length : 0)) * t.trees;
      cost += w.written;
      stop ||= (whole && w.written > 0) || (rows >= REFILL && cost > rows * t.trees);
    });
    if (stop && whole) return differs();
    if (stop) return db.close(), plan(path, target, { trust, numbers, refill: [...refill, t.table] });
    // Read in full and found right, with its fingerprints: there is nothing to write for it.
    const work = windows.filter((w) => empty || w.put.length || w.drop.length || !w.parts.every(right));
    const redo = new Set(work.flatMap((w) => w.parts.map((p) => p.start))),
      mine = new Set(parts.map((p) => p.start));
    const stale = [...theirs.keys()].filter((start) => !mine.has(start) || redo.has(start));
    const touched = work.some((w) => empty || w.put.length || w.drop.length);
    steps.written += sum(work, (w) => w.written) + redo.size + stale.length;
    if (work.length || stale.length) steps.tables.push({ t, empty, windows: work, stale, touched });
    for (const w of later) {
      steps.after.push(w.sql);
      steps.written += rows;
    }
  }
  for (const w of want.filter((w) => w.type === "view" && !held(w))) steps.after.push(w.sql);
  // Nothing but fingerprints is missing: the rows are right already, and whoever reads them can go on reading.
  steps.marks = !steps.creates.length && !steps.after.length && steps.drops.length === 1 && !steps.tables.some((t) => t.touched);
  return steps;
}

const insert = (t, columns = t.columns) => `REPLACE INTO ${name(t.table)}(${fields(t, columns)}) VALUES `;
const bare = (t) => t.columns.filter((c) => c !== "rowid");

/**
 * Writes what the plan found, and returns the rows written. Stopped anywhere, the next plan finds what
 * is left: a part says it is right only in the request that makes it so.
 */
export async function apply(steps, target) {
  if (steps.same) return 0;
  const { db } = steps;
  let written = 0;
  const send = async (list) => (written += await target.write([LATER, ...list]));
  const sendAll = async (statements, last = []) => {
    let waiting;
    for (const list of requests(statements)) {
      if (waiting) await send(waiting);
      waiting = list;
    }
    if (waiting || last.length) await send([...(waiting ?? []), ...last]);
  };
  // First nothing claims that the parts to be changed are right.
  const doubt = steps.tables.flatMap(({ t, stale }) => [
    ...grouped(`DELETE FROM civic_parts WHERE tbl=${literal(t.table)} AND start IN (`, stale.map(literal), ")"),
  ]);
  for (const list of requests([...steps.older, PARTS, RELEASE, ...(steps.marks ? [] : ["DELETE FROM civic_release"]), ...steps.drops, ...steps.creates, ...doubt]))
    await send(list);

  // Rows that others point at go in first and come out last, so no request leaves a row pointing at nothing.
  for (const { t, empty, windows } of steps.tables)
    for (const w of windows) {
      const done = empty || (!t.moves && !w.drop.length) ? [...fingerprints(t.table, w.parts)] : [];
      if (empty) await sendAll(rows(insert(t), localRows(db, t, w.start, w.stop)), done);
      else if (t.moves) await sendAll(rows(insert(t, bare(t)), w.add.map((row) => row.slice(1))));
      else await sendAll(rows(insert(t), w.put), done);
    }
  for (const { t, windows } of steps.tables.toReversed())
    for (const w of windows.filter((w) => w.drop.length))
      await sendAll(
        grouped(`DELETE FROM ${name(t.table)} WHERE ${keys(t)} IN (${t.key.length === 1 ? "" : "VALUES "}`, w.drop.map((key) => (t.key.length === 1 ? literal(key[0]) : tuple(key))), ")"),
        t.moves ? [] : [...fingerprints(t.table, w.parts)],
      );
  // Now only rows that stay are left, so each can take its number, in one request for the table.
  for (const { t, windows } of steps.tables.filter((s) => s.t.moves && !s.empty)) {
    const list = [...rows(insert(t), windows.flatMap((w) => w.put)), ...fingerprints(t.table, windows.flatMap((w) => w.parts))];
    if (sum(list, (one) => (one.sql ?? one).length) > 8_000_000) throw new Error(`Too many rows of ${t.table} changed their order to send at once.`);
    await send(list);
  }
  for (const sql of steps.after) await send([sql]);

  for (const { t, windows } of steps.tables)
    await pool(windows.filter((w) => w.written), target.width ?? 1, async (w) => {
      const read = [...cut(t, await theirRows(target, t, w), w.start)].map((p) => p.hash).join();
      if (read !== w.parts.map((p) => p.hash).join()) throw new Error(`${t.table} did not come out right from ${w.start || "the start"}.`);
    });
  const marks = (rows) => rows.map((row) => row.join("\n")).sort().join("\n");
  const local = db.prepare("SELECT tbl,start,stop,hash FROM civic_parts");
  local.setReturnArrays(true);
  if (marks(await target.read("SELECT tbl,start,stop,hash FROM civic_parts")) !== marks(local.all()))
    throw new Error("The fingerprints do not match the file.");
  const schema = (list) => JSON.stringify(list.filter((o) => !OURS.includes(o[1])).map((o) => o.join("\n")).sort());
  const mine = db.prepare(SCHEMA);
  mine.setReturnArrays(true);
  if (schema(await target.read(SCHEMA)) !== schema(mine.all())) throw new Error("The tables do not match the file.");
  // Fingerprints say what was written. This counts what is there, in one request: a table that lost rows some
  // other way would keep its fingerprints, and the server would read it as whole.
  const tables = shapes(db).map((t) => t.table);
  const [theirs = []] = tables.length ? await target.read(`SELECT ${tables.map((t) => `(SELECT count(*) FROM ${name(t)})`).join(",")}`) : [];
  for (const [i, table] of tables.entries()) {
    const rows = db.prepare(`SELECT count(*) n FROM ${name(table)}`).get().n;
    if (theirs[i] === rows) continue;
    await send([`DELETE FROM civic_parts WHERE tbl=${literal(table)}`]);
    throw new Error(
      `Nothing was switched, because ${table} has ${theirs[i]} rows in the database and ${rows} in the build: its fingerprints are thrown away, so the next publish reads every row of it and puts it right.`,
    );
  }
  await send([`INSERT INTO civic_release VALUES (${literal(steps.digest)})`]);
  db.close();
  return written;
}

/** A D1 database of the local simulator. */
export const local = (d1) => ({
  read: (sql) => d1.prepare(sql).raw(),
  write: async (list) =>
    sum(
      await d1.batch(list.map((one) => (typeof one === "string" ? d1.prepare(one) : d1.prepare(one.sql).bind(...one.params)))),
      (r) => r.meta.rows_written,
    ),
});

/** A D1 database at Cloudflare, through the command line's own sign-in. Each request is one transaction. */
export function remote(id, env = process.env) {
  const run = promisify(execFile);
  const cf = async (command, list) => {
    const folder = mkdtempSync(join(tmpdir(), "civic-"));
    try {
      const file = join(folder, "request.json");
      writeFileSync(file, JSON.stringify(list.map((one) => (typeof one === "string" ? { sql: one } : one))));
      for (let attempt = 1; ; attempt++)
        try {
          const { stdout } = await run("cf", ["d1", command, id, "--batch:file", file], { env, maxBuffer: 256 * 1024 * 1024 });
          return JSON.parse(stdout);
        } catch (error) {
          // A write that failed did nothing, because a request is one transaction. So it can go again.
          if (attempt === (tooFast(error) ? 10 : 4)) throw new Error(String(error.stderr).slice(0, 800));
          await delay(tooFast(error) ? 60_000 : attempt * 3000);
        }
    } finally {
      rmSync(folder, { recursive: true });
    }
  };
  const used = { read: 0, written: 0 };
  return {
    width: 4,
    used,
    read: async (sql) => {
      const [reply] = await cf("raw", [sql]);
      used.read += reply.meta.rows_read;
      return reply.results.rows;
    },
    write: async (list) => {
      const written = sum(await cf("query", list), (r) => r.meta.rows_written);
      used.written += written;
      return written;
    },
  };
}
