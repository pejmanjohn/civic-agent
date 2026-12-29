// The page of a town, from made-up answers. No server and no database.
import assert from "node:assert/strict";
import { test } from "node:test";
import { asked, behind, FORMAT, homeFile, linesOf } from "../../site/src/country/home.ts";
import { inTime, onDay, withoutSites } from "../../site/src/country/gate.ts";
import { caution, cautionAlone } from "../../site/src/country/checked.ts";
import { forBill } from "../../site/src/country/receipt.ts";
import { ends, one, townSlots } from "../../site/src/country/town.ts";
import { own as wanted } from "../src/wanted.ts";
import { askOf } from "../src/straight.ts";
import { unheld } from "../src/unheld.ts";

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
/** What /ask had no answer to: every question behind a name that isn't among the answers. */
const empty = (a, kind = "city") => behind(kind, new Set(asked)).filter((q) => !a.some(([id]) => id === q));
const own = (more = {}) => ((home) => ({ none: empty(home.a), ...home }))({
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

test("the library stays on the page and the town still needs spending and services", () => {
  const squares = { spending: { own: "loaded", partial: true }, services: { own: "loaded", partial: true }, budget: { own: "loaded" } };
  const city = card({ squares, sources: [], function: "" });
  const work = wanted(city, city, true).map((r) => r.record);
  assert.ok(work.includes("services") && work.includes("spending") && !work.includes("budget"));
  const html = page("2026-12-26", { card: city });
  assert.match(html, /still need the rest of the records on services and spending\./i);
  assert.match(html, /data-give="[^"]*spending/);
});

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
  const answered = (html) => /question we can answer: <b>([\d,]+)<\/b> lit/.exec(html)[1];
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
  const [, answered, not] = /A lit window is a question we can answer: <b>([\d,]+)<\/b> lit, <a href="#add">([\d,]+) dark<\/a>\./.exec(html);
  assert.equal(panes("st-lit"), Number(answered));
  assert.equal(panes("st-dim"), Number(not));
  const links = [...street.matchAll(/href="#(no-[a-z-]+)"/g)].map(([, id]) => id);
  assert.equal(links.length, Number(not));
  for (const id of links) assert.ok(html.includes(`id="${id}"`), id);
});

