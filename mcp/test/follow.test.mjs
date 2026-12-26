// What somebody says after an answer, or after we asked which place they mean.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { answerTo, typedIn } from "../src/answer.ts";
import { databases } from "./d1.mjs";

const env = databases(process.env.MCP_LOCAL_STATE, ".local/assets");
const ask = (q, more = {}) =>
  answerTo(
    env,
    typedIn(new URL("http://x/answer"), new TextEncoder().encode(JSON.stringify({ q, ...more }))),
    async () => true,
  );

test("only an id, a few words and the address of an answer come in with a question", () => {
  const read = (more) =>
    typedIn(new URL("http://x/answer"), new TextEncoder().encode(JSON.stringify({ q: "x", ...more })));
  assert.equal(read({ pick: "../etc" }), undefined);
  assert.equal(read({ said: "x".repeat(81) }).said, undefined);
  assert.equal(read({ last: "x".repeat(201) }).last, undefined);
  assert.deepEqual(read({ pick: "or/bend", said: " the big one " }).said, "the big one");
});

test("what is picked or typed after we ask settles it, and the same question never comes back", async () => {
  const q = "how many people live in springfield";
  const first = await ask(q);
  assert.equal(first.kind, "choose");
  const [one] = first.choose;
  assert.equal((await ask(q, { pick: one.id })).place.id, one.id);
  // A place we didn't offer is what they mean, too.
  assert.equal((await ask(q, { pick: "or/bend" })).place.id, "or/bend");
  assert.equal((await ask("what is the budget", { pick: "or/bend" })).place?.id, "or/bend");
  // Words that say nothing about any of them: another sentence, and not the same one again.
  const again = await ask(q, { said: "the witch one" });
  assert.notEqual(again.say, first.say);
});

test("a short question keeps the subject of the last answer", async () => {
  const last = "/or/eugene/ask/people";
  const there = await ask("what about bend", { place: "or/eugene", last });
  assert.deepEqual([there.place?.id, there.link], ["or/bend", "/or/bend/ask/people"]);
  const why = await ask("why is it so high", { place: "or/eugene", last });
  assert.equal(why.say, "The records say how much, and not why.");
  // A question with a subject of its own is about that.
  assert.match((await ask("and the police", { place: "or/eugene", last })).question, /police/);
  // Who to call about a thing we don't have: the same thing.
  const pothole = await ask("who do i call", { place: "or/bend", last: "/or/bend/ask/repairs" });
  assert.match(pothole.question, /^Repairs/);
  // An address that isn't one of ours means nothing.
  assert.equal(
    (await ask("is that a lot", { place: "or/eugene", last: "/etc/passwd" })).kind === "answer",
    false,
  );
});

test("what somebody types for a place is that place, or nobody's", async () => {
  // The page looks the words up as well, and what it sends with them is only the closest name.
  const burg = await ask("how many people live in the burg", { state: "or", said: "Burg, OR", pick: "or" });
  assert.deepEqual([burg.kind, burg.place], ["choose", undefined]);
  // "The biggest" is a town when it stands alone, and here it is a tax.
  const tax = await ask("taxes in springfield", { said: "which tax is the biggest" });
  assert.ok(!tax.place?.id.includes("springfield"), JSON.stringify(tax.place));
});

test("a description says which of them, and is never a place itself", async () => {
  const { describes } = await import("../src/follow.ts");
  for (const said of [
    "the one out by eugene",
    "not the rich one",
    "no the oregon 1",
    "our side",
    "by the lake",
  ])
    assert.ok(describes(said), said);
  for (const said of [
    "Bend, OR",
    "The Villages, FL",
    "town of ulster",
    "eugene",
    "West Windsor-Plainsboro, NJ",
  ])
    assert.ok(!describes(said), said);
  // Bend is near nothing that has the name, and it isn't what they mean.
  const near = await ask("how many people live in springfield", {
    said: "the one by the big stadium",
    pick: "or/bend",
  });
  assert.deepEqual([near.kind, near.place], ["choose", undefined]);
  assert.match(near.say, /^We don’t know which one that is/);
});

