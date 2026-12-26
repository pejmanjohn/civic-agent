import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { built, page } from "../../site/scripts/place.mjs";

const base = process.env.TEST_SITE ?? "http://127.0.0.1:8797";
const dir = process.env.SITE_DIR ?? "../site/dist";
const load = (path) => readFileSync(dir + "/" + path, "utf8");
const template = load("_place.html");
for (const id of [
  "tx/marfa",
  "id/boise",
  "or/portland",
  "me/portland",
  "ca/los-angeles",
  "il/cook-county",
  "ca/schools/los-angeles",
  "ny/new-york",
  "tx/king-county",
  "la/new-orleans",
  "mo/kansas-city",
  "az/phoenix",
  "id/pocatello",
  "or/eugene",
  "tx/alpine",
]) {
  if (existsSync(dir + "/" + id + ".html")) {
    const page = await fetch(base + "/" + id);
    assert.equal(page.status, 200, id);
    assert.equal(await page.text(), built(load(id + ".html"), id), id);
    continue;
  }
  const near = JSON.parse(load("near/" + id.split("/")[0] + ".json"));
  const expected = await page(id, template, near);
  assert.ok(expected);
  const r = await fetch(base + "/" + id);
  assert.equal(r.status, 200, id);
  assert.match(r.headers.get("cache-control"), /86400/);
  const actual = await r.text();
  const start = [...expected].findIndex((c, i) => actual[i] !== c);
  if (actual !== expected)
    throw new Error(
      id +
        " first difference at " +
        start +
        "\n" +
        expected.slice(start, start + 160) +
        "\n" +
        actual.slice(start, start + 160),
    );
  console.log(id, Buffer.byteLength(actual));
}
const comparison = JSON.parse(load("wa/renton.json"));
const res = await fetch(base + "/wa/renton.json");
assert.equal(res.status, 200);
assert.equal(res.headers.get("access-control-allow-origin"), "*");
const card = await res.json();
assert.equal(card.id, "wa/renton");
assert.deepEqual(card.years, comparison.years);
assert.ok(card.facts.length && card.sources.length && card.other.length);
