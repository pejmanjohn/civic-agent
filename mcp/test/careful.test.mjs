/* The one rule of the box: every word that carries a meaning has to be used by the answer. If one is left over, it isn't an
   answer, and the box offers its own questions. */
import assert from "node:assert/strict";
import test from "node:test";
import { answerTo } from "../src/answer.ts";
import { inFull } from "../src/careful.ts";
import { core, leftOver, owned } from "../src/used.ts";
import { answerHtml } from "../../site/src/country/answer.ts";
import { databases } from "./d1.mjs";

const env = databases(process.env.MCP_LOCAL_STATE, ".local/assets");
const ask = (q, more = {}, at = env) =>
  answerTo(at, { q, ...more }, async () => true);
const bend = {
  id: "or/bend",
  name: "Bend",
  state: "Oregon",
  kind: "city",
  county: "or/deschutes-county",
};
const left = (q, topic, said, place = bend) =>
  leftOver(q, { topic, said, place });

test("a word that the answer doesn't use is left over", () => {
  const people = "How many people live in Bend? 106,926 in July 2025.";
  assert.deepEqual(
    left("how many people live in bend oregon", "people", people),
    [],
  );
  assert.deepEqual(
    left("population of bend without the tourists", "people", people),
    ["without", "tourists"],
  );
  assert.deepEqual(
    left("bend population, the whole county", "people", people),
    ["county"],
  );
  assert.deepEqual(
    left(
      "how many people in bend have no car",
      "own-home",
      "How many households in Bend own their home?",
    ),
    ["car"],
  );
  assert.deepEqual(
    left("bend police budget", "police", "How much does Bend spend on police?"),
    [],
  );
  assert.deepEqual(
    left("bend polcie bugdet", "police", "How much does Bend spend on police?"),
    [],
  );
  // The same words, and another question.
  assert.deepEqual(
    left(
      "how many in college in bend",
      "college",
      "How many adults in Bend finished college?",
    ),
    ["college"],
  );
  assert.deepEqual(
    left(
      "how much did bend grow in just that last year",
      "people",
      "Is Bend growing? 5,000 more people in 2025 than in 2020.",
    ),
    ["year"],
  );
});
test("what somebody says about themselves beside a whole question asks nothing", () => {
  assert.equal(
    core("Rent in Bend OR, whats the median? Mine just went up 300").trim(),
    "Rent in Bend OR, whats the median?",
  );
  assert.equal(
    owned("What is Audubon, NJ's budget for 2026"),
    "What is Audubon, NJ budget for 2026",
  );
  assert.equal(owned("What is LA's budget"), "What is LA's budget");
  assert.equal(inFull("oak pk IL taxes"), "oak park IL taxes");
});
test("then the box offers up to four of our own questions, and no number and no office", async () => {
  const a = await ask("how many people in Bend, Oregon have no car");
  assert.deepEqual(
    [a.kind, a.place.id, a.missing],
    ["unsure", "or/bend", undefined],
  );
  assert.ok(a.offers.length <= 4);
  for (const o of a.offers) assert.match(o.link, /^\/or\/bend\/ask\//);
  const html = answerHtml(await ask("Bend, Oregon police overtime spending"));
  assert.match(html, /We’re not sure what you’re asking\./);
  assert.match(html, /href="\/or\/bend\/ask\/police" data-ask/);
  assert.doesNotMatch(html, /City Hall|\$\d/);
});
test("a plain question is answered straight", async () => {
  for (const [q, link] of [
    ["how many people live in Bend, Oregon", "/or/bend/ask/people"],
    ["Bend, Oregon police spending", "/or/bend/ask/police"],
    ["population of Bend, Oregon", "/or/bend/ask/people"],
  ])
    assert.deepEqual(
      [(await ask(q)).kind, (await ask(q)).link],
      ["answer", link],
      q,
    );
});
test("a town that nobody knows never becomes its state", async () => {
  const a = await ask("how much did cowtown Oregon spend on police");
  assert.deepEqual(
    [a.kind, a.question],
    ["choose", "Which town in Oregon do you mean?"],
  );
  assert.equal(a.place, undefined);
});
test("the whole county is the county, and a township with its county is that township", async () => {
  assert.equal(
    (
      await ask(
        "Deschutes county population, or the whole county of Bend, Oregon",
      )
    ).place?.id,
    "or/deschutes-county",
  );
  assert.equal(
    (await ask("population of wayne twp marion co indiana")).place?.id,
    "in/wayne-township-marion-county",
  );
});
test("with the switch on free, what the listener hears stands as before", async () => {
  const a = await ask(
    "Bend, Oregon police overtime spending",
    {},
    { ...env, BOX: "free" },
  );
  assert.equal(a.kind, "missing");
});
