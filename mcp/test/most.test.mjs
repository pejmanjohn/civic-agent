// "What does it spend the most on?" where one line of the count holds everything without a name: the answer, the page, the
// comparison by address and the place tool may not name something smaller.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { topicOf } from "../src/asks.ts";
import { open } from "../src/book.ts";
import { cardFile } from "../src/cards.ts";
import { machineCard } from "../src/machine.ts";
import { readPlace } from "../src/place.ts";
import { unsure } from "../src/unsure.ts";
import { DOUBTED, most } from "../../site/src/country/most.ts";

// The page's code reads JSON files the way a bundler does.
registerHooks({
  load: (url, context, next) =>
    url.endsWith(".json")
      ? { format: "json", source: readFileSync(new URL(url)), shortCircuit: true }
      : next(url, context),
  resolve: (name, context, next) =>
    next(name, name.endsWith(".json") ? { ...context, importAttributes: { type: "json" } } : context),
});
const { view, NOWHERE } = await import("../../site/src/country/view.ts");
const { numbers } = await import("../../site/src/country/numbers.ts");
const { rows } = await import("../../site/src/country/rows.ts");

// Thousands of dollars in the Census Bureau's file, and the sentence that engine/facts.py wrote for the page.
const places = {
  "tx/dallas": {
    name: "Dallas",
    kind: "city",
    spent: { "": 5473466, "Other services": 2021955, "Water and sewer": 819979, Police: 672300, "Interest on debt": 486139, Fire: 444810 },
    says: "The largest share of that spending, 15%, went to water and sewers: $820 million. Next came police, with $672 million.",
    label: "of spending went to water and sewers",
  },
  "tx/plano": {
    name: "Plano",
    kind: "city",
    spent: { "": 1000000, Police: 300000, "Other services": 200000, Roads: 150000, Libraries: 50000 },
    says: "The largest share of that spending, 30%, went to police: $300 million. Next came roads, with $150 million.",
    label: "of spending went to police",
  },
  "tx/waco": {
    name: "Waco",
    kind: "city",
    spent: { "": 1000000, Police: 300000, Roads: 200000, "Other services": 150000, Libraries: 50000 },
    says: "The largest share of that spending, 30%, went to police: $300 million. Next came roads, with $200 million.",
    label: "of spending went to police",
  },
  "ny/monroe-county": {
    name: "Monroe County",
    kind: "county",
    spent: { "": 2000000, "Payments to other governments": 925994, "Public assistance": 309078, "Other services": 257934, Police: 200000, Roads: 90000 },
    says: "The largest share of that spending, 15%, went to help for people with low incomes: $309 million. Next came police, with $200 million.",
    label: "of spending went to help for people with low incomes",
  },
};
const card = (id) => ({
  ...{ id, name: places[id].name, kind: places[id].kind, state: id.slice(0, 2), county: "", population: 1e6, website: "", squares: {}, about: {} },
  ...{ sources: [], leads: [], lit: 0 },
});

const us = new DatabaseSync(":memory:");
us.exec(`CREATE TABLE places(pk INTEGER PRIMARY KEY,id TEXT,name TEXT,kind TEXT,state TEXT,county TEXT DEFAULT '',website TEXT DEFAULT '',function TEXT DEFAULT '',population INTEGER,population_year TEXT DEFAULT '2025',active INTEGER DEFAULT 1);
  CREATE TABLE sources(pk INTEGER PRIMARY KEY,id TEXT,publisher TEXT,title TEXT,url TEXT,retrieved TEXT DEFAULT '',covers TEXT DEFAULT '',leaves_out TEXT DEFAULT '',updates TEXT DEFAULT '');
  CREATE TABLE measures(pk INTEGER PRIMARY KEY,id TEXT,unit TEXT,source INTEGER,record TEXT,label TEXT,basis TEXT);
  CREATE TABLE categories(pk INTEGER PRIMARY KEY,category TEXT UNIQUE); CREATE TABLE periods(pk INTEGER PRIMARY KEY,period TEXT,period_type TEXT);
  CREATE TABLE editions(pk INTEGER PRIMARY KEY,status TEXT,through TEXT,doc TEXT);
  CREATE TABLE observations(place INTEGER,measure INTEGER,category INTEGER,period INTEGER,edition INTEGER,value REAL);
  CREATE TABLE notes(place INTEGER,measure INTEGER,category TEXT,period TEXT,kind TEXT,note TEXT);
  CREATE TABLE facts(place INTEGER,json TEXT); CREATE TABLE counties(county INTEGER,place INTEGER);
  CREATE VIEW figures AS SELECT o.place,o.measure,c.category,p.period_type,p.period,o.value,e.status,e.through,e.doc
    FROM observations o JOIN categories c ON c.pk=o.category JOIN periods p ON p.pk=o.period JOIN editions e ON e.pk=o.edition;
  INSERT INTO sources(pk,id,publisher,title,url) VALUES(1,'us/spending-governments','U.S. Census Bureau','Finances','https://www.census.gov');
  INSERT INTO measures VALUES(1,'us/spending-governments/spending','usd',1,'spending','Spending','filed_actual');
  INSERT INTO periods VALUES(1,'FY2022','fiscal_year'),(2,'FY2024','fiscal_year');
  INSERT INTO editions VALUES(1,'final','2021-09-30','x'),(2,'final','2023-09-30','y');
  INSERT INTO places(id,name,kind,state,population) VALUES('us','United States','country','us',340000000),('tx','Texas','state','tx',30000000),('ny','New York','state','ny',20000000)`);
