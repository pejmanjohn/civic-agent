// From January 3, 2027 at noon in Washington no member of the old Congress stands anywhere as if it were today's.
// The sentences are real ones from the database of December 24, 2026.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { mock, test } from "node:test";
import { topicOf } from "../src/asks.ts";
import { gzipSync } from "node:zlib";
import { copyDay, dayAt, ENDS, NEXT, seated, termDay } from "../../site/src/country/seats.ts";
import { onceOver, thisWeek, weekHtml } from "../../site/src/country/council-words.ts";
import { onItsDay } from "../../site/src/country/words.ts";

registerHooks({
  load: (url, context, next) =>
    url.endsWith(".json")
      ? { format: "json", source: readFileSync(new URL(url)), shortCircuit: true }
      : next(url, context),
  resolve: (name, context, next) =>
    next(name, name.endsWith(".json") ? { ...context, importAttributes: { type: "json" } } : context),
});
const { settled } = await import("../../site/src/country/settled.ts");
const { rows } = await import("../../site/src/country/rows.ts");
const { row } = await import("../../site/src/country/slots.ts");

const fact = (say, short = "", label = "until January 3, 2027") => ({ id: "congress", record: "officials", topic: "congress", question: "Who represents it in Congress?", say, short, label, through: "2027-01-03", source: "us/officials-house-districts", by: "Census Bureau, House Clerk and Senate" });
const BEGAN = "A new Congress began on January 3, 2027, and we don't have its members yet.";
const OTHER = "The other seat began a new term that day, and we don't have the name yet.";
const told = {
  "ga/abbeville": [
    fact("Abbeville is in one U.S. House district: the 8th (Austin Scott). That term ends on January 3, 2027. As of December 24, 2026, Georgia's senators are Jon Ossoff and Raphael G. Warnock.", "8th"),
    `Abbeville is in one U.S. House district: the 8th. ${BEGAN} Raphael G. Warnock is one of Georgia's senators. ${OTHER}`,
    "8th",
  ],
  "ca/adelanto": [
    fact("Adelanto is in one U.S. House district: the 23rd (Jay Obernolte). That term ends on January 3, 2027. As of December 24, 2026, California's senators are Adam B. Schiff and Alex Padilla. California drew new districts for the next Congress, and Adelanto stays where it is.", "23rd"),
    `Adelanto is in one U.S. House district: the 23rd. ${BEGAN} California's senators are Adam B. Schiff and Alex Padilla.`,
    "23rd",
  ],
  "al/abbeville": [
    fact("Abbeville is in one U.S. House district: the 1st (Barry Moore). That term ends on January 3, 2027. As of December 24, 2026, Alabama's senators are Tommy Tuberville and Katie Boyd Britt. Alabama drew new districts. From January 3, 2027, Abbeville is in the 2nd.", "1st"),
    `Abbeville is in one U.S. House district: the 2nd. Alabama drew new districts. ${BEGAN} Katie Boyd Britt is one of Alabama's senators. ${OTHER}`,
    "2nd",
  ],
  "al/coosada": [
    fact("Coosada is in one U.S. House district: the 6th (Gary J. Palmer). That term ends on January 3, 2027. As of December 24, 2026, Alabama's senators are Tommy Tuberville and Katie Boyd Britt. Alabama drew new districts. From January 3, 2027, Coosada is in the 2nd with 86.3% of its land and the 6th with 13.7%.", "6th"),
    `Coosada is split between 2 U.S. House districts: the 2nd with 86.3% of its land and the 6th with 13.7%. Land isn't people. Alabama drew new districts. ${BEGAN} Katie Boyd Britt is one of Alabama's senators. ${OTHER}`,
    "2 U.S. House districts",
  ],
  "ar/pulaski-county": [
    fact("Pulaski County is split between 3 U.S. House districts: the 2nd (J. French Hill) with 69.9% of its land, the 1st (Eric A. \"Rick\" Crawford) with 15.5% and the 4th (Bruce Westerman) with 14.7%. Land isn't people. Those terms end on January 3, 2027. As of December 24, 2026, Arkansas's senators are Tom Cotton and John Boozman.", "3 U.S. House districts"),
    `Pulaski County is split between 3 U.S. House districts: the 2nd with 69.9% of its land, the 1st with 15.5% and the 4th with 14.7%. Land isn't people. ${BEGAN} John Boozman is one of Arkansas's senators. ${OTHER}`,
    "3 U.S. House districts",
  ],
  // Inside a sentence it is "the City of Baker School District", and this one begins with it.
  "la/schools/city-of-baker": [
    fact("The City of Baker School District is in one U.S. House district: the 6th (Cleo Fields). That term ends on January 3, 2027. As of December 24, 2026, Louisiana's senators are Bill Cassidy and John Kennedy. Louisiana drew new districts. From January 3, 2027, the City of Baker School District is in the 6th with 71.1% of its land and the 2nd with 28.9%.", "6th"),
    `The City of Baker School District is split between 2 U.S. House districts: the 6th with 71.1% of its land and the 2nd with 28.9%. Land isn't people. Louisiana drew new districts. ${BEGAN} John Kennedy is one of Louisiana's senators. ${OTHER}`,
    "2 U.S. House districts",
  ],
  wy: [
    fact("As of December 24, 2026, Harriet M. Hageman represents all of Wyoming in the U.S. House. Wyoming's senators are John Barrasso and Cynthia M. Lummis.", "Harriet M. Hageman", "in the U.S. House"),
    `All of Wyoming is one U.S. House district. ${BEGAN} John Barrasso is one of Wyoming's senators. ${OTHER}`,
    "one seat",
  ],
  dc: [
    fact("As of December 24, 2026, Eleanor Holmes Norton speaks for the District of Columbia in the U.S. House, and can't vote when it passes a bill.", "Eleanor Holmes Norton", "in the U.S. House"),
    `The District of Columbia has one member in the U.S. House, who can't vote when it passes a bill. ${BEGAN}`,
    "one seat",
  ],
  al: [
    fact("As of December 24, 2026, Alabama has 7 seats in the U.S. House. Alabama's senators are Tommy Tuberville and Katie Boyd Britt.", "7 seats", "in the U.S. House"),
    `Alabama has 7 seats in the U.S. House. ${BEGAN} Katie Boyd Britt is one of Alabama's senators. ${OTHER}`,
    "7 seats",
  ],
};
const on = async (day, f) => {
  mock.timers.enable({ apis: ["Date"], now: new Date(day) });
  try {
    return await f();
  } finally {
    mock.timers.reset();
  }
};

