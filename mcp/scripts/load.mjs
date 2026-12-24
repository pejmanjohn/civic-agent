import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { setTimeout as delay } from "node:timers/promises";
import { Miniflare } from "miniflare";
import { databases, liveId, liveTables, localPair, state } from "./local.ts";
import { indexNames } from "./names.mjs";

const mode = process.argv[2];
const target = process.argv[3];
const fixture = mode === "--fixture";
const code = (mode === "--remote" ? process.argv[4] : target) ?? "wa";
if (![undefined, "--fixture", "--remote", "--hash", "--local"].includes(mode) || !/^[a-z]{2}$/.test(code))
  throw new Error("Use --fixture, --local <code>, --hash <code> or --remote <id> <code>.");
if (!mode || (fixture && !target)) {
  for (const name of fixture ? ["wa", "us"] : Object.keys(databases))
    execFileSync(process.execPath, ["scripts/load.mjs", fixture ? "--fixture" : "--local", name], {
      stdio: "inherit",
    });
  process.exit(0);
}
const { lookups: localId, queries: sqlId } = localPair(code);
const national = code === "us";
const folder = process.env.MCP_BUILD || "../build";
const path = fixture ? (national ? ".local/us.db" : ".local/fixture.db") : join(folder, code + ".db");
const db = new DatabaseSync(path, { readOnly: true });
const names = new DatabaseSync(":memory:");
if (national) {
  indexNames(names, db.prepare("SELECT id,name,kind FROM places ORDER BY id").iterate().map(Object.values));
}
const snapshot =
  code !== "wa"
    ? { pages: [], slugs: {}, prices: [] }
    : JSON.parse(
        execFileSync("python3", ["-I", "-B", "scripts/snapshot.py", path], {
          encoding: "utf8",
          maxBuffer: 32 * 1024 * 1024,
        }),
      );
if (code === "wa" && snapshot.label !== "Name withheld (may be a person)")
  throw new Error("Privacy label changed. Check the Worker before loading.");
const excluded = national ? ["cards", "coverage", "links"] : [];
const filters = national
  ? {
      sources: " WHERE id LIKE 'us/%'",
      measures: " WHERE id LIKE 'us/%'",
      entries: " WHERE source IN (SELECT pk FROM sources WHERE id LIKE 'us/%')",
    }
  : {};
// Source keys in the build depend on folder order. Number the national rows
// separately so adding a town leaves every national reference unchanged.
function nationalKeys(table) {
  if (!national) return;
  return new Map(
    db
      .prepare("SELECT pk FROM " + table + filters[table] + " ORDER BY pk")
      .all()
      .map(({ pk }, i) => [pk, i + 1]),
  );
}
const sourceKeys = nationalKeys("sources"),
  measureKeys = nationalKeys("measures");
const tables = db
  .prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY rowid")
  .all()
  .map((row) => row.name)
  .filter((t) => !excluded.includes(t));
const counts = Object.fromEntries(
  tables.map((t) => [t, db.prepare("SELECT count(*) n FROM " + t + (filters[t] ?? "")).get().n]),
);
const indexes = ["name_index"];
if (national) for (const t of indexes) counts[t] = names.prepare("SELECT count(*) n FROM " + t).get().n;
if (code === "wa" && !counts.figures) throw new Error("No Washington figures to load.");
const groups =
  code === "wa" && !fixture
    ? JSON.parse(readFileSync("../places/wa/payments/vendor_aliases.json", "utf8"))
    : [];
const derived = [
  "measure_links",
  "price_indexes",
  "vendor_pages",
  "answers",
  "vendor_aliases",
  "payments_by_year",
  "payments_by_agency",
  "payments_by_category",
  "payments_by_vendor",
  "vendor_totals",
  "catalogue",
  "payment_periods",
  "payment_sizes",
  "figure_sizes",
  "category_sizes",
  "vendor_grams",
  "answer_words",
  "agency_words",
];

