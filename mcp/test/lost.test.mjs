/* A place's page is kept for a day. When its website is lost today, the copy goes, and the next visitor gets it without the address. A page that the
   site's build made weeks ago goes through the same, and what has its day leaves it. */
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { gzipSync } from "node:zlib";
import { createServer } from "vite";
import { FORMAT, homeFile, numbersFile } from "../../site/src/country/home.ts";
import { sitesLine } from "../../site/src/country/gate.ts";
import { copyDay } from "../../site/src/country/seats.ts";
import { databases } from "./d1.mjs";

const store = new Map();
globalThis.caches = { default: { match: async (r) => store.get(r.url)?.clone(), put: async (r, copy) => void store.set(r.url, copy) } };
globalThis.__BUILD__ = "test";
globalThis.__INDEX_PAGES__ = {};
globalThis.__PLACE_NAMES__ = Array.from({ length: 4096 }, () => gzipSync(JSON.stringify({ "or/condon": "Condon", "or/burns": "Burns", "wa/index": "Index", "wa/schools/index": "Index School District", wa: "Washington" })).toString("base64"));
/** As much of it as a drawn page needs here: what is put into its template, one part after the other. */
globalThis.HTMLRewriter = class {
  parts = [];
  on(selector, { element }) {
    if (selector === "[data-place]")
      for (const part of ["name", "line", "town", "here", "missing"]) element({ getAttribute: () => part, setInnerContent: (html) => this.parts.push(html), remove() {} });
    return this;
  }
  transform(response) { return new Response(this.parts.join("\n"), response); }
};
const server = await createServer({ configFile: false, logLevel: "error", server: { middlewareMode: true, ws: false }, appType: "custom" });
after(() => server.close());
const { plainPath, site } = await server.ssrLoadModule("/src/place-page.ts");
const base = databases(process.env.MCP_LOCAL_STATE, ".local/assets"), real = base.ASSETS.fetch;
// Burns gets a link to a page on nobody's .gov address. That one is only named while Burns, its county and Oregon have their websites.
const files = new Map([["/_place", "a template"]]);
// What the site's build gives a town: the lines its page is drawn from, and the state's numbers to explore.
const CONDON = { n: 1, a: [["people", "**700** in July 2025.", "July 2025", 0]], none: "council budget", names: [], state: "Oregon" };
const drawnFrom = (home) => files.set(homeFile("or/condon"), JSON.stringify({ v: FORMAT, by: ["The state"], places: { "or/condon": home } }));
drawnFrom(CONDON);
files.set(numbersFile("or/condon"), "{}");
base.ASSETS.fetch = async (request) => {
  const url = request.url ?? request, own = files.get(new URL(url).pathname);
  if (own) return request.headers?.get("if-none-match") ? new Response(null, { status: 304 }) : new Response(own, { headers: { "Content-Type": "text/html", ETag: '"file"' } });
  const reply = await real(url), text = await reply.clone().text();
  if (!text.includes('"or/burns"')) return reply;
  const cards = JSON.parse(text), card = Array.isArray(cards) ? cards.find((c) => c.id === "or/burns") : cards["or/burns"];
  if (card?.leads) card.leads.push({ url: "https://burns-budget.example.org/2027" });
  return Response.json(cards);
};
const open = async (path, lost, headers = {}) => {
  const later = [], r = await site(new Request("https://civic.sh/" + path, { headers }), { ...base, lost }, { waitUntil: (p) => later.push(p) });
  // What never ends doesn't end here either.
  await Promise.race([Promise.all(later), new Promise((done) => setTimeout(done, 60))]);
  return r;
};
const read = async (id, lost) => {
  const later = [], env = { ...base, lost };
  const r = await site(new Request(`https://civic.sh/${id}.json`), env, { waitUntil: (p) => later.push(p) });
  await Promise.all(later);
  return r.json();
};
const none = async () => ({ has: () => false }), condon = async () => ({ has: (id) => id === "or/condon" });

