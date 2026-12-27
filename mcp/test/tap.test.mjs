/* The setting that is online: BOX=tap. Nothing that somebody typed gets a number straight. It gets our own questions to tap, the
   best first, and every screen begins with the numbers to call. */
import assert from "node:assert/strict";
import test from "node:test";
import { answerAt, answerTo, typedIn, answer } from "../src/answer.ts";
import { answerHtml, answerSlots } from "../../site/src/country/answer.ts";
import { besideStreet, withoutStreet } from "../../site/src/country/typed.ts";
import { toTap } from "../src/tap.ts";
import { databases } from "./d1.mjs";

const env = databases(process.env.MCP_LOCAL_STATE, ".local/assets");
const at = (box, q, more = {}) =>
  answerTo(
    { ...env, BOX: box },
    typedIn(new URL("http://x/answer"), new TextEncoder().encode(JSON.stringify({ q, ...more }))),
    async () => true,
  );
const ask = (q, more) => at("tap", q, more);
const text = (a) => answerHtml(a).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const CALLS = "In danger? Call 911. Need to talk to somebody? 988. A safe place, food or heat? 211.";

test("a question gets our question to tap, and no number", async () => {
  for (const q of [
    "how many people live in Bend, Oregon",
    "Bend, Oregon police spending",
    "what does Bend, Oregon spend on police per person",
    "is Bend, Oregon growing",
  ]) {
    const straight = await at("careful", q);
    assert.equal(straight.kind, "answer", q);
    const a = await ask(q);
    assert.equal(a.kind, "unsure", q);
    assert.match(a.question, /^About Bend(?:, Oregon)? we have:$/);
    assert.deepEqual(a.offers[0], { question: straight.question, link: straight.link }, q);
    assert.ok(a.offers.length <= 4);
    assert.equal(new Set(a.offers.map((o) => o.link)).size, a.offers.length, q);
    // Nothing of the answer itself is on the screen, and a tap opens it.
    assert.ok(!text(a).includes(straight.say.replaceAll("**", "")), q);
    assert.doesNotMatch(text(a).replace(CALLS, ""), /\d/);
    const opened = await answerAt({ ...env, BOX: "tap" }, a.offers[0].link);
    assert.deepEqual([opened.kind, opened.question], ["answer", straight.question]);
    assert.doesNotMatch(answerHtml(opened), /ans-calm/);
  }
});
test("whatever is offered opens its answer, also when it has no page of its own", async () => {
  // Bend's own budget has a year that the country's file doesn't, and no address says which.
  const plan = {
    kind: "answer",
    question: "How much does Bend plan to spend on police in 2027?",
    say: "**$105 million** in 2027.",
    link: "/or/bend",
    place: { id: "or/bend", name: "Bend", state: "Oregon", link: "/or/bend" },
    more: [],
  };
  const a = await toTap({ ...env, BOX: "tap" }, { q: "bend police budget 2027" }, plan, ["bend"]);
  assert.deepEqual(a.offers[0], { question: plan.question, link: "/or/bend", answer: plan });
  const html = answerHtml(a);
  // The page finds it by its place in the list, asks nobody, and shows no number before the tap.
  assert.match(html, /<a href="\/or\/bend" data-offer="0">How much does Bend plan to spend on police in 2027\?<\/a>/);
  assert.doesNotMatch(html, /105/);
  assert.match(answerHtml(a.offers[0].answer), /\$105 million/);
  // The page of a subject shows its newest year, so the year that somebody asked for comes along, too.
  const then = await ask("Bend, Oregon population 2024"), was = await at("careful", "Bend, Oregon population 2024");
  assert.equal(was.kind, "answer");
  assert.deepEqual(then.offers[0].answer, was);
  assert.equal((await ask("how many people live in Bend, Oregon")).offers[0].answer, undefined);
  // Every other offer leads to a page with that question.
  for (const o of a.offers.slice(1)) {
    assert.match(html, new RegExp(`href="${o.link}" data-ask`));
    const opened = await answerAt(env, o.link);
    assert.deepEqual([opened.kind, opened.question], ["answer", o.question]);
  }
});
test("another place of that name gets the question, and never itself beside itself", async () => {
  const a = await toTap(
    { ...env, BOX: "tap" },
    { q: "springfield street and springfield county taxes" },
    {
      kind: "answer",
      question: "Which spends more on roads: Bend or Springfield?",
      say: "Bend.",
      link: "/or/bend/ask/roads/or/springfield",
      place: { id: "or/bend", name: "Bend", state: "Oregon", link: "/or/bend" },
      more: [],
    },
    ["springfield"],
  );
  assert.ok(a.choose?.length);
  for (const c of a.choose) assert.match(c.link, /^\/[a-z]{2}\/[a-z-]+\/ask\/roads$/);
});
test("whoever taps a name gets that place, whatever the words say", async () => {
  for (const q of ["rutland street and rutland county taxes", "rutland vs rutland county", "how much is spent on roads"])
    for (const id of ["vt/rutland-county", "vt/rutland"]) {
      const a = await ask(q, { place: id, pick: id });
      assert.equal(a.place?.id, id, `${q}: ${a.question}`);
      for (const o of a.offers ?? []) assert.ok(!/\/ask\/[^/]+\/./.test(o.link), `${q}, ${id}: ${o.link}`);
    }
});
test("a sure place never has an empty screen", async () => {
  for (const q of ["tuxedo rental in Bend, Oregon", "purple monkey dishwasher Bend, Oregon", "tell me about Bend, Oregon"]) {
    const a = await ask(q);
    assert.equal(a.kind, "unsure", q);
    assert.ok(a.offers.length >= 2, `${q}: ${JSON.stringify(a.offers)}`);
    assert.match(text(a), /Everything about Bend/);
  }
});
test("a name alone opens its page, and a question without a place asks for one", async () => {
  const name = await ask("Bend, Oregon");
  assert.deepEqual([name.kind, name.place.id], ["place", "or/bend"]);
  const none = await ask("how much is spent on police");
  assert.equal(none.kind, "choose");
});
test("every screen but an answer begins with three numbers to call", async () => {
  const seen = new Set();
  for (const q of ["how many people live in Bend, Oregon", "tuxedo rental in Bend, Oregon", "how much is spent on police", "Bend, Oregon", "what is the best pizza recipe"]) {
    const a = await ask(q);
    seen.add(a.kind);
    assert.ok(text(a).startsWith(CALLS), `${q}: ${text(a).slice(0, 120)}`);
  }
  assert.deepEqual([...seen].sort(), ["choose", "missing", "place", "unsure"]);
  // On a page of its own they stand at the end, and on top only where the question is about help.
  const page = async (subject) => answerSlots(await answerAt(env, `/or/bend/ask/${subject}`)), council = await page("council");
  assert.doesNotMatch(council.answer, /ans-calm/);
  assert.match(council.nexts, /<p class="ans-calm end"><b>In danger\? <a href="tel:911">Call 911\.<\/a><\/b>.*href="tel:988".*href="tel:211".*<\/p>$/);
  for (const subject of ["eviction", "food-help", "housing-help", "elder-abuse"]) {
    const { answer, nexts } = await page(subject);
    assert.match(answer, /^<p class="ans-calm"><b>In danger\? <a href="tel:911">/, subject);
    assert.doesNotMatch(nexts, /ans-calm/, subject);
  }
  // In the language of the message, and with the ear's own line there is no second one.
  assert.match(text(await ask("necesito saber donde esta la oficina de impuestos en Bend, Oregon")), /^¿Hay peligro\? Llama al 911\. .*988, oprime 2\. .*211\./);
  assert.doesNotMatch(answerHtml(await ask("my husband hits me and im scared to go home, Bend, Oregon")), /ans-calm/);
});
test("a place that isn't sure is asked for, and never guessed", async () => {
  // They said that it is a city, and Oregon is none.
  const city = await ask("OR city zoning thing about the fence");
  assert.notEqual(city.place?.id, "or");
  // A word that stands by itself, and later the county of that name, was an error once.
  for (const q of ["orange juice in orange county", "warren buffett in warren county", "bend it like beckham in bend"])
    assert.ok((await ask(q)).kind, q);
});
test("what somebody tells is no street address, and a street stays on the page", () => {
  for (const q of [
    "im 16 and my mom changed the locks, laredo tx",
    "im 14 and scared of my stepdad, laredo tx",
    "16 and pregnant, laredo tx",
    "my kid is 3 and he swallowed a battery, lansing mi",
  ]) {
    assert.deepEqual(withoutStreet(q), { words: q });
    assert.equal(besideStreet(q), q);
  }
  assert.deepEqual(withoutStreet("12 Oak St he wont let me out"), { words: "he wont let me out" });
  assert.match(besideStreet("im 16 dr wont see me tampa fl"), /wont see me tampa fl/);
  for (const q of ["129 N 2nd St, Yakima WA 98901", "200 The Embarcadero, San Francisco, CA", "1500 I St NW, Washington, DC", "1234 US Highway 19 N, Clearwater FL", "88 Old Mill Rd"])
    assert.deepEqual(withoutStreet(q), { address: q });
  for (const q of ["he took my keys, im at 12 Oak St", "im 17 and i live at 129 N 2nd St, Yakima WA", "41 Kids Way, Boise, ID"])
    assert.doesNotMatch(JSON.stringify(withoutStreet(q).words ?? ""), /\b(?:12|129|41)\b/, q);
});
test("whatever breaks in the server ends in a screen", async () => {
  const kept = [];
  const broken = new Proxy(env, { get: (o, k) => (k === "DB_us" ? { prepare() { throw new TypeError("Cannot read properties of undefined"); } } : k === "BOX" ? "tap" : o[k]) });
  const ctx = { waitUntil: (p) => kept.push(p), passThroughOnException() {} };
  const said = await answer(
    new Request("http://localhost/answer", { method: "POST" }),
    { ...broken, DB_us: broken.DB_us, LIVE: { prepare: () => ({ bind: () => ({ run: async () => {} }) }) } },
    ctx,
    { key: "x", analysis: async () => true },
    new TextEncoder().encode(JSON.stringify({ q: "police in Bend, Oregon" })),
  );
  assert.equal(said.status, 200);
  const a = await said.json();
  assert.equal(text(a), `${CALLS} That didn’t work just now. Try again.`);
  await Promise.all(kept);
});
test("over the web it is this setting", async () => {
  const url = process.env.TEST_URL;
  if (!url) return;
  const a = await (await fetch(new URL("/answer", url), { method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": "10.9.0.1" }, body: JSON.stringify({ q: "how many people live in Bend, Oregon" }) })).json();
  assert.deepEqual([a.kind, a.offers[0].link], ["unsure", "/or/bend/ask/people"]);
});

test("a cry for help is heard while a list of places is on the screen", async () => {
  const list = await ask("crime in springfield");
  assert.equal(list.kind, "choose");
  for (const said of [
    "mi hijo se puso morado mientras comía",
    "the foster house I'm in locks the fridge",
    "my husband hit me",
    "something is burning inside the wall and the outlet is black who comes for that",
  ]) {
    const alone = await ask(said);
    assert.equal(alone.kind, "urgent", said);
    // The page sends along what it takes for a place in the words, such as Michigan for "mi".
    for (const more of [{}, { pick: "mi" }, { pick: "ca/foster-city" }])
      assert.deepEqual(await ask("crime in springfield", { said, ...more }), alone, said);
  }
  // Whoever only says where gets their question answered.
  for (const said of ["Illinois", "the one in Ohio", "the other one in Maine", "no, the other one in Vermont", "62701", "Springfield, MO"])
    assert.notEqual((await ask("crime in springfield", { said })).kind, "urgent", said);
});

test("a cry for help is heard where the box knows the place, too", async () => {
  for (const q of ["someone is breaking in right now", "lost my job lost my wife"]) {
    const alone = await ask(q);
    assert.equal(alone.kind, "urgent", q);
    for (const more of [{ place: "or/bend" }, { place: "or/bend", last: "/or/bend/ask/crime" }, { last: "/or/bend/ask/police" }])
      assert.deepEqual(await ask(q, more), alone, `${q} ${JSON.stringify(more)}`);
  }
  // Whoever asks about burglaries on a town's page gets no hotline.
  for (const q of ["how many burglaries were there", "how many people work for the city", "is it safe to live here"])
    assert.notEqual((await ask(q, { place: "or/bend", last: "/or/bend/ask/crime" })).kind, "urgent", q);
});
