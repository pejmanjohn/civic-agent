// What somebody says after an answer, or after we asked which place they mean.
import assert from "node:assert/strict";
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
