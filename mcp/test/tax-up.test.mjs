// "Why is my property tax going up?" without a database: what somebody reads for each thing we can know.
import assert from "node:assert/strict";
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { LIMITED } from "../src/own-break.ts";
import { OFFICE, taxWhy } from "../src/tax-up.ts";
import { receiptTopic } from "../src/receipt-answer.ts";
import { against, slip, slipOf, spendsOf, under } from "../../site/src/country/receipt.ts";
import { moved, riseHtml } from "../../site/src/country/rise.ts";

// The page's code reads JSON files the way a bundler does.
registerHooks({
  load: (url, context, next) =>
    url.endsWith(".json")
      ? { format: "json", source: readFileSync(new URL(url)), shortCircuit: true }
      : next(url, context),
  resolve: (name, context, next) =>
    next(name, name.endsWith(".json") ? { ...context, importAttributes: { type: "json" } } : context),
});
const { pictured, slots } = await import("../../site/src/country/slots.ts");

const lead = "The property tax rate in Riverton went up 14% from 2025 to 2026.";
const then =
  "The typical bill in Riverton went from $2,000 to $3,000 in the five years to 2024. That’s more than inflation.";
const rows = [
  { name: "Riverton Schools", change: 0.2, cents: 60 },
  { name: "Riverton", change: 0.004, cents: 30 },
];
const book = (
  rise,
  {
    id = "zz/riverton",
    kind = "city",
    rules = [],
    say = `${lead} ${then}`,
    source = "zz/taxes",
    receipt,
  } = {},
) => {
  const fact = {
    id: "tax-up",
    question: "Why is property tax going up in Riverton?",
    say,
    short: "14%",
    label: "higher property tax rate",
    source,
    by: "Zed Department of Revenue",
    url: "https://zed.gov/rates",
    through: "2026-12-31",
    rise: { lead: lead.length, note: lead.length, ...rise },
  };
  return {
    id,
    kind,
    name: "Riverton",
    place: { stateName: "Zed", county: "" },
    laws: {
      all: rules.map(([rule, title]) => ({
        id: rule,
        title,
        text: "",
        status: "done",
        date: "2020-01-01",
        retrieved: "2026-12-25",
        leaves_out: "",
      })),
      sales: [],
      place: { id, kind },
      today: "2026-12-25",
    },
    fact: (x) => (x === fact.id ? fact : x === "receipt" ? receipt : undefined),
  };
};
const rates = (whole, more = {}) => ({
  rates: { of: "rate", was: "2025", now: "2026", whole, rows, ...more },
});

