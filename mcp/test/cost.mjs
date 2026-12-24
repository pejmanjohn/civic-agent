// End-to-end local pricing check against the real snapshot. Run alone on a fresh minute.
import { connect } from "./client.mjs";
import { DatabaseSync } from "node:sqlite";
import { reviewed } from "./reviewed.mjs";
import assert from "node:assert/strict";
const { call } = await connect();
const db = new DatabaseSync("../build/public-money.db", { readOnly: true });
const { code } = db
  .prepare(
    "SELECT a.code,count(*) n FROM payment_rows p JOIN agencies a ON p.agency_id=a.id GROUP BY a.code HAVING n<=16000 ORDER BY n DESC LIMIT 1",
  )
  .get();
const { period, measure_id } = db
  .prepare(
    "SELECT period,measure_id,count(*) n FROM figures GROUP BY period,measure_id HAVING n<=7000 ORDER BY n DESC LIMIT 1",
  )
  .get();
const cases = [
  `SELECT agency, sum(amount) AS dollars FROM payments GROUP BY agency ORDER BY dollars DESC LIMIT 10`,
  `SELECT vendor, sum(amount) AS dollars FROM payments GROUP BY vendor ORDER BY dollars DESC LIMIT 10`,
  `SELECT category,subcategory,agency,vendor,fiscal_year,sum(amount) AS dollars FROM payments WHERE agency_code='${code}' GROUP BY category,subcategory,agency,vendor,fiscal_year ORDER BY dollars DESC LIMIT 10`,
  `WITH grouped AS (SELECT f.government_id,g.name,m.label,f.category,f.status,s.title,round(sum(f.value),2) AS dollars FROM figures f JOIN governments g ON f.government_id=g.id JOIN measures m ON f.measure_id=m.id JOIN sources s ON m.source_id=s.id WHERE f.period='${period}' AND f.measure_id='${measure_id}' GROUP BY f.government_id,g.name,m.label,f.category,f.status,s.title ORDER BY dollars DESC) SELECT name,title,sum(dollars) AS total FROM grouped GROUP BY name,title ORDER BY total DESC LIMIT 10`,
  `SELECT f.government_id,g.name,m.definition,s.title,f.category,sum(f.value) AS dollars FROM figures f JOIN governments g ON f.government_id=g.id JOIN measures m ON f.measure_id=m.id JOIN sources s ON m.source_id=s.id WHERE f.period='${period}' AND f.measure_id='${measure_id}' GROUP BY f.government_id,g.name,m.definition,s.title,f.category ORDER BY dollars DESC LIMIT 5`,
];
reviewed(db);
const expected = cases.map((sql) =>
  db
    .prepare(
      sql.replace(
        "FROM payments ",
        "FROM (SELECT fiscal_year,agency_code,agency,category,subcategory,reviewed(vendor) AS vendor,amount FROM payments) ",
      ),
    )
    .all(),
);
const samples = cases.map(() => []);
const reads = cases.map(() => 0);
for (let round = 0; round < 5; round++) {
  if (round && round % 2 === 0) await new Promise((resolve) => setTimeout(resolve, 61000));
  for (let j = 0; j < cases.length; j++) {
    const i = (j + round) % cases.length;
    const start = performance.now();
    const r = await call("query", { sql: cases[i] });
    samples[i].push(Math.round(performance.now() - start));
    assert.ok(r.rows.length && r.rows_read > 0);
    assert.equal(r.rows.length, expected[i].length);
    for (const [n, row] of r.rows.entries()) {
      for (const [field, value] of Object.entries(row)) {
        const want = expected[i][n][field];
        if (typeof value === "number") assert.ok(Math.abs(value - want) < 0.01);
        else assert.equal(value, want);
      }
    }
    reads[i] = Math.max(reads[i], r.rows_read);
  }
}
for (const [i, sql] of cases.entries()) {
  const ms = samples[i].sort((a, b) => a - b);
  const hourly = (reads[i] * (i < 2 ? 30 : 6) * 60 * 0.001) / 1e6;
  const connectorHourly = (reads[i] * (i < 2 ? 60 : 8) * 60 * 0.001) / 1e6;
  console.log({ sql, ms, median: ms[2], rows_read: reads[i], hourly, connectorHourly });
  assert.ok(ms[4] < 1000 && connectorHourly < 0.1);
}
