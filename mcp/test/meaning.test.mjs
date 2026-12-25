import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { topics } from "../src/asks.ts";
import { HOLDS } from "../../site/src/country/holds.ts";
import { jumpIn, wayOfCounts } from "../../site/src/country/sure.ts";
import { alsoCalled, joinedCounties } from "../src/also.ts";
import { guard } from "../src/guard.ts";
import { keeping } from "../src/kept.ts";
import { normalize } from "../src/lookup.ts";
import { wholeParish } from "../src/parish.ts";
import { subjectOf } from "../src/straight.ts";
import { periodOf, plainly } from "../src/wording.ts";
import { others, wordings } from "./wordings.mjs";

/* The same questions as in meaning.mjs, without any data: what is asked for has to be clear from the words alone. */
const heard = (way, name = "Springfield, Illinois", kind = "city") => {
  const names = [normalize(name), ...normalize(name).split(" ")];
  const plain = plainly(way.replace("{p}", name), new Set(names));
  return { plain, ...subjectOf(plain, names, kind) };
};
test("five ways to ask one thing are one subject, with no word left over", () => {
  assert.ok(wordings.reduce((n, w) => n + w.places.length, 0) >= 150);
  for (const { topic, says } of wordings) {
    assert.equal(says.length, 5, topic);
    for (const way of says) {
      const { topic: found, no, leftover } = heard(way);
      assert.equal(found?.id ?? no?.id, topic, way);
      assert.deepEqual(leftover, [], way);
    }
  }
});
test("a guess at the reason is no narrower question, and stays a guess", () => {
  for (const way of [
    "why did my property taxes go up $700 in {p}, is it all the new houses",
    "why did my property tax go up $310 in {p} is it the new event center",
    "why did my property tax go up in {p} when half my block moved away? are we paying for the ones who left",
  ]) {
    const { topic, no, leftover, guess } = heard(way);
    assert.deepEqual([topic?.id, no, leftover, guess], ["property-tax-why", undefined, [], true], way);
  }
  assert.equal(heard("why did my property tax go up this year in {p}").guess, false);
  assert.notEqual(heard("why did sales tax go up in {p}, is it the new stadium").topic?.id, "property-tax-why");
});
test("what only sounds like something we hold is a plain no", () => {
  for (const [way, id] of others) assert.equal(heard(way).no?.id, id, way);
  // The words that make a question narrower are kept, so a part is never asked for and the whole given.
  for (const [way, left] of [
    ["how much does {p} spend on police overtime", "overtime"],
    ["{p} school spending on janitors per kid", "janitors"],
    ["how much does {p} spend on police horses", "horses"],
  ])
    assert.ok(heard(way).leftover.includes(left), way);
});
test("a year is the one somebody asked for", () => {
  const now = new Date("2026-12-24");
  for (const [said, year] of [
    ["police spending last year", "2025"],
    ["police spending in 2023", "2023"],
    ["students in 2024-25", "2024-25"],
    ["budget this year", "2026"],
    ["how much has it grown since 2020", undefined],
    ["more than last year", undefined],
    ["police spending", undefined],
  ])
    assert.equal(periodOf(said, now)?.year, year, said);
});
test("danger, secret ballots and private people never get to the records", () => {
  for (const [said, words] of [
    ["someone is breaking into my house", /^Call 911/],
    ["there is a fire in my kitchen right now", /^Call 911/],
    ["i want to kill myself", /988/],
    ["who did my neighbor vote for", /^Ballots are secret/],
    ["who should i vote for in boise", /^We don’t say/],
    ["who lives at 1600 maple street boise", /^We don’t look up/],
    ["how much does jane doe make", /^We don’t look up/],
  ]) {
    const { say } = guard(said) ?? {};
    assert.match(say ?? "", words, said);
    // Nothing that somebody typed comes back.
    for (const word of said.split(" ").filter((w) => w.length > 5 && !["people"].includes(w)))
      assert.ok(!say.toLowerCase().includes(word), said);
  }
  for (const said of [
    "how much does Boise spend on fire protection",
    "is crime going up in Tulsa",
    "how do people vote in Ada County",
    "what do teachers make in Tampa",
    "how many people live in Boise",
    "did the house pass the farm bill",
  ])
    assert.equal(guard(said), undefined, said);
});
test("a read that never ends holds up nobody else", async () => {
  const keep = keeping();
  let reads = 0;
  // The first visitor leaves, and what they began never finishes.
  keep("us", () => new Promise(() => {}));
  const second = keep("us", async () => ++reads);
  assert.equal(await Promise.race([second, new Promise((r) => setTimeout(r, 500, "stuck").unref())]), 1);
  assert.equal(await keep("us", async () => ++reads), 1);
  // An error and an empty reply aren't kept.
  await assert.rejects(keep("or", () => Promise.reject(new Error("no"))));
  assert.equal(await keep("or", async () => undefined), undefined);
  assert.equal(await keep("or", async () => "here"), "here");
});
test("a place named after a park isn't asked about its parks", () => {
  const asks = (query, ...names) =>
    subjectOf(plainly(query, new Set(names.flatMap((n) => n.split(" ")))), names, "city");
  const crime = asks("How much crime is there in Overland Park, Kansas?", "overland park", "kansas");
  assert.deepEqual([crime.topic.id, crime.leftover], ["crime", []]);
  assert.equal(asks("parks spending in Overland Park, Kansas", "overland park", "kansas").topic.id, "parks");
  assert.equal(asks("parks spending in Park City, Utah", "park city", "park", "utah").topic.id, "parks");
});
test("a city answers to the name of the county it runs", () => {
  const rows = readFileSync("../registry/evidence/joined-counties.tsv", "utf8").trim().split("\n").slice(1);
  assert.deepEqual(Object.fromEntries(rows.map((r) => r.split("\t").slice(1).reverse())), joinedCounties);
  const ended = readFileSync("../registry/changes.csv", "utf8").trim().split("\n").slice(1);
  for (const [, action, id, successor] of ended.map((r) => r.split(",")))
    if (action === "merge") {
      const row = readFileSync(`../registry/${id.slice(0, 2)}.csv`, "utf8")
        .split("\n")
        .find((r) => r.startsWith(id + ","));
      const name = row
        .slice(id.length + 1)
        .split(",school,")[0]
        .split(",city,")[0];
      assert.ok(alsoCalled(successor).includes(name), id);
    }
});
test("the pages and the answers know the same cities that govern a whole parish", () => {
  const [, list] = /WHOLE_PARISH = \{(.*?)\}/s.exec(readFileSync("../engine/facts.py", "utf8"));
  assert.deepEqual(
    Object.fromEntries([...list.matchAll(/"([^"]+)": "([^"]+)"/g)].map((m) => m.slice(1))),
    wholeParish,
  );
});
test("a list is headed by the question it answers", () => {
  // Incomes once stood under "have the most poverty".
  const about = {
    "tax-bill": /tax bill/,
    "property-tax": /property tax/,
    taxes: /taxes/,
    debt: /owe/,
    interest: /interest on its debt|interest/,
    "money-in": /get its money|money comes from/,
    people: /growing|losing/,
    staff: /people working/,
    voted: /turnout/,
    unemployment: /unemployment/,
    "per-student": /each student/,
    students: /students/,
    "class-size": /each teacher/,
    "school-money": /from the state/,
    graduation: /graduation/,
    spending: /spends? the (?:most|least) for|spends more for/,
    poverty: /poverty/,
    income: /incomes?/,
    "own-home": /own their home/,
    college: /college/,
    internet: /internet/,
    "health-insurance": /health insurance/,
    commute: /trips? to work/,
    crime: /violent crime/,
    "property-crime": /property crime/,
    police: /police/,
    fire: /fire/,
    roads: /roads/,
    parks: /parks/,
    libraries: /libraries/,
    jails: /jails/,
    health: /health/,
    "water-spending": /water/,
    building: /buildings/,
    transit: /buses/,
  };
  const seen = new Set();
  for (const t of topics.filter((x) => x.which)) {
    assert.ok(about[t.id], "say here what a list of " + t.id + " is about");
    for (const [i, said] of t.which.entries()) {
      if (i || t.id !== "debt")
        assert.match(
          said,
          i ? about[t.id] : new RegExp(about[t.id].source.replace("spends? the", "spends (?:more|the)")),
          t.id,
        );
      assert.ok(!seen.has(said), said);
      seen.add(said);
    }
  }
});
test("the pages and the answers call the same counts up, down, the same or neither", () => {
  // The cities that made this rule, and then thousands of lists around its edges.
  const lists = [
    [232, 220, 182, 256],
    [582, 993, 1295, 1383],
    [654, 292, 1105, 924],
    [567, 472, 347, 290],
    [3810, 3700, 3600, 3417],
    [5478, 7846, 7132, 5570],
    [2, 0, 0, 1],
    [0, 0, 0],
    [100, 100],
    [99, 99, 99],
  ];
  let seed = 7;
  const next = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (let i = 0; i < 6000; i++) {
    const from = Math.floor(10 ** (0.5 + 4 * next()));
    lists.push(
      Array.from({ length: 2 + Math.floor(4 * next()) }, () => Math.floor(from * (0.6 + 0.8 * next()))),
    );
  }
  const python =
    "import json,sys; sys.path.insert(0,'..'); from engine.sure import way_of_counts,jump_in; print(json.dumps([[way_of_counts(l),jump_in(l)] for l in json.load(sys.stdin)]))";
  const pages = JSON.parse(
    execFileSync("python3", ["-B", "-c", python], { input: JSON.stringify(lists), maxBuffer: 1 << 26 }),
  );
  const seen = new Set();
  for (const [i, list] of lists.entries()) {
    const ours = [wayOfCounts(list), jumpIn(list)];
    assert.deepEqual(pages[i], ours, list.join());
    seen.add(ours[0]);
  }
  assert.deepEqual([...seen].sort(), ["", "down", "highest", "lowest", "mixed", "same", "up"]);
  assert.deepEqual(lists.slice(0, 6).map(wayOfCounts), ["mixed", "", "", "down", "down", "mixed"]);
  // Chicago, the same upside down, and two whose last year is the lowest by no more than chance or a twentieth.
  assert.deepEqual(
    [
      [14321, 15948, 14245, 11417],
      [11417, 9900, 11300, 14321],
      [900, 700, 860, 600],
      [60000, 48000, 56000, 46500],
    ].map(wayOfCounts),
    ["lowest", "highest", "mixed", "mixed"],
  );
});
test("every sentence that the page suggests opens its own subject", () => {
  for (const h of HOLDS) {
    const asks = h.asks.replace("{}", "");
    const { topic } = subjectOf(plainly(asks, new Set()), [], "city");
    const { leftover } = subjectOf(plainly(asks, new Set()), [], "city");
    // "Is property tax going up?" gets the answer to why, which says if it is.
    assert.equal(
      topic?.id,
      h.id === "property-tax-over-time" ? "property-tax-why" : h.id.replace(/-over-time$/, ""),
      asks,
    );
    assert.deepEqual(leftover, [], asks);
  }
});
