import assert from "node:assert/strict";
import { test } from "node:test";
import { connect } from "./client.mjs";

const { client, call } = await connect();
const id = "answer:us/is-my-town-shrinking";
test("an answer about the country comes first, with its line about the place somebody named", async () => {
  const bend = await call("find_data", { query: "Is Bend, Oregon growing or shrinking?" });
  assert.match(
    bend.summary,
    /^(?:Growing|Shrinking)\. It had [\d,]+ (?:more|fewer) people in 2025 than in 2020\./,
  );
  assert.deepEqual(
    [bend.answer.id, bend.answer.page],
    [id, "https://civic.sh/us/answers/is-my-town-shrinking"],
  );
  assert.equal(bend.answer.answer, "Many people lived in Bend.");
  const state = await call("find_data", { query: "Are towns losing people in Oregon?" });
  assert.equal(state.answer.here, "In Oregon, 40% got smaller.");
  // No line about this one. The answer still holds, and nothing is made up for the place.
  const other = await call("find_data", {
    query: "Is the population of Salem, Oregon going up or shrinking?",
  });
  assert.deepEqual([other.answer.id, other.answer.here], [id, undefined]);
  const nowhere = await call("find_data", { query: "Is my town shrinking?" });
  assert.match(nowhere.summary, /^Many people lived in Bend\. Which place do you mean\?/);
});
test("a question about something else doesn't get it", async () => {
  for (const query of [
    "Bend, Oregon police spending",
    "What is the median rent in Bend, Oregon?",
    "Bend, Oregon city council votes",
  ])
    assert.ok(!(await call("find_data", { query })).answer, query);
  const washington = await call("find_data", { query: "How big is the state budget shortfall?" });
  assert.equal(washington.answer.id, "answer:state-shortfall");
});
test("search finds it and fetch gives all of it, in pieces that fit", async () => {
  const invoke = async (name, args) => (await client.callTool({ name, arguments: args })).structuredContent;
  const { results } = await invoke("search", { query: "Is Bend, Oregon growing or shrinking?" });
  assert.deepEqual(
    [results[0].id, results[0].answer],
    [id, "Bend had 9% more people in July 2025 than in 2020."],
  );
  const whole = await invoke("fetch", { id });
  const text = JSON.parse(whole.text);
  assert.equal(whole.url, "https://civic.sh/us/answers/is-my-town-shrinking");
  assert.deepEqual([text.leaves_out, text.not_found], [["Why people moved."], ["Who left."]]);
  assert.deepEqual(text.figures.all.inputs, [0]);
  assert.deepEqual(text.inputs, [
    { measure_id: "us/about-population/population", period_type: "calendar_year", periods: ["2025"] },
  ]);
  assert.ok(text.body_ids.length > 1);
  const pieces = await Promise.all(text.body_ids.map((piece) => invoke("fetch", { id: piece })));
  assert.equal(pieces.flatMap((p) => JSON.parse(p.text)).length, 60);
  await call("fetch", { id: id + ":body:99" }, /Unknown answer/);
  await call("fetch", { id: "answer:us/../../wanted/us" }, /Unknown answer/);
});
