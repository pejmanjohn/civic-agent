// From when on the numbers of a school district can be compared. No server and no database.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { changedBetween, countedAnew, crosses } from "../src/counted.ts";
import { recounted } from "../src/comparability.ts";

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
