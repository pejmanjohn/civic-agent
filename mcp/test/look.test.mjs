import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { cardFile } from "../src/cards.ts";
import { calls } from "../src/wanted.ts";
import { send } from "../src/links.ts";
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
  files.push(...rest.filter((i) => i.place !== "tx" || i.kind === "check"));
  return card;
}

test("a look holds nothing, two people see the same, and a yes gets exactly what was shown", async (t) => {
  t.after(back);
  const w = world();
  w.env.HOLDS.limit = async () => assert.fail("a look used up a hold");
  for (const query of ["for=eugene,+oregon", "for=ohio", "for=schools+in+oregon", "", "for=eugene,+oregon&minutes=10", "kind=check"]) {
    const one = await w.next(query + "&look=1");
    const two = await w.next(query + "&look=1");
    assert.ok(one.take.id, query);
    assert.deepEqual([one.take.token, one.take.held_until], [null, null]);
    assert.equal(two.take.id, one.take.id, query);
    assert.notEqual(one.or?.id, one.take.id);
    const [, path] = one.then.match(/^Nothing is held yet\. If they say yes, open https:\/\/civic\.sh\/next\/(\S+) and do/);
    w.env.HOLDS.limit = async () => ({ success: true });
    const yes = await w.openAt(path);
    w.env.HOLDS.limit = async () => assert.fail("a look used up a hold");
    assert.equal(yes.take.id, one.take.id, query);
    assert.ok(yes.take.token);
    w.live.exec("DELETE FROM holds");
  }
  // Not even for an agent that keeps going.
  const loop = await w.ask("&look=1");
  assert.deepEqual([loop.take.token, rows(w, "holds"), rows(w, "begun"), rows(w, "started")], [null, 0, 0, 0]);
});

test("a look never shows what somebody else has, and shows somebody what is held for them", async (t) => {
  t.after(back);
  const w = world();
  const first = (await w.next("for=eugene,+oregon&look=1")).take.id;
  const mine = (await w.next("for=eugene,+oregon")).take;
  assert.equal(mine.id, first);
  const other = await w.next("for=eugene,+oregon&look=1");
  assert.notEqual(other.take.id, first);
  assert.ok(other.busy.some((b) => b.id === first && b.state === "held"));
  const again = await w.next("for=eugene,+oregon&look=1&token=" + mine.token);
  assert.deepEqual([again.take.id, again.take.token], [first, mine.token]);
  assert.match(again.then, /\.\/civic new .+ --token /);
  assert.equal(rows(w, "holds"), 1);
});

test("what has a page comes first, the place's own before its neighbors'", async (t) => {
  t.after(back);
  const w = world();
  const card = marfa(t, w);
  assert.notEqual((await w.next("for=tx/marfa&look=1")).take.record, "audits");
  card.leads = [{ record: "audits", url: "https://www.marfa.gov/audits" }];
  const got = await w.next("for=tx/marfa&look=1");
  assert.deepEqual([got.take.id, got.take.where, got.note], ["tx/marfa/audits", "https://www.marfa.gov/audits", undefined]);
  // One that somebody has opened comes before one that a machine found.
  card.leads.unshift({ record: "budget", url: "https://www.marfa.gov/budget" });
  assert.equal((await w.next("for=tx/marfa&look=1")).take.record, "budget");
  const { covers } = w.file("/wanted/about.json");
  const file = { ...w.index.sets.find((i) => i.format === "xlsx"), id: "tx/audits", place: "tx", record: "audits", set: undefined };
  covers["tx/audits"] = ["city"];
  w.file("/wanted/tx.json").push(file);
  assert.equal((await w.next("for=tx/marfa&look=1")).take.id, "tx/audits");
  delete covers["tx/audits"];
  w.file("/wanted/tx.json").pop();
  card.leads.shift();
  // Somebody who comes to work still gets what is most useful, page or not.
  assert.equal((await w.next("for=tx/marfa")).take.record, "budget");
  // Whoever names a record sees that one.
  assert.equal((await w.next("for=tx/marfa&record=meetings&look=1")).take.id, "tx/marfa/meetings");
  // A council's page is one, too, and it is the council's own.
  const { confirm } = w.file("/wanted/about.json");
  confirm["tx/marfa"] = "https://marfa.legistar.com/Calendar.aspx";
  t.after(() => delete confirm["tx/marfa"]);
  const council = (await w.next("for=tx/marfa&look=1")).take;
  assert.deepEqual([council.kind, council.where], ["confirm", "https://marfa.legistar.com/Calendar.aspx"]);
  assert.equal(council.title, "Marfa’s council: who sits on it, and how each one voted");
  // A county has commissioners, and no council.
  confirm["or/lane-county"] = "https://pub-lanecounty.escribemeetings.com/";
  t.after(() => delete confirm["or/lane-county"]);
  const county = (await w.next("for=or/lane-county&look=1")).take;
  assert.deepEqual([county.title, county.why], ["Who decides for Lane County, and how each one voted", "What will Lane County decide next, and how did each member vote?"]);
});

