import { readFileSync } from "node:fs";
import { connect } from "./client.mjs";
const { call } = await connect();
const holdout = process.argv.includes("--holdout");
const set = process.argv.includes("--topics")
  ? holdout
    ? "topics-holdout"
    : "topics"
  : holdout
    ? "holdout"
    : "discovery";
const cases = readFileSync(`test/${set}.tsv`, "utf8").trim().split("\n");
let correct = 0,
  direct = 0;
for (const line of cases) {
  const [query, id, target, category = "", period] = line.split("\t");
  let r = await call("find_data", { query });
  const clarified = !r.place && r.clarify && !r.alternatives?.length;
  if (clarified) r = await call("find_data", { query: "Washington State: " + query });
  const next = r.next;
  const k = next?.arguments ?? r.figures?.[0];
  const sql = k?.sql ?? "";
  let hit;
  if (id === "answer") {
    hit = r.answer?.id === "answer:" + target;
    if (hit) hit = JSON.parse((await call("fetch", { id: r.answer.id })).text).answer === r.answer.answer;
  } else if (["query", "vendor", "agency"].includes(id)) {
    hit = next?.name === "query" && sql.includes(target) && (!period || sql.includes(period));
    if (hit) hit = (await call("query", { sql })).rows.length > 0;
  } else {
    hit =
      (!next || next.name === "get_figures") &&
      k?.government_id === id &&
      k.measure_id === target &&
      k.category === category &&
      (!period || period === k.period);
    if (hit && next) await call(next.name, k);
  }
  if (hit) {
    correct++;
    if (!clarified) direct++;
  } else
    console.log(
      query,
      "=>",
      r.answer?.id,
      sql || [k?.government_id, k?.measure_id, k?.category, k?.period].join("|"),
    );
}
console.log(
  set,
  direct,
  "/",
  cases.length,
  "direct,",
  correct,
  "/",
  cases.length,
  "with Washington context on request",
);
if (correct / cases.length < 0.9) process.exitCode = 1;
