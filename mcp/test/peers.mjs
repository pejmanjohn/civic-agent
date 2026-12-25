// A place's page and the comparison an agent gets have to stand it beside the same places. Needs the built us.db.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { DatabaseSync } from "node:sqlite";
import { beside, one } from "../src/compare.ts";
import { subjects } from "../src/subjects.ts";

const file = (process.env.MCP_BUILD ?? "../build") + "/us.db";
const db = new DatabaseSync(file, { readOnly: true });
const prepare = (sql, args = []) => {
  const all = async () => ({ results: db.prepare(sql).all(...args) });
  return { bind: (...a) => prepare(sql, a), all, first: async () => (await all()).results[0] ?? null };
};
const env = { DB_us: { prepare } };
const ask = {
  police: "police",
  debt: "debt",
  people: "growth population",
  students: "enrollment",
  per_student: "spending per student",
};
// The page's first line keeps to 2022, the last year that asked every place. An agent gets 2024 when enough places have it.
const only = {
  police: "police",
  debt: "debt",
  people: "growth",
  students: "students",
  per_student: "per-student",
};
const of = (key) => {
  const s = subjects.find((x) => x.id === only[key]);
  return [{ ...s, years: s.years.includes("FY2022") ? ["FY2022"] : s.years }];
};
const near = (a, b) => Math.abs(a - b) <= Math.abs(b) * 0.001 + 0.001;
const said = JSON.parse(
  execFileSync("python3", ["-B", "test/peers.py", file], { maxBuffer: 16 * 1024 * 1024 }),
);
const different = [];
let same = 0;
for (const page of said) {
  const [ours] = (await beside(env, await one(env.DB_us, page.id), ask[page.key], undefined, of(page.key)))
    .compared;
  // Some districts have a number and no line on their page, so only a line is checked.
  if (page.mine === undefined) continue;
  const alike =
    ours &&
    ours.beside.who === page.of.replace(/^of /, "") &&
    ours.beside.how_many === page.among &&
    ours.beside.below === page.below &&
    near(ours.beside.middle, page.middle) &&
    near(ours.value, page.mine);
  if (alike) same++;
  else different.push([page, ours && { value: ours.value, ...ours.beside }]);
}
console.log(`${same} the same, ${different.length} different`);
for (const pair of different.slice(0, 5)) console.log(JSON.stringify(pair));
assert.ok(same >= 300);
assert.equal(different.length, 0);
