import assert from "node:assert/strict";
import { test } from "node:test";
import { back, minute, world } from "./world.mjs";

const states = ["tx", "fl", "ga", "nc", "mi", "va", "tn", "ma", "mo", "md"];

test("the question on top goes out first, the state with the most people first, and then the rest", async (t) => {
  t.after(back);
  const w = world({ first: true });
  const got = [];
  for (let i = 0; i < 11; i++) got.push((await w.ask()).take);
  assert.deepEqual(got.slice(0, 10).map((i) => i.place), states);
  assert.ok(got.slice(0, 10).every((i) => i.set.id === "tax-up"));
  assert.notEqual(got[10].set?.id, "tax-up");
});

test("a town in Florida hears of the file its question lacks, with both years, before anything else", async (t) => {
  t.after(back);
  const w = world({ first: true });
  for (const place of ["fl/winter-park", "fl/orange-county", "fl/schools/orange-county", "florida"]) {
    const { take } = await w.next(`for=${place}`);
    w.live.exec("DELETE FROM holds");
    assert.equal(take.id, "fl/taxes", place);
    assert.match(take.notes, /^Bring 2025 and 2026 in one go\. One year alone can’t show what changed\./);
    assert.match(take.also, /^https:\/\//);
    assert.match(take.why, /^Why is property tax going up in Florida/);
    assert.equal(take.set.title, "Why is my property tax going up?");
  }
  // Somebody who only looks asked about their town, and hears what that one is missing.
  const seen = await w.next("for=fl/winter-park&look=1");
  assert.deepEqual([seen.take.place, seen.missing.length > 3], ["fl/winter-park", true]);
  assert.equal((await w.next("for=florida&look=1")).take.id, "fl/taxes");
  assert.match((await w.next("for=fl/winter-park")).then, /run: \.\/civic new fl\/taxes --numbers /);
  // The next one from there gets something of its own.
  assert.notEqual((await w.next("for=fl/winter-park")).take.id, "fl/taxes");
  // A housing authority charges no property tax, so the file says nothing about it.
  assert.notEqual((await world({ first: true }).next("for=fl/districts/winter-park-housing-authority")).take.id, "fl/taxes");
  // Whoever names something else gets that.
  assert.notEqual((await w.next("for=fl/winter-park&record=budget")).take.id, "fl/taxes");
  assert.notEqual((await w.next("for=ohio&look=1")).take.set?.id, "tax-up");
});

test("Texas has one year, so its agent is asked for the other, also right after that record went in", async (t) => {
  t.after(back);
  const w = world({ first: true });
  const { take, then } = await w.next("for=tx/marfa");
  assert.deepEqual([take.id, take.kind, take.years], ["tx/taxes", "update", [2024]]);
  assert.match(take.notes, /^Add 2024 to the record that is there, and keep its other numbers as they are\./);
  assert.match(then, /run: \.\/civic new tx\/taxes --numbers /);
  w.at += 400 * minute;
  w.merged.set("tx/taxes", { at: w.at, read: w.at });
  assert.equal((await w.ask()).take.id, "tx/taxes");
  w.at += 400 * minute;
  w.pulls.set("tx/taxes", { step: "sent", at: w.at, number: 7 });
  w.at += 6 * minute;
  const other = await w.ask();
  assert.equal(other.take.id, "fl/taxes");
  assert.match(other.set_line, /6 are in/);
});

test("without a question on top the lists begin where they did", async (t) => {
  t.after(back);
  const w = world();
  assert.notEqual((await w.ask()).take.set?.id, "tax-up");
});
