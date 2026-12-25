import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { Miniflare } from "miniflare";

// Small parts and small requests, so that a few hundred rows cross every edge a few million would.
Object.assign(process.env, { SYNC_PART: "8", SYNC_WINDOW: "900", SYNC_REQUEST: "700", SYNC_STATEMENT: "260", SYNC_REFILL: "100" });
const { apply, local, plan, seal } = await import("../scripts/sync.mjs");
const { numbersOf } = await import("../scripts/numbers.mjs");

const folder = mkdtempSync(join(tmpdir(), "civic-sync-"));
const mf = new Miniflare({
  cf: false,
  enableDevRegistry: false,
  workers: [
    {
      config: {
        name: "sync",
        compatibilityDate: "2026-12-17",
        manifest: { mainModule: "m.js", modules: { "m.js": { type: "esm", contents: "export default {}" } } },
        env: Object.fromEntries(
          ["A", "B", "C", "D"].map((name, i) => [name, { type: "d1", id: `00000000-0000-4000-8000-00000000000${i}` }]),
        ),
      },
    },
  ],
});
test.after(async () => {
  await mf.dispose();
  rmSync(folder, { recursive: true });
});

let seed = 20261224;
const random = (n) => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) % n;
const pick = (list) => list[random(list.length)];

// A small state: sources that measures point at, measures that figures point at, places with a second
// unique name, a list in the order it was filled, and one table of long text.
function world() {
  const w = { sources: new Map(), measures: new Map(), figures: new Map(), places: [], leads: [], long: new Map() };
  for (let i = 0; i < 12; i++) add(w);
  for (let i = 0; i < 60; i++) w.places.push("place-" + i);
  for (let i = 0; i < 40; i++) w.leads.push("lead " + i);
  for (let i = 0; i < 3; i++) w.long.set("long-" + i, "x".repeat(90_000 + i));
  return w;
}
function add(w) {
  const source = "s/" + random(100000).toString(36);
  w.sources.set(source, "Title " + random(1000));
  for (let m = 0; m < 1 + random(3); m++) {
    const measure = source + "/m" + m;
    w.measures.set(measure, source);
    for (let g = 0; g < 5 + random(30); g++) w.figures.set(`g${random(40)}|${measure}|20${10 + random(15)}`, random(1e9) / 7);
  }
}
function drop(w, source) {
  w.sources.delete(source);
  for (const [measure, of] of w.measures)
    if (of === source) {
      w.measures.delete(measure);
      for (const key of w.figures.keys()) if (key.split("|")[1] === measure) w.figures.delete(key);
    }
}
const changes = [
  (w) => add(w),
  (w) => drop(w, pick([...w.sources.keys()])),
  (w) => w.figures.set(pick([...w.figures.keys()]), random(1e6) / 3),
  (w) => w.sources.set(pick([...w.sources.keys()]), "Renamed " + random(1000)),
  (w) => w.places.splice(random(w.places.length), 0, "new-" + random(100000)),
  (w) => w.places.splice(random(w.places.length), 1),
  (w) => w.leads.splice(random(w.leads.length), 0, "found " + random(100000)),
  (w) => w.leads.splice(random(w.leads.length), 1),
  (w) => w.long.set(pick([...w.long.keys()]), "y".repeat(85_000 + random(90_000))),
  (w) => {
    for (let i = 0; i < 3; i++) add(w);
    drop(w, pick([...w.sources.keys()]));
    drop(w, pick([...w.sources.keys()]));
  },
];

