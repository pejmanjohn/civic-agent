// "How many students" means children. Washington also keeps an average over the school year, where two half-time students are one,
// and an answer may never call that the students in fall.
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { open } from "../src/book.ts";
import { topicOf } from "../src/asks.ts";
import { tell } from "../src/straight.ts";

const adapt = (db) => {
  const prepare = (sql, args = []) => {
    const all = async () => ({ results: db.prepare(sql).all(...args) });
    return { bind: (...a) => prepare(sql, a), all, first: async () => (await all()).results[0] ?? null };
  };
  return { prepare, batch: (list) => Promise.all(list.map((s) => s.all())) };
};
const us = new DatabaseSync(":memory:");
us.exec(`CREATE TABLE places(pk INTEGER PRIMARY KEY,id TEXT,name TEXT,kind TEXT,state TEXT,county TEXT DEFAULT '',website TEXT DEFAULT '',function TEXT DEFAULT '',population INTEGER,active INTEGER DEFAULT 1);
  CREATE TABLE measures(pk INTEGER PRIMARY KEY,id TEXT,unit TEXT); CREATE TABLE categories(pk INTEGER PRIMARY KEY,category TEXT);
  CREATE TABLE periods(pk INTEGER PRIMARY KEY,period TEXT,period_type TEXT); CREATE TABLE editions(pk INTEGER PRIMARY KEY,status TEXT,through TEXT);
  CREATE TABLE observations(place INTEGER,measure INTEGER,category INTEGER,period INTEGER,edition INTEGER,value REAL);
  CREATE TABLE notes(place INTEGER,measure INTEGER,category TEXT,period TEXT,kind TEXT,note TEXT);
  CREATE TABLE facts(place INTEGER,json TEXT); CREATE TABLE sources(id TEXT,publisher TEXT,title TEXT,url TEXT);
  INSERT INTO sources VALUES('us/services-schools','National Center for Education Statistics','Schools','https://nces.ed.gov');
  INSERT INTO measures VALUES(1,'us/services-schools/students','students'),(2,'us/services-schools/schools','count');
  INSERT INTO categories VALUES(0,''); INSERT INTO periods VALUES(1,'2015-16','school_year'),(2,'2020-21','school_year'),(3,'2025-26','school_year');
  INSERT INTO editions VALUES(1,'final','2016-06-30'),(2,'final','2021-06-30'),(3,'final','2026-06-30');
  INSERT INTO places(pk,id,name,kind,state,population) VALUES(1,'us','United States','country','us',340000000),(2,'wa','Washington','state','wa',8000000),
    (3,'wa/schools/seattle','Seattle Public Schools','school','wa',750000),(4,'wa/schools/chief-leschi','Chief Leschi Schools','school','wa',NULL);
  INSERT INTO observations VALUES(3,1,0,1,1,53317),(3,1,0,2,2,53973),(3,1,0,3,3,50793),(3,2,0,3,3,108)`);
const wa = new DatabaseSync(":memory:");
wa.exec(`CREATE TABLE sources(id TEXT,publisher TEXT,title TEXT,url TEXT); CREATE TABLE measures(id TEXT,unit TEXT);
  CREATE TABLE figures(government_id TEXT,measure_id TEXT,category TEXT,period_type TEXT,period TEXT,value REAL,status TEXT,data_through TEXT);
  CREATE TABLE notes(government_id TEXT,measure_id TEXT,category TEXT,period TEXT,kind TEXT,note TEXT);
  INSERT INTO sources VALUES('wa/spending-schools','OSPI','School money','https://ospi.k12.wa.us');
  INSERT INTO measures VALUES('wa/spending-schools/school_enrollment_k12','students')`);
for (const [id, period, value, status] of [
  ["wa/schools/seattle", "2015-16", 50333.9, "final"],
  ["wa/schools/seattle", "2022-23", 49346.93, "final"],
  ["wa/schools/seattle", "2025-26", 48092.42, "final"],
  ["wa/schools/seattle", "2026-27", 47773.63, "partial"],
  ["wa/schools/chief-leschi", "2018-19", 597.6, "final"],
  ["wa/schools/chief-leschi", "2025-26", 652.44, "final"],
])
  wa.prepare("INSERT INTO figures VALUES(?,'wa/spending-schools/school_enrollment_k12','','school_year',?,?,?,'')").run(id, period, value, status);
const env = { DB_us: adapt(us), DB_wa: adapt(wa), lost: async () => new Set() };
const ask = async (id, aspect = "level", year) =>
  tell(await open(env, id, "", year && { said: year, year }), topicOf.get("students"), aspect);

test("a district in Washington has as many students as there were children in fall", async () => {
  const a = await ask("wa/schools/seattle");
  assert.equal(a.say, "**50,793** in fall 2025, in 108 public schools.");
  assert.equal(a.line, "4.7% fewer students in fall 2025 than in 2015.");
  assert.equal(a.is.measure_id, "us/services-schools/students");
  const over = await ask("wa/schools/seattle", "change");
  assert.equal(over.line, "50,793 students, and 53,317 then.");
});

test("a year that only the state has is told as the average it is, and never as students in fall", async () => {
  const a = await ask("wa/schools/seattle", "level", "2022");
  assert.equal(a.instead, undefined);
  assert.equal(a.say, "The equivalent of **49,347** full-time students, in the 2022-23 school year.");
  assert.match(a.line, /^That is Washington’s average for the school year, and two half-time students count as one\./);
  assert.match(a.is.covers, /full-time students, on average/);
  // A year that nobody has gives the newest count of children.
  const none = await ask("wa/schools/seattle", "level", "1999");
  assert.match(none.instead, /We don’t have 1999\./);
  assert.match(none.say, /^\*\*50,793\*\* in fall 2025/);
});

test("a school that the national count leaves out has the state's average, also over time", async () => {
  for (const aspect of ["level", "change"]) {
    const a = await ask("wa/schools/chief-leschi", aspect);
    assert.match(a.say, /full-time students/);
    assert.match(a.line, /two half-time students count as one/);
    assert.doesNotMatch(a.say + a.line, /in fall/);
  }
  assert.match((await ask("wa/schools/chief-leschi", "change")).say, /^\*\*9\.2%\*\* more full-time students in the 2025-26 school year than in 2018-19\.$/);
});
