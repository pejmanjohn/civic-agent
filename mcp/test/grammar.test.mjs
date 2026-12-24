import { test } from "node:test";
import assert from "node:assert/strict";
import { connect } from "./client.mjs";
const { call } = await connect();
const query = (sql, reason) => call("query", { sql }, reason);
test("summary preserves post-aggregation units and rounding", async () => {
  const r = await query(
    "SELECT fiscal_year,round(sum(amount)/1e3,3) thousands FROM payments GROUP BY fiscal_year ORDER BY 1",
  );
  assert.deepEqual(r.rows, [{ fiscal_year: 2025, thousands: 6 }]);
});
test("independent scopes, window shares and an alias without AS", async () => {
  const r = await query(
    "WITH a AS (SELECT government_id,value FROM figures WHERE measure_id='spending' AND category='Police' AND period='2024'), b AS (SELECT government_id,value FROM figures WHERE measure_id='population' AND period='2024' AND category='') SELECT a.government_id,round(a.value/b.value,2) rate FROM a JOIN b ON a.government_id=b.government_id WHERE a.government_id IN (SELECT id FROM governments WHERE kind='city') ORDER BY 1",
  );
  assert.ok(r.rows.length > 1 && r.rows.every((row) => row.rate === 20));
  const s = await query(
    "SELECT vendor,round(100*paid/sum(paid) over (),1) pct FROM (SELECT vendor,sum(amount) paid FROM payments WHERE agency='Department of Transportation' AND fiscal_year=2025 GROUP BY 1) x ORDER BY 2 DESC",
  );
  assert.equal(s.rows[0].pct, 50);
});
test("empty equality and LIKE filters explain spelling and offer nearby names", async () => {
  const r = await query(
    "SELECT vendor,sum(amount) t FROM payments WHERE vendor='MICROSOFT CORPORATION' GROUP BY 1",
  );
  assert.deepEqual(r.rows, []);
  assert.match(r.warnings.join(" "), /Microsoft Corporation/);
  const m = await query("SELECT * FROM figures WHERE government_id='city:spokan' AND measure_id='spending'");
  assert.match(m.warnings.join(" "), /city:spokane/);
  const y = await query("SELECT sum(amount) dollars FROM payments_by_year WHERE fiscal_year=2028");
  assert.match(y.warnings.join(" "), /2025/);
  const a = await query("SELECT name FROM governments WHERE county='Kng'");
  assert.match(a.warnings.join(" "), /King/);
  const s = await query("SELECT vendor,sum(amount) t FROM payments WHERE vendor LIKE '%CROSOFT%' GROUP BY 1");
  assert.equal(s.rows[0].t, 1000);
});
const invalid = [
  "SELECT * FROM (SELECT * FROM measures CROSS JOIN governments) x",
  "WITH a AS (SELECT * FROM measures, sources) SELECT * FROM a",
  "SELECT id FROM governments g WHERE g.id IN (SELECT f.government_id FROM figures f WHERE f.government_id=g.id AND f.period='2024')",
  "SELECT g.id FROM governments g WHERE g.id IN (SELECT id FROM figures WHERE period='2024')",
  "SELECT * FROM figures a JOIN figures b ON a.period=b.period WHERE a.period='2024'",
  "SELECT * FROM figures a JOIN figures b ON a.government_id=b.government_id WHERE a.period='2024'",
  "SELECT sum(row_number() OVER ()) OVER () FROM governments",
  "SELECT rank() OVER (ORDER BY lag(name) OVER ()) FROM governments",
  "SELECT * FROM (SELECT * FROM payment_rows) t",
  "WITH x AS (SELECT * FROM figures WHERE period='2024') SELECT * FROM x a JOIN x b ON a.period=b.period",
  "SELECT name FROM governments WHERE id IN (SELECT id FROM (SELECT * FROM payments) p)",
  "SELECT * FROM (SELECT * FROM figures WHERE period='2024') a JOIN governments g ON a.government_id=g.id OR 1=1",
];
for (const [i, sql] of invalid.entries())
  test("reject unsupported scope " + i, async () =>
    query(sql, /SELECT|column|table|join|window|scope|filter/i),
  );

test("private vendors collapse before aggregation, including source names and notes", async () => {
  const label = "Name withheld (may be a person)";
  const r = await query(
    "SELECT raw_vendor,vendor,sum(payments) n FROM payments WHERE agency_code IN ('405','123') AND fiscal_year IN (2024,2025) GROUP BY 1,2",
  );
  assert.deepEqual(
    r.rows.find((v) => v.vendor === label),
    { raw_vendor: label, vendor: label, n: 2 },
  );
  assert.doesNotMatch(JSON.stringify(r), /ZXYTEST|ZYXTEST/);
  const f = await query(
    "SELECT category,value FROM figures WHERE measure_id IN ('state_payments_vendor','unknown') AND period='FY2025'",
  );
  assert.deepEqual(f.rows, [{ category: label, value: 9 }]);
  const n = await query("SELECT category,note FROM notes WHERE measure_id='state_payments_vendor'");
  assert.deepEqual(n.rows, [{ category: label, note: label }]);
  assert.deepEqual(
    (await query("SELECT vendor FROM payments_by_vendor WHERE vendor IN ('ZXYTEST  JANE','ZYXTEST,JOHN')"))
      .rows,
    [],
  );
});
