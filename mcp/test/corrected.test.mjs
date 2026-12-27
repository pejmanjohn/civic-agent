/* "57 cents" stood on Austin's page. The council wanted it, voters turned it down on November 4, 2025, and the state's list still had it. Then all 254
   counties' own lists were held against the state's, and more came out. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { topicOf } from "../src/asks.ts";
import { billsRight } from "../src/bills.ts";
import { correctCard, corrected, heldBack, heldRow, heldSQL, instead, nobodyCompared, noteOn, ownRows, seen, wholeState } from "../src/corrected.ts";
import { settled } from "../../site/src/country/settled.ts";
import compared from "../../registry/compared/tx-taxes-2025.json" with { type: "json" };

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
    ...(austin === null ? [] : [["tx/austin", RATE, "2025", austin]]),
    ["tx/austin", RATE, "2024", 0.574017],
    ["tx/austin", "tx/taxes-sales-rates/rate", "2025", 0.574017],
    ["tx/anna", RATE, "2025", 0.574017],
    ["tx/schools/coupland", RATE, "2025", 1.1922],
    ["tx/schools/shamrock", RATE, "2025", 0.7352],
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
  assert.equal(
    note,
    "Voters turned down $0.574017 on November 4, 2025. The state’s own list still has that rate. Source: City of Austin, Ordinance 20251120-006, https://services.austintexas.gov/edims/document.cfm?id=463632",
  );
  assert.equal(instead("tx/austin", RATE, "2025", 0.524017).was, 0.574017);
  for (const other of [
    ["tx/austin", RATE, "2025", 0.6],
    ["tx/austin", RATE, "2026", 0.524017],
    ["tx/anna", RATE, "2025", 0.574017],
    ["tx/schools/shamrock", RATE, "2025", 0.7352],
  ])
    assert.deepEqual(noteOn(...other), [], other.join());
});

test("voters are only named where they voted, and a reason only where a paper has it", () => {
  const said = (id, value) => instead(id, RATE, "2025", value).said;
  assert.equal(said("tx/cameron-county", 0.424393), "The state’s own list has $0.474158. This one is from the Cameron Appraisal District.");
  assert.equal(said("tx/schools/huffman", 1.0637), "The state’s own list has $1.0737, the rate of 2024. This one is from the Harris County Tax Office.");
  assert.equal(said("tx/silsbee", 0.449171), "The state’s own list has $0.309006, which is Kountze’s rate. This one is from the Hardin County Appraisal District.");
  assert.match(said("tx/hardin-county", 0.496965), / This one is from Hardin County, order of August 26, 2025\.$/);
  assert.match(said("tx/live-oak-county", 0.55474), / This one is from Live Oak County, order of September 26, 2025\.$/);
  assert.equal(said("tx/schools/maypearl", 0.9403), "Voters turned down $0.9698 on November 4, 2025. The state’s own list still has that rate.");
});

/** The live record, so that a slip of the finger here can't pass: each number we replace is the one that the record has. */
test("what is replaced is what the record says, and every new rate has its paper", () => {
  const record = new Map(readFileSync("../places/tx/taxes/figures.csv", "utf8").split("\n").map((line) => line.split(",")).map((r) => [r[0], Number(r[5])]));
  const db = texas({ austin: null });
  const add = db.prepare("INSERT INTO figures (government_id,measure_id,category,period_type,period,value,status,data_through) VALUES (?,?,'','tax_year','2025',?,'provisional','')");
  db.exec("DELETE FROM figures");
  for (const [id, value] of record) if (value && id.startsWith("tx/")) add.run(id, RATE, value);
  const now = new Map(all(db, "SELECT government_id id,value FROM figures WHERE measure_id=? AND period='2025'", RATE).map((r) => [r.id, r.value]));
  const changed = [...record].filter(([id, value]) => value && now.get(id) !== value);
  const gone = changed.filter(([id]) => !now.has(id)).map(([id]) => id);
  assert.equal(changed.length, 49);
  assert.deepEqual(gone.sort(), ["aransas-pass", "presidio", "shamrock"].map((s) => "tx/schools/" + s));
  for (const [id, was] of changed.filter(([id]) => now.has(id))) {
    const found = instead(id, RATE, "2025", now.get(id));
    assert.ok(found.was === was && /^https:\/\/\S+$/.test(found.source.url) && found.source.name, id);
  }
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
  assert.deepEqual(correctCard(card("tx/schools/shamrock", "74 cents" + TAIL)).squares.taxes, { own: "loaded" });
  for (const same of [
    card("tx/anna", "57 cents" + TAIL),
    card("tx/austin", "58 cents" + TAIL),
    card("tx/austin", "57 cents" + TAIL, "Property tax rate, 2026"),
    { id: "tx/austin", squares: {} },
  ])
    assert.equal(correctCard(same), same);
});

