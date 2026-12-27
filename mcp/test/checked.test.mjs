// A number about spending is confirmed, contradicted or unchecked, and each is told differently. The places are real, because the
// list of what somebody confirmed is: registry/spending-checked.json. The amounts are made up, except Centerville's.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { topicOf } from "../src/asks.ts";
import { open } from "../src/book.ts";
import { lookUp } from "../src/find.ts";
import { tell } from "../src/straight.ts";
import { defined, notInRows, told as toldTo, unsure, unsureLine } from "../src/unsure.ts";
import { Amount, amountOf, caution, middleOf, rough, trust, weaker } from "../../site/src/country/checked.ts";
import { figure } from "../src/national.ts";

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
const { firstOf, rows } = await import("../../site/src/country/rows.ts");
const { pictured, slots } = await import("../../site/src/country/slots.ts");
const { unsettled, lineOf } = await import("../../site/src/country/unsettled.ts");
const { settled } = await import("../../site/src/country/settled.ts");

const spent = { "": 100e6, Police: 24e6, "Water and sewer": 40e6, "Other services": 10e6, "Parks and recreation": 5e6, Roads: 8e6, "Running the government": 6e6 };
const places = {
  "tx/dallas": ["Dallas", "city", "FY2024", "2023-09-30"], // nobody has checked it
  "mi/allen-park": ["Allen Park", "city", "FY2022", "2022-06-30"], // all of it confirmed, and only roads and offices not
  "mi/benton-harbor": ["Benton Harbor", "city", "FY2024", "2024-06-30"], // the total and the largest part contradicted
  "mi/allegan": ["Allegan", "city", "FY2022", "2022-06-30"], // the total contradicted, the largest part confirmed
  "mi/flint": ["Flint", "city", "FY2024", "2024-06-30"], // police contradicted
  "mi/adrian": ["Adrian", "city", "FY2022", "2022-06-30"], // the largest part confirmed, and its amount contradicted
  "ut/centerville": ["Centerville", "city", "FY2022", "2022-06-30"], // an audit says something else about parks
  "mi/albion": ["Albion", "city", "FY2024", "2023-12-31", { "Other services": 60e6 }], // the total contradicted, the largest line without a name
  "tx/districts/marfa-water": ["Marfa Water District", "district", "FY2022", "2022-06-30"],
  tx: ["Texas", "state", "FY2024", "2023-08-31"], // reviewed by the Bureau
};
const us = new DatabaseSync(":memory:");
us.exec(`CREATE TABLE places(pk INTEGER PRIMARY KEY,id TEXT,name TEXT,kind TEXT,state TEXT,county TEXT DEFAULT '',website TEXT DEFAULT '',function TEXT DEFAULT '',population INTEGER,active INTEGER DEFAULT 1);
  CREATE TABLE sources(id TEXT,publisher TEXT,title TEXT,url TEXT); CREATE TABLE measures(pk INTEGER PRIMARY KEY,id TEXT,unit TEXT);
  CREATE TABLE categories(pk INTEGER PRIMARY KEY,category TEXT UNIQUE); CREATE TABLE periods(pk INTEGER PRIMARY KEY,period TEXT UNIQUE,period_type TEXT);
  CREATE TABLE editions(pk INTEGER PRIMARY KEY,status TEXT,through TEXT UNIQUE); CREATE TABLE counties(county INTEGER,place INTEGER);
  CREATE TABLE observations(place INTEGER,measure INTEGER,category INTEGER,period INTEGER,edition INTEGER,value REAL);
  CREATE TABLE notes(place INTEGER,measure INTEGER,category TEXT,period TEXT,kind TEXT,note TEXT); CREATE TABLE facts(place INTEGER,json TEXT);
  CREATE VIEW figures AS SELECT o.place,o.measure,c.category,p.period_type,p.period,o.value,e.status,e.through,'' doc FROM observations o
    JOIN categories c ON c.pk=o.category JOIN periods p ON p.pk=o.period JOIN editions e ON e.pk=o.edition;
  INSERT INTO sources VALUES('us/spending-governments','U.S. Census Bureau','Finances','https://www.census.gov');
  INSERT INTO measures VALUES(1,'us/spending-governments/spending','usd'),(2,'us/about-population/population','people');
  INSERT INTO categories(pk,category) VALUES(1,''); INSERT INTO places(id,name,kind,state,population) VALUES('us','United States','country','us',340000000),('mi','Michigan','state','mi',10000000),('ut','Utah','state','ut',3500000)`);
