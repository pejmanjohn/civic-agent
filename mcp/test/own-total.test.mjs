// "$2,509 for each resident" stood in the answer and "$1,753" on the page, for one city and one year. "If I had printed 2,509 and somebody
// had come with 1,753, I'd never open the site again." So a total from a state's own file says what is in it and what isn't.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { spendingWithout, topicOf, utilitySpending } from "../src/asks.ts";
import { open } from "../src/book.ts";
import { early, fitsIn, HOLDS, onlyUtilities, onPower, onUtilities, stillIn, tooWide, withoutThem } from "../src/own-spending.ts";
import { ofItsYear, tell } from "../src/straight.ts";
import { PIPES } from "../../site/src/lib/utilities.ts";
import { EARLY, labelled, LABELS } from "../../site/src/country/titles.ts";

registerHooks({
  load: (url, context, next) =>
    url.endsWith(".json") ? { format: "json", source: readFileSync(new URL(url)), shortCircuit: true } : next(url, context),
  resolve: (name, context, next) =>
    next(name, name.endsWith(".json") ? { ...context, importAttributes: { type: "json" } } : context),
});
const { settled } = await import("../../site/src/country/settled.ts");

const SAO = "wa/spending-cities-and-counties";
const us = new DatabaseSync(":memory:");
us.exec(`CREATE TABLE places(pk INTEGER PRIMARY KEY,id TEXT,name TEXT,kind TEXT,state TEXT,county TEXT DEFAULT '',website TEXT DEFAULT '',function TEXT DEFAULT '',population INTEGER,active INTEGER DEFAULT 1);
  CREATE TABLE sources(id TEXT,publisher TEXT,title TEXT,url TEXT); CREATE TABLE measures(pk INTEGER PRIMARY KEY,id TEXT,unit TEXT);
  CREATE TABLE counties(county INTEGER,place INTEGER); CREATE TABLE notes(place INTEGER,measure INTEGER,category TEXT,period TEXT,kind TEXT,note TEXT); CREATE TABLE facts(place INTEGER,json TEXT);
  CREATE TABLE categories(pk INTEGER PRIMARY KEY,category TEXT UNIQUE); CREATE TABLE periods(pk INTEGER PRIMARY KEY,period TEXT UNIQUE,period_type TEXT);
  CREATE TABLE editions(pk INTEGER PRIMARY KEY,status TEXT,through TEXT UNIQUE);
  CREATE TABLE observations(place INTEGER,measure INTEGER,category INTEGER,period INTEGER,edition INTEGER,value REAL);
  CREATE VIEW figures AS SELECT o.place,o.measure,c.category,p.period_type,p.period,o.value,e.status,e.through,'' doc FROM observations o
    JOIN categories c ON c.pk=o.category JOIN periods p ON p.pk=o.period JOIN editions e ON e.pk=o.edition;
  INSERT INTO measures VALUES(1,'us/spending-governments/spending','usd'),(2,'us/about-population/population','people');
  INSERT INTO places(id,name,kind,state,population) VALUES('us','United States','country','us',340000000),('wa','Washington','state','wa',8000000),
    ('wa/riverton','Riverton','city','wa',10000),('wa/dryville','Dryville','city','wa',10000),('wa/districts/fire-1','Fire District 1','district','wa',NULL)`);
const wa = new DatabaseSync(":memory:");
wa.exec(`CREATE TABLE sources(id TEXT,publisher TEXT,title TEXT,url TEXT); CREATE TABLE measures(id TEXT,unit TEXT);
  CREATE TABLE figures(government_id TEXT,measure_id TEXT,category TEXT,period_type TEXT,period TEXT,value REAL,status TEXT,data_through TEXT);
  CREATE TABLE notes(government_id TEXT,measure_id TEXT,category TEXT,period TEXT,kind TEXT,note TEXT);
  INSERT INTO sources VALUES('${SAO}','Washington State Auditor''s Office','Annual reports','https://sao.wa.gov');
  INSERT INTO measures VALUES('${SAO}/sao_spending','usd'),('wa/about-population/population','people')`);
const add = (id, measure, category, year, value) =>
  wa.prepare("INSERT INTO figures VALUES(?,?,?,'calendar_year',?,?,?,'')").run(id, measure, category, year, value, year === "2025" && measure.includes("sao") ? "provisional" : "final");
