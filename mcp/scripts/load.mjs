import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdirSync, openAsBlob, createReadStream, createWriteStream, readFileSync } from "node:fs";
import { once } from "node:events";
import { DatabaseSync } from "node:sqlite";
import { setTimeout as delay } from "node:timers/promises";
import { Miniflare } from "miniflare";
import { localId, sqlId, state } from "./local.ts";

const mode = process.argv[2];
if (process.argv.length > 3 || ![undefined, "--fixture", "--remote", "--export", "--answers"].includes(mode))
  throw new Error("Use no flag, --fixture, --answers, --export or --remote.");
const path = mode === "--fixture" ? ".local/fixture.db" : "../build/public-money.db";
const db = new DatabaseSync(path, { readOnly: true });
const snapshot = JSON.parse(
  execFileSync("python3", ["-B", "scripts/snapshot.py", path], {
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
  }),
);
if (snapshot.label !== "Name withheld (may be a person)")
  throw new Error("Privacy label changed. Check the Worker before loading.");
const tables = [
  "sources",
  "governments",
  "measures",
  "figures",
  "notes",
  "agencies",
  "vendors",
  "payment_kinds",
  "payment_rows",
];
const counts = Object.fromEntries(tables.map((t) => [t, db.prepare(`SELECT count(*) n FROM ${t}`).get().n]));
if (!counts.figures) throw new Error("No figures to load.");
const groups = JSON.parse(readFileSync("../pipeline/sources/state_payments/vendor_aliases.json", "utf8"));
const derived = [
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
  "directory",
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
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value !== "string" || value.includes("\0")) throw new Error("Unexpected cell in snapshot.");
  return "'" + value.replaceAll("'", "''") + "'";
}

