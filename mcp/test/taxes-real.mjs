/* Everyday questions about taxes, one for each state. The facts each answer has to have come from somebody who read the laws
   without seeing ours. find_data, the question box and the answer's own address all have to give them. Needs real data: see
   d1.mjs. */
import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { answerAt, answerTo } from "../src/answer.ts";
import { findData } from "../src/find.ts";
import { databases, visit } from "./d1.mjs";

// BOX=free answers at once. The box online shows the same answers as questions to tap, and test/tap.test.mjs holds that.
const env = { ...databases(), BOX: "free" };
const allow = async () => true;
const rows = readFileSync(new URL("./taxes.tsv", import.meta.url), "utf8")
  .trim()
  .split("\n")
  .slice(1);
for (const [state, question, facts] of rows.map((r) => r.split("\t")))
  test(`${state}: ${question}`, async () => {
    const { summary } = await findData(env, question, visit);
    let box = await answerTo(env, { q: question }, allow);
    // Two districts teach in Dover, and Vermont has two Rutlands. Whoever is asked which one taps one in their state.
    const [mine] = box.kind === "choose" ? (box.choose ?? []).filter((c) => c.id.startsWith(`${state}/`)) : [];
    if (mine) box = await answerTo(env, { q: question, pick: mine.id }, allow);
    const boxed = [box.say, box.line].join(" ").replaceAll("**", "");
    for (const fact of facts.split(" && ")) {
      assert.match(summary, new RegExp(fact, "i"), "find_data");
      assert.match(boxed, new RegExp(fact, "i"), "the question box");
    }
    assert.ok(summary.length < 1700, `${summary.length} letters`);
    // A tax that only one city has is its own sentence, with no address of its own.
    // Neither has the line with numbers to call: it belongs to the words, and "my dad is 70" can be the beginning of anything.
    const { instead: _, choose: __, first: ___, below: ____, ...said } = box;
    if (box.link) assert.deepEqual(await answerAt(env, box.link, allow), said, box.link);
  });
