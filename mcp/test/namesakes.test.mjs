/* A word that doesn't belong to the place we found: a nation, a county, the schools, a township, another state. Then the right place stands
   among the choices, or the box says that we don't have it. The places are the real ones, from the registry. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { DatabaseSync } from "node:sqlite";
import { answerTo } from "../src/answer.ts";
import { nationIn } from "../src/nations.ts";
import { answerHtml } from "../../site/src/country/answer.ts";
import { databases } from "./d1.mjs";

const env = { ...databases(process.env.MCP_LOCAL_STATE, ".local/assets"), BOX: "tap" };
const ask = (q, more = {}) => answerTo(env, { q, ...more }, async () => true);
/** The place that was taken, or those to choose from. */
const got = async (q, more) => { const a = await ask(q, more); return a.kind === "choose" ? a.choose.map((c) => c.id) : a.place?.id; };

test("a nation is found by the word that people use for it, and never a town of that name", async () => {
  for (const [q, id] of [
    ["osage nation budget", "tribes/the-osage-nation"],
    ["acoma pueblo crime", "tribes/pueblo-of-acoma"],
    ["yakama tribe", "tribes/confederated-tribes-and-bands-of-the-yakama-nation"],
    ["muscogee creek nation jobs", "tribes/the-muscogee"],
    ["how many people live on the blackfeet reservation", "tribes/blackfeet-tribe-of-the-blackfeet-indian-reservation-of-montana"],
    ["absentee shawnee tribe", "tribes/absentee-shawnee-tribe-of-indians-of-oklahoma"],
  ])
    assert.equal(await got(q), id, q);
  assert.deepEqual(await got("cherokee tribe taxes"), ["tribes/cherokee-nation", "tribes/eastern-band-of-cherokee-indians", "tribes/united-keetoowah-band-of-cherokee-indians-in-oklahoma"]);
  // One that we don't know is said plainly.
  const none = await ask("dayton nation");
  assert.deepEqual([none.kind, none.choose, none.say], ["choose", [], "We don’t find a tribal nation by that name. Type its full name, such as Navajo Nation."]);
  // These words are about something else.
  for (const [q, id] of [["tribal casinos in tulsa ok", "ok/tulsa"], ["pueblo colorado crime", "co/pueblo"], ["how does boise idaho compare to the nation", "id/boise"], ["make a reservation at a park in boise idaho", "id/boise"], ["bad nation township sd taxes", "sd/bad-nation-township"], ["an old couch near indian head park il", "il/indian-head-park"]])
    assert.equal(await got(q), id, q);
});
test("every nation in the registry is found by its own main word", async () => {
  const other = /\b(?:the|of|and|in|on|indians?|nations?|tribes?|tribal|bands?|reservations?|rancheria|community|village|native|traditional|council|confederated|association|pueblo|organized)\b/g;
  const { results } = await env.DB_us.prepare("SELECT id,name FROM places WHERE state='tribes' AND active=1").all();
  let asked = 0;
  for (const { id, name } of results) {
    const [word] = name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f’']/g, "").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").replace(other, "|").split("|").map((w) => w.trim()).filter(Boolean);
    if (!word || word.split(" ").length > 3) continue;
    asked++;
    const { places } = (await nationIn(env.DB_us, `${word} tribe`)) ?? { places: [] };
    assert.ok(places.length && places.every((p) => p.kind === "tribe"), `${name}: ${word}`);
    // A name that ten of them share is one of the ten.
    if (places.length < 7) assert.ok(places.some((p) => p.id === id) || places.some((p) => p.name.toLowerCase().includes(word)), `${name}: ${places.map((p) => p.id)}`);
  }
  assert.ok(asked > 450, `only ${asked}`);
});
test("the schools of a county that many states have are asked for, and a state settles it", async () => {
  const a = await ask("orange county schools");
  assert.equal(a.say, "More than one has that name. If yours isn’t here, add its state.");
  const ids = a.choose.map((c) => c.id);
  assert.ok(ids.includes("ca/orange-county") && ids.includes("fl/schools/orange-county"), ids.join());
  // Whoever is in North Carolina finds that one first.
  assert.equal((await got("orange county schools", { state: "nc" }))[0], "nc/orange-county");
  assert.equal(await got("orange county florida schools"), "fl/schools/orange-county");
  assert.equal(await got("orange county schools", { pick: "ny/orange-county" }), "ny/orange-county");
});
test("the schools of a town that many states have are asked for, also when a county runs one of them", async () => {
  const ids = await got("burlington schools");
  assert.ok(Array.isArray(ids) && ids.some((id) => id.startsWith("vt/")) && ids.some((id) => id.startsWith("nc/")), String(ids));
  // Nearly everybody means these, and they open at once.
  assert.equal(await got("chicago public schools"), "il/schools/chicago");
  assert.equal(await got("dallas schools"), "tx/schools/dallas");
  // The city is no other place than its own district.
  const houston = await ask("how many kids are in houston schools");
  assert.deepEqual([houston.place.id, houston.choose, houston.guess], ["tx/schools/houston", undefined, undefined]);
  const boise = await ask("school spending per kid in boise");
  assert.deepEqual([boise.place.id, boise.choose?.map((c) => c.id), boise.guess], ["id/schools/boise-city", ["id/boise"], undefined]);
});
test("a county that doesn't exist is said, and the one that the city is in is offered", async () => {
  const a = await ask("sioux falls county crime");
  assert.deepEqual([a.say, a.choose.map((c) => c.id)], ["We don’t find a county by that name.", ["sd/minnehaha-county", "sd/sioux-falls"]]);
  assert.ok((await got("fort smith county crime")).includes("ar/sebastian-county"));
  // A real one is taken as before.
  assert.equal(await got("tulsa county oklahoma crime"), "ok/tulsa-county");
});
test("a state that doesn't fit, and half of a longer name", async () => {
  const a = await ask("denver ohio crime");
  assert.equal(a.say, "We don’t find one by that name in Ohio.");
  assert.deepEqual(a.choose.map((c) => c.id), ["co/denver", "oh"]);
  assert.equal(a.choose[1].name, "All of Ohio");
  assert.equal(await got("denver ohio crime", { pick: "oh" }), "oh");
  assert.ok((await got("buena park kentucky crime")).includes("ca/buena-park"));
  // The closest name is never taken in silence.
  const near = await ask("tempe pennsylvania crime");
  assert.deepEqual([near.kind, near.choose.map((c) => c.id).includes("az/tempe")], ["choose", true]);
  assert.match(near.say, /^We don’t find that name there\./);
});
test("townships of one name are told apart by their county", async () => {
  const a = await ask("salem township schools");
  assert.ok(a.choose.length > 4 && a.choose.every((c) => c.name.startsWith("Salem Township")));
  const names = a.choose.map((c) => c.name + (c.say ?? ""));
  assert.equal(new Set(names).size, names.length, names.join("; "));
});
test("whoever types no state sees which one was taken", async () => {
  assert.equal((await ask("toledo crime")).question, "About Toledo, Ohio we have:");
  assert.equal((await ask("toledo ohio crime")).question, "About Toledo we have:");
});