const PEOPLE = 40_000;
const usd = (n) => `$${n.toLocaleString("en-US")}`;
for (const [id, [name, kind, period, through, more]] of Object.entries(places)) {
  const { lastInsertRowid: pk } = us
    .prepare("INSERT INTO places(id,name,kind,state,population) VALUES(?,?,?,?,?)")
    .run(id, name, kind, id.slice(0, 2), PEOPLE);
  us.prepare("INSERT OR IGNORE INTO periods(period,period_type) VALUES(?,'fiscal_year')").run(period);
  us.prepare("INSERT OR IGNORE INTO editions(status,through) VALUES('final',?)").run(through);
  for (const [category, value] of Object.entries({ ...spent, ...more })) {
    us.prepare("INSERT OR IGNORE INTO categories(category) VALUES(?)").run(category);
    us.prepare(
      "INSERT INTO observations SELECT ?,1,c.pk,p.pk,e.pk,? FROM categories c,periods p,editions e WHERE c.category=? AND p.period=? AND e.through=?",
    ).run(pk, value, category, period, through);
  }
  // As engine/facts.py writes them, with what stands beside them.
  const day = `in the year ending ${{ "06": "June", "08": "August", "09": "September" }[through.slice(5, 7)]} ${through.slice(0, 4)}`;
  const beside = " The middle among 224 cities of similar size was $300.";
  const fact = (key, say, short, label, more) => ({ id: key, record: "spending", question: "", say, short, label, source: "us/spending-governments", by: "Census Bureau", url: "https://www.census.gov", through, ...more });
  const facts = [
    fact("opening", `${name} spent $600 for each resident on police ${day}. That is more than in 9 of 10 U.S. cities of similar size.`, "$600", "for each resident", { rule: "police" }),
    fact("spending", `${day.replace("in", "In")}, ${name} spent $100 million, or ${usd(1e8 / PEOPLE)} for each resident.${beside}`, usd(1e8 / PEOPLE), `for each resident, ${day}`),
    fact("police", `${day.replace("in", "In")}, ${name} spent $24 million on police, or $600 for each resident.${beside}`, "$600", `for each resident on police, ${day}`, { bars: [{ id, name, value: 600 }] }),
    fact("biggest", "The largest share of that spending, 40%, went to water and sewers: $40 million. Next came police, with $24 million.", "40%", "of spending went to water and sewers"),
  ];
  us.prepare("INSERT INTO facts VALUES(?,?)").run(pk, JSON.stringify(
      kind === "district"
        ? [fact("opening", `${name} is one of 11 special districts in Presidio County. It spent $100 million ${day}.`, "one of 11", "special districts", { rule: "where" })]
        : facts,
    ));
}
const prepare = (db, sql, args = []) => {
  const all = async () => ({ results: db.prepare(sql).all(...args) });
  return { bind: (...a) => prepare(db, sql, a), all, first: async () => (await all()).results[0] ?? null };
};
const adapt = (db) => ({ prepare: (sql) => prepare(db, sql), batch: (list) => Promise.all(list.map((s) => s.all())) });
// Michigan's own list has another total for Allegan and Benton Harbor, and another number for Flint's police.
const mi = new DatabaseSync(":memory:");
mi.exec(`CREATE TABLE sources(id TEXT,publisher TEXT,title TEXT,url TEXT); CREATE TABLE measures(id TEXT,unit TEXT);
  CREATE TABLE figures(government_id TEXT,measure_id TEXT,category TEXT,period_type TEXT,period TEXT,value REAL,status TEXT,data_through TEXT);
  CREATE TABLE notes(government_id TEXT,measure_id TEXT,category TEXT,period TEXT,kind TEXT,note TEXT);
  INSERT INTO sources VALUES('mi/spending','Michigan Department of Treasury','Local money','https://www.michigan.gov/treasury');
  INSERT INTO measures VALUES('mi/spending/spending','usd'),('mi/spending/police','usd');
  INSERT INTO figures VALUES('mi/allegan','mi/spending/spending','','fiscal_year','FY2025',64000000,'final','2025-06-30'),
    ('mi/allegan','mi/spending/spending','Money moved out to other accounts, and other financing uses','fiscal_year','FY2025',4000000,'final','2025-06-30'),
    ('mi/albion','mi/spending/spending','','fiscal_year','FY2025',22000000,'final','2025-12-31'),
    ('mi/flint','mi/spending/police','','fiscal_year','FY2025',40000000,'final','2025-06-30')`);
