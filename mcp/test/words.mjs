// The word that goes across the screen may never say the opposite of the sentence under it, or of the bars. Asks every subject
// that has a direction at thousands of places. Needs real data: see d1.mjs. PART=1/4 takes a quarter, EVERY=1 every place.
import assert from "node:assert/strict";
import { topics } from "../src/asks.ts";
import { open } from "../src/book.ts";
import { tell } from "../src/straight.ts";
import { databases } from "./d1.mjs";

const env = databases();
const [part, parts] = (process.env.PART ?? "1/1").split("/").map(Number);
const every = Number(process.env.EVERY ?? 9);
const { results } = await env.DB_us.prepare(
  "SELECT id FROM places WHERE active=1 AND kind IN ('city','town','county','school','state') AND (pk%?=0 OR population>60000)",
)
  .bind(every)
  .all();
const up = /^(?:Up|Growing|Gaining|More|Better)\.$/;
const down = /^(?:Down|Shrinking|Losing|Less|Fewer|Worse)\.$/;
const flat = /^(?:About the same|It goes up and down)\.$/;
const words = {};
const wrong = [];
let asked = 0;
let pairs = 0;
for (const { id } of results.filter((_, i) => i % parts === part - 1)) {
  const b = await open(env, id, "*");
  for (const topic of topics.filter((t) => t.over)) {
    const t = tell(b, topic, "change");
    if (!t || t.aspect !== "change") continue;
    asked++;
    const word = t.word ?? "none";
    (words[topic.id] ??= {})[word] = (words[topic.id][word] ?? 0) + 1;
    const off = (why) => wrong.push([topic.id, id, why, word, t.say, t.line ?? ""].join(" | "));
    if (t.say.startsWith(word)) off("said twice");
    if (t.word && !up.test(word) && !down.test(word) && !flat.test(word)) off("a word nobody knows");
    if (up.test(word) && /\b(?:fewer|less)\b/.test(t.say)) off("up, and the sentence says fewer");
    if (down.test(word) && /\bmore\b/.test(t.say)) off("down, and the sentence says more");
    if ((up.test(word) || down.test(word)) && /as many as/.test(t.say))
      off("as many as before, and a direction");
    // Then what happened between them has to be there, or nobody can see why.
    if (word === "It goes up and down." && /as many as/.test(t.say) && !/Between them/.test(t.line ?? ""))
      off("no years between");
    // "**256** violent crimes in 2025, and 232 in 2022."
    const [, a, c] = (/\*\*([\d,]+)\*\*.*, and ([\d,]+) in /.exec(t.say) ?? []).map((n) =>
      Number(n.replace(/,/g, "")),
    );
    if (c === undefined) continue;
    pairs++;
    if (up.test(word) && a <= c) off("up, and the number is lower");
    if (down.test(word) && a >= c) off("down, and the number is higher");
    if (word === "About the same." && Math.max(a, c) > 1.2 * Math.min(a, c))
      off("the same, and a fifth apart");
  }
}
console.log(
  results.length,
  "places,",
  asked,
  "answers here,",
  pairs,
  "with two counts,",
  wrong.length,
  "wrong",
  JSON.stringify(words),
);
for (const line of wrong.slice(0, 12)) console.log("- " + line.slice(0, 330));
assert.equal(wrong.length, 0);
