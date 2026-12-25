import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { test } from "node:test";
import { connect, url } from "./client.mjs";
import { liveDb } from "./live-db.mjs";
import { does, listed, own } from "../src/wanted.ts";

const { call } = await connect();
test("what isn't here is said in two sentences that an agent can go on from", async () => {
  const say =
    /^For Marfa, Texas, civic\.sh doesn’t have the budget yet(?:, [^.]*https?:\S+)?\. To add it, read https:\/\/civic\.sh\/start and open https:\/\/civic\.sh\/next\/tx\/marfa\/budget, which holds it for you while you work\.$/;
  const found = await call("find_data", { query: "What is the approved budget of Marfa, Texas?" });
  assert.match(found.summary, say);
  assert.equal(found.not_here, "budget");
  assert.equal(found.help.paste, "Help me add Marfa, Texas to civic.sh. Start here: https://civic.sh/start");
  assert.match(found.help.send, /^https:\/\/civic\.sh\/send\?place=tx\/marfa&record=budget&link=/);
  const place = await call("place", { place: "tx/marfa", record: "budget" });
  assert.match(place.summary, say);
  const { results } = await call("search", { query: "Marfa, Texas approved budget" });
  assert.match(results[0].title, /Marfa, Texas, civic\.sh doesn’t have the budget/);
  const eugene = await call("place", { place: "or/eugene", record: "audits" });
  assert.match(
    eugene.summary,
    /doesn’t have audits yet, and nobody has found the page, so start at its own site, http:\/\/www\.eugene-or\.gov\. To add it/,
  );
  const paid = await call("place", { place: "tx/marfa", record: "payments" });
  assert.match(paid.summary, /only maintainers load them/);
  assert.doesNotMatch(paid.help.next, /payments/);
  // What the line promises has to work.
  const next = await (
    await fetch(new URL(new URL(found.help.next).pathname, url), {
      headers: { "CF-Connecting-IP": "10.4.0.1" },
    })
  ).json();
  assert.equal(next.take.id, "tx/marfa/budget");
});
test("a place shows three things it needs and how to help", async () => {
  const place = await call("place", { place: "or/eugene" });
  assert.equal(place.wanted.length, 3);
  assert.ok(place.wanted.some((i) => i.id === "or/eugene/budget" && i.state === "nobody has it"));
  assert.ok(place.wanted.every((i) => i.title && i.why && !("asked_in_30_days" in i)));
  assert.equal(
    place.help.paste,
    "Help me add Eugene, Oregon to civic.sh. Start here: https://civic.sh/start",
  );
});
test("a question we can't answer counts the place, the record and the day, once a minute for each address", async () => {
  const words = "zebra crossing outside my house";
  await call("find_data", { query: "Boise, Idaho audit about the " + words });
  await call("find_data", { query: "Boise, Idaho audit about the " + words });
  await call("find_data", { query: "Portland audit" });
  await delay(300);
  const db = liveDb();
  const asked = db.prepare("SELECT * FROM asked").all();
  const audits = asked.filter((a) => a.record === "audits" && !a.place.startsWith("or/"));
  assert.deepEqual(
    audits.map((a) => a.place),
    ["id/boise"],
  );
  assert.ok(audits[0].times <= 2);
  for (const row of asked) {
    assert.deepEqual(Object.keys(row), ["place", "record", "day", "times"]);
    assert.doesNotMatch(JSON.stringify(row), /zebra|127\.0/);
  }
  db.close();
});
test("live.json is valid when the workflow has never written anything", async () => {
  const live = await (await fetch(new URL("/live.json", url))).json();
  assert.deepEqual(Object.keys(live).sort(), "asked at counts fixed new now readers_wanted".split(" "));
  assert.equal(live.counts.hours_to_merge, null);
  assert.equal(live.counts.lit, 0);
  assert.deepEqual([live.new, live.fixed], [[], []]);
});
test("old rows go and a reading's count stays", async () => {
  const db = liveDb();
  const now = Date.now();
  db.prepare("INSERT INTO holds VALUES('old00000','id/boise/laws',?),('new00000','id/boise/laws',?)").run(
    now - 25 * 3600000,
    now,
  );
  for (const [day, times] of [
    ["2026-01-01", 2],
    ["2026-01-02", 3],
    ["", 1],
  ])
    db.prepare("INSERT INTO readings VALUES('id/boise/budget','x',?,'7',?)").run(day, times);
  db.prepare("INSERT INTO asked VALUES('id/boise','laws','2026-01-01',9)").run();
  for (let i = 0; i < 2; i++)
    assert.equal((await fetch(new URL("/cdn-cgi/local/scheduled", url))).status, 200);
  assert.deepEqual(
    db
      .prepare("SELECT token FROM holds WHERE token LIKE '%00000'")
      .all()
      .map((r) => r.token),
    ["new00000"],
  );
  assert.deepEqual(db.prepare("SELECT day,times FROM readings WHERE figure='x'").all().map(Object.values), [
    ["", 6],
  ]);
  assert.equal(db.prepare("SELECT count(*) n FROM asked WHERE day='2026-01-01'").get().n, 0);
  db.close();
});
test("the Worker and the build make the same item for a place", async () => {
  const words = JSON.parse(
    execFileSync("python3", ["-c", "import json;from engine.show import DOES;print(json.dumps(DOES))"], {
      cwd: "..",
      encoding: "utf8",
    }),
  );
  assert.deepEqual(does, words);
  const file = (path) => JSON.parse(readFileSync(".local/assets" + path, "utf8"));
  const assets = { fetch: async (path) => Response.json(file(new URL(path).pathname)) };
  const { DatabaseSync } = await import("node:sqlite");
  const db = new DatabaseSync(".local/us.db", { readOnly: true });
  const { lit } = file("/wanted/about.json");
  let checked = 0;
  for (const state of ["id", "or", "il", "ny", "pr", "ma"]) {
    const home = db.prepare("SELECT website FROM places WHERE id=?").get(state).website;
    const list = await listed(assets, state);
    for (const id of new Set(
      list.filter((i) => i.kind === "load" && i.place !== state).map((i) => i.place),
    )) {
      const place = db.prepare("SELECT * FROM places WHERE id=?").get(id);
      const card = JSON.parse(db.prepare("SELECT json FROM cards WHERE id=?").get(id).json);
      // A card keeps five of the pages a machine found. The build sees them all.
      if (card.leads.length > 4) continue;
      const written = list
        .filter((i) => i.place === id && i.kind === "load")
        .sort((a, b) => b.score - a.score);
      const made = own(place, card, lit.includes(state), home);
      for (const item of written) {
        assert.deepEqual({ ...made.find((i) => i.id === item.id), score: 0 }, { ...item, score: 0 });
        assert.ok(Math.abs(made.find((i) => i.id === item.id).score - item.score) < 0.11, id);
        checked++;
      }
    }
  }
  db.close();
  assert.ok(checked > 200, String(checked));
});
