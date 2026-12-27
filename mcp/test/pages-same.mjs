// The number a question gets has to be the one on the place's own page. Needs the built us.db, and takes half a minute.
// PART=2/4 checks the second quarter, so that four can run beside each other. EVERY=1 checks every place.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { open } from "../src/book.ts";
import { topicOf } from "../src/asks.ts";

const build = process.env.MCP_BUILD ?? "../build";
const held = (db) => {
  const kept = new Map();
  const prepare = (sql, args = []) => {
    const statement = () => kept.get(sql) ?? kept.set(sql, db.prepare(sql)).get(sql);
    const all = async () => ({ results: statement().all(...args) });
    return { bind: (...a) => prepare(sql, a), all, first: async () => (await all()).results[0] ?? null };
  };
  return { prepare, batch: (list) => Promise.all(list.map((s) => s.all())) };
};
const db = new DatabaseSync(build + "/us.db", { readOnly: true });
const env = { DB_us: held(db), lost: async () => new Set() };
// Washington's own file has crimes, too, and counts them in another way.
const both = existsSync(build + "/wa.db")
  ? { ...env, DB_wa: held(new DatabaseSync(build + "/wa.db", { readOnly: true })) }
  : env;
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
  [/was the lowest in (\w+) years/, "The lowest in $1 years."],
  [/was the highest in (\w+) years/, "The highest in $1 years."],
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
let silent = 0;
const off = {};
for (const id of ids) {
  const b = await open(env, id);
  for (const fact of b.rows.facts) {
    if (fact.id === "crime") {
      const here = id.startsWith("wa/") ? await open(both, id) : b;
      const now = topicOf.get("crime").tell(here).f;
      const [, reported, year] =
        /(?:reported|heard about) ([\d,]+|no) violent crimes?\b.*? in (\d{4})\./.exec(fact.say);
      // The state's count stands in where the FBI has none as new.
      if (
        now.period <= year &&
        `${now.value} ${now.period}` !== `${reported === "no" ? 0 : reported.replace(/,/g, "")} ${year}`
      )
        (off["crime, the count"] ??= []).push([id, fact.say, now.value, now.period]);
      const over = now.period === year && topicOf.get("crime").over(here);
      const [said, word] = ways.find(([said]) => said.test(fact.say)) ?? [];
      const page = said && word.replace("$1", said.exec(fact.say)[1]);
      checked += 2;
      if (over && over.word !== page)
        (off["crime, the word"] ??= []).push([id, page ?? "none", fact.say, over.word, over.say]);
    }
    const topic = topicOf.get(same[fact.id]);
    if (!topic) continue;
    const said = topic.tell(b);
    checked++;
    const ours = said && numbers(`${said.say} ${said.line ?? ""}`);
    const theirs = numbers(fact.short ?? "")[0];
    // Two counts contradict each other. Then neither says a number, and the two have to say so in the same words.
    if (theirs === undefined && /^We can’t say\. /.test(fact.say) && said?.say === fact.say) {
      silent++;
      continue;
    }
    if (
      !ours ||
      theirs === undefined ||
      said.soft ||
      !ours.some((n) => n === theirs || Math.abs(n - theirs) < 0.06 * (theirs.includes(".") ? 1 : 0))
    )
      (off[fact.id] ??= []).push([id, fact.short, fact.say, said?.say, said?.line]);
  }
}
console.log(
  `${checked} numbers at ${ids.length} places. ${silent} times both say that we can’t say. Not the same:`,
  Object.fromEntries(Object.entries(off).map(([k, v]) => [k, v.length])),
);
for (const [k, v] of Object.entries(off)) for (const x of v.slice(0, 3)) console.log(k, JSON.stringify(x));
assert.equal(Object.values(off).flat().length, 0);
