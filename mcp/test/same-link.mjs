// The address of every answer gives back the same question and the same number. For the places where that is hardest: towns
// whose schools the city or the county runs, where one county keeps several districts under names of their own.
// PART=1/4 node test/same-link.mjs
import { answerAt, answerTo } from "../src/answer.ts";
import { databases } from "./d1.mjs";

const env = databases();
const [part, of] = (process.env.PART ?? "1/1").split("/").map(Number);
const { results } = await env.DB_us.prepare(
  `WITH runs AS (SELECT DISTINCT o.place FROM observations o WHERE o.measure=(SELECT pk FROM measures WHERE id='us/services-schools/students'))
   SELECT p.id,p.name,p.kind,s.name state FROM places p JOIN places s ON s.id=p.state
   WHERE p.active=1 AND (p.kind IN ('city','town','county') AND p.pk IN (SELECT place FROM runs)
     OR p.kind IN ('city','town') AND p.population>=2000 AND p.state IN ('nc','va','md','tn','ma','ct','nh','me','ri','ak','hi','ny'))
   ORDER BY p.id`,
).all();
const asks = [
  "how many students in {p}",
  "how much do schools in {p} spend on each student",
  "how many students for each teacher in {p}",
];
let same = 0;
let none = 0;
const bad = [];
const only = process.env.ONLY;
for (const [i, p] of results.entries()) {
  if (only ? p.id !== only : i % of !== part - 1) continue;
  for (const ask of asks) {
    const q = ask.replace("{p}", `${p.name}, ${p.state}`);
    const a = await answerTo(env, { q }, async () => true);
    if (a.kind !== "answer" || !a.link?.includes("/ask/")) {
      none++;
      continue;
    }
    const b = await answerAt(env, a.link, async () => true);
    if (b?.question === a.question && b.say === a.say) same++;
    else
      bad.push(
        `✖ ${q}\n    ${a.link} → ${b?.question ?? "nothing"} ${b?.say ?? ""}\n    asked: ${a.question} ${a.say}`,
      );
  }
}
console.log(bad.slice(0, Number(process.env.SHOW ?? 12)).join("\n"));
console.log(
  `${results.length} places. ${same} answers have the same number at their address, ${bad.length} don't. ${none} had no number.`,
);
process.exit(bad.length ? 1 : 0);
