import { test } from "node:test";
import assert from "node:assert/strict";
import { connect } from "./client.mjs";
const { call } = await connect();
const sql = (sql, error) => call("query", { sql }, error);
test("the same reviewed Molina amount, raw spellings and link on both surfaces", async () => {
  const category = "Molina Healthcare of Washington";
  const f = await call("get_figures", {
    government_id: "wa",
    measure_id: "wa/payments/state_payments_vendor",
    category,
    period: "FY2025",
  });
  const r = await sql(
    "SELECT vendor, sum(amount) AS dollars FROM payments WHERE fiscal_year=2025 GROUP BY vendor ORDER BY dollars DESC LIMIT 5",
  );
  assert.equal(f.value, 6235646401.29);
  assert.equal(r.rows[0].dollars, f.value);
  assert.equal(r.rows[0].vendor, category);
  assert.deepEqual(r.vendor_groups[category], [
    "MOLINA HEALTHCARE OF WA INC",
    "MOLINA HEALTHCARE OF WASHINGTON",
  ]);
  assert.deepEqual(f.raw_names, r.vendor_groups[category]);
  assert.match(f.page, /payments\/molina-healthcare-of-washington$/);
  assert.equal(r.pages[0], f.page);
  const detail = await sql(
    "SELECT raw_vendor, sum(amount) AS dollars FROM payments WHERE vendor='Molina Healthcare of Washington' AND fiscal_year=2025 GROUP BY raw_vendor",
  );
  assert.equal(detail.rows.length, 2);
});
test("raw selections require a bounded input, not an output limit", async () => {
  await sql(
    "SELECT category,subCategory,amount FROM payments GROUP BY category,subcategory,amount LIMIT 1",
    /payments_by/,
  );
  await sql("SELECT * FROM payments WHERE fiscal_year=2025 OR agency_code='300'", /payments_by/);
  await sql("SELECT * FROM payments WHERE agency_code='405'", /payments_by/);
  await sql(
    "WITH y AS (SELECT amount, COUNT(*) AS n FROM payments GROUP BY amount) SELECT * FROM y",
    /payments_by/,
  );
});
test("warn based on the matching input rows", async () => {
  const mixed = await sql(
    "SELECT sum(value) AS dollars FROM figures WHERE government_id=='wa/spokane' AND measure_id='wa/spending-cities-and-counties/sao_spending' AND period='2024'",
  );
  assert.match(mixed.warnings.join(" "), /double.count.*category\s*=\s*''/i);
  const r = await sql(
    "SELECT government_id,value/1e9 as billions FROM figures WHERE measure_id='wa/spending-cities-and-counties/sao_spending' AND category='Water' AND period='2015' ORDER BY value DESC LIMIT 5",
  );
  assert.match(r.warnings.join(" "), /likely_error.*likely_error\s*=\s*0/);
  const clean = await sql(
    "SELECT value FROM figures WHERE measure_id='wa/spending-cities-and-counties/sao_spending' AND category='Water' AND period='2015' AND likely_error=0 ORDER BY value DESC",
  );
  assert.deepEqual(clean.warnings, []);
});
for (const [name, ids, category, measure_id, pattern, periods, per] of [
  ["revenue", ["wa/tacoma", "wa/spokane"], "", "wa/spending-cities-and-counties/sao_revenue", /utilit/],
  [
    "districts",
    ["wa/districts/sound-transit", "wa/districts/spokane-conservation-district"],
    "",
    "wa/spending-cities-and-counties/sao_spending",
    /Transportation Authority.*Conservation District/,
  ],
  [
    "city service",
    ["wa/kent", "wa/everett"],
    "Fire and emergency medical services",
    "wa/spending-cities-and-counties/sao_spending",
    /separate.*district/i,
  ],
  [
    "county denominator",
    ["wa/yakima", "wa/yakima-county"],
    "Police and sheriff",
    "wa/spending-cities-and-counties/sao_spending",
    /includes city residents.*89,635/,
    undefined,
    "resident",
  ],
  [
    "intermediate break",
    ["wa/aberdeen", "wa/aberdeen"],
    "Federal grants and awards",
    "wa/spending-cities-and-counties/sao_revenue",
    /2019.*series break.*fourfold/i,
    ["2020", "2018"],
  ],
])
  test(name, async () => {
    const items = ids.map((government_id, i) => ({
      government_id,
      category,
      measure_id,
      period: periods?.[i] ?? "2024",
    }));
    const r = await call("compare", { items, per });
    assert.match(r.warnings.join(" "), pattern);
  });
