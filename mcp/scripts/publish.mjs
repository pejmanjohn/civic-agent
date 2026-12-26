import { execFile, execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { liveName, liveTables, paired, tooFast } from "./local.ts";
import { anew, assign, numbered, numbersOf } from "./numbers.mjs";
import { lacking } from "./reads.mjs";
import { apply, plan, remote } from "./sync.mjs";
import { DatabaseSync } from "node:sqlite";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { setTimeout as sleep } from "node:timers/promises";
import { promisify } from "node:util";

process.chdir(fileURLToPath(new URL("..", import.meta.url)));
const worker = "public-money";
const config = ".cloudflare/output/v1/workers/default/worker.config.json";
// What the plan includes in a month. A row written past it costs a millionth of a dollar, and a row read a billionth.
const INCLUDED = 50_000_000;
const GIGABYTES = 5;
// The day of the month the Cloudflare bill renews, 1 to 28, as `cf accounts subscriptions get` said on December 25, 2026.
// With 0, the last 31 days are counted, which is never too few.
const BILLING_DAY = 6;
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
  // The made-up country of the tests may be small where a real one may not (src/needs.ts). So it is never published.
  let madeUp = false;
  try {
    const db = new DatabaseSync("../build/us.db", { readOnly: true });
    madeUp = !!db.prepare("SELECT 1 FROM sqlite_schema WHERE name='test_country'").get();
    db.close();
  } catch {
    // Not a database yet. The loader says so.
  }
  if (madeUp) throw Error("Not published. This build says that it is the made-up country of the tests (the table test_country in build/us.db).");
  return codes;
}

const file = code => `../build/d1/${code}.db`;

// Each database as a file, as if filled from nothing, with its fingerprint. Four at a time, the two large ones first.
async function files() {
  mkdirSync("../build/d1", { recursive: true });
  const large = code => Number(code === "us" || code === "wa");
  const release = {}, waiting = states().sort((a, b) => large(b) - large(a)).values();
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (const code of waiting) {
      const { stdout } = await promisify(execFile)(process.execPath, ["scripts/load.mjs", "--file", code, file(code)], { env: clean });
      release[code] = stdout.trim();
      if (!/^[a-f0-9]{16}$/.test(release[code])) throw Error(`Invalid fingerprint for ${code}.`);
    }
  }));
  const sorted = JSON.stringify(Object.fromEntries(Object.entries(release).sort()));
  writeFileSync("../build/release.json", sorted);
  return sorted;
}

async function prepare() {
  if (!existsSync("../site/dist/index.html")) throw Error("Run the site build first.");
  // Works out every number in the answers about the country again, before anything is built from them.
  if (existsSync("../build/answers/us")) run(process.execPath, ["scripts/national.mjs"]);
  const sorted = await files();
  const placeholders = Object.fromEntries(states().map(code => {
    const lookups=randomUUID();
    return [code, { lookups, queries: paired(code)?randomUUID():lookups }];
  }));
  run("cf", ["build"], { ...clean, CIVIC_LIVE: "1", CIVIC_DATABASES: JSON.stringify(placeholders), CIVIC_LIVE_DB: randomUUID(), CIVIC_RELEASE: sorted });
  writeFileSync("../build/bindings.json", JSON.stringify(placeholders));
}

// A server that reads a table which no database of its release has goes on without it, and nobody hears of it.
// The tables come from the server's own SQL. Returns why this build may not be published, or nothing.
function unserved() {
  const source = readdirSync("src").filter(f => f.endsWith(".ts")).map(f => readFileSync("src/" + f, "utf8")).join("\n");
  const held = states().flatMap(code => {
    const db = new DatabaseSync(file(code), { readOnly: true });
    try {
      return db.prepare("SELECT name FROM sqlite_schema WHERE type IN ('table','view')").all().map(row => row.name);
    } finally {
      db.close();
    }
  });
  const name = lacking(source, held, liveTables.map(sql => sql.match(/^CREATE TABLE IF NOT EXISTS (\w+)/)?.[1]));
  if (name) return `The server reads the table ${name}, and no database of this build has it. Build the data and the server from the same commit.`;
}

