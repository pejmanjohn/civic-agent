/* The heading over each answer, typed back in as a question for the same place, has to give the same answer again. A page's own words
   are the first ones that somebody tries. Needs the finished data: npm run test:headings */
import assert from "node:assert/strict";
import { test } from "node:test";
import { answerTo } from "../src/answer.ts";
import { topics } from "../src/asks.ts";
import { open } from "../src/book.ts";
import { databases } from "./d1.mjs";

// The box online shows questions to tap. Here it answers straight, so that the two answers can stand side by side.
const env = { ...databases(), BOX: "careful" };
const places = {
  "oh/toledo": "Ohio",
  "ga/buford": "Georgia",
  "tx/dallas": "Texas",
  "tx/marfa": "Texas",
  "wa/spokane": "Washington",
  "ca/fresno": "California",
  "nj/old-bridge-township": "New Jersey",
  "me/vassalboro-town": "Maine",
  "il/cook-county": "Illinois",
  "id/boise": "Idaho",
  "ny/buffalo": "New York",
  "oh/lucas-county": "Ohio",
};
let asked = 0;
for (const [id, state] of Object.entries(places))
  test(id, async () => {
    const b = await open(env, id);
    const wrong = [];
    for (const topic of topics) {
      // Dallas has no receipt of its own. Its county's is loaded with the subject, as the box and the page do it.
      await topic.load?.(env, b);
      const said = await topic.tell(b);
      if (!said?.say || said.lacks || said.soft) continue;
      // "How much does Toledo, Ohio spend on police?", and "How many people work in Toledo’s police, Ohio?"
      const q =
        said.question.includes(b.name) && !said.question.includes(b.name + "’s")
          ? said.question.replace(b.name, `${b.name}, ${state}`)
          : said.question.replace(
              /\?$/,
              said.question.includes(b.name) ? `, ${state}?` : ` in ${b.name}, ${state}?`,
            );
      const a = await answerTo(env, { q }, async () => true);
      asked++;
      if (a.kind !== "answer" || a.say !== said.say)
        wrong.push(`${topic.id}: ${q} | ${a.kind}: ${a.question ?? ""} ${a.say ?? ""}`);
    }
    assert.deepEqual(wrong, []);
  });
test("enough headings were asked", () => assert.ok(asked > 400, `only ${asked}`));
