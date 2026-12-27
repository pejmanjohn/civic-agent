import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { cardFile } from "../src/cards.ts";
import { url } from "./client.mjs";
import { liveDb } from "./live-db.mjs";
import { back, minute, world } from "./world.mjs";

const rows = (w, table) => w.live.prepare(`SELECT count(*) n FROM ${table}`).get().n;
/** Marfa as it stands in the made-up country: no website, no page for anything, and no state file with a gap of its own in it. */
function marfa(t, w) {
  const card = w.file(cardFile("tx/marfa"))["tx/marfa"];
  const was = structuredClone({ squares: card.squares, leads: card.leads });
  t.after(() => Object.assign(card, was));
  const files = w.file("/wanted/tx.json");
  const rest = files.splice(0);
  t.after(() => files.splice(0, Infinity, ...rest));
  files.push(...rest.filter((i) => i.place !== "tx"));
  return card;
}

test("a look holds nothing, two people see the same, and a yes gets exactly what was shown", async (t) => {
  t.after(back);
  const w = world();
  w.env.HOLDS.limit = async () => assert.fail("a look used up a hold");
  for (const query of ["for=eugene,+oregon", "for=ohio", "for=schools+in+oregon", "", "for=eugene,+oregon&minutes=10"]) {
    const one = await w.next(query + "&look=1");
    const two = await w.next(query + "&look=1");
    assert.ok(one.take.id, query);
    assert.deepEqual([one.take.token, one.take.held_until], [null, null]);
    assert.equal(two.take.id, one.take.id, query);
    assert.notEqual(one.or?.id, one.take.id);
    assert.ok(!one.ask);
    const path = one.take.id;
    w.env.HOLDS.limit = async () => ({ success: true });
    const yes = await w.openAt(path);
    w.env.HOLDS.limit = async () => assert.fail("a look used up a hold");
    assert.equal(yes.take.id, one.take.id, query);
    assert.ok(yes.take.token);
    w.live.exec("DELETE FROM holds");
  }
  // A question about a whole state isn't answered with the one school district that comes first there.
  assert.equal((await w.next("for=schools+in+oregon&look=1")).one_of_these, undefined);
  // Not even for an agent that keeps going.
  const loop = await w.ask("&look=1");
  assert.deepEqual([loop.take.token, rows(w, "holds"), rows(w, "begun"), rows(w, "started")], [null, 0, 0, 0]);
});

test("a look never shows what somebody else has, and shows somebody what is held for them", async (t) => {
  t.after(back);
  const w = world();
  const first = (await w.next("for=eugene,+oregon&look=1")).take.id;
  const mine = (await w.openAt(first)).take;
  assert.deepEqual([mine.id, mine.place], [first, "or/eugene"]);
  const other = await w.next("for=eugene,+oregon&look=1");
  assert.notEqual(other.take.id, first);
  assert.ok(other.busy.some((b) => b.id === first && b.state === "held"));
  const again = await w.next("for=eugene,+oregon&look=1&token=" + mine.token);
  assert.deepEqual([again.take.id, again.take.token], [first, mine.token]);
  assert.match(again.then, /\.\/civic new .+ --token /);
  assert.equal(rows(w, "holds"), 1);
});

test("a town needs people, budgets and taxes before a calendar, even with no leads", async (t) => {
  t.after(back);
  const w = world();
  const card = marfa(t, w);
  for (const record of ["officials", "budget", "taxes"]) {
    const one = await w.next("for=tx/marfa&look=1");
    assert.equal(one.take.id, "tx/marfa/" + record);
    assert.equal(one.ask, undefined);
    assert.match(one.then, /civic next/);
    card.squares[record].own = "loaded";
  }
});

