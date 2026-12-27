// From when on the numbers of a school district can be compared. No server and no database.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { test } from "node:test";
import { changedBetween, countedAnew, crosses } from "../src/counted.ts";
import { recounted } from "../src/comparability.ts";
import { alsoThere, hasOwnName, systemOf } from "../src/systems.ts";

test("California's districts are compared from the year on in which their students are counted as today", () => {
  const from = (id, measure) => countedAnew(id, measure)?.from;
  for (const m of ["students", "students_per_teacher", "teachers", "schools"]) assert.equal(from("ca/schools/meridian", `services-schools/${m}`), "2020-21", m);
  for (const m of ["current", "instruction", "federal", "state", "local"]) assert.equal(from("ca/schools/meridian", `us/spending-schools/${m}`), "2018-19", m);
  assert.equal(from("ca/schools/meridian", "results-schools/graduation"), undefined);
  assert.equal(from("ca", "services-schools/students"), undefined, "the whole state counted them all along");
  assert.equal(from("nv/schools/washoe-county", "spending-schools/current"), undefined);
});

test("a change is only one when the years stand on both sides of it", () => {
  const spent = (...years) => !!crosses("ca/schools/meridian", "spending-schools/current", years);
  assert.deepEqual([spent("2013-14", "2023-24"), spent("2018-19", "2023-24"), spent("2013-14"), spent("2013-14", "2018-19")], [true, false, false, true]);
  const two = (id, a, b) => recounted([a, b].map((period) => ({ government_id: id, measure_id: "us/spending-schools/current", period })));
  assert.match(two("ca/schools/meridian", "2013-14", "2023-24"), /Compare 2018-19 and later/);
  assert.equal(two("ca/schools/meridian", "2018-19", "2023-24"), undefined);
  assert.equal(two("or/schools/salem", "2013-14", "2023-24"), undefined);
});

test("a district that took in another one is another district since", () => {
  const changes = readFileSync(new URL("../../registry/changes.csv", import.meta.url), "utf8").trim().split("\n").slice(1).map((l) => l.split(","));
  for (const [day, what, , into] of changes) if (what === "merge" && into.includes("/schools/")) assert.equal(countedAnew(into, "services-schools/students")?.from, `${day.slice(0, 4)}-${String(Number(day.slice(0, 4)) + 1).slice(2)}`, into);
  assert.match(countedAnew("ok/schools/clayton", "services-schools/students").why, /^Albion School District 2 became part of Clayton Public Schools in July 2025\./);
});

test("a list of changes leaves out whoever was counted another way in between", () => {
  assert.equal(changedBetween("us/spending-schools/current", "2018-19", "2023-24"), "");
  assert.equal(changedBetween("us/spending-schools/current", "2013-14", "2023-24"), "p.id LIKE 'ca/%'");
  assert.match(changedBetween("us/services-schools/students", "2020-21", "2025-26"), /^p\.id IN \(.*'ok\/schools\/clayton'/);
  assert.match(changedBetween("us/services-schools/students", "2015-16", "2025-26"), /^p\.id LIKE 'ca\/%' OR p\.id IN \(/);
  assert.equal(changedBetween("us/spending-governments/spending", "FY2017", "FY2024"), "");
});

test("a town has the school system that runs its schools, and not the largest one of its county", () => {
  const of = (county, ...systems) => (town) => systemOf(systems, town, county);
  const orange = of("nc/orange-county", "Chapel Hill-Carrboro City Schools", "Orange County Schools");
  assert.deepEqual(["Chapel Hill", "Carrboro", "Hillsborough", "*", ""].map(orange), ["Chapel Hill-Carrboro City Schools", "Chapel Hill-Carrboro City Schools", "Orange County Schools", "Chapel Hill-Carrboro City Schools", "Chapel Hill-Carrboro City Schools"]);
  // Long View has Hickory's schools, and its name doesn't say so. Mountain View has no government and stands in no list.
  const catawba = of("nc/catawba-county", "Catawba County School", "Hickory Public Schools", "Newton Conover City Schools");
  assert.deepEqual(["Hickory", "Long View", "Conover", "Maiden", "Mountain View"].map(catawba), ["Hickory Public Schools", "Hickory Public Schools", "Newton Conover City Schools", "Catawba County School", "Catawba County School"]);
  assert.equal(of("nc/surry-county", "Surry County School", "Mt Airy City Schools", "Elkin City Schools")("Mount Airy"), "Mt Airy City Schools");
  assert.equal(of("nc/iredell-county", "Iredell-Statesville Schools", "Mooresville City Schools")("Troutman"), "Iredell-Statesville Schools");
  // The town of Halifax has Weldon's schools, and its county's system can still be asked for by its whole name.
  const halifax = of("nc/halifax-county", "Roanoke Rapids City Schools", "Halifax County School", "Weldon City Schools");
  assert.deepEqual(["Enfield", "Halifax", "Halifax County School"].map(halifax), ["Halifax County School", "Weldon City Schools", "Halifax County School"]);
  assert.equal(of("nc/rutherford-county", "Rutherford County Schools")("Ruth"), "Rutherford County Schools");
});

test("a town's answer says whose schools they are, and who else teaches there", () => {
  assert.deepEqual(alsoThere("Asheville", "nc/buncombe-county"), ["Buncombe County Schools"]);
  assert.deepEqual(alsoThere("Roanoke Rapids", "nc/halifax-county"), ["Weldon City Schools", "Halifax County Schools"]);
  assert.deepEqual(alsoThere("Raleigh", "nc/wake-county"), []);
  const named = (system, town, county, ...others) => hasOwnName(system, [system, ...others], town, county);
  assert.equal(named("Charlotte-Mecklenburg Schools", "Charlotte", "nc/mecklenburg-county"), true);
  assert.equal(named("Hickory Public Schools", "Long View", "nc/catawba-county", "Catawba County School"), true);
  assert.equal(named("Catawba County School", "Catawba", "nc/catawba-county", "Hickory Public Schools"), false);
  assert.equal(named("Rutherford County Schools", "Ruth", "nc/rutherford-county"), false);
});

test("every system in the registry's list is one that the national files have", () => {
  const list = JSON.parse(readFileSync(new URL("../../registry/town-systems.json", import.meta.url), "utf8"));
  const have = new Set(gunzipSync(readFileSync(new URL("../../places/us/services-schools/figures/nc.csv.gz", import.meta.url))).toString().split("\n").map((l) => l.split(",")).filter((r) => r[1] === "students").map((r) => `${r[0]}|${r[2]}`));
  for (const [county, towns] of Object.entries(list)) for (const [town, systems] of Object.entries(towns)) for (const s of systems) assert.ok(have.has(`${county}|${s}`), `${town}: ${s}`);
});
