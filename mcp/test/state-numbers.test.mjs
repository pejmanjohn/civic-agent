/* What only a state's own file has, told as an answer. The two small files here are made up. */
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { answerTo } from "../src/answer.ts";
import { open } from "../src/book.ts";
import { fromState, stateFigure } from "../src/own-file.ts";
import { stateNumber } from "../src/state-numbers.ts";
import { databases } from "./d1.mjs";

function file(state, measures, figures, notes = []) {
  const db = new DatabaseSync(":memory:");
  db.exec(`CREATE TABLE sources(id TEXT,publisher TEXT,url TEXT); CREATE TABLE measures(id TEXT,label TEXT,unit TEXT,definition TEXT,source_id TEXT);
    CREATE TABLE figures(government_id TEXT,measure_id TEXT,category TEXT,period_type TEXT,period TEXT,value REAL,status TEXT,data_through TEXT DEFAULT '');
    CREATE TABLE notes(government_id TEXT,measure_id TEXT,category TEXT,period TEXT,kind TEXT,note TEXT)`);
  db.prepare("INSERT INTO sources VALUES(?,?,?)").run(state, "The state", "https://example.org");
  for (const m of measures) db.prepare("INSERT INTO measures VALUES(?,?,?,?,?)").run(...m, state);
  for (const f of figures)
    db.prepare("INSERT INTO figures VALUES(?,?,?,'fiscal_year',?,?,'final','')").run(...f);
  for (const n of notes) db.prepare("INSERT INTO notes VALUES(?,?,?,?,?,'')").run(...n);
  const prepare = (sql, args = []) => {
    const all = async () => ({ results: db.prepare(sql).all(...args) });
    return {
      bind: (...a) => prepare(sql, a),
      all,
      first: async (c) => (await all()).results[0]?.[c] ?? null,
    };
  };
  return { prepare, batch: (list) => Promise.all(list.map((s) => s.all())) };
}
const districts = { oh: "oh/schools/columbus-city", tx: "tx/schools/dallas", il: "il/schools/peoria" };
const oh = file(
  "oh/spending-schools",
  [
    [
      "oh/spending-schools/teacher_pay",
      "Average classroom teacher salary",
      "usd",
      "Average salary, without benefits. " + "Long. ".repeat(60),
    ],
  ],
  [
    [districts.oh, "oh/spending-schools/teacher_pay", "", "FY2024", 70000],
    [districts.oh, "oh/spending-schools/teacher_pay", "", "FY2025", 72000],
    [districts.oh, "oh/spending-schools/teacher_pay", "", "FY2026", 9],
  ],
  [[districts.oh, "oh/spending-schools/teacher_pay", "", "FY2026", "likely_error"]],
);
const vote = (id, what, name, period, value) => [id, "tx/elections/" + what, name, period, value];
const tx = file(
  "tx/elections",
  [
    ...["approved", "turned_down", "votes_for", "votes_against"].map((m) => [
      "tx/elections/" + m,
      m,
      "usd",
      "",
    ]),
    [
      "tx/results-districts/score",
      "State rating score for the school district",
      "index",
      "The state's rating out of 100.",
    ],
  ],
  [
    vote("tx/dallas", "approved", "Proposition 1: Old Road", "1998-01", 5e6),
    vote("tx/dallas", "turned_down", "Proposition A: Stadium.", "2099-11", 9e6),
    vote("tx/dallas", "votes_for", "Proposition A: Stadium.", "2099-11", 400),
    vote("tx/dallas", "votes_against", "Proposition A: Stadium.", "2099-11", 1600),
    vote("tx/houston", "approved", "Proposition 1: Fire Station", "1998-01", 5e6),
    [districts.tx, "tx/results-districts/score", "", "2025-26", 85],
  ],
);
const il = file(
  "il/spending-schools",
  [["il/spending-schools/left_over", "Surplus or shortfall", "usd", "Money in minus money spent."]],
  [[districts.il, "il/spending-schools/left_over", "", "FY2025", -5400000]],
);
const env = { ...databases(), DB_oh: oh, DB_tx: tx, DB_il: il };
const ask = async (id, missing, typed) =>
  fromState(env, typed, await open(env, id), { id: missing, record: "" });

