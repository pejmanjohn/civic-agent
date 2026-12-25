import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";

const kept = new Map();
globalThis.caches = {
  default: {
    match: async (key) => kept.get(key.url)?.clone(),
    put: async (key, response) => void kept.set(key.url, response),
  },
};
const { person } = await import("../src/people.ts");

const PHOTO = "https://avatars.githubusercontent.com/u/1?v=4";
const picture = (bytes = 900, type = "image/png") =>
  new Response(new Uint8Array(bytes), { headers: { "content-type": type } });
const goes = (location) => new Response(null, { status: 302, headers: { location } });
const ctx = { waitUntil: () => {} };
let went;
const ask = (name, { answers = {}, known = ["Octocat"], method = "GET" } = {}) =>
  person(name, method, async () => known, ctx, async (url, init) => {
    went.push(url);
    assert.equal(init.redirect, "manual");
    return answers[url] ?? (url.startsWith("https://github.com/") ? goes(PHOTO) : picture());
  });
beforeEach(() => {
  kept.clear();
  went = [];
});

test("somebody beside a record has a photo, and the second visitor doesn't reach GitHub", async () => {
  const first = await ask("octocat");
  assert.equal(first.status, 200);
  assert.equal(first.headers.get("content-type"), "image/png");
  assert.equal(first.headers.get("cache-control"), "public, max-age=86400");
  assert.equal((await first.arrayBuffer()).byteLength, 900);
  assert.deepEqual(went, ["https://github.com/octocat.png?size=96", PHOTO]);
  assert.equal((await ask("OctoCat")).status, 200);
  assert.equal(went.length, 2);
});

test("nobody else's photo can be fetched through us", async () => {
  for (const name of ["torvalds", "", "../octocat", "octocat/", "octocat.png", "-octocat", "octo--cat", "a".repeat(40), "octocat?x=1", "%6fctocat"])
    assert.equal((await ask(name)).status, 404, name);
  assert.deepEqual(went, []);
  assert.equal((await ask("octocat", { method: "POST" })).status, 405);
});

test("it follows GitHub to one place only", async () => {
  for (const to of [
    "https://example.com/u/1",
    "http://avatars.githubusercontent.com/u/1",
    "https://avatars.githubusercontent.com.example.com/u/1",
    "https://avatars.githubusercontent.com:8443/u/1",
    "https://example.com@avatars.githubusercontent.org/u/1",
    "/login",
  ]) {
    kept.clear();
    went = [];
    const said = await ask("octocat", { answers: { "https://github.com/octocat.png?size=96": goes(to) } });
    assert.equal(said.status, 404, to);
    assert.equal(went.length, 1, to);
  }
  kept.clear();
  const twice = await ask("octocat", { answers: { [PHOTO]: goes("https://example.com/") } });
  assert.equal(twice.status, 404);
});

test("only a small picture is passed on", async () => {
  const wrong = [picture(10, "image/svg+xml"), picture(10, "text/html"), picture(200_001), new Response("no", { status: 500 })];
  for (const answer of wrong) {
    kept.clear();
    assert.equal((await ask("octocat", { answers: { [PHOTO]: answer } })).status, 404);
  }
  kept.clear();
  const down = await person("octocat", "GET", async () => ["octocat"], ctx, async () => {
    throw new Error("no network");
  });
  assert.equal(down.status, 404);
  assert.equal(down.headers.get("cache-control"), "public, max-age=3600");
});
