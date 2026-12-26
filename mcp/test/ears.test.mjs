// How well the box hears what people mean. The lines of ways.tsv were written by another program than the ones it learned from,
// and it never learned from these. A number is what we have, a thing is what we know we don't have, and - is anything else.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { madeFrom } from "../scripts/listen.mjs";
import { counted, listen, wordsOf } from "../src/listen.ts";
import { about } from "../src/straight.ts";

const lines = readFileSync("test/ways.tsv", "utf8")
  .trimEnd()
  .split("\n")
  .map((l) => l.split("\t"));
const boise = { places: [{ id: "id/boise", name: "Boise", kind: "city" }], terms: ["boise"] };
const heard = lines.map(([is, text]) => {
  const { topic, no, near, leftover } = about(
    text.replaceAll("{place}", "Boise").replaceAll("{other}", "Denver"),
    boise,
  );
  return { is, text, number: topic?.id, near: near || leftover.length > 0, thing: no?.id };
});
/** These ask for the same number under another name. */
const same = {
  "tax-bill": ["property-tax", "property-tax-why", "receipt"],
  "tax-rate": ["property-tax", "property-tax-why", "tax-bill"],
  "money-in": ["taxes", "property-tax"],
  reading: ["math"],
  income: ["weekly-pay"],
  "weekly-pay": ["income"],
  "sales-tax": ["sales-tax-now"],
};
const fits = (h) => h.number === h.is || same[h.is]?.includes(h.number);
const some = (list) =>
  list
    .slice(0, 12)
    .map((h) => `${h.is}: ${h.text} (${h.thing ?? h.number ?? "nothing"})`)
    .join("\n");

test("most ways to ask for a number we have are heard", () => {
  const asked = heard.filter((h) => counted.has(h.is));
  const missed = asked.filter((h) => !fits(h));
  assert.ok(asked.length > 270, `${asked.length}`);
  assert.ok(
    missed.length <= asked.length * 0.12,
    `${missed.length} of ${asked.length} missed\n${some(missed)}`,
  );
});
test("what isn't a number of ours gets none as its answer", () => {
  const others = heard.filter((h) => !counted.has(h.is));
  const wrong = others.filter((h) => h.number && !h.near);
  assert.ok(others.length > 600, `${others.length}`);
  assert.ok(
    wrong.length <= others.length * 0.05,
    `${wrong.length} of ${others.length} got one\n${some(wrong)}`,
  );
});
test("a part of something never gets the number for all of it", () => {
  for (const q of [
    "Boise utility revenue",
    "mosquito control spending in Boise",
    "homeless spending in Boise",
  ]) {
    const { topic, near, leftover } = about(q, boise);
    assert.ok(!topic || near || leftover.length, `${q}: ${topic?.id}`);
  }
  assert.equal(about("how many homeless people in Boise", boise).topic.id, "homeless");
});
test("one thing is hardly ever taken for another", () => {
  const things = heard.filter((h) => h.is !== "-" && !counted.has(h.is));
  const wrong = things.filter((h) => h.thing && h.thing !== "everyday" && h.thing !== h.is);
  assert.ok(wrong.length <= things.length * 0.04, `${wrong.length} of ${things.length}\n${some(wrong)}`);
});
test("the weights are as new as the lines they are learned from", () => {
  assert.equal(JSON.parse(readFileSync("src/listen.json", "utf8")).made, madeFrom(), "Run: npm run listen");
});
test("a name, or nothing at all, is no question", () => {
  assert.deepEqual(wordsOf("Fall River, how's the rent?", ["fall river"]), ["hows", "the", "rent"]);
  assert.deepEqual(wordsOf("Boise", ["boise"]), []);
  const all = listen(["rent"]);
  assert.ok(Math.abs(all.reduce((a, h) => a + h.sure, 0) - 1) < 1e-9);
  assert.equal(all[0].id, "rent");
});