for (const year of ["2015", "2024", "2025"])
  for (const id of ["wa/riverton", "wa/dryville"]) {
    add(id, "wa/about-population/population", "", year, 10_000);
    add(id, `${SAO}/sao_spending`, "", year, 30_000_000);
    add(id, `${SAO}/sao_spending`, "Police and sheriff", year, 5_000_000);
    if (id === "wa/dryville") continue;
    add(id, `${SAO}/sao_spending`, "Water", year, 2_000_000);
    add(id, `${SAO}/sao_spending`, "Sewer and reclaimed water", year, 4_000_000);
    add(id, `${SAO}/sao_spending`, "Garbage and recycling", year, 4_000);
  }
add("wa/districts/fire-1", `${SAO}/sao_spending`, "", "2024", 900_000);
const adapt = (db) => {
  const prepare = (sql, args = []) => {
    const all = async () => ({ results: db.prepare(sql).all(...args) });
    return { bind: (...a) => prepare(sql, a), all, first: async () => (await all()).results[0] ?? null };
  };
  return { prepare, batch: (list) => Promise.all(list.map((s) => s.all())) };
};
const env = { DB_us: adapt(us), DB_wa: adapt(wa), lost: async () => new Set() };
const ask = async (id, topic = topicOf.get("spending"), aspect = "level", plain) => tell(await open(env, id), topic, aspect, plain);
const file = (source) => JSON.parse(readFileSync(new URL(`../../places/${source}/source.json`, import.meta.url), "utf8"));

test("Washington's total says what each resident's part is with utilities and without them, and what isn't in it at all", async () => {
  const a = await ask("wa/riverton");
  assert.equal(a.say, "**$30 million** in 2024.");
  // $4,000 of garbage is 40 cents for each. It is taken off, as the page does, and not named.
  assert.equal(a.line, "That is $3,000 for each resident, and $2,400 without sewers and water. Construction and debt payments aren’t in it.");
  assert.equal((await ask("wa/dryville")).line, "That is $3,000 for each resident. Construction and debt payments aren’t in it.");
  assert.equal((await ask("wa/districts/fire-1")).line, "Construction and debt payments aren’t in it.");
  const over = await ask("wa/riverton", topicOf.get("spending"), "change");
  assert.match(over.line, /Sewers and water are in it\. Construction and debt payments aren’t in it\.$/);
});

test("the newest year is an early report, and says so", async () => {
  const b = await open(env, "wa/riverton");
  b.asked = { year: "2025" };
  const a = topicOf.get("spending").tell(b);
  assert.match(a.say, /in 2025\.$/);
  assert.match(a.line, /it can still change\.$/);
  assert.doesNotMatch((await ask("wa/riverton")).line, /can still change/);
  assert.match(early({ measure_id: `${SAO}/sao_spending`, status: "provisional" }), /it can still change\.$/);
  assert.equal(early({ measure_id: `${SAO}/sao_spending`, status: "final" }), "");
});

test("a question without utilities gets the total that says both, and one about utilities gets only them", async () => {
  const [water, sewers, all] = [["Water"], ["Sewer and reclaimed water"], Object.keys(PIPES)];
  for (const [asked, rest, lines, names] of [
    ["Mercer Island WA spending per resident without utilities", "Mercer Island WA spending per resident", all, ["utilities"]],
    ["how much did Mercer Island spend in 2024 without water and sewer", "how much did Mercer Island spend in 2024", [...water, ...sewers], ["water", "sewers"]],
    ["Mercer Island WA spending without water", "Mercer Island WA spending", water, ["water"]],
    ["Yakima spending without storm water", "Yakima spending", ["Storm drainage"], ["storm drains"]],
    ["Seattle spending, not counting power, water and garbage", "Seattle spending", ["Water", "Garbage and recycling", "Electric or gas utility"], ["water", "garbage", "electricity"]],
    ["what is the budget excluding the utilities in Yakima", "what is the budget in Yakima", all, ["utilities"]],
  ])
    assert.deepEqual(withoutThem(asked), { rest, lines, names });
  // Only what was named goes, and the number for a program is the net one.
  const dry = await ask("wa/riverton", spendingWithout(water));
  assert.equal(dry.say, "**$2,800** for each resident, or $28 million, in 2024, without water.");
  assert.equal(dry.line, "With water it is $3,000, or $30 million. Construction and debt payments aren’t in it.");
  assert.equal(dry.is.value, 28_000_000);
  assert.equal(dry.is.worked_out, "The state auditor’s file has $30,000,000 in all. The answer leaves out $2,000,000 of water.");
  assert.match((await ask("wa/riverton", spendingWithout(all))).say, /^\*\*\$2,400\*\* for each resident, .* without sewers and water\.$/);
  assert.equal(await ask("wa/dryville", spendingWithout(water)), undefined);
  for (const other of ["how does Yakima spend money without a budget", "homes without water in Yakima", "how much does Yakima spend on water"])
    assert.equal(withoutThem(other), undefined, other);
  assert.ok(onUtilities("what does Mercer Island spend on utilities") && onUtilities("Bellevue utility spending"));
  assert.ok(["utilities", "utilities in", "the city utilities?"].every(onlyUtilities) && !["utilities phone number", "utility bill"].some(onlyUtilities));
  assert.ok(!onUtilities("how much are utility bills in Spokane") && !onUtilities("Tacoma utility revenue"));
  const a = await ask("wa/riverton", utilitySpending());
  assert.equal(a.say, "**$600** for each resident, or $6 million, in 2024.");
  assert.equal(a.line, "That is for sewers and water. Construction and debt payments aren’t in it.");
  assert.equal(a.is.worked_out, "The state auditor’s file has a line for each: sewers and water. The answer adds them up.");
  assert.equal(await ask("wa/dryville", utilitySpending()), undefined);
  // Everything it spends is no answer to that, and Wisconsin's total has no utilities in it.
  const total = (measure_id) => ({ measure_id, category: "" });
  assert.ok(tooWide("what does Madison spend on utilities", total("wi/spending/spent")));
  assert.ok(!tooWide("how much does Madison spend without utilities", total("wi/spending/spent")));
  assert.ok(tooWide("how much does Detroit spend without utilities", total("mi/spending/fire")));
  assert.ok(!tooWide("how much does Detroit spend", total("mi/spending/spending")));
});