const env = { DB_us: adapt(us), DB_mi: adapt(mi), lost: async () => new Set() };
const ask = async (id, topic, aspect = "level") => tell(await open(env, id), topicOf.get(topic), aspect);
const card = (id) => ({ id, name: places[id][0], kind: places[id][1], state: id.slice(0, 2), county: "", population: PEOPLE, website: "", squares: {}, sources: [], leads: [], lit: 0 });
const page = (id) => view({ all: async (sql, ...values) => us.prepare(sql).all(...values) }, id, NOWHERE, card(id));

test("a number that nobody has checked is told as about, with how often that count is off, in the answer itself", async () => {
  const a = await ask("tx/dallas", "spending");
  assert.equal(
    a.say,
    "**About $100 million**, or $2,500 for each resident, in the year ending September 2023, by the Census Bureau’s count. Where somebody checked, that count was off by a quarter or more for about 1 city in 4.",
  );
  assert.deepEqual([a.unchecked, a.big, a.tells], [true, undefined, undefined]);
  const parks = await ask("tx/dallas", "parks");
  assert.match(parks.say, /^\*\*About \$130\*\* for each resident, or \$5 million, .* that count was off by a quarter or more for about 1 city in 9\.$/);
  const most = await ask("tx/dallas", "biggest");
  assert.equal(most.word, "Probably water and sewers.");
  assert.match(most.say, /^\*\*About 40%\*\* of its money, .* Where somebody checked, that count named the wrong one for about 1 city in 13\.$/);
  // Police keep their digits, because that line is right more often. The caution stands in the same sentence, so whoever takes over
  // the answer alone has it, too. No picture has it all the same.
  const police = await ask("tx/dallas", "police");
  assert.equal(police.say, "**$600** for each resident, or $24 million, in the year ending September 2023. Where somebody checked, the Census Bureau’s count was off by a quarter or more for about 1 city in 13.");
  assert.deepEqual([police.unchecked, police.big], [true, undefined]);
});

// Verdigris Township in Kansas: $2,000 for 276 people is $7.246. Its page has $7.25 and made "about $7.30" of it, and the answer said $7.20.
test("two digits are made from what the page prints, whole dollars or cents, so that page and answer say the same", () => {
  assert.deepEqual([1_449.6, 7.246, 7.25, 9.996, 0.044].map(rough), ["$1,500", "$7.30", "$7.30", "$10", "$0.04"]);
});

test("a confirmed number is told as before, and a state's is always confirmed", async () => {
  const a = await ask("mi/allen-park", "spending");
  assert.equal(a.say, "**$100 million** in the year ending June 2022.");
  assert.equal(a.big, "$100 million");
  assert.equal((await ask("mi/allen-park", "biggest")).word, "Water and sewers.");
  assert.equal((await ask("tx", "spending")).say, "**$100 million** in the year ending August 2023.");
});

