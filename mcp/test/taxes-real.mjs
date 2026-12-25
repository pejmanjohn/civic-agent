/* Everyday questions about taxes, one for each state. The facts each answer has to have come from somebody who read the laws
   without seeing ours. find_data, the question box and the answer's own address all have to give them. Needs real data: see
   d1.mjs. */
import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { answerAt, answerTo } from "../src/answer.ts";
import { findData } from "../src/find.ts";
import { databases, visit } from "./d1.mjs";

const env = databases();
const allow = async () => true;
const rows = readFileSync(new URL("./taxes.tsv", import.meta.url), "utf8")
  .trim()
  .split("\n")
  .slice(1);
for (const [state, question, facts] of rows.map((r) => r.split("\t")))
  test(`${state}: ${question}`, async () => {
    const { summary } = await findData(env, question, visit);
    const box = await answerTo(env, { q: question }, allow);
    const boxed = [box.say, box.line].join(" ").replaceAll("**", "");
    for (const fact of facts.split(" && ")) {
      assert.match(summary, new RegExp(fact, "i"), "find_data");
      assert.match(boxed, new RegExp(fact, "i"), "the question box");
    }
    assert.ok(summary.length < 1700, `${summary.length} letters`);
    // A tax that only one city has is its own sentence, with no address of its own.
    const { instead: _, choose: __, ...said } = box;
    if (box.link) assert.deepEqual(await answerAt(env, box.link, allow), said, box.link);
  });
