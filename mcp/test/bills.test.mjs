import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { billsRight } from "../src/bills.ts";
import { open } from "../src/book.ts";
import { factsOf } from "../../site/src/country/settled.ts";
import { slipOf, under, whose } from "../../site/src/country/receipt.ts";
import { NOWHERE, view } from "../../site/src/country/view.ts";

/* Barrington, Illinois got the tax rates and the name of Reavis Township's district, because both have the number 220. The database keeps that until the next publish. */

const registry = new URL("../../registry/", import.meta.url), read = (file) => readFileSync(new URL(file, registry), "utf8"), list = JSON.parse(read("bills-right.json"));
/** A receipt as it was published, by state. */
const paper = (id, of, say, lines, more = {}) => {
  const lead = say.indexOf(". ") + 1;
  return JSON.stringify([{ id: "receipt", record: "taxes", say, ...(of !== "state" && { lead }), label: `of every property tax dollar went to ${of === "town" ? "city hall" : lines[0]}, 2023`, receipt: { of, year: "2023", small: "An estimate for a typical home. Yours can differ.", how: "We divided it by the rates charged here in 2023.", lines: lines.map((name) => ({ name, who: name === "City halls" ? "All the cities and towns in the county" : "", cents: 20 })), ...more } }]);
};
const ID = "il/barrington", REAVIS = "Reavis Township High School District 220", RIGHT = "Barrington School District 220";
/** A town's facts as they were published: whatever the list says that was there, in facts that have the rest, too. */
function published(id) {
  return ["receipt", "tax-up"].filter((k) => Array.isArray(list[id][k])).map((k) => {
    const fact = { id: k, record: "taxes", question: "?", say: "It says something.", short: "", source: "il/taxes", kept: 1 };
    for (const [path, was] of list[id][k]) {
      let at = fact;
      path.slice(0, -1).forEach((step, i) => { at = at[step] ??= typeof path[i + 1] === "number" ? [] : {}; });
      if (was !== null) at[path.at(-1)] = was;
    }
    if (fact.receipt) fact.receipt.lines = Array.from(fact.receipt.lines, (l) => ({ name: l ? "Schools" : "Cook County", who: "", cents: 50, ...l }));
    return fact;
  });
}
const text = JSON.stringify([{ id: "opening", record: "about", say: "Barrington is a village." }, ...published(ID)]);
const schools = (facts) => facts.find((f) => f.id === "receipt").receipt.lines.find((l) => l.name === "Schools").who;

test("a town's answers about its tax bill name the district that has its land", () => {
  assert.match(text, new RegExp(REAVIS));
  const right = billsRight(ID, text), facts = JSON.parse(right);
  assert.doesNotMatch(right, /Reavis/);
  assert.equal(schools(facts), RIGHT);
  assert.deepEqual(facts[0], JSON.parse(text)[0]);
  assert.equal(facts[1].kept, 1);
  assert.equal(facts[2].rise.rates, undefined, "no rate of the wrong district is left");
  assert.equal(billsRight(ID, right), right);
});

test("what isn't the published answer any more is left alone, whole", () => {
  const newer = JSON.parse(text);
  newer[2].say = "Together, the tax rates went up 2% from the 2026 to the 2027 bills.";
  const now = JSON.parse(billsRight(ID, JSON.stringify(newer)));
  assert.deepEqual(now[2], newer[2]);
  assert.equal(schools(now), RIGHT);
  // Nothing that these look for is there.
  for (const facts of ["[]", '[{"id":"receipt"},{"id":"tax-up","rise":null}]']) assert.equal(billsRight(ID, facts), facts);
  assert.equal(billsRight("il/peoria", text), text);
});