test("where another count disagrees, ours goes: the state's own number stands there, or the audit's, or that we can't say", async () => {
  const total = await ask("mi/allegan", "spending");
  assert.equal(total.say, "**$1,500** for each resident, or $60 million, in the year ending June 2025, by the state’s own count.");
  assert.match(total.line, /the one of the Michigan Department of Treasury\.$/);
  assert.equal(total.is.measure_id, "mi/spending/spending");
  // The reply holds the state's own $64,000,000, too. Two totals for one year need a word on why, and no single figure is ours.
  assert.equal(total.is.worked_out, "The state’s file has $64,000,000 in all. The answer leaves out $4,000,000 of money moved to other accounts.");
  assert.equal(lookUp(total.is), undefined);
  // Michigan's file doesn't count people, so nobody is sent to divide by them there.
  const flint = await ask("mi/flint", "police");
  assert.equal(flint.is.per, "resident");
  assert.deepEqual(lookUp(flint.is).arguments, { government_id: "mi/flint", measure_id: "mi/spending/police", category: "", period_type: "fiscal_year", period: "FY2025" });
  assert.equal(lookUp((await ask("mi/allen-park", "parks")).is).arguments.per, "resident");
  // "What does Albion spend the most on?" got everything it spent, by the state's count. That answers another question.
  assert.match((await ask("mi/albion", "spending")).say, /by the state’s own count\.$/);
  const albion = await ask("mi/albion", "biggest");
  assert.equal(albion.say, "We can’t say. The Census Bureau’s count and the state’s own list don’t agree.");
  assert.equal(albion.is.value, undefined);
  assert.match((await ask("mi/flint", "police")).say, /^\*\*\$1,000\*\* for each resident, or \$40 million, .* by the state’s own count\.$/);
  const parks = await ask("ut/centerville", "parks");
  assert.equal(parks.say, "**$93** for each resident, or $1.5 million, in the year ending June 2022, by the city’s own audit.");
  assert.match(parks.source.url, /centerville-fy22-audit/);
  for (const a of [await ask("mi/benton-harbor", "spending"), await ask("mi/benton-harbor", "biggest")]) {
    assert.equal(a.say, "We can’t say. The Census Bureau’s count and the state’s own list don’t agree.");
    assert.doesNotMatch(JSON.stringify(a), /\$100 million|40%/);
  }
  // Both counts have the same part in front, and neither its amount nor the total is right.
  const part = await ask("mi/allegan", "biggest");
  assert.deepEqual([part.word, part.say], ["Water and sewers.", "The state’s own list says so, too. It has another amount, so we can’t say how much."]);
  assert.doesNotMatch(JSON.stringify(part), /\d%|\$/, "and nobody can say what comes next");
});

test("on a page an unchecked number opens nothing, stands on no picture and beside nobody, and its row says how sure it is", async () => {
  const v = await page("tx/dallas");
  assert.deepEqual(numbers(v.card, v.facts), []);
  assert.ok(!v.facts.some((f) => f.id === "opening" || f.bars), "9 of 10 cities are as unchecked as this one");
  const seen = [slots(v, NOWHERE).headline, slots(v, NOWHERE).description, ...Object.values(pictured(v)).map(String)].join(" ");
  assert.doesNotMatch(seen, /\$600|\$2,500|\$100 million|40/);
  const all = rows(v);
  assert.equal(all.find((r) => r.id === "spending").answer, "About $100 million, or **$2,500** for each resident, in the year ending September 2023, by the Census Bureau’s count. Where somebody checked, that count was off by a quarter or more for about 1 city in 4.");
  assert.match(all.find((r) => r.id === "biggest").answer, /^Probably water and sewers: \*\*about 40%\*\*/);
  assert.ok(all.every((r) => r.doubt));
  assert.equal(firstOf(all, 3).length, 3, "a page with nothing better still shows them");
  const [first] = (await page("tx/districts/marfa-water")).facts;
  assert.equal(first.say, "Marfa Water District is one of 11 special districts in Presidio County.");
  // Confirmed: shown, and still beside nobody.
  const known = await page("mi/allen-park");
  assert.deepEqual(numbers(known.card, known.facts).map((n) => [n.id, n.other]).sort(), [["biggest", undefined], ["police", undefined], ["spending", undefined]]);
  assert.doesNotMatch(JSON.stringify(known.facts), /middle among|similar size/);
});

test("no list and no comparison has a place's spending, and the states still stand beside each other", () => {
  for (const id of ["spending", "police", "fire", "jails", "roads", "parks", "libraries", "water", "housing", "health"])
    for (const kind of ["city", "town", "county"]) assert.ok(unsure(id, kind), `${id} ${kind}`);
  assert.equal(unsure("spending", "state"), undefined);
  assert.equal(unsure("tax-bill", "city"), undefined);
  assert.ok(unsureLine("us/spending-governments/spending", "Transit", "city"));
  assert.equal(unsureLine("us/spending-governments/spending", "", "state"), undefined);
});

test("a change smaller than the count's own mistakes is no change", async () => {
  const pk = us.prepare("SELECT pk FROM places WHERE id='tx/dallas'").get().pk;
  us.exec("INSERT OR IGNORE INTO editions(status,through) VALUES('final','2021-09-30')");
  us.prepare("INSERT INTO observations SELECT ?,1,1,p.pk,e.pk,90e6 FROM periods p,editions e WHERE p.period='FY2022' AND e.through='2021-09-30'").run(pk);
  const a = await ask("tx/dallas", "spending", "change");
  assert.match(a.say, /^We can’t say\. It was about \$90 million in the year ending September 2021 and about \$100 million in the year ending September 2023/);
  assert.equal(a.word, undefined);
});

