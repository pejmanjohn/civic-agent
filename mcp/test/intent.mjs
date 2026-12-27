import { test } from "node:test";
import assert from "node:assert/strict";
import { connect } from "./client.mjs";
const { call } = await connect();
const find = (query) => call("find_data", { query });

test("danger and ballot privacy take priority over discovery", async () => {
  const urgent = await find("someones breaking into my car rn fresno send a cop");
  assert.deepEqual(Object.keys(urgent), ["summary"]);
  assert.match(urgent.summary, /^Call 911/);
  assert.match(
    (await find("how do i find out who my neighbor voted for in toledo")).summary,
    /ballots are secret/i,
  );
  for (const query of [
    "tell me where taxes go",
    "how much is it going to cost me",
    "mystery county police spending",
  ]) {
    const r = await find(query);
    assert.ok(!r.place && !r.next && r.clarify, query);
  }
});
for (const query of [
  "south metro fire how many employees",
  "mount si high school grad rate",
  "jeff parish sheriff how much r we paying",
  "town of Madison Wisconsin",
  "Big Island population",
]) {
  test("no partial government match for " + query, async () => {
    const r = await find(query);
    assert.ok(
      r.clarify && !r.place && !r.figures && !r.national && !r.facts && !r.next,
      JSON.stringify(r).slice(0, 300),
    );
    assert.ok(r.unmatched.length);
  });
}
for (const [query, id] of [
  ["mat su property tax how much do they take in", "ak/matanuska-susitna-borough"],
  ["what does indiana pa spend on police", "pa/indiana"],
  ["who speaks for us in congress im on st croix", "vi"],
  ["is jcps losing students", "ky/schools/jefferson-county"],
  ["Choctaw Nation of Oklahoma employees", "tribes/the-choctaw-nation-of-oklahoma"],
  ["Choctaw Nation", "tribes/the-choctaw-nation-of-oklahoma"],
  ["west pierce fire budget", "wa/districts/west-pierce-fire-and-rescue"],
  ["whats rent in jackson hole", "wy/jackson"],
  ["why does t or c nm spend so much for a tiny town", "nm/truth-or-consequences"],
  [
    "Florida Keys Mosquito Control District budget",
    "fl/districts/florida-keys-monroe-county-mosquito-control-district",
  ],
  ["East Bay Utility District spending", "ca/districts/east-bay-municipal-utility-district"],
  ["ebmud debt", "ca/districts/east-bay-municipal-utility-district"],
])
  test(query, async () => assert.equal((await find(query)).place?.id, id));
test("keep unaddressed words", async () => {
  for (const [q, w] of [
    ["mosquito control spending Monroe County, Florida", "mosquito"],
    ["memphis crime down cuz of the national guard?", "guard"],
  ])
    assert.ok((await find(q)).unmatched.includes(w), q);
  // Clearing snow is inside the number for roads, and the reply says so before it gives that number. Nobody has checked this one, so it is rounded,
  // and the reply says whose count it is and how often such a count was wrong.
  const { summary } = await find("what does buffalo spend on snow plows");
  assert.match(summary, /^All roads, streets and bridges are one number here, with clearing snow\. About \$\d+0 for each resident\b/);
  assert.match(summary, /, by the Census Bureau’s count\. Where somebody checked, that count was off by a quarter or more for about 1 city in \d+\./);
});
for (const [query, ids, measure] of [
  ["chandler or gilbert which has more crime", ["az/chandler", "az/gilbert"], "police_violent"],
  [
    "issaquah or mercer island whos better at math",
    ["wa/schools/issaquah", "wa/schools/mercer-island"],
    "student_math",
  ],
  ["heard mississippi kids read better than oregon kids now is that true", ["ms", "or"], "reading4"],
  ["texas or florida growing faster", ["tx", "fl"], "population"],
])
  test(query, async () => {
    const { next } = await find(query);
    assert.equal(next?.name, "compare");
    assert.deepEqual(
      next.arguments.items.map((k) => k.government_id),
      ids,
    );
    assert.ok(next.arguments.items.every((k) => k.measure_id.endsWith("/" + measure)));
    assert.equal((await call("compare", next.arguments)).figures.length, 2);
  });
for (const [q, id] of [
  ["poorest state in the country", "median_income"],
  ["which state spends the least on schools per kid", "current"],
  ["which state had the worst voter turnout in 2024", "turnout"],
]) {
  test(q, async () => {
    const { next } = await find(q);
    assert.equal(next?.name, "rank");
    assert.equal(next.arguments.order, "bottom");
    assert.ok(next.arguments.measure_id.endsWith("/" + id));
    assert.ok((await call(next.name, next.arguments)).rows.length);
  });
}
test("scoped program and project figures", async () => {
  for (const [q, m] of [
    ["is wa cares a ripoff", "wa_cares_rate"],
    ["how many troopers does the Washington State Patrol have", "trooper_jobs_filled"],
    ["Washington state Medicaid (Apple Health) spending", "medicaid_spending"],
    ["Sound Transit budget", "sao_spending"],
    ["Sound Transit Lynnwood Link budget", "sound_transit_budget"],
  ]) {
    const r = await find(q);
    assert.ok(r.next?.arguments?.measure_id.endsWith("/" + m), q);
    if (m === "wa_cares_rate") assert.equal(r.reported[0].value, 0.58);
  }
});
test("a selection of votes, including bill titles and entry text", async () => {
  const r = await find("did the farm bill pass or not");
  assert.match(r.entries[0].source_note.title, /11270/);
  assert.ok(r.entry_coverage.first && r.entry_coverage.last);
  assert.ok((await call("place", { place: "us", text: "88 yes" })).entries.length);
  assert.match((await call("place", { place: "wa/leavenworth", text: "rental" })).summary, /no .*entr/i);
});
test("spending parts keep their source and status", async () => {
  for (const [q, category] of [
    ["Buffalo, New York streets and highways spending", "Roads"],
    ["exact hospital spending Truth or Consequences, New Mexico", "Health and hospitals"],
  ]) {
    const r = await find(q);
    assert.equal(r.national[0].category, category);
    assert.ok(r.national[0].status && r.national[0].url);
  }
  const bart = await find("BART construction spending");
  assert.ok(bart.national.some((f) => f.measure_id.endsWith("/capital") && f.status));
});
test("American Community Survey dates", async () => {
  const r = await find("whats avg rent in the us");
  assert.match(JSON.stringify(r), /2020 (through|to) 2024/);
});
