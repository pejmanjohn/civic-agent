import assert from "node:assert/strict";
import { test } from "node:test";
import { connect, spokane, seattle, school } from "./client.mjs";

const { call } = await connect();
test("exact dollars, denominator and provenance", async () => {
  const figure = await call("get_figures", { ...spokane, per: "resident", category: "Police" });
  assert.equal(figure.value, 200000);
  assert.equal(figure.usd_per, 20);
  assert.equal(figure.count.value, 10000);
  assert.equal(figure.count.period, "2024");
  assert.equal(figure.basis, "filed_actual");
  assert.equal(figure.unit, "usd");
  assert.equal(figure.status, "final");
  assert.equal(figure.title, "Synthetic public accounts");
  assert.match(figure.leaves_out, /federal/);
  assert.match(figure.definition, /Total spending/);
  assert.equal(figure.url, "https://example.org/fixture");
  assert.ok(new URL(figure.page));
});
test("school year enrollment", async () => {
  assert.equal((await call("get_figures", { ...school, per: "student" })).usd_per, 12000);
});
test("notes stay attached and comparisons warn about breaks and likely errors", async () => {
  const a = { ...spokane, government_id: "city:tacoma", period: "2023" };
  const figure = await call("get_figures", a);
  assert.equal(figure.value, 5000000);
  assert.deepEqual(figure.notes.map((n) => n.kind).sort(), ["context", "likely_error"]);
  const result = await call("compare", { items: [a, { ...a, period: "2024" }] });
  assert.deepEqual(result.figures[0].notes, figure.notes);
  assert.equal(result.figures[1].notes[0].kind, "series_break");
  assert.match(result.warnings.join(" "), /Exclude it from rankings and trends/);
  assert.match(result.warnings.join(" "), /series break/);
});
test("city spending warns about service scope", async () => {
  const comparison = await call("compare", { items: [spokane, seattle], per: "resident" });
  assert.deepEqual(
    comparison.figures.map((f) => f.usd_per),
    [100, 100],
  );
  assert.match(comparison.warnings.join(" "), /electric utility/);
});
test("two years use two different counts", async () => {
  const result = await call("compare", { items: [spokane, { ...spokane, period: "2023" }], per: "resident" });
  assert.deepEqual(
    result.figures.map((f) => f.count.value),
    [10000, 9000],
  );
});
for (const [name, second, error, per, first = spokane] of [
  ["basis", { measure_id: "budget" }, /basis differs.*Try/],
  ["measure", { measure_id: "income" }, /measure_id differs.*Try/],
  ["period type", { period: "FY2024" }, /period_type differs.*Try/],
  ["partial versus full", { period: "2025" }, /partial and full.*Try/],
  [
    "different partial cutoffs",
    { government_id: "city:tacoma" },
    /different points.*Choose/,
    undefined,
    { ...spokane, period: "2025" },
  ],
  ["category", { category: "Police" }, /category differs.*Try/],
  [
    "missing population with earlier year present",
    { government_id: "city:walla-walla" },
    /resident count.*Omit/,
    "resident",
  ],
  ["missing enrollment", { period: "2024-25" }, /student count.*Omit/, "student", school],
  ["missing figure", { period: "2016" }, /No exact figure.*find_data/],
  [
    "non-dollar amount",
    { period: "2023" },
    /Only dollar.*omit/,
    "resident",
    { ...spokane, measure_id: "population" },
  ],
  [
    "biennial amount",
    {},
    /no single matching year.*Omit/,
    "resident",
    { government_id: "wa", measure_id: "budget", period: "2025-27" },
  ],
])
  test("refuse " + name, async () => {
    await call("compare", { items: [first, { ...first, ...second }], per }, error);
  });