test("a place where nothing is missing, or where everything is being added, says so and shows the nearest gap", async (t) => {
  t.after(back);
  const w = world();
  const card = marfa(t, w);
  for (const square of Object.values(card.squares)) Object.assign(square, { own: "none", elsewhere: "tx/presidio-county" });
  const full = await w.next("for=tx/marfa&look=1");
  assert.equal(full.place.id, "tx/marfa");
  assert.equal(full.note, "Nothing is missing for Marfa, because Presidio County runs it: https://civic.sh/tx/presidio-county. This is the nearest thing that is missing.");
  assert.notEqual(full.take.place, "tx/marfa");
  for (const square of Object.values(card.squares)) Object.assign(square, { own: "loaded", elsewhere: "" });
  assert.match((await w.next("for=tx/marfa&look=1")).note, /^Nothing is missing for Marfa\. What is here: https:\/\/civic\.sh\/tx\/marfa\. This is/);
  for (const square of Object.values(card.squares)) Object.assign(square, { own: "none", elsewhere: "tx/presidio-county" });
  for (const [name, square] of Object.entries(card.squares)) if (["budget", "laws"].includes(name)) square.elsewhere = "";
  w.pulls.set("tx/marfa/budget", { step: "sent", at: w.at, number: 1 });
  w.at += 7 * minute;
  await w.next("for=tx/marfa&record=laws");
  assert.equal(
    (await w.next("for=tx/marfa&look=1")).note,
    "Somebody is adding everything that is missing for Marfa already, so this is the nearest thing that is free.",
  );
  // The pull request with Marfa's budget waits for a reader. Reading it is no gap of Marfa's.
  assert.notEqual((await w.next("for=tx/marfa&look=1")).take.kind, "check");
});

test("a whole name is that place, though others have a longer one, and the look says so", async (t) => {
  t.after(back);
  const w = world();
  for (const said of ["augusta,+kansas", "augusta+ks"]) {
    const { place, note } = await w.next(`for=${said}&look=1`);
    assert.equal(place.id, "ks/augusta", said);
    assert.match(note, /^There is also Augusta Township, Kansas\. If they mean that one, open this again with its whole name\./);
  }
  // Two with the same name, or none of that whole name: then the person says which.
  for (const said of ["springfield", "union+township,+pennsylvania"]) assert.ok((await w.next(`for=${said}&look=1`)).which.length > 1, said);
  // Whoever works gets what they always got.
  assert.ok((await w.next("for=augusta,+kansas")).which.length > 1);
});

test("over the wire: ten looks from one address hold nothing, and the yes after them holds what was shown", async () => {
  const get = async (path) =>
    (await fetch(new URL(path, url), { headers: { "CF-Connecting-IP": "10.7.0.1" } })).json();
  const db = liveDb();
  // The files beside this one hold other things in the same database at the same time.
  const held = (id) => db.prepare("SELECT count(*) n FROM holds WHERE id=?").get(id).n;
  const looks = await Promise.all(Array.from({ length: 10 }, () => get("/next?for=eugene,+oregon&look=1")));
  assert.equal(new Set(looks.map((l) => l.take.id)).size, 1);
  assert.ok(looks.every((l) => l.take.token === null && l.take.where));
  assert.equal(held(looks[0].take.id), 0);
  const yes = await get("/next/" + looks[0].take.id);
  assert.equal(yes.take.id, looks[0].take.id);
  assert.ok(yes.take.token);
  assert.equal(held(yes.take.id), 1);
  assert.notEqual((await get("/next?for=eugene,+oregon&look=1")).take.id, yes.take.id);
  assert.deepEqual(await get(`/next?token=${yes.take.token}&stop=1`), { stopped: 1 });
  db.close();
});

