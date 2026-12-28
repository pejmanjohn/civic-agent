import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { url } from "./client.mjs";
import { liveDb } from "./live-db.mjs";

const base = new URL("/", url);
let address = 0;
/** Each call comes from another address, unless one is given. */
async function next(path, ip = `10.1.${(address >> 8) & 255}.${address++ & 255}`) {
  const response = await fetch(new URL(path, base), { headers: { "CF-Connecting-IP": ip } });
  return { status: response.status, headers: response.headers, ...(await response.json()) };
}
const item =
  "id place record kind title why lights people where file format known notes asked score held_until token".split(
    " ",
  );
/** What an item has when there is something to say. */
const sometimes = "minutes topic key table number totals like rev row set tried pull next".split(" ");

test("one place gets one record, held for 15 minutes, and the same token gets it again", async () => {
  const got = await next("/next?for=eugene,+oregon");
  assert.deepEqual(got.place, { id: "or/eugene", name: "Eugene", state: "Oregon" });
  assert.deepEqual(
    Object.keys(got.take)
      .filter((k) => !sometimes.includes(k))
      .sort(),
    [...item].sort(),
  );
  assert.match(got.say, /Eugene/);
  assert.equal(got.headers.get("cache-control"), "no-store");
  assert.equal(got.headers.get("x-robots-tag"), "noindex");
  assert.ok(Math.abs(new Date(got.take.held_until) - Date.now() - 15 * 60000) < 5000);
  // A file about many places needs the folder for numbers. The one for a link says nothing about it.
  const numbers = got.take.format ? " --numbers" : "";
  assert.equal(got.then, `Clone the project and run: ./civic new ${got.take.id}${numbers} --token ${got.take.token}`);
  assert.notEqual(got.or.id, got.take.id);
  assert.equal(got.or.token, undefined);

  const again = await next("/next?for=eugene,+oregon&token=" + got.take.token);
  assert.deepEqual([again.take.id, again.take.held_until], [got.take.id, got.take.held_until]);
  const bare = await next("/next?token=" + got.take.token);
  assert.deepEqual([bare.take.id, bare.take.token], [got.take.id, got.take.token]);

  const other = await next("/next/or/eugene");
  assert.notEqual(other.take.id, got.take.id);
  assert.ok(
    other.busy.some(
      (b) => b.id === got.take.id && b.state === "held" && Date.now() - new Date(b.since) < 60000,
    ),
  );

  assert.equal((await next("/next?drop=" + got.take.id)).status, 400);
  assert.equal((await next(`/next?drop=${got.take.id}&token=aaaaaaaaaaaa`)).dropped, null);
  assert.equal((await next(`/next?drop=${got.take.id}&token=${got.take.token}`)).dropped, got.take.id);
  assert.equal((await next("/next/or/eugene")).take.id, got.take.id);
});
test("a record asked for by name is the one handed out, and says who has it when it is taken", async () => {
  const first = await next("/next/tx/marfa/budget");
  assert.equal(first.take.id, "tx/marfa/budget");
  assert.equal(first.take.title, "Marfa’s budget");
  assert.equal((await next("/next?for=id/boise&record=laws")).take.id, "id/boise/laws");
  for (const record of ["nonsense", "payments", "x".repeat(5000), "../../tx/marfa"])
    assert.equal((await next("/next?for=id/boise&record=" + record)).place.id, "id/boise");
  const second = await next("/next/tx/marfa/budget");
  assert.notEqual(second.take.id, "tx/marfa/budget");
  assert.ok(second.busy.some((b) => b.id === "tx/marfa/budget"));
});
test("two places with one name are both offered and nothing is held", async () => {
  const db = liveDb();
  const holds = () => db.prepare("SELECT count(*) n FROM holds WHERE id LIKE '%/portland/%'").get().n;
  const before = holds();
  const got = await next("/next?for=portland");
  assert.deepEqual(got.which.slice(0, 2), [
    { id: "or/portland", name: "Portland, Oregon" },
    { id: "me/portland", name: "Portland, Maine" },
  ]);
  assert.equal(got.take, undefined);
  assert.equal(holds(), before);
  db.close();
  assert.equal((await next("/next?for=portland,+maine")).place.id, "me/portland");
  assert.equal((await next("/next?for=xyzzyplugh")).status, 404);
});
test("anywhere, a state, and something to read", async () => {
  for (const path of ["/next", "/next?for=anywhere"]) assert.ok((await next(path)).take.token);
  const state = await next("/next?for=ohio");
  assert.equal(state.place.id, "oh");
  assert.match(state.take.id, /^oh\//);
  const read = await next("/next?for=boise,+idaho&kind=check");
  assert.equal(read.take, null);
  assert.match(read.say, /start/);
  assert.equal((await fetch(new URL("/next", base), { method: "POST" })).status, 405);
});
test("one address gets two new holds a minute, still gets an answer, and is not written down", async () => {
  // The limiter counts by the clock's minute. Start with enough of one left.
  const left = 60000 - (Date.now() % 60000);
  if (left < 5000) await new Promise((r) => setTimeout(r, left + 200));
  const got = [];
  for (let i = 0; i < 4; i++) got.push(await next("/next?for=toledo,+ohio", "203.0.113.77"));
  assert.deepEqual(
    got.map((g) => !!g.take.token),
    [true, true, false, false],
  );
  assert.ok(got.every((g) => g.take.id && g.then));
  const db = liveDb();
  for (const { name } of db
    .prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE '\\_%' ESCAPE '\\'")
    .all())
    assert.doesNotMatch(JSON.stringify(db.prepare("SELECT * FROM " + name).all()), /203\.0\.113/, name);
  db.close();
});
test("payments are never handed out", async () => {
  const us = new DatabaseSync(".local/us.db", { readOnly: true });
  us.close();
  const got = await next("/next/il/chicago/payments");
  assert.ok(!got.take || got.take.record !== "payments");
});

// Ten states, fifty people each. Where they live follows how many people live there.
const states = ["ca", "tx", "fl", "ny", "pa", "il", "oh", "ga", "nc", "id"];
function people() {
  const db = new DatabaseSync(".local/us.db", { readOnly: true });
  let seed = 7;
  const draw = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const list = states.flatMap((state) => {
    const places = db
      .prepare(
        "SELECT id,population n FROM places WHERE state=? AND active=1 AND kind IN ('city','town','school','county') AND population>0 ORDER BY id",
      )
      .all(state);
    const all = places.reduce((sum, p) => sum + p.n, 0);
    return Array.from({ length: 50 }, () => {
      let at = draw() * all;
      return places.find((p) => (at -= p.n) < 0).id;
    });
  });
  db.close();
  return list
    .map((id) => [id, draw()])
    .sort((a, b) => a[1] - b[1])
    .map(([id]) => id);
}
async function everybody(paths) {
  const started = Date.now();
  const got = [];
  const queue = paths.entries();
  await Promise.all(
    Array.from({ length: 40 }, async () => {
      for (const [i, path] of queue) got[i] = await next(path);
    }),
  );
  return { got, seconds: (Date.now() - started) / 1000 };
}
test("500 people in ten states at once get different things, and a hold ends when nobody begins", async (t) => {
  const db = liveDb();
  db.exec("DELETE FROM holds");
  const ids = people();
  const { got, seconds } = await everybody(ids.map((id) => "/next/" + id));
  // All of them have to come while the first hold still lasts, which is 15 minutes. How fast this computer is proves nothing:
  // look.test.mjs makes sure that a look finds its rows by an index.
  assert.ok(seconds < 14 * 60, seconds + " seconds");
  assert.ok(got.every((g) => g.status === 200 && g.take.token));
  const different = new Set(got.map((g) => g.take.id));
  const home = got.filter((g, i) => g.take.place.split("/")[0] === ids[i].split("/")[0]).length;
  t.diagnostic(
    `${different.size} different things in ${seconds.toFixed(1)} seconds. ${home} of 500 in their own state.`,
  );
  assert.ok(different.size >= 450);
  assert.equal(different.size, 500);
  assert.ok(home >= 475);

  // Everybody again from one town: what the first wave holds stays held.
  const crowd = await everybody(Array.from({ length: 60 }, () => "/next/il/chicago"));
  const theirs = new Set(crowd.got.map((g) => g.take.id));
  assert.equal(theirs.size, 60);
  assert.ok(![...theirs].some((id) => different.has(id)));

  // Sixteen minutes later the same first thing is free again.
  db.exec("UPDATE holds SET at=at-16*60000");
  const token = got[0].take.token;
  const later = await everybody(ids.map((id) => "/next/" + id));
  const reused = later.got.filter((g) => different.has(g.take.id)).length;
  t.diagnostic(`${reused} of the first 500 were handed out again after they expired.`);
  assert.equal(new Set(later.got.map((g) => g.take.id)).size, 500);
  assert.ok(reused > 400);
  // Somebody who comes back late gets a new hold. Their old thing if it is free, another if it isn't.
  const back = await next(`/next/${ids[0]}?token=${token}`);
  assert.notEqual(back.take.token, token);
  assert.ok(new Date(back.take.held_until) > Date.now());
  db.close();
});
test("a hold shows as being added only once work began, and then lasts 90 minutes", async () => {
  const db = liveDb();
  db.exec("DELETE FROM holds; DELETE FROM begun; DELETE FROM started");
  const shown = () =>
    db
      .prepare("SELECT h.id FROM holds h JOIN begun b ON b.token=h.token")
      .all()
      .map((r) => r.id);
  // Two hundred bare requests, as a crawler or a joker sends them.
  const { got } = await everybody(
    Array.from({ length: 200 }, (_, i) => "/next" + ["", "/or", "/or/bend"][i % 3]),
  );
  assert.ok(got.every((g) => g.take));
  assert.deepEqual(shown(), []);
  assert.equal(db.prepare("SELECT count(*) n FROM started").get().n, 0);

  const { id, token } = got[0].take;
  const begin = (query) => next("/next?" + query);
  assert.equal((await begin("begun=" + id)).status, 400);
  // Somebody else's token begins nothing, and neither does a record that wasn't held.
  assert.equal((await begin(`begun=${id}&token=${got[1].take.token}`)).begun, null);
  assert.equal((await begin(`begun=or/bend/nothing&token=${token}`)).begun, null);
  assert.deepEqual(shown(), []);
  const begun = await begin(`begun=${id}-2027&token=${token}`);
  assert.equal(begun.begun, id + "-2027");
  assert.ok(Math.abs(new Date(begun.held_until) - Date.now() - 90 * 60000) < 5000);
  assert.deepEqual(shown(), [id]);
  // Saying it again doesn't make it last longer.
  db.prepare("UPDATE holds SET at=at-60000 WHERE token=?").run(token);
  const again = await begin(`begun=${id}&token=${token}`);
  assert.ok(new Date(begun.held_until) - new Date(again.held_until) >= 59000);
  assert.deepEqual(
    db
      .prepare("SELECT times FROM started")
      .all()
      .map((r) => r.times),
    [1],
  );

  // It took twenty minutes to find the page. The hold goes on, unless somebody else has the same thing by now.
  const [late, taken] = [got[3].take, got[4].take];
  db.exec("UPDATE holds SET at=at-20*60000");
  const other = db.prepare("INSERT INTO holds(token,id,at) VALUES('somebodyelse0',?,?)");
  other.run(taken.id, Date.now());
  assert.equal((await begin(`begun=${late.id}&token=${late.token}`)).begun, late.id);
  assert.equal((await begin(`begun=${taken.id}&token=${taken.token}`)).begun, null);
  db.close();
});
test("link previews, crawlers and pages read ahead get nothing and hold nothing", async () => {
  const db = liveDb();
  const holds = () => db.prepare("SELECT count(*) n FROM holds").get().n;
  const before = holds();
  const look = (headers, method = "GET") => fetch(new URL("/next/or/bend", base), { method, headers });
  for (const agent of [
    "Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)",
    "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)",
    "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
    "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClaudeBot/1.0; +claudebot@anthropic.com)",
    "WhatsApp/2.23.20.0",
    "Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)",
  ]) {
    const said = await look({ "User-Agent": agent });
    assert.equal(said.headers.get("cache-control"), "no-store");
    assert.equal(said.headers.get("x-robots-tag"), "noindex");
    assert.equal((await said.json()).take, undefined, agent);
  }
  assert.equal((await (await look({ "Sec-Purpose": "prefetch;prerender" })).json()).take, undefined);
  const head = await look({}, "HEAD");
  assert.deepEqual([head.status, head.headers.get("x-robots-tag")], [200, "noindex"]);
  assert.equal(holds(), before);
  // Somebody's own agent is no crawler, whatever address it gives.
  const { onlyLooks } = await import("../src/next.ts");
  for (const agent of [
    "Mozilla/5.0 (compatible; ChatGPT-User/1.0; +https://openai.com/bot)",
    "Claude-User (claude-code/2.1; +https://support.anthropic.com/)",
    "civic-data-client/1.0",
    "curl/8.7.1",
    "python-requests/2.32",
    "Mozilla/5.0 (Linux; Android 13; CUBOT X70) AppleWebKit/537.36",
  ])
    assert.equal(onlyLooks({ method: "GET", headers: new Headers({ "User-Agent": agent }) }), false, agent);
  db.close();
});
test("450 people with no place in mind get 450 things, more than the country's list holds", async () => {
  const db = liveDb();
  db.exec("DELETE FROM holds");
  db.close();
  const { got } = await everybody(Array(450).fill("/next"));
  assert.equal(new Set(got.map((g) => g.take.id)).size, 450);
});

test("one town reserves all free local records, resumes, then releases them", async () => {
  const path = "/next?for=or/corvallis&whole=1";
  const [a, b] = await Promise.all([next(path), next(path)]);
  const [mine, other] = a.records.length ? [a, b] : [b, a];
  const ids = mine.records.map((r) => r.id);
  assert.ok(ids.length >= 3 && ids.every((id) => id.startsWith("or/corvallis/")));
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(other.records, []);
  assert.deepEqual(other.busy, ids);
  const ordinary = await next("/next/or/corvallis");
  assert.ok(!ids.includes(ordinary.take?.id));
  const db = liveDb();
  db.prepare("UPDATE holds SET at=at-80*60000 WHERE token LIKE ?").run(mine.token + ".%");
  const resumed = await next(path + "&token=" + mine.token + "&omit=" + ids[0]);
  assert.deepEqual(resumed.records.map((r) => r.id), ids.slice(1));
  assert.equal(db.prepare("SELECT count(*) n FROM holds WHERE token LIKE ? AND at>?").get(mine.token + ".%", Date.now() - 60000).n, ids.length);
  db.prepare("UPDATE holds SET at=at-91*60000 WHERE token LIKE ?").run(mine.token + ".%");
  db.close();
  const again = await next(path);
  assert.deepEqual(again.records.map((r) => r.id), ids);
  assert.equal((await next("/next?stop=1&token=" + again.token)).stopped, ids.length);
});

test("without a town a broad file comes before single towns", async () => {
  const db = liveDb();
  db.exec("DELETE FROM holds");
  db.close();
  const one = await next("/next?whole=1");
  assert.ok(one.take.lights > 1, JSON.stringify(one.take));
  assert.ok(!one.take.row && one.take.kind !== "link");
  assert.equal((await next("/next?stop=1&token=" + one.take.token)).stopped, 1);
});
