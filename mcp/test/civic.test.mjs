/* civic.sh is about what somebody in office decides, pays for or answers for. Rent, income and how many people there are may stand beside
   that, and they never lead. Whoever asks for one of them still gets it first. */
import assert from "node:assert/strict";
import test from "node:test";
import { answerAt, answerTo } from "../src/answer.ts";
import { first, topicOf } from "../src/asks.ts";
import { readPlace } from "../src/place.ts";
import { askOf } from "../src/straight.ts";
import { background, civicFirst } from "../../site/src/country/civic.ts";
import { HOLDS, holds } from "../../site/src/country/holds.ts";
import { rows } from "../../site/src/country/rows.ts";
import { pictured } from "../../site/src/country/slots.ts";
import { databases } from "./d1.mjs";

const env = databases(process.env.MCP_LOCAL_STATE, ".local/assets");
/** The subject of a link. "How does it compare on rent?" is about rent, too. */
const about = ({ link }) => askOf(/\/ask\/([a-z-]+)/.exec(link)?.[1] ?? "")?.topic.id ?? "";
const offered = async (q) => (await answerTo({ ...env, BOX: "tap" }, { q }, async () => true)).offers.map(about);

test("no list has background before something civic", () => {
  for (const [kind, ids] of Object.entries(first)) assert.deepEqual(ids, civicFirst(ids, (id) => id), kind);
  for (const [id, { next = [] }] of topicOf) {
    assert.ok(next.every((n) => topicOf.has(n)), id);
    // The page shows two, and what comes after them is sorted when it is read.
    assert.ok(!next.slice(0, 2).some(background), `${id} leads to ${next.slice(0, 2)}`);
  }
  for (const word of new Set(HOLDS.flatMap((h) => h.words.split(" ")))) {
    const ids = holds(word, "Bend", "or/bend").map((h) => about({ link: h.href }));
    assert.deepEqual(ids, civicFirst(ids, (id) => id), word);
  }
});
test("what comes after an answer begins with something civic, also after rent", async () => {
  let seen = 0;
  for (const place of ["or/bend", "or/deschutes-county", "or"])
    for (const id of topicOf.keys()) {
      const a = await answerAt(env, `/${place}/ask/${id}`, async () => true);
      if (a?.kind !== "answer" || !a.more.length) continue;
      const ids = a.more.map(about);
      // The made-up Oregon has no answer about anything civic, so nothing else could lead.
      if (ids.every(background)) continue;
      if (background(id)) seen++;
      assert.ok(!background(ids[0]), `/${place}/ask/${id} leads to ${a.more[0].link}`);
    }
  assert.ok(seen > 2);
});
test("the box begins with something civic, unless somebody asks for the other", async () => {
  for (const q of ["is Bend, Oregon well run", "tell me about Bend, Oregon", "what's Bend, Oregon like"])
    assert.ok(!background((await offered(q))[0]), q);
  for (const q of ["how many people live in Bend, Oregon", "Bend, Oregon population without the tourists"])
    assert.equal((await offered(q))[0], "people", q);
});
test("a place without a question begins with something civic", async () => {
  const { facts } = await readPlace(env, "or/bend");
  assert.ok(!background(facts[0].id) && !/people live|fewer people|more people/.test(facts[0].say), facts[0].say);
});

const card = { id: "or/bend", name: "Bend", kind: "city", state: "or", county: "", population: 106926, squares: {}, sources: [], leads: [], lit: 0, website: "" };
const fact = (id, short, say, more = {}) => ({ id, record: "about", question: `${id}?`, say, short, label: "", by: "Census Bureau", url: "https://www.census.gov", source: "us/about-population", through: "2024-06-30", ...more });
const grew = fact("opening", "14.2% more", "Bend has 14.2% more people than in 2020.", { rule: "people", label: "people than in 2020" });
const people = fact("people", "106,926", "106,926 people lived in Bend in July 2025.");
const rent = fact("rent", "$1,800", "The middle renter in Bend paid $1,800 a month.");
const bill = fact("tax-bill", "$3,412", "The middle homeowner in Bend paid $3,412 a year in property tax.", { label: "a year in property tax" });
const seen = (facts) => ({ card, facts, does: "", news: [], counties: [], countySlips: [], stateName: "Oregon", held: {} });

test("the page and the picture of a place lead with something civic when there is something", () => {
  assert.deepEqual(rows(seen([grew, people, rent, bill])).map((r) => r.id), ["tax-bill", "people", "rent"]);
  assert.match(pictured(seen([grew, people, rent, bill])).tells, /property tax/);
  // With nothing else, that many people came is still worth a picture.
  assert.match(pictured(seen([grew, people])).big, /14\.2% more/);
});
