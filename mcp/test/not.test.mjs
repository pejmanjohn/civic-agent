/* "Not Georgia" says which one somebody does not mean. It is out as a place, as a state and among the choices, and the rest of the words
   is the question. The places are the real ones, from the registry. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { answerTo } from "../src/answer.ts";
import { denied } from "../src/not.ts";
import { databases } from "./d1.mjs";

const env = { ...databases(process.env.MCP_LOCAL_STATE, ".local/assets"), BOX: "tap" };
const ask = (q, more = {}) => answerTo(env, { q, ...more }, async () => true);
const got = async (q, more) => { const a = await ask(q, more); return a.kind === "choose" ? a.choose.map((c) => c.id) : a.place?.id; };
const COLUMBUS = { id: "ga/columbus", name: "Columbus" }, DALLAS = { id: "tx/dallas", name: "Dallas" }, FAIRFAX = { id: "va/fairfax-county", name: "Fairfax County" };
/** What is out, and what is left. */
const says = async (q, before) => { const d = await denied(env.DB_us, q, before); return d && [[...d.states, ...d.kinds, ...(d.ids.size > 3 ? [`${d.ids.size > 3}`] : d.ids)].join(" "), d.rest]; };

test("every way to say which one it isn't, before a state, a town and a kind of place", async () => {
  for (const [q, before, out, rest] of [
    ["not georgia. how late is the library open", COLUMBUS, "ga", "how late is the library open"],
    ["nope not ga", COLUMBUS, "ga", ""],
    ["i said ohio not georgia. police budget", COLUMBUS, "ga", "ohio. police budget"],
    ["i dont mean georgia", COLUMBUS, "ga", ""],
    ["i didn’t mean the one in georgia, whats rent", COLUMBUS, "ga", "whats rent"],
    ["its not georgia its ohio, whats rent", COLUMBUS, "ga", "ohio, whats rent"],
    ["it isnt georgia", COLUMBUS, "ga", ""],
    ["isn't Georgia. whats rent", COLUMBUS, "ga", "whats rent"],
    ["im not in georgia how do i vote", COLUMBUS, "ga", "how do i vote"],
    ["not the georgia one", COLUMBUS, "ga", ""],
    ["other than georgia", COLUMBUS, "ga", ""],
    ["anywhere but georgia, rent in columbus", COLUMBUS, "ga", "rent in columbus"],
    ["not georgia or alabama, crime", COLUMBUS, "ga al", "crime"],
    ["no es georgia. cuanto es la renta", COLUMBUS, "ga", "cuanto es la renta"],
    ["no el de georgia, el de ohio", COLUMBUS, "ga", "el de ohio"],
    ["wrong one. how is crime", COLUMBUS, "ga/columbus", "how is crime"],
    ["wrong columbus", COLUMBUS, "ga/columbus", ""],
    ["not columbus, georgia. crime", COLUMBUS, "ga/columbus", "crime"],
    ["el otro columbus. crimen", COLUMBUS, "ga/columbus", "crimen"],
    ["wrong state", COLUMBUS, "ga ga/columbus", ""],
    ["not dallas, houston. crime", DALLAS, "tx/dallas", "houston. crime"],
    ["houston instead of dallas crime", DALLAS, "tx/dallas", "houston crime"],
    ["nah not dallas", DALLAS, "tx/dallas", ""],
    ["not the county, the city. police spending", FAIRFAX, "county", "the city. police spending"],
    ["the city not the county", FAIRFAX, "county", "the city"],
    ["columbus in georgia isnt what i meant", COLUMBUS, "ga", "columbus"],
    ["georgia? no. ohio", COLUMBUS, "ga", "ohio"],
    ["dallas is the wrong one. rent", DALLAS, "tx/dallas", "rent"],
    ["thats not where i live", COLUMBUS, "ga/columbus", ""],
    ["somewhere else", COLUMBUS, "ga/columbus", ""],
    ["that isnt my columbus", COLUMBUS, "ga/columbus", ""],
    ["columbus not georgia rent", undefined, "ga", "columbus rent"],
    ["crime in Springfield (not Illinois)", undefined, "il", "crime in Springfield"],
    ["kansas city missouri not kansas crime", undefined, "ks", "kansas city missouri crime"],
    ["not washington state, washington dc. rent", undefined, "wa", "washington dc. rent"],
  ])
    assert.deepEqual(await says(q, before), [out, rest], q);
});
test("words that rule nothing out stay as they are", async () => {
  for (const [q, before] of [
    ["why not raise taxes in georgia", COLUMBUS], ["not enough police in austin"], ["notre dame crime"], ["is it true or not that dallas has the most crime"], ["whether or not dallas raises taxes"], ["isnt dallas raising taxes"],
    ["why isnt georgia growing", COLUMBUS], ["not sure if dallas has a budget", DALLAS], ["not normal for tulsa to have this much crime"], ["not just dallas but texas crime", DALLAS], ["not only georgia", COLUMBUS], ["is it safe in tulsa or not"],
    ["not dallas's fault", DALLAS], ["why is tulsa not building more houses"], ["does boise not have a budget"], ["not many jobs in tulsa"], ["not far from dallas rent", DALLAS], ["never been to boise, how is crime"], ["no one in dallas votes, why", DALLAS],
    ["not the county jail but the city one. cost", FAIRFAX], ["dont mean to be rude but how much does tulsa spend on police"], ["no, the one in ohio", COLUMBUS], ["nope georgia", COLUMBUS], ["dallas is not what it was. crime", DALLAS], ["is dallas not growing", DALLAS], ["does georgia no longer tax food", COLUMBUS],
  ])
    assert.equal(await says(q, before), undefined, q);
});
test("what isn't meant is neither taken nor offered, and without another name they are asked", async () => {
  const after = { place: "ga/columbus", last: "/ga/columbus/ask/crime" };
  for (const [q, more] of [["not georgia", after], ["nope not ga", after], ["not georgia. how late is the library open", after], ["not georgia. how late is the library open", { place: "ga/columbus" }], ["not that columbus, whats the rent", after], ["the other one", after], ["columbus not georgia rent", {}], ["columbus, not the georgia one, police spending", {}]]) {
    const a = await ask(q, more), ids = a.choose?.map((c) => c.id) ?? [];
    assert.equal(a.kind, "choose", q);
    assert.ok(ids.includes("oh/columbus") && ids.includes("in/columbus") && !ids.some((id) => id.startsWith("ga")), `${q}: ${ids}`);
    assert.match(a.say, /If yours isn’t here, add its state/, q);
  }
  assert.ok((await got("columbus not ohio rent")).every((id) => !id.startsWith("oh/")));
  assert.ok((await got("springfield not illinois crime")).includes("mo/springfield"));
});
test("\"not X, Y\" and \"Y not X\" mean Y, and the heading says which one that is", async () => {
  const after = { place: "ga/columbus", last: "/ga/columbus/ask/crime" };
  for (const q of ["not georgia, ohio", "ohio not georgia", "i said ohio not georgia. police budget", "its not georgia its ohio, whats rent", "no el de georgia, el de ohio", "no, the one in ohio"]) {
    const a = await ask(q, after);
    assert.deepEqual([a.place?.id, a.question, a.choose], ["oh/columbus", "About Columbus, Ohio we have:", undefined], q);
  }
  assert.equal(await got("not the one in georgia, the one in indiana", after), "in/columbus");
  const dallas = { place: "tx/dallas", last: "/tx/dallas/ask/crime" };
  for (const q of ["not dallas, houston. crime", "not dallas, houston", "houston not dallas"]) {
    const a = await ask(q, dallas);
    assert.equal(a.place?.id, "tx/houston", q);
    assert.match(JSON.stringify(a.offers), /crime/, `${q} goes on with the same question`);
  }
  for (const q of ["not the county, the city", "not the county, the city. police spending"]) assert.equal(await got(q, { place: "va/fairfax-county", last: "/va/fairfax-county/ask/spending" }), "va/fairfax", q);
});
test("the county around a city, its schools and the city itself are one word away", async () => {
  for (const [q, place, id] of [["not the city, the county", "id/boise", "id/ada-county"], ["not the city, i want the county", "va/fairfax", "va/fairfax-county"], ["not the city, the schools", "id/boise", "id/schools/boise-city"], ["not the school district, the city", "tx/schools/dallas", "tx/dallas"], ["not the school district the town", "tx/schools/dallas", "tx/dallas"]]) {
    const a = await ask(q, { place, last: `/${place}/ask/spending` });
    assert.equal((a.rest ?? a).place?.id, id, q);
  }
});
test("it says so as the reply to \"Which place do you mean?\", too", async () => {
  assert.ok((await got("columbus crime", { said: "not ohio" })).every((id) => !id.startsWith("oh")));
  assert.equal(await got("columbus crime", { said: "not ohio, indiana" }), "in/columbus");
  assert.equal(await got("columbus crime", { said: "nope not georgia, the ohio one" }), "oh/columbus");
});
test("a place that they ruled out isn't the one before, and a tap wins over the words", async () => {
  // They were on Tulsa, and nobody took Georgia.
  assert.equal(await got("not georgia. how is crime", { place: "ok/tulsa", last: "/ok/tulsa/ask/crime" }), "ok/tulsa");
  assert.equal(await got("not georgia. how is crime", { pick: "oh/columbus", place: "oh/columbus" }), "oh/columbus");
});
test("somebody in danger gets the number, whatever they rule out", async () => {
  for (const q of ["not georgia. he hit me and im scared", "wrong one. i want to die", "not dallas, houston. someone is breaking into my house"]) assert.equal((await ask(q, { place: "ga/columbus", last: "/ga/columbus/ask/crime" })).kind, "urgent", q);
});
test("\"not the city\" leaves its county to tap, and \"not the city budget\" still means the city", async () => {
  assert.equal(await got("how poor are the people in eugene oregon, not the city budget"), "or/eugene");
  assert.deepEqual((await got("crime in eugene oregon not the city")).slice(0, 1), ["or/lane-county"]);
  assert.equal(await got("rent in eugene oregon, not the city, the county"), "or/lane-county");
});
test("the kind of place that they want is one word away, with or without \"the\", and with or without \"not\"", async () => {
  const from = (place) => ({ place, last: `/${place}/ask/spending` });
  for (const q of ["township not city. who's on the board right now", "the township not city", "i mean the township", "the township, not the city"]) for (const city of ["plymouth", "saline", "northville"]) assert.equal(await got(q, from(`mi/${city}`)), `mi/${city}-township`, `${q}, ${city}`);
  for (const [q, place, id] of [["i mean the city not county", "va/fairfax-county", "va/fairfax"], ["i mean the city. did we have more robberies", "va/richmond-county", "va/richmond"], ["the city not county", "id/ada-county", "id/boise"], ["i mean the county", "id/boise", "id/ada-county"], ["the city, not the school", "tx/schools/dallas", "tx/dallas"]]) assert.equal(await got(q, from(place)), id, q);
  // They have it already, or it is a word of something else.
  for (const q of ["i mean the city", "i mean the city council", "not city hall, the police"]) assert.equal(await got(q, from("id/boise")), "id/boise", q);
});
test("whoever says no and names a state means the place of that name there", async () => {
  assert.equal(await got("no the little one in delaware. what about robbery", { place: "nj/newark" }), "de/newark");
  assert.equal(await got("no the little one in delaware. what about robbery", { place: "de/newark" }), "de/newark");
  assert.equal(await got("no ohio. how much is a day pass", { place: "in/columbus" }), "oh/columbus");
  assert.equal(await got("no way is that right", { place: "ok/tulsa" }), "ok/tulsa");
  // Which one in a state says it without a no.
  for (const [q, place, id] of [["the township in jersey. how do i get the dump sticker", "nh/manchester", "nj/manchester-township"], ["no the town in CT. did we cross 65k yet", "oh/fairfield", "ct/fairfield-town"], ["just the city in ct. how many actual people is that", "wi/hartford", "ct/hartford"]]) assert.equal(await got(q, { place }), id, q);
});