/* A town that the box only guessed, and the next question. The page sends it as `maybe`, and one that somebody tapped or named as `place`. */
test("a guessed town isn't kept for the next question, and one that was named or tapped is", async () => {
  const guessed = await ask("richmond crime", { state: "va" });
  assert.deepEqual([guessed.place.id, guessed.guess], ["va/richmond", true]);
  assert.ok(guessed.choose.some((c) => c.id === "ca/richmond"));
  for (const q of ["what about schools", "how much is spent on police", "whats the rent", "how is the county doing"]) {
    const next = await ask(q, { maybe: "va/richmond" });
    assert.deepEqual([next.kind, next.choose?.[0].id, next.place], ["choose", "va/richmond", undefined], q);
    assert.ok(next.choose.some((c) => c.id === "ca/richmond"), q);
  }
  // The same words again with the one that was tapped, and nothing more to guess.
  const tapped = await ask("how much is spent on police", { place: "ca/richmond", pick: "ca/richmond" });
  assert.deepEqual([tapped.place.id, tapped.guess], ["ca/richmond", undefined]);
  assert.equal((await ask("whats the rent", { place: "ca/richmond" })).place.id, "ca/richmond");
  // Named in full, or with a name that is nobody else's, it is no guess.
  for (const q of ["richmond virginia crime", "toledo crime", "tulsa rent"]) assert.equal((await ask(q)).guess, undefined, q);
  // Texas has the Dallas that nearly everybody means. The one in Oregon is offered, and nobody is asked again.
  const dallas = await ask("dallas crime");
  assert.deepEqual([dallas.place.id, dallas.choose.some((c) => c.id === "or/dallas"), dallas.guess], ["tx/dallas", true, undefined]);
  // A closest name is a guess.
  assert.equal((await ask("crime rate in indianopolis")).guess, true);
});
test("after a guess another town is simply taken, and a number to call stays one", async () => {
  assert.equal(await got("what about tulsa oklahoma", { maybe: "va/richmond" }), "ok/tulsa");
  // The same name again says no more than before.
  assert.equal((await ask("richmond rent", { maybe: "va/richmond" })).kind, "choose");
  assert.equal((await ask("my husband hits me and im scared", { maybe: "va/richmond" })).kind, "urgent");
  assert.notEqual((await ask("who won the super bowl", { maybe: "va/richmond" })).kind, "choose");
});
test("a short question after a guess is about the last answer, at the town that somebody taps", async () => {
  const next = await ask("is that a lot?", { maybe: "va/richmond", last: "/va/richmond/ask/police" });
  assert.equal(next.kind, "choose");
  assert.match(next.choose[0].link, /^\/va\/richmond\/ask\/police/);
  const tapped = await ask("is that a lot?", { place: "ca/richmond", pick: "ca/richmond", last: "/ca/richmond/ask/police" });
  assert.equal(tapped.place.id, "ca/richmond");
  assert.match(JSON.stringify(tapped.offers), /police/);
});
test("the answers that go straight say that they guessed, too", async () => {
  const a = await answerTo({ ...env, BOX: "careful" }, { q: "how many people live in richmond", state: "va" }, async () => true);
  assert.deepEqual([a.kind, a.place.id, a.guess], ["answer", "va/richmond", true]);
});
test("whoever is asked which town and asks something else is asked with those towns again", async () => {
  const which = await ask("richmond crime");
  assert.equal(which.kind, "choose");
  // "Which place?", and they type a question of its own. The page sends the first one it offered as `maybe`.
  const next = await ask("richmond crime", { said: "how much do they spend on police and is it going up", maybe: "va/richmond" });
  assert.deepEqual([next.kind, next.anew, next.choose[0].id], ["choose", true, "va/richmond"]);
  // And words that say which one still settle it.
  assert.equal(await got("richmond crime", { said: "the one in california", maybe: "va/richmond" }), "ca/richmond");
});
/* Arlington, Virginia, has no city. The county is the only local government there, and people call it by the bare name. */
test("a county that is the only local government is found by its bare name, and Orange County isn't", async () => {
  const a = await ask("arlington crime");
  assert.equal(a.say, "More than one has that name. If yours isn’t here, add its state.");
  assert.deepEqual(a.choose.slice(0, 3).map((c) => c.name), ["Arlington, Texas", "Arlington County, Virginia", "Arlington, Massachusetts"]);
  for (const [q, id] of [
    ["henrico crime", "va/henrico-county"], ["maui rent", "hi/maui-county"], ["st bernard crime", "la/st-bernard-parish"], ["prince george's crime", "md/prince-georges-county"], ["prince george crime", "va/prince-george-county"],
    // The city has the name first in its own state, and so has Hawaii.
    ["baltimore crime", "md/baltimore"], ["hawaii crime", "hi"], ["nantucket rent", "ma/nantucket-town"],
  ])
    assert.equal(await got(q), id, q);
  // Three million people live in California's Orange County, so it is offered, and none of the other seven.
  for (const q of ["orange crime", "orange", "crime in orange"]) assert.ok([await got(q)].flat().every((id) => !/orange-county/.test(id ?? "") || id === "ca/orange-county"), q);
  // Whoever is in Virginia is asked about theirs first, and then about each of the others.
  const guess = await ask("arlington crime", { state: "va" });
  assert.deepEqual([guess.place.id, guess.guess, guess.add], ["va/arlington-county", true, "If yours isn’t here, add its state."]);
  assert.match(answerHtml(guess), /Not this one\?.*Arlington, Texas.*\. If yours isn’t here, add its state\.<\/p>/);
  const next = await ask("what about schools", { state: "va", maybe: "va/arlington-county" });
  assert.deepEqual(next.choose.slice(0, 2).map((c) => c.id), ["va/arlington-county", "tx/arlington"]);
});
test("with its state, every county is found by its bare name", async () => {
  for (const [q, id] of [
    ["henrico virginia crime", "va/henrico-county"], ["loudoun virginia crime", "va/loudoun-county"], ["tarrant texas schools", "tx/tarrant-county"], ["lackawanna pa taxes", "pa/lackawanna-county"], ["seneca oh schools", "oh/seneca-county"], ["chesterfield va crime", "va/chesterfield-county"],
    // 439 people live in a spot called Pinal, in another county.
    ["pinal arizona taxes", "az/pinal-county"],
    // A town of that name comes first.
    ["orange virginia crime", "va/orange"], ["harrisonburg virginia crime", "va/harrisonburg"],
  ])
    assert.equal(await got(q), id, q);
  assert.deepEqual(await got("clay florida rent"), ["fl/clay-county", "fl"]);
  assert.deepEqual(await got("montgomery ga crime"), ["ga/montgomery-county", "ga/chatham-county"]);
});
test("a list that doesn't show every place of the name says what to add", async () => {
  const says = async (q, more) => { const a = await ask(q, more); return a.add ?? a.say; };
  assert.match(await says("richmond crime"), /If yours isn’t here, add its state\.$/);
  assert.match(await says("jackson township ohio crime"), /^More than one has that name\. If yours isn’t here, add its county\.$/);
  // All of them stand there.
  assert.equal(await says("franklin township nj crime"), "More than one has that name.");
});
