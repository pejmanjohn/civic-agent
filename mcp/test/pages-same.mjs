// The number a question gets has to be the one on the place's own page. Needs the built us.db, and takes half a minute.
// PART=2/4 checks the second quarter, so that four can run beside each other. EVERY=1 checks every place.
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { open } from "../src/book.ts";
import { topicOf } from "../src/asks.ts";

const db = new DatabaseSync((process.env.MCP_BUILD ?? "../build") + "/us.db", { readOnly: true });
const kept = new Map();
const prepare = (sql, args = []) => {
  const statement = () => kept.get(sql) ?? kept.set(sql, db.prepare(sql)).get(sql);
  const all = async () => ({ results: statement().all(...args) });
  return { bind: (...a) => prepare(sql, a), all, first: async () => (await all()).results[0] ?? null };
};
const env = { DB_us: { prepare, batch: (list) => Promise.all(list.map((s) => s.all())) } };
// What each fact on a page is called here, and where the same number stands in our sentence.
const same = {
  police: "police",
  spending: "spending",
  "property-tax": "property-tax",
  debt: "debt",
  staff: "staff",
  income: "income",
  rent: "rent",
  people: "people",
  "tax-bill": "tax-bill",
  unemployment: "unemployment",
  voted: "voted",
  "per-student": "per-student",
  teachers: "class-size",
  students: "students",
  graduation: "graduation",
};
/** Which way the page says it goes, and the word that the same question gets here. */
const ways = [
  [/went up /, "Up."],
  [/went down /, "Down."],
  [/about as many/, "About the same."],
  [/goes up and down/, "It goes up and down."],
];
const every = Number(process.env.EVERY ?? 7);
const [part, parts] = (process.env.PART ?? "1/1").split("/").map(Number);
const ids = db
  .prepare(
    "SELECT p.id FROM places p JOIN facts f ON f.place=p.pk WHERE p.active=1 AND p.kind IN ('city','town','county','school','state') AND (p.pk%?=0 OR p.population>150000)",
  )
  .all(every)
  .map((r) => r.id)
  .filter((_, i) => i % parts === part - 1);
const numbers = (s) => (s.match(/\$?\d[\d,.]*\d|\$?\d/g) ?? []).map((n) => n.replace(/[$,]/g, ""));
let checked = 0;
const off = {};
for (const id of ids) {
  const b = await open(env, id);
  for (const fact of b.rows.facts) {
    if (fact.id === "crime") {
      const over = topicOf.get("crime").over(b);
      const page = ways.find(([said]) => said.test(fact.say))?.[1];
      checked++;
      if (over && over.word !== page)
        (off["crime, the word"] ??= []).push([id, page ?? "none", fact.say, over.word, over.say]);
    }
    const topic = topicOf.get(same[fact.id]);
    if (!topic) continue;
    const said = topic.tell(b);
    checked++;
    const ours = said && numbers(`${said.say} ${said.line ?? ""}`);
    const theirs = numbers(fact.short ?? "")[0];
    if (
      !ours ||
      said.soft ||
      !ours.some((n) => n === theirs || Math.abs(n - theirs) < 0.06 * (theirs.includes(".") ? 1 : 0))
    )
      (off[fact.id] ??= []).push([id, fact.short, fact.say, said?.say, said?.line]);
  }
}
console.log(
  `${checked} numbers at ${ids.length} places. Not the same:`,
  Object.fromEntries(Object.entries(off).map(([k, v]) => [k, v.length])),
);
for (const [k, v] of Object.entries(off)) for (const x of v.slice(0, 3)) console.log(k, JSON.stringify(x));
assert.equal(Object.values(off).flat().length, 0);
