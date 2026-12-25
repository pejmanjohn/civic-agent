// One question said five ways has one meaning: the same place, measure, category, period and number, from find_data, compare,
// get_figures and rank, and on the place's own page. Needs real data: see d1.mjs. PART=2/4 asks the second quarter, so that
// four can run beside each other in a quarter of a minute.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { changeAnything, findData } from "../src/find.ts";
import { figure } from "../src/national.ts";
import { rank } from "../src/rank.ts";
import { answerAt, answerTo } from "../src/answer.ts";
import { databases, limiter, visit } from "./d1.mjs";
import { otherPlaces, others, wordings } from "./wordings.mjs";

const env = databases();
const [part, parts] = (process.env.PART ?? "1/1").split("/").map(Number);
let turn = 0;
const mine = () => turn++ % parts === part - 1;
const wrong = new Map();
/** One mistake shows at many places, so it is listed once, by what went wrong and how the question was put. */
const off = (what, way, ...rest) => {
  const line = `${what} | ${way}`;
  wrong.set(line, [
    ...(wrong.get(line) ?? []),
    rest.map((w) => (typeof w === "string" ? w : JSON.stringify(w))).join(" | "),
  ]);
};
const bones = (is) => [
  is.place,
  is.subject,
  is.asks,
  is.measure_id,
  is.category,
  is.period,
  is.per ?? "",
  is.value,
];
const near = (a, b) => a === b || Math.abs(a - b) <= 0.006 * Math.max(1, Math.abs(b));
const allow = async () => true;
const count = { questions: 0, ways: 0, boxed: 0, addresses: 0, compared: 0, figures: 0, ranked: 0, pages: 0 };

/** The number that the place's own page prints for a subject. Washington's pages are built from its own files. */
const factOf = { teachers: "class-size" };
async function onPage(is) {
  if (is.place.startsWith("wa/")) {
    const file = `${process.env.SITE_DIR}/${is.place}.html`;
    if (is.per !== "resident" || !existsSync(file)) return;
    const text = readFileSync(file, "utf8").replace(/<[^>]*>/g, " ");
    const number = Math.round(is.value).toLocaleString("en-US");
    return text.includes(is.category) || text.includes("Police")
      ? { short: number, there: text.includes("$" + number) }
      : undefined;
  }
  const row = await env.DB_us.prepare("SELECT json FROM facts WHERE place=(SELECT pk FROM places WHERE id=?)")
    .bind(is.place)
    .first();
  const fact = JSON.parse(row?.json ?? "[]").find((f) => (factOf[f.id] ?? f.id) === is.subject);
  return fact?.short && { short: fact.short };
}
const kindOf = async (id) => env.DB_us.prepare("SELECT kind FROM places WHERE id=?").bind(id).first("kind");
/** Counted for the county or the school district that a place is in. */
const up = new Set(["unemployment", "voted", "weekly-pay"]);