test("a look asks for a few places by their id, and never walks through all of them", async (t) => {
  t.after(back);
  const w = world();
  // The same tables with nothing in them, and the indexes that scripts/load.mjs makes. SQLite chooses its way by these.
  const empty = new DatabaseSync(":memory:");
  const from = new DatabaseSync(".local/us.db", { readOnly: true });
  for (const { sql } of from.prepare("SELECT sql FROM sqlite_schema WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' ORDER BY type='index'").all())
    empty.exec(sql.replace(/^CREATE (TABLE|INDEX) /, "CREATE $1 IF NOT EXISTS "));
  empty.exec("CREATE INDEX IF NOT EXISTS by_size ON places(kind,active,population); CREATE TABLE IF NOT EXISTS name_index(term TEXT,id TEXT,PRIMARY KEY(term,id)) WITHOUT ROWID; CREATE TABLE IF NOT EXISTS areas(term TEXT,id TEXT,name TEXT,people INTEGER,whole INTEGER,PRIMARY KEY(term,id)) WITHOUT ROWID");
  const asked = new Set();
  const { prepare } = w.env.DB_us;
  w.env.DB_us.prepare = (sql) => (asked.add(sql), prepare(sql));
  for (const place of ["holly,+michigan", "marfa,+texas", "eugene,+oregon", "springfield"]) await w.next(`for=${place}&look=1`);
  assert.ok(asked.size >= 5);
  for (const sql of asked) {
    const plan = empty.prepare("EXPLAIN QUERY PLAN " + sql).all().map((r) => r.detail);
    assert.deepEqual(plan.filter((step) => /by_size|by_state|^SCAN (?!.*(?:VIRTUAL|CONSTANT|SUBQUERY))/.test(step)), [], sql);
  }
});

test("each place is looked up once, however many of its pages wait", async (t) => {
  t.after(back);
  const cost = async (many) => {
    const w = world(), add = w.live.prepare("INSERT INTO links VALUES('or/eugene',?,?,'2026-12-26',?)");
    for (let i = 0; i < many; i++) add.run(["budget", "taxes", "audits", "laws", "elections", "services"][i % 6], `https://h${i}.example.org/`, 2 + (i % 2));
    let asked = 0;
    for (const db of [w.env.DB_us, w.env.LIVE]) { const { prepare } = db; db.prepare = (sql) => (asked++, prepare.call(db, sql)); }
    const { match } = caches.default;
    caches.default.match = (key) => (asked++, match(key));
    await w.next("for=or/eugene&look=1");
    return { asked, left: rows(w, "links") };
  };
  const [one, all] = [await cost(1), await cost(18)];
  assert.deepEqual([one.left, all.left], [1, 18]);
  assert.ok(all.asked <= one.asked + 12, `${one.asked} questions to the databases with one page, ${all.asked} with 18`);
});

test("a page from a neighbor is only handed out while something speaks for it, and the owner's hold works at once", async (t) => {
  t.after(back);
  const w = world();
  let more = {};
  const { fetch } = globalThis;
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ ...(await (await fetch()).json()), ...more }) });
  const gets = async (id, live) => {
    more = live;
    w.at += 2 * minute;
    w.live.exec("DELETE FROM holds");
    return (await w.openAt(id)).take?.where;
  };
  const add = (place, url) => w.live.prepare("INSERT INTO links VALUES(?,'budget',?,'2026-12-25',0)").run(place, url);
  const said = (website) => [{ place: "tx/marfa", print: "0".repeat(16), website, at: "2026-12-25T00:00:00Z" }];
  // We know Marfa's website only because a program could tell that it is theirs.
  add("tx/marfa", "https://www.cityofmarfa.example.org/budget");
  assert.equal(await gets("tx/marfa/budget", { websites: said("https://www.cityofmarfa.example.org/") }), "https://www.cityofmarfa.example.org/budget");
  assert.doesNotMatch(String(await gets("tx/marfa/budget", { websites: said(""), websites_held: ["tx/marfa"] })), /cityofmarfa/);
  assert.equal(await gets("tx/marfa/budget", { websites: said("https://www.cityofmarfa.example.org/") }), "https://www.cityofmarfa.example.org/budget", "And the owner can let it go again.");
  // A page on a strange website, which the front page of Eugene's own links to. The next one that is fine takes its place.
  const strange = "https://eugene-budget.example.org/2027";
  const print = createHash("sha256").update("or/eugene " + strange).digest("hex").slice(0, 16);
  add("or/eugene", strange);
  add("or/eugene", "https://www.oregon.gov/eugene-budget");
  assert.equal(await gets("or/eugene/budget", { pages_proven: [print] }), strange);
  assert.equal(await gets("or/eugene/budget", {}), "https://www.oregon.gov/eugene-budget");
  // Whoever has the second one says that it is wrong. The first one, which they never saw, isn't thrown out for it.
  w.live.exec("DELETE FROM holds");
  const { take } = await w.openAt("or/eugene/budget");
  assert.equal(take.where, "https://www.oregon.gov/eugene-budget");
  assert.equal((await w.next(`wrong=${take.id}&token=${take.token}&why=closed`)).wrong, "or/eugene/budget");
  assert.equal((await w.next(`wrong=${take.id}&token=${take.token}`)).wrong, null, "They have no other page now.");
  assert.deepEqual(w.live.prepare("SELECT url FROM links WHERE place='or/eugene' AND gone=0").all().map((r) => r.url), [strange]);
  w.live.exec("UPDATE links SET gone=0");
  // GitHub is silent. What it said before still holds, but a proof that nobody can see is none.
  assert.equal(await gets("or/eugene/budget", { pages_proven: [print] }), strange);
  globalThis.fetch = async () => ({ ok: false });
  assert.equal(await gets("or/eugene/budget", {}), "https://www.oregon.gov/eugene-budget");
  assert.equal(rows(w, "links"), 3, "And nothing is lost, because it speaks again.");
});