test("a term ends at noon in Washington, not at midnight in London", () => {
  assert.equal(termDay(Date.parse("2027-01-03T16:59:59Z")), "2027-01-02");
  assert.equal(termDay(Date.parse("2027-01-03T17:00:00Z")), "2027-01-03");
});

test("a kept copy is a new one at midnight where the place is, and at noon in Washington", () => {
  const at = (id, iso) => copyDay(id, Date.parse(iso));
  const turns = (id, before, after) => assert.notEqual(at(id, before), at(id, after));
  turns("mn/st-paul", "2027-01-01T05:59:59Z", "2027-01-01T06:00:00Z");
  turns("wa/seattle", "2027-01-01T07:59:59Z", "2027-01-01T08:00:00Z");
  turns("wa", "2027-01-03T16:59:59Z", "2027-01-03T17:00:00Z");
  assert.equal(at("wa/seattle", "2026-12-31T23:59:59Z"), at("wa/seattle", "2027-01-01T01:01:00Z"), "it is still 5 pm in Seattle");
  assert.equal(dayAt("wa/seattle", Date.parse("2027-01-01T01:01:00Z")), "2026-12-31");
  assert.equal(dayAt("us", Date.parse("2027-01-01T05:00:00Z")), "2027-01-01");
});

test("a running Worker forgets the old members at noon, also when it was still reading them", async () => {
  const { keeping } = await import("../src/kept.ts");
  const book = keeping(termDay);
  let reads = 0;
  const read = async () => `${termDay()} ${++reads}`;
  assert.equal(await on("2027-01-03T16:59:00Z", () => book("ak", read)), "2027-01-02 1");
  assert.equal(await on("2027-01-03T16:59:30Z", () => book("ak", read)), "2027-01-02 1");
  assert.equal(await on("2027-01-03T17:01:00Z", () => book("ak", read)), "2027-01-03 2");
  // Begun before noon and finished after it.
  const slow = keeping(termDay);
  let finish;
  const late = await on("2027-01-03T16:59:59Z", () => {
    const got = slow("ak", () => new Promise((done) => (finish = done)));
    return () => got;
  });
  assert.equal(await on("2027-01-03T17:00:01Z", () => slow("dc", async () => "new")), "new");
  finish("old");
  assert.equal(await late(), "old");
  assert.equal(await on("2027-01-03T17:00:02Z", () => slow("ak", async () => "new")), "new");
});

test("what a council's list covers is said for the day it was read", () => {
  assert.equal(
    onItsDay("Everyone the City Council lists as a member today, with the term.", "2026-12-24"),
    "Everyone the City Council listed as a member on December 24, 2026, with the term.",
  );
  assert.equal(
    onItsDay("Every meeting on the city's calendar for the next 60 days, and past meetings of the City Council.", "2026-12-24"),
    "Every meeting on the city's calendar for 60 days from December 24, 2026, and past meetings of the City Council.",
  );
});