function answerInsert(page) {
  const { slug, inputs } = page.summary;
  let body = "NULL";
  const size = () => Buffer.byteLength(JSON.stringify(JSON.stringify(page)));
  if (size() > 19000) {
    body = literal(JSON.stringify(page.body));
    delete page.body;
    page.body_id = "answer:" + slug + ":body";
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
  const sql = `INSERT INTO answers VALUES (${literal(slug)},${literal(JSON.stringify(page.summary))},${literal(JSON.stringify(page))},${body})`;
  if (size() > 19000 || Buffer.byteLength(body) > 16000 || Buffer.byteLength(sql) > 80000)
    throw new Error("Answer exceeds response or import limit: " + slug);
  return sql;
}
const answerStatements = snapshot.pages.map(answerInsert);

function* statements(local) {
  if (local) {
    yield "DROP VIEW IF EXISTS payments";
    for (const table of derived) yield `DROP TABLE IF EXISTS ${table}`;
    for (const table of tables.toReversed()) yield `DROP TABLE IF EXISTS ${table}`;
  }
  const schema = db.prepare("SELECT sql FROM main.sqlite_schema WHERE name = ?");
  for (const table of tables) {
    yield schema.get(table).sql;
    const prefix = `INSERT INTO ${table} VALUES `;
    let sql = prefix;
    let bytes = prefix.length;
    for (const row of db.prepare(`SELECT * FROM ${table}`).iterate()) {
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
  for (const { sql } of db
    .prepare("SELECT sql FROM main.sqlite_schema WHERE type='index' AND sql IS NOT NULL")
    .iterate())
    yield sql;
  yield "CREATE INDEX series_notes ON notes(measure_id,category,kind,period,government_id)";
  yield "CREATE TABLE price_indexes(kind TEXT,period TEXT,cpi REAL,status TEXT,note TEXT,PRIMARY KEY(kind,period)) WITHOUT ROWID";
  if (snapshot.prices.length)
    yield (
      "INSERT INTO price_indexes VALUES " +
      snapshot.prices.map((p) => "(" + p.map(literal).join(",") + ")").join(",")
    );
  yield "CREATE TABLE answers(slug TEXT PRIMARY KEY,summary TEXT NOT NULL,document TEXT NOT NULL,body TEXT)";
  yield* answerStatements;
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
  yield `CREATE TABLE directory AS SELECT json_group_array(json_object('id',id,'name',name,'kind',kind) ORDER BY name) AS places FROM governments`;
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
    ON f.government_id='wa' AND f.measure_id='state_payments_total' AND f.category=''
    AND f.period_type='fiscal_year' AND f.period='FY'||y.fiscal_year`;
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
          env: { DB: { type: "d1", id: localId }, ANALYTICS: { type: "d1", id: sqlId } },
        },
      },
    ],
  });
  try {
    const databases = await Promise.all(["DB", "ANALYTICS"].map((name) => mf.getD1Database(name)));
    await Promise.all(
      databases.map(async (d1) => {
        if (mode === "--answers") {
          await d1.batch(["DELETE FROM answers", ...answerStatements].map((sql) => d1.prepare(sql)));
          const rows = await d1.prepare("SELECT slug,summary FROM answers ORDER BY slug").all();
          if (
            rows.results.length !== snapshot.pages.length ||
            rows.results.some((r, i) => r.summary !== JSON.stringify(snapshot.pages[i].summary))
          )
            throw new Error("Answer catalogue mismatch.");
          console.log("Verified local answers", rows.results.length);
          return;
        }
        let batch = [];
        for (const sql of statements(true)) {
          batch.push(d1.prepare(sql));
          if (batch.length === 12 || sql.startsWith("CREATE INDEX")) {
            await d1.batch(batch);
            batch = [];
          }
        }
        if (batch.length) await d1.batch(batch);
        for (const [table, count] of Object.entries(counts)) {
          const actual = await d1.prepare(`SELECT count(*) n FROM ${table}`).first("n");
          if (actual !== count) throw new Error(`Wrong row count for ${table}`);
        }
        const joined = await d1.prepare("SELECT count(*) n FROM payments").first("n");
        if (joined !== counts.payment_rows) throw new Error("Payments view is incomplete.");
        if ((await d1.prepare("SELECT count(*) n FROM answers").first("n")) !== snapshot.pages.length)
          throw new Error("Incomplete answer catalogue.");
        const cents = "SELECT sum(cast(round(amount*100) AS INTEGER)) cents FROM payment_rows";
        if ((await d1.prepare(cents).first("cents")) !== db.prepare(cents).get().cents)
          throw new Error("Payment dollars changed during import.");
        for (const table of [
          "payments_by_year",
          "payments_by_agency",
          "payments_by_category",
          "payments_by_vendor",
          "vendor_totals",
        ]) {
          const n = await d1.prepare(`SELECT coalesce(sum(row_count),0) n FROM ${table}`).first("n");
          if (n !== counts.payment_rows) throw new Error(`Wrong payment count in ${table}`);
        }
        console.log("Verified local D1", counts, "payment cents", db.prepare(cents).get().cents);
        console.log("Database bytes", (await d1.prepare("SELECT 1").all()).meta.size_after);
      }),
    );
  } finally {
    await mf.dispose();
  }
}

async function exportFile(file) {
  mkdirSync(".local", { recursive: true });
  const out = createWriteStream(file);
  for (const sql of statements(false)) {
    if (!out.write(sql + ";\n")) await once(out, "drain");
  }
  out.end();
  await once(out, "finish");
  if (out.bytesWritten > 5_000_000_000) throw new Error("SQL exceeds D1 import limit.");
  console.log("SQL bytes", out.bytesWritten, counts);
}

// D1 bulk import requires an empty target. Never send local reset statements.
async function remoteLoad(file) {
  const { CLOUDFLARE_ACCOUNT_ID: account, D1_DATABASE_ID: id, CLOUDFLARE_API_TOKEN: token } = process.env;
  if (!account || !id || id === localId || !token) throw new Error("Set remote D1 credentials first.");
  const agent = { "User-Agent": "civic-data-client/1.0" };
  async function request(action, payload) {
    const response = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${account}/d1/database/${id}/import`,
      {
        method: "POST",
        redirect: "error",
        headers: { ...agent, Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...payload }),
      },
    );
    const { success, result } = await response.json();
    if (!response.ok || !success || result.status === "error" || result.success === false)
      throw new Error(`D1 ${action} failed`);
    return result;
  }
  const hash = createHash("md5");
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  const etag = hash.digest("hex");
  const { upload_url, filename } = await request("init", { etag });
  const upload = await fetch(upload_url, { method: "PUT", headers: agent, body: await openAsBlob(file) });
  if (!upload.ok || upload.headers.get("ETag")?.replaceAll('"', "") !== etag)
    throw new Error("Upload failed.");
  let result = await request("ingest", { etag, filename });
  while (result.status !== "complete") {
    if (!result.at_bookmark) throw new Error("Check D1 import status.");
    await delay(1500);
    result = await request("poll", { current_bookmark: result.at_bookmark });
  }
  console.log("D1 import complete. Verify remote counts before switching traffic.");
}

if (mode === "--export" || mode === "--remote") {
  const file = ".local/import.sql";
  await exportFile(file);
  if (mode === "--remote")
    await remoteLoad(file).catch(() => {
      throw new Error("Remote import failed. Check D1 status before retrying.");
    });
} else await localLoad();
db.close();
