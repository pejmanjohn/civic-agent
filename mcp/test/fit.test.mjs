import assert from "node:assert/strict";
import { test } from "node:test";
import { parted } from "../src/about.ts";
import { cited, serve, servedJson } from "../src/served.ts";
import { back, minute, world } from "./world.mjs";

const empty = (t, w, ...names) => {
  for (const name of names) {
    const was = w.index[name].splice(0);
    t.after(() => w.index[name].splice(0, Infinity, ...was));
  }
};

test("what somebody typed is a subject, a subject and a place, or left to the places", () => {
  for (const [said, about, place] of [
    ["schools in oregon", "schools", "oregon"],
    ["schools-in-oregon", "schools", "oregon"],
    ["Property taxes near Eugene, Oregon", "taxes", "Eugene, Oregon"],
    ["crime in the city of Tulsa", "police", "Tulsa"],
    ["city council in Boise, Idaho", "council", "Boise, Idaho"],
    ["teacher pay in Ohio", "schools", "Ohio"],
    ["police", "police", ""],
    ["the schools", "schools", ""],
    ["elections", "elections", ""],
    ["Our city council", "council", ""],
    ["budget", "money", ""],
  ])
    assert.deepEqual(parted(said), { about, place }, said);
  // Council is a city in Idaho, and so on. These are places.
  for (const said of ["Council, Idaho", "Council Bluffs, Iowa", "Eugene, Oregon", "School District of Philadelphia", "Lake in the Hills, Illinois", "Portland", "Mayo, Florida", "Truth or Consequences"])
    assert.equal(parted(said), undefined, said);
});

test("schools in Oregon gives a school file there, and a town that has nothing about it says so", async (t) => {
  t.after(back);
  const w = world();
  const got = await w.next("for=schools+in+oregon");
  assert.equal(got.place.id, "or");
  assert.match(got.take.id, /^or\/(?:results|spending)-/);
  assert.equal(got.take.topic, "schools");
  assert.match(got.set_line, /^“.+\?” We need \d+ states to answer that\. .+, and Oregon (?:makes \d+|is the first)\.$/);
  assert.equal(got.note, undefined);
  // The same from a line that somebody pasted, and for a loop.
  assert.equal((await w.next("for=oregon&about=schools")).take.topic, "schools");
  const loop = await w.ask("&for=schools+in+oregon");
  assert.equal(loop.take.place.split("/")[0], "or");
  // A subject anywhere.
  assert.equal((await w.next("for=elections")).take.record, "elections");
  empty(t, w, "sets", "files", "finds", "reads", "dated");
  const none = await w.next("about=elections");
  assert.equal(none.take ?? null, null);
  w.index.files.push({ ...got.take, held_until: undefined, token: undefined });
  await w.next(`token=${got.take.token}&stop=1`);
  assert.equal(
    (await w.next("about=elections")).note,
    "Nothing about elections is needed right now, so this is what is needed most.",
  );
  w.index.files.splice(0);
});

test("with ten minutes somebody gets a council or a read, and never what doesn't fit", async (t) => {
  t.after(back);
  const w = world();
  const { confirm } = w.file("/wanted/about.json");
  const ten = (await w.next("minutes=10")).take;
  assert.deepEqual([ten.kind, ten.minutes], ["check", 5]);
  confirm["or/eugene"] = "https://eugene-or.legistar.com/Calendar.aspx";
  t.after(() => delete confirm["or/eugene"]);
  const council = await w.next("for=eugene,+oregon&minutes=10");
  assert.deepEqual([council.take.id, council.take.kind], ["or/eugene/laws", "confirm"]);
  assert.match(council.then, /^Clone the project and run: \.\/civic new or\/eugene\/laws --token /);
  await w.next(`token=${council.take.token}&stop=1`);
  // It comes before everything else for a town, however long somebody has.
  assert.equal((await w.next("for=eugene,+oregon")).take.id, "or/eugene/laws");
  // Whoever names one record gets that one.
  assert.equal((await w.next("for=tx/marfa&record=budget&minutes=5")).take.id, "tx/marfa/budget");
  const loop = await w.ask("&minutes=4");
  assert.deepEqual([loop.take, loop.wait], [null, 86400]);
  assert.match(loop.say, /^Nothing that fits into the time you have is needed right now\./);
  for (let i = 0; i < 30; i++) {
    const got = await w.ask("&minutes=5");
    assert.ok(!got.take || got.take.minutes <= 5, got.take?.id);
  }
});