// "What does Madison spend without water?" was $290 for each resident, and that is what its water costs. 582 of the 600 largest cities outside
// Washington heard that. And Tacoma's "on electricity" was everything it spends, because no line of the file has that word in its name.
test("what somebody leaves out never comes back as the answer", () => {
  const line = (category, measure_id = `${SAO}/sao_spending`) => ({ measure_id, category });
  // 459 of 3,200 such questions in Washington got "only Storm drainage", and Milwaukee's got "only Garbage and recycling".
  assert.ok(!fitsIn("What did Seattle spend without storm drains?", line("Storm drainage"), { category: "", worked_out: "…" }));
  assert.ok(!fitsIn("What did Milwaukee spend without garbage?", line("Garbage and recycling", "wi/spending/spent")));
  // Tacoma's whole total of 2025 stood there without a word that the electricity is in it.
  assert.ok(!fitsIn("What did Tacoma spend without electricity?", line(""), { category: "", worked_out: "…" }));
  assert.ok(!fitsIn("What does Tacoma spend on electricity?", line(""), { category: "Electric or gas utility" }));
  assert.ok(!fitsIn("What does Bellevue spend on utilities?", line("Combined utilities")));
  assert.ok(fitsIn("What did Seattle spend on storm drains?", line("Storm drainage")));
  assert.ok(fitsIn("What did Seattle spend?", line("")));
});

test("where nobody can take the water out, the total says so, and electricity has its own line", async () => {
  assert.equal(stillIn(["water"]), "We can’t take water out of this total.");
  assert.equal(stillIn(["water", "garbage"], "It includes transit."), "We can’t take water and garbage out of this total.");
  // Wisconsin and Minnesota leave them out of their totals, so there is nothing to say about those.
  for (const names of [["water"], ["sewers", "electricity"], ["utilities"]]) assert.equal(stillIn(names, HOLDS["wi/spending"]), undefined, names.join());
  assert.equal(stillIn(["water", "garbage"], HOLDS["wi/spending"]), "We can’t take garbage out of this total.");
  assert.equal(stillIn(["utilities"], "Construction and debt payments aren’t in it."), "We can’t take utilities out of this total.");

  const power = ["Electric or gas utility"];
  assert.deepEqual(onPower("What does Tacoma spend on electricity?"), power);
  assert.deepEqual(onPower("how much is spent on the power in Tacoma"), power);
  assert.deepEqual(onPower("What does Seattle spend on electricity and water?"), ["Water", ...power]);
  for (const other of ["What does Tacoma spend on water?", "What does Tacoma spend without electricity?", "electricity bills in Tacoma", "How much does Tacoma spend?"]) assert.equal(onPower(other), undefined, other);
  assert.ok(tooWide("What does Bellevue spend on electricity?", { measure_id: `${SAO}/sao_spending`, category: "" }));

  add("wa/riverton", `${SAO}/sao_spending`, power[0], "2024", 9_000_000);
  try {
    const a = await ask("wa/riverton", utilitySpending(power));
    assert.equal(a.question, "How much does Riverton spend on power?");
    assert.equal(a.say, "**$900** for each resident, or $9 million, in 2024.");
    assert.equal(a.line, "That is for power. Construction and debt payments aren’t in it.");
    assert.deepEqual([a.is.category, a.is.worked_out], [power[0], undefined], "one line of the file, so the number can be looked up");
  } finally {
    wa.prepare("DELETE FROM figures WHERE category = ?").run(power[0]);
  }
});