const bindings = version => version.bindings ?? version.resources?.bindings ?? [];
const d1 = version => bindings(version).filter(b => b.type === "d1" && b.name !== "LIVE");
// The fingerprint of each database a Worker version was built to read, by state. Versions from before have none.
const told = version => JSON.parse(bindings(version).find(b => b.name === "RELEASE")?.text || "{}");
// The databases this publisher fills. Others in the account are never looked into.
const ours = code => new RegExp(`^civic-${code}-(?:[a-f0-9]{12}-(?:lookups|rankings)|\\d+)$`);

async function deployment() {
  const result = await cf("workers", "deployments", "list", "--worker", worker);
  const [current] = result.deployments ?? result;
  const versions = current?.versions;
  if (versions?.length !== 1 || versions[0].percentage !== 100 || !uuid.test(versions[0].version_id))
    throw Error("Expected a single active Worker version. Check deployments before publishing.");
  return versions[0].version_id;
}

// A database is filled again by a later release. Going back is safe only while each one still holds what that version read.
async function intact(version) {
  const then = await cf("workers", "versions", "get", version, "--worker", worker);
  const said = told(then);
  const all = await cf("d1", "list");
  for (const b of d1(then)) {
    const code = b.name.slice(-2), named = all.find(d => d.uuid === b.id)?.name ?? "";
    const expected = said[code] ?? named.match(/^civic-[a-z]{2}-([a-f0-9]{12})-/)?.[1];
    const held = (await remote(b.id, env).read("SELECT digest FROM civic_release")).flat();
    if (!expected || !held.includes(expected))
      throw Error(`${named || b.id} was filled again after that release, so going back would show other data. Publish the commit you want instead. It writes only what differs.`);
  }
}

async function rollback(version) {
  if (!uuid.test(version)) throw Error("Supply the previous Worker version ID.");
  if (await deployment() !== version) await intact(version);
  await retry(async () => {
    if (await deployment() !== version)
      run("cf", ["workers", "deployments", "create", "--worker", worker, "--strategy", "percentage",
        "--versions", JSON.stringify([{ version_id: version, percentage: 100 }])], env);
  });
  if (await deployment() !== version) throw Error("Could not confirm the rollback. Check Worker deployments now.");
  console.log("Restored Worker and database bindings", version);
}

// The databases written now are the ones the site read before its last move. A request that began then has to be
// over, and Cloudflare needs seconds to bring a new version everywhere. So nothing is written for two minutes after a move.
async function settled() {
  const result = await cf("workers", "deployments", "list", "--worker", worker);
  const wait = 120_000 - (Date.now() - Date.parse((result.deployments ?? result)[0]?.created_on));
  if (wait > 0) {
    console.log(`The site moved ${Math.round((120_000 - wait) / 1000)} seconds ago. Waiting until that is two minutes.`);
    await sleep(wait);
  }
}

// Rows written since the month began, from the numbers Cloudflare bills by.
async function used() {
  const day = Number(env.CIVIC_BILLING_DAY ?? BILLING_DAY), now = new Date();
  const since = day >= 1 && day <= 28
    ? new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (now.getUTCDate() < day ? 1 : 0), day))
    : new Date(now - 31 * 86_400_000 + 60_000);
  // Cloudflare lists at most 1,000 databases. With that many, some are missing from the sum, so it counts as unknown.
  const list = await cf("d1", "insights", "databases", "--order-by", "rows_written", "--since", since.toISOString(), "--limit", "1000");
  if (!Array.isArray(list) || list.length === 1000) throw Error("The month's usage is not all there.");
  return { rows: list.reduce((n, d) => n + d.rows_written, 0), since: since.toISOString().slice(0, 10) };
}

/**
 * Finds what each database has to become and what that writes. Nothing is written here. A database the
 * site reads is never changed: the other one of the pair is, and the site moves to it afterward.
 */
