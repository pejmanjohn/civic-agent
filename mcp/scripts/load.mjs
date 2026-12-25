import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Miniflare } from "miniflare";
import { databases, liveId, liveTables, localPair, state } from "./local.ts";
import { answerParts } from "./answers.mjs";
import { indexNames } from "./names.mjs";
import { assign, numbered, numbersOf, pointing, unknown } from "./numbers.mjs";
import { apply, literal, local, plan, seal } from "./sync.mjs";
import { needs } from "../src/needs.ts";

const mode = process.argv[2];
const target = process.argv[3];
const fixture = mode === "--fixture";
const code = target ?? "wa";
if (![undefined, "--fixture", "--local", "--file"].includes(mode) || !/^[a-z]{2}$/.test(code))
  throw new Error("Use --fixture, --local <code> or --file <code> <path>.");
if (!mode || (fixture && !target)) {
  for (const name of fixture ? ["wa", "us"] : Object.keys(databases))
    execFileSync(process.execPath, ["scripts/load.mjs", fixture ? "--fixture" : "--local", name], {
      stdio: "inherit",
    });
  if (!fixture && existsSync((process.env.MCP_BUILD ?? "../build") + "/answers/us"))
    execFileSync(process.execPath, ["scripts/national.mjs"], { stdio: "inherit" });
  process.exit(0);
}
const { lookups: localId, queries: sqlId } = localPair(code);
const national = code === "us";
const folder = process.env.MCP_BUILD || "../build";
const path = fixture ? (national ? ".local/us.db" : ".local/fixture.db") : join(folder, code + ".db");
const db = new DatabaseSync(path, { readOnly: true });
const names = new DatabaseSync(":memory:");
if (national) {
  indexNames(names, db.prepare("SELECT id,name,kind,population FROM places ORDER BY id").iterate().map(Object.values));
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
// `test_country` is how the made-up country of the tests says that it is one. It is read here and goes nowhere.
const excluded = national ? ["cards", "coverage", "links", "test_country"] : [];
const madeUp = national && !!db.prepare("SELECT 1 FROM sqlite_schema WHERE name='test_country'").get();
const filters = national
  ? {
      sources: " WHERE id LIKE 'us/%'",
      measures: " WHERE id LIKE 'us/%'",
      entries: " WHERE source IN (SELECT pk FROM sources WHERE id LIKE 'us/%')",
    }
  : {};
// Source keys in the build depend on folder order. Number the national rows separately so adding a town
// leaves every national reference unchanged.
const alone = (table) => (filters[table] ? (row, i) => i + 1 : (row) => row.pk);
let moved = false,
  keys = {};
/**
 * Decides the number of every place, source, measure, category, period and edition before a row is copied.
 * `kept` are the numbers the database that will be written to has now: those stay, and only what is new gets a
 * number, after the highest. A local load reads them from the local database by itself, and the publisher
 * from the database the site reads, which it hands over in the file that CIVIC_KEYS names.
 */
function number(kept) {
  keys = Object.fromEntries(
    (national ? Object.entries(numbered) : []).map(([table, what]) => {
      const rows = db.prepare(`SELECT pk,${what} AS what FROM ${table}${filters[table] ?? ""} ORDER BY pk`).all();
      const given = assign(rows, kept[table], alone(table));
      moved ||= rows.some((row, i) => given.get(row.pk) !== alone(table)(row, i));
      return [table, given];
    }),
  );
}
const tables = db
  .prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY rowid")
  .all()
  .map((row) => row.name)
  .filter((t) => !excluded.includes(t));
if (national)
  for (const table of tables) {
    const problem = unknown(table, db.prepare(`SELECT name,type FROM pragma_table_info('${table}')`).all());
    if (problem) throw new Error(problem);
  }
const counts = Object.fromEntries(
  tables.map((t) => [t, db.prepare("SELECT count(*) n FROM " + t + (filters[t] ?? "")).get().n]),
);
const indexes = ["name_index", "areas", "town_schools"];
if (national) for (const t of indexes) counts[t] = names.prepare("SELECT count(*) n FROM " + t).get().n;
if (code === "wa" && !counts.figures) throw new Error("No Washington figures to load.");
const groups =
  code === "wa" && !fixture
    ? JSON.parse(readFileSync("../places/wa/payments/vendor_aliases.json", "utf8"))
    : [];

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

function answerInsert(answer) {
  const { page, parts } = answerParts(answer);
  const { slug } = page.summary;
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
      if (national && from === db) {
        if (keys[table]) row.pk = keys[table].get(row.pk);
        for (const [column, to, only] of pointing)
          if (column in row && (!only || only === table)) row[column] = keys[to].get(row[column]);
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

// Everything a database holds, as if it were filled from nothing.
function* statements() {
  yield* copy(db, tables);
  if (national) {
    yield* copy(names, indexes);
    yield db.prepare("SELECT sql FROM sqlite_schema WHERE type='view' AND name='figures'").get().sql;
    yield "CREATE INDEX period_label ON periods(period,period_type)";
    // Finds places of one kind and about one size.
    yield "CREATE INDEX by_size ON places(kind,active,population)";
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
  // These two are kept in the order of their keys, so a new place or measure adds its own rows and moves no others.
  yield "CREATE TABLE category_sizes(measure_id TEXT,category TEXT,period TEXT,n,PRIMARY KEY(measure_id,category,period)) WITHOUT ROWID";
  yield "INSERT INTO category_sizes SELECT measure_id,category,period,count(*) FROM figures GROUP BY measure_id,category,period";
  yield "CREATE TABLE catalogue(government_id TEXT,measure_id TEXT,entries,PRIMARY KEY(government_id,measure_id)) WITHOUT ROWID";
  yield `INSERT INTO catalogue SELECT government_id,measure_id,
    json_group_array(json_array(category,period_type,period,status)) AS entries
    FROM (SELECT government_id,measure_id,category,period_type,max(period) AS period,status FROM figures
    GROUP BY government_id,measure_id,category,period_type) GROUP BY government_id,measure_id`;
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

// Check the finished file against the snapshot it was made from.
function verify(out) {
  const value = (sql) => out.prepare(sql).get().n;
  const same = (sql, expected, problem) => {
    if (value(sql) !== expected) throw new Error(problem);
  };
  for (const [table, count] of Object.entries(counts))
    same(`SELECT count(*) n FROM ${table}`, count, `Wrong row count for ${table}`);
  if (national) {
    for (const [what, rows, atLeast] of needs) {
      const has = value(`SELECT count(*) n FROM ${rows}`),
        floor = madeUp ? 1 : atLeast;
      if (has < floor)
        throw new Error(
          `Nothing was written, because the national data has ${has.toLocaleString("en-US")} ${what} and the server needs at least ${floor.toLocaleString("en-US")}, or it would go on without them and say nothing: mcp/src/needs.ts says what it needs.`,
        );
    }
    return same("SELECT count(*) n FROM figures", counts.observations, "National figures view is incomplete.");
  }
  same("SELECT count(*) n FROM payments", counts.payment_rows, "Payments view is incomplete.");
  same("SELECT count(*) n FROM answers", snapshot.pages.length, "Incomplete answer catalogue.");
  const cents = "SELECT sum(cast(round(amount*100) AS INTEGER)) n FROM payment_rows";
  same(cents, db.prepare(cents).get().n, "Payment dollars changed during import.");
  for (const table of [
    "payments_by_year",
    "payments_by_agency",
    "payments_by_category",
    "payments_by_vendor",
    "vendor_totals",
  ])
    same(`SELECT coalesce(sum(row_count),0) n FROM ${table}`, counts.payment_rows, `Wrong payment count in ${table}`);
}

// Numbers were changed on the way. Count the rows under each name, in the build and in the file. A number that
// went to the wrong name would move rows from one name to another.
function renumbered(out) {
  const named = (d, sql) => JSON.stringify(d.prepare(sql).all());
  for (const table of tables.filter((t) => t !== "observations"))
    for (const [column, to, only] of pointing) {
      if ((only && only !== table) || !db.prepare(`SELECT 1 FROM pragma_table_info('${table}') WHERE name=?`).get(column)) continue;
      const counted = (d, rows) =>
        named(d, `SELECT t.what,count(*) n FROM ${rows} x JOIN (SELECT pk,${numbered[to]} what FROM ${to}) t ON t.pk=x.${column} GROUP BY 1 ORDER BY 1`);
      if (counted(db, `(SELECT * FROM ${table}${filters[table] ?? ""})`) !== counted(out, table))
        throw new Error(`The numbers in ${table}.${column} don't stand for what they stood for.`);
    }
  // The figures are millions, so they are grouped by their numbers first and named afterward.
  const figures = (d) => {
    const name = Object.fromEntries(
      ["measures", "categories", "periods", "editions"].map((t) => [
        t,
        new Map(d.prepare(`SELECT pk,${numbered[t]} what FROM ${t}`).all().map((r) => [r.pk, r.what])),
      ]),
    );
    return d
      .prepare(
        `SELECT o.measure,o.category,o.period,o.edition,count(*) n,min(p.id) a,max(p.id) b,sum(length(p.id)) l
         FROM observations o JOIN places p ON p.pk=o.place GROUP BY 1,2,3,4`,
      )
      .all()
      .map((r) => [name.measures.get(r.measure), name.categories.get(r.category), name.periods.get(r.period), name.editions.get(r.edition), r.n, r.a, r.b, r.l].join("\u001f"))
      .sort()
      .join("\n");
  };
  if (figures(db) !== figures(out)) throw new Error("The national figures don't say what they said before their numbers were kept.");
}

/** Writes the whole database to a file, as if filled from nothing, with a fingerprint for each part of it. */
function write(path) {
  rmSync(path, { force: true });
  const out = new DatabaseSync(path);
  out.exec("PRAGMA journal_mode=OFF; PRAGMA synchronous=OFF; PRAGMA foreign_keys=ON; BEGIN");
  for (const sql of statements()) out.exec(sql);
  out.exec("COMMIT");
  verify(out);
  if (moved) renumbered(out);
  out.close();
  return seal(path);
}

// Makes the local databases hold what this build holds, under the numbers they already use. Only rows that differ
// are written, so a second load is quick, and so is one after a build that numbered its places another way.
async function localLoad(path) {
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
          env: {
            DB: { type: "d1", id: localId },
            ANALYTICS: { type: "d1", id: sqlId },
            LIVE: { type: "d1", id: liveId },
          },
        },
      },
    ],
  });
  try {
    const live = await mf.getD1Database("LIVE");
    await live.batch(liveTables.map((sql) => live.prepare(sql)));
    const both = [];
    for (const name of localId === sqlId ? ["DB"] : ["DB", "ANALYTICS"]) both.push(await mf.getD1Database(name));
    const held = national ? await numbersOf(local(both[0]).read) : {};
    number(held);
    write(path);
    // Both are looked at before either is written.
    const plans = [];
    for (const d1 of both) plans.push(await plan(path, local(d1), { numbers: held }));
    for (const [i, d1] of both.entries()) {
      const written = await apply(plans[i], local(d1));
      console.log("Verified local D1", code, { written, bytes: (await d1.prepare("SELECT 1").all()).meta.size_after });
    }
  } finally {
    await mf.dispose();
  }
}

if (mode === "--file") {
  number(national && process.env.CIVIC_KEYS ? JSON.parse(readFileSync(process.env.CIVIC_KEYS, "utf8")) : {});
  console.log(write(process.argv[4]));
} else {
  const folder = mkdtempSync(join(tmpdir(), "civic-"));
  try {
    await localLoad(join(folder, code + ".db"));
  } finally {
    rmSync(folder, { recursive: true });
  }
}
db.close();
names.close();
