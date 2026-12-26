/* What a box shows for the letters typed so far. It is the first thing that somebody does here. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { url } from "./client.mjs";

const find = async (q, state) =>
  (
    await (
      await fetch(new URL("/find", url), {
        method: "POST",
        headers: { "Content-Type": "application/json", "CF-Connecting-IP": "10.7.0.9" },
        body: JSON.stringify({ q, ...(state && { state }) }),
      })
    ).json()
  ).places.map((p) => p.id);
const typing = async (q, more = {}) =>
  (
    await fetch(new URL("/answer", url), {
      method: "POST",
      headers: { "Content-Type": "application/json", "CF-Connecting-IP": "10.7.0.9" },
      body: JSON.stringify({ q, typing: true, ...more }),
    })
  ).json();

test("half a name brings up the place, and not a shorter name in it", async () => {
  for (const [q, id, state] of [
    ["Mercer islan", "wa/mercer-island", "wa"],
    ["mercer i", "wa/mercer-island"],
    ["new yor", "ny/new-york"],
    ["kansas cit", "mo/kansas-city"],
    ["los angele", "ca/los-angeles"],
    ["san francis", "ca/san-francisco"],
    ["salt lak", "ut/salt-lake-city"],
    ["seattl", "wa/seattle"],
  ]) {
    assert.equal((await find(q, state))[0], id, q);
    assert.equal((await typing(q, { state })).place?.id, id, `${q}, in the box for questions`);
  }
  assert.ok(!(await find("Mercer islan")).includes("pa/mercer"));
});

test("a whole name stays first, except before a larger place in the reader's own state", async () => {
  assert.equal((await find("Mercer"))[0], "pa/mercer");
  assert.ok((await find("Mercer")).includes("wa/mercer-island"));
  assert.equal((await find("Mercer", "wa"))[0], "wa/mercer-island");
  assert.equal((await find("Auburn", "me"))[0], "me/auburn");
  assert.equal((await find("Portland"))[0], "or/portland");
});

test("the state can follow the name, half typed or whole", async () => {
  for (const [q, id] of [["Jackson mi", "mi/jackson"], ["Portland o", "or/portland"], ["Portland, ME", "me/portland"], ["fort worth, t", "tx/fort-worth"]])
    assert.equal((await find(q))[0], id, q);
});

test("Enter finishes the name, and leaves words alone that only look like one", async () => {
  const enter = async (q) => (await fetch(new URL("/answer", url), { method: "POST", headers: { "Content-Type": "application/json", "CF-Connecting-IP": "10.7.0.9" }, body: JSON.stringify({ q }) })).json();
  assert.equal((await enter("mercer islan")).place?.id, "wa/mercer-island");
  for (const q of ["help me", "school b", "the police"]) assert.notEqual((await enter(q)).kind, "place", q);
});
