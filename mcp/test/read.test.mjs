import assert from "node:assert/strict";
import { test } from "node:test";
import { url } from "./client.mjs";
import { liveDb } from "./live-db.mjs";
import { matches, typed } from "../src/numbers.ts";

const origin = url.origin;
const source = "id/boise/budget";
const police = "id/boise|approved|Police|FY2027";
let address = 0;
async function read(body, headers = {}) {
  const response = await fetch(new URL("/read", url), {
    method: "POST",
    body: typeof body === "string" ? body : JSON.stringify(body),
    headers: {
      "Content-Type": "application/json",
      Origin: origin,
      "CF-Connecting-IP": "10.2.0." + address++,
      ...headers,
    },
  });
  return [response.status, await response.json()];
}
test("what a person types is compared the way a person means it", () => {
  const same = (text, ours) => {
    const said = typed(text);
    return !!said?.sure && matches(said, ours);
  };
  for (const text of [
    "41,210",
    "$41,210",
    "41210",
    "41,210,000",
    "$ 41,210,000.00",
    "41,210 thousand",
    "41.21 million",
    "$41.2 million",
  ])
    assert.ok(same(text, [41210, 1000]), text);
  for (const text of [
    "41,120",
    "412,100,000",
    "(41,210)",
    "-41,210",
    "41 million",
    "41.3 million",
    "4,1210",
    "forty",
    "",
    "1e9",
    "NaN",
  ])
    assert.ok(!same(text, [41210, 1000]), text);
  for (const text of [
    "(27,077,168)",
    "-27,077,168",
    "$(27,077,168)",
    "($27,077,168)",
    "27,077,168-",
    "−27,077,168",
  ])
    assert.ok(same(text, [-27077168, 1]), text);
  assert.ok(!same("27,077,168", [-27077168, 1]));
  assert.ok(same("1.07663", [1.07663, 1]) && !same("1.0766", [1.07663, 1]));
  assert.ok(same("12.3", [12.3, 1000]) && same("12,300", [12.3, 1000]));
});
test("a right number, a wrong one and nonsense each get their answer", async () => {
  assert.deepEqual(await read({ source, figure: police, answer: "41,210,000" }), [
    200,
    { same: true, times: 1 },
  ]);
  assert.deepEqual(await read({ source, figure: police, answer: "$41,210" }), [
    200,
    { same: true, times: 2 },
  ]);
  assert.deepEqual(await read({ source, figure: police, answer: "41,120" }), [200, { same: false }]);
  assert.equal((await read({ source, figure: police, answer: "no idea" }))[0], 400);
  // A spreadsheet's cell, a figure that isn't there, a source that isn't there, and a name every object has.
  for (const figure of ["id/boise|approved|Parks|FY2027", "id/boise|approved|Fire|FY2027", "constructor"])
    assert.equal((await read({ source, figure, answer: "5" }))[0], 404, figure);
  assert.equal((await read({ source: "id/nampa/budget", figure: police, answer: "5" }))[0], 404);
  assert.equal((await read({ source: "../../x", figure: police, answer: "5" }))[0], 400);
  assert.equal((await read({ source, figure: police, answer: "5", name: "A. Person" }))[0], 400);
  assert.equal((await read("{"))[0], 400);
  const db = liveDb();
  const rows = db.prepare("SELECT * FROM readings ORDER BY answer").all();
  assert.deepEqual(
    rows.map((r) => Object.values(r)),
    [
      [source, police, new Date().toISOString().slice(0, 10), "41120", 1],
      [source, police, new Date().toISOString().slice(0, 10), "41210000", 2],
    ],
  );
  // Somebody else read the same wrong number yesterday.
  db.prepare("INSERT INTO readings VALUES(?,?,?,?,1)").run(source, police, "2026-12-01", "41120");
  db.close();
  const page = await (await fetch(new URL("/read?source=" + source, url))).json();
  assert.deepEqual(page, { source, figures: { [police]: { same: 2, different: 2 } } });
  const { differ } = await (await fetch(new URL("/read?differ=1", url))).json();
  assert.deepEqual(differ, [
    { source, figure: police, answer: "41120", times: 2, days: 2, ours: "41210000" },
  ]);
});
test("only our own pages can send, and one address can't send many", async () => {
  const body = { source, figure: police, answer: "41,210" };
  assert.equal((await read(body, { Origin: "https://example.net" }))[0], 403);
  const bare = await fetch(new URL("/read", url), {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json" },
  });
  assert.equal(bare.status, 403);
  assert.equal((await read(body, { "Content-Type": "text/plain" }))[0], 415);
  assert.equal((await read({ ...body, answer: "1".repeat(3000) }))[0], 413);
  const many = [];
  for (let i = 0; i < 22; i++)
    many.push((await read({ ...body, answer: "7" }, { "CF-Connecting-IP": "10.3.0.1" }))[0]);
  assert.ok(many.includes(429) && many[0] === 200);
});
