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
import { Amount } from "../../site/src/country/checked.ts";
import { most } from "../../site/src/country/most.ts";
import { doubted } from "../../site/src/country/settled.ts";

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

// Thousands of dollars, and the sentence that engine/facts.py writes for the page. The first has the numbers of Dallas, and the last those
// of Monroe County, New York. They stand under places where Michigan confirms the total, the largest line and the police. Nobody has checked
// roads there, or the line without a name, so those are "about". Vermont stands for a whole state, where the Bureau reviews every line.
const places = {
  "mi/dearborn": {
    name: "Dearborn",
    kind: "city",
    spent: { "": 5473466, "Other services": 2021955, "Water and sewer": 819979, Police: 672300, "Interest on debt": 486139, Fire: 444810 },
    says: "The largest share of that spending, 15%, went to water and sewers: $820 million. Next came police, with $672 million.",
    label: "of spending went to water and sewers",
  },
  "mi/ferndale": {
    name: "Ferndale",
    kind: "city",
    spent: { "": 1000000, Police: 300000, "Other services": 200000, Roads: 150000, Libraries: 50000 },
    says: "The largest share of that spending, 30%, went to police: $300 million. Next came roads, with $150 million.",
    label: "of spending went to police",
  },
  "mi/coldwater": {
    name: "Coldwater",
    kind: "city",
    spent: { "": 1000000, Police: 300000, Roads: 200000, "Other services": 150000, Libraries: 50000 },
    says: "The largest share of that spending, 30%, went to police: $300 million. Next came roads, with $200 million.",
    label: "of spending went to police",
  },
  "mi/genesee-county": {
    name: "Genesee County",
    kind: "county",
    spent: { "": 2000000, "Payments to other governments": 925994, "Public assistance": 309078, "Other services": 257934, Police: 200000, Roads: 90000 },
    says: "The largest share of that spending, 15%, went to help for people with low incomes: $309 million. Next came police, with $200 million.",
    label: "of spending went to help for people with low incomes",
  },
};
places.vt = { ...places["mi/coldwater"], name: "Vermont", kind: "state" };
places.nh = { ...places["mi/genesee-county"], name: "New Hampshire", kind: "state" };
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
  INSERT INTO places(id,name,kind,state,population) VALUES('us','United States','country','us',340000000),('mi','Michigan','state','mi',10000000)`);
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
  const a = await answer("mi/dearborn");
  assert.equal(a.word, undefined);
  assert.equal(
    a.say,
    "We can’t say. The largest part, **about 37%**, is “other costs”, such as trash, staff benefits or an airport.",
  );
  assert.equal(
    a.line,
    "That is about $2 billion, in the year ending September 2023, by the Census Bureau’s count. Then come water and sewers, with $820 million, and police, with $672 million. Where somebody checked, that count was off by a quarter or more for about 1 city in 4.",
  );
  assert.deepEqual([a.draw.rows[0].name, a.draw.rows[1].name], ["Other costs", "Water and sewers"]);
  assert.equal(a.f.category, "Other services");
});

test("every other reader of the fact says the same: the book, the page, its rows and pictures, the card for programs and the place tool", async () => {
  const says = /^We can’t say, because the largest part, about 37%, is “other costs”, such as trash/;
  const v = await page("mi/dearborn");
  const { facts } = await machineCard(env, "mi/dearborn");
  const tool = await readPlace(env, "mi/dearborn", "", "spending", true);
  for (const [f] of [(await open(env, "mi/dearborn")).rows.facts, v.facts, facts, tool.facts].map((all) => all.filter((x) => x.id === "biggest"))) {
    assert.match(f.say, says);
    // The comparison by address puts this after "The largest share, about 37%,".
    assert.equal(f.label, "of spending went to “other costs”, such as trash or an airport");
  }
  assert.ok(!numbers(v.card, v.facts).some((n) => n.id === "biggest"), "nothing opens the page or stands on a picture");
  const [row] = rows(v);
  assert.equal(row.question, "What does Dearborn spend the most on?");
  assert.match(row.answer, /^We can’t say, because the largest part, \*\*about 37%\*\*, is “other costs”/);
});

test("a winner that is larger than that line stays, and what nobody has checked isn't named after it", async () => {
  const a = await answer("mi/ferndale");
  assert.equal(a.word, "Police.");
  assert.equal(a.line, "That is $300 million.");
  assert.equal(a.draw.what, "What it spends the most on. Nobody has checked the amounts with “about”");
  assert.deepEqual(a.draw.rows.map((r) => r.name).slice(0, 3), ["Police", "Other costs", "Roads"]);
  const [f] = (await page("mi/ferndale")).facts;
  assert.equal(f.say, "The largest share of that spending, 30%, went to police: $300 million.");
});

test("where every line is confirmed, every sentence stays as engine/facts.py wrote it", async () => {
  const a = await answer("vt");
  assert.deepEqual([a.line, a.draw.what], ["That is $300 million. Next come roads, with $200 million.", "What it spends the most on"]);
  const [f] = (await page("vt")).facts;
  assert.deepEqual([f.say, f.label], [places.vt.says, places.vt.label]);
});

test("the page names payments to others when they are the largest, as the answer does", async () => {
  assert.equal((await answer("mi/genesee-county")).word, "Payments to other places.");
  const v = await page("nh");
  assert.equal(v.facts[0].label, "of spending went to payments to other places");
  // Nobody has checked the county's amount, so its page names the part, and no number.
  const [f] = (await page("mi/genesee-county")).facts;
  assert.deepEqual([f.trust, f.short], ["unchecked", ""]);
  assert.match(f.say, /^Payments to other places\. The state’s own list says so, too\.$/);
});

test("nothing is sure when there is nothing, and a tie with the line without a name still names the part", () => {
  assert.deepEqual(most([]), { parts: [], rest: undefined, sure: 0 });
  const line = (category, n) => ({ category, amount: new Amount(n, "unchecked") });
  const tie = most([line("Other services", 5), line("Police", 5), line("", 10)]);
  assert.deepEqual([tie.sure, tie.parts.length], [1, 1]);
});

test("only a county's fire and roads are wrong too often to be named", () => {
  const never = (kind) => ["Fire", "Roads", "Police"].filter((c) => doubted(c, { kind }));
  assert.deepEqual(["state", "county", "city", "town", "school"].map(never), [[], ["Fire", "Roads"], [], [], []]);
});
