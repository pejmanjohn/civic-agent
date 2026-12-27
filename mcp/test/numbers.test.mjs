// A national build numbers its places in the order of its lists. One new place in the middle gives every later
// place another number, and every row that carries one would be written again. These tests take the real loader
// and the real publisher through that, on the made-up country that `npm run fixture` writes.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { promisify } from "node:util";
import { liveTables } from "../scripts/local.ts";
import { lacking, reads } from "../scripts/reads.mjs";
import { change, trim } from "./renumber.mjs";

const run = promisify(execFile);
const skip = !existsSync(".local/us.db");
const folder = mkdtempSync(join(tmpdir(), "civic-numbers-"));
test.after(() => rmSync(folder, { recursive: true }));

const three = {
  add: { id: "fl/doral-heights", name: "Doral Heights", after: "fl/doral" },
  close: "ny/dolgeville",
  rename: { id: "ny/dobbs-ferry", name: "Dobbs Ferry Village" },
};
// The last one carries the notes that the server needs to be there (src/needs.ts).
const named = ["fl/doral", "ny/dolgeville", "ny/dobbs-ferry", "ks/dodge-city", "nd/fargo"];
const nicknames = readFileSync("../registry/nicknames.tsv", "utf8").trim().split(/\r?\n/).slice(1).map((line) => line.split("\t")[1]);

// Two builds: the country as it was, and the same after one place opened, one closed and one got another name.
function builds(name) {
  const before = join(folder, name, "before"),
    after = join(folder, name, "after");
  for (const build of [before, after]) mkdirSync(build, { recursive: true });
  cpSync(".local/us.db", join(before, "us.db"));
  trim(join(before, "us.db"), 40, [...named, ...nicknames]);
  cpSync(join(before, "us.db"), join(after, "us.db"));
  const theirs = change(join(after, "us.db"), three);
  const all = new DatabaseSync(join(after, "us.db"), { readOnly: true });
  const later = all.prepare("SELECT count(*) n FROM places WHERE pk>(SELECT pk FROM places WHERE id=?)").get(three.add.id).n;
  all.close();
  assert.ok(later > 1000, "the new place is in the middle");
  // Each row about the three, once for its table and once for each index, their names in the index of names,
  // and a fingerprint for each part of a table that they touch.
  const rows = Object.values(theirs).reduce((a, b) => a + b, 0);
  return { before, after, most: rows * 4 + 150 };
}

test("loaded by hand, the rows written are only those of the three places", { skip }, async (t) => {
  const { before, after, most } = builds("hand");
  const load = async (build) => {
    const { stdout } = await run(process.execPath, ["scripts/load.mjs", "--local", "us"], {
      env: { ...process.env, FIXTURE_TEST: "", MCP_BUILD: build, MCP_LOCAL_STATE: join(folder, "hand", "state") },
    });
    return stdout.match(/written: (\d+)/g).map((text) => Number(text.slice(9)));
  };
  const [filled] = await load(before);
  const written = await load(after);
  assert.equal(written.length, 2, "both local databases");
  for (const n of written) assert.ok(n > 0 && n <= most, `wrote ${n} of ${filled}, and the three places are at most ${most}`);
  assert.deepEqual(await load(after), [0, 0]);
  t.diagnostic(`a fill wrote ${filled} rows, the three places ${written[0]}`);
});

