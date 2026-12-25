import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { liveName, liveTables, paired, tooFast } from "./local.ts";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { setTimeout as sleep } from "node:timers/promises";

process.chdir(fileURLToPath(new URL("..", import.meta.url)));
const worker = "public-money";
const config = ".cloudflare/output/v1/workers/default/worker.config.json";
const roles = { lookups: "lookups", queries: "rankings" };
const env = { ...process.env, CF_TELEMETRY_DISABLED: "1", PATH: process.cwd() + "/node_modules/.bin:" + process.env.PATH };
env.NODE_OPTIONS = "--network-family-autoselection-attempt-timeout=5000";
const clean = { ...env };
delete clean.CLOUDFLARE_API_TOKEN;
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;

function run(program, args, environment = clean) {
  execFileSync(program, args, { env: environment, stdio: "inherit" });
}

async function retry(action) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await action(attempt);
    } catch (error) {
      if (attempt === (tooFast(error) ? 10 : 4)) throw error;
      console.warn("Cloudflare request failed. Trying again.");
      await sleep(tooFast(error) ? 60_000 : attempt * 2000);
    }
  }
}

function cf(...args) {
  return retry(() => JSON.parse(execFileSync("cf", args, {
    env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"],
  })));
}

function states() {
  const codes = readdirSync("../build").filter(f => /^[a-z]{2}\.db$/.test(f)).map(f => f.slice(0, 2)).sort();
  if (!codes.includes("us") || !codes.includes("wa")) throw Error("Build both us.db and wa.db first.");
  return codes;
}

function prepare() {
  if (!existsSync("../site/dist/index.html")) throw Error("Run the site build first.");
  // Works out every number in the answers about the country again, before anything is built from them.
  if (existsSync("../build/answers/us")) run(process.execPath, ["scripts/national.mjs"]);
  const placeholders = Object.fromEntries(states().map(code => {
    const lookups=randomUUID();
    return [code, { lookups, queries: paired(code)?randomUUID():lookups }];
  }));
  run("cf", ["build"], { ...clean, CIVIC_LIVE: "1", CIVIC_DATABASES: JSON.stringify(placeholders), CIVIC_LIVE_DB: randomUUID() });
  writeFileSync("../build/bindings.json", JSON.stringify(placeholders));
}

async function deployment() {
  const result = await cf("workers", "deployments", "list", "--worker", worker);
  const [current] = result.deployments ?? result;
  const versions = current?.versions;
  if (versions?.length !== 1 || versions[0].percentage !== 100 || !uuid.test(versions[0].version_id))
    throw Error("Expected a single active Worker version. Check deployments before publishing.");
  return versions[0].version_id;
}

async function rollback(version) {
  if (!uuid.test(version)) throw Error("Supply the previous Worker version ID.");
  await retry(async () => {
    if (await deployment() !== version)
      run("cf", ["workers", "deployments", "create", "--worker", worker, "--strategy", "percentage",
        "--versions", JSON.stringify([{ version_id: version, percentage: 100 }])], env);
  });
  if (await deployment() !== version) throw Error("Could not confirm the rollback. Check Worker deployments now.");
  console.log("Restored Worker and database bindings", version);
}

async function database(all, live, code, hash, role) {
  const name = `civic-${code}-${hash}-${role}`;
  const held = all.find(d => d.name === name);
  const db = held ?? await cf("d1", "create", "--name", name);
  if (db.name !== name || !uuid.test(db.uuid)) throw Error("Unexpected database identity.");
  const query = async sql => (await cf("d1", "query", db.uuid, "--batch", JSON.stringify([{ sql }])))[0].results;
  if (!held || (!live.includes(db.uuid) && (await query("SELECT name FROM sqlite_schema WHERE name='load_steps'")).length)) {
    await retry(() => run(process.execPath, ["scripts/load.mjs", "--remote", db.uuid, code], env));
    await query(`CREATE TABLE IF NOT EXISTS civic_release AS SELECT '${hash}' AS digest`);
  }
  const rows = await query("SELECT digest FROM civic_release");
  if (rows.length !== 1 || rows[0].digest !== hash) throw Error(`Unverified content in ${name}. Stop and inspect it.`);
  console.log(held ? "Reused" : "Loaded", name);
  return db.uuid;
}

// People write to this one. It is made once and never replaced or emptied, so if it is gone a person has to look.
async function peoples(all, old) {
  const bound = old.resources?.bindings?.find(b => b.type === "d1" && b.name === "LIVE")?.id;
  const named = all.filter(d => d.name === liveName);
  if (named.length > 1) throw Error(`Two databases are called ${liveName}. Stop and inspect them.`);
  if (bound && named[0]?.uuid !== bound) throw Error(`The live Worker writes to a ${liveName} that isn't in the list. Stop and inspect it.`);
  const db = named[0] ?? await cf("d1", "create", "--name", liveName);
  if (db.name !== liveName || !uuid.test(db.uuid)) throw Error("Unexpected database identity.");
  await cf("d1", "query", db.uuid, "--batch", JSON.stringify(liveTables.map(sql => ({ sql }))));
  console.log(named.length ? "Kept" : "Made", liveName);
  return db.uuid;
}

