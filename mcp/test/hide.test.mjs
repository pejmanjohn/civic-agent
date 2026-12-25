// A name that got through, and how fast it is gone. Asks the module itself, with small databases.
import assert from "node:assert/strict";
import { test } from "node:test";
import { DatabaseSync } from "node:sqlite";
import { finder, NOT_SHOWN, without } from "../src/hide.ts";

const adapt = (raw) => ({
  prepare: (sql) => {
    const bound = (args) => ({
      bind: (...more) => bound(more),
      all: async () => ({ results: raw.prepare(sql).all(...args) }),
      first: async () => raw.prepare(sql).get(...args) ?? null,
      run: async () => raw.prepare(sql).run(...args),
    });
    return bound([]);
  },
  batch: (list) => Promise.all(list.map((s) => s.all())),
});
const TITLE = `Claim of "Pat Example" for injuries & lost pay on 5th Street`;
const state = new DatabaseSync(":memory:");
state.exec("CREATE TABLE entries(source_id TEXT,id TEXT,title TEXT,text TEXT)");
const line = state.prepare("INSERT INTO entries VALUES('wi/milwaukee/laws',?,?,?)");
line.run("item-1", TITLE, "Passed 12 to 3.");
line.run("item-2", "A new park on 5th Street", "Passed 15 to 0.");
const live = new DatabaseSync(":memory:");
live.exec("CREATE TABLE hidden(source TEXT,line TEXT);CREATE TABLE kept(name TEXT,json TEXT,at TEXT)");
const env = { LIVE: adapt(live), DB_wi: adapt(state), LIVE_FILE: "" };
const store = new Map();
globalThis.caches = {
  default: {
    match: async (key) => store.get(key.url)?.clone(),
    put: async (key, response) => void store.set(key.url, response),
  },
};
const behind = [];
const ctx = { waitUntil: (p) => behind.push(p) };
let now = Date.now();
Date.now = () => now;
/** A minute and a half later, on the same computer. */
const later = async () => {
  now += 90_000;
  store.clear();
  await ask("later");
  await Promise.all(behind.splice(0));
};
const ask = (body, type = "text/html; charset=utf-8", headers = {}) =>
  without(new Request("https://civic.sh/wi/milwaukee", { headers }), env, ctx, async (request) => {
    if (request.headers.get("If-None-Match") === '"v1"') return new Response(null, { status: 304 });
    return new Response(body, { headers: { "Content-Type": type, ETag: '"v1"', "Cache-Control": "public, max-age=3600" } });
  });

test("a hidden line is gone from every kind of answer, however its words were written", async () => {
  const untouched = await ask(TITLE);
  assert.equal(await untouched.text(), TITLE);
  assert.equal(untouched.headers.get("ETag"), '"v1"');
  live.exec("INSERT INTO hidden VALUES('wi/milwaukee/laws','item-1'),('../../x','item-2'),('zz/nowhere/laws','item-2')");
  await later();
  const html = TITLE.replace("&", "&amp;").replace(/"/, "“").replace(/"/, "”");
  const json = JSON.stringify({ title: TITLE });
  for (const [body, type] of [
    [`<h3>${html}.</h3><a title="${TITLE.replace("&", "&#38;").replaceAll('"', "&quot;")}">x</a>`, "text/html"],
    [json, "application/json"],
    [`event: message\ndata: ${JSON.stringify({ content: [{ type: "text", text: json }] })}\n\n`, "text/event-stream"],
    [`id,title\nitem-1,"${TITLE.replaceAll('"', '""')}"\n`, "text/csv"],
    ["The council voted on claim of “Pat Example” for injuries…", "text/plain"],
  ]) {
    const response = await ask(body, type);
    const said = await response.text();
    assert.doesNotMatch(said, /Example|injur|lost pay/i, type);
    assert.ok(said.includes(NOT_SHOWN), type);
    assert.equal(response.headers.get("ETag"), null);
    assert.equal(response.headers.get("Cache-Control"), "no-store");
    if (type === "application/json") assert.deepEqual(JSON.parse(said), { title: NOT_SHOWN });
  }
  // The rest of the site is as it was, and a picture is never read as text.
  assert.equal(await (await ask("A new park on 5th Street. Passed 12 to 3.")).text(), "A new park on 5th Street. Passed 12 to 3.");
  assert.equal(await (await ask(TITLE, "image/png")).text(), TITLE);
});
test("a browser that has the old page gets the new one", async () => {
  const response = await ask(TITLE, "text/html", { "If-None-Match": '"v1"' });
  assert.equal(response.status, 200);
  assert.equal(await response.text(), NOT_SHOWN);
});
test("the owner's word on Today counts too, and a silent database hides nothing less", async () => {
  live.exec("DELETE FROM hidden");
  live
    .prepare("INSERT INTO kept VALUES('live',?,'')")
    .run(JSON.stringify({ hidden: { "wi/milwaukee/laws": ["item-2"] } }));
  await later();
  assert.equal(await (await ask("A new park on 5th Street")).text(), NOT_SHOWN);
  assert.equal(await (await ask(TITLE)).text(), TITLE);
  const real = env.LIVE;
  env.LIVE = { batch: () => Promise.reject(new Error("silent")), prepare: real.prepare };
  await later();
  assert.equal(await (await ask("A new park on 5th Street")).text(), NOT_SHOWN);
  env.LIVE = real;
  // The next publish has written our words into the table, so there is nothing to look for.
  state.prepare("UPDATE entries SET title=? WHERE id='item-2'").run("A line that isn't shown");
  await later();
  assert.equal((await ask("A line that isn't shown")).headers.get("ETag"), '"v1"');
});
test("looking for a long title in a long page takes no time", () => {
  const long = Array.from({ length: 60 }, (_, i) => "word" + (i % 7)).join(" ");
  const find = new RegExp(finder(long), "giu");
  const page = (Array.from({ length: 23 }, (_, i) => "word" + (i % 7)).join(" \\\\\\ ") + " &&&&&&&& ").repeat(2000);
  const began = performance.now();
  page.replace(find, "");
  assert.ok(performance.now() - began < 1500);
});
