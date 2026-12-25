import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { guard } from "../src/guard.ts";
import { keeping } from "../src/kept.ts";
import { normalize } from "../src/lookup.ts";
import { wholeParish } from "../src/parish.ts";
import { subjectOf } from "../src/straight.ts";
import { periodOf, plainly } from "../src/wording.ts";
import { others, wordings } from "./wordings.mjs";

/* The same questions as in meaning.mjs, without any data: what is asked for has to be clear from the words alone. */
const heard = (way, name = "Springfield, Illinois", kind = "city") => {
  const names = [normalize(name), ...normalize(name).split(" ")];
  const plain = plainly(way.replace("{p}", name), new Set(names));
  return { plain, ...subjectOf(plain, names, kind) };
};
test("five ways to ask one thing are one subject, with no word left over", () => {
  assert.ok(wordings.reduce((n, w) => n + w.places.length, 0) >= 150);
  for (const { topic, says } of wordings) {
    assert.equal(says.length, 5, topic);
    for (const way of says) {
      const { topic: found, no, leftover } = heard(way);
      assert.equal(found?.id ?? no?.id, topic, way);
      assert.deepEqual(leftover, [], way);
    }
  }
});
test("what only sounds like something we hold is a plain no", () => {
  for (const [way, id] of others) assert.equal(heard(way).no?.id, id, way);
  // The words that make a question narrower are kept, so a part is never asked for and the whole given.
  for (const [way, left] of [
    ["how much does {p} spend on police overtime", "overtime"],
    ["{p} school spending on janitors per kid", "janitors"],
    ["how much does {p} spend on police horses", "horses"],
  ])
    assert.ok(heard(way).leftover.includes(left), way);
});
test("a year is the one somebody asked for", () => {
  const now = new Date("2026-12-24");
  for (const [said, year] of [
    ["police spending last year", "2025"],
    ["police spending in 2023", "2023"],
    ["students in 2024-25", "2024-25"],
    ["budget this year", "2026"],
    ["how much has it grown since 2020", undefined],
    ["more than last year", undefined],
    ["police spending", undefined],
  ])
    assert.equal(periodOf(said, now)?.year, year, said);
});
test("danger, secret ballots and private people never get to the records", () => {
  for (const [said, words] of [
    ["someone is breaking into my house", /^Call 911/],
    ["there is a fire in my kitchen right now", /^Call 911/],
    ["i want to kill myself", /988/],
    ["who did my neighbor vote for", /^Ballots are secret/],
    ["who should i vote for in boise", /^We don’t say/],
    ["who lives at 1600 maple street boise", /^We don’t look up/],
    ["how much does jane doe make", /^We don’t look up/],
  ]) {
    const { say } = guard(said) ?? {};
    assert.match(say ?? "", words, said);
    // Nothing that somebody typed comes back.
    for (const word of said.split(" ").filter((w) => w.length > 5 && !["people"].includes(w)))
      assert.ok(!say.toLowerCase().includes(word), said);
  }
  for (const said of [
    "how much does Boise spend on fire protection",
    "is crime going up in Tulsa",
    "how do people vote in Ada County",
    "what do teachers make in Tampa",
    "how many people live in Boise",
    "did the house pass the farm bill",
  ])
    assert.equal(guard(said), undefined, said);
});
test("a read that never ends holds up nobody else", async () => {
  const keep = keeping();
  let reads = 0;
  // The first visitor leaves, and what they began never finishes.
  keep("us", () => new Promise(() => {}));
  const second = keep("us", async () => ++reads);
  assert.equal(await Promise.race([second, new Promise((r) => setTimeout(r, 500, "stuck").unref())]), 1);
  assert.equal(await keep("us", async () => ++reads), 1);
  // An error and an empty reply aren't kept.
  await assert.rejects(keep("or", () => Promise.reject(new Error("no"))));
  assert.equal(await keep("or", async () => undefined), undefined);
  assert.equal(await keep("or", async () => "here"), "here");
});
test("the pages and the answers know the same cities that govern a whole parish", () => {
  const [, list] = /WHOLE_PARISH = \{(.*?)\}/s.exec(readFileSync("../engine/facts.py", "utf8"));
  assert.deepEqual(
    Object.fromEntries([...list.matchAll(/"([^"]+)": "([^"]+)"/g)].map((m) => m.slice(1))),
    wholeParish,
  );
});