async function smoke() {
  async function get(url, options) {
    const response = await fetch(url, { ...options, redirect: "error", signal: AbortSignal.timeout(15000),
      headers: { "User-Agent": "civic-data-client/1.0", ...options?.headers } });
    if (!response.ok) throw Error(`${url} returned ${response.status}`);
    return response.text();
  }
  const page = await get("https://civic.sh/");
  if (!/<html\b/i.test(page) || !/Washington/i.test(page)) throw Error("The map is missing.");
  // The Worker fills in a town's page, so it can be wrong when the home page is right.
  for (const html of [page, await get("https://civic.sh/id/boise")]) {
    const styles = [...html.matchAll(/<link rel="stylesheet" href="(\/_a\/[^"]+)"/g)];
    if (!styles.length) throw Error("A page has no styles.");
    for (const [, path] of styles) await get("https://civic.sh" + path);
  }
  const reply = await get("https://civic.sh/mcp", {
    method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
  });
  const message = JSON.parse(reply.split("\n").find(line => line.startsWith("data:"))?.slice(5) ?? reply);
  if (!message.result?.tools?.some(t => t.name === "place")) throw Error("The MCP place tool is missing.");
  await get("https://grads.civic.sh/");
}

async function publish() {
  const output = JSON.parse(readFileSync(config));
  if (output.name !== worker || output.domains?.length !== 1 || output.domains[0] !== "civic.sh"
      || output.routes?.length || output.workersDev !== false) throw Error("Unexpected Worker or route.");
  const placeholders = JSON.parse(readFileSync("../build/bindings.json"));
  const { LIVE, ...others } = output.env;
  const bindings = Object.values(others).filter(b => b.type === "d1");
  const codes = states();
  const targets = codes.flatMap(code => (paired(code)?Object.keys(roles):["lookups"]).map(key => {
    const slot = bindings.find(b => b.id === placeholders[code]?.[key]);
    if (!slot) throw Error(`Missing binding for ${code} ${key}.`);
    return { code, key, slot };
  }));
  if (new Set(targets.map(t => t.slot)).size !== bindings.length || bindings.length !== targets.length)
    throw Error("The Worker and the database list disagree.");
  const previous = await deployment();
  console.log("To go back, run node mcp/scripts/publish.mjs --rollback", previous);
  const old = await cf("workers", "versions", "get", previous, "--worker", worker);
  const keep = old.resources?.bindings?.filter(b => b.type === "d1").map(b => b.id) ?? [];
  const all = await cf("d1", "list");
  const databases = {};
  for (const code of codes) {
    const hash = execFileSync(process.execPath, ["scripts/load.mjs", "--hash", code], { env: clean, encoding: "utf8" }).trim();
    if (!/^[a-f0-9]{12}$/.test(hash)) throw Error(`Invalid hash for ${code}.`);
    databases[code] = {};
    for (const { key, slot } of targets.filter(t => t.code === code)) {
      slot.id = databases[code][key] = await database(all, keep, code, hash, roles[key]);
    }
    databases[code].queries ??= databases[code].lookups;
  }
  if (LIVE) LIVE.id = await peoples(all, old);
  if (await deployment() !== previous) throw Error("Another release went live. Rebuild from main.");
  const original = readFileSync(config);
  try {
    writeFileSync(config, JSON.stringify(output));
    await retry(async attempt => {
      if (attempt > 1 && await deployment() !== previous) return;
      run("cf", ["deploy", "--prebuilt", "--no-provision"], {
        ...env, CIVIC_LIVE: "1", CIVIC_DATABASES: JSON.stringify(databases), ...(LIVE && { CIVIC_LIVE_DB: LIVE.id }),
      });
    });
    if (await deployment() === previous) throw Error("The Worker version did not change.");
    for (let attempt = 1; ; attempt++) {
      try {
        await smoke();
        break;
      } catch (error) {
        if (attempt === 3) throw error;
        await sleep(3000);
      }
    }
  } catch (error) {
    console.error("Release failed.", error.message);
    await rollback(previous);
    throw error;
  } finally {
    writeFileSync(config, original);
  }
  if (!keep.length || !keep.every(id => uuid.test(id))) return console.log("Keep all previous databases.");
  const unused = all.filter(db => /^civic-[a-z]{2}-[a-f0-9]+-(lookups|rankings)$/.test(db.name)
    && !keep.includes(db.uuid) && !bindings.some(b => b.id === db.uuid));
  console.log("Outside this and the previous release. Review before removal.", unused.map(d => d.name));
}

try {
  const [, , mode, version] = process.argv;
  if (mode === "--prepare") await retry(prepare);
  else if (!env.CLOUDFLARE_API_TOKEN && env.CIVIC_SIGNED_IN !== "1")
    throw Error("The owner must add CLOUDFLARE_API_TOKEN to the production environment. On your own computer, sign in with cf auth login and set CIVIC_SIGNED_IN=1.");
  else if (mode === "--rollback") await rollback(version);
  else {
    if (!mode) {
      run("../civic", ["build", "--release"]);
      run("npm", ["--prefix", "../site", "run", "build"]);
      await retry(prepare);
    } else if (mode !== "--prepared") throw Error("Unknown publish option.");
    await publish();
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