// A leading wildcard cannot use SQLite's prefix index. Keep a short posting
// list for each selective three-character sequence, keyed to the raw vendor id.
// Overfull lists are omitted entirely. The reader must choose another sequence
// or ask for a longer pattern. Never return a partial list as a complete match.
function* vendorIndex() {
  const names = new Map(groups.flatMap((g) => g.raw_names.map((n) => [n, g.display_name])));
  const postings = new Map();
  for (const { id, name } of db.prepare("SELECT id,name FROM vendors").iterate()) {
    const text = (mode === "--fixture" ? name : (names.get(name) ?? name)).replace(/[A-Z]/g, (c) =>
      c.toLowerCase(),
    );
    const seen = new Set();
    for (const match of text.matchAll(/(?=([a-z0-9]{3}))/g)) {
      const gram = match[1];
      if (seen.has(gram)) continue;
      seen.add(gram);
      const ids = postings.get(gram) ?? [];
      if (ids.length <= 2000) ids.push(id);
      postings.set(gram, ids);
    }
  }
  yield "CREATE TABLE vendor_grams(gram TEXT PRIMARY KEY,ids TEXT NOT NULL,n INTEGER NOT NULL) WITHOUT ROWID";
  const start = "INSERT INTO vendor_grams VALUES ";
  let sql = start;
  for (const [gram, ids] of postings) {
    if (ids.length > 2000) continue;
    const tuple = `('${gram}','[${ids.join(",")}]',${ids.length})`;
    if (sql.length + tuple.length > 80000) {
      yield sql;
      sql = start;
    }
    sql += (sql === start ? "" : ",") + tuple;
  }
  if (sql !== start) yield sql;
}

function literal(value) {
  if (value === null) return "NULL";
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value !== "string" || value.includes("\0")) throw new Error("Unexpected cell in snapshot.");
  return "'" + value.replaceAll("'", "''") + "'";
}

// Bytes a part takes in a reply, which holds it as text inside JSON. The server refuses replies over 20,000.
const replyLimit = 19000;
const replyBytes = (part) => Buffer.byteLength(JSON.stringify(JSON.stringify(part)));

// A list too long for one reply is split into several, in order.
function split(list) {
  const pieces = [[]];
  for (const item of list) {
    if (pieces.at(-1).length && replyBytes([...pieces.at(-1), item]) > replyLimit) pieces.push([]);
    pieces.at(-1).push(item);
  }
  return pieces;
}

function answerInsert(page) {
  const { slug, inputs } = page.summary;
  const parts = { body: null, outside: null, notes: null };
  const moveOut = (name) => {
    parts[name] = split(page[name]);
    delete page[name];
    page[name + "_ids"] = parts[name].map((_, i) => `answer:${slug}:${name}:${i + 1}`);
  };
  if (replyBytes(page) > replyLimit) {
    moveOut("body");
    page.input_key =
      "Expand each periods array in order. Figure inputs are zero-based positions in that expanded list.";
    const positions = new Map(inputs.map((key, i) => [JSON.stringify(key), i]));
    const compact = [];
    for (const key of inputs) {
      const last = compact.at(-1);
      if (!key.measure_id) compact.push(key);
      else if (last?.measure_id === key.measure_id && last.period_type === key.period_type)
        last.periods.push(key.period);
      else compact.push({ measure_id: key.measure_id, period_type: key.period_type, periods: [key.period] });
    }
    page.summary.inputs = compact;
    for (const [name, f] of Object.entries(page.figures)) {
      const refs = f.inputs.map((key) => positions.get(JSON.stringify(key)));
      if (refs.includes(undefined)) throw new Error("Missing input for " + slug);
      page.figures[name] = {
        value: f.value,
        source_id: f.source_id,
        inputs: refs,
        calculation: f.calculation,
      };
    }
  }
  for (const name of ["outside", "notes"]) if (replyBytes(page) > replyLimit) moveOut(name);
  for (const reply of [page, ...Object.values(parts).flatMap((pieces) => pieces ?? [])])
    if (replyBytes(reply) > replyLimit) throw new Error(`A part of ${slug} is too long for one reply.`);
  const columns = Object.values(parts).map((p) => (p ? literal(JSON.stringify(p)) : "NULL"));
  const sql = `INSERT INTO answers VALUES (${literal(slug)},${literal(JSON.stringify(page.summary))},${literal(JSON.stringify(page))},${columns.join(",")})`;
  if (Buffer.byteLength(sql) > 80000) throw new Error("Answer exceeds the import limit: " + slug);
  return sql;
}
const createAnswers =
  "CREATE TABLE answers(slug TEXT PRIMARY KEY,summary TEXT NOT NULL,document TEXT NOT NULL,body TEXT,outside TEXT,notes TEXT)";