const shape = {
  first: `CREATE TABLE figures(government_id TEXT NOT NULL, measure_id TEXT NOT NULL REFERENCES measures(id), period TEXT NOT NULL,
    value REAL NOT NULL, PRIMARY KEY(government_id,measure_id,period)) WITHOUT ROWID`,
  wider: `CREATE TABLE figures(government_id TEXT NOT NULL, measure_id TEXT NOT NULL REFERENCES measures(id), period TEXT NOT NULL,
    value REAL NOT NULL, status TEXT, PRIMARY KEY(government_id,measure_id,period)) WITHOUT ROWID`,
};
let files = 0;
function write(w, { figures = shape.first, index = "CREATE INDEX by_measure ON figures(measure_id,period)", extra = "" } = {}) {
  const path = join(folder, ++files + ".db");
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA foreign_keys=ON; BEGIN;
    CREATE TABLE sources(id TEXT PRIMARY KEY, title TEXT NOT NULL);
    CREATE TABLE measures(id TEXT PRIMARY KEY, source_id TEXT NOT NULL REFERENCES sources(id));
    ${figures}; ${index};
    CREATE TABLE towns(pk INTEGER PRIMARY KEY, id TEXT UNIQUE, name TEXT);
    CREATE TABLE leads(title TEXT);
    CREATE TABLE long(id TEXT PRIMARY KEY, body TEXT) WITHOUT ROWID;
    CREATE VIEW totals AS SELECT measure_id, sum(value) AS total FROM figures GROUP BY measure_id; ${extra}`);
  const put = (table, rows) => {
    for (const row of rows) db.prepare(`INSERT INTO ${table} VALUES (${row.map(() => "?").join(",")})`).run(...row);
  };
  put("sources", [...w.sources].sort());
  put("measures", [...w.measures].sort());
  put(
    "figures",
    [...w.figures].map(([key, value]) => [...key.split("|"), value, ...(figures === shape.wider ? ["final"] : [])]),
  );
  // Numbered in order, so one more in the middle moves all that follow. A national table that did that would be refused.
  put("towns", w.places.map((id, i) => [i + 1, id, id.toUpperCase()]));
  put("leads", w.leads.map((title) => [title]));
  put("long", [...w.long]);
  db.exec("COMMIT");
  db.close();
  seal(path);
  return path;
}

const dump = "SELECT type,name,sql FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%' AND name NOT LIKE '\\_cf%' ESCAPE '\\' AND name NOT LIKE 'civic\\_%' ESCAPE '\\' ORDER BY name";
async function same(path, d1) {
  const db = new DatabaseSync(path, { readOnly: true });
  const mine = (sql) => {
    const s = db.prepare(sql);
    s.setReturnArrays(true);
    return s.all();
  };
  const schema = mine(dump);
  assert.deepEqual(await d1.prepare(dump).raw(), schema);
  for (const [type, name, sql] of schema) {
    if (type !== "table") continue;
    const rows = `SELECT ${/WITHOUT ROWID$/.test(sql) ? "" : "rowid,"}* FROM ${name}`;
    assert.deepEqual(await d1.prepare(rows).raw(), mine(rows), name);
  }
  assert.equal(await d1.prepare("PRAGMA foreign_key_check").raw().then((r) => r.length), 0);
  db.close();
}

test("a database that follows a week of changes is the one filled from nothing", async () => {
  const d1 = await mf.getD1Database("A"),
    target = local(d1),
    w = world();
  let path = write(w);
  const filled = await apply(await plan(path, target), target);
  await same(path, d1);
  assert.equal((await plan(path, target)).same, true, "a second publish of the same thing reads one row and writes none");

  let most = 0;
  for (let round = 0; round < 60; round++) {
    pick(changes)(w);
    path = write(w);
    const steps = await plan(path, target);
    const estimate = steps.written;
    const written = await apply(steps, target);
    await same(path, d1);
    assert.ok(written <= estimate + 12, `said ${estimate}, wrote ${written}`);
    most = Math.max(most, written);
  }
  assert.ok(most < filled / 2, `one change wrote ${most}, a fill ${filled}`);

  const fresh = await mf.getD1Database("B");
  await apply(await plan(path, local(fresh)), local(fresh));
  for (const table of ["sources", "measures", "figures", "towns", "leads", "long", "civic_parts", "civic_release"])
    assert.deepEqual(
      await d1.prepare(`SELECT * FROM ${table}`).raw(),
      await fresh.prepare(`SELECT * FROM ${table}`).raw(),
      table,
    );
});

test("a publish stopped anywhere goes on from there", async () => {
  const d1 = await mf.getD1Database("C"),
    target = local(d1),
    w = world();
  await apply(await plan(write(w), target), target);
  for (let round = 0; round < 25; round++) {
    for (let i = 0; i < 4; i++) pick(changes)(w);
    const path = write(w);
    let left = 1 + random(12);
    const stops = {
      read: target.read,
      write: (list) => {
        if (!left--) throw new Error("stopped");
        return target.write(list);
      },
    };
    const stopped = await apply(await plan(path, stops), stops).then(
      () => false,
      (error) => error.message === "stopped" || Promise.reject(error),
    );
    if (stopped) {
      assert.deepEqual(await d1.prepare("SELECT digest FROM civic_release").raw(), [], "half a publish never says it is whole");
      await apply(await plan(path, target), target);
    }
    await same(path, d1);
  }
});

test("a new shape rewrites only the tables it touches, and what points into them", async () => {
  const d1 = await mf.getD1Database("D"),
    target = local(d1),
    w = world();
  const filled = await apply(await plan(write(w), target), target);
  const tables = async (path) => (await plan(path, target)).tables.filter((t) => t.touched).map((t) => t.t.table);

  let path = write(w, { figures: shape.wider });
  assert.deepEqual(await tables(path), ["figures"]);
  assert.ok((await apply(await plan(path, target), target)) < filled);
  await same(path, d1);

  path = write(w, { figures: shape.wider, index: "CREATE INDEX by_period ON figures(period,measure_id)" });
  let steps = await plan(path, target);
  assert.deepEqual([steps.tables.filter((t) => t.touched).length, steps.after.length], [0, 1]);
  await apply(steps, target);
  await same(path, d1);

  path = write(w, { extra: "CREATE TABLE extra(id INTEGER PRIMARY KEY, note TEXT); INSERT INTO extra VALUES (1,'one'),(2,'two');" });
  await apply(await plan(path, target), target);
  await same(path, d1);
  path = write(w);
  await apply(await plan(path, target), target);
  await same(path, d1);

  // Somebody changed a row by hand. The fingerprints still say all is well, and a full reading finds it.
  await d1.prepare("UPDATE towns SET name='wrong' WHERE pk=7").run();
  assert.equal((await plan(path, target)).same, true);
  steps = await plan(path, target, { trust: false });
  assert.deepEqual(steps.tables.filter((t) => t.touched).map((t) => t.t.table), ["towns"]);
  await apply(steps, target);
  await same(path, d1);
  steps = await plan(path, target, { trust: false });
  assert.deepEqual([steps.tables.length, steps.written], [0, 0], "a full reading of a database that is right writes nothing");

  // Asked only whether it holds all of this, it says no at the first row that differs, and yes after reading all.
  assert.equal((await plan(path, target, { trust: false, whole: true })).marks, true);
  w.figures.set([...w.figures.keys()].at(-1), 1.5);
  w.sources.set([...w.sources.keys()].sort()[0], "Changed first");
  const next = write(w);
  let reads = 0;
  const counted = { read: (sql) => (reads++, target.read(sql)) };
  assert.equal((await plan(next, counted)).tables.filter((t) => t.touched).length, 2);
  const all = reads;
  reads = 0;
  assert.equal((await plan(next, counted, { whole: true })).differs, true);
  assert.ok(reads < all, `stopped after ${reads} reads, not ${all}`);

  // When most of a large table differs, taking rows out and putting them in costs more than making it again.
  w.figures = new Map([...w.figures].map(([key, value]) => ["x" + key, value]));
  path = write(w);
  steps = await plan(path, target);
  assert.ok(steps.creates.some((sql) => sql.startsWith("CREATE TABLE figures")), "figures is made again");
  const said = steps.written;
  assert.ok(said < w.figures.size * 3, `said ${said} for ${w.figures.size} figures, which is no less than changing each row`);
  const wrote = await apply(steps, target);
  assert.ok(wrote <= said + 12, `said ${said}, wrote ${wrote}`);
  await same(path, d1);
});

// Needs the made-up country that `npm run fixture` writes.
test("a build that numbers the national data another way keeps the numbers the site has", { skip: !existsSync(".local/us.db") }, async () => {
  const build = join(folder, "build");
  mkdirSync(build);
  cpSync(".local/us.db", join(build, "us.db"));
  const load = (name, env = {}) => {
    const path = join(folder, name);
    execFileSync(process.execPath, ["scripts/load.mjs", "--file", "us", path], { env: { ...process.env, MCP_BUILD: build, ...env } });
    return path;
  };
  const reader = (path) => {
    const db = new DatabaseSync(path, { readOnly: true });
    return (sql) => {
      const statement = db.prepare(sql);
      statement.setReturnArrays(true);
      return statement.all();
    };
  };
  const site = load("site.db");

  // The next build meets a new category first, so every category after it gets the next number, in every figure.
  const db = new DatabaseSync(join(build, "us.db"));
  const figures = db.prepare("SELECT count(*) n FROM observations").get().n;
  db.exec(`PRAGMA foreign_keys=OFF; BEGIN;
    UPDATE categories SET pk=-pk-1; UPDATE categories SET pk=-pk; INSERT INTO categories VALUES (1,'A new category');
    UPDATE observations SET category=-category-1; UPDATE observations SET category=-category; COMMIT`);
  db.close();

  const moved = load("moved.db");
  // Left alone, every figure would be written again. So such a file is refused, before anything is written.
  assert.ok(figures > 100_000);
  await assert.rejects(plan(moved, { read: reader(site) }), /^Error: Nothing was written, because \d+ categories have another number in this file than in the database the site reads/);

  const keys = join(folder, "keys.json");
  writeFileSync(keys, JSON.stringify(await numbersOf(reader(site))));
  const kept = load("kept.db", { CIVIC_KEYS: keys });
  const steps = await plan(kept, { read: reader(site) });
  assert.deepEqual(steps.tables.filter((t) => t.touched).map((t) => t.t.table), ["categories"]);
  assert.ok(steps.written < 20, `kept numbers still wrote ${steps.written}`);
  const said = `SELECT p.id,m.id,f.category,f.period_type,f.period,f.value,f.status FROM figures f
    JOIN places p ON p.pk=f.place JOIN measures m ON m.pk=f.measure ORDER BY 1,2,3,4,5`;
  assert.deepEqual(reader(kept)(said), reader(moved)(said), "every figure says what the build said");
});
