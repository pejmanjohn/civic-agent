import assert from "node:assert/strict";
import { test } from "node:test";
import { connect, url } from "./client.mjs";

const { client, call } = await connect();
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
test("a figure its source says is probably wrong is in no ranking and no comparison", async () => {
  const debt = { measure_id: "us/spending-governments/spending", period: "FY2022" };
  await call("rank", { ...debt, kind: "city", limit: 50 }, /We don't rank this\./);
  const pair = ["wi/appleton", "or/bend"].map((government_id) => ({ ...debt, government_id }));
  await call("compare", { items: pair }, /We don’t set these side by side/);
});
test("canonical ids in questions take precedence and missing ones give an error", async () => {
  const data = await call("find_data", { query: "tx/marfa budget shortfall" });
  assert.equal(data.place.id, "tx/marfa");
  assert.ok(!data.answer);
  await call("find_data", { query: "tx/made-up-id budget shortfall" }, /Unknown place/);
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
  // The sample has no file to draw it from, so the tables give it, and it is kept for a minute.
  assert.match(page.headers.get("cache-control"), /s-maxage=60$/);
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
test("a page can ask which state it is read from, and nothing about it is kept", async () => {
  const where = async (cf) => {
    const response = await fetch(new URL("/where", url), {
      headers: cf && { "MF-CF-Blob": JSON.stringify(cf) },
    });
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    return (await response.json()).state;
  };
  assert.equal(await where({ country: "US", regionCode: "OH", city: "Dayton" }), "oh");
  assert.equal(await where({ country: "PR", regionCode: "SJ" }), "pr");
  assert.equal(await where({ country: "CA", regionCode: "ON" }), "");
  assert.equal(await where({ country: "US" }), "");
});
test("a change in how everybody is counted comes with every place, and 2017 is never set beside 2022", async () => {
  const police = { measure_id: "us/spending-governments/spending", category: "Police" };
  const one = await call("get_figures", { ...police, government_id: "or/bend", period: "FY2022" });
  assert.deepEqual(
    one.source_notes.map((n) => n.kind),
    ["series_break"],
  );
  // A note about the country's own total isn't about Bend.
  const total = await call("get_figures", {
    ...police,
    category: "",
    government_id: "or/bend",
    period: "FY2022",
  });
  assert.deepEqual(
    total.source_notes.map((n) => n.kind),
    ["series_break"],
  );
  const items = ["FY2017", "FY2022"].map((period) => ({ ...police, government_id: "or/bend", period }));
  const text = await call("compare", { items }, /changed what it counts as spending in 2022/);
  assert.match(text, /FY2017 about \d+0000, .*FY2022 about \d+0000/);
  const found = await call("find_data", { query: "How much does Medford, Oregon spend on police?" });
  assert.ok(found.source_notes.some((n) => n.kind === "series_break"));
});
test("a place's facts have the sentence that its page is known by, and what is civic before it", async () => {
  const { facts } = await call("place", { place: "or/bend" });
  // It says how many people came, and nobody in office decides that.
  assert.deepEqual(facts.map((f) => f.id), ["police", "opening"]);
  const [, opening] = facts;
  assert.deepEqual([opening.add, opening.unknown], ["budget", "What the change means for its budget."]);
  const next = await (
    await fetch(new URL("/next/or/bend?look=1", url), { headers: { "CF-Connecting-IP": "10.4.1.1" } })
  ).json();
  assert.match(next.say, new RegExp(`^${opening.say.replaceAll(".", "\\.")} \\d+ records are missing for Bend: people in office, budget, `));
});
test("nobody is told that a city, county or school district is a government", async () => {
  const said = [];
  for (const [name, input] of [
    ["find_data", { query: "Bend, Oregon audits" }],
    ["find_data", { query: "Who runs it?" }],
    ["find_data", { query: "Xyzzy County, Oregon budget" }],
    ["find_data", { query: "Portland police" }],
    ["place", { place: "or/bend" }],
    ["place", { place: "or/lane-county", record: "budget" }],
    ["place", { place: "Xyzzyplugh" }],
    ["fetch", { id: "place:or/nowhere" }],
  ])
    said.push((await client.callTool({ name, arguments: input })).content[0].text);
  for (const { title, description } of (await client.listTools()).tools) said.push(title + " " + description);
  for (const text of said)
    assert.doesNotMatch(
      text,
      /\b(?:a|the|this|that|each|which|what|full|matching|unknown|no) government\b(?! spending)/i,
    );
});