async function plans(codes, release, old, all, numbers, make = true) {
  const bound = d1(old), said = told(old);
  const live = new Set(bound.map(b => b.id)), taken = new Set(), list = [];
  for (const code of codes)
    for (const key of paired(code) ? ["lookups", "queries"] : ["lookups"]) {
      const now = bound.find(b => b.name === (key === "queries" ? "ANALYTICS_" : "DB_") + code)?.id;
      // The live version names the fingerprint it reads. When that is this one, there is nothing to ask the database.
      // Otherwise it is read only until the first row that differs, so that visitors don't wait behind the publisher.
      // And one request at a time, where a publish otherwise sends four.
      // The national data is held to the numbers the site reads, also where it goes into another database.
      const held = code === "us" ? { numbers } : {};
      const steps = now && (said[code] === release[code] ? { same: true, written: 0 } : await plan(file(code), { ...remote(now, env), width: 1 }, { whole: true, ...held }));
      // A database from before fingerprints that holds exactly this already only gets its fingerprints.
      if (steps?.same || steps?.marks) {
        list.push({ code, key, id: now, steps, kept: true });
        continue;
      }
      steps?.db?.close();
      const spare = all.filter(d => ours(code).test(d.name) && !live.has(d.uuid) && !taken.has(d.uuid))
        .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
      if (!spare && !make) {
        // Only asked what it would cost: a database that isn't there yet gets every row.
        list.push({ code, key, name: "a new database", steps: await plan(file(code), { read: async () => [] }, held) });
        continue;
      }
      const names = new Set(all.map(d => d.name));
      const made = spare ?? await cf("d1", "create", "--name", `civic-${code}-${[1, 2, 3, 4, 5, 6, 7, 8, 9].find(n => !names.has(`civic-${code}-${n}`))}`);
      if (!ours(code).test(made.name) || !uuid.test(made.uuid) || live.has(made.uuid)) throw Error("Unexpected database identity.");
      if (!spare) all.push(made);
      taken.add(made.uuid);
      list.push({ code, key, id: made.uuid, name: made.name, steps: await plan(file(code), remote(made.uuid, env), held) });
    }
  return list;
}

// Reads every row the site reads and compares it with the files of this build. Writes nothing.
async function audit() {
  const old = await cf("workers", "versions", "get", await deployment(), "--worker", worker);
  const release = JSON.parse(readFileSync("../build/release.json"));
  let wrong = 0;
  for (const b of d1(old)) {
    const code = b.name.slice(-2), target = remote(b.id, env);
    if (!release[code] || !(await target.read("SELECT digest FROM civic_release")).flat().includes(release[code])) {
      console.log(b.name, "holds another release than this build. Build the commit that is live to check it.");
      continue;
    }
    const steps = await plan(file(code), target, { trust: false });
    const tables = steps.tables.filter(t => t.touched).map(t => t.t.table);
    steps.db.close();
    if (tables.length || steps.creates.length || steps.after.length) wrong++;
    console.log(b.name, tables.length ? "differs in " + tables.join(", ") : "is right, row by row", "rows read", target.used.read);
  }
  if (wrong) throw Error("A database differs from its file. The next publish that changes it puts it right.");
}

/**
 * National figures carry numbers that the build hands out in order, so one new place in the middle would give
 * millions of rows another number. This reads the numbers the site's database has, and when the new file
 * would differ, writes the file again with those numbers kept. Nobody has to ask for it. Returns the numbers,
 * which every plan for the national data is held to before it may write.
 */
async function keepNumbers(live, release) {
  const held = await numbersOf(remote(live, env).read);
  const db = new DatabaseSync(file("us"), { readOnly: true });
  try {
    const same = Object.entries(numbered).every(([table, what]) => {
      if (!held[table]) return true;
      const rows = db.prepare(`SELECT pk,${what} AS what FROM ${table} ORDER BY pk`).all();
      const given = assign(rows, held[table]);
      return rows.every(row => given.get(row.pk) === row.pk);
    });
    if (same) return held;
  } finally {
    db.close();
  }
  writeFileSync("../build/d1/keys.json", JSON.stringify(held));
  console.log("The build numbered the national data another way. Writing its file again with the numbers the site has.");
  const { stdout } = await promisify(execFile)(process.execPath, ["scripts/load.mjs", "--file", "us", file("us")], { env: { ...clean, CIVIC_KEYS: "../build/d1/keys.json" } });
  if (!/^[a-f0-9]{16}$/.test(stdout.trim())) throw Error("Invalid fingerprint for us.");
  release.us = stdout.trim();
  writeFileSync("../build/release.json", JSON.stringify(release));
  // The loader is another program. If it didn't keep them, stop here, where nothing has been asked of the others yet.
  const kept = new DatabaseSync(file("us"), { readOnly: true });
  try {
    const refused = anew(kept, held);
    if (refused) throw Error(refused);
  } finally {
    kept.close();
  }
  return held;
}