test("a website that is lost today leaves the copy that was kept yesterday", async () => {
  assert.equal((await read("or/condon", none)).website, "http://www.cityofcondon.com");
  assert.equal(store.size, 1);
  // Nobody can say it, or nobody answers: the copy stays.
  assert.equal((await read("or/condon", async () => ({ has: () => true, unknown: true }))).website, "http://www.cityofcondon.com");
  assert.equal((await read("or/condon", async () => { throw new Error("silent"); })).website, "http://www.cityofcondon.com");
  assert.equal((await read("or/condon", condon)).website, "");
  // From then on the new copy is the one, and it isn't drawn at every visit.
  const drawn = store.get([...store.keys()][0]);
  assert.equal((await read("or/condon", condon)).website, "");
  assert.equal(store.get([...store.keys()][0]), drawn);
  // The copy of another place stays as it is.
  assert.ok((await read("or/burns", none)).leads.some((l) => /example\.org/.test(l.url)));
  const kept = `https://civic.sh/_kept/${copyDay("or/burns")}/test/or/burns.json`, burns = store.get(kept);
  await read("or/burns", condon);
  assert.equal(store.get(kept), burns);
  // Its file leads to pages of its county, too, so that one counts as well.
  assert.ok(!(await read("or/burns", async () => ({ has: (id) => id === "or/harney-county" }))).leads.some((l) => /example\.org/.test(l.url)));
  assert.notEqual(store.get(kept), burns);
});

