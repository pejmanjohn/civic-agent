// What couldn't be looked up is never "We don't have it". One read after the other fails here, and nobody hears a false no.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { answer } from "../src/answer.ts";
import { findData } from "../src/find.ts";
import { AGAIN, LATER, note, slipped, steady, visited } from "../src/steady.ts";
import { databases, visit } from "./d1.mjs";

/** The test data, with a count of the reads and one that breaks: once, or as often as it is asked. */
function breaking(real, at, always, error = "D1_ERROR: D1 DB is overloaded. Too many requests queued.") {
  const seen = { reads: 0, broke: "" };
  let left = always ? Infinity : 1;
  const read = (what, work) => async () => {
    // The second try of the same read counts as the same one.
    const n = seen.broke === what && left ? at : seen.reads++;
    if (n === at && left > 0) {
      left--;
      seen.broke = what;
      throw new Error(error);
    }
    return work();
  };
  const said = (sql, s, args = []) => ({
    sql,
    real: s,
    bind: (...a) => said(sql, s.bind(...a), a),
    all: read(sql + args, () => s.all()),
    first: (column) => read(sql + args, () => s.first(column))(),
  });
  const env = { ...real };
  for (const name of Object.keys(real).filter((k) => k.startsWith("DB_")))
    env[name] = {
      prepare: (sql) => said(sql, real[name].prepare(sql)),
      batch: (list) => read(list.map((s) => s.sql).join(), () => real[name].batch(list.map((s) => s.real)))(),
    };
  env.ASSETS = { fetch: (url) => read(String(url), () => real.ASSETS.fetch(url))() };
  return { env: steady(env), seen };
}
const real = {
  ...databases(".local/test-state", ".local/assets"),
  // Counting trouble and what people miss is somebody else's test.
  LIVE: { prepare: () => ({ bind: () => ({ run: async () => ({}) }) }) },
  ASKS: { limit: async () => ({ success: false }) },
};
console.error = () => {};
const asked = [
  { q: "crime in Springfield" },
  { q: "how much do the cops cost in Bend, Oregon" },
  { q: "who is on the Eugene city council" },
  { q: "what did the council decide last in Eugene, Oregon" },
  { q: "how did my representative vote on the farm bill", place: "or/bend" },
  { q: "murders in Tacoma, Washington" },
  { q: "cities in Oregon with the highest property taxes" },
  { q: "is that a lot?", place: "or/bend", last: "/or/bend/ask/police" },
];

/** What the Worker sends for a question. */
const sent = (env, body, analysis = async () => true) =>
  visited(async () => {
    const response = await answer(
      new Request("http://localhost/answer", { method: "POST" }),
      env,
      visit.ctx,
      { key: "test", analysis },
      new TextEncoder().encode(JSON.stringify(body)),
    );
    return { status: response.status, ...(await response.json()) };
  });
/** Breaks the first read, then the second and so on, until a question has no more of them. */
async function eachRead(env, body, always, check) {
  for (let at = 0; ; at++) {
    const { env: broken, seen } = breaking(env, at, always);
    const a = await sent(broken, body);
    if (!seen.broke) return at;
    check(a, `${body.q}, read ${at}: ${seen.broke.slice(0, 80)}`);
  }
}
test("a read that fails once changes nothing", async () => {
  let reads = 0;
  for (const body of asked) {
    const well = await sent(real, body);
    assert.equal(well.status, 200);
    reads += await eachRead(real, body, false, (a, where) => assert.deepEqual(a, well, where));
  }
  assert.ok(reads > 40, `${reads} reads were broken`);
});
test("a read that fails each time never becomes “We don't have it”", async () => {
  for (const body of asked)
    await eachRead(real, body, true, (a, where) => {
      // What broke in the server is a screen of its own: it says so, and begins with the numbers to call.
      if (a.question === "That didn’t work just now.") assert.deepEqual([a.kind, a.say, a.place], ["unsure", "Try again.", undefined], where);
      else if (a.status === 200) assert.equal(a.kind, "answer", where);
      else assert.deepEqual([a.status >= 500, a.error], [true, AGAIN], where);
    });
});
test("a comparison over the limit is no “We don't have it” either", async () => {
  const list = { q: "cities in Oregon with the highest property taxes" };
  const over = async () => {
    note("busy");
    return false;
  };
  const a = await sent(real, list, over);
  assert.deepEqual([a.status, a.error], [429, LATER]);
});
test("a table that isn't there is no reason to ask twice, and no slip", async () => {
  let times = 0;
  const env = steady({
    DB_us: {
      prepare: () => ({
        all: async () => {
          times++;
          throw new Error("D1_ERROR: no such table: x: SQLITE_ERROR");
        },
      }),
    },
  });
  await visited(async () => {
    await assert.rejects(env.DB_us.prepare("SELECT 1 FROM x").all(), /no such table/);
    assert.equal(times, 1);
    assert.equal(slipped(), undefined);
  });
});
test("an AI hears that it didn't work, and not that a record is missing", async () => {
  for (let at = 0; at < 80; at++) {
    const { env, seen } = breaking(real, at, true);
    const [found, slip] = await visited(async () => [
      await findData(env, "police spending in Bend, Oregon", visit).catch((error) => ({ error })),
      slipped(),
    ]);
    if (!seen.broke) return assert.ok(at > 5);
    assert.ok(found.error || slip === "failed", seen.broke.slice(0, 100));
  }
});
test("in the files that answer, a failure that is dropped says so", () => {
  const small = {
    // Half a name while somebody types, a line about who else is asked for, and one about how quick it would be to add.
    "answer.ts": ["locate(env.DB_us, q, true, hint)"],
    "place.ts": ["wantedHere("],
    "straight.ts": ["cardFor(env.ASSETS, id)"],
    "council-answer.ts": ["council(db, place, q, today)"],
  };
  for (const file of "answer answer-page book citations congress council council-answer country figures find follow help legislature lookup members-answer own-file place rank straight taxes tax-up".split(
    " ",
  ))
    for (const line of readFileSync(`src/${file}.ts`, "utf8").split("\n"))
      if (/\.catch\(\(\) =>/.test(line))
        assert.ok(
          small[file + ".ts"]?.some((s) => line.includes(s)),
          `src/${file}.ts: ${line.trim()}`,
        );
  assert.match(AGAIN, /^That didn’t work just now\. Try again\.$/);
});
