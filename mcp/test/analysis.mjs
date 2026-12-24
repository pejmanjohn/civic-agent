import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { setTimeout as wait } from "node:timers/promises";
import { connect } from "./client.mjs";
import { reviewed } from "./reviewed.mjs";

const cases = readFileSync("test/analysis.tsv", "utf8")
  .trim()
  .split("\n")
  .map((row) => row.split("\t"));
assert.equal(cases.length, 40);
const db = new DatabaseSync("../build/public-money.db", { readOnly: true });
reviewed(db);
db.exec(`CREATE TEMP VIEW payments AS SELECT fiscal_year,agency_code,agency,category,subcategory,vendor raw_vendor,reviewed(vendor) vendor,amount,payments FROM main.payments;
CREATE TEMP VIEW payments_by_agency AS SELECT fiscal_year,agency_code,agency,sum(amount) amount FROM main.payments GROUP BY 1,2,3;
CREATE TEMP VIEW figures AS SELECT f.*,EXISTS(SELECT 1 FROM main.notes n WHERE n.government_id=f.government_id AND n.measure_id=f.measure_id AND n.category=f.category AND n.period=f.period AND n.kind='likely_error') likely_error FROM main.figures f;`);
const expected = cases.map(([question, sql], i) => {
  const rows = db.prepare(sql).all();
  if (!rows.length || Object.values(rows[0]).every((v) => v == null)) throw new Error(question);
  if (process.argv.includes("--reference")) console.log(i + 1, rows.length, JSON.stringify(rows[0]));
  return rows;
});
if (!process.argv.includes("--reference")) {
  const { call } = await connect();
  let pass = 0;
  const failed = [];
  const reads = [];
  const start = Number(process.env.START ?? 1) - 1,
    end = Number(process.env.END ?? cases.length);
  for (let i = start; i < end; i++) {
    // At most six potentially large reads per real quota window.
    if (i > start && [12, 20, 27, 33].includes(i)) await wait(61000);
    const [question, sql] = cases[i];
    try {
      const r = await call("query", { sql });
      assert.equal(r.rows.length, expected[i].length);
      const canonical = (rows) =>
        sql.toLowerCase().includes("order by")
          ? rows
          : rows.toSorted((a, b) => a.vendor.localeCompare(b.vendor));
      const want = canonical(expected[i]);
      for (const [j, row] of canonical(r.rows).entries()) {
        assert.deepEqual(Object.keys(row), Object.keys(want[j]));
        for (const [k, value] of Object.entries(row)) {
          const ref = want[j][k];
          if (typeof ref === "number")
            assert.ok(
              typeof value === "number" && Math.abs(value - ref) < 1e-5 + Math.abs(ref) * 1e-12,
              `${k} ${value} vs ${ref}`,
            );
          else assert.equal(value, ref);
        }
      }
      pass++;
      reads.push(r.rows_read);
      console.log(i + 1, "OK", r.rows.length, r.rows_read);
    } catch (e) {
      failed.push(i + 1);
      console.log(i + 1, question, e.message.slice(0, 300));
    }
  }
  console.log({ pass, failed, maximumReads: Math.max(...reads) });
  if (failed.length) process.exitCode = 1;
}
