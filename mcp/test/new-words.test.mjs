// The Washington database has the old words of two stories until it is loaded again. No server and no database.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { inNewWords } from "../src/new-words.ts";

const page = (slug) => readFileSync(`../places/wa/answers/${slug}/page.md`, "utf8");
const old = JSON.stringify({
  question: "We spend more on homelessness. Are there fewer homeless people?",
  body: ["The state also counts. Those show a much smaller rise, 5%, but not a drop.", "Programs move thousands of people into housing every year."],
});

test("an agent gets the question that stands on the page", () => {
  const now = JSON.parse(inNewWords(old));
  assert.equal(now.question, /^# (.+)$/m.exec(page("homelessness-spending"))[1]);
  assert.equal(now.body.length, 3);
  assert.ok(page("homelessness-spending").includes(now.body[1]), "the paragraph is the one of the page");
  assert.equal(JSON.parse(inNewWords('"We spend more on schools. Are students doing better?"')), /^# (.+)$/m.exec(page("are-students-doing-better"))[1]);
});

test("new words stay as they are, and so does every other story", () => {
  assert.equal(inNewWords(inNewWords(old)), inNewWords(old));
  const other = '{"question":"Is crime going up?","body":["Spending rose. Programs move thousands of people."]}';
  assert.equal(inNewWords(other), other);
});