// Stands in for Cloudflare's command line. It keeps its account in state.json and each database in a file.
const cf = `#!${process.execPath}
const { readFileSync, writeFileSync, mkdirSync } = require("node:fs");
const { randomUUID } = require("node:crypto");
const { DatabaseSync } = require("node:sqlite");
const args = process.argv.slice(2), said = args.join(" ");
const state = JSON.parse(readFileSync("state.json"));
const file = ".cloudflare/output/v1/workers/default/worker.config.json";
let result = {};
if (said === "build") {
  const env = { LIVE: { type: "d1", id: process.env.CIVIC_LIVE_DB }, RELEASE: { type: "plain_text", text: process.env.CIVIC_RELEASE } };
  for (const [code, pair] of Object.entries(JSON.parse(process.env.CIVIC_DATABASES)))
    for (const [key, id] of Object.entries(pair)) if (key === "lookups" || id !== pair.lookups) env[(key === "lookups" ? "DB_" : "ANALYTICS_") + code] = { type: "d1", id };
  mkdirSync(file.slice(0, file.lastIndexOf("/")), { recursive: true });
  writeFileSync(file, JSON.stringify({ name: "public-money", domains: ["civic.sh"], workersDev: false, env }));
} else if (said.startsWith("workers deployments list"))
  result = { deployments: [{ versions: [{ version_id: state.live, percentage: 100 }] }] };
else if (said.startsWith("workers deployments create")) state.live = JSON.parse(args.at(-1))[0].version_id;
else if (said.startsWith("workers versions get")) result = { bindings: state.versions[args[3]] ?? [] };
else if (said === "d1 list") result = state.db;
else if (said.startsWith("d1 create"))
  state.db.push((result = { uuid: randomUUID(), name: args[3], created_at: new Date(Date.now() + state.db.length).toISOString(), file_size: 1 }));
else if (said.startsWith("d1 insights")) result = [{ database_name: "all", rows_written: 0 }];
else if (args[0] === "d1" && (args[1] === "query" || args[1] === "raw")) {
  const list = JSON.parse(args[3] === "--batch" ? args[4] : readFileSync(args[4]));
  const entry = state.db.find((d) => d.uuid === args[2]);
  const db = new DatabaseSync(args[2] + ".sqlite");
  db.exec("PRAGMA foreign_keys=ON; BEGIN");
  result = list.map(({ sql, params = [] }) => {
    const statement = db.prepare(sql);
    statement.setReturnArrays(args[1] === "raw");
    const before = db.prepare("SELECT total_changes() n").get().n;
    const rows = statement.all(...params);
    const meta = { rows_read: rows.length, rows_written: db.prepare("SELECT total_changes() n").get().n - before };
    entry.written = (entry.written ?? 0) + meta.rows_written;
    return { results: args[1] === "raw" ? { rows } : rows, meta };
  });
  db.exec("COMMIT");
  db.close();
} else if (said.startsWith("deploy")) {
  const { env } = JSON.parse(readFileSync(file));
  // The databases come first: at this moment each one the new server will read has to hold this release, whole.
  const release = JSON.parse(env.RELEASE.text);
  for (const [name, b] of Object.entries(env)) {
    if (b.type !== "d1" || name === "LIVE") continue;
    const db = new DatabaseSync(b.id + ".sqlite", { readOnly: true });
    const marks = db.prepare("SELECT digest FROM civic_release").all().map((r) => r.digest);
    db.close();
    if (!marks.includes(release[name.slice(-2)])) throw Error(name + " went to a server before it was whole");
  }
  state.live = randomUUID();
  state.versions[state.live] = Object.entries(env).map(([name, b]) => ({ name, ...b }));
} else throw Error("Unexpected " + said);
writeFileSync("state.json", JSON.stringify(state));
console.log(JSON.stringify(result));
`;
// The national database goes through the real loader. Washington is one small table. With FORGET, the loader
// is one that doesn't keep the site's numbers, as it was before.
const loader = `import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { seal } from "./sync.mjs";
const [, , flag, code, path] = process.argv;
if (code === "us") {
  // The publisher doesn't publish a build that says it is made up, so the one it is given here doesn't say so.
  // It is small all the same, and the real loader hears that from a copy.
  const build = mkdtempSync(join(tmpdir(), "civic-made-up-"));
  cpSync(resolve("../build/us.db"), join(build, "us.db"));
  const small = new DatabaseSync(join(build, "us.db"));
  small.exec("CREATE TABLE test_country(why TEXT)");
  small.close();
  const env = { ...process.env, MCP_BUILD: build };
  if (env.CIVIC_KEYS && !env.FORGET) env.CIVIC_KEYS = resolve(env.CIVIC_KEYS);
  else delete env.CIVIC_KEYS;
  try {
    process.stdout.write(execFileSync(process.execPath, ["scripts/load.mjs", flag, code, resolve(path)], { cwd: ${JSON.stringify(resolve("."))}, env }));
  } finally {
    rmSync(build, { recursive: true });
  }
} else {
  rmSync(path, { force: true });
  const db = new DatabaseSync(path);
  db.exec("CREATE TABLE rows(id INTEGER PRIMARY KEY, said TEXT); INSERT INTO rows VALUES (1,'Washington')");
  db.close();
  console.log(seal(path));
}
`;
const fetched = `globalThis.fetch = async (url) => new Response(url.endsWith("/mcp") ? '{"result":{"tools":[{"name":"place"}]}}' : '<html>Washington<link rel="stylesheet" href="/_a/page.css">');`;

