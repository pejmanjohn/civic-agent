// The page of a town, from made-up answers. No server and no database.
import assert from "node:assert/strict";
import { test } from "node:test";
import { asked, FORMAT, homeFile, linesOf } from "../../site/src/country/home.ts";
import { inTime, onDay } from "../../site/src/country/gate.ts";
import { caution, cautionAlone } from "../../site/src/country/checked.ts";
import { ends, one, townSlots } from "../../site/src/country/town.ts";
import { askOf } from "../src/straight.ts";

const by = "Census Bureau",
  span = "2020 to 2024";
const card = (more = {}) => ({
  id: "wa/somewhere",
  name: "Somewhere",
  kind: "city",
  state: "wa",
  county: "wa/some-county",
  population: 20_000,
  website: "https://www.somewhere.gov/",
  squares: { officials: {}, budget: {}, laws: {}, meetings: {}, spending: {}, audits: {}, elections: {} },
  leads: [],
  lit: 0,
  ...more,
});
const own = (more = {}) => ({
  a: [
    ["rent", "**$2,000** a month, for the middle renter, with utilities.", span, by, "$1,000", ""],
    ["own-home", "**64%** of them.", span, by, "64%", ""],
    ["home-value", "**$300,000**, for the middle home.", span, by, "$200,000", ""],
    ["sales-tax", "The sales tax is **10.3%**. It goes to 10.41% on January 1, 2027.", "2026", "The state", "", "", "", "2026-12-31"],
    ["congress", "Somewhere is in the **9th** U.S. House district. That term ends on January 3, 2027.", "2026", "", "", "", "", "2027-01-02"],
    ["people", "**20,000** in July 2025.", "July 2025", by, "", ""],
  ],
  soon: { id: "sales-tax", now: "10.3%", then: "10.41%", day: "2027-01-01" },
  names: [{ id: "wa/some-county", name: "Some County" }],
  c: "wa/some-county",
  state: "Washington",
  does: "City",
  ...more,
});
const view = (today, more = {}) => ({ card: card(more.card), own: own(more.own), today });
const page = (today, more) => townSlots(view(today, more)).town;

const told = /On January 1, the sales tax here goes from 10\.3% to/;
test("a change opens the page until the day before it, as its row does", () => {
  for (const today of ["2026-12-26", "2026-12-31"]) {
    assert.match(one(view(today)).say, told);
    assert.match(page(today), /<div class="one1" data-until="2026-12-31">/);
  }
  for (const today of ["2027-01-01", "2027-02-10", "2026-09-01"]) {
    assert.doesNotMatch(one(view(today)).say, told);
    assert.doesNotMatch(page(today), told);
  }
});

