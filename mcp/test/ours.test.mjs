/* Our own questions stand on our pages, and people type them as they read them there. Each one opens its answer with the first tap. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { answerAt, answerTo } from "../src/answer.ts";
import { topicOf } from "../src/asks.ts";
import { askId, straight } from "../src/straight.ts";
import { oursIn } from "../src/ours.ts";
import { databases } from "./d1.mjs";

const env = { ...databases(process.env.MCP_LOCAL_STATE, ".local/assets"), BOX: "tap" };
const plain = (text) => (text ?? "").replaceAll("**", "");
const ends = ["states", "counties", "cities", "towns", "districts", "big-counties", "cities-over-100000"];

for (const [place, least] of [["us", 5], ["or", 50], ["or/bend", 20], ["or/lane-county", 10], ["or/schools/eugene-school-district-4j", 5]])
  test(`each of our questions about ${place} opens its answer`, async () => {
    const links = [...topicOf.values()].flatMap((t) => [
      ...["level", "change", "compared"].map((aspect) => `/${place}/ask/${askId(t, aspect)}`),
      ...(place.includes("/") ? [] : ends.flatMap((end) => ["most", "least"].map((order) => `/${place}/ask/${t.id}/${order}-${end}`))),
    ]);
    const asked = new Set(), lost = [];
    for (const link of new Set(links)) {
      const page = await answerAt(env, link, async () => true);
      if (page?.kind !== "answer" || asked.has(page.question)) continue;
      asked.add(page.question);
      const a = await answerTo(env, { q: plain(page.question), ...(place.includes("/") && { place }) }, async () => true), first = a.kind === "answer" ? a : a.offers?.[0];
      if (a.help || (first?.link !== link && plain(first?.question) !== plain(page.question))) lost.push(`${link}: ${page.question} -> ${first?.question ?? a.question}`);
    }
    assert.ok(asked.size >= least, `${asked.size} questions`);
    assert.deepEqual(lost, []);
  });
test("no address of ours about the country asks for the file of a state", async () => {
  for (const id of ["property-tax", "property-tax-over-time", "school-tax-plan"]) await assert.doesNotReject(answerAt(env, `/us/ask/${id}`, async () => true), id);
});
test("our own words are no way around the limit on what costs a lot", async () => {
  for (const q of ["How has the number of people in Bend, Oregon changed, beside others like it?", "Which cities in Oregon have the most poverty?"]) {
    let asked = 0;
    const s = await straight(env, q, { box: true, analysis: async () => (asked++, false) });
    assert.ok(asked > 0, `${q} never asked`);
    assert.notEqual(s?.told?.aspect, "list", q);
    // Beside others it has places to draw. Refused, it is only the place's own number.
    assert.notEqual(s?.told?.draw?.as, "places", q);
  }
});
test("a list is known by its words, and only when its place is there", () => {
  const known = (q) => { const o = oursIn(q); return o && [o.topic.id, o.tail ?? o.aspect, o.place]; };
  assert.deepEqual(known("which states are growing the fastest"), ["people", "most-states", undefined]);
  assert.deepEqual(known("Which cities in Ohio with at least 100,000 people spend the most on police for each resident?"), ["police", "most-cities-over-100000", "oh"]);
  // Without a state, and with another word in it, it is a question like any other.
  for (const q of ["which cities are growing the fastest", "which states are growing the fastest right now and why", "which cities in narnia are growing the fastest"]) assert.equal(known(q), undefined, q);
});