test("somebody's own state decides between places of one name, and a few words still change it", async () => {
  const people = async (place, state) => {
    const a = await ask("how many people live in " + place, { state });
    return [a.place?.id, (a.choose ?? []).map((c) => c.id)];
  };
  // Oregon's Portland is nine times as large as Maine's. Texas' Houston is two thousand times as large as Pennsylvania's.
  const [portland, others] = await people("portland", "me");
  assert.equal(portland, "me/portland");
  assert.ok(others.includes("or/portland"));
  assert.equal((await people("houston", "pa"))[0], "tx/houston");
  const after = async (q, state, id) => {
    const a = await ask(q, { state, last: `/${id}/ask/people` });
    return a.kind === "choose" ? "asks" : a.place?.id;
  };
  assert.equal(await after("the one out by st louis", "mo", "mo/troy"), "mo/troy");
  assert.equal(
    await after("the one by trenton", "nj", "nj/hamilton-township-mercer-county"),
    "nj/hamilton-township-mercer-county",
  );
  // Nothing here knows about witches, mansions or lakes, and Lake County, Illinois, has a Newport, too.
  for (const q of ["the witch one", "not the rich one with the mansions", "the one with the lake"])
    assert.equal(await after(q, "nh", "nh/newport-town"), "asks", q);
});

test("a few words after an answer stay with its subject", async () => {
  const last = "/or/bend/ask/police";
  const then = (q) => ask(q, { place: "or/bend", last });
  for (const q of ["per person?", "ok and each month", "whats that per resident"])
    assert.equal((await then(q)).link, last, q);
  assert.equal((await then("is that alot")).link, last + "-compared");
  for (const q of [
    "and lsat year?",
    "since when",
    "is it getting wrose",
    "up or down",
    "by how much did it go up",
  ])
    assert.match((await then(q)).link ?? "", /police(?:-over-time)?$/, q);
  const pair = await then("more than eugene?");
  assert.match(pair.question, /Bend.*Eugene|Eugene.*Bend/);
  assert.match((await then("nvm how many people live there")).question, /^How many people live in Bend\?$/);
  // Nothing here knows who, and still that number is the first of our questions.
  const who = await then("to who");
  assert.deepEqual([who.kind, who.offers[0].link], ["unsure", last]);
});

test("a place typed as a reply is read like the same place in the question", async () => {
  const before = env.BOX;
  env.BOX = "tap";
  try {
    const ids = (a) => (a.kind === "choose" ? a.choose.map((c) => c.id) : [a.place?.id, ...(a.choose ?? []).map((c) => c.id)]);
    // More than one has that name, so none of them is taken: not after "Where?", and not when they had named another place.
    for (const said of ["Springfield", "Hamilton Township", "Osage", "Portland"])
      assert.deepEqual(ids(await ask("crime rate", { said })), ids(await ask(`crime rate in ${said}`)), said);
    assert.ok(ids(await ask("crime rate in springfield", { said: "Hamilton Township" })).length > 3);
    // Whatever is in the list is found: D.C. in each spelling, a letter too few, the schools and the county of a town, and another state.
    for (const [q, said, id] of [
      ["crime rate", "Washington, DC", "dc"],
      ["crime rate", "washington dc", "dc"],
      ["crime rate", "Washington D.C.", "dc"],
      ["crime in washington", "Washington, DC", "dc"],
      ["crime rate", "Portlnd, OR", "or/portland"],
      ["crime rate in springfield", "Portlnd, OR", "or/portland"],
      ["what did eps spend", "Eugene, OR", "or/schools/eugene-school-district-4j"],
      ["our whole county budget", "Eugene, OR", "or/lane-county"],
      ["budget for springfield oregon", "Springfield, OH", "oh/springfield"],
    ])
      assert.equal((await ask(q, { said })).place?.id, id, `${q} + ${said}`);
    // A small town that is the only one of its name isn't asked about again.
    assert.equal((await ask("crime rate", { said: "Benton Harbor" })).place?.id, "mi/benton-harbor");
    // Only what isn't there is called unknown, and a ZIP code is no name.
    for (const said of ["Zzyzzx, OR", "Hell, Michigan"]) assert.match((await ask("crime rate", { said })).say, /^We don’t find a city, town, county or school district by that name/, said);
    assert.match((await ask("crime rate", { said: "99999" })).say, /^We don’t find a place with that ZIP code/);
  } finally {
    env.BOX = before;
  }
});