test("the page of a town, its answers and an address all read it so", async () => {
  const us = new DatabaseSync(":memory:");
  us.exec(`CREATE TABLE places(pk INTEGER PRIMARY KEY,id TEXT,name TEXT,kind TEXT,state TEXT,county TEXT DEFAULT '',website TEXT DEFAULT '',function TEXT DEFAULT '',population INTEGER,active INTEGER DEFAULT 1);
    CREATE TABLE sources(id TEXT,publisher TEXT,title TEXT,url TEXT); CREATE TABLE measures(pk INTEGER PRIMARY KEY,id TEXT,unit TEXT); CREATE TABLE categories(pk INTEGER PRIMARY KEY,category TEXT);
    CREATE TABLE periods(pk INTEGER PRIMARY KEY,period TEXT,period_type TEXT); CREATE TABLE editions(pk INTEGER PRIMARY KEY,status TEXT,through TEXT); CREATE TABLE counties(county INTEGER,place INTEGER);
    CREATE TABLE observations(place INTEGER,measure INTEGER,category INTEGER,period INTEGER,edition INTEGER,value REAL); CREATE TABLE facts(place INTEGER,json TEXT);
    CREATE TABLE notes(place INTEGER,measure INTEGER,category TEXT,period TEXT,kind TEXT,note TEXT);
    CREATE VIEW figures AS SELECT o.place,o.measure,c.category,p.period_type,p.period,o.value,e.status,e.through,'' doc FROM observations o
      JOIN categories c ON c.pk=o.category JOIN periods p ON p.pk=o.period JOIN editions e ON e.pk=o.edition;
    INSERT INTO places(pk,id,name,kind,state,population) VALUES(1,'us','United States','country','us',340000000),(2,'il','Illinois','state','il',12000000),(3,'il/barrington','Barrington','city','il',10800)`);
  us.prepare("INSERT INTO facts VALUES(3,?)").run(text);
  const prepare = (sql, args = []) => {
    const all = async () => ({ results: us.prepare(sql).all(...args) });
    return { bind: (...a) => prepare(sql, a), all, first: async () => (await all()).results[0] ?? null };
  };
  const card = { id: ID, name: "Barrington", kind: "city", state: "il", county: "", population: 10_800, website: "", squares: {}, sources: [], leads: [], lit: 0 };
  const page = await view({ all: async (sql, ...values) => us.prepare(sql).all(...values) }, ID, NOWHERE, card);
  const book = await open({ DB_us: { prepare, batch: (some) => Promise.all(some.map((s) => s.all())) }, lost: async () => new Set() }, ID);
  const ways = { "the page": page.facts, "an answer": [book.fact("receipt"), book.fact("tax-up")], "an address and an agent": factsOf({ facts: text, spent: null, filled: null }, card) };
  for (const [way, facts] of Object.entries(ways)) {
    assert.equal(schools(facts), RIGHT, way);
    assert.doesNotMatch(JSON.stringify(facts), /Reavis/, way);
  }
});