test("a loop is never handed what only a person can open, and a person is", async (t) => {
  t.after(back);
  const w = world();
  const person = new Set();
  for (let i = 0; i < 40; i++) {
    const got = (await w.ask("&for=minnesota")).take;
    if (got?.place === "mn" && got.kind === "link") assert.ok(got.row, got.id);
    person.add(got?.id);
  }
  assert.ok(!person.has("mn/elections"));
  const list = w.file("/wanted/mn.json").find((i) => i.id === "mn/elections");
  assert.deepEqual([list.kind, list.row], ["link", undefined]);
  assert.match((await w.next("for=mn&record=elections")).then, /^A person has to open the page and save the file\./);
});

test("somebody who asks for exactly one record gets it, and hears what went wrong before", async (t) => {
  t.after(back);
  const w = world();
  const first = (await w.next("for=or&record=results-schools")).take;
  assert.equal(first.id, "or/results-schools");
  w.at += 5 * minute;
  assert.deepEqual(await w.next(`token=${first.token}&failed=${first.id}&word=closed`), { failed: first.id });
  w.at += 2 * minute;
  assert.notEqual((await w.next("for=oregon")).take.id, first.id);
  const again = (await w.next("for=or&record=results-schools")).take;
  assert.deepEqual([again.id, again.tried], [first.id, [{ word: "closed", times: 1, last: "2026-12-26" }]]);
});

test("minutes are what agents really took, once ten have come back", async (t) => {
  t.after(back);
  const w = world();
  const csv = w.index.sets.filter((i) => i.format === "xlsx").slice(0, 12);
  const add = w.live.prepare("INSERT INTO holds VALUES(?,?,?)");
  const begun = w.live.prepare("INSERT INTO begun VALUES(?,?)");
  csv.forEach((i, n) => {
    add.run("aaaaaaaa." + n, i.id, w.at);
    begun.run("aaaaaaaa." + n, w.at);
    if (n < 9) w.pulls.set(i.id, { step: "sent", at: w.at + (20 + n) * minute, number: n + 1 });
  });
  const minutes = async () => {
    w.at += 40 * minute;
    const got = [];
    for (let i = 0; i < 60; i++) got.push((await w.ask()).take);
    return got.find((i) => i?.format === "xlsx")?.minutes;
  };
  assert.equal(await minutes(), csv[0].minutes);
  csv.slice(9).forEach((i, n) => w.pulls.set(i.id, { step: "sent", at: w.at - 5 * minute, number: 20 + n }));
  assert.ok((await minutes()) >= 24);
});

test("an answer counts for each record it cites, and a small count is never shown", async (t) => {
  t.after(back);
  const w = world();
  const text = JSON.stringify({
    source: { page: "https://civic.sh/or/eugene/budget" },
    say: "See https://civic.sh/tx/taxes. And https://civic.sh/or/eugene/budget again.",
    ask: "https://civic.sh/next/or/eugene/audits",
    link: "https://civic.sh/or/eugene/ask/police",
    school: "https://civic.sh/oh/schools/toledo-city/results-schools",
    place: "https://civic.sh/or/eugene",
  });
  const sources = ["or/eugene/budget", "tx/taxes", "oh/schools/toledo-city/results-schools"];
  assert.deepEqual(cited(text), sources);
  for (let i = 0; i < 5; i++) await serve(w.env, text);
  await serve(w.env, "https://civic.sh/tx/taxes");
  await serve(w.env, "https://civic.sh/wa/payments and nothing else");
  const get = async (month) => (await servedJson(new Request("https://civic.sh/served.json?month=" + month), w.env)).json();
  assert.deepEqual(await get("2026-12"), { month: "2026-12", served: { "tx/taxes": 6, "oh/schools/toledo-city/results-schools": 5, "or/eugene/budget": 5 } });
  assert.deepEqual(await get("2026-11"), { month: "2026-11", served: {} });
  assert.ok((await get("2026-13")).error);
});
