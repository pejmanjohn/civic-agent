import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { url } from "./client.mjs";
import { liveTables } from "../scripts/local.ts";
import { next } from "../src/next.ts";

const minute = 60000;
/** Enough of D1 for the real handler to run here, where the clock can move. */
function d1(db) {
  const kept = new Map();
  const prepare = (sql, args = []) => {
    const statement = () => kept.get(sql) ?? kept.set(sql, db.prepare(sql)).get(sql);
    const all = async () => ({ results: statement().all(...args) });
    return {
      bind: (...given) => prepare(sql, given),
      all,
      first: async () => (await all()).results[0] ?? null,
      run: async () => ({ meta: { changes: Number(statement().run(...args).changes) } }),
    };
  };
  return { prepare, batch: async (list) => Promise.all(list.map((s) => s.all())) };
}
/** One pretend civic.sh, with its own clock, its own GitHub and its own database. */
function world() {
  const live = new DatabaseSync(":memory:");
  for (const sql of liveTables) live.exec(sql);
  const files = new Map();
  const read = (path) => {
    if (!files.has(path)) files.set(path, JSON.parse(readFileSync(".local/assets" + path, "utf8")));
    const { reads } = files.get(path);
    // The made-up country has one published record. A reader needs more to go through.
    if (reads?.length === 1)
      for (let i = 0; i < 40; i++) reads.push({ ...reads[0], id: "id/boise/budget-" + i });
    return files.get(path);
  };
  const w = {
    at: Date.parse("2026-12-26T00:00:00Z"),
    live,
    pulls: new Map(),
    merged: [],
    github: { at: 0, now: [], new: [] },
    env: {
      LIVE: d1(live),
      DB_us: d1(new DatabaseSync(".local/us.db", { readOnly: true })),
      LIVE_FILE: "https://example.org/live.json",
      ASSETS: {
        fetch: async (path) => {
          const data = read(new URL(path).pathname);
          return { ok: true, json: async () => data };
        },
      },
      HOLDS: { limit: async () => ({ success: true }) },
      ASKS: { limit: async () => ({ success: true }) },
    },
    ctx: { waitUntil: () => {} },
  };
  const cache = new Map();
  globalThis.caches = {
    default: {
      match: async ({ url }) =>
        cache.get(url)?.until > w.at ? { json: async () => cache.get(url).data } : undefined,
      put: async ({ url }, response) => cache.set(url, { until: w.at + minute, data: await response.json() }),
    },
  };
  Date.now = () => w.at;
  // The workflow writes its file every five minutes.
  globalThis.fetch = async () => {
    if (w.at - w.github.at > 5 * minute)
      w.github = {
        at: w.at,
        now: [...w.pulls].map(([id, p]) => ({
          id,
          place: id.slice(0, id.lastIndexOf("/")),
          name: "A place",
          record: id.split("/").at(-1).split("-")[0],
          step: p.step === "sent" && w.at - p.at > 2 * minute ? (p.step = "checked") : p.step,
          since: new Date(p.at).toISOString(),
          pull: p.number,
        })),
        new: w.merged.map((id) => ({ id, name: "A place" })),
      };
    const counts = {
      lit: 0,
      states: 0,
      sources: 0,
      people: 0,
      sent_7d: 0,
      merged_7d: 0,
      hours_to_merge: null,
    };
    const said = {
      at: new Date(w.at).toISOString(),
      counts,
      now: w.github.now,
      new: w.github.new,
      fixed: [],
      readers_wanted: 0,
    };
    return { ok: true, json: async () => said };
  };
  w.ask = async (query) => {
    const r = await next(new Request("https://civic.sh/next?keep=1" + query), w.env, w.ctx, "10.0.0.1");
    return r.json();
  };
  /** What ./civic new and ./civic read tell civic.sh. */
  w.begin = async ({ id, token }) =>
    (
      await next(new Request(`https://civic.sh/next?token=${token}&begun=${id}`), w.env, w.ctx, "10.0.0.1")
    ).json();
  return w;
}

const real = { now: Date.now, fetch: globalThis.fetch };
const back = () => {
  Date.now = real.now;
  globalThis.fetch = real.fetch;
  delete globalThis.caches;
};

