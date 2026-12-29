import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { test } from "node:test";
import { url } from "./client.mjs";
import { liveDb } from "./live-db.mjs";

let n = 0;
/** Each question comes from somewhere else, so that these tests don't use up one visitor's minute. */
const from = () => ({ "CF-Connecting-IP": `10.31.0.${++n % 250}` });
const post = (body, headers = from()) =>
  fetch(new URL("/answer", url), {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
const ask = async (q, more = {}) => {
  const response = await post({ q, ...more });
  assert.equal(response.status, 200, q);
  return response.json();
};
const at = (path) => fetch(new URL(path, url), { headers: from() });

test("a question gets our question, a short answer, an address and what to ask next", async () => {
  const a = await ask("how much do the cops cost in Bend, Oregon");
  assert.equal(a.kind, "answer");
  assert.equal(a.question, "How much does Bend spend on police?");
  assert.match(a.say, /^\*\*\$[\d,]+\*\* for each resident, or \$/);
  assert.equal(a.link, "/or/bend/ask/police");
  assert.equal(a.picture, "/card/or/bend/ask/police.png");
  assert.deepEqual([a.place.id, a.place.state, a.place.link], ["or/bend", "Oregon", "/or/bend"]);
  assert.ok(a.source.name && a.source.url && a.as_of);
  assert.ok(
    a.more.length >= 3 && a.more.every((m) => m.question && m.link.startsWith("/") && m.link !== a.link),
  );
});
test("an address opens as the same answer, and one that is made up isn't there", async () => {
  const typed = await ask("Bend, Oregon police spending");
  const response = await at(typed.link + ".json");
  assert.equal(response.status, 200);
  assert.match(response.headers.get("cache-control"), /s-maxage=86400/);
  assert.deepEqual(await response.json(), typed);
  for (const path of [
    "/or/bendd/ask/police",
    "/or/bend/ask/horses",
    "/or/bend/ask/police/most-horses",
    "/or/bend/ask/police/or/made-up",
    "/or/bend/ask/police/or/bend",
    "/or/ask/police/most-cities-over-123456",
    "/or/bend/ask/police-over-time/or/eugene",
  ]) {
    const none = await at(path + ".json");
    assert.equal(none.status, 404, path);
    assert.equal(none.headers.get("cache-control"), "no-store", path);
  }
});
test("an answer has a page and a picture at its own address", async () => {
  const a = await ask("how much do the cops cost in Bend, Oregon");
  const page = await at(a.link);
  assert.equal(page.status, 200);
  assert.match(page.headers.get("cache-control"), /s-maxage=86400/);
  const html = await page.text();
  assert.ok(html.includes(`<title>${a.question} | civic.sh</title>`));
  assert.ok(html.includes(`<link rel="canonical" href="https://civic.sh${a.link}">`));
  assert.match(html, new RegExp(`property="og:image" content="https://civic.sh${a.picture}"`));
  assert.match(
    html,
    new RegExp(`name="description" content="${a.say.replaceAll("**", "").replace(/[$.]/g, "\\$&")}`),
  );
  assert.match(html, /<body class="lamplit">/);
  assert.ok(!html.includes("noindex"));
  assert.equal(html.match(/<h1/g).length, 1);
  // Two questions, and the way from one answer to the whole town.
  for (const m of a.more.slice(0, 2)) assert.ok(html.includes(`href="${m.link}"`), m.link);
  assert.match(html, new RegExp(`<a href="${a.place.link}">Everything about `));
  const picture = await at(a.picture);
  assert.deepEqual([picture.status, picture.headers.get("content-type")], [200, "image/png"]);
  const png = Buffer.from(await picture.arrayBuffer());
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630]);
  // With a slash at the end, or something after a question mark, it is the same page.
  for (const same of [a.link + "/", a.link + "?q=zebracorn"])
    assert.equal(await (await at(same)).text(), html);
  const head = await fetch(new URL(a.link, url), { method: "HEAD", headers: from() });
  assert.deepEqual([head.status, await head.text()], [200, ""]);
});
test("the page for what isn't here says so and stays out of search engines", async () => {
  const a = await ask("what is the approved budget of Marfa, Texas");
  const html = await (await at(a.link)).text();
  assert.match(html, /<body class="night">/);
  assert.match(html, /<meta name="robots" content="noindex">/);
  assert.ok(html.includes(`<link rel="canonical" href="https://civic.sh${a.link}">`));
  assert.ok(html.includes("Help build civic.sh. Add the budget for Marfa, Texas. Start here: https://civic.sh/start"));
  assert.equal((await at(a.picture)).status, 200);
});
test("an address that is made up has no page and no picture", async () => {
  for (const path of [
    "/or/bendd/ask/police",
    "/or/bend/ask/horses",
    "/or/bend/ask/police/most-horses",
    "/or/bend/ask/police/or/made-up",
    "/or/bend/ask/<b>police",
    "/or/bend/ask/police/%22%3E%3Cscript%3E",
  ]) {
    const page = await at(path);
    assert.equal(page.status, 404, path);
    assert.ok(!/horses|made-up|<b>|<script/.test(await page.text()), path);
    assert.equal((await at("/card" + path + ".png")).status, 404, path);
  }
  for (const path of ["/or/bend/ask/police.png", "/card/or/bend/ask/police", "/card/or/bend/ask/police.json"])
    assert.equal((await at(path)).status, 404, path);
});
test("who sits in the state's legislature, or who knows when we don't", async () => {
  const split = await ask("who is the state senator for Spokane, Washington");
  assert.equal(split.question, "Who represents Spokane in the Washington legislature?");
  assert.match(split.say, /^It depends on the address\. Spokane is split between \*\*two\*\* districts\.$/);
  assert.equal(split.link, "/wa/spokane/ask/legislature");
  assert.deepEqual(await (await at(split.link + ".json")).json(), split);
  const one = await ask("who represents District 6 in the Washington State Senate");
  assert.match(one.say, /^District 6 of the Washington State Senate: Di Upper\.$/);
  const all = await (await at("/wa/bellevue/ask/legislature.json")).json();
  assert.match(all.say, /^In the Senate: \*\*Ana Upper\*\*\. In the House: \*\*Bo Lower and Cy Lower\*\*\.$/);
  const none = await ask("who is the state senator for Bend, Oregon");
  assert.equal(none.kind, "missing");
  assert.equal(none.missing.who, "The Oregon legislature");
  assert.match(none.missing.url, /^https:/);
  assert.match(none.missing.ask, /^Help build civic\.sh for Oregon\. Start here: https:/);
  // On a place's own page, "my" is about that place.
  assert.equal((await ask("who is my state senator", { place: "or/bend" })).link, "/or/bend/ask/legislature");
  assert.equal((await ask("who is my state senator")).kind, "choose");
  const votes = await ask("how did Spokane's state senators vote on the budget");
  assert.deepEqual([votes.kind, votes.missing.who], ["missing", "The Washington legislature"]);
});
test("how a town voted isn't how many people voted", async () => {
  const a = await ask("how did Bend, Oregon vote");
  assert.deepEqual([a.kind, a.missing.record], ["missing", "elections"]);
  assert.match((await ask("how did my neighbor vote")).say, /^Ballots are secret/);
});
test("nothing somebody typed comes back or is kept", async () => {
  const words = ["zebracorn", "quixotical"];
  for (const q of [
    `how much does Bend, Oregon spend on police ${words[0]} ${words[1]}`,
    `${words[0]} audit in Bend, Oregon ${words[1]}`,
    `${words[0]} ${words[1]}`,
  ])
    for (const more of [{}, { place: "or/bend" }, { typing: true }]) {
      const response = await post({ q, ...more });
      assert.equal(response.headers.get("cache-control"), "no-store");
      const text = await response.text();
      for (const word of words) assert.ok(!text.toLowerCase().includes(word), text.slice(0, 300));
    }
  await delay(300);
  const db = liveDb();
  for (const table of ["asked", "trouble"])
    for (const row of db.prepare(`SELECT * FROM ${table}`).all())
      for (const word of words) assert.ok(!JSON.stringify(row).toLowerCase().includes(word));
});
test("what isn't here is a plain no, with who has it and the line that adds it", async () => {
  const a = await ask("what is the approved budget of Marfa, Texas");
  assert.equal(a.kind, "missing");
  assert.equal(a.question, "The approved budget of Marfa");
  assert.equal(a.say, "We don’t have the approved budget of Marfa.");
  assert.equal(a.missing.who, "The City of Marfa");
  assert.equal(a.missing.record, "budget");
  assert.match(
    a.missing.ask,
    /^Help build civic\.sh\. Add the budget for Marfa, Texas\. Start here: https:/,
  );
  // Lists of payments can hold private names, so nobody is asked to add them.
  const paid = await ask("list of vendor payments in Marfa, Texas");
  assert.deepEqual([paid.kind, paid.missing.record, paid.missing.ask], ["missing", "", ""]);
  // Narrower than anything here: the whole is offered by its own name, and not as the answer.
  const part = await ask("Bend, Oregon police overtime spending");
  assert.equal(part.kind, "unsure");
  assert.equal(part.question, "We’re not sure what you’re asking.");
  assert.equal(part.say, "About Bend we have:");
  assert.ok(part.offers.some((o) => o.question === "How much does Bend spend on police?"));
});
test("what nothing here is about gets our own questions, and no office as a guess", async () => {
  // A thing with no name of its own here, and no row in offices.ts.
  for (const q of [
    "tuxedo rental in Bend, Oregon",
    "tennis racket repair in Bend, Oregon",
    "how old is city hall in Bend, Oregon",
    "my internet is out in Bend, Oregon",
    "what do most people do for work in Bend, Oregon",
  ]) {
    const a = await ask(q);
    assert.deepEqual(
      [a.kind, a.question, a.near, a.missing, a.more, a.place.id],
      ["unsure", "We’re not sure what you’re asking.", undefined, undefined, [], "or/bend"],
      q,
    );
    assert.ok(a.offers.length <= 4 && !/City Hall|may\b/.test(JSON.stringify(a)), q);
  }
  // Its subject was asked, so that is among our questions. The number doesn't stand there as if it were the answer.
  const night = await ask("crime by the river at night in Bend, Oregon");
  assert.match(night.offers[0].question, /violent crime/);
  const levy = await ask("did the levy pass in Bend, Oregon");
  assert.equal(levy.near, undefined);
});
test("local laws and single schools have a door of their own", async () => {
  for (const q of [
    "can i keep chickens in Bend, Oregon",
    "overnight parking in Bend, Oregon",
    "did Bend, Oregon ban fireworks",
  ]) {
    const a = await ask(q);
    assert.deepEqual(
      [a.question, a.say, a.near],
      ["Local laws in Bend", "We don’t have Bend’s laws.", undefined],
      q,
    );
    assert.equal(a.missing.find, "Bend Oregon code of ordinances");
  }
  assert.match((await ask("rent control in Bend, Oregon")).near.question, /rent/);
  const best = await ask("best schools in Bend, Oregon");
  assert.equal(best.say, "We have school districts, not single schools.");
  assert.equal(best.missing.page, "Look up any public school");
  assert.match(
    (await ask("how many kids go to Mountain View High School in Bend, Oregon")).instead,
    /^We have the whole district, not one school\./,
  );
});
test("Spanish gets one honest sentence in Spanish, and the same door", async () => {
  const a = await ask("donde pago la multa de estacionamiento en Bend, Oregon");
  assert.deepEqual([a.kind, a.lang, a.missing.site, a.more], ["missing", "es", "bendoregon.gov", []]);
  assert.match(a.question, /solo entendemos inglés/);
  // Two words of Spanish in a name aren't a question in Spanish.
  assert.equal((await ask("crime in El Paso, Texas")).lang, undefined);
});
test("a year that isn't here is said, with the years that are", async () => {
  assert.match(
    (await ask("population of Bend, Oregon in 1988, for a school project")).instead,
    /^We don’t have 1988\./,
  );
  assert.match((await ask("population of Bend, Oregon in 1850")).instead, /^We don’t have 1850\./);
});
test("which town or village a home is in is a question for the page with addresses", async () => {
  for (const q of [
    "which school district am i in, Bend Oregon",
    "does my house pay village taxes or town taxes",
  ])
    assert.equal((await ask(q)).link, "/address", q);
});
test("danger and private people are answered before any record is read", async () => {
  assert.deepEqual((await ask("someone is breaking into my house")).say, "Call **911** now.");
  assert.match((await ask("i want to kill myself")).say, /988/);
  for (const q of [
    "who did my neighbor vote for",
    "who lives at 12 Main Street Bend Oregon",
    "how much does jane doe make",
  ]) {
    const a = await ask(q);
    assert.deepEqual([a.kind, a.more.length, a.link], ["missing", 0, undefined], q);
  }
});
test("a street address goes to its own page, and nothing of it comes back", async () => {
  for (const more of [{}, { typing: true }, { place: "or/bend" }]) {
    const response = await post({ q: "is there a bike rack at 2417 Zebracorn St, Bend OR", ...more });
    const text = await response.text();
    assert.ok(!/zebracorn|2417/i.test(text), text);
    assert.deepEqual([JSON.parse(text).kind, JSON.parse(text).link], ["place", "/address"]);
  }
  // Who lives there is still nobody's business.
  for (const q of [
    "who owns the house at 2417 Zebracorn St, Bend OR",
    "who lives at 2417 Zebracorn St Bend OR",
  ])
    assert.equal((await ask(q)).kind, "missing", q);
  // A year and a road aren't an address.
  assert.equal((await ask("2024 spending on roads in Bend, Oregon")).link, "/or/bend/ask/roads");
});
test("a place alone, a subject alone, and a word that isn't finished", async () => {
  const place = await ask("Bend, Oregon");
  assert.equal(place.kind, "place");
  assert.ok(place.more.length >= 3);
  const subject = await ask("crime");
  assert.equal(subject.kind, "choose");
  assert.ok(Array.isArray(subject.choose));
  const here = await ask("police spending", { place: "or/bend" });
  assert.equal(here.link, "/or/bend/ask/police");
  const typing = await ask("Eugen", { typing: true });
  assert.deepEqual([typing.kind, typing.place.id], ["place", "or/eugene"]);
});
test("what isn't a question is refused, and one address can't ask without end", async () => {
  for (const body of [
    "",
    "not json",
    "null",
    "[]",
    { q: "" },
    { q: 5 },
    { q: "x".repeat(301) },
    { q: "police", place: "../etc" },
  ])
    assert.equal((await post(body)).status, 400, JSON.stringify(body).slice(0, 40));
  assert.equal((await fetch(new URL("/answer", url), { method: "DELETE", headers: from() })).status, 405);
  assert.equal((await at("/answer?q=" + encodeURIComponent("Bend, Oregon police"))).status, 200);
  const busy = { "CF-Connecting-IP": "10.32.0.1" };
  let refused = false;
  for (let i = 0; i < 40 && !refused; i++)
    refused = (await Promise.all(Array.from({ length: 8 }, () => post({ q: "Bend" }, busy)))).some(
      (r) => r.status === 429,
    );
  assert.ok(refused);
});
test("the place somebody picks settles it, and the same words go on", async () => {
  const q = "crime in Springfield";
  const first = await ask(q);
  assert.equal(first.kind, "choose");
  for (const { id } of first.choose.slice(0, 3)) {
    const a = await ask(q, { place: id });
    assert.notEqual(a.kind, "choose", id);
    assert.equal(a.place.id, id);
  }
});
test("a name without a government opens whoever runs the ground there, and says so first", async () => {
  const a = await ask("crime in Bethesda, Maryland");
  assert.equal(a.place.id, "md/montgomery-county");
  assert.match(a.instead, /^Bethesda has no city government\. Montgomery County runs it\./);
  // A city of that name in the same state comes first.
  assert.equal((await ask("police in Paradise, California")).place.id, "ca/paradise");
});
