// Who has what we don't have. An office is named only by a row with a proof, and never by a guess.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { registerHooks } from "node:module";
import test from "node:test";
import { gzipSync } from "node:zlib";
import { answerTo, typedIn } from "../src/answer.ts";
import { topics } from "../src/asks.ts";
import { offices } from "../src/offices.ts";
import { unheld } from "../src/unheld.ts";
import { ahead, decided } from "../src/when.ts";
import { databases } from "./d1.mjs";

const env = databases(process.env.MCP_LOCAL_STATE, ".local/assets");
const ask = (q, more = {}, at = env) =>
  answerTo(
    at,
    typedIn(new URL("http://x/answer"), new TextEncoder().encode(JSON.stringify({ q, ...more }))),
    async () => true,
  );

test("every row says where it is so, and stands on words of an official page", () => {
  const known = new Set([...unheld.map((u) => u.id), ...topics.map((t) => t.id)]);
  for (const [thing, rows] of Object.entries(offices)) {
    assert.ok(known.has(thing), thing);
    for (const r of rows) {
      assert.ok(["federal", "state", "budget", "own", "schools"].includes(r.level), thing);
      // What a town pays for stands in its own budget.
      if (r.level !== "budget") assert.ok(/^https:\/\//.test(r.proof) && r.words.length > 8, thing);
      if (["federal", "state"].includes(r.level))
        assert.ok(r.who && (r.url || r.office || r.seek || r.who === "The state of {state}"), thing);
      if (r.level === "state") assert.match(r.who, /\{state\}/, thing);
      if (r.level === "budget") assert.match(r.say, /^\{place\} /, thing);
      assert.doesNotMatch(r.say + r.who, /[—–]/, thing);
    }
  }
});

test("without a row nobody is named, whatever is asked", async () => {
  for (const u of unheld) {
    if (offices[u.id] || ["home-tax-rules", "which-place"].includes(u.id)) continue;
    const { doorOf } = await import("../src/offices.ts");
    const { open } = await import("../src/book.ts");
    const door = await doorOf(env, await open(env, "or/bend"), u.id);
    assert.deepEqual([door.who, /City Hall|\bmay\.$/.test(door.say)], ["", false], u.id);
  }
});

test("everyday things go to whoever they belong to", async () => {
  for (const [q, who] of [
    ["how do i renew my drivers license in Bend, Oregon", /^Oregon’s motor vehicle office$/],
    ["how do i transfer my rn license to Bend, Oregon", /^Oregon’s board of nursing$/],
    ["the lights are out on the i-5 ramp in Eugene, Oregon", /^Oregon’s transportation department$/],
    ["i need a copy of my birth certificate from Eugene, Oregon", /^Oregon’s health department$/],
    ["social security office near Bend, Oregon", /^The Social Security Administration$/],
    ["is my barber licensed in Bend, Oregon", /^$/],
    ["where do we get a marriage license in Bend, Oregon", /^$/],
    ["when is trash pickup in Bend, Oregon", /^$/],
    ["my landlord wont fix the heat in Bend, Oregon", /^USA\.gov$/],
  ]) {
    const a = await ask(q);
    assert.equal(a.kind, "missing", q);
    assert.match(a.missing.who, who, `${q}: ${a.missing.who}`);
  }
});

test("a website that somebody else has by now is named nowhere", async () => {
  const lost = { ...env, lost: async () => new Set(["or/bend", "or"]) };
  for (const q of [
    "council minutes in Bend, Oregon",
    "i-5 closed near Bend, Oregon",
  ]) {
    assert.match(JSON.stringify(await ask(q)), /bend\.or\.us|oregon\.gov/, q);
    assert.doesNotMatch(JSON.stringify(await ask(q, {}, lost)), /bend\.or\.us|www\.oregon\.gov/, q);
  }
});

test("a year that hasn't come and a decision are never answered with another year", async () => {
  for (const [q, next, done] of [
    ["Will property tax go up next year?", true, false],
    ["will rent go down in 2031", true, false],
    ["is unemployment gonna get worse", true, false],
    ["did they raise the property tax", false, true],
    ["has the city cut police spending", false, true],
    ["who raised my taxes", false, true],
    ["did crime go up", false, false],
    ["has rent increased", false, false],
    ["did taxes go up", false, false],
    ["did police pay go up", false, false],
    ["will you tell me the tax rate", false, false],
    ["how much did they spend on police in 2023", false, false],
  ])
    assert.deepEqual([ahead(q), decided(q)], [next, done], q);
  for (const [q, says] of [
    ["will spending go up next year in Bend, Oregon", "Nobody can say yet."],
    ["how many people will live in Bend, Oregon in 2040", "We don’t have 2040, and nobody can say yet."],
    ["did they raise spending in Bend, Oregon", "We don’t have what was decided."],
  ]) {
    const a = await ask(q);
    assert.deepEqual([a.kind, a.word, a.say, a.near?.word], ["missing", undefined, says, undefined], q);
    assert.ok(a.near.question, q);
  }
});

test("when nobody can say which websites are lost, none is named", async () => {
  const { lostWebsites } = await import("../src/live.ts");
  const kept = (json) => ({
    LIVE_FILE: "http://127.0.0.1:9/live.json",
    LIVE: { prepare: () => ({ bind: () => ({ run: async () => {} }), first: async () => json && { json } }) },
  });
  const before = globalThis.caches;
  globalThis.caches = { default: { match: async () => undefined, put: async () => {} } };
  const ctx = { waitUntil() {} };
  try {
    assert.equal((await lostWebsites(kept(), ctx)).has("or/bend"), true);
    assert.equal((await lostWebsites(kept('{"at":"2026-12-25"}'), ctx)).has("or/bend"), true);
    const known = await lostWebsites(kept('{"at":"2026-12-25","websites_lost":["or/eugene"]}'), ctx);
    assert.deepEqual([known.has("or/bend"), known.has("or/eugene")], [false, true]);
    // A laptop has no workflow to ask.
    assert.equal((await lostWebsites({ ...kept(), LIVE_FILE: "" }, ctx)).has("or/bend"), false);
  } finally {
    globalThis.caches = before;
  }
});

test("an address that was found lost stays hidden as long as our database has it, and the next one shows as soon as it is there", async () => {
  const { lostWebsites, liveJson } = await import("../src/live.ts");
  const { stillTheirs, withoutLost } = await import("../src/data.ts");
  const old = "http://www.town.example", right = "https://town-has-moved.example/", id = "or/bend";
  const print = (place, site) => createHash("sha256").update(`${place} ${site}`).digest("hex").slice(0, 16);
  // Neither of the two workflows knows what our database has. The older one drops a place when main has another address, and until then it names only the place.
  const older = { websites_lost: [id] }, newer = { ...older, websites_lost_prints: [print(id, old), print("or/salem", right)] };
  const counts = { lit: 0, states: 0, sources: 0, people: 0, sent_7d: 0, merged_7d: 0, hours_to_merge: null };
  const { caches, fetch } = globalThis;
  let asked = 0;
  globalThis.caches = { default: { match: async () => undefined, put: async () => {} } };
  /** What the answers name and what the page hears, with this file, this address in our database, and GitHub there or not. */
  const says = async (said, has, { github = true, answers = true } = {}) => {
    const file = { at: "2026-12-26T00:00:00Z", counts, ...said };
    globalThis.fetch = async () => (github ? new Response(JSON.stringify(file)) : new Response("", { status: 503 }));
    const kept = (sql) => /FROM kept WHERE name='live'/.test(sql) ? { json: JSON.stringify(file) } : null;
    const at = {
      LIVE_FILE: "https://example.org/live.json",
      LIVE: { prepare: (sql) => ({ bind: () => ({ run: async () => {}, first: async () => null, all: async () => ({ results: [] }) }), first: async () => kept(sql), all: async () => ({ results: [] }) }), batch: async () => { throw new Error("nothing is held"); } },
      DB_us: { prepare: () => ({ bind: () => ({ all: async () => ({ results: [] }), first: async () => { asked++; if (!answers) throw new Error("D1 is busy"); return { website: has }; } }) }) },
    };
    const ctx = { waitUntil() {} }, lost = lostWebsites(at, ctx), env = { ...at, lost: () => lost };
    const page = await (await liveJson(at, ctx, id)).json();
    return [(await withoutLost(env, { id, website: has })).website, await stillTheirs(env, has + "/minutes", id), !page.website_lost].map(Boolean);
  };
  const hidden = [false, false, false], shown = [true, true, true];
  try {
    assert.deepEqual(await says(newer, old), hidden, "Main has it still, or main has the right one and nobody has published yet.");
    assert.deepEqual(await says(newer, right), shown, "A publish brought the right one.");
    assert.deepEqual(await says(older, old), hidden);
    assert.deepEqual(await says(older, right), hidden, "Without fingerprints the place has to do, as before.");
    assert.deepEqual(await says({ ...newer, websites_lost_prints: [print(id, right), "odd"] }, old), hidden, "One odd line, and none of them counts.");
    assert.deepEqual(await says({ websites_lost: [], websites_lost_prints: [] }, old), shown);
    assert.deepEqual(await says(newer, old, { github: false }), hidden, "GitHub is silent, and what we kept says which one it is.");
    assert.deepEqual(await says(newer, right, { github: false }), shown);
    assert.deepEqual((await says(newer, right, { answers: false })).slice(1), [false, false], "When our database is silent, it counts as lost.");
    // Nothing is looked up for a place that lost nothing, and one that did is looked up once for all of its pages.
    asked = 0;
    await says({ websites_lost: ["or/salem"], websites_lost_prints: [print("or/salem", old)] }, old);
    assert.equal(asked, 0);
    await says(newer, old);
    assert.equal(asked, 2, "Once for the answers and once for the page.");
  } finally {
    Object.assign(globalThis, { caches, fetch });
  }
});

test("a page on a lost address isn't named either, and a .gov address is", async () => {
  const { stillTheirs } = await import("../src/data.ts");
  const lost = { lost: async () => new Set(["ga/forest-park"]) };
  for (const [url, id, may] of [
    ["https://www.forestparkga.org/minutes", "ga/forest-park", false],
    ["https://forestparkga.gov/minutes", "ga/forest-park", true],
    ["https://www.forestparkga.org/minutes", "ga/atlanta", true],
    ["https://forestpark.gov.example.com/", "ga/forest-park", false],
    ["https://example.com?a.forestpark.gov/", "ga/forest-park", false],
    ["https://example.com#.forestpark.gov/", "ga/forest-park", false],
    ["https://forestpark.gov@example.com/", "ga/forest-park", false],
    ["https://example.com\\\\.forestpark.gov/", "ga/forest-park", false],
    ["javascript://forestpark.gov/", "ga/forest-park", false],
    ["forestpark.gov/minutes", "ga/forest-park", false],
  ])
    assert.equal(await stillTheirs(lost, url, id), may, url);
});

test("without the table of who teaches where, no district is guessed", async () => {
  const { locate, teachIn } = await import("../src/lookup.ts");
  const { schools } = await import("../src/straight.ts");
  const { open } = await import("../src/book.ts");
  // The same database, and the one table isn't there.
  const without = (db) => ({
    prepare: (sql) =>
      /\btown_schools\b/.test(sql)
        ? {
            bind: () => ({
              first: async () => Promise.reject(new Error("D1_ERROR: no such table: town_schools")),
            }),
          }
        : db.prepare(sql),
    batch: (list) => db.batch(list),
  });
  const bare = { ...env, DB_us: without(env.DB_us) };
  assert.equal(await teachIn(bare.DB_us, "or/bend"), undefined);
  assert.equal(await schools(bare, await open(bare, "or/bend")), undefined);
  for (const q of ["how much does Bend, Oregon spend on each student", "Bend, Oregon schools"]) {
    const found = await locate(bare.DB_us, q);
    assert.ok(!found.places.some((p) => p.kind === "school" && p.id !== "or/schools/bend-lapine"), q);
    const a = await ask(q, {}, bare);
    assert.doesNotMatch(a.say, /\d/, `${q}: ${a.say}`);
  }
  // Any other trouble with the table is an error, and no reason to say that we don't know.
  const broken = {
    prepare: () => ({ bind: () => ({ first: async () => Promise.reject(new Error("busy")) }) }),
  };
  await assert.rejects(teachIn(broken, "or/bend"), /busy/);
});

/* The page that the Worker draws, without a Worker: the names it was built with, a cache that keeps nothing, and as much of HTMLRewriter as fills
   the empty parts of the test's template. */
test("when nobody can say which websites are lost, a page keeps its website for minutes, and its .json names none", async () => {
  // The site's code is bundled, so its imports don't say which files are JSON.
  registerHooks({ load: (at, context, next) => next(at, at.endsWith(".json") ? { ...context, importAttributes: { type: "json" } } : context) });
  const { bucket } = await import("../src/buckets.ts");
  const { site } = await import("../src/place-page.ts");
  const names = Array.from({ length: 512 }, () => ({}));
  for (const [id, name] of [["or", "Oregon"], ["or/burns", "Burns"]]) names[bucket(id)][id] = name;
  const fakes = {
    __BUILD__: "test",
    __INDEX_PAGES__: {},
    __PLACE_NAMES__: names.map((n) => gzipSync(JSON.stringify(n)).toString("base64")),
    caches: { default: { match: async () => undefined, put: async (_, r) => { kept.push(r.headers.get("cache-control")); } } },
    HTMLRewriter: class {
      on(selector, { element }) { if (selector === "[data-place]") this.fill = element; return this; }
      transform(page) {
        const text = page.text().then((html) => html.replace(/(<(\w+) data-place="([^"]+)">)(<\/\2>)/g, (_, open, _tag, part, shut) => { let inner = ""; this.fill({ getAttribute: () => part, remove() {}, setInnerContent: (x) => { inner = x; } }); return open + inner + shut; }));
        return new Response(new ReadableStream({ async start(c) { c.enqueue(new TextEncoder().encode(await text)); c.close(); } }), { status: page.status, headers: page.headers });
      }
    },
  };
  const before = Object.fromEntries(Object.keys(fakes).map((k) => [k, globalThis[k]])), kept = [];
  Object.assign(globalThis, fakes);
  // On the site a place's page is no file, and the template has a name without its ending.
  const assets = { fetch: (at) => env.ASSETS.fetch(String(at.url ?? at).replace(/\/_place$/, "/_place.html")) };
  const draw = async (path, lost) => { const r = await site(new Request("https://civic.sh/" + path), { ...env, ASSETS: assets, lost }, { waitUntil() {} }); return [r.status, r.headers.get("cache-control").split("s-maxage=")[1], await r.text()]; };
  const host = "www.cityofburnsor.gov", unsure = async () => ({ has: () => true, unknown: true }), never = () => new Promise(() => {}), silent = async () => { throw new Error("D1 is busy"); };
  try {
    for (const [name, lost] of Object.entries({ unsure, never, silent }))
      for (const path of ["or/burns", "or/burns.json"]) {
        const [status, seconds, says] = await draw(path, lost);
        // A script takes a stranger's address off the page. Nothing takes it out of the .json.
        assert.deepEqual([status, seconds, says.includes(host)], [200, "300", !path.endsWith(".json")], `${name}: ${path}`);
      }
    for (const [has, there] of [[["or/burns"], false], [["or/bend"], true]])
      for (const path of ["or/burns", "or/burns.json"]) {
        const [status, seconds, says] = await draw(path, async () => new Set(has));
        assert.deepEqual([status, seconds, says.includes(host)], [200, "86400", there], `${has}: ${path}`);
      }
    assert.deepEqual(kept.map((k) => k.split("s-maxage=")[1]), [...Array(6).fill("300"), ...Array(4).fill("86400")]);
  } finally {
    Object.assign(globalThis, before);
  }
});
