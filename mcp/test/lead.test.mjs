/* "No broken health rule in five years" stood on Mendota's page while the city's own report had lead over the limit. That is no violation, so our record can't have it,
   and whoever speaks of broken rules says so. No server and no database. site/scripts/check-water.mjs asks about every place. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { CLAIMS, LEAD, withLead } from "../../site/src/country/lead.ts";
import { sentence, under, view } from "../../site/src/country/explore.ts";
import { settled } from "../../site/src/country/settled.ts";
import { stateSays, storySays, unsettled } from "../../site/src/country/unsettled.ts";
import { untestedAll } from "../src/water.ts";

const mendota = { id: "il/mendota", kind: "city", population: 6922 };
const fact = (id, say) => settled([{ id, say, through: "2026-09-30" }], [], mendota)[0].say;

test("a claim about health rules is known by its words", () => {
  for (const yes of ["**No broken health rule** and no missed test", "**3** broken health rules in five years", "**3** violations of health rules in five years", "**1** violation of a health rule in five years", "The EPA lists no health violations", "None of them broke a health rule", "**No** rule broken"])
    assert.match(yes, CLAIMS, yes);
  for (const no of ["The records can’t say which water system serves it.", "The system broke down.", "It costs $40 a month."]) assert.doesNotMatch(no, CLAIMS, no);
  assert.equal(withLead(withLead("One.")), `One. ${LEAD}`);
});

test("a fact about the water has it, and one that claims nothing doesn't", () => {
  assert.equal(fact("water", "The EPA lists no health violations and no missed tests."), `The EPA lists no health violations and no missed tests. ${LEAD}`);
  assert.equal(fact("water-systems", "It has 159 water systems. 28 of them broke a health rule."), `It has 159 water systems. 28 of them broke a health rule. ${LEAD}`);
  assert.equal(fact("water-system", "Nothing else in its files says that."), "Nothing else in its files says that.");
  assert.equal(fact("staff", "It broke no health rule."), "It broke no health rule.");
});

test("the explorer never ranks a place by having broken no rule", () => {
  const of = (rules) => {
    const places = rules.map((_, i) => [`c${i}`, `C${i}`, 30_000, 0]);
    const f = { v: "x", state: "Somewhere", places: { city: places, town: [], county: [["south-county", "South County", 90_000, -1]], schools: [] }, wide: {}, rows: { "water.city": { y: ["2026"], by: "EPA", r: Object.fromEntries(rules.map((n, i) => [i, [n]])) } } };
    return (i) => { const v = view(f, { id: `wa/c${i}`, pool: "city", name: `C${i}` }, { m: "water" }, "2026-12-27"); return [sentence(v).join(""), under(v)]; };
  };
  // Three of twenty have none. "Less than in 8 of 10 cities" would be heard as better water.
  const few = of(Array.from({ length: 20 }, (_, i) => (i < 3 ? 0 : i)));
  assert.equal(few(0)[0], "The water system of C0 had no violations of health rules in five years.");
  assert.match(few(19)[0], /had 19 violations of health rules in five years, the highest of 20 cities in Somewhere\.$/);
  for (const i of [0, 19]) assert.ok(few(i)[1].startsWith(LEAD), String(i));
});

test("the story and its lines about each state and town have it", () => {
  const slug = "us/is-my-water-safe", say = "In Illinois, **329** of 1,784 water systems broke a health rule in five years.";
  const story = { slug, answer: "No national record can say. But {clean} of water systems have no broken health rule on record in five years.", body: [{ text: "Even a clean record isn't proof. {unsure} of those missed a test." }, { text: "Second." }], places: { w: { rows: [{ id: "a", name: "A", say }], chart: {}, states: { il: { name: "Illinois", say } } } } };
  const told = unsettled(story);
  assert.match(told.answer, /in five years, and too much lead isn’t counted as one\.$/);
  assert.equal(told.body[0].text, `Even a clean record isn't proof. ${LEAD} {unsure} of those missed a test.`);
  assert.equal(told.body[1], story.body[1]);
  assert.deepEqual([told.places.w.rows[0].say, told.places.w.states.il.say], [withLead(say), withLead(say)]);
  assert.deepEqual(unsettled(told), told, "Twice is the same as once.");
  assert.equal(stateSays("us/is-crime-going-up", say), say);
  assert.equal(storySays("us/is-crime-going-up", story.answer), story.answer);
});

test("a ranking by broken rules says it to whoever asked for one", () => {
  assert.ok(untestedAll("us/results-drinking-water/health_violations").endsWith(LEAD));
  assert.equal(untestedAll("us/results-drinking-water/may_serve_violations"), LEAD);
  assert.equal(untestedAll("us/results-crime/violent"), undefined);
});
