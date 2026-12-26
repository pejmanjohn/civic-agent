/* What a question costs: each statement is asked once. "Dallas crime" read 41,158 rows, because each step of it looked up Dallas again. */
import assert from "node:assert/strict";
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
test("no statement of a question is asked twice, for whatever kind of request", async () => {
  const env = { ...databases(process.env.MCP_LOCAL_STATE, ".local/assets"), BOX: "tap" }, real = env.DB_us;
  let seen = [];
  const prepare = (sql, values = []) => { const s = values.length ? real.prepare(sql).bind(...values) : real.prepare(sql), ask = () => { seen.push(JSON.stringify([sql, values])); return s.all(); }; return { ...s, bind: (...to) => prepare(sql, to), all: ask, first: async () => (await ask()).results[0] ?? null }; };
  const spied = { ...env, DB_us: { prepare, batch: (list) => Promise.all(list.map((s) => s.all())) } };
  for (const asked of [{ q: "dallas crime" }, { q: "what about schools", place: "oh/toledo", last: "/oh/toledo/ask/crime" }, { q: "springfield rent", said: "the one in ohio" }, { q: "is crime in toledo ohio higher than in similar cities" }, { q: "crime in tol", typing: true }]) {
    seen = [];
    const once = await answerTo(spied, asked, async () => true);
    assert.ok(seen.length > 0);
    assert.equal(new Set(seen).size, seen.length, `${asked.q}: ${seen.find((s, i) => seen.indexOf(s) !== i)?.slice(0, 160)}`);
    assert.deepEqual(once, await answerTo(env, asked, async () => true));
  }
});