test("school count matches OSPI enrollment, no double division", async () => {
  const k = {
    government_id: "wa/schools/seattle",
    measure_id: "wa/spending-schools/school_spending",
    period: "2023-24",
    per: "student",
  };
  const r = await call("get_figures", k);
  assert.equal(r.count.measure_id, "wa/spending-schools/school_enrollment");
  assert.match(r.page, /schools\/seattle$/);
  await call(
    "get_figures",
    { ...k, measure_id: "wa/spending-schools/school_spending_per_student" },
    /already/,
  );
});
test("coverage, partial matches and dates", async () => {
  const r = await call("find_data", { query: "Seattle police overtime budget" });
  assert.ok(r.unmatched.includes("overtime"));
  // What was asked isn't here, so no number comes first. The police's whole budget is offered after that, by its name.
  assert.match(r.summary, /^We don’t have anything on “overtime/);
  assert.match(r.coverage, /local budgets.*filed actual spending/i);
  assert.equal(r.closest.next.arguments.category, "Police and sheriff");
  assert.equal((await call("find_data", { query: "state budget 2026" })).next.arguments.period, "2025-27");
});
test("state topics stay at the state level when the specific service is missing", async () => {
  const housing = await call("find_data", { query: "how much does the state spend on homelessness" });
  assert.equal(housing.next.arguments.government_id, "wa");
  assert.ok(housing.unmatched.length);
  const unspecified = await call("find_data", { query: "capital gains tax revenue" });
  assert.ok(unspecified.clarify && !unspecified.place && !unspecified.figures);
  const tax = await call("find_data", { query: "Washington State: capital gains tax revenue" });
  assert.equal(tax.next.arguments.measure_id, "wa/budget-revenue/general_fund_actual");
  assert.ok(tax.unmatched.includes("gains"));
});
test("indexed rankings across years match reported totals", async () => {
  for (const [column, table] of [
    ["category", "payments_by_category"],
    ["agency", "payments_by_agency"],
    ["fiscal_year", "payments_by_year"],
  ]) {
    const query = (source) =>
      `SELECT ${column}, sum(amount) AS dollars FROM ${source} GROUP BY ${column} ORDER BY dollars DESC LIMIT 10`;
    const summary = await sql(query(table));
    const result = await sql(query("payments"));
    assert.deepEqual(result.rows, summary.rows);
    assert.ok(result.rows.length >= 5 && result.rows_read < 5000);
  }
});
test("vendor citation and aggregate link use the same reviewed recipient", async () => {
  const { results } = await call("search", { query: "Molina payments FY2025" });
  const f = await call("fetch", { id: results[0].id });
  const r = await sql(
    "SELECT sum(amount) AS amount FROM payments WHERE vendor='Molina Healthcare of Washington' AND fiscal_year=2025",
  );
  assert.equal(r.pages[0], f.url);
  assert.equal(r.rows[0].amount, JSON.parse(f.text).value);
  assert.equal(r.vendor_groups["Molina Healthcare of Washington"].length, 2);
});
test("measure words alone cannot select a subcategory or a partial district name", async () => {
  for (const [query, government_id, measure_id, category = ""] of [
    ["Tacoma capital spending", "wa/tacoma", "wa/spending-cities-and-counties/sao_capital"],
    ["King County debt payments 2024", "wa/king-county", "wa/spending-cities-and-counties/sao_debt_payments"],
    ["Washington general fund forecast", "wa", "wa/budget-outlook/erfc_revenue", "General Fund-State"],
  ]) {
    const { next } = await call("find_data", { query });
    assert.deepEqual(
      [next.arguments.government_id, next.arguments.measure_id, next.arguments.category],
      [government_id, measure_id, category],
    );
  }
});
