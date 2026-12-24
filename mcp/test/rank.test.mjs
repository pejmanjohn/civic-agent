import assert from "node:assert/strict";
import { test } from "node:test";
import { connect } from "./client.mjs";
const { call } = await connect();
const base = { kind: "city", measure_id: "spending", period: "2024" };
test("rank suggests nearby real categories, counties and measures", async () => {
  const r = await call("rank", { ...base, category: "Polic" });
  assert.equal(r.rows.length, 0);
  assert.match(r.warnings.join(" "), /Police/);
  await call("rank", { ...base, county: "Kng" }, /King/);
  await call("rank", { ...base, measure_id: "spendin" }, /spending/);
});
test("rank matches compare, with one set of citations, missing counts and county filter", async () => {
  const r = await call("rank", { ...base, county: "King", per: "resident", min_population: 20000, limit: 2 });
  assert.equal(r.rows.length, 2);
  assert.equal(r.rows[0].value, 100);
  assert.equal(r.basis, "filed_actual");
  assert.ok(r.pages.every((p) => p.includes("/places/")));
  assert.ok(!("basis" in r.rows[0]) && !("page" in r.rows[0]));
  assert.match(r.warnings.join(" "), /utilities/);
  assert.equal(r.source.url, "https://example.org/fixture");
  const s = await call("rank", { ...base, category: "Police", order: "bottom", per: "resident" });
  assert.match(s.warnings.join(" "), /separate.*district/);
  assert.equal(s.excluded.missing_count, 1);
  assert.equal(s.rows[0].value, 20);
});
test("ranking counts missing reports and removes suspect filings before sorting", async () => {
  const r = await call("rank", { ...base, period: "2023" });
  assert.equal(r.excluded.likely_error, 1);
  assert.match(r.warnings.join(" "), /likely_error/);
  assert.ok(!r.rows.some((f) => f.government_id === "city:tacoma"));
  await call("rank", { ...base, period: "2025" }, /partial/);
  const m = await call("rank", { ...base, period: "2025", county: "King" });
  assert.ok(m.excluded.no_figure > 0);
});
test("rank by change uses the count for each year and excludes a bad baseline", async () => {
  const r = await call("rank", { ...base, per: "resident", since: "2023" });
  assert.equal(r.excluded.likely_error, 1);
  assert.ok(Math.abs(r.rows[0].change - (100 - 1000000 / 9000)) < 1e-8);
  assert.equal(r.excluded.missing_count, 1);
});
test("student ranks use a matching denominator", async () => {
  const r = await call("rank", {
    kind: "school",
    measure_id: "education",
    period: "2023-24",
    per: "student",
    min_enrollment: 2000,
  });
  assert.equal(r.rows[0].value, 12000);
  await call("rank", { ...base, kind: "special" }, /district_type/);
  await call("rank", { ...base, since: "2025" }, /earlier/);
  await call("rank", { ...base, per: "student" }, /school/);
});