test("a drawn page that was kept yesterday, too, for somebody without a script", async () => {
  const words = async (lost) => (await open("or/condon", lost)).text();
  assert.match(await words(none), /href="http:\/\/www\.cityofcondon\.com/);
  assert.match(await words(none), /href="http:\/\/www\.cityofcondon\.com/, "from the copy");
  assert.equal((await open("or/condon", none)).headers.get("cache-control"), "public, max-age=300, s-maxage=86400");
  const without = await words(condon);
  assert.doesNotMatch(without, /cityofcondon/);
  assert.match(without, /Search the web for Condon’s website/);
});

// The rule at the top of site/src/country/gate.ts. A finished page says in its head whose websites it can lead to, as components/Head.astro writes it.
const site1 = "http://www.cityofcondon.com", head = `<meta name="websites" content="${sitesLine([{ id: "or/condon", website: site1 }, { id: "or/gilliam-county", website: "https://gilliam.example/" }, { id: "or", website: "https://www.oregon.gov/" }])}">`;
const finished = `<head>${head}</head><main><a data-website="known" data-search="https://duckduckgo.com/?q=Condon" href="${site1}" rel="nofollow">Condon’s own website</a> <a data-look="budget" data-search="https://duckduckgo.com/?q=Condon%20budget" href="https://duckduckgo.com/?q=site%3Acityofcondon.com%20budget">Look on cityofcondon.com</a> From <a href="https://docs.cityofcondon.com/2027.pdf">the budget of 2027</a>, <a href="https://gilliam.example/roads">the county</a> and <a href="https://www.oregon.gov/dor/rates">the state</a></main>`;
const pages = { "a finished page": ["or/condon", () => files.set("/or/condon", finished)], "a longer page of the same place": ["or/condon/budget", () => files.set("/or/condon/budget", finished)], "a drawn page": ["or/condon", () => files.delete("/or/condon")], "its JSON": ["or/condon.json", () => {}] };
const leads = (text) => /cityofcondon/.test(text.replace(/Look on cityofcondon\.com|>From [^<]*</g, ""));
const never = () => new Promise(() => {});
/** Every way in which nobody can say within a second. */
const silent = {
  "the list isn't there": async () => ({ has: () => true, unknown: true }), "it breaks": async () => { throw new Error("silent"); }, "it never answers": never,
  "it is late, and says lost": () => new Promise((done) => setTimeout(done, 1150, { has: () => true })), "it is late, and says fine": () => new Promise((done) => setTimeout(done, 1150, { has: () => false })),
  "one place is slow": async () => ({ has: never }),
};
const without = async (failing, run) => { const was = base.ASSETS.fetch; base.ASSETS.fetch = async (r) => (failing.test(new URL(r.url ?? r).pathname) ? new Response(null, { status: 404 }) : was(r)); try { return await run(); } finally { base.ASSETS.fetch = was; } };

test("1. a website that is known to be lost never leaves, also when no other file can be read", async (t) => {
  t.after(() => { files.delete("/or/condon"); files.delete("/or/condon/budget"); });
  for (const [what, [path, set]] of Object.entries(pages)) {
    set(); store.clear();
    assert.ok(leads(await (await open(path, none)).text()), `${what} has it`);
    const text = await (await open(path, condon)).text();
    assert.ok(!leads(text) && !/site%3A|name="websites"/.test(text), `${what}, and its copy from before`);
    store.clear();
    const bare = await without(/^\/(?:cards|homes|near)\//, () => open(path, condon));
    assert.ok(!leads(await bare.text()), `${what}, when neither the card nor another file can be read`);
  }
  files.set("/or/condon", finished);
  const text = await (await open("or/condon", condon)).text();
  assert.match(text, /href="https:\/\/duckduckgo\.com\/\?q=Condon" rel="nofollow">Search the web for Condon’s own website<\/a>/);
  assert.match(text, /href="https:\/\/duckduckgo\.com\/\?q=Condon%20budget">Search the web<\/a>/);
  assert.match(text, /From the budget of 2027, <a href="https:\/\/gilliam/, "a document keeps its name, and the county its link");
  // Nobody else can get a .gov address, so a document there keeps its link, also when the state has lost its own.
  const state = await (await open("or/condon", async () => ({ has: (id) => id === "or" }))).text();
  assert.match(state, /<a href="https:\/\/www\.oregon\.gov\/dor\/rates">the state<\/a>/);
});

test("2. while nobody can say within a second, it is left out and kept for minutes, and a copy that was checked stays", async (t) => {
  t.after(() => { files.delete("/or/condon"); files.delete("/or/condon/budget"); });
  for (const [why, lost] of Object.entries(silent)) {
    // One of each in turn, all at the same time, because each waits a second.
    await Promise.all(["or/condon/budget", "or/condon.json", "or/burns"].map(async (path) => {
      if (path === "or/condon/budget") files.set("/or/condon/budget", finished);
      store.delete([...store.keys()].find((k) => k.endsWith("/" + path)));
      const began = performance.now(), r = await open(path, lost), text = await r.text();
      assert.ok(performance.now() - began < 1600, `${path}: ${why}, and the page doesn't wait for it`);
      assert.equal(r.status, 200);
      assert.ok(!/href="https?:\/\/[^"]*(?:cityofcondon|gilliam\.example)|"website":"http|data-website="known"|site%3A/.test(text), `${path}: ${why}`);
      assert.doesNotMatch(r.headers.get("cache-control") ?? "", /86400/, `${path}: ${why}, so not for a day`);
      if (path.includes("budget")) {
        assert.match(text, /From the budget of 2027, the county and <a href="https:\/\/www\.oregon\.gov/);
        // It isn't what its file says, so it has no mark, and no browser is told later that it has the page already.
        assert.equal(r.headers.get("etag"), null, why);
      }
    }));
    // The copy was made when somebody could say, and it stays for its day.
    for (const path of ["or/condon", "or/condon.json"]) {
      files.delete("/or/condon"); store.delete([...store.keys()].find((k) => k.endsWith("/" + path)));
      await open(path, none);
      const kept = await open(path, lost);
      assert.ok(leads(await kept.text()), `${path}: ${why}, and the copy stays`);
      assert.match(kept.headers.get("cache-control"), /86400/);
    }
  }
});

test("3. a website that is known to be fine stands", async (t) => {
  t.after(() => { files.delete("/or/condon"); files.delete("/or/condon/budget"); });
  for (const [what, [path, set]] of Object.entries(pages)) {
    set(); store.clear();
    const r = await open(path, none), text = await r.text();
    assert.ok(leads(text), what);
    assert.doesNotMatch(text, /name="websites"/, "the line for the Worker stays with the Worker");
    if (!files.has("/" + path)) assert.match(r.headers.get("cache-control"), /s-maxage=86400/, what);
  }
});

test("a finished page says nothing that is over, and a browser gets it once", async (t) => {
  files.set("/or/condon", `<head>${head}</head><main><p data-until="2026-12-31">The old rate</p><p data-from="2027-01-03" data-then="Nobody yet">Who sits in Congress</p></main>`);
  t.after(() => files.delete("/or/condon"));
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-31T20:00:00Z") });
  const first = await open("or/condon", none);
  assert.match(await first.text(), /The old rate.*Who sits in Congress/);
  const mine = { "If-None-Match": first.headers.get("etag") };
  assert.equal((await open("or/condon", none, mine)).status, 304);
  // The year ends at midnight in Oregon, eight hours after London.
  t.mock.timers.setTime(Date.parse("2027-01-01T07:59:00Z"));
  assert.equal((await open("or/condon", none, mine)).status, 304);
  t.mock.timers.setTime(Date.parse("2027-01-01T08:01:00Z"));
  const next = await open("or/condon", none, mine);
  assert.deepEqual([next.status, next.headers.get("etag")], [200, null]);
  assert.doesNotMatch(await next.text(), /The old rate/);
  // And a term in Congress at noon in Washington.
  t.mock.timers.setTime(Date.parse("2027-01-03T16:59:00Z"));
  assert.match(await (await open("or/condon", none)).text(), /Who sits in Congress/);
  t.mock.timers.setTime(Date.parse("2027-01-03T17:01:00Z"));
  assert.match(await (await open("or/condon", none)).text(), />Nobody yet<\/p>/);
});

test("a tax that changes on January 1 opens the page until midnight there, also on a copy that was kept", async (t) => {
  const says = /On January 1, the sales tax here goes from 6% to/;
  drawnFrom({ ...CONDON, n: 2, a: [["sales-tax", "The sales tax is **6%**. It goes to 7% on January 1, 2027.", "2026", 0, "", "", "", "2026-12-31"], ...CONDON.a], soon: { id: "sales-tax", now: "6%", then: "7%", day: "2027-01-01" } });
  t.after(() => drawnFrom(CONDON));
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2027-01-01T07:58:00Z") });
  store.clear();
  const page = async () => (await open("or/condon", none)).text();
  assert.match(await page(), says);
  assert.equal(store.size, 1);
  assert.match(await page(), says, "from the copy");
  t.mock.timers.setTime(Date.parse("2027-01-01T08:01:00Z"));
  const after = await page();
  assert.doesNotMatch(after, says);
  assert.match(after, /This changed on January 1, 2027\. The answer says what holds now\./);
});

test("a page that couldn't be drawn from its lines is kept for a minute, and the right one for a day", async (t) => {
  t.after(() => store.clear());
  const kept = async (path = "or/condon") => { store.clear(); return (await open(path, none)).headers.get("cache-control"); };
  const day = "public, max-age=300, s-maxage=86400", minute = "public, max-age=60, s-maxage=60";
  assert.equal(await kept(), day);
  // Three seconds after a publish the old files are gone and the new ones aren't everywhere.
  assert.equal(await without(/^\/homes\/or\//, kept), minute, "no lines, so it is the plainer page");
  assert.equal(await without(/^\/homes\/explore\//, kept), minute, "nothing to explore");
  const was = files.get(homeFile("or/condon"));
  files.set(homeFile("or/condon"), was.replace(FORMAT, "older"));
  assert.equal(await kept(), minute, "the lines of another release");
  files.set(homeFile("or/condon"), was);
  assert.equal(await kept(), day);
  assert.equal(await without(/^\/homes\//, () => kept("or/condon.json")), day, "a program gets the same card with or without a drawing");
});

test("a page of a place has one address, and the towns called Index keep theirs", () => {
  for (const [path, plain] of Object.entries({
    "/or/condon.html": "/or/condon", "/or/condon/": "/or/condon", "/or/condon/index.html": "/or/condon", "/or/condon.html/": "/or/condon", "/or/condon/budget.html": "/or/condon/budget", "/or/": "/or", "/or.html": "/or", "/or/index.html": "/or",
    "/tribes/navajo-nation.html": "/tribes/navajo-nation", "/or/condon/ask/rent.html": "/or/condon/ask/rent",
    "/wa/index.html": "/wa/index", "/wa/index/": "/wa/index", "/wa/index/index.html": "/wa/index", "/wa/schools/index.html": "/wa/schools/index", "/wa/schools/index/": "/wa/schools/index",
    "/wa/index": undefined, "/wa/schools/index": undefined, "/or/condon": undefined, "/or/condon.json": undefined, "/": undefined, "/about.html": undefined, "/_place.html": undefined, "/or//evil.example/": undefined, "//evil.example/": undefined,
  })) assert.equal(plainPath(path), plain, path);
});
