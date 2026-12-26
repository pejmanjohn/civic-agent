import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { subjects } from "../src/subjects.ts";
import { connect } from "./client.mjs";

// An address, and so a quota, of its own.
process.env.TEST_ADDRESS = "10.5.0.1";
const { client, call } = await connect();
const us = new DatabaseSync(".local/us.db", { readOnly: true });
/** How much each city grew, worked out here from the same made-up numbers. What cities spend stands in no comparison: nobody checks it. */
const grown = us
  .prepare(
    `SELECT p.id,p.state,p.function,p.population size,100.0*(b.value-a.value)/a.value value FROM places p
    JOIN figures a ON a.place=p.pk AND a.measure=2 AND a.period='2020' JOIN figures b ON b.place=p.pk AND b.measure=2 AND b.period='2025'
    WHERE p.kind='city' AND p.active=1`,
  )
  .all();
/* By state, because a list of the whole country for each of a thousand towns took five seconds, and the server hangs up on whoever is silent for that long. */
const grownIn = Map.groupBy(grown, (p) => p.state), byId = new Map(grown.map((p) => [p.id, p]));
const like = (id, state) => {
  const me = byId.get(id);
  return (state ? grownIn.get(state) : grown).filter(
    (p) =>
      p.id !== id &&
      p.size >= me.size / 2 &&
      p.size < me.size * 2,
  );
};

