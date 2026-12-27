/* Four ways in which a true number says something that isn't so: a county's few schools told by the name of a measure, a number that we marked as a likely mistake, the "state government"
   of a place that is no state, and a question that is offered as if it had an answer. */
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { answerAt, answerTo } from "../src/answer.ts";
import { topicOf } from "../src/asks.ts";
import { open } from "../src/book.ts";
import { findData } from "../src/find.ts";
import { figure } from "../src/national.ts";
import { rank } from "../src/rank.ts";
import { tell } from "../src/straight.ts";
import { holds } from "../../site/src/country/holds.ts";
import { databases } from "./d1.mjs";

const env = databases(process.env.MCP_LOCAL_STATE, ".local/assets");
const adapt = (db) => {
  const prepare = (sql, args = []) => {
    const all = async () => ({ results: db.prepare(sql).all(...args) });
    return { bind: (...a) => prepare(sql, a), all, first: async (c) => { const row = (await all()).results[0] ?? null; return c && row ? row[c] : row; } };
  };
  return { prepare, batch: (list) => Promise.all(list.map((s) => s.all())) };
};

// test/fixture.py gives Autauga County, Alabama 150 students of its own among 61,464 people.
const few = "al/autauga-county", its = "the few schools that Autauga County runs itself";
test("a number by the name of its measure says whose schools it is about", async () => {
  const f = await figure(env, { government_id: few, measure_id: "us/services-schools/students", category: "", period: "2025-26" });
  assert.equal(f.value, 150);
  assert.equal(f.answers, `only ${its}`);
  assert.ok(f.warning.startsWith(`This is only about ${its}. School districts run most of the others.`), f.warning);
  const listed = await rank(env.DB_us, { kind: "county", measure_id: "us/services-schools/students_per_teacher", category: "", period: "2025-26", order: "bottom", limit: 5 }, { limit: async () => ({ success: true }) }, "test");
  assert.equal(listed.rows.find((r) => r.government_id === few).only_about, its);
  assert.match(listed.warnings[0], /^Autauga County runs only a few schools itself, and school districts run most of the others\. So its number isn’t about the schools of the county\./);
  // A district speaks for itself, and nothing is said of a county's other numbers.
  const people = await figure(env, { government_id: few, measure_id: "us/about-population/population", category: "", period: "2025" });
  assert.equal(people.answers, "in all");
  assert.doesNotMatch(people.warning ?? "", /few schools/);
});

const place = "ok/schools/davis", rate = "ok/results-schools/graduation";
const ok = new DatabaseSync(":memory:");
ok.exec(`CREATE TABLE sources(id TEXT,publisher TEXT,title TEXT,url TEXT,covers TEXT,leaves_out TEXT); CREATE TABLE measures(id TEXT,label TEXT,basis TEXT,unit TEXT,definition TEXT,source_id TEXT,same_as TEXT);
  CREATE TABLE figures(government_id TEXT,measure_id TEXT,category TEXT,period_type TEXT,period TEXT,value REAL,status TEXT,data_through TEXT DEFAULT '');
  CREATE TABLE notes(government_id TEXT,measure_id TEXT,category TEXT,period TEXT,kind TEXT,note TEXT); CREATE TABLE catalogue(government_id TEXT,measure_id TEXT,entries TEXT);
  CREATE TABLE entries(source_id TEXT,id TEXT,government_id TEXT,record TEXT,date TEXT,until TEXT,title TEXT,text TEXT,status TEXT,url TEXT,doc TEXT,location TEXT);
  INSERT INTO sources VALUES('ok/results-schools','The state','Results','https://example.org','','');
  INSERT INTO measures VALUES('${rate}','Graduated within four years','context','percent','','ok/results-schools',''),('ok/results-schools/math','Proficient or better in math','context','percent','','ok/results-schools',''),
    ('${rate}_no_charters','Graduated within four years, without charter schools','context','percent','','ok/results-schools','');
  INSERT INTO figures(government_id,measure_id,category,period_type,period,value,status) VALUES('${place}','${rate}','','school_year','2021-22',88.1,'final'),('${place}','${rate}','','school_year','2022-23',6.5,'final'),('ok/schools/ada','${rate}','','school_year','2022-23',90.4,'final'),('${place}','${rate}_no_charters','','school_year','2022-23',6.5,'final');
  INSERT INTO notes VALUES('${place}','${rate}','','2022-23','likely_error','The state’s file says 6.5% here and 88.1% for the class before.');
  INSERT INTO catalogue VALUES('${place}','${rate}','[["","school_year","2022-23","final"]]'),('${place}','${rate}_no_charters','[["","school_year","2022-23","final"]]'),('ok/schools/ada','${rate}','[["","school_year","2022-23","final"]]')`);
