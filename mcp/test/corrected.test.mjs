/* "57 cents" stood on Austin's page. The council wanted it, voters turned it down on November 4, 2025, and the state's list still had it. */
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { correctCard, corrected, noteOn, seen, turnedDown } from "../src/corrected.ts";

const RATE = "tx/taxes/rate";
/** `loaded`: with the column that only the loader adds. */
function texas({ austin = 0.574017, loaded = true } = {}) {
  const db = new DatabaseSync(":memory:");
  db.exec(`CREATE TABLE figures (government_id TEXT NOT NULL,measure_id TEXT NOT NULL,category TEXT NOT NULL,period_type TEXT NOT NULL,period TEXT NOT NULL,
      value REAL NOT NULL,status TEXT NOT NULL,data_through TEXT NOT NULL${loaded ? ",likely_error INTEGER NOT NULL DEFAULT 0" : ""},
      PRIMARY KEY (government_id,measure_id,category,period_type,period)) WITHOUT ROWID;
    CREATE INDEX figures_by_measure ON figures (measure_id,period,category,government_id,value)`);
  const add = db.prepare(
    "INSERT INTO figures (government_id,measure_id,category,period_type,period,value,status,data_through) VALUES (?,?,'','tax_year',?,?,'provisional','')",
  );
  for (const row of [
    ["tx/austin", RATE, "2025", austin],
    ["tx/austin", RATE, "2024", 0.574017],
    ["tx/austin", "tx/taxes-sales-rates/rate", "2025", 0.574017],
    ["tx/anna", RATE, "2025", 0.574017],
    ["tx/schools/coupland", RATE, "2025", 1.1922],
    ["tx/schools/la-vernia", RATE, "2025", 1.0519],
    ["tx/schools/aransas-pass", RATE, "2025", 0.8088],
  ])
    add.run(...row);
  return db;
}
const all = (db, sql, ...values) => db.prepare(seen(sql)).all(...values);
const AUSTIN = "government_id='tx/austin' AND measure_id='tx/taxes/rate' AND period='2025'";

test("a rate that voters turned down is told nowhere, and nothing else changes", () => {
  const db = texas();
  const rates = all(db, "SELECT government_id id,value FROM figures WHERE measure_id=? AND period='2025' ORDER BY value", RATE);
  assert.deepEqual(
    rates.map((r) => [r.id, r.value]),
    [
      ["tx/austin", 0.524017],
      ["tx/anna", 0.574017],
      ["tx/schools/coupland", 1.1622],
    ],
  );
  assert.equal(all(db, "SELECT value FROM figures f WHERE f.government_id='tx/austin' AND f.period='2024'")[0].value, 0.574017);
  assert.equal(all(db, "SELECT value FROM figures WHERE measure_id='tx/taxes-sales-rates/rate'")[0].value, 0.574017);
  assert.equal(db.prepare("SELECT count(*) n FROM figures WHERE value=0.574017").get().n, 4, "Nothing is written.");
});

test("once the data is published with the right rate, this does nothing", () => {
  assert.equal(all(texas({ austin: 0.524017 }), `SELECT value FROM figures WHERE ${AUSTIN}`)[0].value, 0.524017);
  assert.equal(all(texas({ austin: 0.6 }), `SELECT value FROM figures WHERE ${AUSTIN}`)[0].value, 0.6);
});

test("no column is lost, neither in the loaded database nor in the file it is made from", () => {
  const db = texas(),
    built = texas({ loaded: false });
  const columns = (d, from) => Object.keys(d.prepare(seen("SELECT * FROM figures LIMIT 1", from)).get());
  assert.deepEqual(columns(db), Object.keys(db.prepare("SELECT * FROM figures LIMIT 1").get()));
  assert.deepEqual(columns(built, "built"), Object.keys(built.prepare("SELECT * FROM figures LIMIT 1").get()));
});