test("a check of one year says nothing about another, and two digits are all that a rough number has", () => {
  assert.equal(trust({ id: "mi/allen-park", kind: "city" }, "spending", "FY2022"), "confirmed");
  assert.equal(trust({ id: "mi/allen-park", kind: "city" }, "spending", "FY2024"), "unchecked");
  assert.deepEqual([2412, 345, 87.3, 454e6, 1.94e9, 0].map(rough), ["$2,400", "$350", "$87", "$450 million", "$1.9 billion", "$0"]);
  assert.match(caution("town", "roads"), /right for nearly all towns/);
  // Fire by the newer table: 18 of 1,911 towns, and 23 of 1,132 cities.
  assert.match(caution("town", "fire"), /right for nearly all towns/);
  assert.match(caution("city", "fire"), /about 1 city in 49/);
});

test("which part is the largest, how much it is, the total and every row are decided one by one", async () => {
  // Both counts have water in front, and one has twice as much for it.
  const a = await ask("mi/adrian", "biggest");
  assert.equal(a.word, "Water and sewers.");
  assert.equal(a.say, "The state’s own list says so, too. It has another amount, so we can’t say how much.");
  assert.equal(a.draw, undefined, "without the largest one, the next would look like it");
  assert.doesNotMatch(JSON.stringify(a), /\$40|40%/);
  // Its page and the picture somebody shares don't open with it either.
  const v = await page("mi/adrian");
  assert.doesNotMatch([slots(v, NOWHERE).headline, ...Object.values(pictured(v)).map(String)].join(" "), /\$40 million|40 cents/);
  // Confirmed in front, and a row that nobody has checked is only about right.
  const b = await ask("mi/allen-park", "biggest");
  assert.deepEqual(b.draw.rows.slice(0, 3).map((r) => [r.name, r.says]), [["Water and sewers", "$40 million"], ["Police", "$24 million"], ["Other costs", "about $10 million"]]);
  assert.ok(b.draw.rows.some((r) => /^about/.test(r.says)) && b.draw.what.endsWith("Nobody has checked the amounts with “about”"));
  assert.ok(!b.draw.rows.some((r) => r.name === "Running the offices"), "a contradicted row isn't drawn");
  assert.match(b.line, /The number for running the offices isn’t in this list/);
});

test("a number carries its state, and there is no way to print it without", () => {
  const n = (trust, item = "roads") => new Amount(12_345_678, trust, "city", item);
  assert.deepEqual([n("confirmed").exact, n("unchecked").exact, n("contradicted").exact], [12_345_678, undefined, undefined]);
  assert.deepEqual([n("confirmed").says, n("unchecked").says, n("contradicted").says], ["$12.3 million", "about $12 million", undefined]);
  assert.match(n("unchecked").tell((x) => `It spent ${x}.`), /^It spent about \$12 million\. Where somebody checked, the Census Bureau’s count/);
  assert.equal(n("contradicted").tell((x) => x), undefined);
  // For a program and for a string, the digits stay inside.
  for (const t of ["unchecked", "contradicted"]) assert.doesNotMatch(JSON.stringify(n(t)) + Object.values(n(t)).join() + String(n(t)), /12,?345|12\.3/);
  assert.equal(JSON.parse(JSON.stringify(n("unchecked"))).about, 12_000_000);
  // What is made of two numbers is as good as the worse of them.
  assert.equal(weaker("confirmed", "unchecked", "contradicted"), "contradicted");
  assert.equal(n("confirmed").of(n("unchecked")).trust, "unchecked");
  assert.equal(n("confirmed").since(n("contradicted")), undefined);
  assert.equal(n("confirmed").since(n("unchecked")).trust, "unchecked");
  // The amount of the largest line was checked by itself, whoever asks for it.
  assert.equal(amountOf(1e7, { id: "mi/adrian", kind: "city" }, "Water and sewer", "FY2022").trust, "contradicted");
  assert.equal(amountOf(1e7, { id: "mi/adrian", kind: "city" }, "Water and sewer", "FY2024").trust, "unchecked");
});

