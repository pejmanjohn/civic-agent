import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { chmodSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { promisify } from "node:util";
import { liveTables } from "../scripts/local.ts";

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
else if (said.startsWith("d1 insights")) result = [{ database_name: "all", rows_written: state.used ?? 0 }];
else if (args[0] === "d1" && (args[1] === "query" || args[1] === "raw")) {
  const list = JSON.parse(args[3] === "--batch" ? args[4] : readFileSync(args[4]));
  const entry = state.db.find((d) => d.uuid === args[2]);
  (entry.sent ??= []).push(list.map((q) => q.sql.slice(0, 60)));
  const db = new DatabaseSync(args[2] + ".sqlite");
  db.exec("PRAGMA foreign_keys=ON; BEGIN");
  result = list.map(({ sql, params = [] }) => {
    const statement = db.prepare(sql);
    statement.setReturnArrays(args[1] === "raw");
    const before = db.prepare("SELECT total_changes() n").get().n;
    const rows = statement.all(...params);
    const meta = { rows_read: rows.length, rows_written: db.prepare("SELECT total_changes() n").get().n - before };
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
  if (env.LIVE.id !== process.env.CIVIC_LIVE_DB) throw Error("LIVE differs");
  if (env.RELEASE.text !== process.env.CIVIC_RELEASE) throw Error("RELEASE differs");
  state.live = randomUUID();
  state.versions[state.live] = Object.entries(env).map(([name, b]) => ({ name, ...b }));
} else throw Error("Unexpected " + said);
writeFileSync("state.json", JSON.stringify(state));
console.log(JSON.stringify(result));
`;
// Stands in for the loader: one small table for each database, from content.json.
const load = `import { DatabaseSync } from "node:sqlite";
import { readFileSync, rmSync } from "node:fs";
import { seal } from "./sync.mjs";
const [, , , code, path] = process.argv;
rmSync(path, { force: true });
const db = new DatabaseSync(path);
db.exec("CREATE TABLE rows(id INTEGER PRIMARY KEY, said TEXT); CREATE INDEX said ON rows(said)");
for (const [id, said] of JSON.parse(readFileSync("content.json"))[code]) db.prepare("INSERT INTO rows VALUES (?,?)").run(id, said);
db.close();
console.log(seal(path));
`;
// Stands in for the live site right after a switch. SITE says how it behaves: "mixed" answers with the page of
// before and the new one in turns for its first twelve looks, and loses a style now and then, as Cloudflare's
// computers do while a new version spreads. "old" never changes, "broken" has a new page without its map, and
// "gone" has a new page whose style never comes.
const fetched = `import { appendFileSync } from "node:fs";
let looks = 0;
const page = (style, map = "Washington") => "<html>" + map + '<link rel="stylesheet" href="/_a/' + style + '">';
globalThis.fetch = async (address) => {
  const site = process.env.SITE ?? "new", url = new URL(address), mixed = site === "mixed" && looks < 12;
  if (url.hostname !== "civic.sh") return new Response("<html>");
  if (url.pathname === "/mcp") return new Response('{"result":{"tools":[{"name":"place"}]}}');
  if (url.pathname === "/") {
    appendFileSync("looks", site + "\\n");
    looks++;
    return new Response(site === "old" || (mixed && looks % 2) ? page("old.css") : page("page.css", site === "broken" ? "" : undefined));
  }
  if (url.pathname === "/id/boise") return new Response(mixed && looks % 3 === 0 ? page("old.css") : page("page.css"));
  const there = url.pathname === "/_a/page.css" && site !== "gone" && !(mixed && looks % 4 === 0);
  return new Response("", { status: there ? 200 : 404 });
};`;

function account(t) {
  const root = mkdtempSync(join(tmpdir(), "civic-publish-"));
  t.after(() => rmSync(root, { recursive: true }));
  const mcp = join(root, "mcp");
  for (const folder of ["mcp/scripts", "site/dist", "build"]) mkdirSync(join(root, folder), { recursive: true });
  for (const file of ["publish.mjs", "local.ts", "sync.mjs", "numbers.mjs", "reads.mjs"]) cpSync("scripts/" + file, join(mcp, "scripts", file));
  writeFileSync(join(mcp, "scripts/load.mjs"), load);
  // The server's code, as far as the publisher looks at it: which tables it reads.
  mkdirSync(join(mcp, "src"));
  writeFileSync(join(mcp, "src/index.ts"), 'export const sql = "SELECT said FROM rows WHERE id=?";');
  writeFileSync(join(mcp, "mock.mjs"), fetched);
  mkdirSync(join(root, "site/dist/_a"));
  writeFileSync(join(root, "site/dist/index.html"), '<html>Washington<link rel="stylesheet" href="/_a/page.css">');
  writeFileSync(join(root, "site/dist/_a/page.css"), "");
  for (const code of ["us", "wa", "id"]) writeFileSync(join(root, "build", code + ".db"), "");
  writeFileSync(join(root, "cf"), cf);
  chmodSync(join(root, "cf"), 0o755);
  const read = () => JSON.parse(readFileSync(join(mcp, "state.json")));
  const write = (state) => writeFileSync(join(mcp, "state.json"), JSON.stringify(state));
  const first = "11111111-1111-4111-8111-111111111111";
  write({ live: first, db: [], versions: { [first]: [] } });
  // The publisher looks at the live site every five seconds. Here, every five thousandths.
  const env = { PATH: root, CLOUDFLARE_API_TOKEN: "pretend", CIVIC_LOOK_PAUSE: "5" };
  const run = (...mode) =>
    promisify(execFile)(process.execPath, ["--import", "./mock.mjs", "scripts/publish.mjs", ...mode], { cwd: mcp, env });
  const rows = (code) => Array.from({ length: 300 }, (_, i) => [i + 1, code + " row " + (i + 1)]);
  const content = { us: rows("us"), wa: rows("wa"), id: rows("id") };
  const publish = async () => {
    writeFileSync(join(mcp, "content.json"), JSON.stringify(content));
    await run("--prepare");
    return (await run("--prepared")).stdout;
  };
  const bound = (name) => read().versions[read().live].find((b) => b.name === name)?.id;
  const held = (id) => {
    const db = new DatabaseSync(join(mcp, id + ".sqlite"), { readOnly: true });
    try {
      return db.prepare("SELECT id,said FROM rows ORDER BY id").all().map((r) => [r.id, r.said]);
    } finally {
      db.close();
    }
  };
  return { mcp, env, run, read, write, content, publish, bound, held };
}

test("the database people write to is made once, kept, and never touched when something looks wrong", async (t) => {
  const { env, run, read, write, publish, bound } = account(t);
  const live = () => read().db.filter((d) => d.name === "civic-live");

  assert.match(await publish(), /Made civic-live/);
  const [first] = live();
  const stdout = await publish();
  assert.match(stdout, /Kept civic-live/);
  assert.doesNotMatch(stdout, /Outside this and the previous release.*civic-live/);
  assert.deepEqual(
    live().map((d) => d.uuid),
    [first.uuid],
  );
  assert.equal(bound("LIVE"), first.uuid);
  assert.equal(live()[0].sent.length, 2);
  assert.ok(liveTables.every((sql) => /^CREATE (?:TABLE|INDEX) IF NOT EXISTS /.test(sql)));

  const good = read();
  for (const [change, says] of [
    [(s) => (s.db = s.db.filter((d) => d.name !== "civic-live")), /isn't in the list/],
    [(s) => s.db.push({ uuid: "22222222-2222-4222-8222-222222222222", name: "civic-live" }), /Two databases/],
  ]) {
    const state = structuredClone(good);
    change(state);
    write(state);
    await assert.rejects(run("--prepared"), (error) => says.test(error.stderr));
    assert.equal(read().live, good.live);
    assert.equal(read().db.length, state.db.length);
  }

  write(good);
  env.SITE = "gone";
  await assert.rejects(run("--prepared"), (error) => /page\.css isn't everywhere yet/.test(error.stderr));
  assert.equal(read().live, good.live, "a release whose pages lost their styles is taken back");
});

test("a publish writes what changed into the database nobody reads, and the site moves to it", async (t) => {
  const { run, read, content, publish, bound, held } = account(t);
  const names = () => read().db.map((d) => d.name).sort();
  const written = (out, code) => Number(out.match(new RegExp(`Changed civic-${code}-\\d ${code} rows written (\\d+)`))?.[1]);

  // Washington and the country each have one database for lookups and one for rankings. Idaho has one for both.
  const made = ["civic-id-1", "civic-live", "civic-us-1", "civic-us-2", "civic-wa-1", "civic-wa-2"];
  let out = await publish();
  assert.deepEqual(names(), made);
  assert.ok(written(out, "id") >= 300, "the first time, every row");
  const first = { us: bound("DB_us"), wa: bound("DB_wa"), id: bound("DB_id"), version: read().live };
  assert.notEqual(bound("ANALYTICS_wa"), first.wa);

  out = await publish();
  assert.match(out, /Nothing to write/);
  assert.deepEqual(names(), made);
  assert.deepEqual([bound("DB_us"), bound("DB_wa"), bound("DB_id")], [first.us, first.wa, first.id], "nothing changed, so nothing moved");

  // Idaho changes. Its second database is made and filled once, and the first is left as the site reads it.
  const before = structuredClone(content.id);
  content.id[4][1] = "corrected";
  out = await publish();
  assert.deepEqual(names(), [...made, "civic-id-2"].sort());
  assert.notEqual(bound("DB_id"), first.id);
  assert.deepEqual([bound("DB_us"), bound("DB_wa")], [first.us, first.wa]);
  assert.deepEqual(held(first.id), before, "the database the site was reading did not change");
  assert.deepEqual(held(bound("DB_id")), content.id);
  const second = { id: bound("DB_id"), version: read().live };

  // From now on both exist, and a publish costs what changed: here one row and its index, with a few of our own.
  content.id[9][1] = "corrected again";
  content.id.push([301, "a new row"]);
  out = await publish();
  assert.equal(bound("DB_id"), first.id, "the two take turns");
  assert.ok(written(out, "id") < 20, out);
  assert.deepEqual(held(first.id), content.id);
  assert.equal(names().length, 7, "no third database");

  // Washington's two change together, each into a database nobody reads, and both move at once.
  const pair = [bound("DB_wa"), bound("ANALYTICS_wa")];
  content.wa[0][1] = "corrected";
  await publish();
  assert.equal(new Set([...pair, bound("DB_wa"), bound("ANALYTICS_wa")]).size, 4);
  assert.deepEqual([held(bound("DB_wa")), held(bound("ANALYTICS_wa"))], [content.wa, content.wa]);
  assert.equal(held(pair[0])[0][1], "wa row 1");

  // Going back one release is safe. Going back two is not: that database has been filled again since.
  await assert.rejects(run("--rollback", first.version), (error) => /was filled again after that release/.test(error.stderr));
  assert.notEqual(read().live, first.version);
  // The release before is whole: nothing has written to Washington's earlier pair or to Idaho's other one.
  await run("--rollback", second.version);
  assert.equal(read().live, second.version);
  assert.deepEqual([bound("DB_wa"), bound("ANALYTICS_wa"), bound("DB_id")], [...pair, second.id]);
  assert.equal(held(bound("DB_wa"))[0][1], "wa row 1");
  assert.equal(held(bound("DB_id")).length, 300);
});

test("a publish that would go past what the plan includes waits for the owner", async (t) => {
  const { mcp, env, run, read, write, content, publish, bound, held } = account(t);
  await publish();
  content.id[0][1] = "changed";
  await publish();
  const live = read().live,
    spare = read().db.find((d) => d.name === "civic-id-1").uuid,
    was = held(spare);
  assert.notEqual(bound("DB_id"), spare);

  write({ ...read(), used: 49_999_999 });
  content.id[1][1] = "changed too";
  const refused = await publish().catch((error) => error);
  assert.match(refused.stderr, /Not published\. This would go past what the plan includes\. It would cost about \$0\.01\./);
  assert.match(refused.stdout, /This publish writes about \d+ rows: id \d+/);
  assert.match(refused.stdout, /the account has written 49,999,999 of the 50,000,000 rows the plan includes/);
  assert.equal(read().live, live);
  assert.deepEqual(held(spare), was, "nothing was written");

  const word = refused.stderr.match(/CIVIC_ALLOW=([a-f0-9]{12})/)[1];
  // In the workflow, the word counts only when the owner started the run by hand.
  const event = join(mcp, "event.json");
  writeFileSync(event, JSON.stringify({ inputs: { allow: word } }));
  Object.assign(env, { GITHUB_ACTIONS: "true", GITHUB_EVENT_PATH: event, GITHUB_REPOSITORY_OWNER: "owner", CIVIC_ALLOW: word });
  for (const [name, actor] of [["push", "owner"], ["workflow_dispatch", "github-actions[bot]"], ["workflow_dispatch", "somebody"]]) {
    Object.assign(env, { GITHUB_EVENT_NAME: name, GITHUB_ACTOR: actor });
    await assert.rejects(run("--prepared"), (error) => /Not published/.test(error.stderr), `${name} by ${actor}`);
  }
  assert.deepEqual(held(spare), was);
  Object.assign(env, { GITHUB_EVENT_NAME: "workflow_dispatch", GITHUB_ACTOR: "owner", CIVIC_ALLOW: "" });
  assert.match((await run("--prepared")).stdout, /The owner let this one publish through/);
  assert.deepEqual(held(spare), content.id);
  assert.equal(bound("DB_id"), spare);

  // The same word doesn't open the next one.
  content.id[2][1] = "and again";
  await assert.rejects(publish(), (error) => /Not published/.test(error.stderr));
});

test("a database from before fingerprints is taken over without filling it again", async (t) => {
  const { mcp, run, read, write, content, publish, bound, held } = account(t);
  await publish();
  // Put the account back to how the earlier publisher left it: names with a digest, and no fingerprints inside.
  const state = read(),
    old = state.live;
  for (const d of state.db.filter((d) => d.name !== "civic-live")) {
    const code = d.name.slice(6, 8);
    d.name = `civic-${code}-${"ab12".repeat(3)}-lookups`;
    const db = new DatabaseSync(join(mcp, d.uuid + ".sqlite"));
    db.exec(`DROP TABLE civic_parts; DROP TABLE civic_release; CREATE TABLE civic_release AS SELECT '${"ab12".repeat(3)}' AS digest`);
    db.close();
  }
  state.versions[old] = state.versions[old].filter((b) => b.name !== "RELEASE");
  write(state);

  const count = read().db.length;
  let out = await publish();
  assert.match(out, /Kept civic-wa-ab12ab12ab12-lookups/);
  assert.equal(read().db.length, count, "no new database");
  const kept = bound("DB_wa");
  await run("--rollback", old);
  assert.equal(read().live, old, "the earlier version reads the same rows, so going back to it is safe");

  content.wa[0][1] = "changed";
  out = await publish();
  assert.match(out, /Changed civic-wa-1 wa.*\n.*Changed civic-wa-2 wa/);
  assert.notEqual(bound("DB_wa"), kept);
  assert.equal(held(kept)[0][1], "wa row 1");
  assert.equal(held(bound("DB_wa"))[0][1], "changed");
});

test("a database that lacks a table the server reads, or lost rows of one, never gets a server", async (t) => {
  const { mcp, run, read, content, publish, bound, held } = account(t);
  // Enough rows for several parts, each with a fingerprint of its own.
  content.id = Array.from({ length: 5000 }, (_, i) => [i + 1, "id row " + (i + 1)]);
  await publish();
  content.id[0][1] = "changed";
  await publish();
  const live = read().live,
    spare = read().db.find((d) => d.name === "civic-id-1").uuid;
  assert.notEqual(bound("DB_id"), spare);
  const deploys = () => read().db.length && readFileSync(join(mcp, "state.json"), "utf8").match(/"live":"[^"]+"/)[0];

  // The server learned to read a table that the data build doesn't make yet.
  writeFileSync(join(mcp, "src/schools.ts"), "const sql = `SELECT district FROM town_schools WHERE town=?`;");
  content.id[1][1] = "changed too";
  const refused = await publish().catch((error) => error);
  assert.match(refused.stderr, /^Not published\. The server reads the table town_schools, and no database of this build has it\./);
  assert.equal(read().live, live);
  assert.equal(held(spare)[1][1], "id row 2", "nothing was written");
  rmSync(join(mcp, "src/schools.ts"));

  // Somebody took rows out of the database that the next publish writes into, far from the row that changes.
  // The fingerprints still say all is well there, so nothing would put them back.
  const db = new DatabaseSync(join(mcp, spare + ".sqlite"));
  db.exec("DELETE FROM rows WHERE id>4900");
  db.close();
  const short = await publish().catch((error) => error);
  assert.match(short.stderr, /Nothing was switched, because rows has 4900 rows in the database and 5000 in the build/);
  assert.equal(deploys(), `"live":"${live}"`, "the site still reads the other one");

  // The next publish reads every row of that table and puts it right.
  await publish();
  assert.equal(bound("DB_id"), spare);
  assert.deepEqual(held(spare), content.id);
});

test("after the switch the publisher waits until the new site is everywhere, and takes back only what is wrong", async (t) => {
  const { mcp, env, run, read, content, publish } = account(t);
  await publish();
  const looks = () => readFileSync(join(mcp, "looks"), "utf8").trim().split("\n");
  const next = async (site) => {
    env.SITE = site;
    content.id[0][1] = "for " + site;
    rmSync(join(mcp, "looks"), { force: true });
    const before = read().live;
    const out = await publish().then((stdout) => ({ stdout, stderr: "" }), (error) => error);
    return { ...out, before, went: read().live !== before };
  };

  // For some seconds the page of before and the new one come in turns, and a style is missing now and then.
  // That is no fault of the release. It stands once three looks in a row are right.
  const mixed = await next("mixed");
  assert.equal(mixed.went, true, mixed.stderr);
  assert.match(mixed.stdout, /Look \d+: the home page is still the one of before\./);
  assert.match(mixed.stdout, /Look \d+: (?:a page still names old\.css, which is of before|page\.css isn't everywhere yet)\./);
  assert.ok(looks().length >= 14 && looks().length < 36, `${looks().length} looks`);

  // The page of before never goes away: after three minutes of looks the release is taken back.
  const old = await next("old");
  assert.equal(old.went, false);
  assert.match(old.stderr, /The new site isn't everywhere after 36 looks: the home page is still the one of before\./);
  assert.match(old.stdout, /Restored Worker and database bindings/);
  assert.equal(looks().length, 36);

  // The new page is there and wrong. Three looks in a row are enough.
  const broken = await next("broken");
  assert.equal(broken.went, false);
  assert.match(broken.stderr, /Release failed\. The map is missing\./);
  assert.equal(looks().length, 3);

  // And a site that is simply right needs three looks.
  const right = await next("new");
  assert.equal(right.went, true, right.stderr);
  assert.equal(looks().length, 3);
});
