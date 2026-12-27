/* The box on the page of a place. Whoever asks there gets a reply about that place, the list shows what Enter would, and only
   what uses every word opens by itself. The box on the home page doesn't know any of it. */
import assert from "node:assert/strict";
import test from "node:test";
import { answerAt, answerTo, typedIn } from "../src/answer.ts";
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