test("published, the rows written are only those of the three places, and a loader that forgets the numbers is stopped", { skip }, async (t) => {
  const { before, after, most } = builds("publish");
  const root = join(folder, "publish", "account"),
    mcp = join(root, "mcp");
  for (const part of ["mcp/scripts", "site/dist", "build"]) mkdirSync(join(root, part), { recursive: true });
  for (const file of ["publish.mjs", "local.ts", "sync.mjs", "numbers.mjs", "reads.mjs"]) cpSync("scripts/" + file, join(mcp, "scripts", file));
  mkdirSync(join(mcp, "src"));
  writeFileSync(join(mcp, "src/index.ts"), 'export const sql = "SELECT p.name, r.said FROM places p JOIN rows r ON r.id=1";');
  writeFileSync(join(mcp, "scripts/load.mjs"), loader);
  writeFileSync(join(mcp, "mock.mjs"), fetched);
  mkdirSync(join(root, "site/dist/_a"));
  writeFileSync(join(root, "site/dist/index.html"), '<html>Washington<link rel="stylesheet" href="/_a/page.css">');
  writeFileSync(join(root, "site/dist/_a/page.css"), "");
  writeFileSync(join(root, "build/wa.db"), "");
  writeFileSync(join(root, "cf"), cf);
  chmodSync(join(root, "cf"), 0o755);
  const first = "11111111-1111-4111-8111-111111111111";
  writeFileSync(join(mcp, "state.json"), JSON.stringify({ live: first, db: [], versions: { [first]: [] } }));
  const account = () => JSON.parse(readFileSync(join(mcp, "state.json")));
  const env = { PATH: root, CLOUDFLARE_API_TOKEN: "pretend", CIVIC_LOOK_PAUSE: "5" };
  const publish = async (build, extra = {}, madeUp = false) => {
    cpSync(join(build, "us.db"), join(root, "build/us.db"));
    if (!madeUp) {
      const given = new DatabaseSync(join(root, "build/us.db"));
      given.exec("DROP TABLE test_country");
      given.close();
    }
    const options = { cwd: mcp, env: { ...env, ...extra }, maxBuffer: 1 << 26 };
    const prepared = await run(process.execPath, ["--import", "./mock.mjs", "scripts/publish.mjs", "--prepare"], options).catch((error) => error);
    if (prepared.code) return { ...prepared, written: {} };
    const was = Object.fromEntries(account().db.map((d) => [d.name, d.written ?? 0]));
    const done = await run(process.execPath, ["--import", "./mock.mjs", "scripts/publish.mjs", "--prepared"], options).catch((error) => error);
    // What the pretend Cloudflare counted, for each of its databases, in this publish.
    const written = Object.fromEntries(account().db.map((d) => [d.name, (d.written ?? 0) - (was[d.name] ?? 0)]));
    return { ...done, written };
  };
  const national = (written) => Object.entries(written).filter(([name, n]) => name.startsWith("civic-us-") && n).map(([, n]) => n);

  // A build that says it is the made-up country is never published, whatever else is right about it.
  const refused = await publish(before, {}, true);
  assert.match(refused.stderr, /^Not published\. This build says that it is the made-up country of the tests/m);
  assert.deepEqual(account().db, []);

  // The first publish fills one pair. The second, with one more name changed, has to fill the other pair.
  const [filled] = national((await publish(before)).written);
  const other = join(folder, "publish", "other");
  mkdirSync(other);
  cpSync(join(before, "us.db"), join(other, "us.db"));
  const db = new DatabaseSync(join(other, "us.db"));
  db.exec("UPDATE places SET name='Dodge' WHERE id='ks/dodge-city'");
  db.close();
  await publish(other);
  const live = account().live;

  // From here on a publish writes into the pair the site isn't reading. A loader that forgets the numbers is stopped.
  const forgot = await publish(after, { FORGET: "1" });
  assert.match(forgot.stderr ?? "", /places have another number in this file than in the database the site reads/);
  assert.deepEqual(national(forgot.written), [], "nothing was written");
  assert.equal(account().live, live, "and nothing was published");

  const kept = await publish(after);
  assert.match(kept.stdout, /Writing its file again with the numbers the site has/);
  const written = national(kept.written);
  assert.equal(written.length, 2, "both national databases");
  // Each of the pair is one release behind, so it also gets the name that changed in between.
  for (const n of written) assert.ok(n <= most + 20, `wrote ${n} of ${filled}, and the three places are at most ${most}`);
  assert.notEqual(account().live, live);
  t.diagnostic(`a fill changed ${filled} rows, the three places ${written[0]}`);

  // The site now reads the new place under a number of its own, after every number that was there.
  const reads = account().versions[account().live].find((b) => b.name === "DB_us").id;
  const now = new DatabaseSync(join(mcp, reads + ".sqlite"), { readOnly: true });
  const pk = (id) => now.prepare("SELECT pk FROM places WHERE id=?").get(id)?.pk;
  const old = new DatabaseSync(join(before, "us.db"), { readOnly: true });
  assert.equal(pk("fl/doral-heights"), old.prepare("SELECT max(pk) n FROM places").get().n + 1);
  assert.equal(pk("ny/dobbs-ferry"), old.prepare("SELECT pk FROM places WHERE id='ny/dobbs-ferry'").get().pk);
  assert.equal(pk("ny/dolgeville"), undefined);
  assert.equal(now.prepare("SELECT count(*) n FROM observations o JOIN places p ON p.pk=o.place WHERE p.id='fl/doral-heights'").get().n, 11);
  assert.equal(now.prepare("SELECT count(*) n FROM observations WHERE place NOT IN (SELECT pk FROM places)").get().n, 0);
  now.close();
  old.close();
});