test("what a total has in it is what the state's own file says", () => {
  // The words of each file that the sentence stands on. A file that changes them has to be read again.
  const says = {
    "wa/spending-cities-and-counties": [/City and county totals include utilities/, /Transfers, debt payments and capital outlays are separate from this total/, /2025 is provisional/],
    "wi/spending": [/Day-to-day costs, building and debt payments\. Not transfers between funds, or utilities/],
    "mn/spending-cities": [/with building and debt payments\. Not transfers or city businesses like water and power/],
    "mn/spending-townships": [/construction, equipment, land and debt payments\. Leaves out transfers between funds, and water, sewer and other services run on fees/],
    "mi/spending": [/All accounts and linked bodies, with money moved between accounts, debt payments and wear on assets/],
    "ri/spending": [/It includes money given to schools and debt payments/, /fire and water districts, some projects/],
  };
  for (const [source, words] of Object.entries(says)) for (const w of words) assert.match(JSON.stringify(file(source)), w, source);
  assert.deepEqual(Object.keys(HOLDS).sort(), Object.keys(says).filter((s) => !s.startsWith("wa/")).sort());
  for (const say of Object.values(HOLDS)) assert.match(say, /in it/);
  for (const [source, [was]] of Object.entries(LABELS))
    assert.ok(Object.values(file(source).measures).some((m) => was.test(`${m.label}, 2024`)), `${source} has another label`);
  assert.deepEqual(Object.values(EARLY), [/(\d{4}) is provisional/.exec(file(SAO).leaves_out)[1]]);
});

test("a total that stands by itself on the page of a place says what is in it, and that it is early", () => {
  assert.equal(labelled(SAO, "Total spending, 2025", "city"), "Total spending, with any utilities, 2025, by an early report");
  assert.equal(labelled(SAO, "Total spending, 2024", "county"), "Total spending, with any utilities, 2024");
  assert.equal(labelled(SAO, "Total spending, 2025", "district"), "Total spending, 2025, by an early report");
  assert.equal(labelled("wi/spending", "Money spent, 2024", "town"), "Money spent, without utilities, 2024");
  assert.equal(labelled("ri/spending", "Spending by the city or town, fiscal year 2024", "city"), "Spending by the city or town, with schools and debt payments, fiscal year 2024");
  assert.equal(labelled("ca/spending-districts", "Money spent, fiscal year 2025", "district"), "Money spent, fiscal year 2025");
});

test("the engine takes the same utilities off, and the Bureau's count in Washington says whose it is", () => {
  const engine = /^UTILITIES = \{([^}]+)\}/m.exec(readFileSync(new URL("../../engine/export.py", import.meta.url), "utf8"))[1];
  assert.deepEqual([...engine.matchAll(/"([^"]+)"/g)].map((m) => m[1]).sort(), Object.keys(PIPES).sort());
  const fact = { id: "spending", say: "In 2021, Riverton spent $25 million, or $2,500 for each resident.", short: "$2,500", label: "for each resident, in 2021", through: "2021-12-31" };
  const raw = [{ category: "", value: 25e6, period: "FY2022", through: "2021-12-31" }];
  const [told] = settled([fact], raw, { id: "wa/mercer-island", kind: "city", population: 10_000 });
  assert.equal(told.trust, undefined, "Mercer Island's total is one that the auditor's file confirms");
  assert.equal(told.label, "for each resident, in 2021, by the Census Bureau’s count");
  assert.equal(told.say, "In 2021, Riverton spent $25 million, or $2,500 for each resident, by the Census Bureau’s count. It counts construction, which the state auditor’s total doesn’t.");
});

// "Is Scarsdale raising its school taxes in 2029?" got the plan for 2026-27 as if it were the answer, in the box and in the MCP.
test("a plan for one school year says so to somebody who asks about another", () => {
  const plan = (period) => ofItsYear({ kind: "answer", plain: { text: "", ...(period && { period }) }, told: { question: "", say: "**3.37%** more than the year before.", as_of: "2026-27", topic: { id: "school-tax-plan" }, is: { covers: "" } } }).told;
  for (const year of ["2024", "2029"]) {
    assert.equal(plan({ said: year, year }).instead, `We don’t have a plan for ${year}. This one is for 2026-27.`);
    assert.equal(plan({ said: year, year }).is.period_asked, year);
  }
  for (const year of ["2026", "2027", "2026-27"]) assert.equal(plan({ said: year, year }).instead, undefined, year);
  assert.equal(plan().instead, undefined);
});
