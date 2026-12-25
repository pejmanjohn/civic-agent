import assert from "node:assert/strict";
import { createServer } from "node:http";
import { setTimeout as delay } from "node:timers/promises";
import { after, test } from "node:test";
import { url, connect } from "./client.mjs";
import { liveDb } from "./live-db.mjs";

const pull = (id, step, number, more = {}) => ({
  id,
  place: id.slice(0, id.lastIndexOf("/")),
  name: "Name from the registry",
  record: id.split("/").at(-1).split("-")[0],
  step,
  since: "2026-12-24T10:00:00Z",
  lat: 44.05,
  lon: -123.1,
  pull: number,
  ...more,
});
const written = {
  at: "2026-12-24T18:00:00Z",
  counts: { lit: 6205, states: 7, sources: 110, people: 9, sent_7d: 3, merged_7d: 2, hours_to_merge: 20.5 },
  now: [
    pull("or/eugene/budget-2027", "sent", 12),
    pull("or/salem/budget", "checked", 13),
    { id: "../../etc/passwd", step: "sent" },
    pull("or/bend/budget", "stolen", 14),
  ],
  new: [{ id: "id/boise/budget", name: "Boise, Idaho", lights: 1, steps: {}, by: "a-person" }],
  fixed: [],
  readers_wanted: 14,
};
let answer = () => JSON.stringify(written);
let asked = 0;
const github = createServer((_, response) => {
  asked++;
  const body = answer();
  response.writeHead(body ? 200 : 503).end(body);
}).listen(Number(url.port) - 4 + 50, "127.0.0.1");
after(() => github.close());
const get = async (path, ip = "10.9.0.1") =>
  fetch(new URL(path, url), { headers: { "CF-Connecting-IP": ip } }).then(async (r) => ({
    headers: r.headers,
    ...(await r.json()),
  }));

const { call } = await connect();
test("live.json joins the workflow's file with holds, and outlives GitHub", async () => {
  const db = liveDb();
  const today = new Date().toISOString().slice(0, 10);
  const ask = db.prepare("INSERT INTO asked VALUES(?,?,?,?)");
  ask.run("id/riggins", "budget", today, 42);
  ask.run("id/riggins", "audits", today, 4);
  ask.run("id/riggins", "taxes", "2026-01-01", 90);
  const hold = await get("/next/or/bend/budget");
  assert.equal(hold.take.id, "or/bend/budget");
  // Somebody sent Eugene's. It is offered to nobody, though the folder has a longer name.
  const eugene = await get("/next/or/eugene/budget", "10.9.0.2");
  assert.notEqual(eugene.take.id, "or/eugene/budget");
  assert.deepEqual(
    eugene.busy.find((b) => b.id === "or/eugene/budget"),
    { id: "or/eugene/budget", state: "sent", since: "2026-12-24T10:00:00Z" },
  );
  const read = await get("/next?for=salem,+oregon&kind=check", "10.9.0.3");
  assert.deepEqual([read.take.id, read.take.pull], ["or/salem/budget", 13]);
  const small = await get("/next/id/riggins", "10.9.0.4");
  // Somebody only opened the address. That isn't work, so the map doesn't show it.
  await get("/next/id/nampa", "10.9.0.5");
  for (const { take } of [hold, eugene, small, read])
    assert.equal((await get(`/next?token=${take.token}&begun=${take.id}`)).begun, take.id);
  assert.ok([small.take, small.or].some((i) => i.id === "id/riggins/budget" && i.asked === 42));

  const live = await get("/live.json");
  assert.match(live.headers.get("cache-control"), /max-age=60/);
  assert.deepEqual(live.counts, { ...written.counts, started_7d: 3 });
  assert.deepEqual(
    live.now.map((n) => [n.id, n.step]).sort(),
    [
      ["or/eugene/budget-2027", "sent"],
      ["or/salem/budget", "checked"],
      ["or/bend/budget", "held"],
      [eugene.take.id, "held"],
      [small.take.id, "held"],
    ].sort(),
  );
  const bend = live.now.find((n) => n.id === "or/bend/budget");
  assert.deepEqual(
    [bend.name, bend.place, bend.record, bend.pull],
    ["Bend, Oregon", "or/bend", "budget", null],
  );
  assert.ok(Math.abs(bend.lat - 44) < 1);
  assert.equal(live.new[0].id, "id/boise/budget");
  assert.equal(live.readers_wanted, 14);
  // Four is too few to show, and last January is too long ago.
  assert.deepEqual(live.asked, [
    { id: "id/riggins/budget", place: "id/riggins", name: "Riggins, Idaho", record: "budget", times: 42 },
  ]);
  assert.doesNotMatch(JSON.stringify(live), /token|passwd/);
  const before = asked;
  await get("/live.json");
  assert.equal(asked, before);

  const place = await call("place", { place: "id/riggins" });
  assert.equal(place.wanted.find((i) => i.id === "id/riggins/budget").asked_in_30_days, 42);
  assert.equal(
    (await call("place", { place: "or/eugene" })).wanted.find((i) => i.id === "or/eugene/budget").state,
    "sent",
  );

  answer = () => "";
  await delay(61000);
  const later = await get("/live.json");
  assert.ok(asked > before);
  assert.deepEqual(later.counts, live.counts);
  assert.ok(later.now.some((n) => n.id === "or/salem/budget"));
  assert.equal(live.new[0].by, "a-person");
  assert.equal(later.new[0].by, null);
  db.close();
});