const NOBODY = "This is the state’s list. We haven’t compared it with the county’s own.";
test("a rate that nobody held against the county's paper says so, and stops when somebody did", async () => {
  const record = new Map(readFileSync("../places/tx/taxes/figures.csv", "utf8").split("\n").map((line) => line.split(",")).map((r) => [r[0], Number(r[5])]));
  const [one] = compared.ids, open = [...record.keys()].filter((id) => /^tx\/(?!schools\/)/.test(id) && nobodyCompared(id, RATE, "2025"));
  assert.equal(new Set(compared.ids).size, compared.ids.length);
  for (const id of compared.ids) assert.ok(record.get(id) >= 0 && !id.startsWith("tx/schools/") && !instead(id, RATE, "2025", record.get(id)), id);
  assert.ok(open.length > 1000 && !open.includes(one));
  assert.equal(nobodyCompared(open[0], RATE, "2025"), NOBODY);
  assert.equal(nobodyCompared(one, RATE, "2025"), undefined);
  // Next year's list is another one, and nobody has looked at it.
  assert.equal(nobodyCompared(one, RATE, "2026"), NOBODY);
  // These have their own sentence or were held against another office's list.
  for (const id of ["tx/austin", "tx/schools/dallas"]) assert.equal(nobodyCompared(id, RATE, "2025"), undefined, id);
  assert.equal(nobodyCompared(open[0], "tx/taxes-sales-rates/rate", "2025"), undefined);
  assert.equal(nobodyCompared("nj/newark", "nj/taxes/rate", "2025"), undefined);
  assert.deepEqual(noteOn(open[0], RATE, "2025", record.get(open[0])), [{ kind: "context", note: NOBODY }]);
  assert.deepEqual(noteOn(one, RATE, "2025", record.get(one)), []);
  const answer = async (id) => {
    const f = { measure: RATE, category: "", unit: "percent", value: record.get(id), period: "2025", period_type: "tax_year" };
    const b = { id, kind: id.endsWith("-county") ? "county" : "city", name: "Here", place: { stateName: "Texas" }, all: (m) => (m === RATE ? [f] : []), last: () => f, at: () => undefined };
    return topicOf.get("tax-rate").tell(b).line;
  };
  const county = open.find((id) => id.endsWith("-county"));
  assert.ok((await answer(county)).startsWith(`${NOBODY} It is only what the county itself charges.`));
  assert.doesNotMatch(await answer("tx/travis-county"), /compared/);
});

/** Nine counties charged less or more in 2024 than the state's list makes of their rate. */
test("an amount that the county's own rate contradicts is told by nobody", () => {
  const facts = (id, amount, share, through = "2024-12-31") => [
    { id: "opening", say: "Who taxes people here?", through: "2026-06-30" },
    { id: "property-tax", say: `It charged ${amount}.`, short: amount, through },
    { id: "receipt", say: `It got ${share}.`, short: share, through },
  ];
  const left = (id, ...f) => settled(facts(id, ...f), [], { id, kind: "county", population: 57000 }).map((f) => f.id);
  assert.deepEqual(left("tx/hardin-county", "$29.8 million", "37 cents"), ["opening"]);
  assert.deepEqual(left("tx/cameron-county", "$153 million", "26 cents"), ["opening"]);
  // Another county, the right amount once it is there, or another year.
  const every = ["opening", "property-tax", "receipt"];
  assert.deepEqual(left("tx/baylor-county", "$29.8 million", "37 cents"), every);
  assert.deepEqual(left("tx/hardin-county", "$26 million", "34 cents"), every);
  assert.deepEqual(left("tx/hardin-county", "$29.8 million", "37 cents", "2025-12-31"), every);
  assert.ok(heldBack("tx/webb-county", { id: "receipt", short: "24 cents", through: "2024-12-31" }));
});

test("the same amounts are in no list and no ranking, and the others stay", () => {
  const LEVIED = "us/taxes-who-gets-it/levied", row = { measure_id: LEVIED, category: "County", period: "2024", value: 29837053 };
  assert.ok(heldRow("tx/hardin-county", row));
  for (const other of [{ category: "Schools" }, { period: "2025" }, { value: 26045000 }, { measure_id: "us/spending-governments/revenue" }])
    assert.ok(!heldRow("tx/hardin-county", { ...row, ...other }), JSON.stringify(other));
  assert.ok(!heldRow("tx/harris-county", row));
  assert.equal(heldSQL("us/spending-governments/revenue"), "");
  const db = new DatabaseSync(":memory:");
  db.exec(`CREATE TABLE p (id TEXT); CREATE TABLE o (value REAL); CREATE TABLE c (category TEXT); CREATE TABLE d (period TEXT);
    INSERT INTO p VALUES ('tx/hardin-county'); INSERT INTO o VALUES (29837053),(26045000); INSERT INTO c VALUES ('County'),('Schools'); INSERT INTO d VALUES ('2024'),('2025')`);
  assert.deepEqual(
    db.prepare(`SELECT o.value,c.category,d.period FROM p,o,c,d WHERE ${heldSQL(LEVIED)}`).all().map((r) => Object.values(r)),
    [[29837053, "County", "2024"]],
  );
});

