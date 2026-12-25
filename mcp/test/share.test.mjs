import assert from "node:assert/strict";
import { inflateSync } from "node:zlib";
import { test } from "node:test";
import { url } from "./client.mjs";

const get = (path, init) => fetch(new URL(path, url), init);

test("a place has a picture of its own, drawn when somebody asks", async () => {
  const said = await get("/card/or/eugene.png");
  assert.equal(said.status, 200);
  assert.equal(said.headers.get("content-type"), "image/png");
  assert.match(said.headers.get("cache-control"), /s-maxage=86400/);
  const png = Buffer.from(await said.arrayBuffer());
  assert.equal(png.subarray(1, 4).toString(), "PNG");
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630]);
  assert.ok(png.length < 60_000, `${png.length} bytes`);
  let data = Buffer.alloc(0);
  for (let at = 8; at < png.length; at += 12 + png.readUInt32BE(at))
    if (png.subarray(at + 4, at + 8).toString() === "IDAT") data = Buffer.concat([data, png.subarray(at + 8, at + 8 + png.readUInt32BE(at))]);
  const rows = inflateSync(data);
  assert.equal(rows.length, 1201 * 630);
  assert.ok(new Set(rows).size > 20, "nothing is drawn on it");
});

test("nothing else can be drawn", async () => {
  for (const path of ["/card/or/nowhere-at-all.png", "/card/or.png", "/card/../or/eugene.png", "/card/or/eugene.svg", "/card/or/eugene/budget/2027.png"])
    assert.equal((await get(path)).status, 404, path);
  assert.equal((await get("/card/or/eugene.png", { method: "POST" })).status, 404);
});
