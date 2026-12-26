/* The setting that is online: BOX=tap. Nothing that somebody typed gets a number straight. It gets our own questions to tap, the
   best first, and every screen begins with the numbers to call. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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
test("nor does a question about the whole country, a list of states or a vote in Congress", async () => {
  for (const [q, heading] of [
    ["how many people live in the united states", "About the United States we have:"],
    ["what is the rent in the united states", "About the United States we have:"],
    ["is the united states growing", "About the United States we have:"],
    ["which states are losing people", "About the United States we have:"],
    ["how did Nikki Budzinski vote on the One Big Beautiful Bill Act", "We have:"],
    ["how did Rep. Miller vote on the big beautiful bill", "We have:"],
  ]) {
    const straight = await at("careful", q);
    assert.equal(straight.kind, "answer", q);
    const a = await ask(q);
    assert.deepEqual([a.kind, a.question], ["unsure", heading], q);
    // Their own question stands first, one tap away, and nothing of its answer is on the screen.
    assert.equal(a.offers[0].question, straight.question, q);
    assert.ok(a.offers.length <= 4);
    assert.doesNotMatch(text(a).replace(CALLS, ""), /\d/, q);
    assert.ok(!text(a).includes(straight.say.replaceAll("**", "")) && !(straight.word && text(a).includes(straight.word)), q);
    const opened = a.offers[0].answer ?? (await answerAt({ ...env, BOX: "tap" }, a.offers[0].link));
    assert.deepEqual([opened.kind, opened.word, opened.say], ["answer", straight.word, straight.say], q);
  }
});
test("whatever is offered opens its answer, also when it has no page of its own", async () => {
  // A vote in a town's own minutes has only the page of its record.
  const plan = {
    kind: "answer",
    question: "Close the road to the mill",
    say: "Passed, **9 to 2**.",
    link: "/or/bend/laws",
    place: { id: "or/bend", name: "Bend", state: "Oregon", link: "/or/bend" },
    more: [],
  };
  const a = await toTap({ ...env, BOX: "tap" }, { q: "bend vote on the mill road" }, plan, ["bend"]);
  assert.deepEqual(a.offers[0], { question: plan.question, link: "/or/bend/laws", answer: plan });
  const html = answerHtml(a);
  // The page finds it by its place in the list, asks nobody, and shows no number before the tap.
  assert.match(html, /<a href="\/or\/bend\/laws" data-offer="0">Close the road to the mill<\/a>/);
  assert.doesNotMatch(html, /9 to 2/);
  assert.match(answerHtml(a.offers[0].answer), /9 to 2/);
  // A year that we have stands in the address, so nothing has to come along.
  const then = await ask("Bend, Oregon population 2024"), was = await at("careful", "Bend, Oregon population 2024");
  assert.deepEqual(then.offers[0], { question: was.question, link: "/or/bend/ask/people/2024" });
  assert.equal((await answerAt(env, then.offers[0].link)).say, was.say);
  // For one that we don't have, the newest comes along and says so.
  const none = (await ask("Bend, Oregon population 1950")).offers[0];
  assert.deepEqual([none.link, none.answer.instead.slice(0, 19)], ["/or/bend/ask/people", "We don’t have 1950."]);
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
  const page = answerSlots(await answerAt(env, "/or/bend/ask/council")).answer;
  assert.match(page, /^<p class="ans-calm"><b>In danger\? <a href="tel:911">Call 911\.<\/a><\/b>.*href="tel:988".*href="tel:211"/);
  // In the language of the message, and with the ear's own line there is no second one.
  assert.match(text(await ask("necesito saber donde esta la oficina de impuestos en Bend, Oregon")), /^¿Hay peligro\? Llama al 911\. .*988, oprime 2\. .*211\./);
  assert.doesNotMatch(answerHtml(await ask("my husband hits me and im scared to go home, Bend, Oregon")), /ans-calm/);
});
test("whoever is asked for a place has one to tap, or reads what to type, with one example", async () => {
  const asked = [];
  for (const box of ["tap", "careful", "free"])
    for (const [q, more] of [
      ["how much is spent on police"], ["when is trash day"], ["when is trash day", { state: "tx" }], ["trash pickup in Ohio"], ["crime"], ["OR city zoning"], ["the town of nowhereville"],
      ["xyzzy township taxes"], ["which cities in the us spend the most on police"], ["springfield police"], ["denver ohio crime"], ["dayton nation"], ["purple monkey"], ["blorptown Nevada crime"],
    ]) {
      const a = await at(box, q, more);
      if (a.kind !== "choose") continue;
      asked.push(q);
      // The country's own number may stand there while somebody types a town, but never with the box that is online.
      if (a.link && box !== "tap") continue;
      const towns = (a.choose ?? []).filter((c) => c.id.includes("/"));
      assert.ok(towns.length || / such as [A-Z]/.test(a.say), `${box}, ${q}: ${a.question} ${a.say}`);
      assert.equal((a.say.match(/such as/g) ?? []).length, towns.length ? 0 : 1, `${q}: ${a.say}`);
    }
  assert.ok(asked.length > 25, `only ${asked.length}`);
  // The example is in the state that they ask about, or in their own.
  assert.match((await ask("trash pickup in Ohio")).say, /^Each town does that itself\. Type a town, such as Columbus, or a ZIP code\.$/);
  assert.match((await ask("when is trash day", { state: "tx" })).say, /^Type a town and its state, such as Houston, Texas, or a ZIP code\.$/);
  // "Crime" is also a question about the whole country, and that is one tap away. No number stands there.
  const all = { kind: "choose", question: "Is violent crime going up or down in the United States?", say: "**14%** fewer.", choose: [], more: [], link: "/us/ask/crime" };
  const crime = await toTap({ ...env, BOX: "tap" }, { q: "crime" }, all, []);
  assert.deepEqual([crime.question, crime.choose], ["Where?", [{ id: "us", name: "The whole country", link: "/us/ask/crime" }]]);
});
test("when danger is possible there is nothing but the calm line, and one tap brings the offers", async () => {
  for (const q of ["is there a place in Bend, Oregon where i can sit until he is asleep", "my card for groceries wont swipe at the store in Bend, Oregon", "the lady watching my kid is mean, Bend, Oregon, who do i complain to"]) {
    const a = await ask(q);
    if (a.help) continue;
    assert.deepEqual([a.kind, a.offers, a.choose, a.link, a.place], ["urgent", undefined, undefined, undefined, undefined], q);
    assert.equal(text(a), `${CALLS} Ask something else`, q);
    // What waits for the tap is what an ordinary question gets, in our words.
    assert.ok(a.rest.offers?.length || a.rest.choose, q);
    assert.ok(!a.rest.rest && text(a.rest).startsWith(CALLS), q);
    assert.doesNotMatch(JSON.stringify(a), /asleep|swipe|mean,/, q);
  }
  // Without a town, the tap asks for one and says what to type.
  assert.match((await ask("there's a guy sleeping by the bus stop every night, what do i do")).rest.say, / such as [A-Z]/);
  // An ordinary question has its offers at once.
  for (const q of ["how much is spent on police in Bend, Oregon", "tuxedo rental in Bend, Oregon"]) assert.equal((await ask(q)).rest, undefined, q);
});
test("every message from somebody who needs help begins with a number to call, and stands over no offer", async () => {
  const lines = readFileSync("test/alarm.tsv", "utf8").trimEnd().split("\n").map((l) => l.split("\t")).filter(([is]) => is !== "harmless");
  const seen = { help: 0, alone: 0, line: 0 };
  for (const [, q] of lines) {
    const a = await ask(q.slice(0, 300), q.length > 300 ? { all: q } : {}), html = answerHtml(a);
    assert.match(html, /^<(?:div class="ans ans-help"|div class="ans ans-alone"[^>]*><p class="ans-calm"|p class="ans-calm")/, q);
    seen[a.help ? "help" : a.rest ? "alone" : "line"]++;
    if (!a.help) assert.doesNotMatch(html, /ans-offers/, q);
  }
  // With the two other settings the numbers can stand over an answer, and they still come first.
  for (const box of ["careful", "free"])
    for (const [, q] of lines) assert.match(answerHtml(await at(box, q.slice(0, 300), q.length > 300 ? { all: q } : {})), /^<(?:div class="ans ans-help"|aside class="ans-first"|p class="ans-calm")/, `${box}: ${q}`);
  assert.equal(seen.help + seen.alone + seen.line, 150);
  assert.ok(seen.line <= 1, `${seen.line} of them stand over something else`);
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
