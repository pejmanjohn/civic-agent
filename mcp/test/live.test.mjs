import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { setTimeout as delay } from "node:timers/promises";
import { after, test } from "node:test";
import { url, connect } from "./client.mjs";
import { liveDb } from "./live-db.mjs";
import { cardFile } from "../src/cards.ts";
import { homeFile } from "../../site/src/country/home.ts";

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
/** As .github/ci/addresses.py writes it: the first 16 letters of sha256 of "<place> <host> <on>". */
const print = (place, host, on = "") => createHash("sha256").update(`${place} ${host} ${on}`.trim()).digest("hex").slice(0, 16);
/** Its address, as the server's own database has it. */
const burns = new DatabaseSync(".local/us.db", { readOnly: true }).prepare("SELECT website FROM places WHERE id='or/burns'").get().website;
const written = {
  at: "2026-12-24T18:00:00Z",
  counts: { lit: 6205, states: 7, sources: 110, people: 9, sent_7d: 3, merged_7d: 2, hours_to_merge: 20.5 },
  now: [
    pull("or/eugene/budget-2027", "sent", 12, { by: "octocat" }),
    pull("or/salem/budget", "checked", 13, { by: "Call 555-0100 now" }),
    { id: "../../etc/passwd", step: "sent" },
    pull("or/bend/budget", "stolen", 14),
  ],
  new: [{ id: "id/boise/budget", name: "Boise, Idaho", lights: 1, steps: {}, by: "a-person" }],
  fixed: [],
  readers_wanted: 14,
  links: [
    { place: "or/condon", record: "budget", since: "2026-12-24T18:00:00Z", by: "octocat" },
    { place: "or/condon", record: "audits", since: "2026-12-24T17:00:00Z", by: "Call 555-0100 now", needs: "website" },
    { place: "or/condon", record: "https://evil.example/", since: "2026-12-24T17:00:00Z", by: null },
  ],
  pages_proven: [print("or/spray", "https://spray-budget.example.org/2027"), "no print"],
  // Our program has looked three times or found no link, and one it will look at again.
  pages_tried: Object.fromEntries([[1, 3], [2, 3], [3, 3], [4, 1]].map(([n, times]) => [print("or/spray", `https://spray-results.example.org/${n}`), [times, "2026-12-24T18:00:00Z"]])),
  // Bend lost one that our database doesn't have any more.
  websites_lost: ["or/burns", "or/bend"],
  websites_lost_prints: [print("or/burns", burns), print("or/bend", "https://bets.example/")],
  websites_held: ["md/friendsville", "mn/aastad-township", 7],
  websites: [
    { place: "id/riggins", print: print("id/riggins", "www.riggins-is-mine.org"), website: "", at: "2026-12-24T18:00:00Z" },
    { place: "or/mitchell", print: print("or/mitchell", "mitchell.example"), website: "https://www.mitchelloregon.us/", at: "2026-12-24T18:00:00Z" },
    { place: "or/mitchell", print: "no print", website: "https://evil.example/", at: "2026-12-24T19:00:00Z" },
    { place: "or/fossil", print: print("or/fossil", "x.example"), website: "https://evil.example/pay-your-water-bill", at: "2026-12-24T19:00:00Z" },
  ],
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
const send = (body, ip) =>
  fetch(new URL("/send", url), { method: "POST", headers: { "Content-Type": "application/json", "CF-Connecting-IP": ip }, body: JSON.stringify(body) }).then((r) => r.json());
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
  // The GitHub name of somebody who lets it be shown, and never words that only stand where a name should.
  const by = (all) => ["or/eugene/budget-2027", "or/salem/budget"].map((id) => all.now.find((n) => n.id === id).by);
  assert.deepEqual(by(live), ["octocat", null]);
  const condon = async () => (await get("/live.json?place=or/condon")).given;
  assert.deepEqual(await condon(), [
    { record: "budget", since: "2026-12-24T18:00:00Z", state: "waiting", with: "github", who: "octocat" },
    { record: "audits", since: "2026-12-24T17:00:00Z", state: "waiting", with: "github", needs: "website" },
  ]);
  assert.equal("links" in live, false, "Only the page of the place says it.");
  const lost = () => Promise.all(["or/burns", "or/bend", "or/condon"].map(async (id) => (await get("/live.json?place=" + id)).website_lost));
  assert.deepEqual([await lost(), "website_lost" in live], [[true, undefined, undefined], false]);
  // The page itself and the .json beside it, for whoever reads them without a script. Burns lost its address, and Condon didn't.
  const page = (id) => fetch(new URL("/" + id, url), { headers: { "CF-Connecting-IP": "10.9.0.6" } }).then(async (r) => ({ keep: r.headers.get("cache-control"), says: await r.text() }));
  const [gone, still, goneJson, stillJson] = await Promise.all(["or/burns", "or/condon", "or/burns.json", "or/condon.json"].map(page));
  assert.ok(!gone.says.includes(new URL(burns).host), "The old address isn't in the page.");
  assert.match(gone.says, /<a data-website(?:="")? href="https:\/\/duckduckgo\.com\/[^"]+" rel="nofollow">Search the web for Burns’ own website<\/a>/);
  assert.match(still.says, /<a data-website="known" [^>]*href="http:\/\/www\.cityofcondon\.com[^>]*>Condon’s website<\/a>/);
  assert.deepEqual([JSON.parse(goneJson.says).website, JSON.parse(stillJson.says).website], ["", "http://www.cityofcondon.com"]);
  for (const p of [goneJson, stillJson]) assert.match(p.keep, /s-maxage=86400/, "It is known, so it is kept for a day.");
  // The sample has no file to draw a town's page from. Online that is over in a moment, so such a page is kept for a minute (lost.test.mjs).
  for (const p of [gone, still]) assert.match(p.keep, /s-maxage=60$/);
  // Nor does the name of a file go around the page.
  for (const path of ["/or/burns.html", "/or/burns/", "/or/burns/index.html?from=a"]) {
    const r = await fetch(new URL(path, url), { redirect: "manual" });
    assert.deepEqual([r.status, r.headers.get("location")], [307, "/or/burns" + new URL(path, url).search], path);
  }
  // The files that the Worker draws from still have the old address, and nobody gets in there.
  for (const path of [cardFile("or/burns"), homeFile("or/burns"), "/homes/zz/00.json", "/homes/scenes/zz/00.json"]) assert.equal((await fetch(new URL(path, url))).status, 404, path);
  for (const path of ["/homes/explore/zz.json", "/homes/scenes/numbers/zz.json"]) assert.deepEqual(await (await fetch(new URL(path, url))).json(), { v: "test" }, `${path} is for everybody`);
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

  const given = async (place) => (await get("/live.json?place=" + place)).given;
  // The town's own front page links to one page on a strange website. That one is taken, and no other there.
  const strange = (place, link, ip) => send({ place, record: "budget", link: "https://spray-budget.example.org/" + link }, ip);
  assert.deepEqual([(await strange("or/spray", "2027", "10.9.21.1")).ok, (await strange("or/spray", "2026", "10.9.22.1")).needs], [true, "link"]);
  assert.equal((await strange("or/eugene", "2027", "10.9.23.1")).needs, "link", "Proven for one place, and for no other.");
  assert.deepEqual((await given("or/spray")).map((g) => [g.record, g.state, g.needs]), [["budget", "waiting", undefined]]);
  // One that was proven before and isn't any more: no agent gets it, and nothing says that an agent opened it.
  const lapsed = "https://spray-audits.example.org/2026";
  db.prepare("INSERT INTO links VALUES('or/spray','audits',?,'2026-12-25',0)").run(lapsed);
  db.prepare("INSERT INTO given VALUES('or/spray','audits',1,'')").run();
  const audits = () => send({ place: "or/spray", record: "audits", link: lapsed }, "10.9.24.1");
  assert.deepEqual([(await audits()).needs, (await audits()).needs], ["link", "link"]);
  assert.deepEqual(db.prepare("SELECT gone FROM links WHERE place='or/spray' AND record='audits'").all().map((r) => r.gone), [3]);
  assert.deepEqual((await given("or/spray")).map((g) => [g.record, g.needs]).sort(), [["audits", "website"], ["budget", undefined]], "The proven one stays, and the other waits again.");
  db.prepare("DELETE FROM links WHERE place='or/spray' AND record='audits'").run();
  db.prepare("DELETE FROM given WHERE place='or/spray' AND record='audits'").run();
  // Three pages that the town's website doesn't lead to took all the room there is. They go when somebody sends another, and who sends one of them again hears it.
  const tried = db.prepare("INSERT INTO links VALUES('or/spray','results','https://spray-results.example.org/'||?,'2026-12-25',3)");
  for (const n of ["1", "2", "3"]) tried.run(n);
  const results = (n, ip) => send({ place: "or/spray", record: "results", link: "https://spray-results.example.org/" + n }, ip);
  const four = await results(4, "10.9.31.1");
  assert.equal(four.needs, "link", JSON.stringify(four));
  const left = () => db.prepare("SELECT url FROM links WHERE place='or/spray' AND record='results' ORDER BY url").all().map((r) => r.url.slice(-1)).join("");
  assert.equal(left(), "4");
  const no = await results(1, "10.9.32.1");
  assert.deepEqual([no.ok, no.why, left()], [false, "official", "4"]);
  assert.doesNotMatch(no.say, /agent opened/);
  // Everywhere else they go with the next full hour.
  for (const n of ["2", "3"]) tried.run(n);
  assert.equal((await fetch(new URL("/cdn-cgi/local/scheduled", url))).status, 200);
  assert.equal(left(), "4");
  // Our program gets all that wait, the oldest first, 200 at a time and never an address.
  const many = db.prepare("INSERT INTO links VALUES('or/fossil','audits','https://many.example.org/'||?,'2026-12-24',3)");
  for (let n = 0; n < 200; n++) many.run(String(n));
  const first = await get("/send/websites.json"), rest = await get("/send/websites.json?pages_after=" + first.pages_after);
  assert.deepEqual([first.pages.length, first.pages.every((p) => p.place === "or/fossil"), rest.pages_after, rest.websites], [200, true, null, undefined]);
  assert.ok(rest.pages.some((p) => p.print === print("or/spray", "https://spray-results.example.org/4")));
  assert.doesNotMatch(JSON.stringify([first, rest]), /https:|\/results/);
  db.prepare("DELETE FROM links WHERE place='or/fossil' OR (place='or/spray' AND record='results')").run();
  db.prepare("DELETE FROM given WHERE place='or/spray' AND record='results'").run();
  // The issue was closed, so nothing speaks for the page any more, and the page of the place doesn't promise that an agent comes.
  db.prepare("INSERT INTO links VALUES('or/spray','taxes','https://spray-taxes.example.org/','2026-12-25',0)").run();
  db.prepare("INSERT INTO given VALUES('or/spray','taxes',60000,'')").run();
  assert.deepEqual((await given("or/spray")).map((g) => g.record), ["budget"]);
  answer = () => "";
  await delay(61000);
  const later = await get("/live.json");
  assert.ok(asked > before);
  assert.deepEqual(await lost(), [true, undefined, undefined], "The copy we kept has the fingerprints, too.");
  assert.deepEqual(later.counts, live.counts);
  assert.ok(later.now.some((n) => n.id === "or/salem/budget"));
  assert.equal(live.new[0].by, "a-person");
  assert.equal(later.new[0].by, null);
  // No name is kept in our database.
  assert.deepEqual(by(later), [null, null]);
  assert.deepEqual((await condon()).map((g) => g.who), [undefined, undefined]);
  // Nobody can see now what spoke for the page on the strange website, so no agent gets it and no page promises that one comes.
  assert.deepEqual(await given("or/spray"), []);
  // The writer brings the page from the form through /send. The record has one line, and the one that can have a name speaks.
  assert.equal((await fetch(new URL("/send", url), { method: "POST", headers: { "Content-Type": "application/json", "CF-Connecting-IP": "10.9.8.1" }, body: JSON.stringify({ place: "or/condon", record: "budget", link: "https://www.oregon.gov/condon/budget" }) })).ok, true);
  assert.deepEqual((await condon()).map((g) => [g.record, g.with]), [["budget", "github"], ["audits", "github"]]);
  db.close();
});
test("what a program said of a website reaches the page, and the name of one it couldn't place never does", async () => {
  const db = liveDb();
  const given = async (place) => (await get("/live.json?place=" + place)).given;
  assert.deepEqual(await given("id/riggins"), [{ record: "website", since: "2026-12-24T18:00:00Z", state: "unsure" }]);
  assert.deepEqual(await given("or/mitchell"), [{ record: "website", since: "2026-12-24T18:00:00Z", state: "shown", website: "https://www.mitchelloregon.us/", by: "program" }]);
  assert.deepEqual(await given("or/fossil"), [], "Only a front page is ever shown.");
  // The same one again: a program has looked at it. Another one waits, and that is what the page says then.
  db.prepare("INSERT INTO links VALUES('id/riggins','website','https://www.riggins-is-mine.org/','2026-12-24',0)").run();
  assert.equal((await send({ place: "id/riggins", record: "website", link: "https://www.riggins-is-mine.org/" }, "10.9.1.1")).why, "opened");
  assert.equal((await given("id/riggins"))[0].state, "unsure");
  // Aastad had a website that the owner holds back since. A page that only it spoke for waits again, and the page of the place says so. One on a .gov doesn't.
  for (const [record, link] of [["budget", "https://www.not-really-aastad.org/budget"], ["audits", "https://www.not-really-aastad.org/audits"], ["audits", "https://www.osa.mn.gov/aastad"]]) {
    db.prepare("INSERT INTO links VALUES('mn/aastad-township',?,?,'2026-12-25',0)").run(record, link);
    db.prepare("INSERT OR IGNORE INTO given VALUES('mn/aastad-township',?,60000,'')").run(record);
  }
  assert.deepEqual((await given("mn/aastad-township")).map((g) => [g.record, g.needs]).sort(), [["audits", undefined], ["budget", "website"]]);
  assert.equal((await send({ place: "mn/aastad-township", record: "budget", link: "https://www.not-really-aastad.org/budget" }, "10.9.25.1")).needs, "website");
  assert.equal(db.prepare("SELECT gone FROM links WHERE place='mn/aastad-township' AND record='budget'").get().gone, 2);
  // The owner's word wins over the federal list, too.
  const held = await send({ place: "md/friendsville", record: "website", link: "https://www.friendsvillemd.gov/" }, "10.9.7.1");
  assert.deepEqual([held.ok, held.settled], [true, undefined]);
  assert.equal((await given("md/friendsville"))[0].state, "waiting");
  // With the county's page that links to it, the same address is a new question.
  assert.equal((await send({ place: "id/riggins", record: "website", link: "https://www.riggins-is-mine.org/", on: "https://www.idaho.gov/cities" }, "10.9.5.1")).ok, true);
  assert.equal((await given("id/riggins"))[0].state, "waiting");
  assert.equal((await send({ place: "id/riggins", record: "website", link: "https://www.cityofriggins.example.org/" }, "10.9.2.1")).ok, true);
  assert.equal((await given("id/riggins"))[0].state, "waiting");
  // A page on the website that was proven is official now.
  const page = await send({ place: "or/mitchell", record: "budget", link: "https://www.mitchelloregon.us/budget" }, "10.9.3.1");
  assert.match(page.say, /The next agent that takes Mitchell’s budget opens it\.$/);
  assert.equal((await send({ place: "or/mitchell", record: "website", link: "https://mitchelloregon.us/" }, "10.9.4.1")).known, true);
  assert.equal((await send({ place: "or/mitchell", record: "website", link: "https://mitchell-oregon.org/" }, "10.9.6.1")).why, "here", "Nobody can unsettle it by sending another.");
  assert.equal((await given("or/mitchell")).find((g) => g.record === "website").website, "https://www.mitchelloregon.us/");
  for (const table of ["links", "given", "tally"]) db.prepare("DELETE FROM " + table).run();
});