const answerStatements = snapshot.pages.map(answerInsert);

function* copy(from, tables) {
  const schema = from.prepare("SELECT sql FROM main.sqlite_schema WHERE name = ?");
  for (const table of tables) {
    yield schema.get(table).sql;
    const prefix = `INSERT INTO ${table} VALUES `;
    let sql = prefix;
    let bytes = prefix.length;
    for (const row of from.prepare("SELECT * FROM " + table + (filters[table] ?? "")).iterate()) {
      if (national) {
        if (table === "sources") row.pk = sourceKeys.get(row.pk);
        if (table === "measures") row.pk = measureKeys.get(row.pk);
        if (table === "measures" || table === "entries") row.source = sourceKeys.get(row.source);
        if (table === "observations" || table === "notes") row.measure = measureKeys.get(row.measure);
      }
      const tuple = "(" + Object.values(row).map(literal).join(",") + ")";
      const size = Buffer.byteLength(tuple) + 1;
      if (size + prefix.length > 80000) throw new Error(`Oversized row in ${table}`);
      if (size + bytes > 80000) {
        yield sql;
        sql = prefix;
        bytes = prefix.length;
      }
      sql += (sql === prefix ? "" : ",") + tuple;
      bytes += size;
    }
    if (sql !== prefix) yield sql;
  }
  for (const { sql, tbl_name } of from
    .prepare("SELECT sql,tbl_name FROM main.sqlite_schema WHERE type='index' AND sql IS NOT NULL")
    .iterate())
    if (tables.includes(tbl_name)) yield sql;
}

