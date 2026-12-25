import assert from "node:assert/strict";
import { test } from "node:test";
import { connect } from "./client.mjs";

const { call } = await connect();
for (const [query, government_id, measure_id, category, period] of [
  ["Spokane police", "wa/spokane", "spending", "Police", "2024"],
  ["Spokane police spending per resident", "wa/spokane", "spending", "Police", "2024"],
  ["Tacoma spending", "wa/tacoma", "spending", ""],
  ["Spokan polcie", "wa/spokane", "spending", "Police"],
  [
    "How much did Seattle spend on fire protection in 2023?",
    "wa/seattle",
    "spending",
    "Fire protection",
    "2023",
  ],
  ["Seatt police 2024", "wa/seattle", "spending", "Police", "2024"],
  ["Tacoma revenue", "wa/tacoma", "income"],
  ["King County sheriff", "wa/king-county", "spending", "Sheriff"],
  ["Bellevue property taxes", "wa/bellevue", "levy"],
  ["Walla Walla spending 2023", "wa/walla-walla", "spending", "", "2023"],
  ["Spokane County spending 2024", "wa/spokane-county", "spending", "", "2024"],
  ["Tacoma residents", "wa/tacoma", "population"],
  ["Seattle population 2023", "wa/seattle", "population", "", "2023"],
  ["Spokane schools enrollment", "wa/schools/spokane", "students"],
  ["Spokane school expenditures 2023-24", "wa/schools/spokane", "education"],
  ["Washington state operating budget 2025-27", "wa", "budget", ""],
  ["WA revenue forecast", "wa", "outlook"],
  ["Spokane FY2024", "wa/spokane", "spending", "", "FY2024"],
  ["King County tax levy", "wa/king-county", "levy"],
])
  test("search " + query, async () => {
    // The meaning layer answers from the national numbers when it can, and these have none of their own under its names.
    // The place's own figure is still found, right behind it.
    const { results } = await call("search", { query });
    const keys = results.filter((r) => r.id.startsWith("{")).map((r) => JSON.parse(r.id));
    const hit = keys.find((k) => !k.measure_id.startsWith("us/"));
    assert.equal(hit?.government_id, government_id, JSON.stringify(results));
    assert.equal(hit.measure_id, measure_id);
    if (category !== undefined) assert.equal(hit.category, category);
    if (period) assert.equal(hit.period, period);
  });
for (const [query, group, expected] of [
  ["Payments to Microsoft", "vendors", "Microsoft Corporation"],
  ["Who does the state pay the most?", "vendors", "O'Brien, Inc."],
  ["Microsfot", "vendors", "Microsoft Corporation"],
  ["Acme Constr", "vendors", "Acme Construction"],
  ["WSDOT payments", "agencies", "Department of Transportation"],
  ["Transportation agency", "agencies", "Department of Transportation"],
  ["405", "agencies", "Department of Transportation"],
])
  test("payment search " + query, async () => {
    const result = await call("find_data", { query });
    const first = result[group]?.[0];
    assert.equal(first?.vendor ?? first?.name, expected);
    assert.deepEqual(result.payments.fiscal_years, [2025]);
  });
for (const query of [
  "crime in Seattle",
  "Oregon police",
  "Tacoma permits",
  "Spokane police 1997",
  "bus trips",
])
  test("coverage " + query, async () => {
    const result = await call("find_data", { query });
    assert.ok(!result.figures && result.coverage);
  });

for (const [query, state] of [
  ["Why does California have a budget shortfall?", "California"],
  ["state budget shortfall in New York", "New York"],
  ["Texas shortfall forecast", "Texas"],
  ["Washington, DC budget shortfall", "District of Columbia"],
])
  test("never answers with Washington for " + query, async () => {
    const result = await call("find_data", { query });
    assert.ok(!result.answer && !result.figures);
    assert.equal(result.place.name, state);
    assert.equal((await call("search", { query })).results[0].id, "place:" + result.place.id);
  });
test("another state beside an explicitly named Washington gets its comparison", async () => {
  const { answer } = await call("find_data", {
    query: "Is Washington’s budget shortfall worse than Oregon?",
  });
  assert.equal(answer.answer, "The gap is $2 billion.");
});

test("answers precede figures and carry the original periods, sources and caveats", async () => {
  const query = "state budget shortfall forecast";
  const r = await call("find_data", { query });
  assert.equal(r.answer.answer, "The gap is $2 billion.");
  const first = (await call("search", { query })).results[0];
  assert.equal(first.id, r.answer.id);
  assert.equal(first.answer, r.answer.answer);
  assert.equal(first.url, r.answer.page);
  assert.deepEqual(
    first.inputs.map((i) => [i.measure_id, i.period]),
    [
      ["budget", "2025-27"],
      ["outlook", "2025-27"],
    ],
  );
  const doc = JSON.parse((await call("fetch", { id: first.id })).text);
  assert.deepEqual(doc.figures.gap.inputs, first.inputs);
  assert.match(doc.body[0], /\$2 billion/);
  assert.equal(doc.sources.fixture.url, doc.outside[0].url);
  assert.deepEqual(doc.leaves_out, ["Reserves."]);
});
test("absent and suppressed names get the same privacy explanation", async () => {
  for (const query of ["payments to ZXYTEST", "payments to QQQTEST"]) {
    const r = await call("find_data", { query });
    assert.match(r.vendor_privacy, /Name withheld \(may be a person\)/);
    assert.ok(!r.vendors?.length);
  }
});
