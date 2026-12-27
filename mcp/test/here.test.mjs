/* The box on the page of a place. Whoever asks there gets a reply about that place, the list shows what Enter would, and only
   what uses every word opens by itself. The box on the home page doesn't know any of it. */
import assert from "node:assert/strict";
import test from "node:test";
import { answerHtml } from "../../site/src/country/answer.ts";
import { answerAt, answerTo, CLOSEST, NO_ANSWER, typedIn } from "../src/answer.ts";
import { databases } from "./d1.mjs";

const env = { ...databases(process.env.MCP_LOCAL_STATE, ".local/assets"), BOX: "tap" };
const ask = (q, more = {}) =>
  answerTo(env, typedIn(new URL("http://x/answer"), new TextEncoder().encode(JSON.stringify({ q, ...more }))), async () => true);
const here = (q, more = {}) => ask(q, { place: "or/bend", here: true, ...more });
const links = (a) => (a.offers ?? []).map((o) => o.link);

test("a whole question opens its answer, and a single word gets the questions", async () => {
  for (const [q, link] of [
    ["how much is spent on police", "/or/bend/ask/police"],
    ["how many people live here", "/or/bend/ask/people"],
  ]) {
    const a = await here(q);
    assert.deepEqual([a.kind, a.fits], ["unsure", link], q);
    assert.equal(links(a)[0], link, q);
    assert.equal((await answerAt(env, a.fits)).kind, "answer", q);
  }
  const police = await here("police");
  assert.equal(police.fits, undefined);
  assert.equal(links(police)[0], "/or/bend/ask/police");
});

test("the list shows what Enter would, and other places below", async () => {
  for (const q of ["is crime going up", "police", "who is on the council", "population"]) {
    const [list, enter] = await Promise.all([here(q, { typing: true }), here(q)]);
    assert.deepEqual([list.fits, list.lacks], [enter.fits, enter.lacks], q);
    assert.ok(links(list).every((l, i) => l === links(enter)[i]), q);
  }
  // Four questions that have nothing to do with it never stand over the name that somebody is typing.
  const name = await here("euge", { typing: true });
  assert.deepEqual([links(name).length, name.towns?.[0]?.id], [0, "or/eugene"]);
  assert.equal((await here("eugene")).place.id, "or/eugene");
  assert.equal((await here("eugene")).kind, "place");
});

test("what we don't have opens what says so about this place", async () => {
  for (const [q, link] of [
    ["who is on the council", "/or/bend/ask/council"],
    ["council", "/or/bend/ask/council"],
    ["counci", "/or/bend/ask/council"],
    ["when is the next election", "/or/bend/ask/results"],
    ["who do i call about a pothole", "/or/bend/ask/repairs"],
  ]) {
    const a = await here(q);
    assert.deepEqual([a.fits, a.lacks?.link], [link, link], q);
    assert.equal((await answerAt(env, link)).kind, "missing", q);
  }
});

test("a sentence about something else hears that first, and what we have comes below", async () => {
  // One shared word, "street", brought up four questions about roads and homes, and nothing said that we don't know.
  for (const q of [
    "hit a hole on main street bent my rim will the city pay",
    "what is that smell coming off the river today",
    "they towed my car off a street with NO sign how do i fight this",
  ]) {
    const [a, list] = await Promise.all([here(q), here(q, { typing: true })]);
    assert.deepEqual([a.kind, a.none, a.question, a.place.id], ["unsure", true, NO_ANSWER, "or/bend"], q);
    assert.ok(links(a).length > 1, q);
    // Nothing that they didn't ask stands over the words while they type.
    assert.deepEqual([links(list).length, list.fits], [0, a.fits], q);
  }
  // What we know that we don't have is named before what we do have.
  const named = await here("will the city fix the potholes before the marathon"), html = answerHtml({ ...named, none: true, lacks: { question: "Repairs in Bend", link: "/or/bend/ask/repairs" } });
  assert.ok(html.indexOf("We don’t have this yet") > 0 && html.indexOf("We don’t have this yet") < html.indexOf("ans-offers"));
});

