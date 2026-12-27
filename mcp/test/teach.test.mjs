// In which school districts the people of a town live. No server and no database.
import assert from "node:assert/strict";
import { test } from "node:test";
import { runByCounty, spoken, systemOf } from "../src/systems.ts";
import { everybody, listed, teaching } from "../src/teach.ts";

test("every district in which somebody lives is there, the one with the most people first", () => {
  assert.deepEqual(teaching("nc/long-view").map((d) => [d.id, d.name, d.grades]), [["nc/catawba-county", "Hickory Public Schools", "all"], ["nc/burke-county", "Burke County Schools", "all"]]);
  assert.deepEqual(teaching("az/parker").map((d) => [d.id, d.grades]), [["az/schools/parker", "all"], ["az/schools/bicentennial-union", "upper"], ["az/schools/bouse", "lower"]]);
  assert.deepEqual(teaching("wa/mercer-island"), [], "everybody there lives in the same one");
  assert.ok(teaching("nc/jacksonville").some((d) => !d.id && d.name === "Camp Lejeune Schools"), "a base's own schools have no page here");
});

test("a home that has one district for the lower grades and one for the upper is counted once", () => {
  assert.equal(everybody([{ people: 30, grades: "all" }, { people: 70, grades: "lower" }, { people: 65, grades: "upper" }]), 100);
  assert.equal(everybody([]), 0);
});

/** The names of places, as the database has them. */
const NAMES = { "nc/catawba-county": "Catawba County", "nc/burke-county": "Burke County", "nc/cabarrus-county": "Cabarrus County", "nc/rowan-county": "Rowan County", "nc/buncombe-county": "Buncombe County", "nc/orange-county": "Orange County", "nc/halifax-county": "Halifax County", "nc/iredell-county": "Iredell County", "nc/onslow-county": "Onslow County", "tn/marion-county": "Marion County", "tn/schools/richard-city-special": "Richard City Special School District", "tn/williamson-county": "Williamson County", "tn/schools/franklin-special": "Franklin Special School District" };
const db = { prepare: () => ({ bind: (ids) => ({ all: async () => ({ results: JSON.parse(ids).map((id) => ({ id, name: NAMES[id] })) }) }) }) };
const of = (id, name) => runByCounty(db, { id, name });

test("a town that several school systems share has all of them named, and none is called the only one", async () => {
  const say = async (id, name) => (await of(id, name)).say;
  assert.equal(await say("nc/long-view", "Long View"), "Most people in Long View belong to Hickory Public Schools. Some belong to Burke County Schools.");
  assert.equal(await say("nc/kannapolis", "Kannapolis"), "Most people in Kannapolis belong to Kannapolis City Schools. Some belong to Cabarrus County Schools and Rowan-Salisbury Schools.");
  // The city's own system comes first, though more people live in the county's.
  assert.equal(await say("nc/asheville", "Asheville"), "Homes in Asheville are in two school systems: Buncombe County Schools and Asheville City Schools. This is about Asheville City Schools.");
  assert.equal(await say("nc/jacksonville", "Jacksonville"), "Most people in Jacksonville belong to Onslow County Schools. Some belong to Camp Lejeune Schools.");
  assert.equal(await say("tn/south-pittsburg", "South Pittsburg"), "Most people in South Pittsburg belong to Marion County’s school system. Some belong to Richard City Special School District.");
  assert.match(await say("tn/franklin", "Franklin"), /^Homes in Franklin are in two school systems: Williamson County’s school system and Franklin Special School District, which has only the lower grades\. This is about Franklin/);
  assert.deepEqual([(await of("nc/asheville", "Asheville")).shared, (await of("nc/asheville", "Asheville")).city], [true, "Asheville City Schools"]);
});

test("a town with one system has the right one, also where its name doesn't say so", async () => {
  const one = async (id, name) => { const { id: county, city, say, shared } = await of(id, name); assert.equal(shared, undefined); return [county, city, say]; };
  assert.deepEqual(await one("nc/halifax", "Halifax"), ["nc/halifax-county", "Weldon City Schools", "The schools in Halifax are Weldon City Schools."]);
  assert.deepEqual(await one("nc/carrboro", "Carrboro"), ["nc/orange-county", "Chapel Hill-Carrboro City Schools", "The schools in Carrboro are Chapel Hill-Carrboro City Schools."]);
  assert.deepEqual(await one("nc/hillsborough", "Hillsborough"), ["nc/orange-county", "Orange County Schools", "Orange County runs the schools in Hillsborough."]);
  assert.deepEqual(await one("nc/statesville", "Statesville"), ["nc/iredell-county", "Iredell-Statesville Schools", "The schools in Statesville are Iredell-Statesville Schools."]);
  assert.equal(await of("oh/dayton", "Dayton"), undefined, "school districts run them there");
  assert.equal(await of("tn/mckenzie", "McKenzie"), undefined, "its own district has the most people");
  assert.deepEqual(listed("nc/halifax").length, 1);
});

test("a system opens under its county by its name, as people write it", () => {
  const halifax = ["Roanoke Rapids City Schools", "Halifax County School", "Weldon City Schools"];
  assert.deepEqual(["Weldon City Schools", "Halifax County Schools", "Roanoke Rapids", "*", ""].map((asked) => systemOf(halifax, asked, "nc/halifax-county")), ["Weldon City Schools", "Halifax County School", "Roanoke Rapids City Schools", "Roanoke Rapids City Schools", "Roanoke Rapids City Schools"]);
  assert.equal(systemOf(["Surry County School", "Mt Airy City Schools"], "Mount Airy City Schools", "nc/surry-county"), "Mt Airy City Schools");
  assert.equal(systemOf(["Wake County School"], "Ruth", "nc/wake-county"), "Wake County School");
  assert.deepEqual(["Burke County Board of Education", "Rowan County School", "Catawba County School"].map(spoken), ["Burke County Schools", "Rowan-Salisbury Schools", "Catawba County Schools"]);
});