// The owner's word for one publish. On their own computer it is CIVIC_ALLOW. In the workflow it counts only
// from a run that the owner started by hand, and is read from that run's own record, never from a setting.
function allowed() {
  if (!env.GITHUB_ACTIONS) return env.CIVIC_ALLOW;
  if (env.GITHUB_EVENT_NAME !== "workflow_dispatch" || !env.GITHUB_ACTOR || env.GITHUB_ACTOR !== env.GITHUB_REPOSITORY_OWNER) return;
  return JSON.parse(readFileSync(env.GITHUB_EVENT_PATH)).inputs?.allow;
}

// Says what this publish writes and what the month has used. Returns why it may not go ahead, or nothing.
async function afford(list, release) {
  const rows = list.reduce((n, p) => n + p.steps.written, 0);
  if (!rows) return void console.log("Nothing to write.");
  const word = createHash("sha256").update(JSON.stringify(release)).digest("hex").slice(0, 12);
  const month = await used().catch(() => undefined);
  const say = n => n.toLocaleString("en-US");
  console.log(`This publish writes about ${say(rows)} rows:`, list.filter(p => p.steps.written).map(p => `${p.code} ${say(p.steps.written)}`).join(", "));
  if (month) console.log(`Since ${month.since} the account has written ${say(month.rows)} of the ${say(INCLUDED)} rows the plan includes.`);
  if (month && month.rows + rows <= INCLUDED) return;
  const over = n => Math.max(0, n - INCLUDED) / 1e6;
  const cost = month ? `It would cost about $${Math.max(0.01, over(month.rows + rows) - over(month.rows)).toFixed(2)}.`
    : "Cloudflare did not say what the month has used.";
  if (allowed() === word) return void console.log(`${cost} The owner let this one publish through.`);
  return `This would go past what the plan includes. ${cost} Only the owner can let this one publish through: run the Publish workflow by hand with allow set to ${word}, or on their own computer set CIVIC_ALLOW=${word}.`;
}

// What the next publish would write and cost, from the data build as it is on disk. Reads only at Cloudflare.
async function preview() {
  const old = await cf("workers", "versions", "get", await deployment(), "--worker", worker);
  const release = JSON.parse(await files());
  const lacks = unserved();
  if (lacks) throw Error(lacks);
  const national = d1(old).find(b => b.name === "DB_us")?.id;
  const numbers = national && told(old).us !== release.us ? await keepNumbers(national, release) : undefined;
  const list = await plans(states(), release, old, await cf("d1", "list"), numbers, false);
  const say = n => n.toLocaleString("en-US");
  for (const p of list.filter(p => p.steps.written)) {
    const tables = p.steps.tables.map(({ t, windows }) => [t.table, windows.reduce((n, w) => n + w.written, 0)])
      .filter(([, n]) => n).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([table, n]) => `${table} ${say(n)}`).join(", ");
    console.log(p.code, p.key, "into", p.name ?? "the database the site reads", say(p.steps.written), "|", tables);
  }
  const refused = await afford(list, release);
  if (refused) console.log(refused);
}

// People write to this one. It is made once and never replaced or emptied, so if it is gone a person has to look.
async function peoples(all, old) {
  const bound = bindings(old).find(b => b.type === "d1" && b.name === "LIVE")?.id;
  const named = all.filter(d => d.name === liveName);
  if (named.length > 1) throw Error(`Two databases are called ${liveName}. Stop and inspect them.`);
  if (bound && named[0]?.uuid !== bound) throw Error(`The live Worker writes to a ${liveName} that isn't in the list. Stop and inspect it.`);
  const db = named[0] ?? await cf("d1", "create", "--name", liveName);
  if (db.name !== liveName || !uuid.test(db.uuid)) throw Error("Unexpected database identity.");
  await cf("d1", "query", db.uuid, "--batch", JSON.stringify(liveTables.map(sql => ({ sql }))));
  console.log(named.length ? "Kept" : "Made", liveName);
  return db.uuid;
}