test("an address that somebody else has by now is nobody's website: not to start at, not to send, and not as the county's", async (t) => {
  t.after(back);
  const w = world();
  const { fetch } = globalThis;
  let more = {};
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ ...(await (await fetch()).json()), ...more }) });
  const row = (id) => w.env.DB_us.prepare("SELECT website,county FROM places WHERE id=?").bind(id).first();
  const town = "id/blackfoot", { website, county } = await row(town), above = (await row(county)).website;
  const host = (site) => new URL(site).hostname.replace(/^www\./, "");
  const starts = async () => {
    w.at += 2 * minute;
    w.live.exec("DELETE FROM holds");
    return (await w.openAt(town + "/audits")).take?.where;
  };
  assert.equal(host(await starts()), host(website));

  // What a machine of ours found there once goes, too, on its own address and on the county's.
  const list = w.file("/wanted/id.json"), found = { id: town + "/meetings", place: town, record: "meetings", kind: "load", title: "x", why: "x", lights: 1, people: 9, format: "", known: "found", notes: "", asked: 0, score: 9e9 };
  t.after(() => list.splice(list.findIndex((i) => i.title === "x"), 1));
  list.push({ ...found, where: `https://www.${host(above)}/meetings`, file: "" });
  const meetings = async () => { w.at += 2 * minute; w.live.exec("DELETE FROM holds"); return (await w.openAt(town + "/meetings")).take; };
  assert.equal(host((await meetings()).where), host(above));
  more = { websites_lost: [county] };
  assert.deepEqual([(await meetings()).where, (await meetings()).known], ["", "none"]);
  Object.assign(list.at(-1), { where: "https://www.idaho.gov/meetings", file: `https://files.${host(above)}/2026.csv` });
  assert.deepEqual([(await meetings()).where, (await meetings()).file], ["", ""]);
  more = { websites_lost: [town, county] };
  assert.equal(String(await starts()).includes(host(website)), false, "The page there isn't handed out, and the address is no place to start.");
  // The file says which address each of the two lost. As long as our database has that one, it is nobody's, whatever the list on GitHub has by now.
  const print = (place, site) => createHash("sha256").update(`${place} ${site}`).digest("hex").slice(0, 16);
  const says = async () => {
    const { where, file } = await meetings();
    return [where, file];
  };
  const { where, file } = list.at(-1);
  more = { websites_lost: [town, county], websites_lost_prints: [print(town, website), print(county, above)] };
  assert.deepEqual(await says(), ["", ""]);
  // A publish brought other ones since. Those count, also as the county's.
  more = { ...more, websites_lost_prints: [print(town, "https://bets.example/"), print(county, "https://bets.example/")] };
  assert.deepEqual(await says(), [where, file]);
  // An older workflow says only which places they are.
  more = { websites_lost: [town, county] };
  assert.deepEqual(await says(), ["", ""]);
});
