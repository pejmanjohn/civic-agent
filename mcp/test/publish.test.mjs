import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { chmodSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { promisify } from "node:util";
import { liveTables } from "../scripts/local.ts";

// Stands in for Cloudflare's command line. It keeps its account in state.json.
const cf = `#!${process.execPath}
const { readFileSync, writeFileSync, mkdirSync } = require("node:fs");
const { randomUUID } = require("node:crypto");
const args = process.argv.slice(2), said = args.join(" ");
const state = JSON.parse(readFileSync("state.json"));
const file = ".cloudflare/output/v1/workers/default/worker.config.json";
let result = {};
if (said === "build") {
  const env = { LIVE: { type: "d1", id: process.env.CIVIC_LIVE_DB } };
  for (const [code, pair] of Object.entries(JSON.parse(process.env.CIVIC_DATABASES)))
    for (const [key, id] of Object.entries(pair)) env[code + key] = { type: "d1", id };
  mkdirSync(file.slice(0, file.lastIndexOf("/")), { recursive: true });
  writeFileSync(file, JSON.stringify({ name: "public-money", domains: ["civic.sh"], workersDev: false, env }));
} else if (said.startsWith("workers deployments list"))
  result = { deployments: [{ versions: [{ version_id: state.live, percentage: 100 }] }] };
else if (said.startsWith("workers deployments create")) state.live = JSON.parse(args.at(-1))[0].version_id;
else if (said.startsWith("workers versions get")) result = { resources: { bindings: state.bindings } };
else if (said === "d1 list") result = state.db;
else if (said.startsWith("d1 create")) state.db.push((result = { uuid: randomUUID(), name: args[3] }));
else if (said.startsWith("d1 query")) {
  const list = JSON.parse(args[4]).map((q) => q.sql), db = state.db.find((d) => d.uuid === args[2]);
  (db.sent ??= []).push(list);
  result = list.map((sql) => ({ results: sql.startsWith("SELECT digest") ? [{ digest: "a".repeat(12) }] : [] }));
} else if (said.startsWith("deploy")) {
  const { env } = JSON.parse(readFileSync(file));
  if (env.LIVE.id !== process.env.CIVIC_LIVE_DB) throw Error("LIVE differs");
  state.bindings = Object.entries(env).map(([name, b]) => ({ name, ...b }));
  state.live = randomUUID();
} else throw Error("Unexpected " + said);
writeFileSync("state.json", JSON.stringify(state));
console.log(JSON.stringify(result));
`;
const fetched = `const gone = process.env.STYLES_GONE; globalThis.fetch = async (url) => new Response(url.endsWith("/mcp") ? '{"result":{"tools":[{"name":"place"}]}}' : '<html>Washington<link rel="stylesheet" href="/_a/page.css">', { status: gone && url.endsWith(".css") ? 404 : 200 });`;

test("the database people write to is made once, kept, and never touched when something looks wrong", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "civic-publish-"));
  t.after(() => rmSync(root, { recursive: true }));
  const mcp = join(root, "mcp");
  for (const folder of ["mcp/scripts", "site/dist", "build"])
    mkdirSync(join(root, folder), { recursive: true });
  for (const file of ["publish.mjs", "local.ts"]) cpSync("scripts/" + file, join(mcp, "scripts", file));
  writeFileSync(
    join(mcp, "scripts/load.mjs"),
    `if (process.argv[2] === "--hash") console.log("a".repeat(12));`,
  );
  writeFileSync(join(mcp, "mock.mjs"), fetched);
  writeFileSync(join(root, "site/dist/index.html"), "");
  for (const code of ["us", "wa"]) writeFileSync(join(root, "build", code + ".db"), "");
  writeFileSync(join(root, "cf"), cf);
  chmodSync(join(root, "cf"), 0o755);
  const read = () => JSON.parse(readFileSync(join(mcp, "state.json")));
  const write = (state) => writeFileSync(join(mcp, "state.json"), JSON.stringify(state));
  write({ live: "11111111-1111-4111-8111-111111111111", db: [], bindings: [] });
  const env = { PATH: root, CLOUDFLARE_API_TOKEN: "pretend" };
  const run = (mode) =>
    promisify(execFile)(process.execPath, ["--import", "./mock.mjs", "scripts/publish.mjs", mode], {
      cwd: mcp,
      env,
    });
  const live = () => read().db.filter((d) => d.name === "civic-live");

  await run("--prepare");
  assert.match((await run("--prepared")).stdout, /Made civic-live/);
  const [first] = live();
  const { stdout } = await run("--prepared");
  assert.match(stdout, /Kept civic-live/);
  assert.doesNotMatch(stdout, /Outside this and the previous release.*civic-live/);
  assert.deepEqual(
    live().map((d) => d.uuid),
    [first.uuid],
  );
  assert.equal(read().bindings.find((b) => b.name === "LIVE").id, first.uuid);
  assert.deepEqual(live()[0].sent, [liveTables, liveTables]);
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
  env.STYLES_GONE = "1";
  await assert.rejects(run("--prepared"), (error) => /page\.css returned 404/.test(error.stderr));
  assert.equal(read().live, good.live, "a release whose pages lost their styles is taken back");
});