// Right after the switch Cloudflare needs some seconds to bring the new version to all its computers. In those
// seconds one of them can answer with the page of before while another has the new files already, and the old
// page's style is then missing. That is no fault of the release, so such a look says "not yet" and nothing more.
const LOOKS = 36, PAUSE = Number(env.CIVIC_LOOK_PAUSE ?? 5000);

/** One look at the live site. Nothing when all is well, words when the new version isn't everywhere yet, and an error when the new site itself is wrong. */
async function look(n) {
  const get = (url, options) => fetch(url, { ...options, redirect: "error", signal: AbortSignal.timeout(15000),
    headers: { "User-Agent": "civic-data-client/1.0", ...options?.headers } });
  const read = async (url, options) => {
    const response = await get(url, options);
    if (!response.ok) throw Error(`${url} returned ${response.status}`);
    return response.text();
  };
  const named = html => [...html.matchAll(/<link rel="stylesheet" href="\/_a\/([^"?]+)"/g)].map(m => m[1]);
  const ours = named(readFileSync("../site/dist/index.html", "utf8")), built = new Set(readdirSync("../site/dist/_a"));
  const page = await read("https://civic.sh/");
  if (ours.some(file => !named(page).includes(file))) return "the home page is still the one of before";
  if (!/<html\b/i.test(page) || !/Washington/i.test(page)) throw Error("The map is missing.");
  // The Worker fills in a town's page, so it can be wrong when the home page is right.
  for (const html of [page, await read("https://civic.sh/id/boise")]) {
    if (!named(html).length) throw Error("A page has no styles.");
    for (const file of named(html)) {
      if (!built.has(file)) return `a page still names ${file}, which is of before`;
      // With something behind the address, so that a "not there" which some computer kept doesn't count.
      const style = await get(`https://civic.sh/_a/${file}?look=${n}`);
      if (style.status === 404) return `${file} isn't everywhere yet`;
      if (!style.ok) throw Error(`${file} returned ${style.status}`);
    }
  }
  const reply = await read("https://civic.sh/mcp", {
    method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
  });
  const message = JSON.parse(reply.split("\n").find(line => line.startsWith("data:"))?.slice(5) ?? reply);
  if (!message.result?.tools?.some(t => t.name === "place")) throw Error("The MCP place tool is missing.");
  await read("https://grads.civic.sh/");
}

/**
 * Looks every five seconds, for three minutes at most. The release stands when three looks in a row find all well.
 * It is taken back when the three minutes are over, or at once when the new site itself is wrong three times in a row.
 */
async function smoke() {
  let good = 0, wrong = 0;
  for (let n = 1; good < 3; n++) {
    const found = await look(n).catch(error => error);
    if (found instanceof Error) {
      good = 0;
      if (++wrong === 3) throw found;
    } else if (found) good = wrong = 0;
    else {
      good++;
      wrong = 0;
    }
    if (good === 3) return;
    if (n === LOOKS) throw Error(`The new site isn't everywhere after ${LOOKS} looks: ${found?.message ?? found ?? "it was right only now and then"}.`);
    console.log(found ? `Look ${n}: ${found.message ?? found}.` : `Look ${n}: all well.`);
    await sleep(PAUSE);
  }
}