test("a whole number in a new national table has to be said to be a place's number or a count", { skip }, async () => {
  const build = join(folder, "column");
  mkdirSync(build);
  cpSync(".local/us.db", join(build, "us.db"));
  trim(join(build, "us.db"), 400, nicknames);
  const db = new DatabaseSync(join(build, "us.db"));
  db.exec("CREATE TABLE town_schools(town INTEGER, district INTEGER, share REAL, PRIMARY KEY(town,district)) WITHOUT ROWID");
  db.close();
  const load = run(process.execPath, ["scripts/load.mjs", "--file", "us", join(build, "out.db")], { env: { ...process.env, FIXTURE_TEST: "", MCP_BUILD: build } });
  await assert.rejects(load, (error) => /town_schools\.town/.test(error.stderr) && /numbers\.mjs/.test(error.stderr));
  assert.ok(!existsSync(join(build, "out.db")), "before anything is written");
});

// The publisher stops a release whose databases lack a table the server reads. It takes the tables from the
// server's own SQL, so this has to find them all in the test country, and nothing that isn't a table.
test("every table the server reads is in the test country's databases", { skip: !existsSync(".local/test-state") }, () => {
  const source = readdirSync("src").filter((f) => f.endsWith(".ts")).map((f) => readFileSync("src/" + f, "utf8")).join("\n");
  const folder = ".local/test-state/v3/d1/miniflare-D1DatabaseObject";
  const held = readdirSync(folder).filter((f) => f.endsWith(".sqlite") && f !== "metadata.sqlite").flatMap((f) => {
    const db = new DatabaseSync(join(folder, f), { readOnly: true });
    try {
      return db.prepare("SELECT name FROM sqlite_schema WHERE type IN ('table','view')").all().map((row) => row.name);
    } finally {
      db.close();
    }
  });
  const people = liveTables.map((sql) => sql.match(/^CREATE TABLE IF NOT EXISTS (\w+)/)?.[1]);
  assert.equal(lacking(source, held, people), undefined, "add the table to test/fixture.py, or name it in another way than after FROM or JOIN");
  assert.ok(reads(source).size > 40);
  for (const name of ["places", "observations", "figures", "catalogue", "holds"]) assert.ok(reads(source).has(name), name);
  assert.equal(lacking(source + "\nconst sql = `SELECT a FROM nobody_made_this WHERE b=?`;", held, people), "nobody_made_this");
  assert.equal(lacking("`SELECT a FROM main.places`", ["places"]), undefined);
  assert.equal(lacking("`WITH top AS (SELECT 1 FROM places) SELECT * FROM top JOIN json_each(?)` and words: FROM and IN", ["places"]), undefined);
});