function* statements(local) {
  if (local) {
    if (!national) yield "DROP VIEW IF EXISTS payments";
    else {
      yield "DROP VIEW IF EXISTS figures";
    }
    if (!national) for (const table of derived) yield `DROP TABLE IF EXISTS ${table}`;
    for (const table of [...excluded, ...tables.toReversed()]) yield `DROP TABLE IF EXISTS ${table}`;
  }
  yield* copy(db, tables);
  if (national) {
    if (local) for (const t of indexes) yield "DROP TABLE IF EXISTS " + t;
    yield* copy(names, indexes);
    yield db.prepare("SELECT sql FROM sqlite_schema WHERE type='view' AND name='figures'").get().sql;
    yield "CREATE INDEX period_label ON periods(period,period_type)";
    return;
  }
  yield "CREATE TABLE measure_links(id TEXT PRIMARY KEY,same_as TEXT NOT NULL) WITHOUT ROWID";
  if (!fixture && existsSync(join(folder, "us.db"))) {
    const us = new DatabaseSync(join(folder, "us.db"), { readOnly: true });
    for (const { id, same_as } of us
      .prepare("SELECT id,same_as FROM measures WHERE id LIKE ? AND same_as<>'' ORDER BY id")
      .iterate(code + "/%"))
      yield "INSERT INTO measure_links VALUES (" + literal(id) + "," + literal(same_as) + ")";
    us.close();
  }
  yield "CREATE INDEX place_kinds ON governments(kind COLLATE NOCASE,id)";
  yield "CREATE INDEX government_kind ON governments(kind,id)";
  yield "CREATE INDEX government_county ON governments(county COLLATE NOCASE)";
  yield "CREATE INDEX government_detail ON governments(detail COLLATE NOCASE)";
  yield "CREATE INDEX measure_names ON measures(id COLLATE NOCASE)";
  yield "CREATE INDEX agency_codes ON agencies(code COLLATE NOCASE)";
  yield "CREATE INDEX agency_names ON agencies(name COLLATE NOCASE)";
  yield "CREATE INDEX payment_categories ON payment_kinds(category COLLATE NOCASE)";
  yield "CREATE INDEX payment_subcategories ON payment_kinds(subcategory COLLATE NOCASE)";
  yield "CREATE INDEX place_labels ON governments(name COLLATE NOCASE)";
  yield "CREATE INDEX place_ids ON governments(id COLLATE NOCASE)";
  yield "CREATE INDEX short_measures ON measures(substr(id,length(source_id)+2))";
  yield "CREATE INDEX series_notes ON notes(measure_id,category,kind,period,government_id)";
  yield "CREATE TABLE price_indexes(kind TEXT,period TEXT,cpi REAL,status TEXT,note TEXT,PRIMARY KEY(kind,period)) WITHOUT ROWID";
  if (snapshot.prices.length)
    yield (
      "INSERT INTO price_indexes VALUES " +
      snapshot.prices.map((p) => "(" + p.map(literal).join(",") + ")").join(",")
    );
  yield createAnswers;
  yield* answerStatements;
  yield "CREATE TABLE answer_words(word TEXT,slug TEXT,PRIMARY KEY(word,slug)) WITHOUT ROWID";
  for (const {
    summary: { slug, question },
  } of snapshot.pages)
    for (const word of new Set((slug + " " + question).toLowerCase().match(/[a-z0-9]{3,}/g)))
      yield "INSERT INTO answer_words VALUES (" + literal(word) + "," + literal(slug) + ")";
  yield "CREATE TABLE agency_words(word TEXT,id INTEGER,PRIMARY KEY(word,id)) WITHOUT ROWID";
  if (code === "wa")
    for (const { id, name } of db.prepare("SELECT id,name FROM agencies").iterate())
      for (const word of new Set(name.toLowerCase().match(/[a-z0-9]{3,}/g)))
        yield "INSERT INTO agency_words VALUES (" + literal(word) + "," + id + ")";
  yield "CREATE TABLE vendor_pages(vendor TEXT PRIMARY KEY,slug TEXT NOT NULL) WITHOUT ROWID";
  const slugs = Object.entries(snapshot.slugs);
  for (let i = 0; i < slugs.length; i += 200)
    yield (
      "INSERT INTO vendor_pages VALUES " +
      slugs
        .slice(i, i + 200)
        .map(([n, s]) => `(${literal(n)},${literal(s)})`)
        .join(",")
    );
  yield "CREATE TABLE vendor_aliases(raw_vendor TEXT PRIMARY KEY, vendor TEXT NOT NULL)";
  if (mode !== "--fixture")
    for (const { display_name, raw_names } of groups)
      yield (
        "INSERT INTO vendor_aliases VALUES " +
        raw_names.map((name) => `(${literal(name)},${literal(display_name)})`).join(",")
      );
  if (code !== "wa") yield "CREATE INDEX IF NOT EXISTS empty_agencies ON agencies(code)";
  yield "ALTER TABLE vendors ADD COLUMN vendor TEXT";
  yield "UPDATE vendors SET vendor=coalesce((SELECT vendor FROM vendor_aliases WHERE raw_vendor=vendors.name),name)";
  yield "CREATE INDEX grouped_vendor ON vendors(vendor)";
  yield "CREATE INDEX alias_group ON vendor_aliases(vendor)";
  yield* vendorIndex();
  yield `CREATE VIEW payments AS SELECT p.fiscal_year,a.code AS agency_code,a.name AS agency,
    k.category,k.subcategory,v.vendor,v.name AS raw_vendor,p.amount,p.payments
    FROM payment_rows p JOIN agencies a ON a.id=p.agency_id JOIN payment_kinds k ON k.id=p.kind_id
    JOIN vendors v ON v.id=p.vendor_id`;
  yield "CREATE INDEX IF NOT EXISTS payment_year ON payment_rows(fiscal_year)";
  yield "CREATE INDEX figure_period ON figures(period)";
  yield "CREATE INDEX by_place_period ON figures(government_id,period)";
  yield "CREATE UNIQUE INDEX figure_series ON figures(measure_id,category,period,government_id)";
  yield "CREATE TABLE category_sizes AS SELECT measure_id,category,period,count(*) n FROM figures GROUP BY measure_id,category,period";
  yield "CREATE UNIQUE INDEX category_slice ON category_sizes(measure_id,category,period)";

  yield `CREATE TABLE catalogue AS SELECT government_id,measure_id,
    json_group_array(json_array(category,period_type,period,status)) AS entries
    FROM (SELECT government_id,measure_id,category,period_type,max(period) AS period,status FROM figures
    GROUP BY government_id,measure_id,category,period_type) GROUP BY government_id,measure_id`;
  yield "CREATE INDEX catalogue_government ON catalogue(government_id,measure_id)";
  yield "CREATE TABLE figure_sizes(field TEXT, value TEXT, measure TEXT, n INTEGER, PRIMARY KEY(field,value,measure)) WITHOUT ROWID";
  for (const field of ["government_id", "period", "measure_id"]) {
    yield `INSERT INTO figure_sizes SELECT '${field}',${field},'',count(*) FROM figures GROUP BY ${field}`;
    if (field !== "measure_id")
      yield `INSERT INTO figure_sizes SELECT '${field}',${field},measure_id,count(*) FROM figures GROUP BY ${field},measure_id`;
  }
  const totals = "round(sum(amount),2) AS amount,sum(payments) AS payments,count(*) AS row_count";
  for (const [suffix, dimension] of [
    ["year", ""],
    ["agency", ",agency_code,agency"],
    ["category", ",category"],
    ["vendor", ",vendor"],
  ])
    yield `CREATE TABLE payments_by_${suffix} AS SELECT fiscal_year${dimension},${totals}
      FROM payments GROUP BY fiscal_year${dimension}`;
  yield "CREATE INDEX annual_rank ON payments_by_vendor(fiscal_year,amount DESC,vendor)";
  yield "CREATE UNIQUE INDEX agency_year ON payments_by_agency(agency_code,fiscal_year)";
  yield "CREATE INDEX vendor_history ON payments_by_vendor(vendor,fiscal_year)";
  yield `CREATE TABLE vendor_totals AS SELECT vendor,round(sum(amount),2) AS amount,sum(payments) AS payments,
    sum(row_count) AS row_count FROM payments_by_vendor GROUP BY vendor`;
  yield "CREATE INDEX all_rank ON vendor_totals(amount DESC,vendor)";
  yield "CREATE UNIQUE INDEX by_vendor ON vendor_totals(vendor)";
  yield "CREATE INDEX vendor_search ON vendor_totals(vendor COLLATE NOCASE)";
  yield `CREATE TABLE payment_sizes AS SELECT agency_code,sum(row_count) AS n FROM payments_by_agency GROUP BY agency_code`;
  yield `ALTER TABLE figures ADD COLUMN likely_error INTEGER NOT NULL DEFAULT 0`;
  yield `UPDATE figures SET likely_error=1 WHERE (government_id,measure_id,category,period) IN
    (SELECT government_id,measure_id,category,period FROM notes WHERE kind='likely_error')`;
  yield `CREATE TABLE payment_periods AS SELECT y.fiscal_year, f.status, f.data_through
    FROM (SELECT DISTINCT fiscal_year FROM payment_rows) y LEFT JOIN figures f
    ON f.government_id='wa' AND f.measure_id='wa/payments/state_payments_total' AND f.category=''
    AND f.period_type='fiscal_year' AND f.period='FY'||y.fiscal_year`;
  yield "CREATE UNIQUE INDEX known_years ON payment_periods(fiscal_year)";
}