test("200 agents that keep going, 50 things each", async (t) => {
  t.after(back);
  const w = world();
  let seed = 11;
  const draw = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const loops = Array.from({ length: 200 }, (_, n) => ({
    n,
    ready: w.at + n * 3000,
    token: "",
    had: [],
    failed: "",
  }));
  const began = w.at;
  const out = new Map();
  let number = 0;
  let twice = 0;
  let waits = 0;
  let most = 0;
  const kinds = {};
  for (;;) {
    // Everything happens in the order of the clock: agents that finish, and agents that ask.
    const loop = loops.filter((l) => l.had.length < 50 || l.doing).sort((a, b) => a.ready - b.ready)[0];
    if (!loop) break;
    w.at = Math.max(w.at, loop.ready);
    if (loop.doing) {
      const { id, kind } = loop.doing;
      loop.doing = undefined;
      out.delete(kind === "check" ? "check:" + id : id);
      if (draw() < 0.08) loop.failed = id;
      else if (kind === "check") {
        w.pulls.delete(id);
        w.merged.push(id);
      } else w.pulls.set(id, { step: "sent", at: w.at, number: ++number });
      if (loop.had.length === 50) continue;
    }
    const got = await w.ask((loop.token && "&token=" + loop.token) + (loop.failed && "&drop=" + loop.failed));
    loop.failed = "";
    if (!got.take) {
      waits++;
      loop.ready = w.at + got.wait * 1000;
      continue;
    }
    loop.token = got.take.token;
    await w.begin(got.take);
    const key = (got.take.kind === "check" ? "check:" : "") + got.take.id;
    assert.ok(!loop.had.includes(key), "the same thing twice for one agent: " + key);
    assert.ok(
      got.take.kind !== "check" || !loop.had.includes(got.take.id),
      "an agent was handed its own record to read",
    );
    if (out.has(key) || (got.take.kind !== "check" && (w.pulls.has(key) || w.merged.includes(key)))) twice++;
    out.set(key, loop.n);
    kinds[got.take.kind] = (kinds[got.take.kind] ?? 0) + 1;
    loop.had.push(key);
    loop.doing = { id: got.take.id, kind: got.take.kind };
    loop.ready = w.at + (3 + draw() * 9) * minute;
    most = Math.max(most, [...w.pulls.values()].filter((p) => p.step === "checked").length);
  }
  const waiting = w.pulls.size;
  t.diagnostic(
    `${loops.length * 50} things handed out over ${((w.at - began) / 3600000).toFixed(1)} pretend hours: ${JSON.stringify(kinds)}. ` +
      `${twice} duplicates. ${w.merged.length} read, ${waiting} still waiting, ${most} at the worst moment. Told to wait ${waits} times.`,
  );
  assert.equal(twice, 0);
  assert.ok(most <= 250, "too many waited for a reader: " + most);
  assert.ok(w.merged.length > number * 0.9, "reading fell behind adding");
  assert.ok(waits < 200, "agents that bring things back should hardly wait: " + waits);
});

test("an agent that brings nothing back runs out of room, and bringing things back makes room", async (t) => {
  t.after(back);
  const w = world();
  const first = await w.ask("");
  const token = "&token=" + first.take.token;
  const had = [first.take.id];
  for (let i = 0; i < 4; i++) had.push((await w.ask(token)).take.id);
  assert.equal(new Set(had).size, 5);
  // Files that light the most come before anything smaller.
  assert.ok(had.every((id) => id.split("/").length === 2));
  const full = await w.ask(token);
  assert.deepEqual([full.take, full.wait], [null, 300]);
  // One let go is one more to take. It isn't the same one.
  const other = (await w.ask(token + "&drop=" + had[0])).take.id;
  assert.ok(!had.includes(other));
  assert.equal((await w.ask(token)).take, null);
  // Somebody else can have what was let go.
  assert.equal((await w.ask("")).take.id, had[0]);
  // Three sent. Each frees its own place and earns one more.
  for (const id of had.slice(1, 4)) w.pulls.set(id, { step: "ready", at: w.at, number: 1 });
  w.at += 7 * minute;
  let more = 0;
  while ((await w.ask(token)).take) more++;
  assert.equal(more, 6);
});

