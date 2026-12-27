import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { corrected } from "../src/corrected.ts";
import { inOtherWords } from "../src/reworded.ts";

/* A year of spending below a year of pay was told as "at least one count is off". The two can be of different years, and then both can be right. */
const NOW = "Spending includes pay, so it should be the larger one, and we don't know why it isn't.";
const was = ["at least one count is off", "at least one of them is off"].map((x) => `$73.9 million a year. Spending includes pay, so ${x}, and we don't know which.`), now = `$73.9 million a year. ${NOW}`;

test("every way to read a database gives today's words, and leaves the rest alone", async () => {
  const table = { all: { results: [{ note: was[0], n: 1 }, { note: "Another note.", n: 2 }], meta: {} }, first: { note: was[1] }, one: was[0], raw: [["note"], [was[0]], [3, null]] };
  const real = { bind: () => real, all: async () => table.all, first: async (c) => (c ? table.one : table.first), raw: async () => table.raw, run: async () => "ran" };
  const DB = { prepare: () => real, batch: async (list) => list.map((s) => (assert.equal(s, real), table.all)) };
  for (const name of ["DB_us", "DB_wa", "DB_tx"]) {
    const db = corrected({ DB_tx: DB, [name]: DB })[name], q = db.prepare("SELECT 1 FROM notes").bind(1);
    assert.deepEqual((await q.all()).results, [{ note: now, n: 1 }, table.all.results[1]], name);
    assert.equal((await q.all()).results[1], table.all.results[1], "a row without it is the same row");
    assert.deepEqual([await q.first(), await q.first("note"), await q.raw(), await q.run()], [{ note: now }, now, [["note"], [now], [3, null]], "ran"]);
    assert.equal((await db.batch([q]))[0].results[0].note, now);
  }
  const other = {};
  assert.equal(corrected({ ANALYTICS: other, KEY: other }).KEY, other);
});

test("the engine writes the same words, so the next data publish needs none of this", () => {
  const pairs = readFileSync("../registry/pairs.json", "utf8");
  assert.equal(inOtherWords(pairs), pairs);
  assert.equal(pairs.split(NOW).length, 7);
});