test("what this town's own body is called is never guessed", async () => {
  // Dayton, Ohio, has a commission.
  for (const [q, says] of [["how did the council vote", "We don’t have its votes yet."], ["when is the next council meeting", "We don’t have its meetings yet."]]) {
    const { fits } = await here(q), a = await answerAt(env, fits);
    assert.deepEqual([a.kind, a.say], ["missing", says], q);
    assert.doesNotMatch(a.question, /council/i);
  }
});

test("the closest we have never looks like the answer", async () => {
  for (const q of ["is the water ok today my cousin said boil it", "is the water ok to drink today or are we still boiling", "how many people have been hit crossing Broadway. almost got hit monday"]) {
    const [a, list] = await Promise.all([here(q), here(q, { typing: true })]);
    assert.deepEqual([a.question, a.say, a.fits], [CLOSEST, "The closest about Bend:", undefined], q);
    assert.ok(links(a).length, q);
    // Half a sentence hears nothing of it.
    assert.notEqual(list.question, CLOSEST, q);
  }
});

test("a question about something that we hold never hears no", async () => {
  for (const [q, link] of [
    ["population of Bend going up?", "/or/bend/ask/people-over-time"],
    ["are the cops costing us more than they used to", "/or/bend/ask/police-over-time"],
    ["how much is spent on police", "/or/bend/ask/police"],
  ]) {
    const a = await here(q);
    assert.deepEqual([a.none, links(a).includes(link)], [undefined, true], `${q}: ${links(a)}`);
  }
});

test("a question stays with the town whose page it is, unless it names another one for sure", async () => {
  // There is a Southside in Alabama and in Arkansas, and Oregon's own name doesn't make it a question about the state.
  for (const q of [
    "has any daycare on the southside had violations",
    "can u get a job at 15 in oregon or do u need like a permit",
    "There are nine deer in my yard. Does the township do anything about deer or do we just live like this now",
    "are we allowed to have chickens inside city limits, asking before we build",
  ]) {
    const a = await here(q);
    assert.deepEqual([a.kind, a.place?.id], ["unsure", "or/bend"], q);
  }
  assert.equal((await here("how much does eugene spend on police")).place.id, "or/eugene");
  // A city that people mean by its name alone never gets this town's numbers.
  for (const q of ["crime in columbia", "how many people own their home in peoria these days"]) {
    const a = await here(q);
    assert.ok(a.kind === "choose" || a.place?.id !== "or/bend", q);
  }
  for (const q of ["am i in the city limits", "am i in bend or redmond. my mail says bend"]) assert.equal((await here(q)).link, "/address", q);
  assert.equal((await here("moving to Bend how many people live there")).fits, "/or/bend/ask/people");
  // The page counts, and not the state that the reader seems to be in. The page always sends both.
  for (const q of ["has any daycare on the southside had violations", "crime in columbia", "how much is spent on police"])
    for (const state of ["al", "mo", "oh"]) assert.deepEqual(await here(q, { state }), await here(q), `${q}, from ${state}`);
  // A name after "by" is a spot in this town.
  assert.equal((await here("what are they filming by eugene park and how long is it gonna be there")).place.id, "or/bend");
  assert.equal((await here("average rent bend 2019 compared to now. need to show my sister in eugene she is wrong")).place.id, "or/bend");
});

test("a number to call comes first, and nothing opens over it", async () => {
  for (const typing of [false, true]) {
    const a = await here("my husband hit me", { typing });
    assert.ok(a.help, String(typing));
    assert.equal(a.fits, undefined);
  }
});

test("without the page of a place nothing is different", async () => {
  for (const q of ["is crime going up", "police", "when is the next election"]) {
    const a = await ask(q, { place: "or/bend" });
    assert.deepEqual([a.fits, a.towns], [undefined, undefined], q);
    // Only a page says so, and only with its place.
    assert.deepEqual(await ask(q, { here: true }), await ask(q), q);
  }
});