test("a number that only the state has is told with what it counts, and a doubted year stays out", async () => {
  const a = await ask(districts.oh, "teacher-pay");
  assert.equal(a.question, "Average classroom teacher salary in Columbus City School District");
  assert.equal(a.say, "**$72,000** in 2025, and $70,000 in 2024.");
  assert.match(a.line, /^Average salary, without benefits\. Long\./);
  assert.ok(a.line.length <= 200);
  assert.equal(a.link, `/${districts.oh}/ask/teacher-pay`);
  assert.equal(await ask("oh/schools/akron-city", "teacher-pay"), undefined);
  assert.equal(await ask(districts.tx, "teacher-pay"), undefined);
});
test("a deficit is a yes or a no", async () => {
  const a = await ask(districts.il, "school-deficit");
  assert.deepEqual([a.word, a.say], ["Yes.", "They took in **$5.4 million** less than they spent, in 2025."]);
});
test("a vote on borrowing says when it was, and an old one says so", async () => {
  const no = await ask("tx/dallas", "bond-vote");
  assert.deepEqual(
    [no.word, no.say, no.line],
    [
      "No.",
      "They turned down up to **$9 million**, in November 2099.",
      "It was for: Stadium. 400 voted for it and 1,600 against.",
    ],
  );
  const old = await ask("tx/houston", "bond-vote");
  assert.deepEqual([old.word, old.instead], [undefined, "We have no vote on borrowing after January 1998."]);
});
test("how good the schools are is the state's rating, and reading stays reading", async () => {
  const good = await ask(districts.tx, "reading", "how good are the schools in dallas isd");
  assert.deepEqual(
    [good.question, good.say],
    ["How does the state rate Dallas Independent School District?", "**85** out of 100 in 2025-26."],
  );
  assert.equal(good.link, `/${districts.tx}/ask/school-score`);
  assert.equal(await ask(districts.tx, "reading", "can kids read in dallas isd"), undefined);
  assert.equal(
    (await ask(districts.tx, "narrower", "what grade did the state give dallas isd")).say,
    good.say,
  );
  assert.equal(await ask(districts.tx, "narrower", "bond rating of dallas isd"), undefined);
});
test("what a town charges is found in any state's file of taxes, and never what everybody charges in it", async () => {
  const levy = (state, what) => [`${state}/${what}/levy`, "Property tax levied", "usd", "What it charges."];
  const files = {
    DB_id: file("id/taxes", [levy("id", "taxes")], [["id/boise", "id/taxes/levy", "", "FY2026", 5e6]]),
    // New Jersey's counts the county, the schools and the town together.
    DB_nj: file(
      "nj/budget",
      [levy("nj", "taxes"), levy("nj", "budget")],
      [
        ["nj/newark", "nj/taxes/levy", "", "FY2026", 9e8],
        ["nj/hoboken", "nj/taxes/levy", "", "FY2026", 9e8],
        ["nj/hoboken", "nj/budget/levy", "", "FY2026", 7e7],
      ],
    ),
  };
  const say = async (id) =>
    (
      await fromState({ ...env, ...files }, undefined, await open(env, id), {
        id: "property-tax",
        record: "taxes",
      })
    )?.say;
  assert.equal(await say("id/boise"), "**$5 million** in 2026.");
  assert.equal(await say("nj/hoboken"), "**$70 million** in 2026.");
  assert.equal(await say("nj/newark"), undefined);
});
test("a tax rate that a state prints is never denied, and says whose it is", async () => {
  const rate = (id, unit = "percent") => [id, "Property tax rate", unit, "What it charges."];
  const [nj, mi, ny] = ["nj/taxes/rate", "mi/taxes-who-gets-it/rate", "ny/taxes/rate"];
  const files = {
    DB_nj: file(
      "nj/taxes",
      [rate(nj)],
      [
        ["nj/hoboken", nj, "", "2024", 1.6],
        ["nj/hoboken", nj, "", "2025", 3.508],
        ["nj/hoboken", nj, "Town: local purpose", "2025", 0.77],
      ],
    ),
    DB_mi: file(
      "mi/taxes-who-gets-it",
      [rate(mi)],
      [
        ["mi/ann-arbor", mi, "City or town", "2024", 0.766],
        ["mi/ann-arbor", mi, "Schools", "2024", 1.76],
        ["mi/ann-arbor", mi, "County", "2024", 0.734],
        ["mi/lansing", mi, "City or town", "2024", 0],
        ["mi/lansing", mi, "Schools", "2024", 1.2],
        // Without the city's own part there is no rate of the city.
        ["mi/detroit", mi, "Schools", "2024", 1.2],
      ],
    ),
    DB_ny: file("ny/taxes", [rate(ny, "usd_per_1000_av")], [["ny/albany", ny, "", "2026", 8.4891]]),
  };
  const say = async (place, more = "") => {
    const a = await answerTo(
      { ...env, ...files },
      { q: `property tax rate in ${place}${more}` },
      async () => true,
    );
    return [a.kind, a.instead, a.say, a.line];
  };
  const each = "for each $100 of a home’s taxable value, in";
  const both = "Schools and the county have rates of their own on the same bill.";
  assert.deepEqual(await say("Hoboken, New Jersey"), [
    "answer",
    undefined,
    `**$3.51** ${each} 2025.`,
    "That is for the county, the schools and Hoboken together. Special districts, such as one for fire, can add their own.",
  ]);
  assert.equal((await say("Hoboken, New Jersey", " in 2024"))[2], `**$1.60** ${each} 2024.`);
  assert.equal((await say("Hoboken, New Jersey", " in 1999"))[1], "We don’t have 1999.");
  assert.deepEqual((await say("Ann Arbor, Michigan")).slice(2), [
    `**77 cents** ${each} 2024.`,
    `It is only what the city itself charges. ${both}`,
  ]);
  assert.deepEqual((await say("Lansing, Michigan")).slice(2), [
    "The city itself charged **nothing** in 2024.",
    "Schools have a rate of their own on the same bill.",
  ]);
  assert.match(
    (await say("Albany, New York"))[2],
    /^\*\*\$8\.49\*\* for each \$1,000 of a home’s taxable value/,
  );
  assert.deepEqual((await say("Detroit, Michigan")).slice(0, 3), [
    "missing",
    undefined,
    "We don’t have that for Detroit yet.",
  ]);
});
test("an agent gets the key that finds the number again", async () => {
  const f = await stateFigure(env, "teacher pay", await open(env, districts.oh), {
    id: "teacher-pay",
    record: "",
  });
  assert.deepEqual(f.next.arguments, {
    government_id: districts.oh,
    measure_id: "oh/spending-schools/teacher_pay",
    category: "",
    period_type: "fiscal_year",
    period: "FY2025",
  });
  assert.equal(f.reported[0].value, 72000);
  assert.doesNotMatch(f.summary, /\*\*/);
});
test("the whole country has no file of a state's own, and a question about its years breaks nothing", async () => {
  const us = await open(env, "us");
  assert.equal(us.kind, "country");
  assert.equal(await stateNumber(env, us, "property-tax", { said: "2026", year: "FY2026" }), undefined);
  for (const q of ["how much will the US spend in 2027", "how much property tax does the us collect in 2026"]) assert.ok((await answerTo(env, { q }, async () => true)).kind, q);
});