test("a change has no direction when one of its years is contradicted", async () => {
  const pk = us.prepare("SELECT pk FROM places WHERE id='mi/allegan'").get().pk;
  us.exec("INSERT OR IGNORE INTO editions(status,through) VALUES('final','2024-06-30'); INSERT OR IGNORE INTO periods(period,period_type) VALUES('FY2024','fiscal_year')");
  us.prepare("INSERT INTO observations SELECT ?,1,1,p.pk,e.pk,25e6 FROM periods p,editions e WHERE p.period='FY2024' AND e.through='2024-06-30'").run(pk);
  const a = await ask("mi/allegan", "spending", "change");
  assert.equal(a.say, "We can’t say. For 2022, the Census Bureau’s count and the state’s own list don’t agree.");
  assert.doesNotMatch(JSON.stringify(a), /\d%|\$\d/);
});

test("whoever asks for one exact number gets its state with it, and an error names years and no amounts", async () => {
  const M = "us/spending-governments/spending", get = (id, period, more = {}) => figure(env, { government_id: id, measure_id: M, category: "", period, ...more });
  us.exec("ALTER TABLE measures ADD COLUMN label TEXT DEFAULT ''; ALTER TABLE measures ADD COLUMN record TEXT DEFAULT ''; ALTER TABLE measures ADD COLUMN basis TEXT DEFAULT ''; ALTER TABLE measures ADD COLUMN definition TEXT DEFAULT ''; ALTER TABLE measures ADD COLUMN same_as TEXT DEFAULT ''; ALTER TABLE measures ADD COLUMN source INTEGER DEFAULT 1; ALTER TABLE sources ADD COLUMN pk INTEGER DEFAULT 1; ALTER TABLE sources ADD COLUMN retrieved TEXT DEFAULT ''; ALTER TABLE sources ADD COLUMN covers TEXT DEFAULT ''; ALTER TABLE sources ADD COLUMN leaves_out TEXT DEFAULT ''");
  const about = await get("tx/dallas", "FY2024");
  assert.deepEqual([about.value, about.about], [undefined, 100_000_000]);
  assert.match(about.warning, /^Nobody has checked this number\./);
  assert.equal((await get("mi/allen-park", "FY2022")).value, 100_000_000);
  const none = await get("mi/benton-harbor", "FY2024");
  assert.deepEqual([none.value, none.about], [undefined, undefined]);
  assert.match(none.warning, /don’t agree/);
  // Washington's file has the national count, too, and a row of somebody's own query has no room for a caution.
  assert.match(notInRows(["wa/taxes-property/assessed_value", M]), /Use get_figures/);
  assert.equal(notInRows(["wa/spending-cities-and-counties/sao_spending", "us/spending-governments/debt"]), undefined);
  await assert.rejects(get("tx/dallas", "FY2019"), (e) => /We have FY20/.test(e.message) && !/\d{6}|value/.test(e.message));
});

test("an amount below zero is no answer, and says what it can be", async () => {
  const pk = us.prepare("SELECT pk FROM places WHERE id='tx/dallas'").get().pk;
  us.exec("INSERT OR IGNORE INTO categories(category) VALUES('Libraries')");
  us.prepare("INSERT INTO observations SELECT ?,1,c.pk,p.pk,e.pk,-3000 FROM categories c,periods p,editions e WHERE c.category='Libraries' AND p.period='FY2024' AND e.through='2023-09-30'").run(pk);
  for (const as of ["level", "change"]) {
    const a = await ask("tx/dallas", "libraries", as);
    assert.match(a.say, /^We can’t say\. The count in the year ending September 2023 is below zero\.$/);
    assert.doesNotMatch(JSON.stringify(a), /\\$-|-\\$/);
  }
});

test("the year before a number has its own word, and a zero stays a zero", async () => {
  const add = (id, category, period, through, value) => {
    us.prepare("INSERT OR IGNORE INTO categories(category) VALUES(?)").run(category);
    us.prepare("INSERT OR IGNORE INTO editions(status,through) VALUES('final',?)").run(through);
    us.prepare("INSERT INTO observations SELECT (SELECT pk FROM places WHERE id=?),1,c.pk,p.pk,e.pk,? FROM categories c,periods p,editions e WHERE c.category=? AND p.period=? AND e.through=?").run(id, value, category, period, through);
  };
  const get = (id, period, category = "") => figure(env, { government_id: id, measure_id: "us/spending-governments/spending", category, period });
  add("mi/allen-park", "", "FY2024", "2024-06-30", 110_123_000);
  add("tx/dallas", "Jails", "FY2022", "2021-09-30", 91_234_000);
  add("tx/dallas", "Jails", "FY2024", "2023-09-30", 0);
  const sure = await get("mi/allen-park", "FY2024"), wrong = await get("mi/allegan", "FY2024"), unchecked = await get("tx/dallas", "FY2024", "Jails");
  assert.deepEqual([sure.previous, sure.previous_period], [100_000_000, "FY2022"], "somebody confirmed that year");
  assert.equal("previous" in wrong, false, "another count disagrees about that year");
  assert.equal(unchecked.previous.about, 91_000_000);
  assert.match(unchecked.previous.careful, /^Nobody has checked this number/);
  assert.doesNotMatch(JSON.stringify([wrong, unchecked]), /100000000[^,}]|91234000/);
  assert.equal(unchecked.about, 0);
  assert.equal(amountOf(0, { id: "tx/dallas", kind: "city" }, "Jails", "FY2024").bar.value, 0);
});