for (const [id, { name, kind, spent, says, label }] of Object.entries(places)) {
  const { lastInsertRowid: pk } = us
    .prepare("INSERT INTO places(id,name,kind,state,population) VALUES(?,?,?,?,1000000)")
    .run(id, name, kind, id.slice(0, 2));
  for (const [category, value] of Object.entries(spent)) {
    us.prepare("INSERT OR IGNORE INTO categories(category) VALUES(?)").run(category);
    // In the year before, police came first by far. An answer may not mix the two.
    for (const [period, v] of [[1, category === "Police" ? value * 3 : value / 2], [2, value]])
      us.prepare("INSERT INTO observations SELECT ?,1,pk,?,?,? FROM categories WHERE category=?").run(pk, period, period, v * 1000, category);
  }
  const fact = { id: "biggest", record: "spending", question: "Where did the most money go?", say: says, short: "15%", label };
  us.prepare("INSERT INTO facts VALUES(?,?)").run(
    pk,
    JSON.stringify([{ ...fact, source: "us/spending-governments", by: "Census Bureau", url: "https://www.census.gov", through: "2023-09-30" }]),
  );
}
const prepare = (sql, args = []) => {
  const all = async () => ({ results: us.prepare(sql).all(...args) });
  return { bind: (...a) => prepare(sql, a), all, first: async () => (await all()).results[0] ?? null };
};
const cards = Object.groupBy(Object.keys(places), cardFile);
const env = {
  DB_us: { prepare, batch: (list) => Promise.all(list.map((s) => s.all())) },
  ASSETS: { fetch: async (url) => Response.json(Object.fromEntries((cards[new URL(url).pathname] ?? []).map((id) => [id, card(id)]))) },
  lost: async () => new Set(),
};
const sql = { all: async (text, ...values) => us.prepare(text).all(...values) };
const answer = async (id) => topicOf.get("biggest").tell(await open(env, id));
const page = (id) => view(sql, id, NOWHERE, card(id));

test("a line without a name that is larger than every service takes the winner away, and says what we can tell apart", async () => {
  const a = await answer("tx/dallas");
  assert.equal(a.word, undefined);
  assert.equal(
    a.say,
    "We can’t say. The largest part, **37%**, is for everything that the Census Bureau’s count doesn’t name, such as trash, staff benefits or an airport.",
  );
  assert.equal(
    a.line,
    "That is $2 billion, in the year ending September 2023. Of what the count names, water and sewers come first, with $820 million, and police comes next, with $672 million.",
  );
  assert.deepEqual([a.draw.rows[0].name, a.draw.rows[1].name], ["Not named in the count", "Water and sewers"]);
  assert.equal(a.f.category, "Other services");
});

test("every other reader of the fact says the same: the book, the page, its rows and pictures, the card for programs and the place tool", async () => {
  const says = /^We can’t say, because the largest part, 37%, is for everything that the Census Bureau’s count doesn’t name/;
  const v = await page("tx/dallas");
  const { facts } = await machineCard(env.DB_us, env.ASSETS, "tx/dallas");
  const tool = await readPlace(env, "tx/dallas", "", "spending", true);
  for (const [f] of [(await open(env, "tx/dallas")).rows.facts, v.facts, facts, tool.facts].map((all) => all.filter((x) => x.id === "biggest"))) {
    assert.match(f.say, says);
    // The comparison by address puts this after "The largest share, 37%,".
    assert.equal(f.label, "of spending went to services that the count doesn’t name");
  }
  assert.ok(!numbers(v.card, v.facts).some((n) => n.id === "biggest"), "nothing opens the page or stands on a picture");
  const [row] = rows(v);
  assert.equal(row.question, "What does Dallas spend the most on?");
  assert.match(row.answer, /^We can’t say, because the largest part, \*\*37%\*\*, is for everything/);
});

test("a winner that is larger than that line stays, and the second is named only among the parts with a name", async () => {
  const a = await answer("tx/plano");
  assert.equal(a.word, "Police.");
  assert.equal(a.line, "That is $300 million. Of the other parts that the count names, roads come next, with $150 million.");
  assert.deepEqual(a.draw.rows.map((r) => r.name).slice(0, 3), ["Police", "Not named in the count", "Roads"]);
  const [f] = (await page("tx/plano")).facts;
  assert.equal(
    f.say,
    "The largest share of that spending, 30%, went to police: $300 million. Of the other parts that the count names, roads came next, with $150 million.",
  );
});

test("where the line without a name is smaller than the first two, every sentence stays as engine/facts.py wrote it", async () => {
  assert.equal((await answer("tx/waco")).line, "That is $300 million. Next come roads, with $200 million.");
  const [f] = (await page("tx/waco")).facts;
  assert.deepEqual([f.say, f.label], [places["tx/waco"].says, places["tx/waco"].label]);
});

test("the page names payments to others when they are the largest, as the answer does", async () => {
  assert.equal((await answer("ny/monroe-county")).word, "Payments to other places.");
  const v = await page("ny/monroe-county");
  assert.equal(v.facts[0].label, "of spending went to payments to other places");
  assert.equal(numbers(v.card, v.facts).find((n) => n.id === "biggest").label, "Payments to other places");
});

test("nothing is sure when there is nothing, and a tie with the line without a name still names the part", () => {
  assert.deepEqual(most([]), { parts: [], rest: undefined, sure: 0 });
  const tie = most([{ category: "Other services", value: 5 }, { category: "Police", value: 5 }, { category: "", value: 10 }]);
  assert.deepEqual([tie.sure, tie.parts.length], [1, 1]);
});

test("the numbers that are never named are the same ones in the answers and on the page", () => {
  for (const kind of ["state", "county", "city", "town", "school"])
    assert.deepEqual(
      ["Fire", "Roads"].filter((c) => unsure(c.toLowerCase(), kind)),
      DOUBTED[kind] ?? [],
      kind,
    );
});
