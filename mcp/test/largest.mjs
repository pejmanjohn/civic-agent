// Exercise the largest grouped vendor, with a simultaneous independent figure lookup.
import { connect } from "./client.mjs";
import { reviewed } from "./reviewed.mjs";
import { DatabaseSync } from "node:sqlite";
import assert from "node:assert/strict";
const { call } = await connect();
const db = new DatabaseSync("../build/wa.db", { readOnly: true });
reviewed(db);
const { vendor, n } = db
  .prepare(
    `SELECT reviewed(v.name) AS vendor,count(*) n FROM payment_rows p JOIN vendors v ON v.id=p.vendor_id
  GROUP BY reviewed(v.name) HAVING n<=16000 ORDER BY n DESC LIMIT 1`,
  )
  .get();
const grouped = `WITH totals AS (SELECT fiscal_year,agency,category,subcategory,raw_vendor,sum(amount) AS paid FROM payments WHERE vendor='${vendor.replaceAll("'", "''")}' GROUP BY fiscal_year,agency,category,subcategory,raw_vendor ORDER BY paid DESC) SELECT agency,category,sum(paid) AS dollars FROM totals GROUP BY agency,category ORDER BY dollars DESC LIMIT 10`;
const windowed = `WITH ranked AS (SELECT fiscal_year,agency,category,subcategory,raw_vendor,amount,
  rank() OVER (PARTITION BY agency ORDER BY amount DESC) agency_rank,
  dense_rank() OVER (PARTITION BY category ORDER BY amount DESC) category_rank
  FROM payments WHERE vendor='${vendor.replaceAll("'", "''")}')
  SELECT agency,category,sum(amount) dollars FROM ranked WHERE agency_rank<=50 AND category_rank<=100
  GROUP BY agency,category ORDER BY dollars DESC LIMIT 10`;
const subtotals = `WITH subtotals AS (SELECT fiscal_year,agency,category,subcategory,amount,
  sum(amount) OVER (PARTITION BY agency) agency_total,
  sum(amount) OVER (PARTITION BY category) category_total
  FROM payments WHERE vendor='${vendor.replaceAll("'", "''")}')
  SELECT agency,category,sum(amount) dollars,max(agency_total) agency_total,max(category_total) category_total
  FROM subtotals GROUP BY agency,category ORDER BY dollars DESC LIMIT 10`;
const sql = process.argv.includes("--subtotals")
  ? subtotals
  : process.argv.includes("--windows")
    ? windowed
    : grouped;
if (sql !== grouped && n * 3 > 32000) {
  await call(
    "query",
    { sql: sql.replace("amount,", "amount, sum(amount) OVER (PARTITION BY fiscal_year) annual,") },
    /fewer windows/,
  );
}
const expected = db
  .prepare(
    sql.replace(
      "FROM payments WHERE vendor=",
      "FROM (SELECT *,vendor AS raw_vendor FROM payments) WHERE reviewed(vendor)=",
    ),
  )
  .all();
const times = [],
  lookups = [];
let reads = 0;
for (let i = 0; i < 5; i++) {
  const start = performance.now();
  const request = call("query", { sql }).then((result) => {
    times.push(Math.round(performance.now() - start));
    return result;
  });
  await new Promise((resolve) => setTimeout(resolve, 8));
  const begin = performance.now();
  const f = await call("get_figures", {
    government_id: "wa/spokane",
    measure_id: "wa/spending-cities-and-counties/sao_spending",
    period: "2024",
  });
  lookups.push(Math.round(performance.now() - begin));
  assert.equal(f.value, 648638448);
  const r = await request;
  reads = Math.max(reads, r.rows_read);
  assert.equal(r.rows.length, expected.length);
  for (const [j, row] of r.rows.entries()) {
    assert.equal(row.agency, expected[j].agency);
    assert.equal(row.category, expected[j].category);
    assert.ok(Math.abs(row.dollars - expected[j].dollars) < 0.01);
    if (sql === subtotals)
      for (const key of ["agency_total", "category_total"])
        assert.ok(Math.abs(row[key] - expected[j][key]) < 0.01);
  }
}
console.log({
  sql,
  n,
  times,
  lookups,
  reads,
  normal: (reads * 6 * 60) / 1e9,
  connector: (reads * 8 * 60) / 1e9,
});
assert.ok(Math.max(...times) < 1000 && Math.max(...lookups) < 1000 && (reads * 8 * 60) / 1e9 < 0.1);
