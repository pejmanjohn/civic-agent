/* The dollar over a town's street. Nine readers took its lights for fireworks until they had read what one is, so the numbers have to be right to the light. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { dollar, lightOf, places, signed } from "../../site/src/country/dollar.ts";
import { alike, beside } from "../../site/src/country/middle.ts";
import { sky } from "../../site/src/country/sky.ts";

const DOORS = ["hall", "taxes", "police", "schools", "water", "people"];
const SIZE = { phone: { width: 402, gap: 6.6, dot: 2.5, edge: 5, letter: 7.4, figure: 12.4, least: 0.79 }, wide: { width: 1280, gap: 12, dot: 4.2, edge: 12, letter: 8.4, figure: 17, least: 0.55 } };
const mendota = { parts: [{ name: "schools", cents: 59, room: "schools" }, { name: "city hall", cents: 22, room: "hall" }, { name: "county", cents: 10 }, { name: "others", cents: 9 }] };
const dayton = { into: "schools", parts: [{ name: "state", cents: 42 }, { name: "local", cents: 29 }, { name: "federal", cents: 29 }] };
/** Half of the lights of a part, and half of its words on the narrowest screen. A long name stands in two lines. */
const lights_ = (p, s) => s.gap * Math.sqrt(p.cents) + s.dot, words = (p, s) => Math.max((p.name.length > 9 ? Math.max(...p.name.split(" ").map((w) => w.length)) : p.name.length) * s.letter, signed(p).length * s.figure) / 2 / s.least;

test("there is one light for each cent, on a phone and on a wide screen", () => {
  for (const d of [mendota, dayton]) {
    const paths = [...dollar(d, DOORS).matchAll(/class="cent3" d="([^"]*)"/g)].map(([, path]) => path.match(/M/g).length);
    assert.deepEqual(paths, [100, 100]);
  }
});

test("a part hangs over the building that gets it", () => {
  for (const s of Object.values(SIZE)) {
    const x = places(mendota, DOORS, s), door = (i) => (s.width * (i + 0.5)) / 6;
    assert.ok(Math.abs(x[0] - door(3)) < s.width * 0.06, `schools at ${x[0]}, their door at ${door(3)}`);
    assert.ok(Math.abs(x[1] - door(0)) < s.width * 0.06, `city hall at ${x[1]}, its door at ${door(0)}`);
  }
  // All of it goes to one building, so the parts stand in their order.
  const x = places(dayton, DOORS, SIZE.phone);
  assert.deepEqual(x, x.toSorted((a, b) => a - b));
});

test("no two parts lie over each other, and none leaves the picture", () => {
  const names = [["schools", "schools"], ["city hall", "hall"], ["county", undefined], ["library district", undefined], ["townships", undefined], ["others", undefined]];
  const cuts = [[98, 2], [50, 50], [59, 22, 19], [40, 46, 14], [1, 1, 98], [59, 22, 10, 9], [25, 25, 25, 25], [97, 1, 1, 1], [40, 20, 15, 15, 10], [30, 20, 15, 13, 12, 10]];
  for (const [as, s] of Object.entries(SIZE))
    for (const cents of cuts) {
      const parts = cents.map((c, i) => ({ name: names[i][0], cents: c, ...(names[i][1] && { room: names[i][1] }) })), x = places({ parts }, DOORS, s), order = parts.map((_, i) => i).sort((a, b) => x[a] - x[b]), said = `${as} ${cents}`;
      // Where the names don't fit in one row they stand in two, so a name touches only the next but one.
      const rows = parts.reduce((n, p) => n + 2 * Math.max(words(p, s), lights_(p, s)), 0) > s.width ? 2 : 1;
      for (const [k, i] of order.entries()) {
        const half = Math.max(words(parts[i], s), lights_(parts[i], s)), next = order[k + 1], beside_ = order[k + rows];
        assert.ok(x[i] - half > -1 && x[i] + half < s.width + 1, `${said}: ${parts[i].name} leaves the picture`);
        if (next !== undefined) assert.ok(x[next] - x[i] >= lights_(parts[i], s) + lights_(parts[next], s) - 1, `${said}: the lights of ${parts[i].name} and ${parts[next].name}`);
        if (beside_ !== undefined) assert.ok(x[beside_] - x[i] >= words(parts[i], s) + words(parts[beside_], s) - 1, `${said}: the names of ${parts[i].name} and ${parts[beside_].name}`);
      }
    }
});

test("the number has a cent sign, or what it is where a light is no cent", () => {
  assert.equal(signed({ name: "schools", cents: 59 }), "59¢");
  assert.equal(signed({ name: "state", cents: 65, label: "6.5%" }), "6.5%");
  assert.equal(lightOf(mendota), "one cent", "its headline says of which dollar");
  assert.equal(lightOf(dayton), "one cent of a school dollar");
});

const lights = (sizes, pool = "schools") => sizes.map((size, i) => ({ i, name: `P${i}`, tail: pool === "schools" ? `schools/p${i}` : `p${i}`, v: 10 + i, size }));
test("a pressed part has the yardstick of the page it leads to", () => {
  // The town's own receipt: places on its side of 2,500 people.
  const towns = lights([...Array(25).fill(900), ...Array(30).fill(6000)], "city");
  assert.deepEqual([alike(towns, 30, "city").some.length, alike(towns, 30, "city").size], [30, " with 2,500 people or more"]);
  assert.deepEqual([alike(towns, 3, "city").some.length, alike(towns, 3, "city").size], [25, " with fewer than 2,500 people"]);
  assert.deepEqual([alike(towns.slice(20), 21, "city").some.length, alike(towns.slice(20), 21, "city").size], [35, ""], "too few on its side, so all of the state");
  // Who pays for the schools: all districts of the state, whatever their size.
  const districts = lights([...Array(12).fill(1000), 1900, 2100, 499, 50_000]), set = ["scenes/numbers/wa-parts", "fromlocal.schools", "2023-24"];
  for (const me of [0, 15]) assert.deepEqual([alike(districts, me, "schools").some.length, alike(districts, me, "schools").size], [16, ""]);
  assert.equal(beside(alike(districts, 15, "schools").some, 15, "", set, { state: "Washington" }), "Each light here is one of 16 school districts in Washington. In the typical one it was 18¢.");
});

test("a tax that changes has other words from its day on", () => {
  const scene = { kind: "sales.up", head: "On January 1 the sales tax goes from **6.975%** to **7.475%**.", line: "That is 50 cents more on $100.", then: ["Since January 1 the sales tax is **7.475%**.", "That was 50 cents more on $100."], day: "2027-01-01", set: ["explore/mo", "sales.city", "2027-Q1"], me: 0, own: "7.475%", unit: "", from: "Missouri Department of Revenue", when: "2027-Q1",
    dollar: { light: "ten cents of the tax on $100", parts: [{ name: "state", cents: 42, label: "4.225%" }, { name: "local", cents: 28, label: "2.75%" }, { name: "new", cents: 5, label: "0.5%", fresh: true }] } };
  const on = (today) => sky(scene, { base: { state: "Missouri", places: {}, rows: {} }, id: "mo/lupus", name: "Lupus", today, holds: new Set() }, "", DOORS).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  assert.match(on("2026-12-31"), /goes from 6\.975% to 7\.475%.*That is 50 cents more.*Each light is ten cents of the tax on \$100/);
  assert.match(on("2027-01-01"), /Since January 1 the sales tax is 7\.475%.*That was 50 cents more/);
  assert.doesNotMatch(on("2027-01-01"), /goes from/);
});
