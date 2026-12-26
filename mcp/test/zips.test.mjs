import assert from "node:assert/strict";
import { test } from "node:test";
import { connect, url } from "./client.mjs";
import { wentIn } from "../src/live.ts";
import { zipIn, zipSomewhere } from "../src/zips.ts";

const { call } = await connect();
/** As our own pages ask: the words are in the body, because an address stands in logs. */
const find = async (q, more = {}) => (await fetch(new URL("/find", url), { method: "POST", headers: { "Content-Type": "application/json", "CF-Connecting-IP": "10.7.0.1" }, body: JSON.stringify({ q, ...more }) })).json();

test("a name finds the same in the body of a request as in an address, and nothing breaks it", async () => {
  const there = async (q) => (await fetch(new URL("/find?" + q, url), { headers: { "CF-Connecting-IP": "10.7.0.2" } })).json();
  assert.deepEqual(await find("King County"), await there("q=King+County"));
  assert.deepEqual(await find("Auburn", { state: "me" }), await there("q=Auburn&state=me"));
  assert.equal((await find("Auburn", { state: "me" })).places[0].id, "me/auburn");
  for (const body of ["", "null", "[]", "{", '{"q":7}', JSON.stringify({ q: "x".repeat(4000) })])
    assert.equal((await fetch(new URL("/find", url), { method: "POST", headers: { "CF-Connecting-IP": "10.7.0.2" }, body })).status, 400, body.slice(0, 20));
});

test("a ZIP code is told from a sum of money and a count", () => {
  for (const [text, zip] of [
    ["43215", "43215"],
    [" 97401-1234 ", "97401"],
    ["schools in 43215", "43215"],
    ["property tax 43215, zip code 43215", "43215"],
    ["Columbus, OH 43215", "43215"],
  ])
    assert.equal(zipIn(text), zip, text);
  for (const text of [
    "who got 43215 dollars",
    "towns of 12345 people",
    "spent $43215 on roads",
    "a budget of 98,901",
    "in 432156",
    "Fairfax",
  ])
    assert.equal(zipIn(text), undefined, text);
});
test("five digits anywhere, and a search that ends whatever is typed", async () => {
  assert.equal(zipSomewhere("pothole on my block 80204 who fixes it"), "80204");
  for (const text of [
    "order abc80204",
    "permit 80204 is late",
    "x_80204",
    "$80204 went missing",
    "80204 people came",
  ])
    assert.equal(zipSomewhere(text), undefined, text);
  const tries = [
    "abc97401 97401",
    "97401 ".repeat(48),
    "x high school ".repeat(20),
    "97401-1234-97401 in 97401",
  ];
  for (const text of tries) {
    const response = await fetch(new URL("/answer", url), {
      method: "POST",
      headers: { "Content-Type": "application/json", "CF-Connecting-IP": "10.44.0.1" },
      body: JSON.stringify({ q: `trash ${text}`.slice(0, 300) }),
    });
    assert.equal(response.status, 200, text);
  }
});
test("a ZIP code opens its town, or offers the towns and says why", async () => {
  const eugene = await find("97401");
  assert.deepEqual([eugene.places.map((p) => p.id), eugene.zip.alone], [["or/eugene"], true]);
  assert.equal(eugene.zip.say, "ZIP code 97401 is in Eugene, Oregon.");
  const columbus = await find("43215");
  assert.equal(columbus.zip.alone, false);
  assert.deepEqual(
    columbus.places.map((p) => p.id),
    ["oh/columbus", "oh/grandview-heights", "oh/marble-cliff", "oh/franklin-county"],
  );
  assert.equal(
    columbus.zip.say,
    "ZIP code 43215 covers parts of Columbus, Grandview Heights and Marble Cliff, Ohio. A ZIP code follows mail routes, not town lines. Which one is yours?",
  );
  const none = await find("20500");
  assert.deepEqual(none.places, []);
  assert.match(none.zip.say, /no area for ZIP code 20500\. Some ZIP codes only serve post office boxes/);
  assert.equal((await find("Eugene, Oregon")).zip, undefined);
});
test("a question with a ZIP code finds the place, and a name beside it wins", async () => {
  assert.equal((await call("find_data", { query: "police spending in 97401" })).place.id, "or/eugene");
  assert.equal((await call("place", { place: "97401" })).place.id, "or/eugene");
  assert.equal((await call("find_data", { query: "police spending in Bend, OR 97401" })).place.id, "or/bend");
});
test("what went in after somebody began isn't being added any more", () => {
  const added = [{ id: "tx/taxes", name: "Texas", steps: { merged: "2026-12-25T03:16:00Z" } }];
  const at = Date.parse("2026-12-25T03:07:09Z");
  assert.equal(wentIn(added, { id: "tx/taxes", at }), true);
  assert.equal(wentIn(added, { id: "tx/taxes", at: at + 3_600_000 }), false);
  assert.equal(wentIn(added, { id: "tx/results", at }), false);
  assert.equal(wentIn([{ id: "tx/taxes", name: "Texas", steps: {} }], { id: "tx/taxes", at }), false);
});
test("places are found by the names people use for them", async () => {
  for (const [said, id] of [
    ["Macon, Georgia", "ga/macon-bibb"],
    ["Butte, Montana", "mt/butte-silver-bow"],
    ["Haines, Alaska", "ak/haines-borough"],
    ["Edison, New Jersey", "nj/edison-township"],
    ["Toms River, New Jersey", "nj/toms-river-township"],
    ["Upper Darby, Pennsylvania", "pa/upper-darby-township"],
    ["Princeton, New Jersey", "nj/princeton"],
  ])
    assert.equal((await find(said)).places[0]?.id, id, said);
});
test("a district we don't list isn't quietly its county", async () => {
  await call(
    "place",
    { place: "Harris County Hospital District, Texas" },
    /No hospital district here has that name\. Ask for Harris County instead/,
  );
  assert.equal((await call("place", { place: "Harris County, Texas" })).place.id, "tx/harris-county");
  assert.equal(
    (await call("place", { place: "Lane Fire Authority, Oregon" })).place.id,
    "or/districts/lane-fire-authority",
  );
});
