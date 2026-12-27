import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { back, world } from "./world.mjs";

// Texas would be first, and waits: registry/waits.json says why.
const states = ["fl", "ga", "nc", "mi", "va", "tn", "ma", "mo", "md"];

test("the question on top goes out first, the state with the most people first, and then the rest", async (t) => {
  t.after(back);
  const w = world({ first: true });
  const got = [];
  for (let i = 0; i < 10; i++) got.push((await w.ask()).take);
  assert.deepEqual(got.slice(0, 9).map((i) => i.place), states);
  assert.ok(got.slice(0, 9).every((i) => i.set.id === "tax-up"));
  assert.notEqual(got[9].set?.id, "tax-up");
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
  assert.deepEqual([seen.take.place, seen.one_of_these.length > 3], ["fl/winter-park", true]);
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

test("nobody is handed what waits, also not somebody from there, and they hear of something else", async (t) => {
  t.after(back);
  const w = world({ first: true });
  const waits = Object.keys(JSON.parse(readFileSync("../registry/waits.json", "utf8")));
  assert.ok(waits.includes("tx/taxes"));
  const got = [];
  for (const place of ["tx/marfa", "tx/austin", "texas", "tx/travis-county"]) got.push((await w.next(`for=${place}`)).take, (await w.next(`for=${place}&look=1`)).take);
  for (let i = 0; i < 40; i++) got.push((await w.ask()).take);
  assert.ok(got.every((i) => i && !waits.includes(i.id)), got.map((i) => i?.id).join(" "));
  assert.ok(got.slice(0, 2).every((i) => i.place.startsWith("tx")));
});

test("without a question on top the lists begin where they did", async (t) => {
  t.after(back);
  const w = world();
  assert.notEqual((await w.ask()).take.set?.id, "tax-up");
});