test("every way to write a question works, also somebody's own", () => {
  const db = texas();
  for (const sql of [
    `WITH top AS (SELECT * FROM figures WHERE ${AUSTIN}) SELECT value FROM top`,
    "with recursive n(i) as (select 1) select value from n join figures f on f.government_id='tx/austin' and f.period='2025' and f.measure_id='tx/taxes/rate'",
    `SELECT figures.value FROM figures WHERE figures.government_id='tx/austin' AND figures.period='2025' AND figures.measure_id='${RATE}'`,
    `SELECT (SELECT value FROM figures WHERE ${AUSTIN}) value`,
  ])
    assert.deepEqual(
      all(db, sql).map((r) => r.value),
      [0.524017],
      sql,
    );
  assert.equal(seen("SELECT * FROM governments"), "SELECT * FROM governments");
  assert.equal(all(db, "WITH figures AS (SELECT 1 value) SELECT value FROM figures")[0].value, 1);
});

test("whoever asks for the number gets the reason with it", () => {
  const [{ note }] = noteOn("tx/austin", RATE, "2025", 0.524017);
  assert.match(note, /^Voters turned down 0\.574017 on November 4, 2025, .* Ordinance 20251120-006/);
  assert.equal(turnedDown("tx/austin", RATE, "2025", 0.524017).was, 0.574017);
  for (const other of [
    ["tx/austin", RATE, "2025", 0.6],
    ["tx/austin", RATE, "2026", 0.524017],
    ["tx/anna", RATE, "2025", 0.574017],
    ["tx/schools/la-vernia", RATE, "2025", 1.0519],
  ])
    assert.deepEqual(noteOn(...other), [], other.join());
});

test("the database is asked no harder than before", () => {
  const db = texas();
  const plan = (sql) =>
    db
      .prepare("EXPLAIN QUERY PLAN " + sql)
      .all()
      .map((r) => r.detail.replace("main.", ""));
  for (const sql of [
    "SELECT value FROM figures WHERE government_id='tx/austin' AND measure_id='tx/taxes/rate'",
    "SELECT government_id,value FROM figures WHERE measure_id='tx/taxes/rate' AND category='' AND period='2025' ORDER BY value DESC LIMIT 5",
  ])
    assert.deepEqual(plan(seen(sql)), plan(sql), sql);
});

test("only the Texas database is behind it", async () => {
  const asked = [];
  const fake = { prepare: (sql) => (asked.push(sql), {}), batch: async (list) => list };
  const env = corrected({ DB_tx: fake, DB_wa: fake, KEY: 1 });
  env.DB_wa.prepare("SELECT * FROM figures");
  env.DB_tx.prepare("SELECT * FROM figures");
  assert.equal(asked[0], "SELECT * FROM figures");
  assert.match(asked[1], /^WITH figures AS NOT MATERIALIZED/);
  assert.deepEqual([env.KEY, await env.DB_tx.batch([1])], [1, [1]]);
});

test("the line on a place's card is right, too", () => {
  const TAIL = " for each $100 of taxable value";
  const card = (id, answer, question = "Property tax rate, 2025") => ({
    id,
    squares: { taxes: { own: "loaded", say: { question, answer, source: "tx/taxes" } }, laws: {} },
  });
  assert.equal(correctCard(card("tx/austin", "57 cents" + TAIL)).squares.taxes.say.answer, "52 cents" + TAIL);
  assert.equal(correctCard(card("tx/schools/coupland", "$1.19" + TAIL)).squares.taxes.say.answer, "$1.16" + TAIL);
  assert.deepEqual(correctCard(card("tx/schools/la-vernia", "$1.05" + TAIL)).squares.taxes, { own: "loaded" });
  for (const same of [
    card("tx/anna", "57 cents" + TAIL),
    card("tx/austin", "58 cents" + TAIL),
    card("tx/austin", "57 cents" + TAIL, "Property tax rate, 2026"),
    { id: "tx/austin", squares: {} },
  ])
    assert.equal(correctCard(same), same);
});