test("what nobody begins is free for others after 15 minutes, and still counts for the loop that had it", async (t) => {
  t.after(back);
  const w = world();
  const first = (await w.ask("")).take;
  const token = "&token=" + first.token;
  const had = [first.id];
  for (let i = 0; i < 4; i++) had.push((await w.ask(token)).take.id);
  assert.equal((await w.begin({ id: had[1], token: first.token })).begun, had[1]);
  w.at += 16 * minute;
  assert.equal((await w.ask(token)).take, null);
  assert.equal((await w.ask("")).take.id, had[0]);
  // The one that was begun stays theirs for 90 minutes.
  const next = (await w.ask("")).take.id;
  assert.equal(next, had[2]);
  w.at += 75 * minute;
  assert.ok((await w.ask(token)).take);
});

test("a page that a neighbor sent comes after the files and before the long list", async (t) => {
  t.after(back);
  const w = world();
  const add = w.live.prepare("INSERT INTO links VALUES(?,?,?,'2026-12-25',0)");
  add.run("id/riggins", "budget", "https://www.idaho.gov/riggins");
  // This one came in since, so nobody has to open the page.
  add.run("id/boise", "budget", "https://www.idaho.gov/boise");
  let got = (await w.ask("")).take;
  let before = 0;
  while (got.known !== "sent") {
    assert.ok(got.id.split("/").length === 2 || got.kind === "update", got.id);
    before++;
    got = (await w.ask("")).take;
  }
  assert.ok(before > 0);
  assert.deepEqual([got.id, got.where], ["id/riggins/budget", "https://www.idaho.gov/riggins"]);
  await w.ask("");
  assert.equal(w.live.prepare("SELECT count(*) n FROM links WHERE place='id/boise'").get().n, 0);
});

test("reading comes first when more than ten wait, and a due record on its day", async (t) => {
  t.after(back);
  const w = world();
  for (let i = 0; i < 10; i++)
    w.pulls.set(`id/boise/laws-${i}x`, { step: "checked", at: w.at, number: i + 1 });
  assert.equal((await w.ask("")).take.kind, "load");
  w.pulls.set("or/bend/budget", { step: "checked", at: w.at, number: 11 });
  w.at += 7 * minute;
  const read = await w.ask("");
  assert.deepEqual([read.take.kind, read.take.pull > 0], ["check", true]);
  assert.match(read.then, /\.\/civic read /);
  // Reading only, for somebody with twenty pull requests open.
  w.pulls.clear();
  w.at += 7 * minute;
  assert.deepEqual([(await w.ask("&kind=check")).take.id], ["id/boise/budget"]);
});

test("asking many times at once, reading again and letting go don't make room", async (t) => {
  t.after(back);
  const w = world();
  const { token } = (await w.ask("")).take;
  const many = await Promise.all(Array.from({ length: 20 }, () => w.ask("&token=" + token)));
  assert.equal(many.filter((g) => g.take).length, 4);
  // A published record that somebody was given to read hasn't come back just because no pull request waits for it.
  const reader = world();
  const first = await reader.ask("&kind=check");
  let got = 1;
  while ((await reader.ask("&kind=check&token=" + first.take.token)).take) got++;
  assert.equal(got, 5);
  // Going through the list by letting everything go ends soon, too.
  const w2 = world();
  let last = await w2.ask("");
  const loop = last.take.token;
  let seen = 0;
  for (; last.take && seen < 100; seen++) last = await w2.ask("&token=" + loop + "&drop=" + last.take.id);
  assert.ok(seen <= 12, "let go " + seen + " in a row");
  // With no word from GitHub, nothing has come back.
  const dark = world();
  dark.env.LIVE_FILE = "";
  const one = await dark.ask("");
  let taken = 1;
  while ((await dark.ask("&token=" + one.take.token)).take) taken++;
  assert.equal(taken, 5);
});

test("over the wire: one token all the way, and it says what it has again", async () => {
  const get = async (path) =>
    (await fetch(new URL(path, url), { headers: { "CF-Connecting-IP": "10.6.0.1" } })).json();
  const one = await get("/next?keep=1");
  assert.match(one.then, /^Clone the project and run: \.\/civic new /);
  const two = await get("/next?keep=1&token=" + one.take.token);
  assert.equal(two.take.token, one.take.token);
  assert.notEqual(two.take.id, one.take.id);
  assert.equal((await get("/next?token=" + one.take.token)).take.id, two.take.id);
});
