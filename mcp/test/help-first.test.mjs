/* What somebody says about a place never takes a number to call away. The help is decided on the whole message as it was typed, with the help
   on their screen and the place before, and before any rule about places, corrections or politeness. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { alarm } from "../src/alarm.ts";
import { answerTo, typedIn } from "../src/answer.ts";
import { helpNow, plainly } from "../../site/src/country/help.ts";
import { databases } from "./d1.mjs";

const env = { ...databases(process.env.MCP_LOCAL_STATE, ".local/assets"), BOX: "tap" };
const ask = (q, more = {}) => answerTo(env, typedIn(new URL("http://x/answer"), new TextEncoder().encode(JSON.stringify({ q, ...more }))), async () => true);
const NEEDS = ["house", "danger", "partner", "despair", "child", "old", "need"];
const COLUMBUS = { place: "oh/columbus", last: "/oh/columbus/ask/crime" };
/** Every way to say which place it is, or which it isn't. */
const REPLIES = ["not in ohio", "no, the other one", "the township", "i mean the township", "not the city", "not the school", "the other one in Ohio", "no, Ohio", "the one in lane county", "cherokee nation", "the county", "springfield", "43604", "please", "no estoy en Seattle", "el otro", "la ciudad no, el condado", "estoy en toledo"];
const FRONTS = ["", "not in Ohio. ", "no, the other one. ", "the township. ", "no estoy en Seattle. "];

test("the help on the screen stays, whatever somebody says about a place", async () => {
  for (const helped of NEEDS)
    for (const spoke of [undefined, "es"])
      for (const place of [{}, COLUMBUS, { place: "mi/northville" }])
        for (const q of REPLIES) {
          const a = await ask(q, { helped, ...(spoke && { spoke }), ...place });
          assert.deepEqual(a, helpNow(helped, a.lang === "es"), `${helped}: ${q}`);
          assert.ok(!spoke || a.lang === "es", `${helped}: ${q}`);
        }
});
test("a correction of the place in front of it changes nothing about the help", async () => {
  const all = readFileSync("ways/help.tsv", "utf8").trimEnd().split("\n").map((l) => l.split("\t")).filter(([need, words]) => need !== "harmless" && words && words.length < 270);
  let heard = 0;
  for (const [, words] of all.filter((_, i) => i % 21 === 5))
    for (const front of FRONTS) {
      const q = front + words, ear = alarm(q);
      if (!ear?.sure || !(plainly(q) || ear.p >= 0.97)) continue;
      heard++;
      assert.deepEqual(await ask(q, front ? COLUMBUS : {}), helpNow(ear.need, ear.es), q);
    }
  assert.ok(heard > 700, `${heard}`);
});
test("a plea that only the ear hears keeps its number behind a correction", async () => {
  for (const [q, need] of [
    ["not in Ohio. my moms boyfriend says i have to sleep in the garage now. im 12. is that allowed", "child"], ["not in Ohio. eviction notice on door what now", "need"],
    ["no, the other one. he hit me and im scared", "partner"], ["the township. i want to die", "despair"], ["please not dallas, houston. someone is breaking into my house", "danger"],
  ])
    assert.equal((await ask(q, COLUMBUS)).help?.need, need, q);
});