async function publish() {
  const output = JSON.parse(readFileSync(config));
  if (output.name !== worker || output.domains?.length !== 1 || output.domains[0] !== "civic.sh"
      || output.routes?.length || output.workersDev !== false) throw Error("Unexpected Worker or route.");
  const placeholders = JSON.parse(readFileSync("../build/bindings.json"));
  const { LIVE, ...others } = output.env;
  const slots = Object.values(others).filter(b => b.type === "d1");
  const codes = states();
  const targets = codes.flatMap(code => (paired(code)?["lookups", "queries"]:["lookups"]).map(key => {
    const slot = slots.find(b => b.id === placeholders[code]?.[key]);
    if (!slot) throw Error(`Missing binding for ${code} ${key}.`);
    return { code, key, slot };
  }));
  if (new Set(targets.map(t => t.slot)).size !== slots.length || slots.length !== targets.length)
    throw Error("The Worker and the database list disagree.");
  const previous = await deployment();
  console.log("To go back, run node mcp/scripts/publish.mjs --rollback", previous);
  const old = await cf("workers", "versions", "get", previous, "--worker", worker);
  const keep = d1(old).map(b => b.id);
  if (!Array.isArray(old.bindings ?? old.resources?.bindings) || !keep.every(id => uuid.test(id)))
    throw Error("Could not read which databases the site uses now. Nothing was written.");
  const all = await cf("d1", "list");
  const release = JSON.parse(readFileSync("../build/release.json"));
  const lacks = unserved();
  if (lacks) throw Error("Not published. " + lacks);
  const national = d1(old).find(b => b.name === "DB_us")?.id;
  const numbers = national && told(old).us !== release.us ? await keepNumbers(national, release) : undefined;
  if (others.RELEASE) others.RELEASE[others.RELEASE.value === undefined ? "text" : "value"] = JSON.stringify(release);
  const list = await plans(codes, release, old, all, numbers);
  const refused = await afford(list, release);
  if (refused) throw Error("Not published. " + refused);
  if (await deployment() !== previous) throw Error("Another release went live. Rebuild from main.");
  if (list.some(p => !p.kept && p.steps.written)) await settled();
  const databases = {};
  for (const { code, key, id, name, steps, kept } of list) {
    if (!kept && (keep.includes(id) || await deployment() !== previous)) throw Error("Refusing to change a database the site may read.");
    const started = Date.now(), target = remote(id, env), written = await apply(steps, target);
    console.log(kept ? "Kept" : "Changed", name ?? all.find(d => d.uuid === id)?.name, code, "rows written", written, "seconds", Math.round((Date.now() - started) / 1000));
    targets.find(t => t.code === code && t.key === key).slot.id = (databases[code] ??= {})[key] = id;
  }
  for (const code of codes) databases[code].queries ??= databases[code].lookups;
  if (LIVE) LIVE.id = await peoples(all, old);
  if (await deployment() !== previous) throw Error("Another release went live. Rebuild from main.");
  const original = readFileSync(config);
  try {
    writeFileSync(config, JSON.stringify(output));
    await retry(async attempt => {
      if (attempt > 1 && await deployment() !== previous) return;
      run("cf", ["deploy", "--prebuilt", "--no-provision"], {
        ...env, CIVIC_LIVE: "1", CIVIC_DATABASES: JSON.stringify(databases), CIVIC_RELEASE: JSON.stringify(release),
        ...(LIVE && { CIVIC_LIVE_DB: LIVE.id }),
      });
    });
    if (await deployment() === previous) throw Error("The Worker version did not change.");
    await smoke();
  } catch (error) {
    console.error("Release failed.", error.message);
    await rollback(previous);
    throw error;
  } finally {
    writeFileSync(config, original);
  }
  const fresh = await cf("d1", "list");
  // Also the ones this Worker filled under its first name, in December 2026. They are listed and never written to.
  const unused = fresh.filter(db => /^(?:civic-[a-z]{2}-(?:[a-f0-9]{12}-(?:lookups|rankings)|\d+)|public-money-(?:lookups|queries)-[\w-]+)$/.test(db.name)
    && !keep.includes(db.uuid) && !slots.some(b => b.id === db.uuid));
  const gb = list => list.reduce((n, d) => n + (d.file_size ?? 0), 0) / 1e9;
  console.log(`Stored in all: ${gb(fresh).toFixed(2)} GB. The plan includes ${GIGABYTES}, and each one more costs $0.75 a month.`);
  if (unused.length) console.log(`Outside this and the previous release, ${gb(unused).toFixed(2)} GB. Review before removal.`, unused.map(d => d.name));
}

try {
  const [, , mode, version] = process.argv;
  if (mode === "--prepare") await retry(prepare);
  else if (!env.CLOUDFLARE_API_TOKEN && env.CIVIC_SIGNED_IN !== "1")
    throw Error("The owner must add CLOUDFLARE_API_TOKEN to the production environment. On your own computer, sign in with cf auth login and set CIVIC_SIGNED_IN=1.");
  else if (mode === "--rollback") await rollback(version);
  else if (mode === "--audit") await audit();
  else if (mode === "--plan") await preview();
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
