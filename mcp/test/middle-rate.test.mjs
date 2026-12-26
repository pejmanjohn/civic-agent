// "Is that high?" after the property tax rate: the middle one of the places like it, from the state's own list. No server and no database.
import assert from "node:assert/strict";
import { test } from "node:test";
import { topicOf } from "../src/asks.ts";

const topic = topicOf.get("tax-rate");
const peers = { n: 1080, middle: "48 cents", low: 0, high: 1, steps: [] };
const near = {
  tx: { "Property tax rate, 2025": { city: peers, school: { ...peers, n: 1007, middle: "97 cents" } }, "Sales tax in total, 2025": { city: { ...peers, middle: "8.25%" } } },
  nj: { "Property tax rate for county, schools and town together, 2026": { city: { ...peers, n: 278, middle: "$3.06" } } },
};
const asked = [];
const env = { ASSETS: { fetch: async (at) => (asked.push(at), Response.json({ peers: near[/near\/(..)\.json/.exec(at)?.[1]] })) } };
const book = (id, kind, stateName, value, period = "2025") => {
  const f = { measure: id.slice(0, 2) + "/taxes/rate", category: "", unit: "percent", value, period, period_type: "calendar" };
  return { id, kind, name: "Austin", place: { id, kind, name: "Austin", stateName }, all: (m) => (m === f.measure ? [f] : []), last: () => f, at: () => undefined };
};
const line = async (b, e = env) => (await topic.load(e, b), topic.tell(b).line ?? "");

test("a rate stands beside the middle one of its kind, its state and its year", async () => {
  assert.match(await line(book("tx/austin", "city", "Texas", 0.5736)), /^Of 1,080 places like it in Texas, the middle one charges 48 cents\. It is only what the city itself charges\./);
  assert.match(await line(book("tx/schools/austin", "school", "Texas", 0.9)), /^Of 1,007 school districts in Texas, the middle one charges 97 cents\./);
  assert.match(await line(book("nj/newark", "city", "New Jersey", 3.8, "2026")), /^Of 278 places like it in New Jersey, the middle one has \$3\.06\. That is for the county, the schools and Austin together\./);
  assert.equal(asked.length, 2, "a state's file is read once");
});

test("nothing is said where the list is of another year, of no such kind, or doesn't come", async () => {
  assert.doesNotMatch(await line(book("tx/austin", "city", "Texas", 0.5, "2024")), /middle one/);
  assert.doesNotMatch(await line(book("tx/travis-county", "county", "Texas", 0.4)), /middle one/);
  assert.doesNotMatch(await line(book("tx/austin", "city", "Texas", 0)), /middle one/);
  assert.doesNotMatch(await line(book("il/chicago", "city", "Illinois", 1.7), { ASSETS: { fetch: async () => { throw new Error("silent"); } } }), /middle one/);
});