test("without a page it says in one sentence what is missing, and where to start", async (t) => {
  t.after(back);
  const w = world();
  const card = marfa(t, w);
  const got = await w.next("for=tx/marfa&look=1");
  assert.equal(got.take.id, "tx/marfa/budget");
  assert.equal(
    got.note,
    "Nobody has added Marfa’s budget, council votes or police results yet, and we know neither a page for them nor its own website.",
  );
  // Something nearby that has a page, so that the look doesn't end with nothing.
  assert.ok(got.or.where && got.or.known !== "none", got.or.id);
  // Ohio has no opened page here, only one that a machine found. It still comes before Colorado's.
  const ohio = w.file("/wanted/oh.json");
  const all = ohio.splice(0);
  t.after(() => ohio.splice(0, Infinity, ...all));
  const found = { ...w.index.files[0], id: "oh/services", place: "oh", record: "services", known: "found", where: "https://x.ohio.gov/", rev: undefined };
  const lists = ["sets", "files", "finds"].map((name) => w.index[name]);
  const kept = lists.map((list) => list.splice(0));
  t.after(() => lists.forEach((list, n) => list.splice(0, Infinity, ...kept[n])));
  lists.forEach((list, n) => list.push(...kept[n].filter((i) => !i.place.startsWith("oh"))));
  ohio.push(found);
  assert.equal((await w.next("for=oh/schools/columbus-city&look=1")).or.id, "oh/services");
  const named = await w.next("for=tx/marfa&record=laws&look=1");
  assert.equal(named.note, "Nobody has added Marfa’s council votes yet, and we know neither a page for it nor its own website.");
  // What somebody has already isn't said to be missing.
  await w.next("for=tx/marfa&record=laws");
  assert.match((await w.next("for=tx/marfa&look=1")).note, /Marfa’s budget, police results or /);
  // It is only for a look.
  assert.equal((await w.next("for=tx/marfa")).note, undefined);
  // A place with a website of its own. A school board has other words for the same records.
  const school = await w.next("for=oh/schools/columbus-city&look=1");
  assert.equal(
    school.note,
    "Nobody has added Columbus City School District’s budget, graduation rates or election results yet, and we know no page for them, so start at its website: https://www.ccsoh.us/",
  );
  assert.equal(school.take.known, "none");
  const words = (kind) => ["laws", "results", "taxes"].map((record) => calls(record, kind)).join(", ");
  assert.equal(words("city"), "council votes, police results, tax rates");
  assert.equal(words("town"), "board votes, police results, tax rates");
  assert.equal(words("school"), "board votes, graduation rates, tax rates");
  assert.equal(words("tribe"), "council votes, results, tax rates");
  assert.equal(words("state"), "legislators’ votes, results, tax rates");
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
  const yes = await get(new URL(looks[0].then.match(/https:\/\/\S+/)[0]).pathname);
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
  w.env.LINKS = { limit: async () => ({ success: true }) };
  const { fetch } = globalThis;
  let more = {};
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ ...(await (await fetch()).json()), ...more }) });
  const row = (id) => w.env.DB_us.prepare("SELECT website,county FROM places WHERE id=?").bind(id).first();
  const town = "id/blackfoot", { website, county } = await row(town), above = (await row(county)).website;
  const host = (site) => new URL(site).hostname.replace(/^www\./, "");
  const post = async (record, link, on) => {
    w.at += 2 * minute;
    const body = new TextEncoder().encode(JSON.stringify({ place: town, record, link, ...(on && { on }) }));
    return (await send(new Request("https://civic.sh/send", { method: "POST", headers: { "content-type": "application/json" } }), w.env, w.ctx, "10.0.0.9", body)).json();
  };
  const starts = async () => {
    w.at += 2 * minute;
    w.live.exec("DELETE FROM holds");
    return (await w.openAt(town + "/audits")).take?.where;
  };
  assert.equal((await post("website", website)).known, true);
  assert.equal(host(await starts()), host(website));
  assert.equal((await post("audits", `https://www.${host(website)}/audits`)).ok, true);
  assert.equal((await post("budget", `https://www.${host(above)}/budget-of-the-town`)).ok, true, "A county can keep it.");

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
  const again = await post("website", `https://${host(website)}/`);
  assert.deepEqual([again.ok, again.why], [false, "official"]);
  assert.match(again.say, /^Somebody else has \S+ now\. It isn’t official any more\./);
  for (const link of [`https://www.${host(website)}/budget`, `https://pay.${host(website)}/bill`, `https://www.${host(above)}/audits`]) assert.equal((await post("spending", link)).why, "official", link);
  // Old links to it still stand, so nobody proves another address with a page there.
  for (const on of [`https://www.${host(above)}/cities`, ` https://www.${host(above)}/cities`, `HTTPS://${host(above).toUpperCase()}/cities`]) {
    const { why, say } = await post("website", "https://www.blackfoot-is-here.org/", on);
    assert.deepEqual([why, /^The page that links to it is on an address that somebody else has now\./.test(say)], ["official", true], on);
  }
  // The right one can come, and then it counts, though our own list still has the lost one.
  assert.equal((await post("website", "https://www.blackfoot-is-here.org/")).ok, true);
  more = { ...more, websites: [{ place: town, print: "0".repeat(16), website: "https://www.blackfoot-is-here.org/", at: "2026-12-25T00:00:00Z" }] };
  assert.equal((await post("audits", "https://www.blackfoot-is-here.org/audits")).ok, true);
  assert.equal(await starts(), "https://www.blackfoot-is-here.org/audits");
  // Our program can't be made to bring the lost one back.
  more = { ...more, websites: [{ ...more.websites[0], website: website.replace(/^http:/, "https:").replace(/\/?$/, "/") }] };
  assert.equal((await post("audits", `https://www.${host(website)}/audits`)).why, "official");

  // The file says which address each of the two lost. As long as our database has that one, it is nobody's, whatever the list on GitHub has by now.
  const print = (place, site) => createHash("sha256").update(`${place} ${site}`).digest("hex").slice(0, 16);
  const says = async () => {
    const [mine, theirs, { where, file }] = [await post("website", `https://${host(website)}/`), await post("audits", `https://www.${host(above)}/audits-of-the-town`), await meetings()];
    return [mine.known ?? mine.why, theirs.ok, where, file];
  };
  const { where, file } = list.at(-1);
  more = { websites_lost: [town, county], websites_lost_prints: [print(town, website), print(county, above)] };
  assert.deepEqual(await says(), ["official", false, "", ""]);
  // A publish brought other ones since. Those count, also as the county's.
  more = { ...more, websites_lost_prints: [print(town, "https://bets.example/"), print(county, "https://bets.example/")] };
  assert.deepEqual(await says(), [true, true, where, file]);
  // An older workflow says only which places they are.
  more = { websites_lost: [town, county] };
  assert.deepEqual(await says(), ["official", false, "", ""]);
});