/** "The middle one charges 48 cents" stood under all 247 counties, counted from the state's list as it was. */
test("what the site counts from the rates is counted from the right ones", () => {
  const [head, ...lines] = readFileSync("../places/tx/taxes/figures.csv", "utf8").trim().split("\n").map((l) => l.split(","));
  const all = lines.map((l) => Object.fromEntries(head.map((h, i) => [h, l[i]]))), mine = ownRows("tx/taxes", all);
  // Some special districts have a county's name in their address, so the registry says what each place is.
  const [names, ...places] = readFileSync("../registry/tx.csv", "utf8").trim().split("\n").map((l) => l.split(","));
  const kinds = new Map(places.map((l) => [l[names.indexOf("id")], l[names.indexOf("kind")]]));
  const middle = (rows, kind) => {
    const v = rows.filter((r) => kinds.get(r.place) === kind).map((r) => Number(r.value)).sort((a, b) => a - b);
    return [v.length, v[Math.round((v.length - 1) / 2)]];
  };
  assert.deepEqual(middle(all, "county"), [247, 0.483735]);
  assert.deepEqual(middle(mine, "county"), [247, 0.49]);
  assert.deepEqual([middle(all, "school")[0], middle(mine, "school")[0]], [1007, 1004]);
  // The same rows as the database gives.
  const db = texas({ austin: null }), add = db.prepare("INSERT INTO figures (government_id,measure_id,category,period_type,period,value,status,data_through) VALUES (?,?,'','tax_year','2025',?,'provisional','')");
  db.exec("DELETE FROM figures");
  for (const r of all) add.run(r.place, RATE, Number(r.value));
  const right = new Map(db.prepare(seen("SELECT government_id id,value FROM figures")).all().map((r) => [r.id, r.value]));
  assert.deepEqual(new Map(mine.map((r) => [r.place, Number(r.value)])), right);
  // Each one that was put right says what the state's list has.
  assert.equal(mine.filter((r) => r.was).length, 46);
  assert.deepEqual(mine.filter((r) => r.place === "tx/austin").map((r) => [r.value, r.was]), [["0.524017", "0.574017"]]);
  // Close to the old one isn't the old one, another file has its own rates, and a second time nothing happens.
  const [austin] = all.filter((r) => r.place === "tx/austin");
  assert.deepEqual(ownRows("tx/taxes", [{ ...austin, value: "0.571" }]), [{ ...austin, value: "0.571" }]);
  assert.deepEqual(ownRows("tx/taxes", [{ ...austin, period: "2026" }]), [{ ...austin, period: "2026" }]);
  assert.equal(ownRows("tx/taxes-debt", all), all);
  assert.equal(ownRows("tx/taxes", mine).filter((r) => r.was).length, 46);
});

test("the receipt of all of Texas is without the nine counties, and says how many it has", () => {
  const amounts = [48.53, 18.7, 17.46, 10.91, 4.4], names = ["Schools", "City halls", "Counties", "Special districts", "Community colleges"];
  const old = (first = 48.53) => ({
    id: "receipt",
    say: "City halls got 19 cents of every dollar of property tax in Texas in 2024.",
    receipt: {
      of: "state",
      lines: names.map((name, i) => ({ name, who: name === "Counties" ? "All of them" : "", amount: i ? amounts[i] : first, cents: [49, 19, 17, 11, 4][i] })),
      small: "All property tax in the state. One town can be very different.",
      how: wholeState.tx.receipt.find(([path]) => path[1] === "how")[1],
    },
  });
  const turn = (fact, id = "tx") => JSON.parse(billsRight(id, JSON.stringify([fact])))[0];
  const now = turn(old());
  assert.match(now.receipt.small, /^All property tax in 234 of the state’s 254 counties\./);
  assert.doesNotMatch(JSON.stringify(now), /17\.46|charged in the state/);
  // It still adds up to $100, and every line still has the cents that are said.
  assert.equal(now.receipt.lines.reduce((a, l) => a + Math.round(l.amount * 100), 0), 10000);
  assert.deepEqual(now.receipt.lines.map((l) => Math.round(l.amount)), now.receipt.lines.map((l) => l.cents));
  assert.deepEqual(turn(now), now);
  assert.deepEqual(turn(old(48.55)), old(48.55), "New amounts are left alone.");
  assert.deepEqual(turn(old(), "ok"), old());
});