test("a page that was built ahead is on every later day what it would be when drawn on it: its first line, rows, windows and counts", () => {
  const v = view("2026-12-26"),
    built = `<main>${inTime(v.today, ends(v), (today) => page(today))}</main>`;
  const answered = (html) => /<\/i>([\d,]+) questions answered/.exec(html)[1];
  assert.deepEqual(ends(v).toSorted(), ["2026-09-30", "2026-12-31", "2026-12-31"]);
  for (const today of ["2026-12-26", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03", "2027-02-01", "2028-06-01"])
    assert.equal(onDay(built, today), onDay(`<main>${page(today)}</main>`, today), today);
  assert.deepEqual(["2026-12-31", "2027-01-01", "2027-01-03"].map((day) => answered(onDay(built, day))), ["6", "6", "6"]);
  // One that is built before the change comes near says so when it does.
  const early = { ...v, today: "2026-09-01" };
  const from = inTime(early.today, ends(early), (today) => page(today));
  assert.doesNotMatch(onDay(from, "2026-09-30"), told);
  assert.match(onDay(from, "2026-10-01"), told);
});

test("an answer that waits for a day leaves the page when the day comes", () => {
  assert.match(page("2026-12-31"), /It goes to 10\.41%/);
  assert.match(page("2026-12-31"), /<li data-until="2026-12-31">/, "a page that was built ahead says how long it holds");
  assert.doesNotMatch(page("2027-01-01"), /It goes to 10\.41%/);
  assert.match(page("2027-01-01"), /<a href="\/wa\/somewhere\/ask\/sales-tax"><span class="q">What is the sales tax\?<\/span> <span class="a">This changed on January 1, 2027\. The answer says what holds now\.<\/span> <small><\/small>/, "its answer knows the new rate");
  // Congress has a clock of its own, so its line turns by itself, and is there on every page.
  const seat = (html) => /\/ask\/congress"><span class="q">[^<]*<\/span> <span class="a"[^>]*>(.*?)<\/span> <small[^>]*>([^<]*)/.exec(html).slice(1).join(" | ").replace(/<[^>]+>/g, "");
  assert.match(seat(onDay(page("2027-01-03"), "2027-01-03", "2027-01-02")), /^Somewhere is in the 9th U\.S\. House district\. \| 2026$/);
  assert.equal(seat(onDay(page("2027-01-03"), "2027-01-03", "2027-01-03")), "A new Congress began on January 3, 2027. We don’t have its members yet. | ");
});

test("every caution about an unchecked number stands under it, also the one that says how far out it is", () => {
  const all = ["city", "town", "county", "school", "district"].flatMap((kind) => ["spending", "roads", "police", "biggest", undefined].flatMap((item) => [undefined, { times: 2.4, among: "city of its size in the state" }, { times: 31, among: "one of the state’s counties with 50,000 people or more" }].flatMap((far) => [caution(kind, item, far), cautionAlone(kind, item, far)])));
  assert.ok(new Set(all).size > 20);
  for (const care of new Set(all)) {
    const html = page("2026-12-26", { own: { a: [...own().a, ["spending", `**About $64 million**, or $2,500 for each resident, in 2024. ${care}`, "2024", by, "", ""]] } });
    assert.ok(html.includes(`in 2024.</span> <small>${care} Census Bureau, 2024</small>`), care);
  }
});

test("the picture can be counted, and each dark window leads to what is missing", () => {
  const html = page("2026-12-26"),
    street = html.match(/<svg class="street st-narrow".*?<\/svg>/gs).join("");
  const panes = (kind) =>
    [...street.matchAll(new RegExp(`class="${kind}" d="([^"]+)"`, "g"))].reduce((n, [, d]) => n + d.split("M").length - 1, 0);
  const [, answered, not] = /<\/i>([\d,]+) questions answered<\/span><span><i><\/i>([\d,]+) not yet/.exec(html);
  assert.equal(panes("st-lit"), Number(answered));
  assert.equal(panes("st-dim"), Number(not));
  const links = [...street.matchAll(/href="#(no-[a-z-]+)"/g)].map(([, id]) => id);
  assert.equal(links.length, Number(not));
  for (const id of links) assert.ok(html.includes(`id="${id}"`), id);
});

test("a building stands without its spending, and asks for it", () => {
  const html = page("2026-12-26");
  assert.match(html, /<b>City hall<\/b> <span class="num1">1 of 8<\/span> <small class="pho">answers<\/small>/);
  assert.match(html, /id="no-spending"><b>What did the city spend its money on\?/);
  const spent = page("2026-12-26", {
    own: { a: [...own().a, ["spending", "**$64.8 million** in 2024.", "2024", "The auditor", "", "$2,509"]] },
  });
  assert.match(spent, /<span class="num1">\$2,509<\/span> <small class="pho">a person<\/small> <small class="pho">in 2024<\/small>/);
  assert.doesNotMatch(spent, /id="no-spending"/);
});

test("a bar stands only where it says something, the furthest from the state first", () => {
  const bars = [...page("2026-12-26").matchAll(/<span class="bar-name">(.*?)<\/span>/g)].map(([, name]) => name);
  assert.deepEqual(bars, ["Rent and utilities for a month", "What owners think a home is worth"]);
});

test("low test results don't open the page of a school district", () => {
  const school = (share) =>
    one({
      card: card({ id: "wa/schools/somewhere", kind: "school" }),
      own: own({
        soon: undefined,
        a: [
          ["graduation", `**${share}** graduated in four years.`, "class of 2026", "The state", "83%", ""],
          ["people", "**20,000** in July 2025.", "July 2025", by, "", ""],
        ],
      }),
      today: "2026-12-26",
    }).say;
  assert.match(school("96%"), /96%/);
  assert.doesNotMatch(school("19%"), /19%/);
});

test("without its file a town has no such page, and the caller draws the plain one", async () => {
  const file = { v: FORMAT, by: [by], places: { "wa/somewhere": { ...own({ c: undefined }), n: 1, a: [["people", "**20,000** in July 2025.", "July 2025", 0]] } } };
  assert.equal((await linesOf("wa/somewhere", async (path) => (path === homeFile("wa/somewhere") ? file : undefined))).own.a[0][3], by);
  assert.equal(await linesOf("wa/somewhere", async () => undefined), undefined);
  assert.equal(await linesOf("wa/elsewhere", async () => file), undefined);
  assert.equal(await linesOf("wa/somewhere", async () => ({ places: {} })), undefined);
  assert.equal(await linesOf("wa/somewhere", () => Promise.reject(new Error("offline"))), undefined);
});

test("every question on the page is one that /answer knows", () => {
  for (const id of asked) assert.ok(askOf(id), id);
});

test("a town whose website somebody else has by now is looked for on the web, and its old address is nowhere", () => {
  const known = page("2026-12-26");
  assert.equal(known.match(/data-look=/g).length, known.match(/id="no-/g).length, "scripts/place.ts finds every one of these links");
  assert.match(known, />Look on somewhere\.gov</);
  const gone = page("2026-12-26", { card: { website: "" } });
  assert.doesNotMatch(gone, /somewhere\.gov/);
  assert.match(gone, />Search the web</);
  // One that no program could place is linked, and never called the town's own.
  const unsure = page("2026-12-26", { card: { website_unsure: true } });
  assert.doesNotMatch(unsure, /Look on somewhere|own website/);
});

test("what people brought for a place stands first, and its own news opens the page", () => {
  const papers = [{ id: "budget", record: "budget", brought: true, question: "Approved spending", answer: "**$1.2 billion**", when: "", href: "/wa/somewhere/budget" }];
  const news = { ask: "What does it plan to spend more on?", say: "The airport.", from: "From its budget.", link: "/wa/somewhere/budget" };
  const v = { ...view("2026-12-26", { own: { soon: undefined } }), papers, news, credit: '<p class="credit">Brought by @a.</p>' };
  const html = townSlots(v).town;
  assert.match(html, /<span class="q">What does it plan to spend more on\?<\/span> The airport\./);
  assert.match(html, /Approved spending<\/span> <span class="a"><span class="n">\$1\.2 billion/);
  assert.match(html, /Brought by @a\./);
  assert.match(html, /<b>Money<\/b> <span>Its own budget<\/span>/);
  assert.doesNotMatch(html, /id="no-budget"/);
  assert.match(html, /<b>City hall<\/b> <span class="num1">2 of 8<\/span>/);
});

test("nobody is asked for what somebody else keeps, and the page leads there", () => {
  const all = Object.fromEntries([...Object.keys(card().squares), "taxes", "payments", "services", "results", "lawsuits"].map((r) => [r, { own: "none", elsewhere: "wa/large-city" }]));
  const run = [{ id: "wa/large-city", name: "Large City" }];
  const whole = page("2026-12-26", { card: { kind: "county", squares: all }, own: { run } });
  assert.match(whole, /<a href="\/wa\/large-city">Large City<\/a> runs it\./);
  assert.match(whole, /Large City<\/a> runs this county\. What it decides, plans and spends is on/);
  assert.doesNotMatch(whole, /id="no-|What’s missing|not yet/);
  // Only a part of it: the rest is still asked for.
  const part = page("2026-12-26", { card: { squares: { ...card().squares, budget: all.budget, audits: all.audits } }, own: { run } });
  assert.match(part, /<a href="\/wa\/large-city">Large City<\/a> has its budget and audits\./);
  assert.doesNotMatch(part, /id="no-(?:budget|debt)"|runs it/);
  assert.match(part, /id="no-council"/);
});

test("how often an unchecked number is wrong stands right under it", () => {
  const say = "**About $64 million**, or $2,500 for each resident, in 2024, by the Census Bureau’s count.", care = "Where somebody checked, that count was off by a quarter or more for about 1 city in 4.";
  const html = page("2026-12-26", { own: { a: [...own().a, ["spending", `${say} ${care}`, "2024", by, "", ""]] } });
  assert.match(html, /<span class="n">About \$64 million<\/span>, or \$2,500 for each resident, in 2024, by the Census Bureau’s count\.<\/span> <small>Where somebody checked, that count was off by a quarter or more for about 1 city in 4\. Census Bureau, 2024<\/small>/);
  assert.doesNotMatch(html, /class="num1">(?:About )?\$(?:64|2,500)/, "and it never stands under a building");
});

test("a damaged line is no line, and the page is drawn from the tables", async () => {
  const whole = { v: FORMAT, by: [by], places: { "wa/somewhere": { n: 1, a: [["people", "**20,000** in July 2025.", "July 2025", 0]], names: [], state: "Washington" } } };
  const read = (file) => linesOf("wa/somewhere", async () => file);
  assert.ok(await read(whole));
  const mine = whole.places["wa/somewhere"], [line] = mine.a, but = (more) => ({ ...whole, places: { "wa/somewhere": { ...mine, ...more } } });
  const { by: _, ...unnamed } = whole, { v: __, ...old } = whole;
  for (const [what, file] of Object.entries({
    "no list of offices": unnamed, "an older format": old, "another format": { ...whole, v: "1" }, "nothing": null, "a word": "oops", "an empty list of offices": { ...whole, by: [] },
    "no answers any more": but({ a: [] }), "one answer short": but({ n: 2 }), "no number of answers": but({ n: undefined }), "the same answer twice": but({ n: 2, a: [line, line] }),
    "a question that the page doesn't have": but({ a: [["favorite-color", ...line.slice(1)]] }), "not an answer": but({ a: [7] }), "no names": but({ names: undefined }), "an empty name": but({ names: [null] }),
    "no state": but({ state: undefined }), "half a change": but({ soon: { id: "sales-tax" } }), "its county isn't there": but({ c: "wa/some-county" }), "its schools aren't there": but({ s: "wa/schools/somewhere" }),
  })) assert.equal(await read(file), undefined, what);
  assert.ok(await linesOf("wa/somewhere", async (path) => (path === homeFile("wa/some-county") ? { ...whole, places: { ...whole.places, "wa/some-county": mine } } : but({ c: "wa/some-county" }))), "and with its county it is whole");
});
