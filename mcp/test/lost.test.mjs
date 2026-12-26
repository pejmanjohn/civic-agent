/* A place's page is kept for a day. When its website is lost today, the copy goes, and the next visitor gets it without the address. */
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { gzipSync } from "node:zlib";
import { createServer } from "vite";
import { copyDay } from "../../site/src/country/seats.ts";
import { databases } from "./d1.mjs";

const store = new Map();
globalThis.caches = { default: { match: async (r) => store.get(r.url)?.clone(), put: async (r, copy) => void store.set(r.url, copy) } };
globalThis.__BUILD__ = "test";
globalThis.__INDEX_PAGES__ = {};
globalThis.__PLACE_NAMES__ = Array.from({ length: 4096 }, () => gzipSync(JSON.stringify({ "or/condon": "Condon", "or/burns": "Burns" })).toString("base64"));
const server = await createServer({ configFile: false, logLevel: "error", server: { middlewareMode: true, ws: false }, appType: "custom" });
after(() => server.close());
const { site } = await server.ssrLoadModule("/src/place-page.ts");
const base = databases(process.env.MCP_LOCAL_STATE, ".local/assets"), real = base.ASSETS.fetch;
// Burns gets a link to a page on nobody's .gov address. That one is only named while Burns, its county and Oregon have their websites.
base.ASSETS.fetch = async (url) => {
  const reply = await real(url), text = await reply.clone().text();
  if (!text.includes('"or/burns"')) return reply;
  const cards = JSON.parse(text), card = Array.isArray(cards) ? cards.find((c) => c.id === "or/burns") : cards["or/burns"];
  if (card?.leads) card.leads.push({ url: "https://burns-budget.example.org/2027" });
  return Response.json(cards);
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