test("how often fire is off is said once, in the newer count", () => {
  const { measures } = JSON.parse(readFileSync(new URL("../../places/us/spending-governments/source.json", import.meta.url)));
  assert.match(measures.spending.definition, /fire protection is off/, "the record has no such note any more, so defined() can go");
  assert.doesNotMatch(defined(measures.spending.definition), /fire protection|1 city in 10/);
  assert.match(defined(measures.spending.definition), /don't compare 2017 with later years\.$/);
});

test("no story draws or prints what one place spent", () => {
  const row = (more) => ({ name: "Port of Othello", say: "", bars: [{ name: "Port of Othello", value: 1_340_000 }], beside: "x", ...more });
  const districts = lineOf("us/special-districts-where-i-live", row({ say: "**{place}** has 34 special districts. Together they spent $1.4 million in one budget year." }));
  assert.deepEqual([districts.say, districts.bars, districts.beside], ["**{place}** has 34 special districts.", undefined, undefined]);
  const story = unsettled({ slug: "us/special-districts-where-i-live", places: { counties: { rows: [row()], chart: { kind: "bars", title: "t" } } } });
  assert.equal(story.places.counties.chart.kind, undefined);
  const owes = lineOf("us/what-my-city-owes", { name: "Wasilla", say: "{place} listed no debt in the 2022 count. But it paid **$8,000** in interest that year, so it probably owed something. We can't tell you yet how much." });
  assert.equal(owes.say, "{place} listed no debt in the 2022 count. But it paid interest that year, so it probably owed something. We can't tell you yet how much.");
  // An amount from a city's own audit isn't the Census Bureau's, and stays.
  const audit = "{place} owed **$1.2 billion**, by its own audit for 2021.";
  assert.equal(lineOf("us/what-my-city-owes", { name: "x", say: audit }).say, audit);
});

const list = JSON.parse(readFileSync(new URL("../../registry/spending-checked.json", import.meta.url)));
/** A total with what it is for each of so many residents, as an answer says both. */
const both = (value, who, people) => ((a) => a.tell((all, one) => `${all}, or ${one} for each resident, by the count.`, a.each(people)))(amountOf(value, who, "", "FY2022"));

test("from twice the middle on, an amount for each resident says how far out it is and how often such a number is off", () => {
  // The middle city of Utah between 2,500 and 10,000 people, by the list.
  const middle = list.far.middles["ut city"][3], who = { id: "ut/beaver", kind: "city", population: 4000 }, told = (times) => both(times * middle * 4000, who, 4000);
  assert.match(told(1.9), /Where somebody checked, that count was off by a quarter or more for about 1 city in 4\.$/);
  assert.match(told(2.1), /by the count\. For each resident that is at least twice as much as in the middle city of its size in the state\. Where somebody checked, about 1 in 3 such numbers was off by a quarter or more\.$/);
  assert.match(told(12), /For each resident that is at least 10 times as much as in the middle/);
  // A town in Massachusetts runs its schools, and a township in Kansas leaves nearly everything to the county. So each is held against
  // the ones of its own state.
  const town = (id) => amountOf(4500 * 5000, { id, kind: "town", population: 5000 }, "", "FY2022").each(5000).far.times;
  assert.ok(town("ma/x") < 1.5 && town("ks/x") > 20);
  // The largest group has no upper end, so nobody there is "of its size".
  assert.equal(middleOf({ id: "ca/san-francisco", kind: "city", population: 830_000 }).among, "one of the state’s cities with 50,000 people or more");
  assert.equal(middleOf({ id: "ut/x", kind: "city", population: undefined }), undefined);
  assert.equal(middleOf({ id: "ut/x", kind: "district", population: 100 }), undefined);
  assert.equal(caution("city", "police", { times: 50, among: "city" }), caution("city", "police"));
});

test("the distance is that of the amount that stands there, by the people it was divided by, and a total has none", async () => {
  // Greene, New York, had 1,479 people in the year of its spending and has 1,424 today. Only by today's it would be twice the middle.
  const greene = { id: "ny/greene", kind: "city", population: 1424 }, middle = list.far.middles["ny city"][2];
  assert.ok(4_198_000 / 1479 < 2 * middle && 4_198_000 / 1424 > 2 * middle, "the case still holds");
  assert.doesNotMatch(both(4_198_000, greene, 1479), /twice/);
  assert.match(both(4_198_000, greene, 1424), /at least twice/);
  // The engine printed whole dollars, and the page and the answer may not differ by a cent.
  const total = amountOf(4_198_000, greene, "", "FY2022");
  assert.equal(total.each(1479).far.times, total.printed(2838).far.times);
  assert.equal(total.far, undefined);
  assert.doesNotMatch(total.tell((all) => `${all}.`), /middle/);
  assert.doesNotMatch(JSON.stringify(total), /middle/);
  assert.equal(amountOf(1e9, greene, "Police", "FY2022").each(1479).far, undefined, "a part has its own share");
  assert.equal(total.each(1479).worth(1.3).far, undefined, "the middle one isn't in the dollars of another year");
  // A program gets the same: the distance only with per, and the ordinary caution without it.
  const row = { value: 41_000_000 }, who = { id: "ut/beaver", kind: "city", population: 3708 }, key = { measure_id: "us/spending-governments/spending", category: "", period: "FY2022" };
  assert.match(toldTo(row, who, key).careful, /^Nobody has checked this number\. Where somebody checked, the Census Bureau’s count was off .* 1 city in 4\./);
  assert.match(toldTo(row, who, key, 3708).careful, /For each resident that is at least twice as much/);
  assert.equal(toldTo(row, who, key, 3708).about, 11_000);
});

test("a share from few checks is told as it was counted", () => {
  const { city, town, county } = list.far.off, far = { times: 3, among: "county of its size in the state" };
  assert.ok(city[1] >= 100 && town[1] >= 100 && county[1] < 100);
  assert.match(caution("city", "spending", far), new RegExp(`about 1 in ${Math.round(city[1] / city[0])} such numbers was off`));
  assert.match(caution("town", "spending", far), new RegExp(`about 1 in ${Math.round(town[1] / town[0])} such numbers was off`));
  assert.equal(caution("county", "spending", far), `For each resident that is at least twice as much as in the middle county of its size in the state. Of ${county[1]} county totals this high that somebody checked, ${county[0]} were off by a quarter or more.`);
});

test("from ten times the middle on, the part that makes it so large is named, and only when it is half of all", () => {
  const who = { id: "ut/beaver", kind: "city", population: 3708 }, through = "2022-06-30", period = "FY2022";
  const line = (category, value) => ({ category, value, period, through });
  const fact = { id: "spending", say: "In the year ending June 2022, Beaver spent $411 million, or $110,830 for each resident.", short: "$110,830", label: "for each resident, in the year ending June 2022", through };
  const say = (lines) => settled([fact], lines, who)[0].say;
  assert.match(say([line("", 410_958_000), line("Health and hospitals", 400_734_000), line("Electricity and gas", 4_400_000)]), /^About \$410 million, or \$110,000 for each resident, .* about 1 in 3 such numbers was off by a quarter or more\. The Census Bureau’s file puts about 98% of its spending under health and hospitals\.$/);
  assert.doesNotMatch(say([line("", 410_958_000), line("Health and hospitals", 150_000_000), line("Schools", 140_000_000)]), /of its spending under/);
  assert.match(say([line("", 410_958_000), line("Other services", 300_000_000), line("Schools", 90_000_000)]), /puts about 73% of its spending under “other costs”, such as trash/);
  // Whoever prints only the number, such as the list by address, takes the caution from its own field, wherever it stands in the sentence.
  const [far] = settled([fact], [line("", 410_958_000), line("Health and hospitals", 400_734_000)], who);
  assert.match(far.careful, /^For each resident that is at least 10 times as much .* about 1 in 3 such numbers in the Census Bureau’s count was off by a quarter or more\.$/);
});
