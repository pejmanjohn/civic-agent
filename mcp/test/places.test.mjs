import assert from "node:assert/strict";
import { test } from "node:test";
import { connect, url } from "./client.mjs";

const { call } = await connect();
const measure_id = "us/services/visits",
  period = "FY2024";
const items = ["or/portland", "me/portland"].map((government_id) => ({ government_id, measure_id, period }));

test("the place tool filters quoted notices by government, date, record and text", async () => {
  const input = {
    place: "tx/marfa",
    date: "2024-06-03",
    until: "2024-06-03",
    record: "meetings",
    text: "budget",
  };
  const result = await call("place", input);
  assert.equal(result.entries.length, 1);
  assert.equal(result.entries[0].status, "cancelled");
  assert.equal(result.entries[0].source_note.text, "<b>Notice</b>");
  assert.deepEqual((await call("place", { ...input, place: "or/portland" })).entries, []);
  assert.deepEqual((await call("place", { ...input, text: "water" })).entries, []);
  assert.deepEqual((await call("place", { ...input, record: "laws" })).entries, []);
  assert.ok(result.squares.not_in.includes("services"));
  assert.ok(result.national_records.includes("services"));
});
test("a national comparison shows different year ends and rankings exclude estimates", async () => {
  const result = await call("compare", { items });
  assert.deepEqual(
    result.figures.map((r) => r.value),
    [42, 61],
  );
  assert.match(result.warnings.join(" "), /different dates/);
  const rank = await call("rank", { measure_id, period, kind: "city" });
  assert.deepEqual(
    rank.rows.map((r) => r.value),
    [61, 42],
  );
  assert.equal(rank.excluded.estimated, 1);
  assert.equal(rank.rows[1].previous, 5);
  assert.match(rank.rows[1].warning, /factor of four/);
  assert.match(result.figures[0].warning, /factor of four/);
  await call("compare", { items: [items[0], { ...items[1], measure_id: "wa/other" }] }, /no shared measure/);
  assert.match(rank.warnings.join(" "), /different dates/);
});
test("canonical ids in questions take precedence and missing ones give an error", async () => {
  const data = await call("find_data", { query: "tx/marfa budget shortfall" });
  assert.equal(data.place.id, "tx/marfa");
  assert.ok(!data.answer);
  await call("find_data", { query: "tx/made-up-id budget shortfall" }, /Unknown government/);
  await call("query", { sql: "SELECT id FROM governments", state: "us" }, /national measures/);
});
test("place search and site search agree on both King Counties", async () => {
  const site = await (await fetch(new URL("/find?q=King+County", url))).json();
  const result = await call("find_data", { query: "King County" });
  assert.equal(result.place.id, site.places[0].id);
  assert.ok(result.alternatives.some((p) => p.id === "tx/king-county"));
  assert.ok(site.places.some((p) => p.id === "tx/king-county"));
});
test("a dynamic place page uses the registry, local gaps and dated national figures", async () => {
  const page = await fetch(new URL("/tx/marfa", url));
  assert.equal(page.status, 200);
  assert.match(page.headers.get("cache-control"), /86400/);
  const html = await page.text();
  assert.match(html, /<title>Marfa, Texas.*civic.sh/);
  assert.match(html, /estimated .*100.*visits in 2024/);
  assert.match(html, /href="https:\/\/civic.sh\/tx\/marfa"/);
  assert.doesNotMatch(html, /noindex/);
  const miss = await fetch(new URL("/tx/marffa", url));
  assert.equal(miss.status, 404);
  assert.match(await miss.text(), /Did you mean .*tx\/marfa/);
});
test("JSON cards have the unabridged facts, sources and local coverage for a place", async () => {
  const card = await fetch(new URL("/tx/marfa.json", url));
  assert.equal(card.status, 200);
  assert.equal(card.headers.get("access-control-allow-origin"), "*");
  assert.match(card.headers.get("cache-control"), /86400/);
  const data = await card.json();
  assert.equal(data.id, "tx/marfa");
  assert.equal(data.squares.services.national, true);
  assert.equal(data.facts[0].short, "100");
  assert.equal(data.sources[0].id, "us/services");
  assert.ok(data.other.some((p) => p.id === "tx/presidio-county"));
  const missing = await fetch(new URL("/tx/marffa.json", url));
  assert.equal(missing.status, 404);
  assert.ok((await missing.json()).suggestions.some((p) => p.id === "tx/marfa"));
});