test("one call says where a place stands among places like it", async () => {
  const r = await call("compare", { place: "Bend, Oregon", question: "How fast is it growing?" });
  const [first] = r.compared;
  const me = grown.find((p) => p.id === "or/bend");
  const peers = like("or/bend");
  assert.ok(Math.abs(first.value - me.value) < 0.01);
  assert.equal(first.beside.who, "U.S. cities of similar size");
  // At most two hundred on each side of its size.
  const sorted = peers.sort((a, b) => a.size - b.size);
  assert.ok(first.beside.how_many <= sorted.length && first.beside.how_many >= 30);
  assert.ok(first.beside.below + first.beside.above <= first.beside.how_many);
  assert.match(
    r.summary,
    /Bend .* U\.S\. cities of similar size\. The middle one /,
  );
  assert.equal(first.closest_in_size.length, 5);
  assert.ok(
    first.closest_in_size.every((p) => /, /.test(p.name) && p.people > me.size / 2 && p.people < me.size * 2),
  );
});
test("the state's own places come first when thirty of them have the number", async () => {
  // Under four hundred in all, so that none is cut off for being too far from its size.
  // In Texas the list has cities, and towns and villages that no city would call its like.
  for (const [does, who] of [
    ["City", "Texas cities of similar size"],
    ["Town", "Texas places of similar size"],
  ]) {
    const { id, value } = grown.find((p) => {
      if (p.state !== "tx" || p.size < 2500 || p.function !== does) return false;
      const n = like(p.id, "tx").length;
      return n >= 30 && n < 200;
    });
    const { compared } = await call("compare", { place: id, question: "How fast is it growing?" });
    const peers = like(id, "tx");
    assert.deepEqual(
      [compared[0].beside.who, compared[0].beside.how_many, compared[0].beside.below],
      [who, peers.length, peers.filter((p) => p.value < value).length],
    );
  }
});
test("what a city spends stands beside no other city's and in no list, and the answer says why", async () => {
  const police = { measure_id: "us/spending-governments/spending", category: "Police", period: "FY2022" };
  for (const question of ["police", "spending", "roads"]) {
    const { compared, cannot } = await call("compare", { place: "Topeka, Kansas", question });
    assert.deepEqual(compared, []);
    assert.match(cannot[0].why, /the Census Bureau’s count was off by a quarter or more for about 1 city in \d+/);
  }
  await call("rank", { ...police, kind: "city", state: "ks", per: "resident" }, /We don't rank this\..*1 city in 13/);
  await call("rank", { ...police, category: "", kind: "county" }, /We don't rank this\..*1 county in 4/);
  const pair = ["or/eugene", "or/bend"].map((government_id) => ({ ...police, government_id }));
  await call("compare", { items: pair }, /We don’t set these side by side\. or\/eugene, FY2022: Nobody has checked this number/);
  const { summary } = await call("find_data", { query: "which Texas cities spend the most on police" });
  assert.match(summary, /^We can’t say\./);
  // The states are what the Bureau does review.
  assert.ok(Array.isArray((await call("rank", { ...police, category: "", kind: "state" })).rows));
});
test("a number that something else explains stands beside nobody", () => {
  const of = (id, got, whose = {}) =>
    subjects
      .find((s) => s.id === id)
      .value(Object.fromEntries(Object.entries(got).map(([k, value]) => [k, { value }])), {
        name: "Here",
        year: "2024",
        ...whose,
      });
  const people = (...years) =>
    Object.fromEntries(years.map((v, i) => [["then", "in2021", "in2022", "in2023", "in2024", "now"][i], v]));
  assert.equal(of("growth", people(10000, 10100, 10200, 10300, 10400, 10500)).toFixed(3), "5.000");
  // A border that moved in 2023, and a college town that looked half empty in July 2020.
  for (const moved of [
    people(10000, 10100, 10200, 13000, 13100, 13200),
    people(10000, 11000, 11050, 11100, 11150, 11200),
  ])
    assert.match(of("growth", moved).why, /changed a lot in a single year/);
  assert.equal(of("per-student", { each: 15000 }, { people: 900, does: "" }), 15000);
  assert.match(
    of("per-student", { each: 15000 }, { people: 900, does: "Special Or Vocational Education" }).why,
    /mostly teaches students of other districts/,
  );
});
test("which ones spend less, how many, and who is closest", async () => {
  const r = await call("compare", { place: "or/bend", question: "Which cities my size are growing less?" });
  const { with_less } = r.compared[0];
  assert.ok(with_less.closest_in_size.length > 0 && with_less.how_many >= with_less.closest_in_size.length);
  assert.ok(with_less.closest_in_size.every((p) => p.value <= r.compared[0].value));
  assert.match(r.summary, /of them have less\. The closest in size: /);
});
test("what can't be compared is said, with the reason", async () => {
  const why = async (place, question) =>
    (await call("compare", { place, question })).cannot.map((c) => c.what + " | " + c.why).join("\n");
  assert.match(
    await why("or/eugene", "How do we compare?"),
    /the Census Bureau’s count was off by a quarter or more for about 1 city in 4/,
  );
  assert.match(
    await why("ak/sitka", "police"),
    /the Census Bureau’s count was off by a quarter or more for about 1 city in 13/,
  );
  assert.match(await why("ny/new-york", "How fast is it growing?"), /Too few cities are close to its size/);
  assert.match(
    await why("or/bend", "How fast do ambulances come compared with others?"),
    /^Fast ambulances \| We hold no number on this/,
  );
  assert.match(await why("tribes/navajo-nation", "How do we compare?"), /Tribal nations/);
  assert.match(
    await why("or/districts/adair-rural-fire-protection-district", "How do we compare?"),
    /Special districts do different jobs/,
  );
});
test("a district stands beside districts with as many students, and California's only beside each other", async () => {
  const r = await call("compare", {
    place: "or/schools/eugene-school-district-4j",
    question: "How does my district compare?",
  });
  const what = r.compared.map((c) => c.what);
  assert.ok(what.includes("spending for each student") && what.includes("change in students"));
  assert.match(r.summary, /^Beside places like it, Eugene School District 4J is /);
  const ca = await call("compare", { place: "ca/schools/berkeley", question: "change in enrollment" });
  for (const c of ca.compared) assert.match(c.beside.who, /^California /);
});
test("places somebody names stand side by side, in the state they said", async () => {
  const r = await call("compare", {
    place: "Eugene, Oregon",
    with: ["Salem, Oregon", "Bend, Oregon"],
    question: "How fast is it growing?",
  });
  assert.deepEqual(
    r.places.map((p) => p.id),
    ["or/eugene", "or/salem", "or/bend"],
  );
  const values = r.compared[0].places.map((p) => p.value);
  assert.deepEqual(
    values,
    [...values].sort((a, b) => b - a),
  );
  const pair = await call("find_data", {
    query: "is rent higher in Lake County or St. Joseph County Indiana",
  });
  assert.deepEqual(
    pair.comparison.places.map((p) => p.id),
    ["in/lake-county", "in/st-joseph-county"],
  );
  assert.match(
    pair.summary,
    /^About the same\. \$[\d,]+ in (?:Lake|St\. Joseph) County, and \$[\d,]+ in (?:Lake|St\. Joseph) County\. In a survey from 2020 to 2024\.$/,
  );
  const far = await call("find_data", {
    query: "moving from Miami to Cleveland, Texas, is rent lower there",
  });
  assert.deepEqual(far.comparison.places.map((p) => p.id).sort(), ["fl/miami", "tx/cleveland"]);
});
test("which places have the most, in one state, over a size", async () => {
  const r = await call("find_data", {
    query: "which Texas cities over 100,000 people are growing the fastest",
  });
  const best = grown
    .filter((p) => p.state === "tx" && p.size >= 100000)
    .sort((a, b) => b.value - a.value || b.size - a.size);
  assert.deepEqual(
    r.ranking.places.slice(0, 5).map((p) => p.id),
    best.slice(0, 5).map((p) => p.id),
  );
  assert.match(
    r.summary,
    new RegExp(`Next come .* Among ${best.length} Texas cities with at least 100,000 people\\.`),
  );
  const least = await call("compare", {
    kind: "city",
    state: "tx",
    min_size: 100000,
    order: "least",
    question: "How fast is it growing?",
    limit: 3,
  });
  assert.deepEqual(
    least.places.map((p) => p.id),
    best
      .slice(-3)
      .reverse()
      .map((p) => p.id),
  );
});
test("rank does the same for one exact measure: a state, a smallest size, and growth", async () => {
  const rows = us
    .prepare(
      `SELECT p.id,100.0*(a.value-b.value)/b.value up FROM places p JOIN figures a ON a.place=p.pk AND a.measure=2 AND a.period='2025'
      JOIN figures b ON b.place=p.pk AND b.measure=2 AND b.period='2020' WHERE p.kind='county' AND p.state='mt' AND p.active=1 AND p.population>=5000 ORDER BY up DESC,p.id LIMIT 5`,
    )
    .all();
  const measure = {
    kind: "county",
    measure_id: "us/about-population/population",
    period: "2025",
    since: "2020",
    change: "percent",
    state: "mt",
    limit: 5,
  };
  const r = await call("rank", { ...measure, min_population: 5000 });
  assert.deepEqual(
    r.rows.map((x) => x.government_id),
    rows.map((x) => x.id),
  );
  assert.ok(Math.abs(r.rows[0].change - rows[0].up) < 1e-9);
  const spending = {
    kind: "city",
    measure_id: "us/spending-governments/spending",
    category: "Police",
    period: "FY2022",
  };
  await call("rank", { ...spending, kind: "state", since: "FY2017" }, /changed what it counts as spending in 2022/);
  await call("rank", { ...spending, inflation: true }, /National rankings take state, since/);
});
test("compare says what it needs, and still takes exact figures", async () => {
  await call("compare", {}, /Say which place/);
  await call("compare", { place: "Xyzzyplugh", question: "police" }, /No place found|full name|matching/i);
  const two = await call("compare", { place: "Springfield", question: "rent" });
  assert.match(two.which_place, /fits more than one place\. This is Springfield, Missouri/);
  const tool = (await client.listTools()).tools.find((t) => t.name === "compare");
  assert.match(tool.description, /Is that a lot\?/);
});

test("a change says first what happened, and never less or more without saying of what", async () => {
  const { moved } = await import("../src/straight.ts");
  const people = { of: "people", since: () => "2020", digits: 1 }, students = { of: "students", since: (s) => (s === "ca" ? "2020" : "2015"), digits: 0 };
  const say = (change, value, middle, verdict, state = "ny") => moved(change, { value, verdict, beside: { middle, how_many: 1387 } }, state).say;
  // "Less than most. 5% fewer people, and 1% fewer people is the middle" was read as a smaller loss.
  assert.equal(say(people, -5, -1, "below most"), "It has lost **5%** of its people since 2020. That’s more than most: the middle one of 1,387 like it lost 1%.");
  assert.equal(say(people, -1, -8.2, "far above most"), "It has lost **1%** of its people since 2020. That’s far less than most: the middle one of 1,387 like it lost 8.2%.");
  assert.equal(say(people, 15.7, 1.8, "far above most"), "It has grown **15.7%** since 2020. That’s far more than most: the middle one of 1,387 like it grew 1.8%.");
  assert.equal(say(people, 0.5, 3, "below most"), "It has grown **0.5%** since 2020. That’s less than most: the middle one of 1,387 like it grew 3%.");
  assert.equal(say(people, -2.5, 1.8, "far below most"), "It has lost **2.5%** of its people since 2020. The middle one of 1,387 like it grew 1.8%.");
  assert.equal(say(people, 0, -1.4, "above most"), "It has about as many people as in 2020. The middle one of 1,387 like it lost 1.4%.");
  assert.equal(say(people, -1.6, 0.02, "below most"), "It has lost **1.6%** of its people since 2020. The middle one of 1,387 like it stayed about the same.");
  assert.equal(say(students, -4, -3, "near the middle"), "It has lost **4%** of its students since 2015. That’s close to the middle one of 1,387 like it, which lost 3%.");
  assert.equal(say(students, 12, -6, "far above most", "ca"), "It has **12%** more students than in 2020. The middle one of 1,387 like it lost 6%.");
});