test("only a rate that went up, and is known whole, sets a limit for a higher bill", () => {
  const ask = (rise) => taxWhy.tell(book(rise)).rise.ask;
  assert.match(ask(rates(0.14)), /by more than 14%/);
  for (const rise of [rates(0.004), rates(-0.08), rates(undefined), {}])
    assert.doesNotMatch(ask(rise), /more than/);
});
test("a rate that fell leaves room for the value to rise, and the page says how much", () => {
  const say = (whole, value) => taxWhy.tell(book(rates(whole, { value }))).rise.home[0].say;
  assert.match(
    say(-0.56, 1.38),
    /only where the home’s taxed value rose by more than 127%\. All taxed values in Riverton went up 138% from 2025 to 2026, new homes included\./,
  );
  assert.match(
    say(0.004, 0.027),
    /^If it went up, your bill can go up with it\. All taxed values in Riverton went up 3%/,
  );
  assert.match(say(0.14, -0.005), /stayed about the same from 2025 to 2026, new homes included/);
});
test("the first sentence is the answer, and its number is marked", () => {
  const t = taxWhy.tell(book(rates(0.14)));
  assert.equal(t.say, lead.replace("14%", "**14%**"));
  assert.deepEqual(t.rise.more, { what: "Over five years", say: then });
  assert.match(t.line, /Riverton Schools: up 20%, 60 cents of each dollar\. Riverton: up 0\.4%, 30 cents/);
});
test("the number that answers is marked, also in dollars", () => {
  const say = (first) =>
    taxWhy.tell(book({ lead: first.length, note: first.length, bill: { way: "more" } }, { say: first })).say;
  const bill = "The typical bill in Riverton ";
  assert.equal(
    say(bill + "went from $1,614 to $1,849 in the five years to 2024."),
    "We can’t say why. " + bill + "went from $1,614 to **$1,849** in the five years to 2024.",
  );
  assert.equal(
    say(bill + "was $10,000 or more in 2024."),
    "We can’t say why. " + bill + "was **$10,000 or more** in 2024.",
  );
  assert.equal(
    say(bill + "stayed about the same in the five years to 2024, at $930."),
    "We can’t say why. " + bill + "stayed about the same in the five years to 2024, at **$930**.",
  );
  // Nothing in this one is a number that answers.
  const same = "It’s not the tax rate. In Riverton that is about the same in 2026 as in 2025.";
  assert.equal(say(same), "We can’t say why. The tax rate in Riverton is about the same in 2026 as in 2025.");
});
test("a county’s slip has the county in blue, and says its name once", () => {
  const lines = [
    { name: "Schools", who: "", amount: 85, cents: 85 },
    { name: "Oak County", who: "The county itself", amount: 15, cents: 15, hall: true },
  ];
  const receipt = {
    of: "county",
    total: 100,
    each: "",
    lines,
    foot: "Oak County got 15 cents of every dollar.",
    small: "",
    by: "",
    year: "2025",
    url: "",
  };
  const s = { name: "Oak County", state: "Zed", question: "?", receipt: { ...receipt } };
  assert.match(slip(s), /class="hall"><b>Oak County/);
  assert.match(slip(s), /<p class="slip-foot"[^>]*>Oak County got <b>15 cents<\/b>/);
  // A state's sentence still says whose it is.
  const zed = {
    ...s,
    name: "Zed",
    receipt: { ...receipt, of: "state", foot: "City halls got 28 cents of every dollar." },
  };
  assert.match(slip(zed), /In all of Zed, city halls got/);
});
test("on a town’s page the same slip of its county has the city halls in blue", () => {
  const line = (name, cents, hall) => ({ name, who: "", amount: cents, cents, ...(hall && { hall }) });
  const lines = [line("Schools", 72), line("City halls", 13), line("Oak County", 15, true)];
  const paper = { of: "county", total: 100, each: "", lines, small: "", by: "", year: "2025", url: "" };
  const tax = {
    ...paper,
    foot: "Oak County got 15 cents of every dollar.",
    beside: { who: "Zed’s counties together", whole: 30 },
  };
  const money = { ...paper, spends: true, foot: "Oak County spent 15 cents of every dollar." };
  const slips = [
    { id: "receipt", receipt: tax },
    { id: "who-spends", receipt: money },
  ];
  const page = (kind, name, facts, countySlips) => ({
    card: { kind, name },
    facts,
    countySlips,
    stateName: "Zed",
    counties: [{ id: "zz/oak-county", name: "Oak County" }],
  });
  const blue = (s) => s.receipt.lines.filter((l) => l.hall).map((l) => l.name);
  const [town, county] = [page("city", "Riverton", [], slips), page("county", "Oak County", slips, [])];
  assert.deepEqual([blue(slipOf(town)), blue(spendsOf(town))], [["City halls"], ["City halls"]]);
  assert.equal(slipOf(town).receipt.foot, "City halls got 13 cents of every dollar.");
  assert.equal(spendsOf(town).receipt.foot, "City halls spent 13 cents of every dollar.");
  assert.match(
    slip(slipOf(town)),
    /class="hall"><b>City halls.*In all of Oak County, city halls got <b>13 cents/s,
  );
  assert.deepEqual([blue(slipOf(county)), blue(spendsOf(county))], [["Oak County"], ["Oak County"]]);
  assert.match(against(slipOf(county)), /Is that a lot for Oak County\?.*Less than in Zed as a whole\./);
  // The page chose, and the data stayed as it is. A county without cities has nothing to choose.
  assert.deepEqual(blue({ receipt: tax }), ["Oak County"]);
  const alone = { ...tax, lines: [line("Schools", 85), line("Oak County", 15, true)] };
  assert.deepEqual(blue(slipOf(page("city", "Riverton", [], [{ id: "receipt", receipt: alone }]))), [
    "Oak County",
  ]);
});
/** A place as the page gets it, with only what the first screen needs. */
const place = (facts, news = [], kind = "city") => ({
  card: { id: "zz/riverton", kind, name: "Riverton", state: "zz", squares: {}, lit: 1, population: 9000 },
  held: {},
  hands: [],
  elsewhere: {},
  news,
  stateName: "Zed",
  does: "City",
  facts,
  counties: [],
  others: [],
  schools: [],
  taught: 0,
  countySlips: [],
});
const near = { homes: {}, peers: { taxes: { city: { n: 40, middle: "48 cents" } } } };
const fact = (id, say, short, more) => ({
  id,
  record: "about",
  question: "",
  say,
  short,
  label: "",
  source: "us/x",
  by: "Census Bureau",
  url: "https://example.org",
  through: "2024-12-31",
  ...more,
});
const typical = fact("tax-bill", "Owners paid $1,797 a year. For all of Zed it was $4,232.", "$1,797");
const plain = (html) => html.replace(/<[^>]+>/g, "");
test("a page opens with the bill that people know, and the tax rate comes next", () => {
  const rate = {
    question: "What is Riverton’s own property tax rate?",
    answer: "**29** cents for each $100 of taxable value in 2025.",
    asked: "taxes",
    title: "Rates",
    href: "/zz/taxes",
  };
  const both = slots(place([typical], [rate]), near);
  assert.match(plain(both.headline), /^What is a typical property tax bill in Riverton\? \$1,797 a year\.$/);
  assert.match(both.description, /\$1,797/);
  assert.equal(pictured(place([typical], [rate])).big, "$1,797");
  // The first line under it, once, with the middle one of its state.
  assert.match(
    plain(both.asks),
    /^Ask about Riverton\s*What is Riverton’s own property tax rate\? 29 cents for each \$100 of taxable value\. Of 40 Zed cities, the middle one charges 48 cents\. .*2025/,
  );
  assert.equal(both.asks.match(/own property tax rate/g).length, 1);
  // Without a bill the rate stays where it was.
  assert.match(plain(slots(place([], [rate]), near).headline), /own property tax rate\? 29 cents/);
});
test("a receipt with one line opens no page, and stays an answer", () => {
  const line = (name, cents, hall) => ({ name, who: "", amount: cents * 10, cents, ...(hall && { hall }) });
  const paper = (lines, foot) => ({
    of: "town",
    total: 1000,
    each: "a year",
    lines,
    foot,
    small: "",
    by: "Zed Tax Office",
    year: "2025",
    url: "",
  });
  const one = paper([line("Town hall", 100, true)], "Town hall gets every cent, and runs the schools with it.");
  const two = paper([line("Schools", 60), line("Town hall", 40, true)], "Town hall gets 40 cents of every dollar.");
  const page = (receipt) => place([typical, fact("receipt", "", "", { receipt })]);
  const alone = slots(page(one), near);
  assert.equal(alone.receipt, "");
  assert.match(plain(alone.headline), /typical property tax bill/);
  assert.match(
    alone.asks,
    /href="\/zz\/riverton\/ask\/receipt"[^]*Who gets the property tax in Riverton\?[^]*every cent/,
  );
  assert.equal(pictured(page(one)).slip, undefined);
  assert.match(slots(page(two), near).receipt, /class="slip/);
  assert.ok(pictured(page(two)).slip);
});
test("a county’s slip says on top that it divides $100", () => {
  const receipt = { of: "county", total: 100, each: "", lines: [], foot: "", small: "", by: "", year: "2026", url: "" };
  const top = (more, asked) =>
    under({ name: "Oak County", state: "Zed", question: "", asked, receipt: { ...receipt, ...more } });
  assert.equal(top({}), "Zed. Of every $100 of property tax, 2026");
  assert.equal(
    top({}, "Riverton"),
    "The whole county, not only Riverton. Of every $100 of property tax, 2026",
  );
  assert.equal(top({ of: "town", total: 5705, estimate: true }), "Zed. Estimate, 2026 taxes");
  assert.equal(top({ spends: true }), "Zed. Spent in 2026, for each resident");
});
test("under How we know stands who counted each part", () => {
  const t = taxWhy.tell(
    book({
      ...rates(0.14, { by: "Zed Department of Revenue", value: 0.02 }),
      bill: { way: "more", was: 1, now: 2 },
    }),
  );
  assert.match(
    t.rise.how,
    /^The tax rates from 2025 to 2026 come from the Zed Department of Revenue\..*divided by the rate\..*Census Bureau.*in the state’s law\./,
  );
  assert.equal(t.as_of, "2025 to 2026");
});
test("every year and every number has its source there, also when the bill comes first", () => {
  const bill = { way: "more", was: 1, now: 2 };
  const receipt = { by: "Zed Board of Taxes", receipt: { year: "2024" } };
  const by = { by: "Zed Department of Revenue" };
  const tell = (rise, more) => taxWhy.tell(book({ ...rise, bill }, more));
  // The typical bill is five years apart. Once the line under it said 2024, with rates of 2025 and 2026 below it.
  const first = tell(rates(undefined, by), { source: "us/about-people-and-homes" });
  assert.equal(first.as_of, "2019 to 2024");
  assert.match(first.rise.how, /tax rates from 2025 to 2026 come from the Zed Department/);
  assert.equal(first.rise.more.what, "The tax rates");
  // Bills that come a year after the tax, and cents of an older receipt.
  const later = tell(rates(0.14, { ...by, later: true, dollar: "2024" }), { receipt });
  assert.equal(later.as_of, "2025 and 2026 bills");
  assert.match(
    later.rise.how,
    /^The tax rates on the 2025 and 2026 bills come .* The cents of each dollar come from the Zed Board of Taxes, for the 2024 bills\./,
  );
  assert.match(tell(rates(0.14, { ...by, dollar: "2024" }), { receipt }).rise.how, /Taxes, for 2024\./);
  assert.match(
    tell(rates(0.14, { ...by, printed: [1, 2] })).rise.how,
    /cents are each one’s part of the whole/,
  );
  // New York's schools charge from summer to summer.
  const rows = [{ name: "Riverton Schools", change: 0.2, year: "2026-27" }];
  const levy = tell(rates(undefined, { ...by, of: "levy", rows }));
  assert.equal(levy.as_of, "2025 to 2026-27");
  assert.match(levy.rise.how, /^What each one charged from 2025 to 2026-27 comes from the Zed Department/);
  // California's law is as old as today, and not as old as the bills.
  const law = tell({}, { source: "zz/taxes-rules", rules: [["yearly-rise", "Two percent a year at most"]] });
  assert.equal(law.as_of, "2026");
  const school = { name: "Riverton Schools", change: 0.5, was: "2017", now: "2024", beside: "more than" };
  assert.match(tell({ school }).rise.how, /schools took in comes from .*, for 2017 and 2024\./);
});
test("what is missing stands as the third part of a bill, and the schools never alone", () => {
  const school = { name: "Riverton Schools", change: 0.5, was: "2017", now: "2024", beside: "more than" };
  const last = (rise, more) => taxWhy.tell(book(rise, more)).rise.home.at(-1);
  const t = taxWhy.tell(book({ school }, { say: lead }));
  const rate = t.rise.home.at(-1);
  assert.deepEqual(rate, {
    what: "The tax rate.",
    say: "A higher rate raises every bill. Most bills print it. We don’t have it for Riverton yet.",
    help: "/zz/riverton/ask/tax-rate",
  });
  assert.match(
    t.rise.more.say,
    /took in 50% more .* than in 2017, more than inflation\. We don’t have the others on the bill, and they may have gone up, too\.$/,
  );
  assert.notEqual(last(rates(0.14)).what, "The tax rate.");
  // What everybody together is charged is no rate.
  assert.equal(last(rates(undefined, { of: "levy" })).what, "The tax rate.");
  assert.equal(last({}, { id: "zz", kind: "state" }).help, undefined);
});
test("the one file that is missing is called by its years and its publisher", () => {
  const say = (file) => taxWhy.tell({ ...book({}), file }).rise.home.at(-1).say;
  const file = { id: "zz/taxes", publisher: "Zed Department of Revenue", years: [2025, 2026], add: false };
  assert.equal(
    say(file),
    "A higher rate raises every bill. Most bills print it. For Riverton one file is missing: the tax rates of 2025 and 2026, from the Zed Department of Revenue.",
  );
  assert.match(
    say({ ...file, years: [2024], add: true }),
    /we have one year\. The tax rates of 2024 are missing, from the Zed/,
  );
  assert.match(say(undefined), /We don’t have it for Riverton yet\.$/);
  assert.match(say({ ...file, publisher: "" }), /the tax rates of 2025 and 2026\.$/);
});
test("the law speaks where it has a limit or a discount, and nobody is asked for one that few people get", () => {
  const home = (rise, own) =>
    taxWhy
      .tell(
        book(
          {},
          {
            id: "ok/riverton",
            rules: [
              ["yearly-rise", rise],
              ["own-home", own],
            ],
          },
        ),
      )
      .rise.home.slice(0, 2)
      .map((h) => h.say);
  assert.deepEqual(home("The taxed value can rise 3% a year at most", "$1,000 off the assessed value of your own home"), [
    "There is a limit on how fast its taxed value can rise, until the home is sold. New building isn’t in it. Ask your county assessor.",
    "There is a break for the home you live in.",
  ]);
  // With the rate known, a higher value is a higher bill, whatever the neighbors’ homes did.
  assert.match(
    taxWhy.tell(book(rates(0.004))).rise.home[0].say,
    /^If it went up, your bill can go up with it\./,
  );
});
const places = new URL("../../places/", import.meta.url);
/** The rules of a state as its record has them. */
const recorded = (state) => {
  const file = new URL(`${state}/taxes-rules/entries.csv`, places);
  if (!existsSync(file)) return [];
  const cells = [...readFileSync(file, "utf8").matchAll(/(?:"((?:[^"]|"")*)"|([^,\r\n]*))(,|\r?\n|$)/g)];
  const rows = [[]];
  for (const [, quoted, plain, end] of cells) {
    rows.at(-1).push(quoted?.replaceAll('""', '"') ?? plain);
    if (end !== ",") rows.push([]);
  }
  const [head, ...all] = rows.filter((r) => r.length > 1);
  return all.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]])));
};
// /oh/dayton/ask/property-tax-why said "5.7% off for living in your own home. Make sure you get it." A reader would have told a neighbor
// that 5.7% comes off the bill. And "40% of the first $95,000" went to every home in Minnesota, though the largest ones get nothing.
const lawsFor = (state) => ({ all: recorded(state), sales: [], stateName: "Zed" });
const taxed = readdirSync(places).filter((s) => /^[a-z]{2}$/.test(s) && recorded(s).some((r) => r.id === "own-home"));
const discount = (state, today, id = `${state}/riverton`, county = "", kind = "city") => {
  const b = { ...book({}, { id, kind }), laws: { ...lawsFor(state), place: { id, kind, county }, today } };
  const a = taxWhy.tell(b);
  return { ...a.rise.home.find((h) => /^Discounts|^What you get back/.test(h.what)), line: a.line };
};
test("under Discounts no state has an amount, and every break leads to who gets it, how much, and until when", () => {
  assert.equal(taxed.length, 52);
  for (const today of ["2026-12-27", "2027-01-05", "2028-02-01"])
    for (const state of taxed) {
      const { say, see, line } = discount(state, today);
      assert.ok(!/\$|\d|percent|Make sure/.test(say), `${state}: ${say}`);
      if (/^We found no|^No general/.test(say)) assert.equal(see, undefined);
      else {
        assert.equal(see.href, `/${state}/riverton/ask/home-tax-own`);
        assert.ok(line.includes(`https://civic.sh/${state}/riverton/ask/home-tax-own`), "whoever reads only the text gets there, too");
      }
    }
  for (const state of ["oh", "mn", "ca", "tx", "az", "il", "dc"]) assert.equal(discount(state, "2026-12-27").say, "There is a break for the home you live in.", state);
  assert.equal(discount("oh", "2026-12-27").see.say, "See who gets it, how much, and until when");
  assert.equal(discount("wa", "2026-12-27").say, "We found no break just for living in your own home.");
  assert.equal(discount("nj", "2026-12-27").what, "What you get back.");
});
test("a limit on the value says what ends it, and names no percent that a new owner would take for theirs", () => {
  const says = (state) => {
    const b = { ...book({}, { id: `${state}/riverton` }), laws: { ...lawsFor(state), place: { id: state, kind: "city", county: "" }, today: "2026-12-27" } };
    return taxWhy.tell(b).rise.home[0].say;
  };
  for (const state of taxed) {
    const rule = recorded(state).find((r) => r.id === "yearly-rise");
    const say = says(state);
    assert.doesNotMatch(say, /\d ?%| percent/, `${state}: ${say}`);
    if (state === "ca" || !LIMITED[state]) continue;
    assert.ok(rule && say.startsWith(LIMITED[state]), state);
    // What the rule itself says about a sale. In Maryland the limit is off for one year, and asks for a form.
    const sold = /\b(?:when|until|if|after)\b[^.]*\b(?:sold|sell|sales?)\b|bought the home last year/i.test(rule.text);
    assert.equal(/until the home is sold/.test(say), sold, `${state}: ${rule.text}`);
    // A new room isn't under the limit either, and whoever built one asks why the bill went up.
    if (sold && state !== "la") assert.match(say, /New building isn’t in it/, state);
  }
  // A state that gets a limit, or loses it, has to be read again.
  const none = /^(?:We found no|Nothing caps|There is no|Your bill is capped|The 1% limit isn|The 2\.5% limit|A limit only|A limit on two|New York City limits|Help if|In many places)/;
  assert.deepEqual(taxed.filter((s) => { const r = recorded(s).find((x) => x.id === "yearly-rise"); return s !== "ca" && r && !none.test(r.title); }).sort(), Object.keys(LIMITED).sort());
});
test("whoever sets the value of a home is named as the state's own record names them", () => {
  const states = readdirSync(places).filter((s) =>
    existsSync(new URL(`${s}/taxes-rules/entries.csv`, places)),
  );
  assert.ok(states.length >= 51);
  for (const s of states) {
    assert.ok(OFFICE[s], s);
    const text = readFileSync(new URL(`${s}/taxes-rules/entries.csv`, places), "utf8");
    const row = text.split("\n").find((l) => l.startsWith("appeal,"));
    // The office itself, without whose it is: "assessor", "appraisal district", "listers".
    const office = OFFICE[s]
      .replace(/^.*(?:’s|your|the) (?=[A-Za-z])/, "")
      .replace(/ of .*$/, "")
      .split(" ")
      .at(-1);
    assert.match(
      row.toLowerCase().replaceAll("'", "’"),
      new RegExp(office.toLowerCase().replace(/s$/, "")),
      `${s}: ${OFFICE[s]}`,
    );
  }
});
test("the drawing adds up to a dollar, says small changes as they are, and trusts no name", () => {
  const html = riseHtml({
    of: "rate",
    was: "2025",
    now: "2026",
    rows: [
      { name: "<b>Oak</b>", change: 0.14, cents: 60 },
      { name: "County", change: 0.004, cents: 30 },
    ],
    ask: "?",
    home: [],
    help: "//evil.example",
  });
  assert.match(html, /&lt;b&gt;Oak/);
  assert.match(html, /Others<\/th><td>10¢/);
  assert.deepEqual([moved(0.14), moved(-0.08), moved(0.004)], ["up 14%", "down 8%", "about the same"]);
  assert.doesNotMatch(html, /evil/);
});
test("a town without a receipt gets its state's, and hears so first", () => {
  const receipt = {
    of: "state",
    year: "2022",
    small: "All property tax in the state.",
    lines: [],
    total: 100,
    foot: "City halls got 28 cents of every dollar.",
  };
  const fact = {
    id: "receipt",
    say: "City halls got 28 cents of the property tax in Zed in 2022. Schools got 60.",
    lead: 59,
    receipt,
    source: "us/x",
    by: "x",
    url: "x",
  };
  const b = { ...book({}), home: { facts: [fact] }, fact: () => undefined };
  const t = receiptTopic.tell(b);
  assert.equal(t.instead, "We don’t have Riverton by itself.");
  assert.equal(t.say, "City halls got **28 cents** of the property tax in Zed in 2022.");
  assert.deepEqual([t.slip.name, t.slip.asked], ["Zed", "Riverton"]);
  // Its county has one: that is closer, and it is still said that it isn't the town's.
  const near = receiptTopic.tell({
    ...b,
    county: {
      name: "Zed County",
      fact: { ...fact, say: "City halls got 7 cents of it in Zed County.", lead: 43 },
    },
  });
  assert.equal(near.question, "Where does property tax go in Riverton?");
  assert.equal(near.instead, "We don’t have Riverton by itself.");
  assert.equal(near.say, "City halls got **7 cents** of it in Zed County.");
  assert.deepEqual([near.slip.name, near.slip.asked], ["Zed County", "Riverton"]);
});