// The server compares and ranks by rules that lean on rows of certain kinds (src/needs.ts). A build that lost
// them would look right and answer wrong, so the loader refuses it, whoever loads and wherever to.
test("a national build without the rows the server needs is refused before anything is written", { skip }, async () => {
  for (const [gone, says] of [
    ["kind='jumps'", /has 0 notes on totals that jump from one year to the next and the server needs at least 1,/],
    ["kind='contradicts'", /has 0 notes on figures that another official number contradicts and the server needs at least 1,/],
  ]) {
    const build = join(folder, "needs-" + says.source.length);
    mkdirSync(build);
    cpSync(".local/us.db", join(build, "us.db"));
    const db = new DatabaseSync(join(build, "us.db"));
    db.exec("DELETE FROM notes WHERE " + gone);
    db.close();
    const env = { ...process.env, FIXTURE_TEST: "", MCP_BUILD: build, MCP_LOCAL_STATE: join(build, "state") };
    for (const how of [["--file", "us", join(build, "out.db")], ["--local", "us"]])
      await assert.rejects(run(process.execPath, ["scripts/load.mjs", ...how], { env }), (error) => says.test(error.stderr) && /src\/needs\.ts/.test(error.stderr), how[0]);
    assert.ok(!existsSync(join(build, "state", "v3", "d1")) || !readdirSync(join(build, "state", "v3", "d1", "miniflare-D1DatabaseObject")).some((f) => f.endsWith(".sqlite") && f !== "metadata.sqlite" && new DatabaseSync(join(build, "state", "v3", "d1", "miniflare-D1DatabaseObject", f)).prepare("SELECT count(*) n FROM sqlite_schema WHERE name='places'").get().n), "no local database got a row");
  }
});

test("a build that doesn't say it is made up needs as many rows as a real country has, so one that lost most of a table is refused", { skip }, async () => {
  const build = join(folder, "floor");
  mkdirSync(build);
  cpSync(".local/us.db", join(build, "us.db"));
  const db = new DatabaseSync(join(build, "us.db"));
  const places = db.prepare("SELECT count(*) n FROM places").get().n;
  db.exec("DROP TABLE test_country");
  db.close();
  // The test country has every place of the real one, and so enough names. It has a few notes where a real build has 76,000.
  assert.ok(places > 90_000);
  const env = { ...process.env, FIXTURE_TEST: "", MCP_BUILD: build };
  await assert.rejects(run(process.execPath, ["scripts/load.mjs", "--file", "us", join(build, "out.db")], { env }), (error) =>
    /Nothing was written, because the national data has \d notes on totals that jump from one year to the next and the server needs at least 1,000,/.test(error.stderr));
  assert.ok(!existsSync(join(build, "out.db")) || !new DatabaseSync(join(build, "out.db")).prepare("SELECT 1 FROM sqlite_schema WHERE name='civic_release'").get(), "the file was never finished");
});
