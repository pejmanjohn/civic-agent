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
const record = /^The (lowest|highest) in (three|four|five|six|seven|eight|nine|ten) years\.$/;
const years = ["three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const plain = (n) => Number(n.replace(/,/g, ""));
const words = {};
const wrong = [];
let asked = 0;
let pairs = 0;
let records = 0;
let dollars = 0;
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
    if (t.word && !up.test(word) && !down.test(word) && !flat.test(word) && !record.test(word))
      off("a word nobody knows");
    if (up.test(word) && /\b(?:fewer|less)\b/.test(t.say)) off("up, and the sentence says fewer");
    if (down.test(word) && /\bmore\b/.test(t.say)) off("down, and the sentence says more");
    if ((up.test(word) || down.test(word)) && /as many as/.test(t.say))
      off("as many as before, and a direction");
    // "3% less. It was $184 million, and $173 million before" made readers think that somebody fools them.
    const amounts = /That is \$([\d.,]+)( \w+)?, from \$([\d.,]+)( \w+)? in the same dollars/.exec(
      t.line ?? "",
    );
    if (amounts) {
      const size = (n, unit) => plain(n) * ({ " million": 1e6, " billion": 1e9 }[unit] ?? 1);
      const [now, then] = [size(amounts[1], amounts[2]), size(amounts[3], amounts[4])];
      dollars++;
      if (/\bmore\b/.test(t.say) ? now < then : now > then) off("the amounts go the other way");
    }
    // It names every year that it is the lowest of, and it is.
    const [, end, many] = record.exec(word) ?? [];
    if (end) {
      const line = t.line ?? "";
      const [now, first] = (/^([\d,]+) .*?, from ([\d,]+)\./.exec(line) ?? []).slice(1).map(plain);
      const among = /Between them: ([^.]+)\./.exec(line)?.[1] ?? "";
      const other = [first, ...[...among.matchAll(/([\d,]+) in \d{4}/g)].map((m) => plain(m[1]))];
      const named = new Set(`${t.say} ${among}`.match(/\b20\d\d\b/g));
      records++;
      if (named.size !== years.indexOf(many) + 3) off("the sentence doesn't name as many years");
      if (!other.every((n) => (end === "lowest" ? now < n * 0.951 : now > n * 1.049))) off(`not the ${end}`);
      if ((end === "lowest" ? /\bmore\b/ : /\b(?:fewer|less)\b/).test(t.say))
        off(`${end}, and the sentence says the opposite`);
    }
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
  records,
  "lowest or highest,",
  dollars,
  "in the same dollars,",
  wrong.length,
  "wrong",
  JSON.stringify(words),
);
for (const line of wrong.slice(0, 12)) console.log("- " + line.slice(0, 330));
assert.equal(wrong.length, 0);