test("each name that was put in is one of the town's own districts, and none that was taken out for its land came back", () => {
  const names = new Map(readdirSync(registry).filter((f) => /^[a-z]{2}\.csv$/.test(f)).flatMap((f) => read(f).split("\n")).map((l) => /^([a-z]{2}\/schools\/[^,]+),("[^"]*"|[^,]*)/.exec(l)).filter(Boolean).map(([, id, name]) => [id, name]));
  const main = new Map(read("main-schools.tsv").trimEnd().split("\n").map((l) => l.split("\t")).map(([town, ids, mark]) => [town, { ids: ids.split("|"), mark }]));
  const words = (s) => s.replace(/\. Some homes are in another district$/, "").replace(/\b(?:Community (?:Unit|Consolidated)|Consolidated|Independent|Unified|Public|Local|City) (?=School|District)/g, "");
  let named = 0, none = 0, gone = 0;
  for (const [id, { receipt }] of Object.entries(list)) {
    if (typeof receipt === "string") { gone++; continue; }
    for (const [path, was, now] of receipt ?? []) {
      if (path.at(-1) !== "who") continue;
      assert.notEqual(was, now, id);
      if (now === "The school districts here") { none++; continue; }
      named++;
      const { ids, mark } = main.get(id);
      assert.ok(["", "Y", "most"].includes(mark), id);
      assert.equal(words(now), ids.map((s) => words(names.get(s))).join(" and "), id);
    }
  }
  console.log(`${Object.keys(list).length} towns put right: ${named} receipts with another name or line, ${none} without a name, and ${gone} that go`);
  assert.ok(named >= 16 && none >= 10 && gone >= 50);
});

test("a receipt with another district's cents goes, and the page and the answer have the county's", async () => {
  const id = "il/bolingbrook", say = list[id].receipt;
  assert.match(say, /^Village hall got 11 cents .* Schools got 63/);
  const was = JSON.stringify([{ id: "opening", say: "x" }, { id: "receipt", say, lead: 81, receipt: { of: "town", lines: [] } }]);
  assert.deepEqual(JSON.parse(billsRight(id, was)).map((f) => f.id), ["opening"]);
  // The next publish says something else, and then it stays.
  const next = was.replace("Schools got 63", "Schools got 70");
  assert.equal(billsRight(id, next), next);
  for (const town of Object.keys(JSON.parse(read("receipts-off.json")))) assert.ok(typeof list[town]?.receipt === "string", town);
});

test("a homeowner's tax is told as theirs, with the year in which it is due", () => {
  const one = (id, text) => JSON.parse(billsRight(id, text))[0];
  const sd = one("sd/aberdeen", paper("sd/aberdeen", "town", "City hall gets about 32 cents of every dollar of property tax in Aberdeen, by the rates of 2023. Schools get 46 and Brown County gets 22.", ["Schools", "City hall"], { estimate: true }));
  assert.equal(sd.say, "City hall gets about 32 cents of every dollar of a homeowner’s property tax in Aberdeen, by the rates of 2023 for the tax due in 2024. Schools get 46 and Brown County gets 22.");
  assert.equal(sd.say.slice(sd.lead), " Schools get 46 and Brown County gets 22.");
  assert.equal(sd.label, "of a homeowner’s property tax dollar went to city hall, 2023, due in 2024");
  assert.deepEqual([sd.receipt.small, sd.receipt.due], ["An estimate if the owner lives there. Yours can differ.", "2024"]);
  assert.match(sd.receipt.how, /It is for a home the owner lives in\. The tax for 2023 is due in 2024\.$/);
  assert.equal(billsRight("sd/aberdeen", JSON.stringify([sd])), JSON.stringify([sd]), "a second time changes nothing");
  assert.equal(under({ name: "Aberdeen", state: "South Dakota", question: "", receipt: { ...sd.receipt, total: 2719 } }), "South Dakota. Estimate, 2023 taxes, due in 2024");
  // A county's and the state's are everybody's.
  for (const [id, of, where] of [["sd/brown-county", "county", "charged there"], ["sd", "state", "in South Dakota"]]) {
    const f = one(id, paper(id, of, `It got 20 cents of every dollar of property tax ${where} in 2023. Schools got 60.`, ["Schools"]));
    assert.equal(f.say, `It got 20 cents of every dollar of property tax ${where} for 2023, due in 2024. Schools got 60.`);
    assert.doesNotMatch(JSON.stringify(f), /owner/);
  }
  const mi = one("mi/addison", paper("mi/addison", "town", "Village hall gets nothing of the property tax in Addison, by the rates of 2023. Schools get 80.", ["Schools"], { how: "x. It is for a home the owner lives in. Community colleges are with the schools." }));
  assert.match(mi.say, /^Village hall gets nothing of a homeowner’s property tax in Addison, by the rates of 2023\. /);
  assert.deepEqual([mi.receipt.small, mi.receipt.due, mi.receipt.how.match(/owner lives in/g).length], ["Out of every $100 if the owner lives there. Yours can differ.", undefined, 1]);
  // Whoever lives in it, a home in Ohio pays the same.
  const oh = paper("oh/toledo", "town", "City hall got 20 cents of every dollar of property tax in Toledo in 2023. Schools got 60.", ["Schools"]);
  assert.equal(billsRight("oh/toledo", oh), oh);
});

test("Minnesota's column for cities and towns isn't called city halls, on the county's page and on that of a town in it", () => {
  const text = paper("mn/aitkin-county", "county", "Aitkin County got 56 cents of every dollar of property tax charged there in 2023. City halls got 26 and schools got 18.", ["Aitkin County", "City halls", "Schools"]);
  const [f] = JSON.parse(billsRight("mn/aitkin-county", text));
  assert.match(f.say, /\. Cities and towns got 26 and schools got 18\.$/);
  assert.deepEqual(f.receipt.lines.map((l) => l.name), ["Aitkin County", "Cities and towns", "Schools"]);
  const slip = slipOf({ card: { name: "Palisade", kind: "city" }, facts: [], stateName: "Minnesota", counties: [{ name: "Aitkin County" }], countySlips: [f] });
  assert.equal(whose(slip), "In all of Aitkin County, cities and towns got 20 cents of every dollar.");
  assert.match(under({ ...slip, asked: undefined, receipt: { ...slip.receipt, due: "2024", total: 100 } }), /2023, due in 2024$/);
});

test("a city in Illinois stands beside as many as still have a receipt", () => {
  const beside = (n) => ({ n, who: "Illinois cities and villages with 2,500 people or more", middle: 12 });
  const one = (id, n) => JSON.parse(billsRight(id, paper(id, "town", "City hall got 12 cents of every dollar of property tax in Tilton in 2025. Schools got 60.", ["Schools"], { beside: beside(n) })))[0].receipt.beside.n;
  assert.deepEqual([one("il/tilton", 434), one("il/tilton", 832), one("il/tilton", 407), one("il/tilton", 451), one("oh/toledo", 434)], [394, 798, 407, 451, 434]);
  assert.equal(434 + 832 - (394 + 798), Object.keys(JSON.parse(read("receipts-off.json"))).length);
});

test("a receipt says that some homes are in another district, wherever somebody of the town lives in one", () => {
  const who = (id, name) => JSON.parse(billsRight(id, paper(id, "town", "City hall got 20 cents of every dollar of property tax in X in 2023. Schools got 60.", ["Schools"], { lines: [{ name: "Schools", who: name, cents: 60 }] })))[0].receipt.lines[0].who;
  const SOME = ". Some homes are in another district";
  assert.equal(who("mi/lansing", "Lansing School District"), `Lansing School District${SOME}`);
  assert.equal(who("mi/lansing", `Lansing School District${SOME}`), `Lansing School District${SOME}`);
  // Two over the same homes aren't one for some, and in a town with one district there is no other.
  assert.equal(who("il/mendota", "Mendota School District 289 and Mendota Township High School District 280"), "Mendota School District 289 and Mendota Township High School District 280");
  assert.equal(who("il/peoria-heights", "The school districts here"), "The school districts here");
  assert.equal(who("vt/barre", "A state tax. Each town has its own rate"), "A state tax. Each town has its own rate");
  // Aurora's was made with the rate of a district where a quarter of its people live.
  assert.equal(typeof list["il/aurora"].receipt, "string");
});

test("California's limit of 2% a year says what isn't in it, and nothing after it moves", () => {
  const lead = "In California the basic property tax rate is 1%, and it stays there.", limit = " A home’s taxed value goes up 2% a year at most, until it has a new owner.", more = " New building adds to it, and a value that was lowered in a weak market can come back faster.";
  const then = " The typical bill in Colton went from $1,500 to $2,000 in the five years to 2024.";
  const fact = (id, note) => ({ id, record: "taxes", say: lead + note + then, rise: { lead: lead.length, note: (lead + note).length } }), told = (place, f) => JSON.parse(billsRight(place, JSON.stringify([f])))[0];
  for (const place of ["ca", "ca/colton", "ca/schools/colton-joint-unified"]) {
    const f = told(place, fact("tax-up", limit));
    assert.deepEqual([f.say.slice(0, f.rise.lead), f.say.slice(f.rise.lead, f.rise.note), f.say.slice(f.rise.note)], [lead, limit + more, then], place);
  }
  // Right already, another answer, or another state: nothing changes.
  for (const [place, f] of [["ca/colton", fact("tax-up", limit + more)], ["ca/colton", fact("receipt", limit)], ["nv/reno", fact("tax-up", limit)]]) assert.deepEqual(told(place, f), f, place);
});
