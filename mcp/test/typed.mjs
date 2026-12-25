// What the question box says to each question in typed.txt, one line for each, for somebody to read as a resident would.
// Needs real data: see d1.mjs. FROM=100 TO=150 prints a part.
import { readFileSync } from "node:fs";
import { answerTo } from "../src/answer.ts";
import { databases } from "./d1.mjs";

const env = databases();
const lines = readFileSync(new URL(process.env.LIST ?? "typed.txt", import.meta.url), "utf8")
  .split("\n")
  .filter((l) => l.trim() && !l.startsWith("#"));
const [from, to] = [Number(process.env.FROM ?? 0), Number(process.env.TO ?? lines.length)];
const kinds = {};
let slowest = 0;
for (const [i, q] of lines.entries()) {
  if (i < from || i >= to) continue;
  const began = performance.now();
  const a = await answerTo(env, { q }, async () => true).catch((error) => ({
    kind: "ERROR",
    question: "",
    say: String(error.stack).slice(0, 200),
  }));
  slowest = Math.max(slowest, performance.now() - began);
  kinds[a.kind] = (kinds[a.kind] ?? 0) + 1;
  const more = a.near
    ? ` ~ ${a.near.question} ${a.near.say}`
    : a.choose?.length
      ? ` ? ${a.choose.map((c) => c.name).join("; ")}`
      : "";
  const who = a.missing?.who ? ` @${a.missing.who}` : "";
  console.log(
    `${i + 1}. ${q}\n   [${a.kind}] ${a.question} ${a.instead ? `(${a.instead}) ` : ""}${a.word ? `<${a.word}> ` : ""}${a.say}${a.line ? " | " + a.line.slice(0, 130) : ""}${who}${more.slice(0, 200)}`,
  );
}
console.log(lines.length, "questions", kinds, "slowest", Math.round(slowest), "ms");