for (const { topic, asks, says, places } of wordings)
  for (const { name, id } of places) {
    if (!mine()) continue;
    count.questions++;
    let first;
    for (const way of says) {
      const query = way.replace("{p}", name);
      count.ways++;
      const found = await findData(env, query, visit).catch((error) => ({ summary: String(error.stack) }));
      const is = found.meaning;
      if (!is) {
        off("no meaning", way, name, (found.summary ?? "").slice(0, 200));
        continue;
      }
      if (is.place !== id && !up.has(topic)) off("another place", way, name, is.place, id);
      if (is.subject !== topic) off("another subject", way, name, is.subject, topic);
      if (asks && is.asks !== asks) off("asked something else", way, name, is.asks, asks);
      if (!first) first = { is, found, way };
      else if (JSON.stringify(bones(is)) !== JSON.stringify(bones(first.is)))
        off("another meaning", way, name, bones(is), "not", bones(first.is));
      // The question box says the same thing under the same question.
      const box = await answerTo(env, { q: query }, allow).catch((error) => ({ say: String(error.stack) }));
      count.boxed++;
      if (
        is.value !== undefined &&
        (box.question !== found.question || !found.summary.includes(box.say.replaceAll("**", "")))
      )
        off("the box differs", way, name, box.question ?? "", box.say, found.summary.slice(0, 160));
      // A part has to be called a part.
      if (is.category && !/^(?:only|everybody|all jobs)/.test(is.covers))
        off("a part without its name", way, name, is.covers);
      if (is.asks !== "level" || is.value === undefined) continue;
      const beside = await changeAnything(env, { place: name, question: way.replace("{p}", "here") }).catch(
        (error) => ({ summary: String(error.stack) }),
      );
      count.compared++;
      if (!beside.meaning)
        off("compare doesn’t say what it answers", way, name, beside.summary.slice(0, 200));
      else if (JSON.stringify(bones(beside.meaning)) !== JSON.stringify(bones(is)))
        off("compare differs", way, name, bones(beside.meaning), bones(is));
    }
    if (!first || first.is.value === undefined) continue;
    const { is, found, way } = first;
    // Its address opens as the same answer.
    const box = await answerTo(env, { q: way.replace("{p}", name) }, allow);
    const again = box.link && (await answerAt(env, box.link, allow));
    count.addresses++;
    if (!again || again.say !== box.say || again.question !== box.question || again.link !== box.link)
      off("its address differs", way, name, box.link ?? "", again?.say ?? "nothing there", box.say);
    const dollars = is.per === "resident" && is.unit === "usd";
    if (found.next) {
      count.figures++;
      const one = await figure(env, found.next.arguments).catch((error) => ({ error: String(error) }));
      const value = dollars ? one.usd_per : one.value;
      if (one.error || (is.per !== "1,000 people" && !near(value, is.value)))
        off("get_figures differs", way, name, found.next.arguments, value ?? one.error ?? "", is.value);
      if (is.category && one.answers && !one.answers.startsWith("only "))
        off("get_figures hides a part", way, name, one.answers);
    }
    if (is.measure_id?.startsWith("us/") && is.per !== "1,000 people") {
      const kind = await kindOf(is.place);
      const listed = await rank(
        env.DB_us,
        {
          measure_id: is.measure_id,
          category: is.category ?? "",
          period: is.period,
          kind,
          order: "top",
          limit: 50,
          ...(kind !== "state" && { state: is.place.split("/")[0] }),
          ...(dollars && { per: "resident" }),
        },
        limiter,
        "test",
      ).catch((error) => ({ error: String(error) }));
      const row = listed.rows?.find((r) => r.government_id === is.place);
      if (row) {
        count.ranked++;
        const value = dollars ? (row.per_resident ?? row.usd_per) : row.value;
        if (!near(value, is.value)) off("rank differs", way, name, row, is.value);
      }
    }
    const own = is.asks === "level" ? await onPage(is) : undefined;
    if (own) {
      count.pages++;
      const number = (own.short.match(/\d[\d,.]*/) ?? [""])[0];
      if (own.there === false || (number && !found.summary.includes(number)))
        off("the page differs", way, name, own.short, found.summary.slice(0, 200));
    }
  }
for (const [way, id] of others)
  for (const place of otherPlaces) {
    if (!mine()) continue;
    const found = await findData(env, way.replace("{p}", place.name), visit).catch((error) => ({
      summary: String(error.stack),
    }));
    if (!/^We don’t (?:have|know)/.test(found.summary))
      off("should say no", way, id, place.name, found.summary.slice(0, 200));
    const box = await answerTo(env, { q: way.replace("{p}", place.name) }, allow);
    if (box.kind !== "missing") off("the box should say no", way, id, place.name, box.kind, box.say);
    if (found.meaning?.value !== undefined)
      off("gives a number that wasn’t asked for", way, place.name, found.meaning);
  }
const all = [...wrong.values()].flat().length;
console.log(count, `${all} wrong`);
for (const [line, places] of [...wrong].slice(0, Number(process.env.SHOW ?? 40)))
  console.log(`- ${places.length} × ${line} | ${places[0].slice(0, 260)}`);
assert.equal(all, 0);
