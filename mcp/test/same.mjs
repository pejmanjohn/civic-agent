// node same.mjs <file> <file>   Are two SQLite files the same, table by table, row by row, in order? Ours aside.
import { DatabaseSync } from "node:sqlite";
const [a, b] = process.argv.slice(2).map((p) => new DatabaseSync(p, { readOnly: true }));
const schema = "SELECT type,name,sql FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%' AND name NOT LIKE '\\_cf%' ESCAPE '\\' AND name NOT IN ('civic_parts','civic_release','load_steps') ORDER BY name";
const sa = a.prepare(schema).all(), sb = b.prepare(schema).all();
let bad = JSON.stringify(sa) !== JSON.stringify(sb) ? 1 : 0;
if (bad) console.log("schema differs");
let rows = 0;
for (const { name, sql } of sa.filter((o) => o.type === "table")) {
  const q = `SELECT ${/WITHOUT\s+ROWID\s*$/i.test(sql) ? "" : "rowid,"}* FROM "${name}"`;
  const [x, y] = [a, b].map((db) => { const s = db.prepare(q); s.setReturnArrays(true); return s.iterate(); });
  let n = 0, differ = 0;
  for (;;) {
    const p = x.next(), r = y.next();
    if (p.done && r.done) break;
    if (p.done !== r.done || JSON.stringify(p.value) !== JSON.stringify(r.value)) { differ++; if (p.done || r.done) break; }
    n++;
  }
  rows += n;
  if (differ) { bad++; console.log("DIFFERENT", name, differ); }
}
console.log(bad ? "NOT THE SAME" : `the same: ${sa.filter((o) => o.type === "table").length} tables, ${rows} rows, in order`);
process.exitCode = bad ? 1 : 0;
