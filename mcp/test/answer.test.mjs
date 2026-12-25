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
  assert.match(a.say, /^\*\*Not yet\.\*\*/);
  assert.equal(a.missing.record, "budget");
  assert.match(a.missing.ask, /^Help me add the budget for Marfa, Texas to civic\.sh\./);
  // Lists of payments can hold private names, so nobody is asked to add them.
  const paid = await ask("list of vendor payments in Marfa, Texas");
  assert.deepEqual([paid.kind, paid.missing.record, paid.missing.ask], ["missing", "", ""]);
  // Narrower than anything here: the whole is offered by its own name, and not as the answer.
  const part = await ask("Bend, Oregon police overtime spending");
  assert.equal(part.kind, "missing");
  assert.equal(part.near.question, "How much does Bend spend on police?");
});
test("danger and private people are answered before any record is read", async () => {
  assert.deepEqual((await ask("someone is breaking into my house")).say, "Call 911 now.");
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
