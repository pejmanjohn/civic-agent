/* What a question costs: each statement is asked once, and none walks through all places of a kind. "Dallas crime" read 41,158 rows. */
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { answerTo } from "../src/answer.ts";
import { once } from "../src/once.ts";
import { databases } from "./d1.mjs";

const fake = () => {
  const asked = [];
  let broken = false;
  const prepare = (sql, values = []) => ({ sql, values, bind: (...to) => prepare(sql, to), all: async () => { asked.push([sql, ...values]); if (broken) throw new Error("busy"); return { results: [{ n: values[0] ?? 0 }], meta: {} }; } });
  return { asked, break: (is) => { broken = is; }, prepare, batch: (list) => { asked.push(["batch", list.length]); return Promise.all(list.map((s) => s.all())); } };
};
test("the same statement with the same values is asked once, alone, together and for its first row", async () => {
  const db = fake(), one = once(db), ask = (n) => one.prepare("SELECT ?").bind(n);
  const [a, b] = await Promise.all([ask(1).all(), ask(1).all()]);
  assert.deepEqual([a.results, b.results, db.asked.length], [[{ n: 1 }], [{ n: 1 }], 1]);
  // Whoever changes a row changes their own.
  a.results[0].n = 99;
  assert.deepEqual([await ask(1).first(), await ask(1).first("n"), await ask(2).first("n")], [{ n: 1 }, 1, 2]);
  const together = await one.batch([ask(1), ask(3), ask(3), ask(2)]);
  assert.deepEqual(together.map((r) => r.results[0].n), [1, 3, 3, 2]);
  assert.deepEqual(db.asked, [["SELECT ?", 1], ["SELECT ?", 2], ["batch", 1], ["SELECT ?", 3]]);
  assert.equal(await one.prepare("SELECT 0").first("n"), 0);
  // An error isn't an answer. The next one asks again.
  db.break(true);
  await assert.rejects(ask(4).all());
  await assert.rejects(one.batch([ask(5)]));
  db.break(false);
  assert.deepEqual([await ask(4).first("n"), await ask(5).first("n")], [4, 5]);
});
test("no statement of a question goes through all places of a kind, and none is asked twice", async () => {
  const folder = `${process.env.MCP_LOCAL_STATE}/v3/d1/miniflare-D1DatabaseObject/`;
  const plan = readdirSync(folder).filter((f) => /^[0-9a-f]+\.sqlite$/.test(f)).map((f) => new DatabaseSync(folder + f, { readOnly: true })).find((db) => db.prepare("SELECT count(*) n FROM sqlite_master WHERE name IN ('name_index','observations')").get().n === 2);
  const env = { ...databases(process.env.MCP_LOCAL_STATE, ".local/assets"), BOX: "tap" }, real = env.DB_us, seen = [];
  const prepare = (sql, values = []) => { const s = values.length ? real.prepare(sql).bind(...values) : real.prepare(sql); return { ...s, bind: (...to) => prepare(sql, to), all: () => { seen.push(JSON.stringify([sql, values])); return s.all(); } }; };
  for (const [q, more] of [["dallas crime"], ["washington township nj schools"], ["orange county schools"], ["los angeles unified budget"], ["cherokee crime"], ["columbus not georgia rent"], ["whats the rent", { place: "tx/dallas" }], ["what about schools", { place: "va/richmond" }]]) {
    seen.length = 0;
    await answerTo({ ...env, DB_us: once({ prepare, batch: (list) => Promise.all(list.map((s) => s.all())) }) }, { q, ...more }, async () => true);
    assert.equal(new Set(seen).size, seen.length, `${q}: ${seen.find((s, i) => seen.indexOf(s) !== i)?.slice(0, 160)}`);
    for (const s of new Set(seen)) {
      const [sql, values] = JSON.parse(s), steps = plan.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...values).map((r) => r.detail);
      // There are 575 nations and 56 states. They are read once, and kept as long as the program runs.
      if (/^SELECT [\w,]+ FROM places WHERE (?:state='tribes' AND kind='tribe' AND active=1|kind='state')$/.test(sql)) continue;
      const walk = steps.find((d) => /^SCAN (?:p|places|name_index|areas|n)\b/.test(d) || /by_size \(kind=\?(?: AND active=\?)?\)$/.test(d) || /by_state \(state=\?\)$/.test(d));
      assert.equal(walk, undefined, `${q}: ${sql.replace(/\s+/g, " ").slice(0, 200)}`);
    }
  }
});