test("the line about the next meeting has words for the day after it, for whoever has no script", () => {
  const f = { id: "ca/fresno", name: "Fresno", who: "Fresno’s council", next: ["2026-12-29", "2027-01-14", "2027-01-14", "2027-01-28", "2027-02-11"].map((date) => ({ date, at: "9 am" })) };
  const then = { "data-here": "2026-12-30", "data-then": "We know of meetings on December 29, 2026, January 14, 2027 and January 28, 2027." };
  assert.deepEqual(onceOver(f), then);
  assert.equal(onceOver({ ...f, next: [] }), undefined);
  assert.equal(onceOver({ ...f, next: f.next.slice(0, 1) })["data-then"], "We know of a meeting on December 29, 2026.");
  assert.match(weekHtml(thisWeek(f)), /<span class="a" data-here="2026-12-30" data-then="We know of meetings on /);
  assert.doesNotMatch(weekHtml(thisWeek(f, "2026-12-26")), /data-then/, "with a script the line follows the day by itself");
});

test("the senators whose term ends are the ones of the official list", () => {
  const lines = readFileSync(new URL("../../places/us/officials-congress/entries.csv", import.meta.url), "utf8").split("\n");
  const seats = lines.map((l) => /^senate-([a-z]{2})-[^,]*,[a-z]{2},officials,([\d-]+),([\d-]+),(?:"[^"]*"|[^,]*),(?:"((?:[^"]|"")*)"|([^,]*)),/.exec(l)).filter(Boolean);
  assert.equal(seats.length, 100);
  // With the members of the new Congress in the list, NEXT moves on by two years, and ENDS gets the next third of the Senate.
  assert.equal(seats.map((s) => s[3]).sort()[0], NEXT.from, "NEXT and ENDS in site/src/country/seats.ts belong to an older list");
  assert.deepEqual(
    Object.fromEntries(seats.filter((s) => s[3] === NEXT.from).map((s) => [s[1], s[4] ?? s[5]])),
    ENDS,
  );
});

test("each kind of sentence loses the names on that day, and not a day before", () => {
  for (const [id, [f, after, short]] of Object.entries(told)) {
    const state = id.slice(0, 2);
    assert.equal(seated(f, state, "2027-01-02"), f, id);
    const now = seated(f, state, "2027-01-03");
    assert.equal(now.say, after, id);
    assert.equal(now.short, short, id);
    assert.equal(now.label, "since January 3, 2027");
  }
});

test("Puerto Rico's member stays for four years, and newer data is left alone", () => {
  const pr = fact("As of December 24, 2026, Pablo José Hernández speaks for Puerto Rico in the U.S. House, and can't vote when it passes a bill.", "Pablo José Hernández", "in the U.S. House");
  assert.equal(seated(pr, "pr", "2027-01-04"), pr);
  const newer = fact("Adona is in one U.S. House district: the 2nd (A. New Member). That term ends on January 3, 2029. As of January 9, 2027, Arkansas's senators are B. New Senator and John Boozman.", "2nd");
  assert.equal(seated(newer, "ar", "2027-01-10"), newer);
});

test("everything that reads a place's facts gets the sentence of its day", async () => {
  const [f, after] = told["ga/abbeville"], who = { id: "ga/abbeville", kind: "city" };
  const read = () => settled([f], [], who).map((x) => x.say);
  assert.deepEqual(await on("2027-01-03T16:00:00Z", read), [f.say]);
  assert.deepEqual(await on("2027-01-03T17:30:00Z", read), [after]);
});

test("a row names the member today, and says itself what comes after", async () => {
  const [f] = told["ga/abbeville"], card = { id: "ga/abbeville", name: "Abbeville", kind: "city", state: "ga" };
  const line = (facts) => rows({ card, facts, does: [] }).find((r) => r.id === "congress");
  const before = await on("2026-12-26T12:00:00Z", () => line([f]));
  assert.match(before.answer, /Austin Scott/);
  assert.deepEqual(before.then, { from: "2027-01-03", says: "A new Congress began on January 3, 2027. We don’t have its members yet." });
  assert.match(row(before), /<span class="a" data-from="2027-01-03" data-then="A new Congress began on January 3, 2027\. We don’t have its members yet\.">/);
  const after = await on("2027-01-04T12:00:00Z", () => line([seated(f, "ga")]));
  assert.equal(after.answer, before.then.says);
  assert.equal(after.then, undefined);
});

test("a senator with an initial keeps the whole name", async () => {
  const il = fact("As of December 24, 2026, Illinois has 17 seats in the U.S. House. Illinois's senators are Tammy Duckworth and Richard J. Durbin.", "17 seats", "in the U.S. House");
  const line = await on("2026-12-26T12:00:00Z", () => rows({ card: { id: "il", name: "Illinois", kind: "state", state: "il" }, facts: [il], does: [] }).find((r) => r.id === "congress"));
  assert.match(line.answer, /Tammy Duckworth and Richard J\. Durbin/);
});

test("a finished page is turned on its way out, and the browser's older copy isn't good enough", async () => {
  // The Worker has HTMLRewriter. Here a small one does what the page needs of it.
  globalThis.HTMLRewriter = class {
    on(selector, { element }) {
      assert.equal(selector, "[data-then]");
      this.element = element;
      return this;
    }
    transform(page) {
      const body = page.text().then((html) =>
        html.replace(/(<(\w+)([^>]*\bdata-then="[^"]*"[^>]*)>)[\s\S]*?(<\/\2>)/g, (all, start, _, attributes, end) => {
          let inside;
          this.element({
            getAttribute: (name) => new RegExp(`${name}="([^"]*)"`).exec(attributes)?.[1] ?? null,
            setInnerContent: (text) => (inside = text),
          });
          return inside === undefined ? all : start + inside + end;
        }),
      );
      return new Response(new ReadableStream({ start: async (c) => (c.enqueue(new TextEncoder().encode(await body)), c.close()) }), page);
    }
  };
  globalThis.__BUILD__ = "x";
  const old = `<p><span class="a" data-from="2027-01-03" data-then="Nobody yet.">Austin Scott</span></p>`;
  globalThis.__INDEX_PAGES__ = { "/wa/index": gzipSync(old).toString("base64") };
  globalThis.caches = { default: { match: async () => undefined, put: async () => {} } };
  const { site } = await import("../src/place-page.ts");
  const asked = [];
  let says = old;
  const assets = {
    fetch: async (r) => {
      asked.push(r.headers.get("if-none-match"));
      return new Response(says, { headers: { "Content-Type": "text/html; charset=utf-8", ETag: '"1"' } });
    },
  };
  const get = async () => {
    const r = await site(new Request("https://civic.sh/wa/granger", { headers: { "If-None-Match": '"1"' } }), { ASSETS: assets }, { waitUntil() {} });
    return [await r.text(), r.headers.get("etag")];
  };
  assert.match((await on("2026-12-31T16:00:00Z", get))[0], /Austin Scott/);
  assert.match((await on("2027-01-03T16:00:00Z", get))[0], /Austin Scott/);
  const [after, none] = await on("2027-01-03T18:00:00Z", get);
  assert.match(after, /Nobody yet\.<\/span>/);
  assert.doesNotMatch(after, /Austin Scott/);
  assert.equal(none, null);
  assert.deepEqual(asked, [null, null, null]);
  // The town of Index has its page in the Worker itself, because the assets keep that word for a folder.
  const town = () => site(new Request("https://civic.sh/wa/index"), {}, {}).then((r) => r.text());
  assert.match(await on("2027-01-03T16:00:00Z", town), /Austin Scott/);
  assert.match(await on("2027-01-03T18:00:00Z", town), /Nobody yet/);
  // A term on a council ends at midnight where the place is.
  says = `<p><span data-here="2027-01-01" data-then="Term ended.">Rebecca Noecker</span></p>`;
  const council = (path) => site(new Request("https://civic.sh" + path), { ASSETS: assets }, { waitUntil() {} }).then((r) => r.text());
  assert.match(await on("2027-01-01T05:58:00Z", () => council("/mn/st-paul")), /Rebecca Noecker/);
  assert.match(await on("2027-01-01T06:01:00Z", () => council("/mn/st-paul")), /Term ended/);
  assert.match(await on("2027-01-01T06:01:00Z", () => council("/wa/granger")), /Rebecca Noecker/);
});

test("St. Paul keeps its name when its sentence is taken apart", () => {
  const tell = (say) => topicOf.get("congress").tell({ kind: "city", name: "St. Paul", fact: () => fact(say) });
  const paul = tell("As of December 24, 2026, St. Paul is in one U.S. House district: the 4th (Betty McCollum). That term ends on January 3, 2027.");
  assert.equal(paul.say, "St. Paul is in the **4th** U.S. House district.");
  assert.equal(paul.line, "That term ends on January 3, 2027.");
  assert.match(tell("As of December 24, 2026, Van Hornesville-Owen D. Young Central is split between 2 U.S. House districts: the 19th (Josh Riley) and the 21st (Elise M. Stefanik). Those terms end on January 3, 2027.").say, /^Van Hornesville-Owen D\. Young Central is split between \*\*2\*\* House districts\.$/);
});