test("a building stands without its spending, and asks for it", () => {
  const html = page("2026-12-26");
  assert.match(html, /<b>City hall<\/b> <span class="num1">1 of 9<\/span> <small class="pho">answers<\/small>/);
  assert.match(html, /id="no-spending"><label><input [^>]*data-question="What did the city spend its money on\?/);
  const spent = page("2026-12-26", {
    own: { a: [...own().a, ["spending", "**$64.8 million** in 2024.", "2024", "The auditor", "", "$2,509"]] },
  });
  assert.match(spent, /<span class="num1">\$2,509<\/span> <small class="pho">spent<\/small> <small class="pho">a person<\/small> <small class="lap">spent for each resident<\/small> <small class="lap">in 2024<\/small>/);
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
  const file = { v: FORMAT, by: [by], places: { "wa/somewhere": { ...own({ c: undefined }), n: 1, none: "council", a: [["people", "**20,000** in July 2025.", "July 2025", 0]] } } };
  assert.equal((await linesOf("wa/somewhere", async (path) => (path === homeFile("wa/somewhere") ? file : undefined))).own.a[0][3], by);
  assert.equal(await linesOf("wa/somewhere", async () => undefined), undefined);
  assert.equal(await linesOf("wa/elsewhere", async () => file), undefined);
  assert.equal(await linesOf("wa/somewhere", async () => ({ places: {} })), undefined);
  assert.equal(await linesOf("wa/somewhere", () => Promise.reject(new Error("offline"))), undefined);
});

test("every question on the page is one that /answer knows", () => {
  for (const id of [...asked, ...empty([]), ...empty([], "school")]) assert.ok(askOf(id) || unheld.some((u) => u.id === id), id);
});

test("a town whose website somebody else has by now is looked for on the web, and its old address is nowhere", () => {
  const known = page("2026-12-26");
  assert.equal(known.match(/data-look=/g).length, known.match(/class="mi-self"/g).length, "scripts/place.ts finds every one of these links");
  assert.match(known, />Search somewhere\.gov</);
  const gone = page("2026-12-26", { card: { website: "" } });
  assert.doesNotMatch(gone, /somewhere\.gov/);
  assert.match(gone, />Search the web</);
  // One that no program could place is linked, and never called the town's own.
  const unsure = page("2026-12-26", { card: { website_unsure: true } });
  assert.doesNotMatch(unsure, /Search somewhere|own website/);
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
  assert.match(html, /<b>City hall<\/b> <span class="num1">2 of 9<\/span>/);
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
  const whole = { v: FORMAT, by: [by], places: { "wa/somewhere": { n: 1, a: [["people", "**20,000** in July 2025.", "July 2025", 0]], none: "council budget", names: [], state: "Washington" } } };
  const read = (file) => linesOf("wa/somewhere", async () => file);
  assert.ok(await read(whole));
  const mine = whole.places["wa/somewhere"], [line] = mine.a, but = (more) => ({ ...whole, places: { "wa/somewhere": { ...mine, ...more } } });
  const { by: _, ...unnamed } = whole, { v: __, ...old } = whole;
  for (const [what, file] of Object.entries({
    "no list of offices": unnamed, "an older format": old, "another format": { ...whole, v: "1" }, "nothing": null, "a word": "oops", "an empty list of offices": { ...whole, by: [] },
    "no answers any more": but({ a: [] }), "one answer short": but({ n: 2 }), "no number of answers": but({ n: undefined }), "the same answer twice": but({ n: 2, a: [line, line] }),
    "a question that the page doesn't have": but({ a: [["favorite-color", ...line.slice(1)]] }), "not an answer": but({ a: [7] }), "no names": but({ names: undefined }), "an empty name": but({ names: [null] }),
    "not a word about what was asked": but({ none: undefined }), "a list that isn't there": but({ none: 7 }),
    "no state": but({ state: undefined }), "half a change": but({ soon: { id: "sales-tax" } }), "its county isn't there": but({ c: "wa/some-county" }), "its schools aren't there": but({ s: "wa/schools/somewhere" }),
  })) assert.equal(await read(file), undefined, what);
  assert.ok(await linesOf("wa/somewhere", async (path) => (path === homeFile("wa/some-county") ? { ...whole, places: { ...whole.places, "wa/some-county": mine } } : but({ c: "wa/some-county" }))), "and with its county it is whole");
});

test("each building says by name what isn't there, and the list below asks it in full", () => {
  const html = page("2026-12-26"), line = (room) => /<p class="none1"><i><\/i><span>([^<]*)/.exec(new RegExp(`data-room="${room}".*?</section>`, "s").exec(html)[0])?.[1];
  assert.equal(line("hall"), "Not here yet: the people in office, spending, the budget, meetings, votes, debt, election results and building permits");
  assert.equal(line("taxes"), undefined);
  assert.match(html, /<li id="no-council">/);
  const loud = view("2026-12-26");
  assert.match(townSlots({ ...loud, card: { ...loud.card, website: "HTTPS://WWW.SOMEWHERE.ORG/" } }).town, />Search somewhere\.org</);
  assert.match(html, /<p class="lit1">.*?<a href="#add">[\d,]+ dark<\/a>.*?<section id="add">/s, "what looks like a button over the street is one");
  // The schools are the district's: its results aren't looked for on the town's website, and what somebody sends goes to it.
  const taught = { a: [["students", "**900** in fall 2025.", "fall 2025", by, "", "", "", ""]], none: empty([], "school"), names: [], state: "Washington", does: "Elementary and Secondary" };
  const v = { ...view("2026-12-26", { own: { s: "wa/schools/somewhere", names: [{ id: "wa/schools/somewhere", name: "Somewhere School District" }] } }), schools: taught };
  const with_ = townSlots(v).town;
  assert.match(with_, /Not here yet: test results, graduation, teacher pay and closings/);
  assert.match(with_, /value="tests" data-line="Help build civic.sh. Add test results for Somewhere School District, Washington[^"]*" data-question="How do students do on tests\?"/);
  assert.match(with_, /data-for="tests" hidden>No AI agent\? <a href="[^"]*Somewhere%20School%20District%2C%20Washington[^"]*" rel="nofollow noreferrer">Search the web<\/a>\./);
  // Nobody finishes high school in a district for young children.
  assert.doesNotMatch(townSlots({ ...v, schools: { ...taught, does: "Elementary Only" } }).town, /no-graduation/);
  assert.doesNotMatch(townSlots({ ...v, schools: { ...taught, none: taught.none.filter((q) => q !== "math") } }).town, /no-tests/, "one of the two results is enough");
});

test("who decides stands first and is open, then what they charge, and what the market decides stands last", () => {
  const rooms = (html) => [...html.matchAll(/<input type="radio" name="room" value="([a-z]+)"[^>]*?( checked)?>/g)].map(([, id, open]) => id + (open ? " open" : ""));
  const more = [["voted", "**70%** of adult citizens voted in November 2024.", "November 2024", by, "65%", "", "", ""], ["tax-bill", "**$4,880** a year, for a typical homeowner.", span, by, "$4,093", "", "", ""]];
  const html = page("2026-12-26", { own: { a: [...own().a, ...more] } }), room = (id) => new RegExp(`data-room="${id}".*?</section>`, "s").exec(html)[0];
  assert.deepEqual(rooms(html), ["hall open", "taxes", "police", "water", "people"]);
  assert.match(html, /<b>Taxes<\/b> <span class="num1">\$4,880<\/span> <small class="pho">property<\/small> <small class="pho">tax<\/small>/);
  assert.match(html, /<b>People<\/b> <span class="num1">20,000<\/span> <small class="pho">live here<\/small>/);
  for (const id of ["rent", "home-value", "own-home"]) { assert.ok(room("people").includes(`/ask/${id}"`), id); assert.ok(!room("taxes").includes(`/ask/${id}"`), id); }
  assert.ok(room("taxes").includes('/ask/sales-tax"'));
  assert.ok(room("hall").indexOf("/ask/voted") < room("hall").indexOf("Not here yet"), "the answers come before what isn't there");
  // A school district is about its schools.
  const school = townSlots({ card: card({ id: "wa/schools/somewhere", kind: "school" }), today: "2026-12-26", own: own({ c: undefined, a: [["students", "**900** in fall 2025.", "fall 2025", by, "", "", "", ""], ["schools", "**3** in fall 2025.", "fall 2025", by, "", "", "", ""], ["people", "**9,000** in July 2025.", "July 2025", by, "", "", "", ""], more[1]], none: [] }) }).town;
  assert.deepEqual(rooms(school), ["schools open", "taxes", "people"]);
});

test("the line on top is what somebody in office answers for, fair to the town, and says whose number it is", () => {
  const none = { soon: undefined }, line = (id, here, state, until = "") => [id, `**${here}** of something.`, "2025", by, state, "", "", until];
  const top = (a, more = {}, day = "2026-12-26") => one({ ...view(day, { own: { ...none, a: [...own().a.filter((l) => l[0] !== "sales-tax"), ...a], ...more.own } }), ...more.lines })?.say;
  assert.equal(top([]), "**20,000** people live here.", "never the rent or what a home is worth");
  assert.equal(top([line("tax-bill", "$1,673", "$2,822")]), "The typical property tax here is **$1,673** a year. In all of Washington it is $2,822.");
  assert.match(top([line("tax-bill", "$10,000 or more", "$4,556")]), /is \*\*\$10,000 or more\*\* a year/);
  assert.match(top([line("tax-bill", "$2,900", "$2,822"), line("crime-rate", "1.9", "3.1")]), /^There were \*\*1\.9\*\* violent crimes here/);
  assert.match(top([line("tax-bill", "$2,900", "$2,822"), line("crime-rate", "12.2", "2.8"), line("property-crime-rate", "39", "14")]), /property tax/, "more crime than elsewhere doesn't open a page");
  // What is the district's or the county's has their name.
  const names = [{ id: "wa/some-county", name: "Some County" }, { id: "wa/schools/somewhere", name: "Somewhere Schools" }], far = (a) => ({ a, none: [], names: [], state: "Washington" });
  const lines = { schools: far([line("per-student", "$20,000", "$10,000"), line("math", "20%", "43%")]), county: far([line("voted", "76%", "69%"), line("tax-bill", "$9,000", "$4,000")]) };
  assert.match(top([], { own: { s: "wa/schools/somewhere", names }, lines }), /^Somewhere Schools spend \*\*\$20,000\*\* on each student\./);
  assert.match(top([], { own: { names }, lines: { county: lines.county } }), /^\*\*76%\*\* of adult citizens in Some County voted in 2025\./, "and the county's tax bill isn't the town's");
  // A rate that is over isn't told any more.
  const rate = ["sales-tax", "The sales tax in Somewhere, Washington, state and local together, is **10.3%**. It goes to 10.41% on January 1, 2027.", "2026", "The state", "", "", "", "2026-12-31"];
  assert.equal(top([rate]), "The sales tax here is **10.3%**.");
  assert.equal(top([rate], {}, "2027-01-01"), "**20,000** people live here.");
  assert.equal(top([["sales-tax", "**5.5%**, and cities can add up to 2%.", "2026", "The state", "", "", "", ""]]), "**20,000** people live here.", "the state's rate isn't the town's");
});

test("a county that runs a few schools itself doesn't speak for all of them", () => {
  const line = (id, say, state = "") => [id, say, "fall 2025", by, state, "", "", ""];
  const v = (students, few = students === "299") => ({ card: card({ id: "wa/some-county", kind: "county", name: "Some County" }), today: "2026-12-26", own: own({ c: undefined, soon: undefined, names: [], ...(few && { few: true }), a: [line("people", "**5,000,000** in July 2025."), line("students", `**${students}** in fall 2025, in 4 public schools.`), line("per-student", "**$21,769** in the 2023-24 school year.", "$12,895")] }) });
  const few = townSlots(v("299")).town, all = townSlots(v("800,000")).town;
  assert.match(few, /<h2>The few schools that the county runs<\/h2><p class="of1">School districts run most of the others\.<\/p>/);
  assert.match(few, /<b>Schools<\/b> <span class="num1">299<\/span> <small class="pho">students<\/small>/);
  assert.match(one(v("299")).say, /people live here/);
  assert.match(all, /<h2>The schools<\/h2>/);
  assert.match(one(v("800,000")).say, /^The schools here spend \*\*\$21,769\*\* on each student\./);
});

test("a name is missing only where /ask was asked and had no answer", () => {
  const gone = (none) => [...page("2026-12-26", { own: { none } }).matchAll(/<li id="no-([a-z-]+)">/g)].map(([, id]) => id);
  assert.deepEqual(gone([]), [], "nothing was asked, so nothing is called missing");
  assert.deepEqual(gone(["council", "crimes-solved"]), ["council", "crimes-solved"]);
  assert.deepEqual(gone(["spending", "crime"]), [], "money can still be in the biggest line, and crime in the thefts");
  assert.deepEqual(gone(["spending", "biggest", "crime", "property-crime"]), ["spending", "crime"]);
  // A line of a state's own file says it, on the same page.
  const say = (question) => ({ results: { own: "loaded", national: false, elsewhere: "", say: { question, answer: "53", source: "wa/results-safety" } } });
  const beside = (question) => page("2026-12-26", { card: { squares: { ...card().squares, ...say(question) } } });
  assert.match(beside("Students who ride a bus, 2025"), /id="no-crime"/);
  const counted = beside("Crimes reported to the city's police, 2025");
  assert.match(counted, /Crimes reported to the city/);
  assert.doesNotMatch(counted, /id="no-crime"/);
});

test("where a county runs the schools, its name stands with every number, and what is missing is looked for there", () => {
  const some = { id: "wa/some-county", name: "Some County" }, line = (id, say, state = "") => [id, say, "fall 2025", by, state, "", "", ""];
  const county = { a: [line("students", "**16,581** in fall 2025, in 27 public schools."), line("per-student", "**$18,215** in 2024.", "$20,208"), line("teachers", "**1,100** full-time jobs.")], none: ["math", "reading", "graduation", "teacher-pay", "school-closings"], names: [], state: "Washington", web: "http://WWW.SOMECOUNTY.EXAMPLE/" };
  const v = { ...view("2026-12-26", { own: { s: some.id, c: some.id, names: [some] } }), schools: county, county }, html = townSlots(v).town;
  assert.match(html, /<h2>The schools of Some County<\/h2><p class="of1"><a href="\/wa\/some-county">Some County<\/a> runs the schools here\.<\/p>/);
  for (const q of ["How many students are there in Some County?", "How many teachers are there in Some County?"]) assert.ok(html.includes(`<span class="q">${q}</span>`), q);
  assert.match(html, /<span class="bar-name">Spent on each student in Some County<\/span>/);
  assert.match(html, /aria-label="Schools: \$18,215 for each student, in the county"/);
  assert.match(html, /<small class="pho">a student<\/small> <small class="pho">in county<\/small>/);
  assert.match(html, /data-question="How do students do on tests in Some County\?"/);
  assert.match(html, /data-for="tests" hidden>No AI agent\? <a [^>]*href="[^"]*site%3Asomecounty\.example[^"]*"[^>]*>Search somecounty\.example<\/a>\./);
  // Either website can be somebody else's by now, and only its own links go.
  const site = (id, website) => ({ id, website, lost: true }), searches = (page) => [...page.matchAll(/>(Search [^<]*)<\/a>/g)].map(([, says]) => says);
  assert.deepEqual([...new Set(searches(html))], ["Search somewhere.gov", "Search somecounty.example"]);
  assert.deepEqual([...new Set(searches(withoutSites(html, [site(some.id, county.web)])))], ["Search somewhere.gov", "Search the web"]);
  assert.deepEqual([...new Set(searches(withoutSites(html, [site("wa/somewhere", "https://www.somewhere.gov/")])))].filter((s) => s !== "Search the web for Somewhere’s own website").toSorted(), ["Search somecounty.example", "Search the web"]);
});

test("a city hall promises no money where there is none, and a county's number says so in its question", () => {
  const county = { a: [["voted", "**8,567** people voted in November 2024.", "November 2024", "Election Assistance Commission", "", "", "", ""], ["federal-money", "**$79.1 million** in the year ending September 2025.", "2025", "U.S. Treasury", "", "", "", ""], ["governments", "**25** on the list.", "2026", by, "", "", "", ""], ["rent", "**$700** a month.", span, by, "$900", "", "", ""], ["unemployment", "**3%** of people who want to work.", "2024", by, "6%", "", "", ""]], names: [], state: "Washington" };
  const v = { ...view("2026-12-26", { own: { a: own().a.filter((l) => l[0] !== "rent") } }), county }, html = townSlots(v).town;
  assert.match(html, /data-room="hall".*?<h2>Who votes<\/h2>/s);
  for (const q of ["How many people vote in Some County?", "How much federal money comes to Some County?", "How many public bodies serve Some County?"]) assert.ok(html.includes(`<span class="q">${q}</span>`), q);
  assert.match(html, /<span class="bar-name">Looking for a job and have none in Some County<\/span>/);
  assert.match(html, /<b>Voting<\/b> <span>Election commission/);
  assert.doesNotMatch(townSlots(v).title, /spending/);
  // Where the town has no count of its own, its county can have one.
  assert.match(html, /<li id="no-rent"><b>What does it cost to rent\?<\/b> We don’t have that for Somewhere\. <a href="\/wa\/some-county\/ask\/rent">See Some County<\/a>\.<\/li>/);
  const spent = townSlots({ ...v, own: { ...v.own, a: [...v.own.a, ["spending", "**$64.8 million** in 2024.", "2024", "The auditor", "", "$2,509", "That is $2,509 for each resident.", ""]], none: v.own.none.filter((q) => q !== "spending") } }).town;
  assert.match(spent, /<h2>The city’s money, and who votes<\/h2>/);
  assert.match(spent, /<b>Money<\/b> <span>(?!Election)/);
  assert.match(spent, /in 2024\.<\/span> <small>That is \$2,509 for each resident\. The auditor, 2024<\/small>/);
});

test("a share stands on a bar from 0 to 100, and the upright line at the state's share", () => {
  const bar = (here, state) => { const html = page("2026-12-26", { own: { a: [["own-home", `**${here}** of them.`, span, by, state, ""]] } }), [, at, wide] = /<span class="bar-row[^>]*--at:([\d.]+)%"><i style="width:([\d.]+)%/.exec(html) ?? []; return [Number(wide), Number(at), /bar-state before/.test(html)]; };
  assert.deepEqual(bar("96%", "83%"), [96, 83, true]);
  assert.deepEqual(bar("81%", "43%"), [81, 43, false]);
  assert.deepEqual(bar("0.7%", "7.1%"), [0.7, 7.1, false], "hardly a line, and true");
  for (const [here, state] of [["120%", "83%"], ["12%", "101%"]]) assert.doesNotMatch(page("2026-12-26", { own: { a: [["own-home", `**${here}** of them.`, span, by, state, ""]] } }), /bar-row/, "more than all of them stays in words");
  assert.deepEqual([...page("2026-12-26").matchAll(/--at:([\d.]+)%"><i/g)].map(([, at]) => at), ["44.0", "44.0"], "a sum has no end, so there the state stands at one place");
});

test("where several districts share a town, the school building stands and each says for itself", async () => {
  const place = (a, more = {}) => ({ n: a.length, a, none: "", names: [], state: "Washington", ...more }), taught = (n, spent) => place([["students", `**${n}** in fall 2025, in 3 public schools.`, "fall 2025", 1], ["per-student", `**${spent}** in the 2023-24 school year.`, "2023-24", 0]]);
  const names = ["East", "West", "North", "South"].map((n) => ({ id: `wa/schools/${n.toLowerCase()}`, name: `${n} School District` })), people = ["people", "**20,000** in July 2025.", "July 2025", 0];
  const read = (share, lost) => linesOf("wa/somewhere", async (path) => {
    const all = { "wa/somewhere": place([people], { names: share }), "wa/schools/east": taught("1,006", "$15,892"), "wa/schools/west": taught("509", "$21,043"), "wa/schools/north": taught("88", "$30,000"), "wa/schools/south": taught("70", "$31,000") };
    delete all[lost];
    const places = Object.fromEntries(Object.entries(all).filter(([id]) => homeFile(id) === path));
    return Object.keys(places).length ? { v: FORMAT, by: ["Census Bureau and U.S. Department of Education", "U.S. Department of Education"], places } : undefined;
  });
  const draw = async (share) => townSlots({ card: card(), ...(await read(share)), today: "2026-12-26" }).town, two = await draw(names.slice(0, 2)), four = await draw(names);
  assert.match(two, /<b>Schools<\/b> <span class="num1">2<\/span>/);
  assert.match(two, /Two districts teach here\./);
  assert.match(two, /<a href="\/wa\/schools\/east"><span class="q">East School District<\/span> <span class="a"><span class="n">1,006<\/span> students in fall 2025\. <span class="n">\$15,892<\/span> was spent on each in the 2023-24 school year\.<\/span> <small>Census Bureau and U\.S\. Department of Education<\/small>/);
  assert.match(two, /question we can answer: <b>5<\/b> lit/, "its own answer, and two of each district");
  assert.match(four, /Four districts teach here\./);
  assert.match(four, /<summary>One more<\/summary><p><a href="\/wa\/schools\/south">South School District<\/a><\/p>/);
  assert.doesNotMatch(await draw([]), /<b>Schools<\/b>/);
  assert.equal(await read(names, "wa/schools/west"), undefined, "without one of them there is no such page");
});

test("a receipt adds up to the bill that the page calls typical", () => {
  const line = (name, amount, cents) => ({ name, who: "", amount, cents }), s = { name: "Mendota", state: "Illinois", question: "?", receipt: { of: "town", total: 3239, each: "a year, for an average home in this area", lines: [line("Schools", 1897, 59), line("City hall", 718, 22), line("LaSalle County", 624, 19)], foot: "City hall got 22 cents of every dollar.", small: "", by: "The state", year: "2025", url: "" } };
  const { receipt: r } = forBill(s, "**$2,988** a year, for a typical homeowner.", "2020 to 2024");
  assert.equal(r.total, 2988);
  assert.equal(r.lines.reduce((n, l) => n + l.amount, 0), 2988, "to the dollar");
  assert.deepEqual(r.lines.map((l) => l.cents), [59, 22, 19], "the shares stay");
  assert.match(r.foot, /^City hall gets about 22 cents/);
  assert.match(r.how, /in answers from 2020 to 2024\. .* in 2025\./);
  for (const say of ["**$10,000 or more** a year, for a typical homeowner.", "Less than **$200** a year.", undefined, "**$3,239** a year, for a typical homeowner."]) assert.equal(forBill(s, say), s, String(say));
  const own = { ...s, receipt: { ...s.receipt, estimate: true } };
  assert.equal(forBill(own, "**$2,988** a year, for a typical homeowner."), own);
});

test("the sentence about shared schools is short where each district has a row, and whole where one hasn't", async () => {
  const place = (a, more = {}) => ({ n: a.length, a, none: "", names: [], state: "Illinois", ...more }), taught = (n) => place([["students", `**${n}** in fall 2025, in 3 public schools.`, "fall 2025", 0]]);
  const names = [{ id: "wa/schools/east", name: "East School District 289" }, { id: "wa/schools/west", name: "West High School District 280" }];
  const draw = async (shared) => townSlots({ card: card(), ...(await linesOf("wa/somewhere", async (path) => { const places = Object.fromEntries(Object.entries({ "wa/somewhere": place([["people", "**20,000** in July 2025.", "July 2025", 0]], { names, shared }), "wa/schools/east": taught("1,006"), "wa/schools/west": taught("509") }).filter(([id]) => homeFile(id) === path)); return Object.keys(places).length ? { v: FORMAT, by: ["The state"], places } : undefined; })), today: "2026-12-27" }).town;
  const plain = await draw("Every home in Somewhere is in two school districts: East School District 289 for the lower grades, and West High School District 280 for the upper grades.");
  assert.match(plain, /<p class="of1">Every home in Somewhere is in two school districts\.<\/p>/);
  assert.match(plain, /East School District 289, for the lower grades<\/span>/);
  assert.match(plain, /West High School District 280, for the upper grades<\/span>/);
  assert.match(await draw("More than one school district teaches in Somewhere: East School District 289 and West High School District 280."), /<p class="of1">More than one school district teaches in Somewhere\.<\/p>/);
  const third = await draw("More than one school district teaches in Somewhere: East School District 289, North School District and West High School District 280.");
  assert.match(third, /North School District/, "the one without a row is still named");
});
