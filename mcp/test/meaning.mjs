// One question said five ways has one meaning: the same place, measure, category, period and number, from find_data, compare,
// get_figures and rank, and on the place's own page. Needs real data: see d1.mjs. PART=2/4 asks the second quarter, so that
// four can run beside each other in a quarter of a minute.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { topicOf } from "../src/asks.ts";
import { changeAnything, findData } from "../src/find.ts";
import { figure } from "../src/national.ts";
import { rank } from "../src/rank.ts";
import { answerAt, answerTo } from "../src/answer.ts";
import { machineCard } from "../src/machine.ts";
import { forPlace } from "../src/straight.ts";
import { databases, limiter, visit } from "./d1.mjs";
import { otherPlaces, others, wordings } from "./wordings.mjs";

// The box that lets stand what the listener hears. The one online shows questions to tap, and tap.test.mjs holds that.
process.env.BOX ??= "free";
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
const count = {
  held: 0,
  questions: 0,
  unchecked: 0,
  ways: 0,
  boxed: 0,
  addresses: 0,
  compared: 0,
  figures: 0,
  ranked: 0,
  pages: 0,
};

/** The number that the place's own page prints for a subject. Washington's pages are built from its own files. */
const factOf = { teachers: "class-size" }, cards = new Map();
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
  // As the page prints it. The database still has the sentences from before anybody checked the spending: see settled.ts.
  cards.set(is.place, cards.get(is.place) ?? (await machineCard(env, is.place)));
  const fact = cards.get(is.place)?.facts.find((f) => (factOf[f.id] ?? f.id) === is.subject);
  return fact?.short && { short: fact.short };
}
const kindOf = async (id) => env.DB_us.prepare("SELECT kind FROM places WHERE id=?").bind(id).first("kind");
/** Counted for the county or the school district that a place is in. */
const up = new Set(["unemployment", "voted", "weekly-pay", "sales-tax"]);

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
      // The number of one place under the name of another is the worst thing we could say.
      const { name: its, kind } = await env.DB_us.prepare("SELECT name,kind FROM places WHERE id=?")
        .bind(is.place)
        .first();
      const short_ = its
        .replace(/ (?:Town|County|Borough|Parish)$/, "")
        .replace(/^(?:Town|City|Village) of /, "");
      const schools =
        /schools?/i.test(way) || ["per-student", "students", "class-size", "graduation"].includes(topic);
      const same = (text) => text.replace(/['’]/g, "");
      const ours = found.question ?? "";
      // Buffalo's sales tax is its county's, and the sentence says so.
      const named = same(ours).includes(same(short_)) || (up.has(topic) && found.summary.includes(its));
      // "We don't have it" has no question. Every number has one.
      if (!ours && is.value !== undefined) off("no question of ours", way, name, found.summary.slice(0, 200));
      else if (ours && (!named || (!schools && kind !== "school" && /school/i.test(ours))))
        off("the name of another place", way, name, ours, its);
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
      // The word goes across the screen. It is the same in all five ways, find_data has it too, and `say` doesn't repeat it.
      if (box.word && (!found.summary.includes(box.word) || box.say.startsWith(box.word)))
        off(
          "the word isn't in find_data, or it is said twice",
          way,
          name,
          box.word,
          box.say,
          found.summary.slice(0, 120),
        );
      const spoken = JSON.stringify([box.word, box.instead, box.say]);
      if (first.way !== way && first.is.asks === is.asks && first.spoken !== spoken)
        off("another word", way, name, spoken, first.spoken);
      first.spoken ??= spoken;
      // A number that nobody has checked says so, wherever it goes: whose count it is, how often that count was wrong where somebody checked, and to an agent that nobody checked it.
      if (box.unchecked) {
        count.unchecked++;
        const often = /Where somebody checked, [^.]*\bcount\b[^.]*? for [^.]*\d/;
        // Two counts that contradict each other say that instead.
        const two = /contradict each other/.test(is.covers);
        if (!/Census Bureau’s count/.test(found.summary) || !(two || (/nobody has checked/.test(is.covers) && (is.asks !== "level" || often.test(found.summary)))))
          off("an unchecked number without its caution", way, name, is.covers, found.summary.slice(0, 200));
      }
      // A part has to be called a part.
      if (is.category && !/^(?:only|everybody|all jobs|spending on )/.test(is.covers))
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
// Where we say that we don't have it, the file must not have it either. New York City's schools were once such a no.
const slots = {
  "per-student": ["spending-schools/current", "2018-19"],
  students: ["services-schools/students", ""],
  "class-size": ["services-schools/students_per_teacher", ""],
  people: ["about-population/population", ""],
  rent: ["about-people-and-homes/median_rent", ""],
  income: ["about-people-and-homes/median_income", ""],
  staff: ["services-government-jobs/full_time", ""],
  unemployment: ["about-jobs/unemployment_rate", ""],
  voted: ["elections-run/voted", ""],
  police: ["spending-governments/spending", "", "Police"],
  debt: ["spending-governments/debt", "", ""],
};
for (const [topic, [measure, since, category]] of Object.entries(slots)) {
  const { results } = await env.DB_us.prepare(
    `SELECT DISTINCT p.id FROM figures f JOIN places p ON p.pk=f.place WHERE f.measure=(SELECT pk FROM measures WHERE id=?)
    AND f.period>=? AND (?3 IS NULL OR f.category=?3) AND p.active=1 AND p.kind IN ('city','town','county','school','state') AND (p.pk%400=7 OR p.population>2000000)`,
  )
    .bind("us/" + measure, since, category ?? null)
    .all();
  for (const { id } of results) {
    if (!mine()) continue;
    count.held++;
    const s = await forPlace(env, id, topicOf.get(topic), "level");
    if (!s?.told) off("says we don’t have what we have", topic, id);
    else if (/nothing newer/.test(s.told.say)) {
      const last = await env.DB_us.prepare(
        "SELECT max(period) p FROM figures WHERE place=(SELECT pk FROM places WHERE id=?) AND measure=(SELECT pk FROM measures WHERE id=?) AND category=?",
      )
        .bind(id, "us/" + measure, category ?? "")
        .first("p");
      if (!s.told.say.includes(last.replace("FY", "")))
        off("says nothing is newer, and something is", topic, id, last, s.told.say);
    }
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
assert.ok(count.unchecked > 0, "no answer here is an unchecked number, so nothing was tested about them");
