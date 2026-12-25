/* Whether the box finds the place that somebody means. The questions are in where.tsv. A wrong place is the worst thing the box
   can do, so none may be wrong. Asking which one, or saying that we don't know it, is allowed, and is counted.
   Needs real data: see d1.mjs. SHOW=1 prints the ones that asked. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { answerTo } from "../src/answer.ts";
import { databases } from "./d1.mjs";

const env = databases();
const lines = readFileSync(new URL(process.env.LIST ?? "where.tsv", import.meta.url), "utf8")
  .split("\n")
  .filter((l) => l && !l.startsWith("#"))
  .map((l) => l.split("\t"));
let right = 0;
const wrong = [];
const asked = [];
for (const [q, on, want] of lines) {
  const hint = on.startsWith("state:") ? { state: on.slice(6) } : on ? { place: on } : {};
  const a = await answerTo(env, { q, ...hint }, async () => true);
  const got = a.place?.id ?? "-";
  const several = want.endsWith("+");
  const id = want.replace("+", "");
  const offered = (a.choose ?? []).map((c) => c.id);
  const said = `${q}${on ? `  (on ${on})` : ""}  wants ${want}, got ${got}${offered.length ? ` or ${offered.slice(0, 4).join(", ")}` : ""}  [${a.kind}] ${a.question}`;
  // A county or a district that answers for its town is right, as long as it says so first.
  const near = a.instead && got.split("/")[0] === id.split("/")[0];
  if (several ? got === "-" && offered.includes(id) : got === id || (near && got !== "-")) right++;
  else if (got === "-" && id !== "-") asked.push(said + (offered.includes(id) ? "" : "  (and not offered)"));
  else if (several && got === id) wrong.push(said + "  (took it without asking)");
  else wrong.push(said);
}
for (const line of wrong) console.log("✖ " + line);
if (process.env.SHOW) for (const line of asked) console.log("? " + line);
console.log(`${lines.length} questions: ${right} right, ${asked.length} asked back, ${wrong.length} wrong.`);
assert.equal(wrong.length, 0);
assert.ok(asked.length <= lines.length / 12, `${asked.length} asked back`);