// Compare a loaded copy with the snapshot. `value` runs one query and returns its column n.
async function verify(value) {
  const same = async (sql, expected, problem) => {
    if ((await value(sql)) !== expected) throw new Error(problem);
  };
  for (const [table, count] of Object.entries(counts))
    await same(`SELECT count(*) n FROM ${table}`, count, `Wrong row count for ${table}`);
  if (national) {
    // Joining every national figure in one query can run past D1's time limit, so count the places in slices.
    const last = db.prepare("SELECT max(place) n FROM observations").get().n, size = Math.ceil((last + 1) / 24);
    let seen = 0;
    for (let from = 0; from <= last; from += size)
      seen += await value(`SELECT count(*) n FROM figures WHERE place>=${from} AND place<${from + size}`);
    if (seen !== counts.observations) throw new Error("National figures view is incomplete.");
    return;
  }
  await same("SELECT count(*) n FROM payments", counts.payment_rows, "Payments view is incomplete.");
  await same("SELECT count(*) n FROM answers", snapshot.pages.length, "Incomplete answer catalogue.");
  const cents = "SELECT sum(cast(round(amount*100) AS INTEGER)) n FROM payment_rows";
  await same(cents, db.prepare(cents).get().n, "Payment dollars changed during import.");
  for (const table of [
    "payments_by_year",
    "payments_by_agency",
    "payments_by_category",
    "payments_by_vendor",
    "vendor_totals",
  ])
    await same(
      `SELECT coalesce(sum(row_count),0) n FROM ${table}`,
      counts.payment_rows,
      `Wrong payment count in ${table}`,
    );
}

