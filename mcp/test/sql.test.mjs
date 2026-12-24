import assert from "node:assert/strict";
import { test } from "node:test";
import { connect } from "./client.mjs";

const { call } = await connect();
const query = (sql, error) => call("query", { sql }, error);
const rejected = [
  "DELETE FROM figures",
  "UPDATE figures SET value=0",
  "INSERT INTO figures SELECT * FROM figures",
  "DROP TABLE figures",
  "PRAGMA table_info(figures)",
  "ATTACH DATABASE 'other' AS other",
  "DETACH other",
  "VACUUM",
  "ANALYZE",
  "REINDEX",
  "BEGIN",
  "COMMIT",
  "ROLLBACK",
  "REPLACE INTO vendors VALUES (1,'a',0)",
  "ALTER TABLE figures RENAME TO temp",
  "CREATE TABLE foo(x)",
  "CREATE TEMP VIEW foo AS SELECT * FROM figures",
  "SELECT * FROM figures; SELECT * FROM governments",
  "SELECT * FROM figures;DELETE FROM figures",
  "WITH a AS (SELECT * FROM figures) DELETE FROM figures",
  "WITH a AS (SELECT * FROM figures) INSERT INTO figures SELECT * FROM a",
  "WITH a AS (SELECT * FROM figures) UPDATE figures SET value=1",
  "WITH RECURSIVE a(x) AS (VALUES(0) UNION ALL SELECT x+1 FROM a) SELECT * FROM a",
  "SELECT * FROM sqlite_master",
  "SELECT * FROM pragma_database_list",
  "SELECT * FROM payment_rows",
  "SELECT * FROM vendors",
  "SELECT * FROM figures, payments",
  "SELECT * FROM figures CROSS JOIN payments",
  "SELECT * FROM figures JOIN measures ON 1=1",
  "SELECT randomblob(1000000) FROM figures",
  "SELECT load_extension('x') FROM figures",
  "SELECT * FROM payments /* comment */",
  "SELECT * FROM figures --comment",
  "SELECT * FROM figures\0",
  "SELECT * FROM figures UNION SELECT * FROM figures",
  "SELECT * FROM (SELECT * FROM payments)",
  "SELECT * FROM payments WHERE vendor=?",
  "SELECT * FROM payments WHERE vendor='unfinished",
  "SELECT * FROM figures; ;",
  "SELECT * FROM payments WHERE vendor IN vendors",
];
for (const [i, sql] of rejected.entries())
  test("reject unsafe or unbounded input " + (i + 1), async () => {
    await query(sql, /SELECT|table|functions|Join|column/);
  });
test("tables and columns have actionable errors", async () => {
  await query("SELECT * FROM cities", /governments.*figures/);
  await query("SELECT dollars FROM figures", /dollars.*value/);
});
test("aggregate returns input basis and status before grouping", async () => {
  const result = await query(
    "SELECT sum(value) AS amount FROM figures WHERE government_id='city:spokane' AND measure_id='spending' AND category='' AND period_type='calendar_year'",
  );
  assert.equal(result.rows[0].amount, 2500000);
  assert.deepEqual(result.input_basis_status.map((r) => r.status).sort(), ["final", "partial"]);
  assert.equal(result.input_basis_status[0].basis, "filed_actual");
  assert.match(result.rules, /partial/);
});
test("CTE and grouped payments", async () => {
  const result = await query(
    "WITH totals AS (SELECT vendor, sum(amount) AS paid FROM payments GROUP BY vendor) SELECT * FROM totals ORDER BY paid DESC LIMIT 1;",
  );
  assert.deepEqual(result.rows, [{ vendor: "O'Brien, Inc.", paid: 3000 }]);
  assert.equal(result.basis, "payment");
});
test("dimension joins and quoted values", async () => {
  const result = await query(
    "SELECT g.name, f.value, m.basis, s.url FROM figures f JOIN governments g ON f.government_id=g.id JOIN measures m ON m.id=f.measure_id JOIN sources s ON m.source_id=s.id WHERE g.id='city:spokane' AND f.measure_id='spending' AND f.period='2024' AND f.category='Police'",
  );
  assert.deepEqual(result.rows, [
    { name: "Spokane", value: 200000, basis: "filed_actual", url: "https://example.org/fixture" },
  ]);
  assert.deepEqual((await query("SELECT amount FROM payments WHERE vendor='O''Brien, Inc.'")).rows, [
    { amount: 3000 },
  ]);
  assert.equal((await query("SELECT '; DELETE' AS text FROM governments LIMIT 1")).rows[0].text, "; DELETE");
});
test("row and byte caps never cut a JSON row", async () => {
  const narrow = await query("SELECT value FROM figures LIMIT 1000");
  assert.equal(narrow.rows.length, 100);
  assert.equal(narrow.truncated, true);
  const wide = await query("SELECT * FROM figures");
  assert.ok(wide.rows.length > 0 && wide.rows.length < 100 && wide.truncated);
  assert.ok(Buffer.byteLength(JSON.stringify(wide)) < 14000);
});