const held = { fetch: async (url) => {
  const response = await env.ASSETS.fetch(url), path = new URL(url.url ?? url).pathname;
  if (!path.startsWith("/cards/ok/")) return response;
  const cards = response.ok ? await response.json() : {};
  for (const id of [place, "ok/schools/ada"]) if (cards[id]) cards[id].squares.results = { own: "loaded", national: false, elsewhere: "" };
  return Response.json(cards);
} };
const oklahoma = { ...env, DB_ok: adapt(ok), ASSETS: held };
const asked = (q) => findData(oklahoma, q, { address: "test", ctx: { waitUntil() {} }, analysis: async () => true, failed() {} });
test("a number that is marked as a likely mistake is no answer, and an agent hears why", async () => {
  const good = await answerAt(oklahoma, "/ok/schools/ada/ask/graduation");
  assert.equal(good.say, "**90.4%** in 2022-23.");
  const bad = await answerAt(oklahoma, `/${place}/ask/graduation`);
  assert.equal(bad.kind, "missing");
  assert.doesNotMatch(JSON.stringify(bad), /6\.5/);
  const heard = await asked("graduation rate in Davis Public Schools, Oklahoma");
  assert.match(heard.summary, /6\.5% in 2022-23\. This can be a mistake in the file\. The state’s file says 6\.5% here and 88\.1% for the class before\./);
  assert.equal(heard.reported.length, 2);
  assert.ok(heard.reported.every((r) => /88\.1%/.test(r.may_be_wrong)), "also under its second name");
  const fine = await asked("graduation rate in Ada Public Schools, Oklahoma");
  assert.match(fine.summary, /90\.4% in 2022-23\.$/);
  assert.ok(!("may_be_wrong" in fine.reported[0]));
});

const us = new DatabaseSync(":memory:");
us.exec(`CREATE TABLE places(pk INTEGER PRIMARY KEY,id TEXT,name TEXT,kind TEXT,state TEXT,county TEXT DEFAULT '',website TEXT DEFAULT '',function TEXT DEFAULT '',population INTEGER,active INTEGER DEFAULT 1);
  CREATE TABLE measures(pk INTEGER PRIMARY KEY,id TEXT,unit TEXT); CREATE TABLE categories(pk INTEGER PRIMARY KEY,category TEXT); CREATE TABLE periods(pk INTEGER PRIMARY KEY,period TEXT,period_type TEXT);
  CREATE TABLE editions(pk INTEGER PRIMARY KEY,status TEXT,through TEXT); CREATE TABLE observations(place INTEGER,measure INTEGER,category INTEGER,period INTEGER,edition INTEGER,value REAL);
  CREATE TABLE notes(place INTEGER,measure INTEGER,category TEXT,period TEXT,kind TEXT,note TEXT); CREATE TABLE facts(place INTEGER,json TEXT); CREATE TABLE sources(id TEXT,publisher TEXT,title TEXT,url TEXT);
  INSERT INTO sources VALUES('us/services-government-jobs','Census Bureau','Jobs','https://www.census.gov'); INSERT INTO measures VALUES(1,'us/services-government-jobs/full_time','count');
  INSERT INTO categories VALUES(0,''); INSERT INTO periods VALUES(1,'2020-03','month'),(2,'2025-03','month'); INSERT INTO editions VALUES(1,'final','2020-03-31'),(2,'final','2025-03-31');
  INSERT INTO places(pk,id,name,kind,state,population) VALUES(1,'us','United States','country','us',340000000),(2,'dc','District of Columbia','state','dc',702250),(3,'pr','Puerto Rico','state','pr',3175130),(4,'oh','Ohio','state','oh',11900000);
  INSERT INTO observations VALUES(2,1,0,1,1,40000),(2,1,0,2,2,44000),(3,1,0,1,1,90000),(3,1,0,2,2,80000),(4,1,0,1,1,100000),(4,1,0,2,2,101000)`);
test("only a state has a state government", async () => {
  const says = async (id) => { const b = await open({ DB_us: adapt(us) }, id); return ["level", "change"].map((as) => tell(b, topicOf.get("staff"), as).question); };
  assert.deepEqual(await says("dc"), ["How many people work for the District of Columbia?", "Do more or fewer people work for the District of Columbia than before?"]);
  assert.deepEqual(await says("pr"), ["How many people work for Puerto Rico?", "Do more or fewer people work for Puerto Rico than before?"]);
  assert.deepEqual(await says("oh"), ["How many people work for Ohio’s state government?", "Do more or fewer people work for Ohio’s state government than before?"]);
});

test("whatever the box offers as an answer has one, and what we don't have says so", async () => {
  let offered = 0, lacks = 0;
  for (const place of ["or/bend", "wa/tacoma", "wa/king-county", "id/post-falls", "tx/marfa", "al/autauga-county"])
    for (const q of ["police", "crime", "property tax", "schools", "water", "roads", "fire", "budget", "parks", "vote"]) {
      const a = await answerTo({ ...env, BOX: "tap" }, { q, place, typing: true, here: true }, async () => true);
      for (const { link } of a.offers ?? []) {
        offered++;
        assert.equal((await answerAt(env, link)).kind, "answer", `${q} on /${place} offers ${link}`);
      }
      if (!a.lacks) continue;
      lacks++;
      assert.equal((await answerAt(env, a.lacks.link)).kind, "missing", `${q} on /${place} says that we lack ${a.lacks.link}`);
    }
  assert.ok(offered > 30 && lacks > 5, `${offered} and ${lacks}`);
});
test("the list that is the same for every town promises no answer", () => {
  for (const list of [holds("parks", "Toledo", "oh/toledo"), holds("parks")]) {
    assert.ok(list.length);
    assert.doesNotMatch(list[0].head, /can answer|we have/);
  }
  assert.equal(holds("police", "Toledo", "oh/toledo")[0].head, "Ask about Toledo");
  assert.equal(holds("police")[0].head, "Ask about your town");
});