async function localLoad() {
  const mf = new Miniflare({
    resourcePersistencePath: `${state}/v3`,
    cf: false,
    enableDevRegistry: false,
    workers: [
      {
        config: {
          name: "loader",
          compatibilityDate: "2026-12-17",
          manifest: {
            mainModule: "load.js",
            modules: { "load.js": { type: "esm", contents: "export default {}" } },
          },
          env: { DB: { type: "d1", id: localId }, ANALYTICS: { type: "d1", id: sqlId }, LIVE: { type: "d1", id: liveId } },
        },
      },
    ],
  });
  try {
    const live = await mf.getD1Database("LIVE");
    await live.batch(liveTables.map((sql) => live.prepare(sql)));
    const databases = await Promise.all(
      (localId === sqlId ? ["DB"] : ["DB", "ANALYTICS"]).map((name) => mf.getD1Database(name)),
    );
    await Promise.all(
      databases.map(async (d1) => {
        let batch = [];
        for (const sql of statements(true)) {
          batch.push(d1.prepare(sql));
          if (batch.length === 12 || sql.startsWith("CREATE INDEX")) {
            await d1.batch(batch);
            batch = [];
          }
        }
        if (batch.length) await d1.batch(batch);
        await verify((sql) => d1.prepare(sql).first("n"));
        console.log("Verified local D1", counts);
        console.log("Database bytes", (await d1.prepare("SELECT 1").all()).meta.size_after);
      }),
    );
  } finally {
    await mf.dispose();
  }
}