/* Whoever answers "Which place do you mean?" gets that place and no other: not the city that the question had named, no word of it that is a town
   somewhere, and nothing that we had guessed. Tried as a rule, on questions with such words and with any place as the answer. */
test("the person's answer always wins", async () => {
  const before = env.BOX;
  env.BOX = "tap";
  try {
    const { results: places } = await env.DB_us.prepare("SELECT p.id,p.name,p.kind,p.county,s.name state FROM places p JOIN places s ON s.id=p.state WHERE p.active=1 AND p.kind IN ('city','county') AND p.population>=60000 ORDER BY p.id").all();
    const questions = [...["things", "numbers"].flatMap((f) => readFileSync(`ways/${f}.tsv`, "utf8").split("\n").filter((l) => l && !l.startsWith("#") && !l.includes("{")).map((l) => l.split("\t")[1])).filter((_, i) => i % 97 === 5), "crime in springfield", "how much is rent in jackson", "who runs portland", "park an RV", "medical card weed", "rush to work time", "is it still duck season", "they estimated my meter again instead of reading it"];
    const county = new Map(places.map((p) => [p.id, (p.county ?? "").split("|")])), wrong = [];
    /** Theirs, the county that has the number when a town has none, the district that teaches there, or the state that makes the law. */
    const theirs = (id, p) => id === p.id || id === p.id.split("/")[0] || county.get(p.id)?.includes(id) || (id.includes("/schools/") && id.split("/")[0] === p.id.split("/")[0]);
    let n = 0;
    for (const [i, q] of questions.entries()) {
      const p = places[(i * 7919) % places.length], guess = places[(i * 104729) % places.length].id;
      for (const more of [{ pick: p.id }, { maybe: guess, pick: p.id }, { said: `${p.name}, ${p.state}` }, { maybe: guess, said: `${p.name}, ${p.state}` }]) {
        const a = await ask(q, more), x = a.rest ?? a;
        if (a.help || (!x.place && x.kind !== "choose")) continue;
        n++;
        if (x.place ? !theirs(x.place.id, p) : !x.choose?.some((c) => c.id === p.id)) wrong.push(`${q} | ${JSON.stringify(more)} | ${x.place?.id ?? x.say}`);
      }
    }
    assert.ok(n > 300, String(n));
    assert.deepEqual(wrong, []);
    assert.equal((await ask("they estimated my meter again instead of reading it", { pick: "pa/reading" })).place.id, "pa/reading");
    // Ohio has many Green Townships, and Boise doesn't lie in Boise County.
    assert.ok((await ask("who runs columbus", { said: "Green Township, Ohio" })).choose.every((c) => c.name.startsWith("Green Township")));
    assert.equal((await ask("home prices in this county", { said: "boise" })).place.id, "id/ada-county");
    // The county around a city, tapped and typed. The town in it can only stand beside it.
    assert.equal((await ask("crime in eugene", { pick: "or/lane-county" })).place.id, "or/lane-county");
    assert.equal((await ask("crime in springfield", { said: "Lane County, Oregon" })).place.id, "or/lane-county");
  } finally {
    env.BOX = before;
  }
});