// Group inserts into requests of about a megabyte. Slow statements get a request each.
function* requests() {
  let group = [];
  let bytes = 0;
  for (const sql of statements(false)) {
    const insert = sql.startsWith("INSERT INTO") && !sql.includes(" SELECT ");
    if (group.length && (!insert || bytes + sql.length > 1_000_000)) {
      yield group;
      group = [];
      bytes = 0;
    }
    group.push(sql);
    bytes += sql.length;
    if (!insert) {
      yield group;
      group = [];
      bytes = 0;
    }
  }
  if (group.length) yield group;
}

// One remote database, through the Cloudflare CLI's own sign-in. The same account can hold unrelated
// databases, so the name has to match.
function remote(id) {
  if (!/^[0-9a-f-]{36}$/.test(id ?? "") || id === localId || id === sqlId)
    throw new Error("Give the id of a remote D1 database.");
  const cf = (...args) =>
    JSON.parse(
      execFileSync("cf", ["d1", ...args], {
        env: { ...process.env, NODE_OPTIONS: "--network-family-autoselection-attempt-timeout=5000" },
        encoding: "utf8",
        maxBuffer: 64 * 1024 * 1024,
        stdio: ["ignore", "pipe", "pipe"],
      }),
    );
  const { name } = cf("get", id);
  if (![`civic-${code}-${version}-lookups`, `civic-${code}-${version}-rankings`].includes(name))
    throw new Error("Refusing to change a database named " + name);
  const send = (list) => {
    const folder = mkdtempSync(join(tmpdir(), "civic-"));
    try {
      const file = join(folder, "request.json");
      writeFileSync(file, JSON.stringify(list.map((sql) => ({ sql }))));
      return cf("query", id, "--batch:file", file).map((r) => r.results);
    } finally {
      rmSync(folder, { recursive: true });
    }
  };
  // A read changes nothing, so try it again when the database is briefly busy.
  const value = async (sql) => {
    for (let attempt = 1; ; attempt++) {
      try {
        return send([sql])[0][0].n;
      } catch (error) {
        if (attempt === 5) throw error;
        await delay(attempt * 5000);
      }
    }
  };
  return { name, send, value };
}

// Load one new database. Each request commits with its step number, so a stopped load continues where
// it left off. A database holding anything else is refused.
async function remoteLoad(id) {
  const { name, send, value } = remote(id);
  const held = send([
    "SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE '\\_cf%' ESCAPE '\\'",
  ])[0];
  if (!held.length) send(["CREATE TABLE load_steps(step INTEGER PRIMARY KEY, version TEXT NOT NULL)"]);
  else if (!held.some((t) => t.name === "load_steps")) throw new Error(name + " is not empty.");
  else if (await value(`SELECT count(*) n FROM load_steps WHERE version<>'${version}'`))
    throw new Error(name + " holds part of another snapshot. Start with a new database.");
  const finished = () => value("SELECT coalesce(max(step),0) n FROM load_steps");
  let done = await finished();
  let step = 0;
  for (const group of requests()) {
    if (++step <= done) continue;
    const list = [...group, `INSERT INTO load_steps VALUES(${step},'${version}')`];
    for (let attempt = 1; done < step; attempt++) {
      try {
        send(list);
        done = step;
      } catch (error) {
        if (attempt === 4) throw new Error(`Step ${step} failed. ${String(error.stderr).slice(0, 600)}`);
        await delay(attempt * 3000);
        done = await finished();
      }
    }
    if (step % 20 === 0 || step === total) console.log(name, step, "of", total);
  }
  await verify(value);
  send(["DROP TABLE load_steps"]);
  console.log("Verified", name, counts);
}

function digest() {
  const hash = createHash("sha256");
  for (const group of requests()) {
    total++;
    for (const sql of group) hash.update(sql + ";");
  }
  return hash.digest("hex").slice(0, 12);
}
let total = 0;
const version = ["--remote", "--hash"].includes(mode) ? digest() : "";
if (mode === "--hash") console.log(version);
else if (mode === "--remote") await remoteLoad(target);
else await localLoad();
db.close();
names.close();
